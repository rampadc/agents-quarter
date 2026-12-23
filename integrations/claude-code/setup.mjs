import { execFile } from 'node:child_process'
import { mkdtemp, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, parse, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { quote } from '../codex/setup.mjs'
import { drainHookSpool, HOOK_EVENTS } from './hook.mjs'

const SCRIPT = fileURLToPath(new URL('../../scripts/claude-code-hook.mjs', import.meta.url))

/** Settings for the user to paste. Claude Code does not wait for an async hook. It ignores `async` on Interrupt, and the output of that hook too. */
export async function hookSettings({ roots, dataDir }) {
  if (!roots.length) throw new Error('Name at least one folder with --root.')
  const approved = await Promise.all(roots.map(async (root) => {
    const path = await realpath(resolve(root)).catch(() => undefined)
    if (!path || !(await stat(path)).isDirectory()) throw new Error(`Not a folder: ${root}`)
    if (path === parse(path).root) throw new Error('Name a project folder, not the whole disk.')
    return path
  }))
  const command = ['/usr/bin/env', '-u', 'NODE_OPTIONS', process.execPath, SCRIPT, '--data-dir', resolve(dataDir),
    ...approved.flatMap((root) => ['--root', root])].map(quote).join(' ')
  const handler = { type: 'command', command, async: true, timeout: 5 }
  return { hooks: Object.fromEntries(HOOK_EVENTS.map((event) => [event, [{ hooks: [handler] }]])) }
}

/** Runs the exact printed command on a made-up session in a temporary folder. */
export async function selfTest() {
  const dataDir = await mkdtemp(join(tmpdir(), 'agent-quarter-claude-code-'))
  try {
    await writeFile(join(dataDir, 'exclusions.json'), '{"version":1,"projects":[],"sessions":[]}', { mode: 0o600 })
    const { hooks } = await hookSettings({ roots: [dataDir], dataDir })
    const { command } = hooks.SessionStart[0].hooks[0]
    const output = await new Promise((done, fail) => {
      const child = execFile('/bin/sh', ['-c', command], { timeout: 5000 }, (error, stdout, stderr) => error ? fail(error) : done(stdout + stderr))
      child.stdin.end(JSON.stringify({ hook_event_name: 'SessionStart', source: 'startup', session_id: 'synthetic', cwd: dataDir }))
    })
    const events = []
    await drainHookSpool({ dataDir, onEvent: (event) => events.push(event) })
    return { synthetic: true, passed: output === '' && events.length === 1 && events[0].type === 'agent.started' }
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}
