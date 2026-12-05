#!/usr/bin/env node
import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs, promisify } from 'node:util'
import { drainHookSpool } from '../integrations/codex/hook-spool.mjs'
import { changeHooks, codexHealth, hookPlan, publicHookPlan } from '../integrations/codex/setup.mjs'

async function hookSelfTest() {
  if (process.platform === 'win32') throw new Error('Agents Quarter hooks are available on macOS and Linux. Use local session import on Windows.')
  const dataDir = await mkdtemp(join(tmpdir(), 'agent-quarter-hook-test-'))
  try {
    await writeFile(join(dataDir, 'exclusions.json'), JSON.stringify({ version: 1, projects: [], sessions: [] }), { mode: 0o600 })
    const runtime = fileURLToPath(new URL('./codex-hook.mjs', import.meta.url))
    const execute = promisify((input, cb) => {
      const child = execFile(process.execPath, [runtime, '--data-dir', dataDir], {
        timeout: 1500, maxBuffer: 4096,
      }, cb)
      child.stdin.end(JSON.stringify(input))
    })
    await execute({ hook_event_name: 'SessionStart', source: 'startup', session_id: 'hook-self-test', cwd: dataDir })
    let type
    const { eventsEmitted } = await drainHookSpool({ dataDir, onEvent: (event) => { type = event.type } })
    const passed = eventsEmitted === 1 && type === 'agent.started'
    if (!passed) throw new Error('The isolated hook test did not capture the expected lifecycle event.')
    return { synthetic: true, passed, eventsEmitted, type }
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

const usage = 'Usage: node scripts/codex-setup.mjs detect|preview|install|uninstall|test [--apply] [--codex-home PATH] [--data-dir PATH]'
try {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { help: { type: 'boolean', short: 'h' }, apply: { type: 'boolean' }, 'codex-home': { type: 'string' }, 'data-dir': { type: 'string' } },
  })
  if (values.help) {
    console.log(usage)
    process.exit(0)
  }
  const [action = 'detect'] = positionals
  if (positionals.length > 1) throw new Error('Pass a single setup action.')
  const paths = { codexHome: values['codex-home'], dataDir: values['data-dir'] }
  let result
  switch (action) {
    case 'detect':
      result = await codexHealth(paths)
      break
    case 'preview':
      result = publicHookPlan(await hookPlan(paths))
      break
    case 'install':
    case 'uninstall':
      result = values.apply ? await changeHooks({ ...paths, action, apply: true })
        : publicHookPlan(await hookPlan({ ...paths, action }))
      break
    case 'test':
      result = await hookSelfTest()
      break
    default:
      throw new Error(usage)
  }
  console.log(JSON.stringify(result, null, 2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
