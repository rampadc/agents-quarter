import {
  absolutePath, codexEvent, dataDirPath, excludedBy, gitRoot, identifier,
  label, noticeText, readExclusions, UUID,
} from './common.mjs'
import { drainSpool, pendingEvents, queueEvent } from '../spool.mjs'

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
const TYPES = [...Object.values(HOOK_TYPES), 'agent.resumed']

export const pendingHookEvents = (dataDir = dataDirPath()) => pendingEvents('codex', dataDir)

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
  return queueEvent(event, [context], dataDir)
}

export const drainHookSpool = ({ dataDir = dataDirPath(), ...options } = {}) => drainSpool('codex', TYPES, { dataDir, ...options })
