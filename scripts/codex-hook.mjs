import { collectHook } from '../integrations/codex/hook-spool.mjs'
import { readHook } from '../integrations/hook-input.mjs'

const dataDir = process.argv[2] === '--data-dir' ? process.argv[3] : undefined
await readHook((input) => collectHook(input, { dataDir }), { maxBytes: 256 * 1024, deadlineMs: 400 })
