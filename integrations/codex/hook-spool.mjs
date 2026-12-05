import { randomUUID } from 'node:crypto'
import { lstat, mkdir, open, opendir, rename, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import {
  absolutePath, codexEvent, dataDirPath, excludedBy, gitRoot, identifier,
  label, noticeText, readExclusions, readSmallFile, resolutionFor, UUID,
} from './common.mjs'

export const HOOK_EVENTS = [
  'SessionStart', 'SessionEnd', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse',
  'PermissionRequest', 'SubagentStart', 'Interrupt',
]
const HOOK_TYPES = {
  SessionStart: 'agent.started',
  SessionEnd: 'agent.stopped',
  UserPromptSubmit: 'task.started',
  PreToolUse: 'tool.started',
  PostToolUse: 'tool.completed',
  PermissionRequest: 'approval.requested',
  SubagentStart: 'subagent.started',
  Interrupt: 'task.interrupted',
}
const MAX_SPOOL_EVENTS = 4096
const MAX_EVENT_BYTES = 12 * 1024
const EVENT_FILE = /^codex-[a-f0-9]{40}\.json$/
const TEMP_FILE = /^\.[a-f0-9-]{36}\.tmp$/

async function privateDirectory(dir) {
  const info = await lstat(dir).catch(() => null)
  return info?.isDirectory() && !(info.mode & 0o077)
    && (typeof process.getuid !== 'function' || info.uid === process.getuid())
}

async function queueNames(dir, limit = MAX_SPOOL_EVENTS + 1, reap = false) {
  const entries = []
  if (!await privateDirectory(dir)) return entries
  const directory = await opendir(dir)
  const cutoff = Date.now() - 60_000
  let visited = 0
  for await (const entry of directory) {
    if (entry.isFile() && EVENT_FILE.test(entry.name)) entries.push(entry.name)
    if (reap && entry.isFile() && TEMP_FILE.test(entry.name)) {
      const path = join(dir, entry.name)
      const info = await lstat(path).catch(() => null)
      if (info?.isFile() && info.mtimeMs < cutoff) await unlink(path).catch(() => {})
    }
    if (entries.length >= limit || ++visited >= 2 * MAX_SPOOL_EVENTS) break
  }
  return entries
}

export async function pendingHookEvents(dataDir = dataDirPath()) {
  return (await queueNames(join(dataDir, 'codex-spool')).catch(() => [])).length
}

export async function collectHook(input, { dataDir = dataDirPath(), now = new Date() } = {}) {
  const hook = input?.hook_event_name
  if (!HOOK_EVENTS.includes(hook)) return false
  const id = identifier(input.session_id)
  const cwd = absolutePath(input.cwd)
  if (!id || !cwd) return false
  const child = hook === 'SubagentStart' && identifier(input.agent_id)
  if (hook === 'SubagentStart' && (!child || child === id)) return false
  if (hook === 'SessionStart' && (input.source === 'clear' || input.source === 'compact')) return false
  const context = { sessionId: child || id, parentAgentId: child ? id : undefined, cwd }
  if (UUID.test(context.sessionId)) context.sessionId = context.sessionId.toLowerCase()
  if (context.parentAgentId && UUID.test(context.parentAgentId)) context.parentAgentId = context.parentAgentId.toLowerCase()
  const manifest = await readExclusions(dataDir)
  if (!manifest || excludedBy(manifest, context)) return false
  context.repositoryRoot = await gitRoot(cwd)
  if (excludedBy(manifest, context)) return false
  const type = hook === 'SessionStart' && input.source === 'resume' ? 'agent.resumed' : HOOK_TYPES[hook]
  const payload = {
    model: child ? undefined : identifier(input.model),
    role: child ? label(input.agent_type) : undefined,
    tool: ['PreToolUse', 'PostToolUse', 'PermissionRequest'].includes(hook) ? label(input.tool_name) : undefined,
    requestKind: hook === 'PermissionRequest' ? 'approval' : undefined,
    message: hook === 'PermissionRequest' ? noticeText(input.reason ?? input.tool_input?.justification) : undefined,
  }
  const key = child || identifier(input.tool_use_id || input.call_id) || undefined
  const turn = identifier(input.turn_id)
  const event = codexEvent(context, type, now.toISOString(), {
    turnId: child ? undefined : turn, correlationId: child ? turn : key, key, payload,
  })
  const serialized = JSON.stringify(event)
  if (Buffer.byteLength(serialized) > MAX_EVENT_BYTES || !await privateDirectory(dataDir)) return false
  const dir = join(dataDir, 'codex-spool')
  await mkdir(dir, { mode: 0o700 }).catch((error) => { if (error.code !== 'EEXIST') throw error })
  if (!await privateDirectory(dir) || (await queueNames(dir, MAX_SPOOL_EVENTS)).length >= MAX_SPOOL_EVENTS) return false
  const destination = join(dir, event.id + '.json')
  const temporary = join(dir, '.' + randomUUID() + '.tmp')
  const file = await open(temporary, 'wx', 0o600)
  try {
    try {
      await file.writeFile(serialized)
      await file.sync()
    } finally {
      await file.close()
    }
    const latest = await readExclusions(dataDir)
    if (!latest || excludedBy(latest, context)) return false
    await rename(temporary, destination)
    return true
  } finally {
    await unlink(temporary).catch(() => {})
  }
}

function validSpoolEvent(event, name) {
  return event?.version === 1 && event.provider === 'codex' && event.instanceId === 'local'
    && event.id + '.json' === name && Object.values(HOOK_TYPES).concat('agent.resumed').includes(event.type)
    && Boolean(identifier(event.sessionId) && absolutePath(event.payload?.cwd))
}

export async function drainHookSpool({
  dataDir = dataDirPath(), limit = 128, isExcluded, onEvent,
} = {}) {
  const manifest = await readExclusions(dataDir)
  const report = { eventsEmitted: 0, eventsDiscarded: 0, eventsPending: 0 }
  const dir = join(dataDir, 'codex-spool')
  const names = await queueNames(dir, MAX_SPOOL_EVENTS + 1, true).catch(() => [])
  report.eventsPending = names.length
  if (!manifest || typeof onEvent !== 'function') return report
  for (const name of names.slice(0, Math.min(MAX_SPOOL_EVENTS, Math.max(1, limit)))) {
    const path = join(dir, name)
    let event
    try {
      event = JSON.parse(await readSmallFile(path, MAX_EVENT_BYTES))
    } catch {
      // Partial and malformed files never reach the workforce controller.
    }
    if (validSpoolEvent(event, name)) {
      const candidate = resolutionFor(event)
      if (excludedBy(manifest, candidate) || await isExcluded?.(candidate)) {
        report.eventsDiscarded++
      } else {
        await onEvent(event)
        report.eventsEmitted++
      }
    } else {
      report.eventsDiscarded++
    }
    await unlink(path).catch((error) => { if (error.code !== 'ENOENT') throw error })
    report.eventsPending--
  }
  return report
}
