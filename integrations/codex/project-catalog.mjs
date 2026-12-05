import { createHash } from 'node:crypto'
import { lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import Database from 'better-sqlite3'
import { absolutePath, codexHomePath, identifier, readSmallFile } from './common.mjs'

const CATALOG_KEY = 'local-projects'
const MAX_CATALOG_BYTES = 1024 * 1024
const unavailable = () => ({ projects: [], available: false, source: 'unavailable' })

async function sqliteCatalog(file) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const before = await lstat(file).catch(error => {
        if (error.code !== 'ENOENT') throw error
      })
      if (!before) return attempt === 0 ? null : undefined
      if (!before.isFile()) return undefined

      const db = new Database(file, { readonly: true, fileMustExist: true, timeout: 40 })
      let row
      try {
        row = db.prepare(`
          SELECT value FROM settings
          WHERE scope = 'global' AND key = ? AND length(CAST(value AS BLOB)) <= ?
        `).get(CATALOG_KEY, MAX_CATALOG_BYTES)
      } finally {
        db.close()
      }

      const after = await lstat(file)
      if (before.dev === after.dev && before.ino === after.ino) return row?.value
    } catch (error) {
      if (attempt || !/^(?:SQLITE_(?:BUSY|LOCKED|CANTOPEN)|ENOENT)/.test(error.code ?? '')) throw error
      await delay(25)
    }
  }
}

async function legacyCatalog(file) {
  const contents = await readSmallFile(file, 16 * 1024 * 1024)
  const db = new Database(':memory:')
  try {
    return db.prepare('SELECT ? -> ? AS catalog').get(contents, '$.' + CATALOG_KEY).catalog
  } finally {
    db.close()
  }
}

function projectRoots(catalog) {
  if (!catalog || typeof catalog !== 'object' || Array.isArray(catalog)) return undefined
  const projects = []
  for (const [key, project] of Object.entries(catalog)) {
    if (typeof project?.name !== 'string' || /[\x00-\x1f\x7f-\x9f\u2028\u2029]/.test(project.name)) continue
    const label = project.name.trim()
    if (!label || label.length > 256 || !Array.isArray(project.rootPaths)) continue

    const id = identifier(project.id) ?? identifier(key)
    const paths = new Set(project.rootPaths.map(absolutePath).filter(Boolean))
    for (const path of paths) projects.push({ id: id ?? path, path, label })
  }
  return projects.sort((a, b) => a.path.localeCompare(b.path) || a.id.localeCompare(b.id))
}

export async function readCodexProjects({ codexHome = codexHomePath() } = {}) {
  try {
    const sqlite = await sqliteCatalog(join(codexHome, '.codex-global-state.sqlite'))
    // A busy or incompatible SQLite store must not fall back to old names.
    const source = sqlite === null ? 'json' : 'sqlite'
    const catalog = sqlite === null
      ? await legacyCatalog(join(codexHome, '.codex-global-state.json'))
      : sqlite
    if (typeof catalog !== 'string' || Buffer.byteLength(catalog) > MAX_CATALOG_BYTES) return unavailable()
    const projects = projectRoots(JSON.parse(catalog))
    if (!projects) return unavailable()

    const fingerprint = createHash('sha256').update(JSON.stringify(projects)).digest('hex')
    return { projects, available: true, source, fingerprint }
  } catch {
    return unavailable()
  }
}
