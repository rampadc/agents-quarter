import { randomUUID } from 'node:crypto'
import { lstat, mkdir, open, opendir, rename, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { absolutePath, excludedBy, identifier, INSTANCE_ID, readExclusions, readSmallFile, resolutionFor } from './codex/common.mjs'

const MAX_SPOOL_EVENTS = 4096
const MAX_EVENT_BYTES = 12 * 1024
const EVENT_FILE = /^[a-z-]+-[a-f0-9]{40}\.json$/
const TEMP_FILE = /^\.[a-f0-9-]{36}\.tmp$/
const spoolPath = (provider, dataDir) => join(dataDir, provider + '-spool')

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

export async function pendingEvents(provider, dataDir) {
  return (await queueNames(spoolPath(provider, dataDir)).catch(() => [])).length
}

/** Saves one event for the service. Every candidate is checked against the exclusions again just before the event becomes visible. */
export async function queueEvent(event, candidates, dataDir) {
  const serialized = JSON.stringify(event)
  if (Buffer.byteLength(serialized) > MAX_EVENT_BYTES || !await privateDirectory(dataDir)) return false
  const dir = spoolPath(event.provider, dataDir)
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
    if (!latest || candidates.some((candidate) => excludedBy(latest, candidate))) return false
    await rename(temporary, destination)
    return true
  } finally {
    await unlink(temporary).catch(() => {})
  }
}

function validSpoolEvent(event, name, provider, types, closing) {
  return event?.version === 1 && event.provider === provider && event.instanceId === INSTANCE_ID
    && event.id + '.json' === name && types.includes(event.type) && Number.isFinite(Date.parse(event.occurredAt))
    && Boolean(identifier(event.sessionId) && event.payload)
    && (provider !== 'claude-code' || event.originalPath === undefined || (
      absolutePath(event.originalPath?.cwd)
      && (event.originalPath.repositoryRoot === undefined || absolutePath(event.originalPath.repositoryRoot))
    ))
    && (absolutePath(event.payload.cwd) || (
      closing.includes(event.type) && event.originalPath === undefined && !Object.keys(event.payload).length
    ))
}

/** Hands queued events to the service, oldest first, and removes each one once it is stored. Only `closing` types may arrive with no folder. */
export async function drainSpool(provider, types, { dataDir, limit = 128, closing = [], isExcluded, onEvent } = {}) {
  const manifest = await readExclusions(dataDir)
  const report = { eventsEmitted: 0, eventsDiscarded: 0, eventsPending: 0 }
  const dir = spoolPath(provider, dataDir)
  const names = await queueNames(dir, MAX_SPOOL_EVENTS + 1, true).catch(() => [])
  report.eventsPending = names.length
  if (!manifest || typeof onEvent !== 'function') return report
  // Names are hashes, so the oldest are only known once every event has been read.
  const queue = []
  for (const name of names) {
    const path = join(dir, name)
    // Partial and malformed files never reach the workforce controller.
    const event = await readSmallFile(path, MAX_EVENT_BYTES).then(JSON.parse).catch(() => undefined)
    queue.push({ path, event: validSpoolEvent(event, name, provider, types, closing) ? event : undefined })
  }
  queue.sort((a, b) => Date.parse(a.event?.occurredAt ?? 0) - Date.parse(b.event?.occurredAt ?? 0))
  for (const { path, event } of queue.slice(0, Math.max(1, limit))) {
    const candidate = event && resolutionFor(event)
    const original = provider === 'claude-code' && event?.originalPath ? {
      ...candidate, cwd: event.originalPath.cwd, repositoryRoot: event.originalPath.repositoryRoot,
    } : undefined
    if (!event || excludedBy(manifest, candidate) || (original && excludedBy(manifest, original))
      || await isExcluded?.(candidate) || (original && await isExcluded?.(original))) {
      report.eventsDiscarded++
    } else {
      if (original) {
        delete event.originalPath
        await onEvent(event, original)
      } else {
        await onEvent(event)
      }
      report.eventsEmitted++
    }
    await unlink(path).catch((error) => { if (error.code !== 'ENOENT') throw error })
    report.eventsPending--
  }
  return report
}
