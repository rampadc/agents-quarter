import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { lstat, mkdir, open, rename, unlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { codexHomePath, dataDirPath, readExclusions, readSmallFile } from './common.mjs'
import { HOOK_EVENTS, pendingHookEvents } from './hook-spool.mjs'

const run = promisify(execFile)
const SCRIPT = fileURLToPath(new URL('../../scripts/codex-hook.mjs', import.meta.url))
const MARKER = '--agent-quarter-codex-hook-v1'
const COMMANDS = { env: '/usr/bin/env', binary: process.execPath, script: SCRIPT }
const CONFIG_LIMIT = 1024 * 1024

export function quote(argument) {
  return "'" + argument.replaceAll("'", "'\\''") + "'"
}

function ownHook(handler) {
  const command = handler?.command
  return handler?.type === 'command' && typeof command === 'string'
    && command.includes('/scripts/codex-hook.mjs') && command.endsWith(' ' + MARKER)
    && command.startsWith('/usr/bin/env -u NODE_OPTIONS ')
}

function configuredHooks(config) {
  return HOOK_EVENTS.filter((event) => config.hooks?.[event]?.some(
    (group) => group?.hooks?.some(ownHook),
  ))
}

async function configAt(path) {
  let original
  try {
    original = await readSmallFile(path, CONFIG_LIMIT)
  } catch (error) {
    if (error.code === 'ENOENT') return { original: undefined, config: { hooks: {} } }
    throw new Error('Codex hooks.json is not a readable, bounded regular file.')
  }
  let config
  try {
    config = JSON.parse(original)
  } catch {
    throw new Error('Codex hooks.json is invalid JSON.')
  }
  if (!config || typeof config !== 'object' || Array.isArray(config) || (config.hooks !== undefined
    && (!config.hooks || typeof config.hooks !== 'object' || Array.isArray(config.hooks)))) {
    throw new Error('Codex hooks.json has an unsupported structure.')
  }
  for (const event of HOOK_EVENTS) {
    const groups = config.hooks?.[event]
    if (groups !== undefined && (!Array.isArray(groups) || groups.some((group) => !Array.isArray(group?.hooks)))) {
      throw new Error('Codex hooks.json has an unsupported lifecycle group.')
    }
  }
  return { original, config }
}

export async function hookPlan({
  codexHome = codexHomePath(), dataDir = dataDirPath(), action = 'install',
} = {}) {
  if (!['install', 'uninstall'].includes(action)) throw new Error('Unsupported hook setup action.')
  if (process.platform === 'win32') throw new Error('Agents Quarter hook setup is available on macOS and Linux. Use local session import on Windows.')
  const path = join(codexHome, 'hooks.json')
  const { original, config } = await configAt(path)
  const existing = configuredHooks(config)
  const desired = { ...config, hooks: { ...config.hooks } }
  const command = [COMMANDS.env, '-u', 'NODE_OPTIONS', quote(COMMANDS.binary), quote(COMMANDS.script),
    '--data-dir', quote(resolve(dataDir)), MARKER].join(' ')
  const changed = []
  for (const event of HOOK_EVENTS) {
    const groups = desired.hooks[event] || []
    let next = groups.map((group) => {
      const hooks = group.hooks.filter((handler) => !ownHook(handler))
      if (hooks.length === group.hooks.length) return group
      return hooks.length ? { ...group, hooks } : undefined
    }).filter(Boolean)
    const existingHandlers = groups.flatMap((group) => group.hooks.filter(ownHook))
    if (action === 'install') {
      if (existingHandlers.length === 1 && existingHandlers[0].command === command && existingHandlers[0].timeout === 1) continue
      next = [...next, { hooks: [{ type: 'command', command, timeout: 1 }] }]
    } else if (!existingHandlers.length) {
      continue
    }
    changed.push(event)
    if (next.length) desired.hooks[event] = next
    else delete desired.hooks[event]
  }
  return { action, path, existing, changed, command, backupRequired: original !== undefined && changed.length > 0, original, desired }
}

export function publicHookPlan({ action, path, existing, changed, command, backupRequired }) {
  return { action, path, existing, changed, command, timeoutSeconds: 1, backupRequired, trustReviewRequired: action === 'install' }
}

export async function changeHooks(options = {}) {
  const codexHome = options.codexHome || codexHomePath()
  if (options.apply !== true) throw new Error('Use --apply to change the Codex hook file.')
  if (process.platform === 'win32') return hookPlan(options)
  if (options.action !== 'uninstall' && options.verifyCapability !== false) {
    const health = await codexHealth({ codexHome, dataDir: options.dataDir, codexCommand: options.codexCommand })
    if (!health.hooksSupported || !health.hooksEnabled) throw new Error('The installed Codex version must report enabled lifecycle hooks.')
  }
  if (options.action === 'uninstall' && !await lstat(codexHome).catch(() => null)) {
    return publicHookPlan(await hookPlan({ ...options, codexHome }))
  }
  await mkdir(codexHome, { recursive: true, mode: 0o700 })
  const lockPath = join(codexHome, '.agent-quarter-hooks.lock')
  const lock = await open(lockPath, 'wx', 0o600).catch((error) => {
    if (error.code === 'EEXIST') throw new Error('A hook update is already in progress.')
    throw error
  })
  let temporary
  try {
    const plan = await hookPlan({ ...options, codexHome })
    if (!plan.changed.length) return publicHookPlan(plan)
    const stamp = randomUUID()
    const backup = plan.backupRequired ? plan.path + '.agent-quarter-' + stamp + '.bak' : undefined
    if (backup) await writeFile(backup, plan.original, { flag: 'wx', mode: 0o600 })
    temporary = plan.path + '.agent-quarter-' + stamp + '.tmp'
    const mode = (await lstat(plan.path).catch(() => null))?.mode
    await writeFile(temporary, JSON.stringify(plan.desired, null, 2) + '\n', { flag: 'wx', mode: mode ? (mode & 0o777) : 0o600 })
    if ((await configAt(plan.path)).original !== plan.original) throw new Error('Codex hooks.json changed during the operation. Retry from a fresh preview.')
    await rename(temporary, plan.path)
    return { ...publicHookPlan(plan), backup }
  } finally {
    if (temporary) await unlink(temporary).catch(() => {})
    await lock.close()
    await unlink(lockPath)
  }
}

async function cli(codexCommand, args, env) {
  try {
    return (await run(codexCommand, args, { env, timeout: 2000, maxBuffer: 512 * 1024 })).stdout
  } catch {
    return undefined
  }
}

export async function codexHealth({
  codexHome = codexHomePath(), dataDir = dataDirPath(), codexCommand = process.env.AGENT_QUARTER_CODEX_BINARY || 'codex',
} = {}) {
  const env = { ...process.env, CODEX_HOME: codexHome }
  const [version, features, appServer, configuration, sessionDir, spool, exclusions] = await Promise.all([
    cli(codexCommand, ['--version'], env),
    cli(codexCommand, ['features', 'list'], env),
    cli(codexCommand, ['app-server', '--help'], env),
    configAt(join(codexHome, 'hooks.json')).catch(() => null),
    lstat(join(codexHome, 'sessions')).catch(() => null),
    pendingHookEvents(dataDir),
    readExclusions(dataDir),
  ])
  const hookFeature = features?.match(/^hooks\s+stable\s+(true|false)\s*$/m)
  const events = configuration ? configuredHooks(configuration.config) : []
  return {
    installedVersion: version?.trim().match(/^codex-cli (\S+)$/)?.[1] ?? null,
    hooksSupported: Boolean(hookFeature),
    hooksEnabled: hookFeature?.[1] === 'true',
    hooksConfigured: events.length > 0,
    hookEventsConfigured: events,
    hookConfigurationReadable: Boolean(configuration),
    rolloutsAvailable: Boolean(sessionDir?.isDirectory()),
    pendingHookEvents: spool,
    exclusionManifestReady: Boolean(exclusions),
    appServerAvailable: Boolean(appServer?.includes('generate-ts')),
  }
}
