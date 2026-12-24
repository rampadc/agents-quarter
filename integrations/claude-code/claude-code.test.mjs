import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { groupSchema, projectSchema } from '../../server/domain.ts'
import { loadClaudeCode } from '../../server/claude-code.ts'
import { Store } from '../../server/store.ts'
import { collectHook as collectCodexHook } from '../codex/hook-spool.mjs'
import { collectHook, drainHookSpool, HOOK_EVENTS } from './hook.mjs'
import { hookSettings, selfTest } from './setup.mjs'

// Made-up messages in the shape https://code.claude.com/docs/en/hooks describes. None came from a real session.
const SECRET = 'sk-proj-madeupmadeupmadeup'
const SESSION = '5f0c1c0e-0000-4000-8000-000000000001'
const HOOK = fileURLToPath(new URL('../../scripts/claude-code-hook.mjs', import.meta.url))
const posix = { skip: process.platform === 'win32' && 'POSIX hook queue' }

async function desk(t) {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'agent-quarter-claude-code-test-')))
  const root = join(dir, 'work')
  const project = join(root, 'relay')
  await mkdir(join(project, '.git'), { recursive: true })
  const dataDir = join(dir, 'data')
  await mkdir(dataDir, { mode: 0o700 })
  const store = new Store(join(dataDir, 'test.sqlite'), dataDir)
  store.saveGroup(groupSchema.parse({ id: 'quarter', name: 'Night Desk', kind: 'organization' }))
  store.saveProject(projectSchema.parse({ id: 'relay', name: 'Relay', groupId: 'quarter', repositoryRoots: [project] }))
  store.writeExclusions()
  t.after(async () => { store.close(); await rm(dir, { recursive: true, force: true }) })
  const collector = await loadClaudeCode(store, dataDir, () => {})
  let second = 0
  const started = Date.now() - 60_000
  const message = (hook_event_name, extra = {}) => ({
    hook_event_name, session_id: SESSION, prompt_id: 'prompt-1', cwd: project, permission_mode: 'default',
    transcript_path: `/nowhere/${SECRET}.jsonl`, ...extra,
  })
  const at = (hook, offset, extra) => collectHook(message(hook, extra), { dataDir, roots: [root], now: new Date(started + offset) })
  const send = (hook, extra) => collectHook(message(hook, extra), { dataDir, roots: [root], now: new Date(started + 1000 * second++) })
  const workers = async () => { await collector.scan(); return store.office().workers }
  return { dir, root, project, dataDir, store, collector, message, send, at, workers }
}

test('a session goes from arrival to question to finished answer', posix, async (t) => {
  const { store, send, workers } = await desk(t)
  await send('SessionStart', { source: 'startup', model: 'claude-example-5[1m]', prompt_id: undefined })
  let [worker] = await workers()
  assert.deepEqual([worker.name, worker.provider, worker.projectId, worker.status, worker.model],
    ['Claude Code session', 'claude-code', 'relay', 'idle', 'claude-example-5'])

  await send('UserPromptSubmit', { prompt: SECRET })
  ;[worker] = await workers()
  assert.equal(worker.status, 'analysing')
  assert.equal(worker.task, null, 'the prompt is never shown as a task')

  await send('PreToolUse', { tool_name: 'Bash', tool_use_id: 'call-1', tool_input: { command: SECRET }, effort: { level: 'high' } })
  ;[worker] = await workers()
  assert.deepEqual([worker.status, worker.reasoning], ['executing tools', 'high'])
  await send('PostToolUse', { tool_name: 'Bash', tool_use_id: 'call-1', tool_input: { command: SECRET }, tool_response: SECRET })

  const ask = { tool_name: 'AskUserQuestion', tool_use_id: 'call-2', tool_input: { questions: [{ question: 'Which fixture stays?', header: SECRET, options: [{ label: SECRET }] }] } }
  await send('PreToolUse', ask)
  assert.equal(await send('PermissionRequest', { ...ask, tool_use_id: undefined }), false)
  ;[worker] = await workers()
  assert.equal(worker.status, 'waiting for human input')
  assert.deepEqual([worker.attention.kind, worker.attention.message], ['question', 'Which fixture stays?'])
  await send('PostToolUse', { ...ask, tool_response: { answers: SECRET } })
  ;[worker] = await workers()
  assert.deepEqual([worker.status, worker.attention], ['analysing', null])

  await send('Stop', { last_assistant_message: `Parser ready. token=${SECRET}\n\nPrivate detail` })
  await send('SessionEnd', { reason: 'other' })
  ;[worker] = await workers()
  assert.equal(worker.status, 'inactive')
  assert.deepEqual([worker.completion.message, worker.completion.unread], ['Parser ready. [redacted]', true])
  assert.equal(store.office().workers.length, 1)
})

test('a permission request clears when that tool finishes, and not before', posix, async (t) => {
  const { send, workers } = await desk(t)
  await send('UserPromptSubmit')
  for (const outcome of ['PostToolUse', 'PostToolUseFailure', 'Interrupt']) {
    await send('PreToolUse', { tool_name: 'Bash', tool_use_id: outcome + '-1' })
    await send('PermissionRequest', { tool_name: 'Bash', tool_input: { command: SECRET } })
    await send('PostToolUse', { tool_name: 'Read', tool_use_id: outcome + '-2' })
    const [waiting] = await workers()
    assert.deepEqual([waiting.status, waiting.attention.kind, waiting.attention.tool], ['waiting for human input', 'approval', 'Bash'])
    await send(outcome, outcome === 'Interrupt' ? { source: 'user', reason: 'permission_denied' } : { tool_name: 'Bash', tool_use_id: outcome + '-1' })
    const [settled] = await workers()
    assert.deepEqual([settled.status, settled.attention], [outcome === 'Interrupt' ? 'interrupted' : 'analysing', null])
  }
})

test('a turn that stops twice is working in between and finishes with the last answer', posix, async (t) => {
  const { send, workers } = await desk(t)
  await send('UserPromptSubmit')
  await send('Stop', { last_assistant_message: 'First' })
  await send('PreToolUse', { tool_name: 'Read', tool_use_id: 'again' })
  assert.equal((await workers())[0].status, 'executing tools')
  await send('Stop', { last_assistant_message: 'Second', stop_hook_active: true })
  const [worker] = await workers()
  assert.deepEqual([worker.status, worker.completion.message], ['completed', 'Second'])
  await send('UserPromptSubmit', { prompt_id: 'prompt-2' })
  await send('StopFailure', { prompt_id: 'prompt-2', error: 'rate_limit', last_assistant_message: SECRET })
  assert.equal((await workers())[0].status, 'failed')
})

test('planning is shown only while the turn is in plan mode', posix, async (t) => {
  const { send, workers } = await desk(t)
  await send('UserPromptSubmit', { permission_mode: 'plan' })
  assert.equal((await workers())[0].status, 'planning')
  await send('PreToolUse', { tool_name: 'Edit', tool_use_id: 'edit', permission_mode: 'acceptEdits' })
  assert.equal((await workers())[0].status, 'executing tools')
})

test('subagents sit with their parent and internal agents never get a desk', posix, async (t) => {
  const { send, workers } = await desk(t)
  const helper = { agent_id: 'agent-1', agent_type: 'Explore' }
  await send('UserPromptSubmit')
  await send('SubagentStart', helper)
  await send('PreToolUse', { ...helper, tool_name: 'Grep', tool_use_id: 'child-call', model: 'claude-small-5' })
  assert.equal(await send('SubagentStop', { agent_id: 'internal', agent_type: '' }), false)
  assert.equal(await send('SubagentStop', { agent_type: 'Explore' }), false)
  await send('SubagentStop', { agent_id: 'side-question', agent_type: 'reviewer' })
  let crew = await workers()
  const parent = crew.find(({ type }) => type === 'contractor')
  let child = crew.find(({ type }) => type === 'subagent')
  assert.equal(crew.length, 2)
  assert.deepEqual([child.parentId, child.name, child.role, child.model, child.status],
    [parent.id, 'Claude Code subagent', 'Explore', 'claude-small-5', 'executing tools'])
  assert.equal(parent.status, 'analysing')
  await send('SubagentStop', { ...helper, last_assistant_message: SECRET })
  crew = await workers()
  child = crew.find(({ type }) => type === 'subagent')
  assert.deepEqual([child.status, child.completion.message], ['completed', null])
})

test('only approved folders are recorded, and a link cannot lead out of one', posix, async (t) => {
  const { dir, root, project, dataDir, message, send } = await desk(t)
  const outside = join(dir, 'work-private')
  await mkdir(outside)
  await symlink(outside, join(root, 'link'))
  for (const cwd of [outside, join(root, 'link'), join(root, 'missing'), 'relative', undefined])
    assert.equal(await send('SessionStart', { cwd }), false, String(cwd))
  assert.equal(await collectHook(message('SessionStart'), { dataDir }), false, 'no approved folder')
  assert.equal(await send('SessionStart', { cwd: project }), true)
})

test('an excluded project leaves nothing in the queue, by its own path or through a link', posix, async (t) => {
  const { root, project, dataDir, store, send, workers } = await desk(t)
  await send('SessionStart')
  store.saveProject({ ...store.get('projects', 'relay'), visibility: 'excluded' })
  assert.deepEqual(await workers(), [], 'an event queued before the exclusion is dropped')
  await symlink(project, join(root, 'alias'))
  assert.equal(await send('SessionStart'), false)
  assert.equal(await send('SessionStart', { cwd: join(root, 'alias') }), false)
  assert.deepEqual(await readdir(join(dataDir, 'claude-code-spool')), [])
  assert.equal(store.db.prepare('SELECT count(*) AS n FROM events').get().n, 0)
})

test('replays, malformed files and unknown versions add nobody', posix, async (t) => {
  const { dataDir, store, send, workers } = await desk(t)
  await send('UserPromptSubmit')
  const queue = join(dataDir, 'claude-code-spool')
  const [name] = await readdir(queue)
  const record = await readFile(join(queue, name), 'utf8')
  await workers()
  const events = () => store.db.prepare('SELECT count(*) AS n FROM events').get().n
  assert.equal(events(), 1)
  await writeFile(join(queue, name), record)
  await workers()
  assert.equal(events(), 1, 'the same record twice is one event')

  const fake = (digit) => `claude-code-${digit.repeat(40)}`
  const changed = (digit, extra) => writeFile(join(queue, fake(digit) + '.json'), JSON.stringify({ ...JSON.parse(record), id: fake(digit), sessionId: 'intruder', ...extra }))
  await writeFile(join(queue, fake('a') + '.json'), record.slice(0, 80))
  await changed('b', { version: 2 })
  await changed('c', { provider: 'codex' })
  await changed('d', { type: 'agent.delegated' })
  await changed('e', { occurredAt: 'yesterday' })
  const report = await drainHookSpool({ dataDir, onEvent: () => assert.fail('a bad record was accepted') })
  assert.deepEqual([report.eventsEmitted, report.eventsDiscarded, report.eventsPending], [0, 5, 0])
  assert.equal((await workers()).length, 1)
})

test('two providers with the same session ID stay two workers', posix, async (t) => {
  const { dataDir, message, send, store, workers } = await desk(t)
  await send('SessionStart')
  await collectCodexHook(message('SessionStart', { source: 'startup' }), { dataDir })
  const { drainHookSpool: drainCodex } = await import('../codex/hook-spool.mjs')
  const { eventSchema } = await import('../../server/domain.ts')
  await drainCodex({ dataDir, onEvent: (event) => store.insertEvents([eventSchema.parse(event)]) })
  const crew = await workers()
  assert.deepEqual(crew.map(({ provider }) => provider).sort(), ['claude-code', 'codex'])
})

test('the hook script stays silent, always succeeds and keeps no private text', posix, async (t) => {
  const { root, dataDir, message, workers } = await desk(t)
  const run = (input) => spawnSync(process.execPath, [HOOK, '--data-dir', dataDir, '--root', root], { input, encoding: 'utf8' })
  const secretFields = {
    prompt: SECRET, tool_name: 'Bash', tool_use_id: 'call', tool_input: { command: SECRET, env: SECRET }, tool_response: SECRET + 'x'.repeat(1024 * 1024),
    error: SECRET, reason: SECRET, session_title: SECRET, last_assistant_message: `Done with ${SECRET}`, agent_transcript_path: SECRET, background_tasks: [{ command: SECRET }],
  }
  const inputs = [...HOOK_EVENTS.map((hook) => JSON.stringify(message(hook, secretFields))), '', '{', '[]', 'null', '{"hook_event_name":"Unknown"}', 'x'.repeat(9 * 1024 * 1024)]
  for (const input of inputs) {
    const { status, stdout, stderr } = run(input)
    assert.deepEqual([status, stdout, stderr], [0, '', ''], input.slice(0, 60))
  }
  const queue = join(dataDir, 'claude-code-spool')
  assert.ok((await readdir(queue)).length > 5)
  for (const name of await readdir(queue)) assert.ok(!(await readFile(join(queue, name), 'utf8')).includes(SECRET))
  assert.ok(!JSON.stringify(await workers()).includes(SECRET))
  for (const name of (await readdir(dataDir)).filter((file) => file.startsWith('test.sqlite')))
    assert.ok(!(await readFile(join(dataDir, name))).includes(SECRET), name)
})

test('a data directory that others can open is never written to', posix, async (t) => {
  const { dataDir, send } = await desk(t)
  await chmod(dataDir, 0o755)
  assert.equal(await send('SessionStart'), false)
})

test('printed settings only observe, quote awkward folders and run as printed', posix, async (t) => {
  const { root, dataDir, message } = await desk(t)
  const awkward = join(root, `it's $(here)`)
  await mkdir(awkward)
  const { hooks } = await hookSettings({ roots: [awkward], dataDir })
  assert.deepEqual(Object.keys(hooks), HOOK_EVENTS)
  for (const [{ hooks: [handler] }] of Object.values(hooks)) assert.equal(handler.async, true)
  execFileSync('/bin/sh', ['-c', hooks.SessionStart[0].hooks[0].command], { input: JSON.stringify(message('SessionStart', { cwd: awkward })) })
  assert.equal((await readdir(join(dataDir, 'claude-code-spool'))).length, 1)
  await assert.rejects(hookSettings({ roots: [], dataDir }), /--root/)
  await assert.rejects(hookSettings({ roots: ['/'], dataDir }), /whole disk/)
  assert.deepEqual(await selfTest(), { synthetic: true, passed: true })
})

test('an exclusion added later catches work queued through a link', posix, async (t) => {
  const { root, project, store, send, workers } = await desk(t)
  const secret = join(project, 'secret')
  await mkdir(join(secret, 'sub'), { recursive: true })
  await symlink(join(secret, 'sub'), join(root, 'alias'))
  assert.equal(await send('SessionStart', { cwd: join(root, 'alias') }), true)
  store.saveProject(projectSchema.parse({ id: 'secret', name: 'Secret', visibility: 'excluded', paths: [secret] }))
  assert.deepEqual(await workers(), [])
  assert.equal(store.db.prepare('SELECT count(*) AS n FROM events').get().n, 0)
})

test('an exclusion rule on the repository applies through a link', posix, async (t) => {
  const { root, project, store, send } = await desk(t)
  await mkdir(join(project, 'sub'))
  await symlink(join(project, 'sub'), join(root, 'alias'))
  store.saveProject(projectSchema.parse({ id: 'rule', name: 'Rule', visibility: 'excluded', rules: [{ field: 'repositoryRoot', pattern: '**/relay' }] }))
  assert.equal(await send('SessionStart', { cwd: join(root, 'alias') }), false)
})

test('work that ends outside the approved folders closes its worker and records nothing else', posix, async (t) => {
  const { dir, project, dataDir, store, send, workers } = await desk(t)
  const outside = { cwd: dir, last_assistant_message: SECRET }
  await send('UserPromptSubmit')
  await send('PermissionRequest', { tool_name: 'Bash' })
  assert.equal((await workers())[0].status, 'waiting for human input')
  assert.equal(await send('PostToolUse', { ...outside, tool_name: 'Bash' }), false)
  await send('Stop', outside)
  const [name] = await readdir(join(dataDir, 'claude-code-spool'))
  assert.deepEqual(JSON.parse(await readFile(join(dataDir, 'claude-code-spool', name), 'utf8')).payload, {})
  let [worker] = await workers()
  assert.deepEqual([worker.status, worker.projectId, worker.completion.message], ['completed', 'relay', null])
  await rm(project, { recursive: true })
  await send('SessionEnd')
  ;[worker] = await workers()
  assert.equal(worker.status, 'inactive')
  await send('Stop', { ...outside, session_id: 'elsewhere' })
  assert.equal((await workers()).length, 1, 'a session never seen here stays unseen')
  assert.ok(!JSON.stringify(store.db.prepare('SELECT data FROM events').all()).includes('elsewhere'))
})

test('a backlog is stored oldest first, so the last stop still counts', posix, async (t) => {
  const { dataDir, at, workers } = await desk(t)
  await at('UserPromptSubmit', 0)
  await at('Stop', 1)
  await at('UserPromptSubmit', 2, { prompt_id: 'prompt-2' })
  for (let call = 0; call < 300; call++) await at('PreToolUse', 3 + call, { prompt_id: 'prompt-2', tool_name: 'Read', tool_use_id: `call-${call}` })
  await at('Stop', 400, { prompt_id: 'prompt-2' })
  await assert.rejects(drainHookSpool({ dataDir, onEvent: ({ type, turnId }) => { throw new Error(`${type} ${turnId}`) } }), /task.started prompt-1/)
  let crew
  for (let round = 0; round < 3; round++) crew = await workers()
  assert.equal(crew[0].status, 'completed')
  assert.equal((await readdir(join(dataDir, 'claude-code-spool'))).length, 0)
})

test('an event the store can never accept does not block the rest, and a real failure is reported', posix, async (t) => {
  const { root, dataDir, store, collector, send, workers } = await desk(t)
  await mkdir(join(root, ' '))
  await send('SessionStart', { cwd: join(root, ' '), session_id: 'odd-folder' })
  await send('SessionStart')
  assert.deepEqual((await workers()).map(({ projectId }) => projectId), ['relay'])
  assert.deepEqual(await readdir(join(dataDir, 'claude-code-spool')), [])

  await send('UserPromptSubmit')
  const insert = t.mock.method(store, 'insertEvents', () => { throw new Error('disk full') })
  await assert.rejects(collector.scan(), /disk full/)
  assert.equal(collector.failed(), true)
  insert.mock.restore()
  assert.equal((await workers())[0].status, 'analysing', 'the event waited for the store')
  assert.equal(collector.failed(), false)
})

test('a resumed session is idle even if it was waiting when it crashed', posix, async (t) => {
  const { send, workers } = await desk(t)
  await send('UserPromptSubmit')
  await send('PermissionRequest', { tool_name: 'Bash' })
  await send('SessionStart', { source: 'resume' })
  const [worker] = await workers()
  assert.deepEqual([worker.status, worker.attention], ['idle', null])
})

test('a turn whose prompt was missed is still shown, and an old turn cannot return', posix, async (t) => {
  const { send, workers } = await desk(t)
  await send('UserPromptSubmit')
  await send('Stop')
  await send('PreToolUse', { prompt_id: 'prompt-2', tool_name: 'Bash', tool_use_id: 'call' })
  assert.equal((await workers())[0].status, 'executing tools')
  await send('PreToolUse', { tool_name: 'Bash', tool_use_id: 'late' })
  await send('Stop')
  assert.equal((await workers())[0].status, 'executing tools')
  await send('Stop', { prompt_id: 'prompt-2' })
  assert.equal((await workers())[0].status, 'completed')
})

test('a tool on a missed prompt clears the previous turn’s permission request', posix, async (t) => {
  const { send, workers } = await desk(t)
  await send('UserPromptSubmit')
  await send('PermissionRequest', { tool_name: 'Bash' })
  await send('PreToolUse', { prompt_id: 'prompt-2', tool_name: 'Read', tool_use_id: 'new-call' })
  const [worker] = await workers()
  assert.deepEqual([worker.turnId, worker.status, worker.attention], ['prompt-2', 'executing tools', null])
  await send('Stop', { prompt_id: 'prompt-2' })
  assert.equal((await workers())[0].completion.current, true)
})

test('a missed prompt can finish without a tool call', posix, async (t) => {
  const { send, workers } = await desk(t)
  await send('UserPromptSubmit')
  await send('Stop', { last_assistant_message: 'First' })
  await send('Stop', { prompt_id: 'prompt-2', last_assistant_message: 'Second' })
  const [worker] = await workers()
  assert.deepEqual([worker.turnId, worker.status, worker.completion.message, worker.completion.current],
    ['prompt-2', 'completed', 'Second', true])
})

test('a late tool from two turns ago cannot reopen its turn', posix, async (t) => {
  const { send, workers } = await desk(t)
  await send('UserPromptSubmit')
  await send('UserPromptSubmit', { prompt_id: 'prompt-2' })
  await send('UserPromptSubmit', { prompt_id: 'prompt-3' })
  await workers()
  await send('PreToolUse', { tool_name: 'Read', tool_use_id: 'late-call' })
  await send('Stop', { prompt_id: 'prompt-3' })
  const [worker] = await workers()
  assert.deepEqual([worker.turnId, worker.status, worker.completion.current], ['prompt-3', 'completed', true])
  assert.doesNotMatch(JSON.stringify(worker), /prompt-[12]/)
})

test('an ignored tool result does not retire its prompt before work begins', posix, async (t) => {
  const { at, workers } = await desk(t)
  await at('UserPromptSubmit', 10)
  await workers()
  await at('PostToolUse', 9, { prompt_id: 'prompt-2', tool_name: 'Read', tool_use_id: 'earlier-call' })
  assert.equal((await workers())[0].turnId, 'prompt-1')
  await at('PreToolUse', 11, { prompt_id: 'prompt-2', tool_name: 'Read', tool_use_id: 'next-call' })
  const [worker] = await workers()
  assert.deepEqual([worker.turnId, worker.status], ['prompt-2', 'executing tools'])
})

test('two requests in the same millisecond are both kept', posix, async (t) => {
  const { dataDir, at } = await desk(t)
  await at('PermissionRequest', 0, { tool_name: 'Bash' })
  await at('PermissionRequest', 0, { tool_name: 'Edit' })
  assert.equal((await readdir(join(dataDir, 'claude-code-spool'))).length, 2)
})
