import { realpath } from 'node:fs/promises'
import { sep } from 'node:path'
import {
  absolutePath, dataDirPath, excludedBy, gitRoot, identifier, label, noticeText, observedEvent, readExclusions,
} from '../codex/common.mjs'
import { drainSpool, pendingEvents, queueEvent } from '../spool.mjs'

const PROVIDER = 'claude-code'
const HOOK_TYPES = {
  SessionStart: 'agent.started',
  SessionEnd: 'agent.stopped',
  UserPromptSubmit: 'task.started',
  PreToolUse: 'tool.started',
  PostToolUse: 'tool.completed',
  PostToolUseFailure: 'tool.completed',
  PermissionRequest: 'approval.requested',
  PermissionDenied: 'tool.completed',
  SubagentStart: 'subagent.started',
  SubagentStop: 'subagent.completed',
  Stop: 'task.completed',
  StopFailure: 'task.failed',
  Interrupt: 'task.interrupted',
}
export const HOOK_EVENTS = Object.keys(HOOK_TYPES)
const TYPES = [...new Set([...Object.values(HOOK_TYPES), 'agent.resumed'])]
// Work that leaves the approved folders must still be able to finish.
const CLOSING = ['agent.stopped', 'task.completed', 'task.failed', 'task.interrupted', 'subagent.completed']
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max']
const QUESTION = 'AskUserQuestion'

function eventType(hook, input) {
  if (hook === 'SessionStart' && input.source === 'resume') return 'agent.resumed'
  if (hook === 'PreToolUse' && input.tool_name === QUESTION) return 'approval.requested'
  return HOOK_TYPES[hook]
}

/** The only text kept is what Codex already shows: the question being asked and the opening of the final answer. */
function notice(hook, input) {
  if (hook === 'PreToolUse' && input.tool_name === QUESTION) return noticeText(input.tool_input?.questions?.[0]?.question)
  if (hook === 'Stop') return noticeText(input.last_assistant_message)
}

function payloadFor(hook, type, input) {
  const effort = input.effort?.level
  return {
    // "claude-x[1m]" is the same model with a longer context.
    model: typeof input.model === 'string' ? identifier(input.model.replace(/\[\w{1,8}\]$/, '')) : undefined,
    reasoning: EFFORTS.includes(effort) ? effort : undefined,
    role: label(input.agent_type),
    tool: label(input.tool_name),
    planMode: typeof input.permission_mode === 'string' ? input.permission_mode === 'plan' : undefined,
    requestKind: type !== 'approval.requested' ? undefined : hook === 'PermissionRequest' ? 'approval' : 'question',
    message: notice(hook, input),
    // A session start is idle even if the last thing seen was a question, such as after a crash.
    status: hook === 'SessionStart' ? 'idle' : undefined,
  }
}

/** The real folder, when it sits inside a folder the user approved. */
async function approvedPath(cwd, roots) {
  const real = await realpath(cwd).catch(() => undefined)
  if (!real) return
  for (const root of roots) {
    const approved = await realpath(root).catch(() => undefined)
    if (approved && (real === approved || real.startsWith(approved + sep))) return real
  }
}

/** Turns one documented hook message into one queued event. Anything it does not recognise is dropped. */
export async function collectHook(input, { dataDir = dataDirPath(), roots = [], now = new Date() } = {}) {
  const hook = input?.hook_event_name
  if (!HOOK_EVENTS.includes(hook)) return false
  // A question also asks for permission. The question itself is the better notice.
  if (hook === 'PermissionRequest' && input.tool_name === QUESTION) return false
  // Compaction happens inside a turn. It does not start a session.
  if (hook === 'SessionStart' && input.source === 'compact') return false
  const session = identifier(input.session_id)
  const cwd = absolutePath(input.cwd)
  if (!session || !cwd) return false
  const child = input.agent_id !== undefined || hook.startsWith('Subagent')
  // Internal agents also report a stop, often with no type. The service ignores the rest, which never started.
  if (child && !input.agent_type) return false
  // Agent IDs are only documented as unique inside their session.
  const sessionId = child ? input.agent_id && identifier(`${session}:${input.agent_id}`) : session
  if (!sessionId) return false

  const type = eventType(hook, input)
  const real = await approvedPath(cwd, roots)
  if (!real && !CLOSING.includes(type)) return false
  const worker = { provider: PROVIDER, sessionId, parentAgentId: child ? session : undefined }
  const context = { ...worker, cwd: real, repositoryRoot: await gitRoot(real) }
  // The folder is checked as it was named and as it really is.
  const original = { cwd, repositoryRoot: await gitRoot(cwd) }
  const candidates = [{ ...worker, ...original }, context]
  const manifest = await readExclusions(dataDir)
  if (!manifest || candidates.some((candidate) => excludedBy(manifest, candidate))) return false

  const occurredAt = now.toISOString()
  const turnId = child ? undefined : identifier(input.prompt_id)
  // A turn can stop more than once, so only a prompt and a tool call have a lasting key.
  const key = identifier(input.tool_use_id) ?? (hook === 'UserPromptSubmit' ? turnId : undefined) ?? `${occurredAt} ${input.tool_name}`
  // A permission request has no call ID. The tool name is all it shares with the call that settles it.
  const correlationId = hook === 'PreToolUse' && type === 'tool.started' ? undefined : label(input.tool_name)
  const event = observedEvent(PROVIDER, context, type, occurredAt, {
    turnId, correlationId, key, payload: real ? payloadFor(hook, type, input) : {},
  })
  // Only the private spool needs the alias. A closing note outside the roots stays folderless.
  if (real && real !== cwd) event.originalPath = original
  return queueEvent(event, candidates, dataDir)
}

export const pendingHookEvents = (dataDir) => pendingEvents(PROVIDER, dataDir)
export const drainHookSpool = (options) => drainSpool(PROVIDER, TYPES, { closing: CLOSING, ...options })
