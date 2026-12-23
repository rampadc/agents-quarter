import { parseArgs } from 'node:util'
import { collectHook } from '../integrations/claude-code/hook.mjs'
import { readHook } from '../integrations/hook-input.mjs'

// The message has no time of its own, so use the moment Claude Code started this process.
const now = new Date(performance.timeOrigin)
// Tool results arrive with the message, so it can be large. Nothing from them is kept.
await readHook((input) => {
  const { values } = parseArgs({ options: { 'data-dir': { type: 'string' }, root: { type: 'string', multiple: true } } })
  return collectHook(input, { dataDir: values['data-dir'], roots: values.root, now })
}, { maxBytes: 8 * 1024 * 1024, deadlineMs: 2000 })
