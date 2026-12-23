import { type Event, type Group, type Model, type Preferences, type Project, groupSchema, modelSchema, projectSchema } from './domain';
import { Store } from './store';

const groups: Group[] = [
  { id: 'example-studio', name: 'Example Studio', kind: 'organization', order: 0 },
  { id: 'engineering-office', name: 'Engineering Office', kind: 'workspace', parentId: 'example-studio', order: 1 },
  { id: 'personal', name: 'Personal', kind: 'organization', order: 2, theme: 'workshop' },
  { id: 'personal-workshop', name: 'Home Workshop', kind: 'workspace', parentId: 'personal', order: 3,
    theme: 'workshop' },
].map(group => groupSchema.parse(group));

const projects: Project[] = [
  { id: 'agent-platform', name: 'Agent Platform', groupId: 'engineering-office', color: '#7c8d5d' },
  { id: 'integration-lab', name: 'Integration Lab', groupId: 'engineering-office', color: '#718da2' },
  { id: 'bash-and-dotfiles', name: 'Bash and Dotfiles', groupId: 'personal-workshop', color: '#ad7d48' },
  { id: 'demo-hidden', name: 'Private Research', groupId: 'engineering-office', visibility: 'hidden' },
  { id: 'demo-excluded', name: 'Excluded Sandbox', groupId: 'engineering-office', visibility: 'excluded' },
].map(project => projectSchema.parse(project));

const models: Model[] = [
  { id: 'demo-astra', pattern: 'Astra', family: 'Astra', workerClass: 'principal', archetype: 'architect',
    palette: ['#38465b', '#c29051'] },
  { id: 'demo-terra', pattern: 'Terra', family: 'Terra', workerClass: 'specialist', archetype: 'researcher',
    palette: ['#77869b', '#d9c8a8'] },
  { id: 'demo-sol', pattern: 'Sol', family: 'Sol', workerClass: 'associate', archetype: 'software-engineer',
    palette: ['#54798a', '#bbc9c2'] },
  { id: 'demo-luna', pattern: 'Luna', family: 'Luna', workerClass: 'grunt', archetype: 'tester',
    palette: ['#60839f', '#dba66b'] },
].map(model => modelSchema.parse({ ...model, provider: 'demo' }));

const scenario: Array<{
  time: number; agent: string; project: string; type: Event['type'];
  payload?: Event['payload']; parent?: string; turn?: string;
}> = [
  { time: -90_000, agent: 'leslie', project: 'agent-platform', type: 'agent.started',
    payload: { name: 'Leslie', employee: true, task: 'Coordinating the engineering office', model: 'Astra',
      reasoning: 'xhigh', role: 'coordinator', status: 'planning' } },
  { time: -32_000, agent: 'mara', project: 'agent-platform', type: 'agent.started',
    payload: { name: 'Mara Chen', model: 'Sol', reasoning: 'high', role: 'software-engineer' } },
  { time: -30_000, agent: 'mara', project: 'agent-platform', type: 'task.started', turn: 'integration',
    payload: { task: 'Implement the event adapter', status: 'implementing' } },
  { time: -24_000, agent: 'pip', project: 'integration-lab', type: 'task.started', turn: 'tests',
    payload: { name: 'Pip Wallace', task: 'Run integration tests', model: 'Luna', reasoning: 'low',
      role: 'tester', status: 'testing' } },
  { time: -18_000, agent: 'mara', project: 'agent-platform', type: 'agent.delegated', turn: 'integration' },
  { time: -16_000, agent: 'inez', project: 'agent-platform', parent: 'mara', type: 'subagent.started',
    payload: { name: 'Inez Vega', task: 'Research lifecycle events', model: 'Terra', reasoning: 'medium',
      role: 'researcher', status: 'researching' } },
  { time: -8_000, agent: 'ru', project: 'integration-lab', parent: 'mara', type: 'subagent.started',
    payload: { name: 'Ru Patel', task: 'Review event fixtures', model: 'Luna', reasoning: 'high',
      role: 'reviewer', status: 'reviewing' } },
  { time: -4_000, agent: 'mara', project: 'agent-platform', type: 'approval.requested', turn: 'integration',
    payload: { task: 'Approve local test permissions' } },
  { time: 2_000, agent: 'private', project: 'demo-hidden', type: 'agent.started',
    payload: { name: 'Hidden demo worker', task: 'Private demonstration' } },
  { time: 3_000, agent: 'excluded', project: 'demo-excluded', type: 'agent.started',
    payload: { name: 'Excluded demo worker', task: 'Discard this activity' } },
  { time: 5_000, agent: 'mara', project: 'agent-platform', type: 'approval.resolved', turn: 'integration' },
  { time: 7_000, agent: 'mara', project: 'agent-platform', type: 'agent.status_changed', turn: 'integration',
    payload: { task: 'Implement the event adapter', status: 'implementing' } },
  { time: 10_000, agent: 'pip', project: 'integration-lab', type: 'task.completed', turn: 'tests' },
  { time: 13_000, agent: 'inez', project: 'agent-platform', parent: 'mara', type: 'subagent.completed' },
  { time: 16_000, agent: 'ru', project: 'integration-lab', parent: 'mara', type: 'subagent.completed' },
  { time: 19_000, agent: 'mara', project: 'agent-platform', type: 'task.completed', turn: 'integration' },
  { time: 22_000, agent: 'kai', project: 'bash-and-dotfiles', type: 'agent.started',
    payload: { name: 'Kai Brooks', role: 'infrastructure-engineer' } },
  { time: 24_000, agent: 'kai', project: 'bash-and-dotfiles', type: 'task.started', turn: 'shell',
    payload: { task: 'Update Bash completion', status: 'implementing' } },
  { time: 27_000, agent: 'mara', project: 'agent-platform', type: 'agent.resumed',
    payload: { model: 'Sol', reasoning: 'medium' } },
  { time: 29_000, agent: 'mara', project: 'agent-platform', type: 'task.started', turn: 'reconnect',
    payload: { task: 'Review reconnect handling', status: 'reviewing' } },
  { time: 37_000, agent: 'mara', project: 'agent-platform', type: 'task.completed', turn: 'reconnect' },
  { time: 42_000, agent: 'kai', project: 'bash-and-dotfiles', type: 'task.completed', turn: 'shell' },
];

export class Demo {
  private database = new Store();
  private readonly baseTime: number;
  private readonly clock: () => number;
  private applied = 0;
  private position = 0;
  private lastTick = 0;
  private playing = false;
  private speed = 1;
  readonly duration = 45_000;

  constructor(clock = Date.now) {
    this.clock = clock;
    this.baseTime = clock();
    this.database.seed(groups, projects, models);
    this.advance();
  }

  close() { this.database.close(); }

  advance() {
    const now = this.clock();
    if (this.playing) {
      this.position = Math.min(this.duration, this.position + Math.max(0, now - this.lastTick) * this.speed);
      this.playing = this.position < this.duration;
    }
    this.lastTick = now;
    if (this.applied > 0 && scenario[this.applied - 1].time > this.position) {
      this.database.close();
      this.database = new Store();
      this.database.seed(groups, projects, models);
      this.applied = 0;
    }
    const batch: Event[] = [];
    while (this.applied < scenario.length && scenario[this.applied].time <= this.position) {
      const entry = scenario[this.applied];
      batch.push({
        id: 'demo-' + this.applied, version: 1, provider: 'demo', instanceId: 'scenario',
        sessionId: entry.agent, parentAgentId: entry.parent, projectId: entry.project,
        occurredAt: new Date(this.baseTime + entry.time).toISOString(), type: entry.type,
        provenance: 'reported', payload: entry.payload ?? {}, turnId: entry.turn,
      });
      this.applied++;
    }
    if (batch.length) this.database.insertEvents(batch, new Date(this.baseTime + this.position).toISOString());
  }

  control(input: { action: 'start' | 'pause' | 'reset' | 'speed' | 'seek'; speed?: number; position?: number }) {
    this.advance();
    switch (input.action) {
      case 'start':
        if (this.position === this.duration) this.position = 0;
        this.playing = true;
        break;
      case 'pause':
        this.playing = false;
        break;
      case 'reset':
        this.position = 0;
        this.playing = false;
        break;
      case 'speed':
        this.speed = input.speed ?? this.speed;
        break;
      case 'seek':
        this.position = Math.max(0, Math.min(input.position ?? this.position, this.duration));
        break;
    }
    this.advance();
    return this.status();
  }

  status() {
    return { playing: this.playing, speed: this.speed, position: Math.floor(this.position), duration: this.duration };
  }

  office(preferences: Preferences) {
    this.advance();
    return this.database.office(preferences, this.baseTime + this.position);
  }

  workerHistory(id: string, preferences: Preferences, page?: { before?: string; since?: string }) {
    this.advance();
    return this.database.workerHistory(id, preferences, page);
  }

  markWorkerRead(id: string, completionId?: string) {
    return this.database.markWorkerRead(id, completionId);
  }
}
