import { collectHook } from '../integrations/codex/hook-spool.mjs'

const maxBytes = 256 * 1024
const deadline = setTimeout(() => process.exit(0), 400)
try {
  const chunks = []
  let size = 0
  for await (const chunk of process.stdin) {
    size += chunk.length
    if (size > maxBytes) process.exit(0)
    chunks.push(chunk)
  }
  const input = JSON.parse(Buffer.concat(chunks).toString())
  const dataDir = process.argv[2] === '--data-dir' ? process.argv[3] : undefined
  await collectHook(input, { dataDir })
} catch {
  // Codex must continue if the observer cannot record an event.
} finally {
  clearTimeout(deadline)
}
