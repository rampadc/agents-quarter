import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import { createApplication } from '../server/index';
import { type Event, eventSchema, groupSchema, modelSchema, projectSchema } from '../server/domain';
import { Demo } from '../server/demo';
import { Store } from '../server/store';

const now = Date.now();
const at = (seconds: number) => new Date(now + seconds * 1000).toISOString();

function event(id: string, type: Event['type'], seconds: number, extra: Partial<Event> = {}) {
  return eventSchema.parse({ id, type, version: 1, provider: 'codex', instanceId: 'local',
    sessionId: 'session', occurredAt: at(seconds), provenance: 'observed', payload: {}, ...extra });
}

function workspace(store: Store) {
  store.saveGroup(groupSchema.parse({ id: 'world', name: 'Company', kind: 'organization' }));
  store.saveGroup(groupSchema.parse({ id: 'floor', name: 'Engineering', kind: 'workspace', parentId: 'world' }));
  store.saveProject(projectSchema.parse({ id: 'project', name: 'Engineering', groupId: 'floor',
    repositoryRoots: ['/repo/main'] }));
}

test('idempotent ordered activity, stable identities, model changes, and provider recovery', () => {
  const store = new Store();
  try {
    workspace(store);
    store.saveModel(modelSchema.parse({ id: 'model', provider: 'codex', pattern: 'test-model',
      workerClass: 'grunt', family: 'Test family', palette: ['#aabbcc'] }));
    const first = event('first', 'task.started', 0, { turnId: 'first-turn',
      payload: { name: 'A worker', cwd: '/repo/main/work', model: 'test-model', reasoning: 'low',
        task: 'Use Bearer very-secret-123' } });
    const [{ workerId }] = store.insertEvents([first]);
    assert.equal(store.insertEvents([first])[0].status, 'duplicate');
    assert.equal(store.office().workers[0].task, 'Use [redacted]');
    const appearance = store.office().workers[0].appearance;
    store.insertEvents([
      event('end', 'task.completed', 3, { turnId: 'first-turn' }),
      event('tool', 'tool.started', 2, { turnId: 'first-turn' }),
      event('resume', 'agent.resumed', 4, { payload: { reasoning: 'high' } }),
      event('late end', 'task.completed', 5, { turnId: 'first-turn' }),
      event('new-turn', 'task.started', 6, { turnId: 'new-turn', payload: { status: 'testing' } }),
      event('parallel', 'task.started', 8, { sessionId: 'second', projectId: 'project' }),
    ]);
    const worker = store.office().workers.find(worker => worker.id === workerId)!;
    assert.equal(store.office().workers.length, 2);
    assert.equal(worker.status, 'testing');
    assert.equal(worker.workerClass, 'grunt');
    assert.equal(worker.rank, 'veteran');
    assert.deepEqual(worker.appearance, appearance);
    store.insertEvents([event('lost', 'provider.disconnected', 9, { sessionId: 'provider' })]);
    assert.equal(store.office().workers[0].status, 'disconnected');
    store.insertEvents([event('back', 'provider.reconnected', 10, { sessionId: 'provider' })]);
    assert.equal(store.office().workers[0].status, 'testing');
    store.insertEvents([event('approval', 'approval.requested', 11, { turnId: 'new-turn' }),
      event('subsequent tool', 'tool.started', 12, { turnId: 'new-turn' })]);
    assert.equal(store.office().workers[0].status, 'waiting for human input');
  } finally { store.close(); }
});

test('routing handles discovery, manual worktrees, project privacy and exclusion purge', () => {
  const directory = mkdtempSync(join(tmpdir(), 'aq-backend-routing-'));
  const store = new Store(join(directory, 'test.sqlite'), directory);
  try {
    workspace(store);
    const discovery = store.insertEvents([event('arrival', 'agent.started', 0,
      { sessionId: 'inbox', payload: { cwd: '/personal/dotfiles' } })])[0];
    assert.equal(store.office().workers.length, 0);
    assert.equal(store.office().projects.find(project => project.id === discovery.projectId)?.groupId, null);
    const configs = projectSchema.parse({ id: 'settings', name: 'Personal work', groupId: 'world',
      paths: ['/elsewhere/worktree'], rules: [{ field: 'cwd', pattern: '/personal/**' }] });
    store.saveProject(configs);
    store.insertEvents([event('assigned', 'agent.started', 1,
      { sessionId: 'inbox', payload: { cwd: '/personal/dotfiles' } })]);
    assert.equal(store.office().workers[0].projectId, 'settings');
    const parent = store.insertEvents([event('a', 'task.started', 3,
      { payload: { cwd: '/elsewhere/worktree', repositoryRoot: '/repo/main' } })])[0];
    const child = store.insertEvents([event('b', 'subagent.started', 4,
      { sessionId: 'child', parentAgentId: 'session' })])[0];
    assert.equal(store.office().workers.find(worker => worker.id === child.workerId)?.parentId, parent.workerId);
    assert.equal(store.office().workers.find(worker => worker.id === child.workerId)?.projectId, parent.projectId);
    store.saveProject({ ...configs, visibility: 'hidden' });
    assert.ok(store.office().workers.every(worker => worker.projectId !== 'settings'));
    assert.ok(store.office().events.every(record => record.projectId !== 'settings'));
    store.saveProject({ ...configs, visibility: 'excluded' }, true);
    assert.equal(store.resolve({ provider: 'codex', instanceId: 'local', sessionId: 'new-child',
      parentAgentId: 'inbox' })?.visibility, 'excluded');
    const excluded = store.insertEvents([event('excluded', 'task.started', 5,
      { sessionId: 'inbox', payload: { task: 'purge sentinel' } })])[0];
    assert.equal(excluded.status, 'excluded');
    assert.deepEqual(store.db.prepare('SELECT count(*) n FROM events WHERE project_id = ?').get('settings'), { n: 0 });
    const text = readFileSync(join(directory, 'exclusions.json'), 'utf8');
    assert.ok(text.includes('settings'));
    assert.ok(text.includes('inbox'));
    assert.ok(!text.includes('purge sentinel'));
    if (process.platform !== 'win32') {
      assert.equal(statSync(join(directory, 'exclusions.json')).mode & 0o777, 0o600);
    }
  } finally { store.close(); rmSync(directory, { recursive: true, force: true }); }
});

test('Codex chat metadata stays separate from task, activity, and manual names', () => {
  const store = new Store();
  try {
    workspace(store);
    const [{ workerId }] = store.insertEvents([
      event('start', 'task.started', 0, { projectId: 'project', turnId: 'turn' }),
    ]);
    assert.equal(store.office().workers[0].name, 'Codex session · Engineering');
    store.insertEvents([
      event('disconnected', 'provider.disconnected', 1),
      event('thread-metadata', 'agent.metadata_updated', 2, { payload: {
        sessionTitle: 'Office layout', sessionModel: 'gpt-6.2-sol', sessionReasoning: 'medium',
      } }),
    ]);
    let worker = store.office().workers[0];
    assert.equal(worker.name, 'Office layout');
    assert.equal(worker.sessionTitle, 'Office layout');
    assert.equal(worker.task, null);
    assert.equal(worker.status, 'disconnected');
    assert.equal(worker.lastObservedAt, at(0));
    assert.equal(worker.model, 'gpt-6.2-sol');
    assert.equal(worker.reasoning, 'medium');
    store.insertEvents([
      event('rollout-metadata', 'agent.metadata_updated', 1, { payload: { model: 'gpt-6.2-astra', reasoning: 'high' } }),
    ]);
    worker = store.office().workers[0];
    assert.equal(worker.model, 'gpt-6.2-astra');
    assert.equal(worker.reasoning, 'high');
    store.setPreferences({ privacyMode: true });
    assert.equal(store.office().workers[0].name, 'Codex session');
    assert.equal(store.office().workers[0].sessionTitle, null);
    assert.ok(!JSON.stringify(store.office()).includes('Office layout'));
    store.updateWorker(workerId!, { name: 'Custom worker' });
    assert.equal(store.office().workers[0].name, 'Custom worker');
    store.setPreferences({ privacyMode: false });
    assert.equal(store.office().workers[0].name, 'Custom worker');
    assert.equal(store.office().workers[0].sessionTitle, 'Office layout');
  } finally { store.close(); }
});

test('SQLite snapshots, privacy and preferences survive event retention and restart', () => {
  const directory = mkdtempSync(join(tmpdir(), 'aq-backend-recovery-'));
  const path = join(directory, 'test.sqlite');
  let store = new Store(path, directory);
  try {
    workspace(store);
    store.setPreferences({ mode: 'real', retentionDays: 1 });
    const id = store.insertEvents([event('work', 'task.started', -100_000, { projectId: 'project',
      payload: { task: 'Export secret', cwd: '/repo/main' } })])[0].workerId!;
    store.updateWorker(id, { name: 'Custom name', appearance: { hair: 3 } });
    store.setPreferences({ privacyMode: true });
    assert.equal(store.office().events.length, 0);
    store.close();
    store = new Store(path, directory);
    const beforeSilence = store.office(undefined, Date.parse(at(-99_999)));
    assert.equal(beforeSilence.workers[0].status, 'analysing');
    assert.equal(beforeSilence.workers[0].provenance, 'observed');
    assert.equal(beforeSilence.events.length, 0);
    const state = store.office();
    assert.equal(state.workers[0].id, id);
    assert.equal(state.workers[0].name, 'Custom name');
    assert.equal(state.workers[0].appearance.hair, 3);
    assert.equal(state.workers[0].task, null);
    assert.equal(state.workers[0].status, 'inactive');
    assert.equal(state.workers[0].provenance, 'inferred');
    assert.equal(state.projects[0].repositoryRoots.length, 0);
    assert.equal(store.preferences().mode, 'real');
  } finally { store.close(); rmSync(directory, { recursive: true, force: true }); }
});

test('worker history is paged without gaps or repeats, and says when a page is no longer kept', () => {
  const store = new Store();
  try {
    workspace(store);
    const [{ workerId }] = store.insertEvents(Array.from({ length: 205 }, (_, i) =>
      // Every fourth event shares its instant with the one before.
      event(`e${i}`, 'tool.started', i % 4 === 3 ? i - 1 : i, { projectId: 'project', turnId: 'turn' })));
    const pages = [store.workerHistory(workerId!)];
    while (pages.at(-1)!.more) pages.push(store.workerHistory(workerId!, undefined, { before: pages.at(-1)!.events.at(-1)!.id }));
    assert.deepEqual(pages.map(({ events }) => events.length), [100, 100, 5]);
    assert.equal(new Set(pages.flatMap(({ events }) => events.map(({ id }) => id))).size, 205);
    assert.equal(pages[0].fresh, 0);
    assert.equal(store.workerHistory(workerId!, undefined, { since: '2000-01-01T00:00:00.000Z' }).fresh, 205);
    assert.equal(store.workerHistory(workerId!, undefined, { since: pages[0].events[0].receivedAt }).fresh, 0);
    assert.throws(() => store.workerHistory(workerId!, undefined, { before: 'gone' }), /no longer kept/);
  } finally { store.close(); }
});

test('a refreshed history reaches as far back as the screen does, and drops what has expired', () => {
  const store = new Store();
  try {
    workspace(store);
    const [{ workerId }] = store.insertEvents(Array.from({ length: 250 }, (_, i) =>
      event(`e${i}`, 'tool.started', Math.floor(i / 10) * 10, { projectId: 'project', turnId: 'turn' })));
    const all = store.workerHistory(workerId!, undefined, { through: 'gone' }).events;
    assert.equal(all.length, 250);
    const read = (index: number) => {
      const { events, more, fresh } = store.workerHistory(workerId!, undefined, { through: all[index].id, since: '2000-01-01T00:00:00.000Z' });
      return [events.length, more, fresh];
    };
    assert.deepEqual([read(9), read(199), read(249)], [[100, true, 250], [200, true, 250], [250, false, 250]]);
    store.prune(0, Date.parse(all[219].occurredAt));
    assert.deepEqual([read(199), read(249)], [[200, true, 220], [220, false, 220]]);
    store.prune(0, Date.parse(all[149].occurredAt));
    assert.deepEqual([read(199), read(249)], [[150, false, 150], [150, false, 150]]);
  } finally { store.close(); }
});

test('worker history, action notices and completion acknowledgements follow visibility and privacy', () => {
  const store = new Store();
  try {
    workspace(store);
    const [{ workerId }] = store.insertEvents([
      event('task', 'task.started', 0, { projectId: 'project', turnId: 'turn' }),
      event('mode', 'agent.metadata_updated', 1, { turnId: 'turn', payload: { planMode: true } }),
      event('tool', 'tool.started', 2, { turnId: 'turn' }),
    ]);
    const worker = () => store.workerHistory(workerId!).worker;
    assert.equal(worker().status, 'planning');
    store.insertEvents([event('read', 'tool.started', 2.1, { turnId: 'turn', payload: { status: 'reading' } })]);
    assert.equal(worker().status, 'planning');
    store.insertEvents([event('test', 'tool.started', 2.2, { turnId: 'turn', payload: { status: 'testing' } })]);
    assert.equal(worker().status, 'planning');
    store.insertEvents([event('request', 'approval.requested', 3, {
      correlationId: 'request', turnId: 'turn',
      payload: { requestKind: 'question', message: 'Which room?', tool: 'User input' },
    })]);
    assert.equal(worker().status, 'waiting for human input');
    assert.equal(worker().attention?.message, 'Which room?');
    store.setPreferences({ privacyMode: true });
    assert.deepEqual(worker().attention, { kind: 'question', message: null, tool: null });
    assert.ok(!JSON.stringify(store.workerHistory(workerId!)).includes('Which room?'));
    store.insertEvents([
      event('resolved', 'approval.resolved', 4, { correlationId: 'request', turnId: 'turn' }),
      event('finish', 'task.completed', 5, { turnId: 'turn' }),
      event('finish', 'task.completed', 5, { turnId: 'turn', payload: { message: 'Moved the desks.' } }),
    ]);
    assert.equal(worker().status, 'completed');
    assert.equal(worker().attention, null);
    assert.equal(worker().completion?.message, null);
    assert.ok(!JSON.stringify(store.workerHistory(workerId!)).includes('Moved the desks.'));
    store.setPreferences({ privacyMode: false });
    assert.deepEqual(worker().completion, { id: 'finish', message: 'Moved the desks.', current: true, unread: true, viewed: false });
    assert.equal(store.workerHistory(workerId!).events.filter(({ id }) => id === 'finish').length, 1);
    assert.deepEqual(store.markWorkerRead(workerId!, 'another-completion'), { read: false, viewed: false });
    assert.deepEqual(store.markWorkerRead(workerId!, 'finish'), { read: false, viewed: true });
    assert.deepEqual(worker().completion, { id: 'finish', message: 'Moved the desks.', current: true, unread: true, viewed: true });
    store.insertEvents([
      event('new', 'task.started', 6, { turnId: 'later' }),
      event('new-finish', 'task.completed', 7, { turnId: 'later' }),
    ]);
    assert.equal(worker().completion?.unread, true);
    assert.deepEqual(store.markWorkerRead(workerId!, 'finish'), { read: false, viewed: false });
    store.insertEvents([event('native-read', 'agent.metadata_updated', 8, { payload: {
      sessionTitle: null, codexReadReceipt: { firstUnreadTurn: null, lastPublishedTurn: 'later' },
    } })]);
    assert.equal(worker().completion?.unread, false);
    assert.equal(worker().completion?.viewed, false);
    assert.equal(worker().departed, true);
    const historicalId = store.insertEvents([event('old-finish', 'task.completed', -3600, {
      sessionId: 'old-session', projectId: 'project', turnId: 'old-turn',
    })])[0].workerId!;
    assert.equal(store.workerHistory(historicalId).worker.completion?.unread, false);
    store.insertEvents([event('native-unread', 'agent.metadata_updated', 9, {
      sessionId: 'old-session',
      payload: { sessionTitle: null, codexReadReceipt: { firstUnreadTurn: 'old-turn', lastPublishedTurn: 'old-turn' } },
    })]);
    assert.equal(store.workerHistory(historicalId).worker.completion?.unread, true);
    assert.throws(() => store.setProjectVisibility(['project', 'missing'], 'hidden'));
    assert.equal(store.office().projects[0].visibility, 'visible');
    store.setProjectVisibility(['project'], 'hidden');
    assert.throws(() => store.workerHistory(workerId!), /Worker not found/);
    assert.throws(() => store.markWorkerRead(workerId!), /Worker not found/);
  } finally { store.close(); }
});

test('completed Codex workers wait for their own or a later parent read, including after a stop', () => {
  const store = new Store();
  try {
    workspace(store);
    const parent = 'session';
    const child = 'child';
    const terminal = () => store.office(undefined, Date.parse(at(3600))).workers;
    const receipt = (id: string, sessionId: string, lastPublishedTurn: string, firstUnreadTurn: string | null, seconds: number) =>
      event(id, 'agent.metadata_updated', seconds, { sessionId, payload: { sessionTitle: null,
        codexReadReceipt: { lastPublishedTurn, firstUnreadTurn } } });
    const completed = store.insertEvents([
      event('old-parent-completion', 'task.completed', 1, { projectId: 'project', turnId: 'parent-old' }),
      event('child-completion', 'subagent.completed', 3, { sessionId: child, parentAgentId: parent }),
      event('parent-start', 'task.started', 4, { turnId: 'parent-latest' }),
      event('parent-completion', 'task.completed', 5, { turnId: 'parent-latest' }),
      event('stop', 'agent.stopped', 6),
      receipt('old-parent-read', parent, 'parent-old', null, 7),
    ]);
    assert.deepEqual(terminal().map(({ status, departed, completion }) => [status, departed, completion?.unread]),
      [['inactive', false, true], ['completed', false, true]]);
    assert.deepEqual(store.markWorkerRead(completed[3].workerId!, 'parent-completion'), { read: false, viewed: true });
    store.insertEvents([receipt('native-unread', parent, 'parent-latest', 'parent-old', 8)]);
    assert.deepEqual(terminal().map(({ departed, completion }) => [departed, completion?.unread, completion?.viewed]),
      [[false, true, true], [false, true, false]]);
    store.insertEvents([receipt('native-latest-read', parent, 'parent-latest', null, 10)]);
    store.insertEvents([receipt('out-of-order-unread', parent, 'parent-latest', 'parent-latest', 9)]);
    assert.deepEqual(terminal().map(({ departed, completion }) => [departed, completion?.unread]), [[true, false], [true, false]]);

    store.insertEvents([
      event('new-child-start', 'task.started', 11, { sessionId: child, parentAgentId: parent, turnId: 'child-latest' }),
      event('new-child-completion', 'task.completed', 12, { sessionId: child, parentAgentId: parent, turnId: 'child-latest' }),
    ]);
    assert.equal(terminal()[1].departed, false);
    assert.deepEqual(terminal()[1].completion, { id: 'new-child-completion', message: null, current: true, unread: true, viewed: false });
    store.insertEvents([receipt('native-child-read', child, 'child-latest', null, 13)]);
    assert.equal(terminal()[1].departed, true);
  } finally { store.close(); }
});

test('a local acknowledgement dismisses only the matching Codex subagent completion', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now });
  const store = new Store();
  try {
    workspace(store);
    const [{ workerId }] = store.insertEvents([event('first-child-completion', 'subagent.completed', 1, {
      projectId: 'project', sessionId: 'child', parentAgentId: 'session',
    })]);
    const worker = () => store.workerHistory(workerId!).worker;
    assert.equal(worker().completion?.unread, true);
    assert.equal(worker().departed, false);
    assert.deepEqual(store.markWorkerRead(workerId!, 'first-child-completion'), { read: true, viewed: true });
    assert.deepEqual(worker().completion, { id: 'first-child-completion', message: null, current: true, unread: false, viewed: true });
    assert.equal(worker().departed, true);

    store.insertEvents([event('second-child-completion', 'subagent.completed', 2, { sessionId: 'child', parentAgentId: 'session' })]);
    assert.deepEqual(store.markWorkerRead(workerId!, 'first-child-completion'), { read: false, viewed: false });
    assert.deepEqual(worker().completion, { id: 'second-child-completion', message: null, current: true, unread: true, viewed: false });
    assert.equal(worker().departed, false);
  } finally { store.close(); }
});

test('the worker read route retires only the current settled subagent completion', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now });
  const directory = mkdtempSync(join(tmpdir(), 'aq-worker-read-'));
  const { application, store } = await createApplication({ dataDirectory: directory, providerPolling: false, port: 0 });
  const headers = { host: '127.0.0.1', origin: 'http://127.0.0.1' };
  try {
    workspace(store);
    for (const status of ['idle', 'interrupted', 'unknown'] as const) {
      const context = { sessionId: status, parentAgentId: 'session', projectId: 'project' };
      const completionId = `${status}-completion`;
      const [{ workerId }] = store.insertEvents([
        event(completionId, 'subagent.completed', 1, { ...context, turnId: 'first' }),
        event(`${status}-status`, 'agent.status_changed', 2, { ...context, payload: { status } }),
      ]);
      const url = `/api/workers/${workerId}`;
      const read = (id?: string) => application.inject({ method: 'POST', url: `${url}/read`, headers, payload: { id } });
      const history = async () => (await application.inject({ url: `${url}/history`, headers })).json().worker;
      assert.equal((await history()).departed, false);
      assert.deepEqual((await read()).json(), { read: false, viewed: false });
      assert.deepEqual((await read(completionId)).json(), { read: true, viewed: true });
      assert.equal((await history()).departed, true);

      store.insertEvents([event(`${status}-new`, 'task.started', 3, { ...context, turnId: 'second', payload: { task: 'New work' } })]);
      assert.deepEqual((await read(completionId)).json(), { read: false, viewed: false });
      assert.equal((await history()).completion.current, false);
      assert.equal((await history()).departed, false);
      assert.equal((await history()).task, 'New work');
      store.insertEvents([event(`${status}-abort`, 'task.interrupted', 4, { ...context, turnId: 'second' })]);
      assert.equal((await history()).departed, false);
    }
  } finally { await application.close(); rmSync(directory, { recursive: true, force: true }); }
});

test('a new Codex turn keeps its identity and native unread history does not govern the active worker', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now });
  const store = new Store();
  try {
    workspace(store);
    store.setPreferences({ departureMinutes: 1 });
    const [{ workerId }] = store.insertEvents([
      event('finish-first', 'task.completed', 1, { projectId: 'project', turnId: 'first', payload: { message: 'Previous work finished' } }),
      event('begin-second', 'task.started', 2, { turnId: 'second', payload: { task: 'New work' } }),
      event('late-first-completion', 'task.completed', 3, { turnId: 'first' }),
    ]);
    const worker = (seconds: number) => store.office(undefined, Date.parse(at(seconds))).workers[0];
    assert.equal(worker(3).id, workerId);
    assert.equal(worker(3).status, 'analysing');
    assert.equal(worker(3).task, 'New work');
    assert.deepEqual(worker(3).completion, { id: 'finish-first', message: 'Previous work finished', current: false, unread: true, viewed: false });
    assert.equal(worker(3).departed, false);
    assert.equal(worker(64).departed, true);

    store.insertEvents([
      event('read-first', 'agent.metadata_updated', 4, { payload: { sessionTitle: null, codexReadReceipt: { firstUnreadTurn: null, lastPublishedTurn: 'first' } } }),
      event('finish-second', 'task.completed', 5, { turnId: 'second' }),
      event('late-first-again', 'task.completed', 6, { turnId: 'first' }),
    ]);
    assert.deepEqual(worker(6).completion, { id: 'finish-second', message: null, current: true, unread: true, viewed: false });
    assert.deepEqual(store.markWorkerRead(workerId!, 'finish-second'), { read: false, viewed: true });
    assert.equal(worker(90).departed, false);
    store.insertEvents([event('read-second', 'agent.metadata_updated', 7, {
      payload: { sessionTitle: null, codexReadReceipt: { firstUnreadTurn: null, lastPublishedTurn: 'second' } },
    })]);
    assert.equal(worker(7).departed, true);
  } finally { store.close(); }
});

test('the worker reveal route returns JSON and keeps private projects and coordination counterparts scoped', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'aq-worker-reveal-'));
  const { application, store } = await createApplication({ dataDirectory: directory, providerPolling: false, port: 0 });
  const headers = { host: '127.0.0.1', origin: 'http://127.0.0.1' };
  const get = async (url: string) => {
    const response = await application.inject({ url, headers });
    assert.equal(response.statusCode, 200);
    assert.match(response.headers['content-type']!, /^application\/json/);
    return response.json();
  };
  try {
    assert.deepEqual(await get('/api/workers?includeHidden=true'), []);
    workspace(store);
    for (const [id, settings] of Object.entries({
      hidden: { visibility: 'hidden' }, ignored: { ignored: true },
      excluded: { visibility: 'excluded' }, inbox: { groupId: null },
      other: {},
    })) store.saveProject(projectSchema.parse({ id, name: id, groupId: 'floor', ...settings }));

    const [{ workerId: senderId }, { workerId: recipientId }] = store.insertEvents([
      event('sender', 'task.started', 1, { projectId: 'project', payload: { task: 'private fixture task' } }),
      event('recipient', 'task.started', 1, { sessionId: 'recipient', projectId: 'other' }),
      ...['hidden', 'ignored', 'excluded', 'inbox'].map((projectId) =>
        event(projectId, 'task.started', 1, { sessionId: projectId, projectId })),
      event('coordination', 'agent.message', 2, { recipientAgentId: 'recipient' }),
    ]);

    const coordination = async () => (await get('/api/state')).events.find(({ id }: Event) => id === 'coordination');
    assert.equal((await coordination()).counterpartyWorkerId, recipientId);
    assert.equal((await coordination()).recipientAgentId, undefined);
    store.setPreferences({ soloProjectId: 'project', privacyMode: true });
    assert.equal((await coordination()).counterpartyWorkerId, undefined);
    store.updateWorker(recipientId!, { hidden: true });
    assert.equal((await get(`/api/workers/${senderId}/history`)).events.find(({ id }: Event) => id === 'coordination').counterpartyWorkerId, undefined);
    for (const [query, expected] of [['', [senderId]], ['?includeHidden=true', [senderId, recipientId]]] as const) {
      const workers = await get(`/api/workers${query}`);
      assert.deepEqual(workers.map(({ id }: { id: string }) => id), expected);
      assert.ok(workers.every(({ task }: { task: string | null }) => task === null));
    }
    const restored = await application.inject({ method: 'PATCH', url: `/api/workers/${recipientId}`, headers, payload: { hidden: false } });
    assert.equal(restored.statusCode, 200);
    store.setPreferences({ soloProjectId: null });
    assert.equal((await coordination()).counterpartyWorkerId, recipientId);
    const other = store.office().projects.find(({ id }) => id === 'other')!;
    store.saveProject({ ...other, visibility: 'excluded' }, true);
    assert.equal(await coordination(), undefined);
  } finally { await application.close(); rmSync(directory, { recursive: true, force: true }); }
});

test('terminal temporary workers without an unread completion age out while open requests stay', () => {
  const store = new Store();
  try {
    workspace(store);
    store.setPreferences({ departureMinutes: 1 });
    store.insertEvents([
      event('interrupt', 'task.interrupted', 0, { projectId: 'project', sessionId: 'interrupted', parentAgentId: 'session' }),
      event('failure', 'task.failed', 0, { projectId: 'project', sessionId: 'failed' }),
      event('idle', 'agent.started', 0, { projectId: 'project', sessionId: 'idle' }),
      event('approval', 'approval.requested', 0, { projectId: 'project', sessionId: 'attention' }),
      event('employee', 'agent.started', 0, { projectId: 'project', sessionId: 'employee', payload: { employee: true } }),
    ]);
    assert.deepEqual(store.office(undefined, Date.parse(at(59))).workers.map(({ departed }) => departed),
      [false, false, false, false, false]);
    assert.deepEqual(store.office(undefined, Date.parse(at(60))).workers.map(({ departed }) => departed),
      [true, true, true, false, false]);
  } finally { store.close(); }
});

test('demo controls are deterministic and excluded activity never appears', () => {
  let clock = 100_000;
  const demo = new Demo(() => clock);
  const prefs = { mode: 'demo', privacyMode: false, ambient: true, hideCompleted: false, hideInactive: false,
    attentionOnly: false, soloProjectId: null, soloGroupId: null, retentionDays: 30, departureMinutes: 30 } as const;
  try {
    const opening = demo.office(prefs);
    assert.equal(opening.workers.length, 5);
    assert.deepEqual(new Set(opening.workers.map(worker => worker.workerClass)), new Set(['principal', 'specialist', 'associate', 'grunt']));
    demo.control({ action: 'start' });
    clock += 10_000;
    demo.advance();
    assert.equal(demo.status().position, 10_000);
    demo.control({ action: 'pause' });
    clock += 10_000;
    demo.advance();
    assert.equal(demo.status().position, 10_000);
    demo.control({ action: 'seek', position: 44_000 });
    const later = demo.office(prefs);
    assert.ok(later.workers.some(worker => worker.groupId === 'personal-workshop'));
    assert.ok(later.events.every(event => !['demo-hidden', 'demo-excluded'].includes(event.projectId ?? '')));
    demo.control({ action: 'reset' });
    assert.deepEqual(demo.office(prefs), opening);
  } finally { demo.close(); }
});

test('local protection, JSON-RPC authentication and WebSocket reconnect', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'aq-backend-http-'));
  const { application } = await createApplication({ dataDirectory: directory, enableMcp: true, providerPolling: false, port: 0 });
  const local = { host: '127.0.0.1', origin: 'http://127.0.0.1' };
  try {
    assert.equal((await application.inject({ url: '/api/state', headers: { host: 'outside.test' } })).statusCode, 403);
    assert.equal((await application.inject({ url: '/api/state', headers: { host: '127.0.0.1', origin: 'https://outside.test' } })).statusCode, 403);
    assert.equal((await application.inject({ url: '/api/preferences', method: 'PATCH', payload: { mode: 'real' } })).statusCode, 403);
    assert.equal((await application.inject({ url: '/api/preferences', method: 'PATCH', headers: local,
      payload: { mode: 'real' } })).statusCode, 200);
    const next = await application.inject({ url: '/api/preferences', method: 'PATCH', headers: local, payload: { privacyMode: true } });
    assert.equal(next.json().mode, 'real');
    assert.equal((await application.inject({ url: '/api/events', method: 'POST', headers: { host: '127.0.0.1' }, payload: {} })).statusCode, 401);
    const token = readFileSync(join(directory, 'ingest-token'), 'utf8').trim();
    const headers = { host: '127.0.0.1', authorization: 'Bearer ' + token };
    assert.equal((await application.inject({ url: '/api/events', method: 'POST', headers, payload: { version: 2 } })).statusCode, 400);
    assert.equal((await application.inject({ url: '/api/events', method: 'POST', headers,
      payload: { ...event('api', 'agent.started', 0), payload: { cwd: '/private/project', prompt: 'discard this' } } })).json().results[0].status, 'accepted');

    assert.equal((await application.inject({ url: '/mcp', method: 'POST', headers, payload: {} })).statusCode, 401);
    const mcpToken = readFileSync(join(directory, 'mcp-token'), 'utf8').trim();
    const rpc = async (tool: string, args: object) => (await application.inject({ url: '/mcp', method: 'POST',
      headers: { host: '127.0.0.1', authorization: 'Bearer ' + mcpToken }, payload: { jsonrpc: '2.0', id: 1, method: 'tools/call',
        params: { name: tool, arguments: args } } })).json().result;
    const alice = (await rpc('register_employee', { externalId: 'alice', name: 'Alice' })).structuredContent;
    const bob = (await rpc('register_employee', { externalId: 'bob', name: 'Bob' })).structuredContent;
    const delegated = (await rpc('delegate_assignment', { ...alice, recipient: bob.employeeId, task: 'Write a test' })).structuredContent;
    const sent = (await rpc('send_message', { ...alice, recipient: bob.employeeId, message: 'fixture MCP message' })).structuredContent;
    const feed = (await application.inject({ url: '/api/state', headers: local })).json().events;
    assert.equal(feed.find((event: Event) => event.correlationId === delegated.assignmentId).counterpartyWorkerId, bob.employeeId);
    assert.equal(feed.find((event: Event) => event.correlationId === sent.messageId).counterpartyWorkerId, bob.employeeId);
    assert.ok(!JSON.stringify(feed).includes('fixture MCP message'));
    const received = (await rpc('get_assignments', bob)).structuredContent;
    assert.equal(received.assignments[0].task, 'Write a test');
    assert.equal((await rpc('complete_assignment', { ...alice, ...delegated })).isError, true);
    assert.equal((await rpc('complete_assignment', { ...bob, ...delegated })).structuredContent.assignmentId, delegated.assignmentId);
    assert.equal((await rpc('report_status', { ...bob, employeeToken: alice.employeeToken, status: 'testing' })).isError, true);

    const url = await application.listen({ host: '127.0.0.1', port: 0 });
    for (let index = 0; index < 2; index++) {
      const socket = new WebSocket(url.replace('http:', 'ws:') + '/ws', { origin: url });
      const [message] = await once(socket, 'message');
      const data = JSON.parse(message.toString());
      assert.equal(data.type, 'state');
      assert.equal(data.state.preferences.mode, 'real');
      assert.ok(data.state.workers.some((worker: { name: string }) => worker.name === 'Bob'));
      if (index === 0) {
        const update = once(socket, 'message');
        await application.inject({ url: '/api/preferences', method: 'PATCH', headers: local, payload: { ambient: false } });
        const [updated] = await update;
        assert.equal(JSON.parse(updated.toString()).state.preferences.ambient, false);
      } else {
        assert.equal(data.state.preferences.ambient, false);
      }
      socket.close();
      await once(socket, 'close');
    }
  } finally { await application.close(); rmSync(directory, { recursive: true, force: true }); }
});
