import { parseArgs } from 'node:util'
import { hookSettings, selfTest } from '../integrations/claude-code/setup.mjs'
import { dataDirPath } from '../integrations/codex/common.mjs'

const usage = 'Usage: npm run claude-code -- print --root FOLDER [--root FOLDER] [--data-dir FOLDER]\n       npm run claude-code -- test'
try {
  const { values, positionals: [command] } = parseArgs({
    allowPositionals: true,
    options: { root: { type: 'string', multiple: true, default: [] }, 'data-dir': { type: 'string' } },
  })
  if (process.platform === 'win32') throw new Error('Claude Code hooks are supported on macOS and Linux only.')
  if (command === 'print') {
    console.log(JSON.stringify(await hookSettings({ roots: values.root, dataDir: values['data-dir'] ?? dataDirPath() }), null, 2))
  } else if (command === 'test') {
    const result = await selfTest()
    console.log(JSON.stringify(result))
    if (!result.passed) process.exitCode = 1
  } else {
    throw new Error(usage)
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
