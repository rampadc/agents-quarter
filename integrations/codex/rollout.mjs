import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, open, opendir, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import Database from 'better-sqlite3'
import {
  absolutePath, codexEvent, codexHomePath, dataDirPath, excludedBy, gitRoot, identifier, INSTANCE_ID,
  label, noticeText, readExclusions, resolutionFor, UUID,
} from './common.mjs'

const ROLLOUT = /^rollout-\d{4}-\d{2}-\d{2}T[\d-]+-([a-f\d-]{36})\.jsonl$/i
const MAX_LINE = 1024 * 1024
const INITIAL_TAIL = 512 * 1024
const INITIAL_SETTINGS = 256 * 1024
const PER_FILE_READ = 512 * 1024
const MAX_CANDIDATES = 1024
const TRACKED_FILES = 128
const FILES_PER_SCAN = 24
const SCAN_BYTES = 8 * 1024 * 1024
const COLLECTED_LINE = /^\{\s*"timestamp":\s*"[^"]+",\s*(?:"ordinal":\s*\d+,\s*)?"type":\s*"(?:session_meta|turn_context|event_msg|response_item)",/
const EVENT_KIND = /"type":\s*"event_msg",\s*"payload":\s*\{\s*"type":\s*"([^"]+)"/
const TRACKED_CALL = /"type":\s*"response_item",\s*"payload":\s*\{\s*"type":\s*"function_call",.*?"name":\s*"(?:request_user_input|request_user_input_async|update_plan)"\s*,/
const USER_INPUT_RETURN = /"type":\s*"response_item",\s*"payload":\s*\{\s*"type":\s*"function_call_output",.*?"call_id":\s*"([\w.:-]{1,128})"\s*,/
const NOTICE_DETAILS_VERSION = 2
const COLLECTED_EVENTS = new Set([
  'task_started', 'task_complete', 'turn_aborted', 'thread_settings_applied',
  'item_started', 'item_completed', 'exec_command_begin', 'exec_command_end',
  'patch_apply_begin', 'patch_apply_end', 'mcp_tool_call_begin', 'mcp_tool_call_end',
  'exec_approval_request', 'apply_patch_approval_request', 'request_permissions', 'request_user_input',
  'request_user_input_response', 'approval_resolved',
])
const TOOL_ITEM = {
  CommandExecution: 'Command execution', FileChange: 'File change', McpToolCall: 'MCP tool',
  ImageView: 'Image view', WebSearch: 'Web search',
}
const LEGACY_TOOL_EVENTS = {
  exec_command_begin: ['tool.started', 'Command execution'],
  exec_command_end: ['tool.completed', 'Command execution'],
  patch_apply_begin: ['tool.started', 'File change'],
  patch_apply_end: ['tool.completed', 'File change'],
  mcp_tool_call_begin: ['tool.started', 'MCP tool'],
  mcp_tool_call_end: ['tool.completed', 'MCP tool'],
  exec_approval_request: ['approval.requested', 'Command execution'],
  apply_patch_approval_request: ['approval.requested', 'File change'],
  request_permissions: ['approval.requested', 'Permissions'],
  request_user_input: ['approval.requested', 'User input'],
}
const RESOLUTION_EVENTS = new Set(['request_user_input_response', 'approval_resolved'])

function dateString(value) {
  const date = typeof value === 'string' && value.length <= 48 ? new Date(value) : null
  return date && Number.isFinite(date.valueOf()) ? date.toISOString() : undefined
}

function asUuid(value) {
  return typeof value === 'string' && UUID.test(value) ? value.toLowerCase() : undefined
}

async function listRollouts(root, found, depth = 0, budget = { directories: 600, entries: 8192 }) {
  if (depth > 3 || found.length >= MAX_CANDIDATES || budget.directories-- <= 0 || budget.entries <= 0) return
  let directory
  try {
    if (!(await lstat(root)).isDirectory()) return
    directory = await opendir(root)
  } catch {
    return
  }
  const children = []
  for await (const entry of directory) {
    if (budget.entries-- <= 0) break
    if (entry.isDirectory() && /^\d{2,4}$/.test(entry.name) && children.length < 64) children.push(entry.name)
    if (entry.isFile() && ROLLOUT.test(entry.name)) found.push(join(root, entry.name))
    if (found.length >= MAX_CANDIDATES) break
  }
  for (const child of children.sort().reverse()) {
    await listRollouts(join(root, child), found, depth + 1, budget)
  }
}

async function readPiece(file, offset, bytes) {
  if (bytes <= 0) return Buffer.alloc(0)
  const buffer = Buffer.alloc(bytes)
  const { bytesRead } = await file.read(buffer, 0, bytes, offset)
  return buffer.subarray(0, bytesRead)
}

function parseRecord(raw, settingsOnly = false) {
  const prefix = raw.subarray(0, 300).toString()
  if (!COLLECTED_LINE.test(prefix)) return
  const kind = prefix.match(EVENT_KIND)?.[1]
  if (settingsOnly && kind !== 'thread_settings_applied' && !/"type":\s*"turn_context"/.test(prefix)) return
  if (/"type":\s*"response_item"/.test(prefix) && !TRACKED_CALL.test(prefix)) return
  if (kind && !COLLECTED_EVENTS.has(kind)) return
  if ((kind === 'item_completed' || kind === 'item_started') && !/"(?:SubAgentActivity|CommandExecution|FileChange|McpToolCall|ImageView|WebSearch)"/.test(prefix)) return
  try {
    const record = JSON.parse(raw.toString())
    if (record.payload && dateString(record.timestamp)) return record
  } catch {
    // A concurrently rewritten record or unfamiliar schema will be revisited on file changes.
  }
}

function agentSettings(source) {
  return { model: identifier(source?.model), reasoning: label(source?.effort ?? source?.reasoning_effort) }
}

function sessionMetadata(record, expectedId) {
  if (record?.type !== 'session_meta') return
  const entry = record.payload
  const sessionId = asUuid(entry.id)
  const cwd = absolutePath(entry.cwd)
  if (sessionId !== expectedId || !cwd) return
  const spawn = entry.source?.subagent?.thread_spawn
  return {
    sessionId, cwd, at: dateString(entry.timestamp) || dateString(record.timestamp),
    parentAgentId: asUuid(spawn?.parent_thread_id), role: label(spawn?.agent_role),
    name: spawn ? label(spawn.agent_nickname ?? entry.agent_nickname) : undefined,
  }
}

function threadLabel(value) {
  return typeof value === 'string' && !/[\x00-\x1f\x7f-\x9f\u2028\u2029]/.test(value)
    ? value.slice(0, 120).trim() || undefined : undefined
}

async function readThreadMetadata(codexHome, sessionIds) {
  const path = join(codexHome, 'state_5.sqlite')
  let database
  try {
    const before = await lstat(path)
    if (!before.isFile()) return []
    database = new Database(path, { readonly: true, fileMustExist: true, timeout: 40 })
    const columns = new Set(database.pragma('table_info(threads)').map(({ name }) => name))
    const column = (name) => columns.has(name) ? 't.' + name : 'NULL'
    const previews = ['first_user_message', 'preview'].filter((name) => columns.has(name))
    const trim = (name) => `trim(t.${name}, char(9, 10, 11, 12, 13, 32))`
    // Older clients sometimes store the opening prompt in title. Filter it inside SQLite.
    const checkTitle = () => {
      if (!columns.has('title') || !previews.length) return 'NULL'
      const hasPreview = previews.map((preview) => `length(${trim(preview)}) > 0`).join(' OR ')
      const name = 'title'
      const comparisons = previews.map((preview) => `AND coalesce(instr(${trim(preview)}, ${trim(name)}), 0) != 1`).join(' ')
      return `CASE WHEN length(${trim(name)}) BETWEEN 1 AND 120 AND (${hasPreview}) ${comparisons} THEN ${trim(name)} END`
    }
    const receipts = new Set(database.pragma('table_info(thread_read_receipts)').map(({ name }) => name))
    const hasReceipts = ['thread_id', 'first_unread_turn', 'last_published_turn'].every((name) => receipts.has(name))
    const rows = database.prepare(`
      SELECT t.id, coalesce(nullif(trim(substr(${column('name')}, 1, 120)), ''), ${checkTitle()}) AS title,
        ${column('agent_nickname')} AS nickname, ${column('agent_role')} AS role,
        ${column('model')} AS model, ${column('reasoning_effort')} AS effort
        ${hasReceipts ? ', r.first_unread_turn AS firstUnreadTurn, r.last_published_turn AS lastPublishedTurn' : ''}
      FROM threads t ${hasReceipts ? 'LEFT JOIN thread_read_receipts r ON r.thread_id = t.id' : ''}
      WHERE t.id IN (${sessionIds.map(() => '?').join(',')})
    `).all(...sessionIds)
    const after = await lstat(path)
    return before.dev === after.dev && before.ino === after.ino ? rows : []
  } catch {
    return []
  } finally {
    database?.close()
  }
}

async function refreshThreadMetadata(codexHome, files, excluded, emit) {
  const entries = new Map()
  for (const [name, entry] of Object.entries(files)) {
    if (await excluded({ ...entry.meta, provider: 'codex', instanceId: INSTANCE_ID })) delete files[name]
    else entries.set(entry.meta.sessionId, [name, entry])
  }
  if (!entries.size) return
  const metadata = await readThreadMetadata(codexHome, [...entries.keys()])
  for (const thread of metadata) {
    const [name, entry] = entries.get(thread.id)
    const lastPublishedTurn = asUuid(thread.lastPublishedTurn)
    const firstUnreadTurn = thread.firstUnreadTurn === null ? null : asUuid(thread.firstUnreadTurn)
    const payload = {
      sessionTitle: threadLabel(thread.title) ?? null,
      name: entry.meta.parentAgentId ? threadLabel(thread.nickname) : undefined,
      role: entry.meta.parentAgentId ? label(thread.role) : undefined,
      sessionModel: identifier(thread.model) ?? null,
      sessionReasoning: identifier(thread.effort) ?? null,
      codexReadReceipt: lastPublishedTurn && firstUnreadTurn !== undefined ? {
        lastPublishedTurn, firstUnreadTurn,
      } : undefined,
    }
    const fingerprint = createHash('sha256').update(JSON.stringify(payload)).digest('hex')
    if (fingerprint === entry.threadMetadataFingerprint) continue
    if (!entry.threadMetadataFingerprint && !Object.values(payload).some(Boolean)) continue
    const previous = Date.parse(entry.threadMetadataAt) || 0
    const at = new Date(Math.max(Date.now(), previous + 1)).toISOString()
    if (await emit(codexEvent(entry.meta, 'agent.metadata_updated', at, {
      key: `thread-metadata-${at}-${fingerprint}`, payload,
    }))) {
      files[name] = { ...entry, threadMetadataFingerprint: fingerprint, threadMetadataAt: at }
    }
  }
}

function firstQuestion(questions) {
  return Array.isArray(questions) ? questions.find((item) => typeof item?.question === 'string')?.question : undefined
}

function rolloutEvent(record, context, pendingQuestions) {
  const entry = record.payload
  const turnId = identifier(entry.turn_id)
  const at = dateString(record.timestamp)
  if (record.type === 'response_item' && pendingQuestions) {
    const callId = identifier(entry.call_id)
    // A plan revision is a visual cue only. Never collect its arguments or
    // change the worker's status, collaboration mode, or tool lifecycle.
    if (entry.type === 'function_call' && entry.name === 'update_plan' && callId) {
      return codexEvent(context, 'agent.metadata_updated', at, {
        turnId, key: 'plan-' + callId, payload: { tool: 'update_plan' },
      })
    }
    if (entry.type !== 'function_call' || !['request_user_input', 'request_user_input_async'].includes(entry.name) || !callId) return
    try {
      const input = JSON.parse(entry.arguments)
      const message = noticeText(firstQuestion(input?.questions))
      if (!message || (input.is_blocking ?? input.isBlocking) === false) return
      if (pendingQuestions.size < 16) pendingQuestions.add(callId)
      return codexEvent(context, 'approval.requested', at, {
        turnId, key: callId, correlationId: callId, payload: { message, requestKind: 'question', tool: 'User input' },
      })
    } catch {
      return
    }
  }
  if (record.type === 'turn_context' || entry.type === 'thread_settings_applied') {
    const payload = agentSettings(record.type === 'turn_context' ? entry : entry.thread_settings)
    const mode = entry.collaboration_mode?.mode
    if (mode === 'plan' || mode === 'default') payload.planMode = mode === 'plan'
    if (payload.model || payload.reasoning || payload.planMode !== undefined) {
      return codexEvent(context, 'agent.metadata_updated', at, { turnId, payload })
    }
  }
  if (record.type !== 'event_msg') return
  switch (entry.type) {
    case 'task_started':
      pendingQuestions?.clear()
      return codexEvent(context, 'task.started', at, { turnId })
    case 'task_complete':
      pendingQuestions?.clear()
      return codexEvent(context, 'task.completed', at, {
        turnId, payload: { message: noticeText(entry.last_agent_message) },
      })
    case 'turn_aborted':
      pendingQuestions?.clear()
      return codexEvent(context, 'task.interrupted', at, { turnId })
    case 'item_started':
    case 'item_completed': {
      const item = entry.item
      if (item?.type === 'SubAgentActivity') {
        const child = asUuid(item.agent_thread_id)
        if (!child || child === context.sessionId) return
        if (item.kind === 'interacted' && entry.type === 'item_completed') {
          return codexEvent(context, 'agent.message', at, {
            turnId, recipientAgentId: child, key: identifier(item.id),
          })
        }
        const relation = { ...context, sessionId: child, parentAgentId: context.sessionId }
        if (item.kind === 'started') {
          return codexEvent(relation, 'subagent.started', at, {
            correlationId: turnId, key: identifier(item.id) || 'rollout-' + child, payload: agentSettings(item),
          })
        }
        if (item.kind === 'completed' || item.kind === 'interrupted') {
          return codexEvent(relation, item.kind === 'completed' ? 'subagent.completed' : 'task.interrupted', at, {
            correlationId: turnId, key: identifier(item.id) || at,
          })
        }
      }
      if (item && Object.hasOwn(TOOL_ITEM, item.type)) {
        const tool = item.type === 'McpToolCall' ? label(item.tool) || TOOL_ITEM[item.type] : TOOL_ITEM[item.type]
        return codexEvent(context, entry.type === 'item_started' ? 'tool.started' : 'tool.completed', at, {
          turnId, key: identifier(item.id), correlationId: identifier(item.id), payload: { tool },
        })
      }
      break
    }
    default: {
      const requestId = identifier(entry.call_id ?? entry.request_id ?? entry.id)
      if (RESOLUTION_EVENTS.has(entry.type)) {
        return codexEvent(context, 'approval.resolved', at, { turnId, key: requestId, correlationId: requestId })
      }
      const mapping = Object.hasOwn(LEGACY_TOOL_EVENTS, entry.type) && LEGACY_TOOL_EVENTS[entry.type]
      if (!mapping) return
      const [type, tool] = mapping
      if (type === 'approval.requested' && (entry.is_blocking ?? entry.isBlocking) === false) return
      const question = entry.type === 'request_user_input'
      const message = type === 'approval.requested' ? noticeText(
        question
          ? firstQuestion(entry.questions)
          : entry.reason ?? entry.justification,
      ) : undefined
      return codexEvent(context, type, at, {
        turnId, key: requestId, correlationId: requestId, payload: {
          tool, message, requestKind: type === 'approval.requested' ? (question ? 'question' : 'approval') : undefined,
        },
      })
    }
  }
}

function userInputResolution(raw, context, pendingQuestions) {
  if (!pendingQuestions.size) return
  const prefix = raw.subarray(0, 300).toString()
  const callId = prefix.match(USER_INPUT_RETURN)?.[1]
  const at = dateString(prefix.match(/^\{\s*"timestamp":\s*"([^"]+)"/)?.[1])
  if (at && callId && pendingQuestions.delete(callId)) {
    return codexEvent(context, 'approval.resolved', at, { key: callId, correlationId: callId })
  }
}

function resultFor(state) {
  return { state, filesScanned: 0, eventsEmitted: 0, skippedLargeLines: 0 }
}

export async function scanCodexSessions({
  codexHome = codexHomePath(), dataDir = dataDirPath(), state, isExcluded, onEvent,
  maxFiles = FILES_PER_SCAN, maxBytes = SCAN_BYTES,
} = {}) {
  const previous = state?.version === 1 && state.files && typeof state.files === 'object' ? state : {}
  const result = resultFor({ version: 1, nextIndex: 0, files: {} })
  const manifest = await readExclusions(dataDir)
  const checked = new Map()
  const excluded = (candidate) => {
    const key = JSON.stringify([candidate.sessionId, candidate.parentAgentId, candidate.cwd, candidate.repositoryRoot])
    if (!checked.has(key)) checked.set(key, excludedBy(manifest, candidate) || isExcluded?.(candidate))
    return checked.get(key)
  }
  const emit = async (event) => {
    const candidate = resolutionFor(event)
    if (await excluded(candidate)) return false
    if (event.recipientAgentId && await excluded({
      provider: event.provider, instanceId: event.instanceId, sessionId: event.recipientAgentId,
      parentAgentId: event.sessionId,
    })) return false
    await onEvent?.(event)
    result.eventsEmitted++
    return true
  }
  const paths = []
  await listRollouts(join(codexHome, 'sessions'), paths)
  const candidates = []
  // Stat in batches so a large local history can't monopolise the event loop.
  for (let i = 0; i < paths.length; i += 32) {
    const entries = await Promise.all(paths.slice(i, i + 32).map(async (path) => {
      const info = await stat(path).catch(() => undefined)
      return info?.isFile() && { path, info }
    }))
    candidates.push(...entries.filter(Boolean))
  }
  candidates.sort((a, b) => b.info.mtimeMs - a.info.mtimeMs || a.path.localeCompare(b.path))
  candidates.length = Math.min(candidates.length, TRACKED_FILES)
  const newest = new Set(candidates.map(({ path }) => basename(path)))
  const files = result.state.files
  // Store only bounded cursors and the minimum routing metadata for included sessions.
  for (const [name, entry] of Object.entries(previous.files || {})) {
    if (newest.has(name) && entry?.meta && !excludedBy(manifest, entry.meta)) files[name] = entry
  }
  if (!candidates.length) return result
  const start = Number.isSafeInteger(previous.nextIndex) && previous.nextIndex >= 0 ? previous.nextIndex % candidates.length : 0
  const byteLimit = Math.min(SCAN_BYTES, Math.max(1, Number.isFinite(maxBytes) ? maxBytes : SCAN_BYTES))
  const fileLimit = Math.min(FILES_PER_SCAN, Math.max(1, Number.isFinite(maxFiles) ? maxFiles : FILES_PER_SCAN))
  result.state.nextIndex = (start + 1) % candidates.length
  let consumed = 0
  for (let index = 0; index < candidates.length; index++) {
    const current = (index + start) % candidates.length
    const { path, info } = candidates[current]
    const name = basename(path)
    const saved = files[name]
    if (saved?.noticeDetails === NOTICE_DETAILS_VERSION && saved.ino === info.ino && saved.size === info.size && saved.mtime === info.mtimeMs) {
      const candidate = { ...saved.meta, provider: 'codex', instanceId: INSTANCE_ID }
      if (await excluded(candidate)) delete files[name]
      continue
    }
    if (result.filesScanned >= fileLimit || byteLimit - consumed < Math.min(byteLimit, 64 * 1024)) {
      result.state.nextIndex = current
      break
    }
    let file
    try {
      file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    } catch {
      continue
    }
    try {
      const actual = await file.stat()
      if (!actual.isFile()) continue
      const sameFile = saved?.noticeDetails === NOTICE_DETAILS_VERSION && saved.ino === actual.ino && saved.size <= actual.size
        && !(saved.size === actual.size && saved.mtime !== actual.mtimeMs)
      const read = async (offset, bytes) => {
        const piece = await readPiece(file, offset, Math.min(bytes, byteLimit - consumed))
        consumed += piece.length
        return piece
      }
      result.filesScanned++
      let meta = sameFile ? saved.meta : undefined
      let offset = sameFile ? saved.offset : 0
      let discard = sameFile && saved.discard
      const pendingQuestions = new Set(sameFile ? saved.pendingQuestions : [])
      if (!meta) {
        delete files[name]
        let head = await read(0, Math.min(32 * 1024, actual.size))
        let end = head.indexOf(10)
        while (end === -1 && head.length < Math.min(MAX_LINE, actual.size)) {
          const extra = await read(head.length, Math.min(head.length || 1, MAX_LINE - head.length, actual.size - head.length))
          if (!extra.length) break
          head = Buffer.concat([head, extra])
          end = head.indexOf(10, head.length - extra.length)
        }
        if (end === -1) continue
        meta = sessionMetadata(parseRecord(head.subarray(0, end)), name.match(ROLLOUT)[1].toLowerCase())
        if (!meta) continue
        const candidate = { ...meta, provider: 'codex', instanceId: INSTANCE_ID }
        if (await excluded(candidate)) continue
        meta.repositoryRoot = await gitRoot(meta.cwd)
        if (!await emit(codexEvent(meta, 'agent.discovered', meta.at, {
          key: meta.sessionId, payload: { name: meta.name, role: meta.role },
        }))) continue
        offset = Math.max(end + 1, actual.size - INITIAL_TAIL)
        discard = offset > end + 1
        if (discard) {
          // Recent tails can contain only tools and completion. Recover initial model settings from the head.
          const prefix = await read(end + 1, Math.min(INITIAL_SETTINGS, offset - end - 1))
          let first = 0
          while (first < prefix.length) {
            const last = prefix.indexOf(10, first)
            if (last === -1) break
            const record = parseRecord(prefix.subarray(first, last), true)
            const event = record && rolloutEvent(record, meta)
            if (event?.type === 'agent.metadata_updated') await emit(event)
            first = last + 1
          }
        }
      }
      const candidate = { ...meta, provider: 'codex', instanceId: INSTANCE_ID }
      if (await excluded(candidate)) {
        delete files[name]
        continue
      }
      let bytes = await read(offset, Math.min(PER_FILE_READ, actual.size - offset))
      let position = 0
      if (discard) {
        const boundary = bytes.indexOf(10)
        position = boundary === -1 ? bytes.length : boundary + 1
        discard = boundary === -1
      }
      while (position < bytes.length) {
        let end = bytes.indexOf(10, position)
        if (end === -1 && offset + bytes.length < actual.size) {
          const extra = await read(offset + bytes.length, Math.min(MAX_LINE - (bytes.length - position), actual.size - offset - bytes.length))
          bytes = Buffer.concat([bytes, extra])
          end = bytes.indexOf(10, position)
        }
        if (end === -1) {
          if (bytes.length - position >= MAX_LINE) {
            discard = true
            result.skippedLargeLines++
            position = bytes.length
          }
          break
        }
        if (end - position < MAX_LINE) {
          const line = bytes.subarray(position, end)
          const resolution = userInputResolution(line, meta, pendingQuestions)
          const record = !resolution && parseRecord(line)
          const event = resolution || (record && rolloutEvent(record, meta, pendingQuestions))
          if (event) await emit(event)
        } else {
          result.skippedLargeLines++
        }
        position = end + 1
      }
      const next = offset + position
      const { sessionId, parentAgentId, cwd, repositoryRoot } = meta
      files[name] = {
        noticeDetails: NOTICE_DETAILS_VERSION,
        pendingQuestions: pendingQuestions.size ? [...pendingQuestions] : undefined,
        threadMetadataFingerprint: sameFile ? saved.threadMetadataFingerprint : undefined,
        threadMetadataAt: sameFile ? saved.threadMetadataAt : undefined,
        meta: { sessionId, parentAgentId, cwd, repositoryRoot },
        ino: actual.ino, offset: next, discard, size: actual.size,
        mtime: next >= actual.size || (next < actual.size && offset + bytes.length >= actual.size) ? actual.mtimeMs : null,
      }
    } finally {
      await file.close()
    }
  }
  await refreshThreadMetadata(codexHome, files, excluded, emit)
  return result
}
