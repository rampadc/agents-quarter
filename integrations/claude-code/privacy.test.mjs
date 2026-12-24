import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { loadClaudeCode } from '../../server/claude-code.ts'
import { groupSchema, projectSchema } from '../../server/domain.ts'
import { Store } from '../../server/store.ts'
import { collectHook, drainHookSpool } from './hook.mjs'

const posix = { skip: process.platform === 'win32' && 'POSIX hook queue' }

async function linkedDesk(t) {
  const dataDir = await realpath(await mkdtemp(join(tmpdir(), 'claude-code-privacy-')))
  const root = join(dataDir, 'work')
  const relay = join(root, 'relay')
  const alias = join(root, 'alias')
  await mkdir(join(relay, '.git'), { recursive: true })
  await symlink(relay, alias)
  const store = new Store(':memory:', dataDir)
  t.after(async () => { store.close(); await rm(dataDir, { recursive: true, force: true }) })
  store.saveGroup(groupSchema.parse({ id: 'office', name: 'Office', kind: 'organization' }))
  store.saveProject(projectSchema.parse({ id: 'relay', name: 'Relay', groupId: 'office', repositoryRoots: [relay] }))
  const protect = (visibility, route = { paths: [alias] }) => store.saveProject(projectSchema.parse({
    id: 'private', name: 'Private', groupId: 'office', visibility, ...route,
  }))
  const queue = () => collectHook({
    hook_event_name: 'Stop', session_id: 'fixture', cwd: alias, last_assistant_message: 'Synthetic answer',
  }, { dataDir, roots: [root] })
  const collector = await loadClaudeCode(store, dataDir, () => {})
  const events = () => store.db.prepare('SELECT data FROM events').all().map(({ data }) => JSON.parse(data))
  return { dataDir, relay, alias, protect, queue, collector, store, events }
}

test('an exclusion added after queueing still covers the original path after the link is removed', posix, async (t) => {
  const { alias, protect, queue, collector, store, events } = await linkedDesk(t)
  assert.equal(await queue(), true)
  await unlink(alias)
  protect('excluded')
  await collector.scan()
  assert.deepEqual(events(), [])
  assert.deepEqual(store.office().workers, [])
})

test('the spool applies the latest alias exclusion even without a service callback for exclusions', posix, async (t) => {
  const { dataDir, protect, queue } = await linkedDesk(t)
  assert.equal(await queue(), true)
  protect('excluded')
  const report = await drainHookSpool({ dataDir, onEvent: () => assert.fail('excluded answer delivered') })
  assert.equal(report.eventsDiscarded, 1)
})

test('the service checks the original repository even if the manifest predates the exclusion', posix, async (t) => {
  const { dataDir, alias, protect, queue, collector, events } = await linkedDesk(t)
  const manifest = join(dataDir, 'exclusions.json')
  const previous = await readFile(manifest)
  assert.equal(await queue(), true)
  protect('excluded', { rules: [{ field: 'repositoryRoot', pattern: alias }] })
  await writeFile(manifest, previous)
  await collector.scan()
  assert.deepEqual(events(), [])
})

test('a malformed original path is discarded instead of falling back to the visible relay', posix, async (t) => {
  const { dataDir, queue, collector, events } = await linkedDesk(t)
  assert.equal(await queue(), true)
  const spool = join(dataDir, 'claude-code-spool')
  const [name] = await readdir(spool)
  const file = join(spool, name)
  const event = JSON.parse(await readFile(file, 'utf8'))
  event.originalPath.cwd = 'relative'
  await writeFile(file, JSON.stringify(event))
  await collector.scan()
  assert.deepEqual(events(), [])
  assert.deepEqual(await readdir(spool), [])
})

test('a hidden alias keeps the answer in its hidden project and out of the visible relay', posix, async (t) => {
  const { relay, alias, protect, queue, collector, store, events } = await linkedDesk(t)
  protect('hidden')
  assert.equal(await queue(), true)
  await collector.scan()
  const [event] = events()
  assert.equal(event.projectId, 'private')
  assert.equal(event.payload.cwd, relay)
  assert.ok(!JSON.stringify(event).includes(alias))
  assert.deepEqual(store.office().workers, [])
  assert.deepEqual(store.office().events, [])
})

test('a visible alias reaches the office with only its real folder and repository', posix, async (t) => {
  const { relay, alias, queue, collector, store, events } = await linkedDesk(t)
  assert.equal(await queue(), true)
  await collector.scan()
  const [event] = events()
  assert.equal(event.projectId, 'relay')
  assert.equal(event.payload.cwd, relay)
  assert.equal(event.payload.repositoryRoot, relay)
  assert.equal(store.office().workers[0].completion.message, 'Synthetic answer')
  assert.ok(!JSON.stringify([event, store.office()]).includes(alias))
})
