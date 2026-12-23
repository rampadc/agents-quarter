import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { open, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, posix, resolve } from 'node:path'

export const codexHomePath = () => resolve(process.env.CODEX_HOME || join(homedir(), '.codex'))
export const dataDirPath = () => resolve(process.env.AGENT_QUARTER_DATA_DIR || join(homedir(), '.agent-quarter'))
export const INSTANCE_ID = 'local'
export const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i

export function identifier(value) {
  return typeof value === 'string' && /^[\w.:-]{1,128}$/.test(value) ? value : undefined
}

export function label(value) {
  return typeof value === 'string' && /^[\w.: /-]{1,100}$/.test(value) ? value : undefined
}

export function noticeText(value) {
  if (typeof value !== 'string') return
  const paragraph = value.trimStart().split(/\r?\n\s*\r?\n/, 1)[0]
  if (/^(?:```|~~~)/.test(paragraph)) return
  const text = paragraph
    .replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]/g, ' ')
    .replace(/(?:sk-(?:proj-)?[A-Za-z0-9_-]{10,}|(?:gh[pousr]_|github_pat_|xox[baprs]-)[\w-]{10,}|(?:AKIA|ASIA)[A-Z0-9]{16}|Bearer\s+[A-Za-z0-9._~+\/-]{8,}|(?:token|password|secret|api[_-]?key)\s*[:=]\s*[^\s,;]+)/gi, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > 240 ? text.slice(0, 239).trimEnd() + '…' : text || undefined
}

export function absolutePath(value) {
  return typeof value === 'string' && value.length <= 4096 && !/[\x00-\x1f\x7f]/.test(value) && isAbsolute(value)
    ? resolve(value) : undefined
}

export async function readSmallFile(path, maxBytes) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const info = await file.stat()
    if (!info.isFile() || info.size > maxBytes) throw new Error('Unsupported local file')
    const buffer = Buffer.alloc(Math.min(info.size + 1, maxBytes + 1))
    let length = 0
    while (length < buffer.length) {
      const { bytesRead } = await file.read(buffer, length)
      if (!bytesRead) break
      length += bytesRead
    }
    if (length > maxBytes) throw new Error('Local file exceeds size limit')
    return buffer.subarray(0, length).toString()
  } finally {
    await file.close()
  }
}

export async function gitRoot(cwd) {
  if (!cwd) return undefined
  for (let path = cwd, depth = 0; depth < 64; path = dirname(path), depth++) {
    const dotGit = join(path, '.git')
    try {
      if ((await stat(dotGit)).isDirectory()) return path
      const pointer = (await readSmallFile(dotGit, 8192)).trim().match(/^gitdir: (.+)$/)?.[1]
      if (pointer) {
        const gitdir = resolve(path, pointer)
        const common = await readSmallFile(join(gitdir, 'commondir'), 8192).catch(() => '')
        if (common.trim()) {
          const shared = resolve(gitdir, common.trim())
          if (basename(shared) === '.git' && (await stat(shared)).isDirectory()) return dirname(shared)
        }
        return path
      }
    } catch {
      // A removed worktree or inaccessible parent can still be identified by its cwd.
    }
    if (path === dirname(path)) break
  }
  return undefined
}

export async function readExclusions(dataDir) {
  try {
    const config = JSON.parse(await readSmallFile(join(dataDir, 'exclusions.json'), 1024 * 1024))
    if (config?.version !== 1 || !Array.isArray(config.projects) || !Array.isArray(config.sessions)) return undefined
    if (config.projects.some((project) => !project || ['paths', 'repositoryRoots', 'rules'].some(
      (key) => project[key] !== undefined && !Array.isArray(project[key]),
    ))) return undefined
    return config
  } catch {
    return undefined
  }
}

function normalizedPath(value) {
  if (typeof value !== 'string' || value.length > 4096) return undefined
  const path = posix.normalize(value.replaceAll('\\', '/')).replace(/\/$/, '') || '/'
  return process.platform === 'win32' ? path.toLowerCase() : path
}

function inside(path, directory) {
  const prefix = normalizedPath(directory)
  return Boolean(prefix && (path === prefix || path?.startsWith(prefix === '/' ? prefix : prefix + '/')))
}

function matchGlob(path, pattern) {
  if (!path || typeof pattern !== 'string' || !pattern || pattern.length > 4096) return false
  // Track reachable offsets so repeated stars cannot trigger regex backtracking.
  let offsets = new Uint8Array(path.length + 1)
  offsets[0] = 1
  for (let i = 0; i < pattern.length; i++) {
    const next = new Uint8Array(path.length + 1)
    const symbol = pattern[i]
    if (symbol === '*') {
      const deep = pattern[i + 1] === '*'
      if (deep) i++
      for (let j = 0; j <= path.length; j++) {
        next[j] = offsets[j] || (j > 0 && next[j - 1] && (deep || path[j - 1] !== '/'))
      }
    } else {
      for (let j = 0; j < path.length; j++) {
        if (offsets[j] && (symbol === '?' ? path[j] !== '/' : path[j] === symbol)) next[j + 1] = 1
      }
    }
    if (!next.includes(1)) return false
    offsets = next
  }
  return Boolean(offsets[path.length])
}

export function excludedBy(manifest, candidate) {
  const { sessionId, projectId, parentAgentId } = candidate
  if (!manifest) return false
  const cwd = normalizedPath(candidate.cwd)
  const repositoryRoot = normalizedPath(candidate.repositoryRoot)
  return manifest.sessions.some((session) => session?.provider === (candidate.provider ?? 'codex') && session.instanceId === INSTANCE_ID
    && (session.sessionId === sessionId || session.sessionId === parentAgentId))
    || manifest.projects.some((project) => project && (project.id && project.id === projectId
      || project.paths?.some((path) => inside(cwd, path))
      || project.repositoryRoots?.some((path) => inside(repositoryRoot, path) || inside(cwd, path))
      || project.rules?.some((rule) => matchGlob(rule?.field === 'repositoryRoot' ? repositoryRoot : cwd, normalizedPath(rule?.pattern)))))
}

export function resolutionFor(event) {
  return {
    provider: event.provider, instanceId: event.instanceId, sessionId: event.sessionId,
    projectId: event.projectId, parentAgentId: event.parentAgentId, cwd: event.payload.cwd,
    repositoryRoot: event.payload.repositoryRoot,
  }
}

export function observedEvent(provider, { sessionId, parentAgentId, cwd, repositoryRoot }, type, occurredAt, {
  turnId, correlationId, recipientAgentId, key, payload = {}, provenance = 'observed',
} = {}) {
  const semanticKey = key || (type.startsWith('task.') && turnId) || occurredAt
  const id = provider + '-' + createHash('sha256').update(JSON.stringify([
    INSTANCE_ID, sessionId, type, semanticKey,
  ])).digest('hex').slice(0, 40)
  return {
    id, version: 1, provider, instanceId: INSTANCE_ID,
    sessionId, agentId: sessionId, parentAgentId, recipientAgentId, turnId, correlationId, type, occurredAt, provenance,
    payload: { cwd, repositoryRoot, ...payload },
  }
}

export const codexEvent = (...event) => observedEvent('codex', ...event)
