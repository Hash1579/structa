/**
 * BLOCK 04 — Database Module (updated)
 * File: core/database.js
 *
 * Changes from v1:
 *   - shelves table: added page_counter INTEGER DEFAULT 0
 *   - pages table:   added page_short_id TEXT (e.g. 'BED')
 *   - DB_CREATE_PAGE: assigns base-26 page_short_id, notifies metadata module
 *   - ensureShelfFolders(): creates pages/ images/ videos/ tables/ formulas/
 *     windows/ widgets/ folders on shelf creation
 */

const Database = require('better-sqlite3')
const path     = require('path')
const fs       = require('fs')
const os       = require('os')
const station  = require('./station')
const MSG      = require('./messages')
const ids      = require('./ids')

const DB_DIR = path.join(os.homedir(), '.structra')
let db  = null   // structra.db
let pdb = null   // peers.db

// ── INIT ───────────────────────────────────────────────────────────────────
function init() {
  if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true })
  db  = new Database(path.join(DB_DIR, 'structra.db'))
  pdb = new Database(path.join(DB_DIR, 'peers.db'))
  db.pragma('journal_mode = WAL')
  pdb.pragma('journal_mode = WAL')
  _createSchema()
  _seedOnboardingData()
  console.log('[DATABASE] Ready')
}

function _seedOnboardingData() {
  console.log('[PIPELINE:BACKEND] _seedOnboardingData called')
  const defaultRack = db.prepare("SELECT * FROM racks WHERE name = 'Classroom'").get()
  if (defaultRack) {
    console.log('[PIPELINE:BACKEND] Classroom already exists. Skipping seed.')
    return
  }

  console.log('[PIPELINE:BACKEND] First launch detected. Seeding Classroom onboarding data...')
  
  // 1. Rack
  const rack = {
    id:         uid('rack'),
    name:       'Classroom',
    icon:       '🎓',
    owner_id:   'user_local',
    rack_slug:  slug('Classroom'),
    sort_order: 0,
    created_at: now(),
    updated_at: now(),
  }
  db.prepare('INSERT INTO racks (id,name,icon,owner_id,rack_slug,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(rack.id, rack.name, rack.icon, rack.owner_id, rack.rack_slug, rack.sort_order, rack.created_at, rack.updated_at)

  // 2. Shelf: Instruction Manual
  const shelfSlug1 = slug('Instruction Manual')
  const folderPath1 = `${rack.rack_slug}/${shelfSlug1}`
  const shelf1 = {
    id:           uid('shelf'),
    rack_id:      rack.id,
    name:         'Instruction Manual',
    icon:         '📘',
    shelf_slug:   shelfSlug1,
    folder_path:  folderPath1,
    version:      1,
    visibility:   'private',
    page_counter: 1,
    sort_order:   0,
    created_at:   now(),
    updated_at:   now(),
  }
  db.prepare('INSERT INTO shelves (id,rack_id,name,icon,shelf_slug,folder_path,version,visibility,page_counter,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(shelf1.id, shelf1.rack_id, shelf1.name, shelf1.icon, shelf1.shelf_slug, shelf1.folder_path, shelf1.version, shelf1.visibility, shelf1.page_counter, shelf1.sort_order, shelf1.created_at, shelf1.updated_at)

  _ensureShelfFolders(folderPath1)

  // 3. Page (in Instruction Manual)
  const pageShortId = ids.nextPageId(0)
  const filePath = `pages/${pageShortId}.json`
  const pageId = uid('page')
  const page = {
    id:            pageId,
    shelf_id:      shelf1.id,
    page_short_id: pageShortId,
    title:         'Welcome',
    icon_emoji:    '👋',
    cover_ref:     null,
    file_path:     filePath,
    sort_order:    0,
    created_at:    now(),
    updated_at:    now(),
  }
  db.prepare('INSERT INTO pages (id,shelf_id,page_short_id,title,icon_emoji,cover_ref,file_path,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(page.id, page.shelf_id, page.page_short_id, page.title, page.icon_emoji, page.cover_ref, page.file_path, page.sort_order, page.created_at, page.updated_at)

  const cfg = require('./config').get()
  const shelfDir1 = path.join(cfg.storage_path, 'racks', folderPath1)
  const metaPath1 = path.join(shelfDir1, 'metadata.json')
  
  if (fs.existsSync(metaPath1)) {
    const m = JSON.parse(fs.readFileSync(metaPath1, 'utf8'))
    m.shelf_id = shelf1.id
    m.shelf_name = shelf1.name
    m.page_counter = 1
    m.pages[pageShortId] = { title: page.title, order: 0 }
    fs.writeFileSync(metaPath1, JSON.stringify(m, null, 2))
  }

  const pagePath = path.join(shelfDir1, filePath)
  const introNodeId = 'nd_' + nano()
  const pageJson = {
    id: pageId,
    title: 'Welcome',
    version: 1,
    created: new Date(page.created_at).toISOString(),
    updated: new Date(page.updated_at).toISOString(),
    rootChildren: [introNodeId],
    nodes: [
      {
        id: introNodeId,
        type: 'text',
        content: 'Welcome to Structra! This is your Classroom workspace. Feel free to edit this page or create new subjects as shelves.',
        tags: [],
        collapsed: false,
        ref: null,
        caption: null,
        children: []
      }
    ]
  }
  fs.writeFileSync(pagePath, JSON.stringify(pageJson, null, 2))

  // 4. Shelf: Maths
  const shelfSlug2 = slug('Maths')
  const folderPath2 = `${rack.rack_slug}/${shelfSlug2}`
  const shelf2 = {
    id:           uid('shelf'),
    rack_id:      rack.id,
    name:         'Maths',
    icon:         '📐',
    shelf_slug:   shelfSlug2,
    folder_path:  folderPath2,
    version:      1,
    visibility:   'private',
    page_counter: 0,
    sort_order:   1,
    created_at:   now(),
    updated_at:   now(),
  }
  db.prepare('INSERT INTO shelves (id,rack_id,name,icon,shelf_slug,folder_path,version,visibility,page_counter,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(shelf2.id, shelf2.rack_id, shelf2.name, shelf2.icon, shelf2.shelf_slug, shelf2.folder_path, shelf2.version, shelf2.visibility, shelf2.page_counter, shelf2.sort_order, shelf2.created_at, shelf2.updated_at)

  _ensureShelfFolders(folderPath2)
}


// ── SCHEMA ─────────────────────────────────────────────────────────────────
function _createSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS racks (
      id         TEXT PRIMARY KEY,
      name       TEXT NOT NULL,
      icon       TEXT DEFAULT '📁',
      owner_id   TEXT NOT NULL,
      rack_slug  TEXT NOT NULL,
      sort_order INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS shelves (
      id            TEXT PRIMARY KEY,
      rack_id       TEXT NOT NULL REFERENCES racks(id) ON DELETE CASCADE,
      name          TEXT NOT NULL,
      icon          TEXT DEFAULT '📂',
      shelf_slug    TEXT NOT NULL,
      folder_path   TEXT NOT NULL,
      version       INTEGER DEFAULT 1,
      visibility    TEXT DEFAULT 'private',
      page_counter  INTEGER DEFAULT 0,
      sort_order    INTEGER DEFAULT 0,
      created_at    INTEGER NOT NULL,
      updated_at    INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pages (
      id             TEXT PRIMARY KEY,
      shelf_id       TEXT NOT NULL REFERENCES shelves(id) ON DELETE CASCADE,
      page_short_id  TEXT NOT NULL,
      title          TEXT NOT NULL DEFAULT 'Untitled',
      icon_emoji     TEXT DEFAULT '📄',
      cover_ref      TEXT,
      file_path      TEXT NOT NULL,
      sort_order     INTEGER DEFAULT 0,
      created_at     INTEGER NOT NULL,
      updated_at     INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id            TEXT PRIMARY KEY,
      name          TEXT NOT NULL,
      email         TEXT,
      password_hash TEXT NOT NULL,
      status        TEXT DEFAULT 'invited',
      created_at    INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tags (
      id   TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS node_tags (
      page_id TEXT NOT NULL,
      node_id TEXT NOT NULL,
      tag_id  TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
      PRIMARY KEY (page_id, node_id, tag_id)
    );
  `)

  pdb.exec(`
    CREATE TABLE IF NOT EXISTS peers (
      id        TEXT PRIMARY KEY,
      name      TEXT NOT NULL,
      last_seen TEXT,
      source    TEXT DEFAULT 'manual'
    );
  `)
}

// ── HELPERS ────────────────────────────────────────────────────────────────
const { customAlphabet } = require('nanoid')
const nano = customAlphabet('abcdefghjkmnpqrstwxyz23456789', 6)
const uid  = (prefix) => `${prefix}_${nano()}`
const now  = () => Date.now()
const slug = (str) => str.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')

// Shelf asset folders created on every new shelf
const SHELF_DIRS = ['pages', 'images', 'videos', 'tables', 'formulas', 'widgets', 'windows', 'versions']

// ── RACK OPERATIONS ────────────────────────────────────────────────────────
function listRacks() {
  return db.prepare('SELECT * FROM racks ORDER BY sort_order, created_at').all()
}

function createRack({ name, icon = '📁', owner_id }) {
  const rack = {
    id:         uid('rack'),
    name,
    icon,
    owner_id:   owner_id || 'user_local',
    rack_slug:  slug(name),
    sort_order: 0,
    created_at: now(),
    updated_at: now(),
  }
  db.prepare(
    'INSERT INTO racks (id,name,icon,owner_id,rack_slug,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)'
  ).run(rack.id, rack.name, rack.icon, rack.owner_id, rack.rack_slug, rack.sort_order, rack.created_at, rack.updated_at)
  return rack
}

function deleteRack({ rack_id }) {
  db.prepare('DELETE FROM racks WHERE id = ?').run(rack_id)
}

function updateRack({ rack_id, ...fields }) {
  const allowed = ['name','icon','sort_order']
  const sets    = Object.keys(fields).filter(k => allowed.includes(k))
  if (!sets.length) return
  const sql = `UPDATE racks SET ${sets.map(k => `${k}=?`).join(',')}, updated_at=? WHERE id=?`
  db.prepare(sql).run(...sets.map(k => fields[k]), now(), rack_id)
}

// ── SHELF OPERATIONS ───────────────────────────────────────────────────────
function listShelves(rack_id) {
  return rack_id
    ? db.prepare('SELECT * FROM shelves WHERE rack_id = ? ORDER BY sort_order, created_at').all(rack_id)
    : db.prepare('SELECT * FROM shelves ORDER BY rack_id, sort_order').all()
}

function createShelf({ rack_id, name, icon = '📂', type = 'private', sort_order = 0 }) {
  const rack = db.prepare('SELECT * FROM racks WHERE id = ?').get(rack_id)
  if (!rack) throw new Error('Rack not found')
  const shelfSlug  = slug(name)
  const folderPath = `${rack.rack_slug}/${shelfSlug}`
  const shelf = {
    id:           uid('shelf'),
    rack_id,
    name,
    icon,
    shelf_slug:   shelfSlug,
    folder_path:  folderPath,
    version:      1,
    visibility:   type,
    page_counter: 0,
    sort_order:   sort_order,
    created_at:   now(),
    updated_at:   now(),
  }
  db.prepare(
    'INSERT INTO shelves (id,rack_id,name,icon,shelf_slug,folder_path,version,visibility,page_counter,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)'
  ).run(shelf.id, shelf.rack_id, shelf.name, shelf.icon, shelf.shelf_slug, shelf.folder_path, shelf.version, shelf.visibility, shelf.page_counter, shelf.sort_order, shelf.created_at, shelf.updated_at)

  _ensureShelfFolders(folderPath)
  return shelf
}

function deleteShelf({ shelf_id }) {
  db.prepare('DELETE FROM shelves WHERE id = ?').run(shelf_id)
}

function updateShelf({ shelf_id, ...fields }) {
  const allowed = ['name','icon','visibility','sort_order']
  const sets    = Object.keys(fields).filter(k => allowed.includes(k))
  if (!sets.length) return
  const sql = `UPDATE shelves SET ${sets.map(k => `${k}=?`).join(',')}, updated_at=? WHERE id=?`
  db.prepare(sql).run(...sets.map(k => fields[k]), now(), shelf_id)
}

// ── PAGE OPERATIONS ────────────────────────────────────────────────────────
function createPage({ shelf_id, title = 'Untitled', icon_emoji = '📄', sort_order = 0 }) {
  const shelf = db.prepare('SELECT * FROM shelves WHERE id = ?').get(shelf_id)
  if (!shelf) throw new Error('Shelf not found')

  const counter      = shelf.page_counter || 0
  const pageShortId  = ids.nextPageId(counter)

  db.prepare('UPDATE shelves SET page_counter=?, updated_at=? WHERE id=?').run(counter + 1, now(), shelf_id)

  const filePath = `pages/${pageShortId}.json`
  const page = {
    id:            uid('page'),
    shelf_id,
    page_short_id: pageShortId,
    title,
    icon_emoji,
    cover_ref:     null,
    file_path:     filePath,
    sort_order:    sort_order || counter,
    created_at:    now(),
    updated_at:    now(),
  }

  db.prepare(
    'INSERT INTO pages (id,shelf_id,page_short_id,title,icon_emoji,cover_ref,file_path,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)'
  ).run(page.id, page.shelf_id, page.page_short_id, page.title, page.icon_emoji, page.cover_ref, page.file_path, page.sort_order, page.created_at, page.updated_at)
  return page
}

function deletePage({ page_id }) {
  db.prepare('DELETE FROM pages WHERE id = ?').run(page_id)
}

function updatePage({ page_id, ...fields }) {
  const allowed = ['title','icon_emoji','cover_ref','sort_order']
  const sets    = Object.keys(fields).filter(k => allowed.includes(k))
  if (!sets.length) return
  const sql = `UPDATE pages SET ${sets.map(k => `${k}=?`).join(',')}, updated_at=? WHERE id=?`
  db.prepare(sql).run(...sets.map(k => fields[k]), now(), page_id)
}

// ── FOLDER CREATION ────────────────────────────────────────────────────────
function _ensureShelfFolders(folderPath) {
  const cfg      = require('./config').get()
  const shelfDir = path.join(cfg.storage_path, 'racks', folderPath)
  SHELF_DIRS.forEach(dir => {
    const full = path.join(shelfDir, dir)
    if (!fs.existsSync(full)) fs.mkdirSync(full, { recursive: true })
  })
  const metaPath = path.join(shelfDir, 'metadata.json')
  if (!fs.existsSync(metaPath)) {
    fs.writeFileSync(metaPath, JSON.stringify({
      shelf_id: '', shelf_name: '', version: 1, updated: new Date().toISOString(),
      pages: {}, topics: {}, tags: {}, tag_counter: 0, topic_counter: {}, page_counter: 0,
    }, null, 2))
  }
}

// ── DIRECT ACCESS for other core modules ───────────────────────────────────
function getShelf(shelf_id)  { return db.prepare('SELECT * FROM shelves WHERE id = ?').get(shelf_id) }
function getPage(page_id)    { return db.prepare('SELECT * FROM pages  WHERE id = ?').get(page_id) }
function getRack(rack_id)    { return db.prepare('SELECT * FROM racks  WHERE id = ?').get(rack_id) }
function getSharedShelves()  { return db.prepare("SELECT * FROM shelves WHERE visibility='shared'").all() }
function getAllPages(shelfId) { return db.prepare('SELECT * FROM pages  WHERE shelf_id=?').all(shelfId) }
function getPageByShortId(shelf_id, short_id) {
  return db.prepare('SELECT * FROM pages WHERE shelf_id=? AND page_short_id=?').get(shelf_id, short_id)
}

module.exports = { 
  init, 
  listRacks, createRack, deleteRack, updateRack,
  listShelves, createShelf, deleteShelf, updateShelf,
  createPage, deletePage, updatePage,
  getShelf, getPage, getRack, getSharedShelves, getAllPages, getPageByShortId 
}
