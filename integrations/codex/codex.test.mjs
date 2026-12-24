import assert from 'node:assert/strict'
import { lstat, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile, appendFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import Database from 'better-sqlite3'
import { collectHook, drainHookSpool, HOOK_EVENTS } from './hook-spool.mjs'
import { gitRoot } from './common.mjs'
import { scanCodexSessions } from './rollout.mjs'
import { changeHooks, hookPlan } from './setup.mjs'

const ROOT_ID = '019f7601-df2c-7401-f4a0-c65dc6724351'
const CHILD_ID = '019f7601-df2c-7401-f4a0-c65dc6724352'
const TURN_ID = '019f7601-df2c-7401-f4a0-c65dc6724353'
const STAMP = '2026-12-04T10:15:00.000Z'
const SECRET = 'pretend secret prompt, tool output and private reasoning'

async function directory(t, close = () => {}) {
  const dir = await mkdtemp(join(tmpdir(), 'agent-quarter-codex-test-'))
  t.after(async () => {
    close()
    await rm(dir, { recursive: true, force: true })
  })
  return dir
}

function record(type, payload, ordinal = 0, timestamp = STAMP) {
  return JSON.stringify({ timestamp, ordinal, type, payload }) + '\n'
}

async function makeRollout(codexHome, id, cwd, source = 'vscode') {
  const dir = join(codexHome, 'sessions', '2026', '12', '04')
  await mkdir(dir, { recursive: true })
  const path = join(dir, 'rollout-2026-12-04T21-15-00-' + id + '.jsonl')
  await writeFile(path, record('session_meta', {
    id, cwd, session_id: ROOT_ID, source, base_instructions: SECRET,
  }))
  return path
}

test('local Codex rollouts preserve stable identities, settings and parent relationships without contents', async (t) => {
  const codexHome = await directory(t)
  const cwd = join(codexHome, 'engineering')
  const options = { codexHome, dataDir: codexHome }
  const main = await makeRollout(codexHome, ROOT_ID, cwd)
  const child = await makeRollout(codexHome, CHILD_ID, cwd, { subagent: { thread_spawn: {
    parent_thread_id: ROOT_ID, agent_nickname: 'Quill', agent_role: 'worker',
  } } })
  await appendFile(main,
    record('event_msg', { type: 'task_started', turn_id: TURN_ID }, 1)
    + record('response_item', { type: 'message', content: SECRET }, 2)
    + record('turn_context', { turn_id: TURN_ID, cwd, model: 'gpt-6.2-sol', effort: 'medium', summary: SECRET }, 3)
    + record('event_msg', { type: 'item_completed', turn_id: TURN_ID, item: {
      type: 'SubAgentActivity', id: 'step-1', kind: 'started',
      agent_thread_id: CHILD_ID, model: 'gpt-6-luna', reasoning_effort: 'low',
    } }, 4)
    + record('event_msg', { type: 'item_completed', turn_id: TURN_ID, item: {
      type: 'CommandExecution', id: 'item-2', command: SECRET, aggregated_output: SECRET,
    } }, 5)
    + record('event_msg', { type: 'item_completed', turn_id: TURN_ID, item: {
      type: 'SubAgentActivity', id: 'step-3', kind: 'interacted', agent_thread_id: CHILD_ID,
      message: SECRET,
    } }, 6))
  await appendFile(child, record('event_msg', { type: 'thread_settings_applied', thread_settings: { model: 'gpt-6-luna', reasoning_effort: 'low' } }, 1))
  const events = []
  const onEvent = (event) => { events.push(event) }
  const first = await scanCodexSessions({ ...options, onEvent })
  assert.equal(first.filesScanned, 2)
  assert.equal(new Set(events.map((event) => event.sessionId)).size, 2)
  assert.ok(events.some((event) => event.agentId === CHILD_ID && event.parentAgentId === ROOT_ID && event.payload.name === 'Quill'))
  assert.ok(events.some((event) => event.type === 'subagent.started' && event.payload.model === 'gpt-6-luna' && event.payload.reasoning === 'low'))
  const delegated = events.find((event) => event.type === 'subagent.started')
  assert.equal(delegated.correlationId, TURN_ID)
  assert.equal(delegated.turnId, undefined)
  assert.ok(events.some((event) => event.sessionId === ROOT_ID && event.payload.reasoning === 'medium'))
  assert.ok(events.some((event) => event.payload.tool === 'Command execution'))
  const interaction = events.find((event) => event.type === 'agent.message')
  assert.equal(interaction.agentId, ROOT_ID)
  assert.equal(interaction.recipientAgentId, CHILD_ID)
  assert.equal(interaction.payload.message, undefined)
  assert.ok(!JSON.stringify([first, events]).includes(SECRET))
  const second = await scanCodexSessions({ ...options, state: first.state, onEvent })
  assert.equal(second.eventsEmitted, 0)
  const completion = record('event_msg', { type: 'task_complete', turn_id: TURN_ID, last_agent_message: SECRET }, 6, '2026-12-04T10:15:03.000Z')
  await appendFile(main, completion.slice(0, 90))
  const partial = await scanCodexSessions({ ...options, state: second.state, onEvent })
  assert.equal(partial.eventsEmitted, 0)
  await appendFile(main, completion.slice(90))
  const finished = await scanCodexSessions({ ...options, state: partial.state, onEvent })
  assert.equal(finished.eventsEmitted, 1)
  assert.equal(events.at(-1).sessionId, ROOT_ID)
  assert.equal(events.at(-1).type, 'task.completed')
  assert.equal(events.filter((event) => event.type === 'agent.stopped').length, 0)
})

test('scanner and spool apply both path and session exclusions before saving', async (t) => {
  const dir = await directory(t)
  const excluded = join(dir, 'personal')
  const included = join(dir, 'personal-archive')
  await mkdir(excluded)
  await mkdir(included)
  const configuredPath = process.platform === 'win32' ? excluded.toUpperCase() : excluded
  const manifest = { version: 1, projects: [{ id: 'personal', repositoryRoots: [configuredPath], rules: [] }], sessions: [] }
  await writeFile(join(dir, 'exclusions.json'), JSON.stringify(manifest), { mode: 0o600 })
  await makeRollout(dir, ROOT_ID, excluded)
  const includedRollout = await makeRollout(dir, CHILD_ID, included)
  manifest.sessions.push({ provider: 'codex', instanceId: 'local', sessionId: ROOT_ID })
  await writeFile(join(dir, 'exclusions.json'), JSON.stringify(manifest))
  await appendFile(includedRollout, record('event_msg', { type: 'item_completed', item: {
    type: 'SubAgentActivity', id: 'step-private', kind: 'interacted', agent_thread_id: ROOT_ID,
  } }, 1))
  const events = []
  const scan = await scanCodexSessions({ codexHome: dir, dataDir: dir, onEvent: (event) => events.push(event) })
  assert.deepEqual(events.map((event) => event.sessionId), [CHILD_ID])
  assert.ok(!JSON.stringify(scan.state).includes(ROOT_ID))
  if (process.platform === 'win32') return
  assert.equal(await collectHook({ hook_event_name: 'SessionStart', source: 'startup', session_id: ROOT_ID, cwd: excluded }, { dataDir: dir }), false)
  assert.ok(!await lstat(join(dir, 'codex-spool')).catch(() => null))
  assert.equal(await collectHook({ hook_event_name: 'SessionStart', source: 'startup', session_id: CHILD_ID, cwd: included, prompt: SECRET }, { dataDir: dir }), true)
  const [file] = await readdir(join(dir, 'codex-spool'))
  const queued = join(dir, 'codex-spool', file)
  assert.equal((await lstat(queued)).mode & 0o777, 0o600)
  assert.ok(!(await readFile(queued, 'utf8')).includes(SECRET))
  manifest.sessions.push({ provider: 'codex', instanceId: 'local', sessionId: CHILD_ID })
  await writeFile(join(dir, 'exclusions.json'), JSON.stringify(manifest))
  const report = await drainHookSpool({ dataDir: dir, onEvent: () => assert.fail('Excluded event escaped queue checks') })
  assert.equal(report.eventsDiscarded, 1)
  assert.deepEqual(await readdir(join(dir, 'codex-spool')), [])
  const rescan = await scanCodexSessions({ codexHome: dir, dataDir: dir, state: scan.state })
  assert.deepEqual(rescan.state.files, {})
})

test('chat labels and model defaults refresh without rollout changes or prompt copies', async (t) => {
  let db
  const codexHome = await directory(t, () => db?.close())
  const privateRoot = join(codexHome, 'excluded')
  await makeRollout(codexHome, ROOT_ID, codexHome)
  await makeRollout(codexHome, CHILD_ID, codexHome, { subagent: { thread_spawn: { parent_thread_id: ROOT_ID } } })
  const excludedRollout = await makeRollout(codexHome, TURN_ID, privateRoot)
  db = new Database(join(codexHome, 'state_5.sqlite'))
  db.exec(`CREATE TABLE threads (id TEXT PRIMARY KEY, name TEXT, title TEXT, first_user_message TEXT, preview TEXT,
    agent_nickname TEXT, model TEXT, reasoning_effort TEXT)`)
  const insert = db.prepare('INSERT INTO threads VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  insert.run(ROOT_ID, 'Review the office layout', SECRET, SECRET, SECRET, null, 'gpt-6.2-sol', 'medium')
  insert.run(CHILD_ID, null, SECRET.slice(0, 18), '\n' + SECRET, '', 'Quill', 'gpt-6-luna', 'low')
  insert.run(TURN_ID, 'Excluded title', '', '', '', null, null, null)
  const events = []
  const options = { codexHome, dataDir: codexHome, isExcluded: (candidate) => candidate.cwd === privateRoot,
    onEvent: (event) => events.push(event) }
  const initial = await scanCodexSessions(options)
  const parent = events.find((event) => event.sessionId === ROOT_ID && event.type === 'agent.metadata_updated')
  const child = events.find((event) => event.sessionId === CHILD_ID && event.type === 'agent.metadata_updated')
  assert.equal(parent.payload.sessionTitle, 'Review the office layout')
  assert.equal(parent.payload.sessionModel, 'gpt-6.2-sol')
  assert.equal(parent.payload.sessionReasoning, 'medium')
  assert.equal(parent.payload.task, undefined)
  assert.equal(child.payload.name, 'Quill')
  assert.equal(child.payload.sessionTitle, null)
  assert.equal(child.parentAgentId, ROOT_ID)
  assert.ok(!JSON.stringify(events).includes(SECRET.slice(0, 18)))
  assert.ok(!JSON.stringify(events).includes('Excluded title'))
  assert.ok(!JSON.stringify(initial.state).includes('Review the office layout'))
  const previousEventCount = events.length
  await rm(excludedRollout)
  db.prepare('UPDATE threads SET name = ? WHERE id = ?').run('Validate the office layout', ROOT_ID)
  const renamed = await scanCodexSessions({ ...options, state: initial.state })
  assert.equal(renamed.filesScanned, 0)
  assert.equal(renamed.eventsEmitted, 1)
  assert.equal(events.length, previousEventCount + 1)
  assert.equal(events.at(-1).payload.sessionTitle, 'Validate the office layout')
  assert.equal(events.at(-1).sessionId, ROOT_ID)
  assert.notEqual(events.at(-1).id, parent.id)
  assert.equal((await scanCodexSessions({ ...options, state: renamed.state })).eventsEmitted, 0)
  db.prepare('UPDATE threads SET name = NULL WHERE id = ?').run(ROOT_ID)
  assert.equal((await scanCodexSessions({ ...options, state: renamed.state })).eventsEmitted, 1)
  assert.equal(events.at(-1).payload.sessionTitle, null)
})

test('bounded scans rotate across files and recover model settings outside a long rollout tail', async (t) => {
  const codexHome = await directory(t)
  const first = await makeRollout(codexHome, ROOT_ID, codexHome)
  await appendFile(first,
    record('response_item', { type: 'message', content: 'x'.repeat(225 * 1024) }, 1)
    + record('turn_context', { model: 'gpt-6.2-sol', effort: 'high' }, 2)
    + record('response_item', { type: 'message', content: 'x'.repeat(800 * 1024) }, 3))
  await makeRollout(codexHome, CHILD_ID, codexHome)
  const events = []
  const options = { codexHome, dataDir: codexHome, maxFiles: 1, onEvent: (event) => events.push(event) }
  let state
  for (let i = 0; i < 3; i++) {
    const scan = await scanCodexSessions({ ...options, state })
    assert.ok(scan.filesScanned <= 1)
    state = scan.state
  }
  assert.equal(events.filter((event) => event.type === 'agent.discovered').length, 2)
  assert.ok(events.some((event) => event.sessionId === ROOT_ID && event.payload.model === 'gpt-6.2-sol'))
})

test('native read receipts refresh and the rollout retains only bounded notices', async (t) => {
  let db
  const codexHome = await directory(t, () => db?.close())
  const rollout = await makeRollout(codexHome, ROOT_ID, codexHome)
  db = new Database(join(codexHome, 'state_5.sqlite'))
  db.exec('CREATE TABLE threads (id TEXT, name TEXT); CREATE TABLE thread_read_receipts (thread_id TEXT, first_unread_turn TEXT, last_published_turn TEXT)')
  db.prepare('INSERT INTO threads VALUES (?, ?)').run(ROOT_ID, 'Check office permissions')
  db.prepare('INSERT INTO thread_read_receipts VALUES (?, ?, ?)').run(ROOT_ID, TURN_ID, TURN_ID)
  await appendFile(rollout,
    record('event_msg', { type: 'task_started', turn_id: TURN_ID }, 1)
    + record('turn_context', { turn_id: TURN_ID, collaboration_mode: { mode: 'plan', settings: { instructions: SECRET } } }, 2)
    + record('response_item', {
      type: 'function_call', name: 'request_user_input_async', call_id: 'call-input',
      arguments: JSON.stringify({ questions: [{ question: 'Which room should we use?', options: [SECRET] }] }),
    }, 3))
  const events = []
  const options = { codexHome, dataDir: codexHome, onEvent: (event) => events.push(event) }
  const first = await scanCodexSessions(options)
  assert.equal(events.find((event) => event.payload.planMode)?.turnId, TURN_ID)
  assert.equal(events.find((event) => event.payload.requestKind === 'question')?.payload.message, 'Which room should we use?')
  assert.equal(events.at(-1).payload.codexReadReceipt.firstUnreadTurn, TURN_ID)
  await appendFile(rollout,
    record('response_item', { type: 'function_call_output', call_id: 'unrelated', output: SECRET }, 4)
    + record('response_item', { type: 'function_call_output', call_id: 'call-input', output: SECRET }, 5)
    + record('event_msg', { type: 'task_complete', turn_id: TURN_ID, last_agent_message: 'Office access updated.\n\n' + SECRET }, 6))
  const second = await scanCodexSessions({ ...options, state: first.state })
  assert.deepEqual(events.filter((event) => event.type === 'approval.resolved').map((event) => event.correlationId), ['call-input'])
  assert.equal(events.at(-1).payload.message, 'Office access updated.')
  assert.ok(!JSON.stringify([first.state, second.state, events]).includes(SECRET))
  db.exec('UPDATE thread_read_receipts SET first_unread_turn = NULL')
  const read = await scanCodexSessions({ ...options, state: second.state })
  assert.equal(read.filesScanned, 0)
  assert.equal(events.at(-1).payload.codexReadReceipt.firstUnreadTurn, null)
  db.exec("UPDATE thread_read_receipts SET first_unread_turn = 'unrecognized-value'")
  await scanCodexSessions({ ...options, state: read.state })
  assert.equal(events.at(-1).payload.codexReadReceipt, undefined)
})

test('outage preserves durable events and later delivery is idempotent', { skip: process.platform === 'win32' && 'POSIX hook spool' }, async (t) => {
  const dataDir = await directory(t)
  const options = { dataDir }
  const input = { hook_event_name: 'PermissionRequest', cwd: dataDir, session_id: ROOT_ID, tool_name: 'Bash', tool_input: { command: SECRET } }
  assert.equal(await collectHook(input, options), false)
  await writeFile(join(dataDir, 'exclusions.json'), JSON.stringify({ version: 1, projects: [], sessions: [] }))
  await collectHook(input, options)
  await assert.rejects(drainHookSpool({ ...options, onEvent: () => { throw Error('offline') } }), /offline/)
  const events = []
  const retry = await drainHookSpool({ ...options, onEvent: (event) => events.push(event) })
  assert.equal(retry.eventsEmitted, 1)
  assert.equal(events[0].type, 'approval.requested')
  assert.ok(!JSON.stringify(events).includes(SECRET))
  assert.equal((await drainHookSpool({ ...options, onEvent: () => assert.fail() })).eventsEmitted, 0)
})

test('hook setup previews, backs up and preserves unrelated hooks on removal', async (t) => {
  const codexHome = await directory(t)
  const path = join(codexHome, 'hooks.json')
  const original = { description: 'Existing hooks', hooks: { SessionStart: [{ matcher: 'startup', hooks: [
    { type: 'command', command: 'other-observer', timeout: 3 },
  ] }], PreCompact: [{ hooks: [{ type: 'command', command: 'compact' }] }] } }
  const content = JSON.stringify(original)
  await writeFile(path, content, { mode: 0o600 })
  const options = { codexHome, dataDir: join(codexHome, "space and 'quote"), verifyCapability: false }
  if (process.platform === 'win32') {
    await assert.rejects(hookPlan(options), /Use local session import on Windows/)
    await assert.rejects(changeHooks({ ...options, apply: true }), /Use local session import on Windows/)
    assert.equal(await readFile(path, 'utf8'), content)
    return
  }
  assert.equal((await hookPlan(options)).changed.length, HOOK_EVENTS.length)
  assert.equal(await readFile(path, 'utf8'), content)
  await assert.rejects(changeHooks(options), /--apply/)
  const created = await changeHooks({ ...options, apply: true })
  assert.equal(await readFile(created.backup, 'utf8'), content)
  assert.equal((await lstat(created.backup)).mode & 0o777, 0o600)
  const withHooks = JSON.parse(await readFile(path, 'utf8'))
  assert.deepEqual(withHooks.hooks.SessionStart[0], original.hooks.SessionStart[0])
  assert.equal(withHooks.hooks.SessionStart[1].hooks[0].timeout, 1)
  assert.equal((await changeHooks({ ...options, apply: true })).changed.length, 0)
  await changeHooks({ ...options, action: 'uninstall', apply: true })
  assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), original)
  await rm(path)
  await symlink(created.backup, path)
  await assert.rejects(changeHooks({ ...options, apply: true }), /regular file/)
  assert.equal(await readFile(created.backup, 'utf8'), content)
})

test('Git linked worktrees map to the common checkout', async (t) => {
  const dir = await directory(t)
  const main = join(dir, 'project')
  const git = join(main, '.git')
  const linkedGit = join(git, 'worktrees', 'review')
  const worktree = join(dir, 'review')
  await mkdir(linkedGit, { recursive: true })
  await mkdir(join(worktree, 'src'), { recursive: true })
  await writeFile(join(worktree, '.git'), 'gitdir: ' + linkedGit + '\n')
  await writeFile(join(linkedGit, 'commondir'), '../..\n')
  assert.equal(await gitRoot(join(worktree, 'src')), main)
})

test('plan revisions emit just a tool marker and leave explicit Plan mode alone', async (t) => {
  const codexHome = await directory(t)
  const path = await makeRollout(codexHome, ROOT_ID, codexHome)
  await appendFile(path, record('response_item', {
    type: 'function_call', name: 'update_plan', arguments: SECRET, call_id: 'plan-123',
  }))
  const events = []
  const { state } = await scanCodexSessions({ codexHome, dataDir: codexHome, onEvent: e => events.push(e) })
  const revision = events.find(e => e.payload.tool === 'update_plan')
  assert.equal(revision?.type, 'agent.metadata_updated')
  assert.equal(revision.payload.planMode, undefined)
  assert.ok(!JSON.stringify([state, events]).includes(SECRET))
})
