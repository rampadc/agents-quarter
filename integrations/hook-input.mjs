/** Reads one hook message from standard input. It prints nothing and always exits 0, so the agent carries on whatever happens here. */
export async function readHook(collect, { maxBytes, deadlineMs }) {
  const deadline = setTimeout(() => process.exit(0), deadlineMs)
  try {
    const chunks = []
    let size = 0
    for await (const chunk of process.stdin) {
      size += chunk.length
      if (size > maxBytes) process.exit(0)
      chunks.push(chunk)
    }
    await collect(JSON.parse(Buffer.concat(chunks).toString()))
  } catch {
    // The agent must continue if the observer cannot record an event.
  } finally {
    clearTimeout(deadline)
  }
}
