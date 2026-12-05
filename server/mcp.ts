import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { type Event, type Project, type Worker, cleanText, id, stableId, status } from './domain';
import { ApiError, Store, safeEmployeeName } from './store';

const employee = z.object({ employeeId: id, employeeToken: z.string().min(32).max(96) });
const text = (length: number) => z.string().trim().min(1).max(length);
const tools = {
  register_employee: {
    description: 'Register a durable employee and return its local employee credential.',
    schema: z.object({ externalId: id, name: text(120), projectId: id.optional(), employeeToken: employee.shape.employeeToken.optional() }),
  },
  report_status: {
    description: 'Report your current activity, task, progress and model configuration.',
    schema: employee.extend({ status, task: text(240).optional(), progress: z.number().min(0).max(100).optional(),
      model: text(120).optional(), reasoning: text(120).optional(), role: text(120).optional() }),
  },
  get_assignments: {
    description: 'Read your local assignments and messages.',
    schema: employee,
  },
  send_message: {
    description: 'Send a short coordination message to another registered employee.',
    schema: employee.extend({ recipient: id, message: text(480) }),
  },
  delegate_assignment: {
    description: 'Create an assignment for another registered employee.',
    schema: employee.extend({ recipient: id, task: text(240) }),
  },
  request_attention: {
    description: 'Report a need for human input.',
    schema: employee.extend({ task: text(240) }),
  },
  complete_assignment: {
    description: 'Complete an assignment delegated to you.',
    schema: employee.extend({ assignmentId: id }),
  },
};
type Tool = keyof typeof tools;
type Credential = z.infer<typeof employee>;
type Assignment = { id: string; sender: string; recipient: string; task: string; createdAt: string; completedAt: string | null };
type Message = { id: string; sender: string; recipient: string; message: string; createdAt: string };
const hash = (secret: string) => createHash('sha256').update(secret).digest();

function tokenMatches(secret: string, stored: string | undefined) {
  return Boolean(stored && timingSafeEqual(hash(secret), Buffer.from(stored, 'hex')));
}

function availableEmployee(store: Store, employeeId: string) {
  const worker = store.get<Worker>('workers', employeeId);
  if (!worker || worker.type !== 'employee' || worker.provider !== 'dots' || worker.adjustments.hidden) {
    throw new ApiError(404, 'Employee unavailable.');
  }
  for (const projectId of [worker.projectId, worker.adjustments.projectId]) {
    const project = projectId && store.get<Project>('projects', projectId);
    if (project && (project.visibility !== 'visible' || project.ignored)) {
      throw new ApiError(404, 'Employee unavailable.');
    }
  }
  return worker;
}

function authenticatedEmployee(store: Store, args: Credential) {
  const secret = store.get<string>('settings', 'employee:' + args.employeeId);
  if (!tokenMatches(args.employeeToken, secret)) throw new ApiError(403, 'Invalid employee credential.');
  return availableEmployee(store, args.employeeId);
}

function emit(store: Store, worker: Worker, type: Event['type'], payload: Event['payload'], correlationId?: string) {
  store.insertEvents([{
    id: randomUUID(), version: 1, provider: worker.provider, instanceId: worker.instanceId,
    sessionId: worker.sessionId, agentId: worker.externalAgentId, projectId: worker.projectId ?? undefined,
    type, occurredAt: new Date().toISOString(), provenance: 'reported', payload, correlationId,
  }]);
}

function runTool(store: Store, name: Tool, raw: unknown) {
  if (name === 'register_employee') {
    const args = tools[name].schema.parse(raw);
    const employeeId = stableId('dots', 'local', args.externalId);
    const existing = store.get<string>('settings', 'employee:' + employeeId);
    if (existing && (!args.employeeToken || !tokenMatches(args.employeeToken, existing))) {
      throw new ApiError(403, 'Employee identity already registered.');
    }
    if (existing) availableEmployee(store, employeeId);
    if (args.projectId) {
      const project = store.get<Project>('projects', args.projectId);
      if (!project || project.visibility !== 'visible' || project.ignored) throw new ApiError(400, 'Project unavailable.');
    }
    const employeeToken = existing ? args.employeeToken! : randomBytes(32).toString('base64url');
    const events = store.insertEvents([{
      id: randomUUID(), version: 1, provider: 'dots', instanceId: 'local', sessionId: args.externalId,
      type: existing ? 'agent.metadata_updated' : 'agent.started',
      projectId: args.projectId, occurredAt: new Date().toISOString(), provenance: 'reported',
      payload: { employee: true, name: safeEmployeeName(args.name) },
    }]);
    if (events[0].status === 'excluded') throw new ApiError(404, 'Employee unavailable.');
    store.put('settings', 'employee:' + employeeId, hash(employeeToken).toString('hex'));
    return { employeeId, employeeToken };
  }

  const caller = authenticatedEmployee(store, employee.parse(raw));
  switch (name) {
    case 'report_status': {
      const { status, task, model, reasoning, role, progress } = tools[name].schema.parse(raw);
      emit(store, caller, 'agent.status_changed', { status, task, model, reasoning, role, progress });
      return { reported: true };
    }
    case 'get_assignments': {
      const related = (entry: { sender: string; recipient: string }) => {
        if (entry.sender !== caller.id && entry.recipient !== caller.id) return false;
        try { return Boolean(availableEmployee(store, entry.sender === caller.id ? entry.recipient : entry.sender)); }
        catch { return false; }
      };
      return {
        assignments: store.list<Assignment>('assignments').filter(related).slice(-100),
        messages: store.list<Message>('messages').filter(related).slice(-100),
      };
    }
    case 'send_message': {
      const args = tools[name].schema.parse(raw);
      const recipient = availableEmployee(store, args.recipient);
      const entry: Message = { id: randomUUID(), sender: caller.id, recipient: recipient.id,
        message: cleanText(args.message), createdAt: new Date().toISOString() };
      store.put('messages', entry.id, entry);
      emit(store, caller, 'agent.message', {}, entry.id);
      return { messageId: entry.id };
    }
    case 'delegate_assignment': {
      const args = tools[name].schema.parse(raw);
      const recipient = availableEmployee(store, args.recipient);
      if (caller.id === recipient.id) throw new ApiError(400, 'Choose another employee.');
      const entry: Assignment = { id: randomUUID(), sender: caller.id, recipient: recipient.id,
        task: cleanText(args.task), createdAt: new Date().toISOString(), completedAt: null };
      store.put('assignments', entry.id, entry);
      emit(store, caller, 'agent.delegated', {}, entry.id);
      return { assignmentId: entry.id };
    }
    case 'request_attention': {
      const args = tools[name].schema.parse(raw);
      emit(store, caller, 'approval.requested', { task: args.task });
      return { requested: true };
    }
    case 'complete_assignment': {
      const args = tools[name].schema.parse(raw);
      const assignment = store.get<Assignment>('assignments', args.assignmentId);
      if (!assignment || assignment.recipient !== caller.id) throw new ApiError(404, 'Assignment not found.');
      availableEmployee(store, assignment.sender);
      if (!assignment.completedAt) {
        assignment.completedAt = new Date().toISOString();
        store.put('assignments', assignment.id, assignment);
        emit(store, caller, 'task.completed', {}, assignment.id);
      }
      return { assignmentId: assignment.id, completedAt: assignment.completedAt };
    }
  }
}

const request = z.object({
  jsonrpc: z.literal('2.0'), id: z.union([z.string(), z.number()]).optional(),
  method: z.string().min(1).max(120), params: z.record(z.string(), z.unknown()).optional(),
});

export const protocolVersion = '2025-06-18';

export function handleMcp(store: Store, body: unknown, onChange: () => void) {
  const parsed = request.safeParse(body);
  if (!parsed.success) {
    return { status: 400, body: { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid JSON-RPC request.' } } };
  }
  const { id, method, params } = parsed.data;
  if (id === undefined) return { status: 202 };
  const response = (result: unknown) => ({ status: 200, body: { jsonrpc: '2.0', id, result } });
  const error = (code: number, message: string) => ({ status: 200, body: { jsonrpc: '2.0', id, error: { code, message } } });
  switch (method) {
    case 'initialize':
      return response({ protocolVersion, capabilities: { tools: {} },
        serverInfo: { name: 'agent-quarter', version: '1.0.0' } });
    case 'ping':
      return response({});
    case 'tools/list':
      return response({ tools: Object.entries(tools).map(([name, definition]) => ({
        name, description: definition.description, inputSchema: z.toJSONSchema(definition.schema),
      })) });
    case 'tools/call': {
      const name = params?.name;
      if (typeof name !== 'string' || !Object.hasOwn(tools, name)) return error(-32602, 'Unknown tool.');
      try {
        const result = store.db.transaction(() => runTool(store, name as Tool, params?.arguments))();
        onChange();
        return response({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result });
      } catch (failure) {
        const message = failure instanceof z.ZodError ? 'Invalid arguments.'
          : failure instanceof ApiError ? failure.message : 'Tool failed.';
        return response({ isError: true, content: [{ type: 'text', text: message }] });
      }
    }
    default:
      return error(-32601, 'Method not found.');
  }
}
