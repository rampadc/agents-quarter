import assert from 'node:assert/strict'
import { mkdtemp, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import Database from 'better-sqlite3'
import { readCodexProjects } from './adapter.mjs'

const STATE_SQLITE = '.codex-global-state.sqlite'
const STATE_JSON = '.codex-global-state.json'
const PROJECT_ID = 'a5e9958a-1639-4606-9152-fc5cc61c3e32'

async function fixture(t) {
  const codexHome = await mkdtemp(join(tmpdir(), 'agent-quarter-catalog-'))
  t.after(() => rm(codexHome, { recursive: true, force: true }))
  return codexHome
}

function catalog(codexHome, name) {
  return {
    [PROJECT_ID]: {
      id: PROJECT_ID,
      name,
      rootPaths: [
        join(codexHome, 'first'),
        join(codexHome, 'second'),
        join(codexHome, 'first') + '/.',
        'relative',
        null,
      ],
    },
  }
}

function writeCatalog(db, entries) {
  db.prepare('INSERT OR REPLACE INTO settings VALUES (?, ?, ?)').run('global', 'local-projects', JSON.stringify(entries))
}

function database(path, entries) {
  const db = new Database(path)
  db.exec('CREATE TABLE settings (scope TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (scope, key)) WITHOUT ROWID;')
  writeCatalog(db, entries)
  return db
}

test('uses the current desktop project ID and name for every root across successive scans', async (t) => {
  const codexHome = await fixture(t)
  const dbPath = join(codexHome, STATE_SQLITE)
  const db = database(dbPath, catalog(codexHome, 'First org -- Project'))
  db.prepare('INSERT INTO settings VALUES (?, ?, ?)').run('global', 'electron-persisted-atom-state', 'unrelated private state')
  db.prepare('INSERT INTO settings VALUES (?, ?, ?)').run('other', 'local-projects', JSON.stringify(catalog(codexHome, 'Wrong scope')))
  await writeFile(join(codexHome, STATE_JSON), JSON.stringify({ 'local-projects': catalog(codexHome, 'Old org -- Project') }))
  try {
    const first = await readCodexProjects({ codexHome })
    assert.equal(first.source, 'sqlite')
    assert.equal(first.available, true)
    assert.deepEqual(first.projects, ['first', 'second'].map(root => ({
      id: PROJECT_ID, path: join(codexHome, root), label: 'First org -- Project',
    })))

    writeCatalog(db, catalog(codexHome, 'Néw Org -- Renamed'))
    const second = await readCodexProjects({ codexHome })
    assert.deepEqual(second.projects, first.projects.map(project => ({ ...project, label: 'Néw Org -- Renamed' })))
    assert.notEqual(second.fingerprint, first.fingerprint)
    assert.deepEqual(await readCodexProjects({ codexHome }), second)
  } finally {
    db.close()
  }

  const replacement = join(codexHome, 'replacement.sqlite')
  database(replacement, catalog(codexHome, 'Project without an org')).close()
  await rename(replacement, dbPath)
  const replaced = await readCodexProjects({ codexHome })
  assert.equal(replaced.projects[0]?.label, 'Project without an org')
})

test('reads the legacy catalog only when SQLite is absent and skips unsafe labels and roots', async (t) => {
  const codexHome = await fixture(t)
  const path = join(codexHome, 'first')
  const localProjects = {
    ...catalog(codexHome, '  Legacy org -- Project  '),
    '/missing-id': { name: 'Standalone project', rootPaths: [join(codexHome, 'third')] },
    blank: { name: '  ', rootPaths: [path] },
    multiline: { name: 'Org -- \nProject', rootPaths: [path] },
    overlong: { name: 'w'.repeat(257), rootPaths: [path] },
    invalid: { name: 'No usable roots', rootPaths: ['relative', 'file:///example', '/invalid\0path'] },
  }
  await writeFile(join(codexHome, STATE_JSON), JSON.stringify({
    nested: { 'local-projects': catalog(codexHome, 'Unrelated metadata') },
    'local-projects': localProjects,
  }))

  const result = await readCodexProjects({ codexHome })
  assert.equal(result.source, 'json')
  assert.equal(result.available, true)
  assert.deepEqual(result.projects, [
    { id: PROJECT_ID, path, label: 'Legacy org -- Project' },
    { id: PROJECT_ID, path: join(codexHome, 'second'), label: 'Legacy org -- Project' },
    { id: join(codexHome, 'third'), path: join(codexHome, 'third'), label: 'Standalone project' },
  ])
  assert.deepEqual(await readdir(codexHome), [STATE_JSON])
})

test('never synthesizes a catalog from credentials or restores stale names when SQLite is busy', async (t) => {
  const codexHome = await fixture(t)
  const entries = catalog(codexHome, 'Wrong source')
  const unavailable = { available: false, projects: [], source: 'unavailable' }
  await writeFile(join(codexHome, 'auth.json'), JSON.stringify({ 'local-projects': entries }))
  assert.deepEqual(await readCodexProjects({ codexHome }), unavailable)
  assert.deepEqual(await readdir(codexHome), ['auth.json'])

  await writeFile(join(codexHome, STATE_JSON), JSON.stringify({ 'local-projects': entries }))
  const dbPath = join(codexHome, STATE_SQLITE)
  await writeFile(dbPath, 'incompatible format')
  assert.deepEqual(await readCodexProjects({ codexHome }), unavailable)
  await rm(dbPath)

  const db = database(dbPath, {})
  try {
    db.exec('BEGIN EXCLUSIVE')
    assert.deepEqual(await readCodexProjects({ codexHome }), unavailable)
    db.exec('ROLLBACK')
    const current = await readCodexProjects({ codexHome })
    assert.equal(current.source, 'sqlite')
    assert.equal(current.available, true)
    assert.deepEqual(current.projects, [])
  } finally {
    db.close()
  }
})
