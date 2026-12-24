import { type Activity, type Clock, type Event, type Worker, isCodexThreadMetadata, stableId, workerId } from './domain';

const products: Record<string, string | undefined> = { codex: 'Codex', 'claude-code': 'Claude Code' };
const maxRetiredTurns = 128;
const priority: Partial<Record<Event['type'], number>> = {
  'agent.discovered': -1, 'task.started': 1, 'tool.started': 2, 'tool.completed': 3,
  'approval.requested': 4, 'approval.resolved': 5, 'task.interrupted': 6,
  'task.completed': 7, 'task.failed': 7, 'subagent.completed': 8, 'agent.stopped': 9,
};
const states: Partial<Record<Event['type'], Activity>> = {
  'agent.started': 'idle', 'agent.resumed': 'idle', 'agent.stopped': 'inactive', 'agent.inactive': 'inactive',
  'task.started': 'analysing', 'task.completed': 'completed', 'task.failed': 'failed',
  'task.interrupted': 'interrupted', 'tool.started': 'executing tools', 'tool.completed': 'analysing',
  'approval.requested': 'waiting for human input', 'approval.resolved': 'analysing',
  'agent.delegated': 'delegating', 'subagent.started': 'analysing', 'subagent.completed': 'completed',
};
const rankedProvenance = { observed: 1, reported: 0.85, inferred: 0.6, unknown: 0 };
const activeWork = new Set<Activity>(['analysing', 'planning', 'implementing', 'reading', 'researching',
  'executing tools', 'testing', 'reviewing', 'collaborating', 'delegating', 'waiting for another agent',
  'waiting for human input', 'blocked']);

export function isLater(next: Clock, prior?: Clock) {
  if (!prior) return true;
  return next[0] > prior[0] || (next[0] === prior[0]
    && (next[1] > prior[1] || (next[1] === prior[1] && next[2] > prior[2])));
}

export function applyEvent(event: Event, previous: Worker | undefined, projectId: string | null): Worker {
  const id = workerId(event);
  const type = event.parentAgentId || event.type.startsWith('subagent.') ? 'subagent'
    : event.payload.employee ? 'employee' : 'contractor';
  const at = event.occurredAt;
  const clock: Clock = [at, priority[event.type] ?? 0, event.id];
  const claude = event.provider === 'claude-code';
  if (previous && claude && event.turnId
    && (event.turnId === previous.retiredTurnId || previous.retiredTurnIds?.includes(event.turnId))) return previous;
  const worker: Worker = previous ? { ...previous, metadata: { ...previous.metadata } } : {
    id, provider: event.provider, instanceId: event.instanceId, sessionId: event.sessionId,
    externalAgentId: event.agentId ?? event.sessionId,
    name: products[event.provider] ? products[event.provider] + (type === 'subagent' ? ' subagent' : ' session')
      : (type === 'subagent' ? 'Subagent ' : 'Agent ') + id.slice(0, 4).toUpperCase(),
    type, projectId, parentId: null, status: 'unknown', task: null, turnId: null,
    since: at, firstObservedAt: at, lastObservedAt: at, sourceStatus: null,
    provenance: 'unknown', confidence: 0, model: null, reasoning: null, role: null,
    sessionUrl: null, progress: null, current: ['', 0, ''], metadata: {}, adjustments: {},
  };
  const threadMetadata = isCodexThreadMetadata(event);
  if (!threadMetadata) {
    if (at < worker.firstObservedAt) worker.firstObservedAt = at;
    if (at > worker.lastObservedAt) worker.lastObservedAt = at;
  }
  if (worker.type === 'contractor' && type !== 'contractor') worker.type = type;
  if (projectId) worker.projectId = projectId;
  if (event.parentAgentId && isLater(clock, worker.metadata.parentId)) {
    const parent = stableId(event.provider, event.instanceId, event.parentAgentId);
    if (parent !== id) {
      worker.parentId = parent;
      worker.metadata.parentId = clock;
    }
  }
  for (const field of ['name', 'sourceStatus', 'model', 'reasoning', 'role', 'sessionUrl', 'progress'] as const) {
    const value = event.payload[field];
    if (value === undefined || !isLater(clock, worker.metadata[field])) continue;
    if (field === 'progress' && typeof value === 'number') worker.progress = value;
    else if (field !== 'progress' && typeof value === 'string') worker[field] = value;
    worker.metadata[field] = clock;
  }
  if (threadMetadata) {
    for (const field of ['sessionTitle', 'sessionModel', 'sessionReasoning'] as const) {
      const value = event.payload[field];
      if (value === undefined || !isLater(clock, worker.metadata[field])) continue;
      worker[field] = value;
      worker.metadata[field] = clock;
    }
    if (event.payload.codexReadReceipt !== undefined && isLater(clock, worker.metadata.codexReadReceipt)) {
      worker.codexReadReceipt = event.payload.codexReadReceipt;
      worker.metadata.codexReadReceipt = clock;
    }
    return worker;
  }
  if (event.type === 'agent.discovered' && worker.current[0] === '') {
    worker.provenance = event.provenance;
    worker.confidence = event.confidence ?? rankedProvenance[event.provenance];
  }
  if (event.turnId && event.payload.planMode !== undefined && isLater(clock, worker.metadata.planMode)) {
    worker.planMode = { turnId: event.turnId, enabled: event.payload.planMode };
    worker.metadata.planMode = clock;
  }
  // A missed Claude prompt may first appear as a tool, request or even a final answer.
  const unseenTurn = claude && Boolean(event.turnId) && event.turnId !== worker.turnId
    && isLater(clock, worker.current)
    && (event.type.startsWith('tool.') || event.type.startsWith('task.') || event.type === 'approval.requested');
  const staleTurn = !unseenTurn && Boolean(event.turnId && ((worker.turnId && worker.turnId !== event.turnId)
    || event.turnId === worker.retiredTurnId));
  if (event.type === 'task.completed' || event.type === 'subagent.completed') {
    const completion = worker.completion;
    if (!completion || (!staleTurn && isLater(clock, completion.clock)) || (completion.id === event.id && !completion.message)) {
      worker.completion = { id: event.id, message: event.payload.message || null, turnId: event.turnId ?? null, clock };
    }
  }
  const canOpenTurn = event.type === 'task.started' || event.type === 'subagent.started' || unseenTurn;
  const toolEvent = event.type === 'tool.started' || event.type === 'tool.completed';
  const resolvesRequest = Boolean(event.correlationId && worker.attention?.requestId === event.correlationId);
  if (!isLater(clock, worker.current)
    || (staleTurn && !canOpenTurn
      && (event.type.startsWith('task.') || toolEvent || event.type.startsWith('approval.')))) {
    if (event.turnId && event.turnId === worker.turnId && !worker.task && event.payload.task) worker.task = event.payload.task;
    return worker;
  }
  if (toolEvent && !unseenTurn && worker.status === 'waiting for human input' && !resolvesRequest) {
    return worker;
  }
  if (event.type === 'tool.completed' && !unseenTurn && worker.status !== 'executing tools' && worker.status !== 'unknown' && !resolvesRequest) {
    return worker;
  }
  if (event.type === 'approval.resolved' && worker.attention?.requestId && event.correlationId && !resolvesRequest) return worker;
  const next = event.payload.status ?? states[event.type];
  if (!next) return worker;
  const resumptive = event.type === 'agent.started' || event.type === 'agent.resumed';
  if (resumptive && previous && activeWork.has(previous.status) && !event.payload.status) return worker;
  if (next !== worker.status || unseenTurn || (canOpenTurn && staleTurn)) worker.since = at;
  worker.status = next;
  worker.current = clock;
  if ((canOpenTurn && event.type !== 'task.completed') || activeWork.has(next)) worker.metadata.work = clock;
  worker.provenance = event.provenance;
  worker.confidence = event.confidence ?? rankedProvenance[event.provenance];
  worker.sourceStatus = event.payload.sourceStatus ?? event.type;
  worker.metadata.sourceStatus = clock;
  if (event.type === 'approval.requested') {
    worker.attention = {
      kind: event.payload.requestKind ?? 'approval',
      message: event.payload.message || event.payload.task || (resolvesRequest ? worker.attention?.message : null) || null,
      tool: event.payload.tool || (resolvesRequest ? worker.attention?.tool : null) || null,
      requestId: event.correlationId,
    };
  } else if (next !== 'waiting for human input' && next !== 'blocked') {
    worker.attention = null;
  }
  if (canOpenTurn || resumptive) {
    if (worker.turnId && worker.turnId !== event.turnId) {
      if (claude && worker.retiredTurnId) {
        worker.retiredTurnIds = [...(worker.retiredTurnIds ?? []), worker.retiredTurnId].slice(-maxRetiredTurns);
      }
      worker.retiredTurnId = worker.turnId;
    }
    worker.task = event.payload.task ?? null;
    worker.turnId = event.turnId ?? null;
  } else {
    worker.task = event.payload.task ?? worker.task;
    worker.turnId = event.turnId ?? worker.turnId;
  }
  return worker;
}
