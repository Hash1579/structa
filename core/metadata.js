/**
 * BLOCK — Metadata Module
 * File: core/metadata.js
 *
 * Manages metadata.json for each shelf.
 * metadata.json is the shelf's live index — topics, tags, links, page list.
 *
 * Two copies:
 *   1. Live: metadata.json at shelf root — updates on every node op.
 *   2. Snapshot: embedded in versions/vN.json on every Push.
 *
 * Build BEFORE document.js — insert_node on H1/H2 must write to both
 * page.json AND metadata.json atomically.
 *
 * Only imports: station, messages, config, database, ids
 */

const fs      = require('fs')
const path    = require('path')
const station = require('./station')
const MSG     = require('./messages')
const config  = require('./config')
const db      = require('./database')
const ids     = require('./ids')

// In-memory cache: shelf_id → metadata object
const _cache = {}

// ── INIT ───────────────────────────────────────────────────────────────────
function init() {
  console.log('[METADATA] Ready')
}

// ── LOAD or CREATE metadata.json for a shelf ──────────────────────────────
function load(shelf_id) {
  if (_cache[shelf_id]) return _cache[shelf_id]

  const shelf    = db.getShelf(shelf_id)
  if (!shelf) return null
  const metaPath = _getPath(shelf_id)

  if (fs.existsSync(metaPath)) {
    try {
      _cache[shelf_id] = JSON.parse(fs.readFileSync(metaPath, 'utf8'))
      return _cache[shelf_id]
    } catch {
      // fall through to create fresh
    }
  }

  // First time — create fresh metadata.json
  const fresh = _freshMeta(shelf_id, shelf.name)
  _cache[shelf_id] = fresh
  _write(shelf_id)
  return fresh
}

// ── REGISTER A NEW PAGE ────────────────────────────────────────────────────
// Called from database.js when a page is created
station.on(MSG.METADATA_ADD_PAGE, ({ shelf_id, page_short_id, title }) => {
  const meta = load(shelf_id)
  if (!meta) return
  if (!meta.pages[page_short_id]) {
    meta.pages[page_short_id] = title
    meta.topic_counter[page_short_id] = 0
    _write(shelf_id)
    station.emit(MSG.METADATA_UPDATED, { shelf_id })
  }
})

// ── REGISTER A NEW TOPIC (H1 / H2 node) ───────────────────────────────────
// Called when DOC_INSERT_NODE fires and type is h1 or h2
station.on(MSG.METADATA_ADD_TOPIC, ({ shelf_id, page_short_id, node_id, name, type, parent_topic_id }) => {
  const meta = load(shelf_id)
  if (!meta) return

  // Assign topic ID from per-page counter
  const counter   = meta.topic_counter[page_short_id] || 0
  const topic_id  = ids.nextTopicId(counter)
  meta.topic_counter[page_short_id] = counter + 1

  const combined = ids.combineId(topic_id, page_short_id)

  meta.topics[combined] = {
    name,
    page:      page_short_id,
    type,                        // 'h1' or 'h2'
    node_id,                     // nanoid from page.json — cross-reference
    tags:      [],
    linked:    [],
    subtopics: [],
    comments:  '',
    created:   new Date().toISOString(),
  }

  // If it's an h2 under an h1, register as subtopic of parent
  if (parent_topic_id && meta.topics[parent_topic_id]) {
    meta.topics[parent_topic_id].subtopics.push(combined)
  }

  _write(shelf_id)
  station.emit(MSG.METADATA_TOPIC_ADDED, { shelf_id, combined_id: combined, topic_id, page_short_id })
})

// ── UPDATE TOPIC NAME ──────────────────────────────────────────────────────
station.on(MSG.METADATA_UPDATE_TOPIC, ({ shelf_id, combined_id, name }) => {
  const meta = load(shelf_id)
  if (!meta || !meta.topics[combined_id]) return
  meta.topics[combined_id].name = name
  _write(shelf_id)
})

// ── ADD TAG TO TOPIC ───────────────────────────────────────────────────────
station.on(MSG.METADATA_ADD_TAG, ({ shelf_id, combined_id, tag }) => {
  const meta = load(shelf_id)
  if (!meta) return

  // Ensure tag exists in tag registry
  const tagKey = _ensureTag(meta, tag)

  // Add to topic
  if (meta.topics[combined_id]) {
    const tags = meta.topics[combined_id].tags
    if (!tags.includes(tagKey)) tags.push(tagKey)
  }
  _write(shelf_id)
})

// ── LINK TWO TOPICS ────────────────────────────────────────────────────────
station.on(MSG.METADATA_LINK_TOPICS, ({ shelf_id, from_id, to_id }) => {
  const meta = load(shelf_id)
  if (!meta) return
  if (meta.topics[from_id] && !meta.topics[from_id].linked.includes(to_id)) {
    meta.topics[from_id].linked.push(to_id)
    _write(shelf_id)
  }
})

// ── REMOVE TOPIC (on node delete) ─────────────────────────────────────────
station.on(MSG.METADATA_REMOVE_TOPIC, ({ shelf_id, combined_id }) => {
  const meta = load(shelf_id)
  if (!meta || !meta.topics[combined_id]) return
  // Mark as deleted but keep ID reserved (never recycle)
  meta.topics[combined_id]._deleted = true
  meta.topics[combined_id]._deleted_at = new Date().toISOString()
  _write(shelf_id)
})

// ── QUERY — for CROW and search ────────────────────────────────────────────
station.on(MSG.METADATA_QUERY, ({ shelf_id, query }) => {
  const meta = load(shelf_id)
  if (!meta) {
    station.emit(MSG.METADATA_RESULT, { shelf_id, results: [] })
    return
  }

  const q       = query.toLowerCase()
  const results = []

  Object.entries(meta.topics).forEach(([combined_id, topic]) => {
    if (topic._deleted) return
    const nameMatch = topic.name.toLowerCase().includes(q)
    const tagMatch  = topic.tags.some(tagKey => {
      const tagName = meta.tags[tagKey] || ''
      return tagName.toLowerCase().includes(q)
    })
    if (nameMatch || tagMatch) {
      results.push({
        combined_id,
        name:    topic.name,
        page:    topic.page,
        page_name: meta.pages[topic.page] || topic.page,
        tags:    topic.tags.map(k => meta.tags[k]).filter(Boolean),
        linked:  topic.linked,
        subtopics: topic.subtopics,
      })
    }
  })

  station.emit(MSG.METADATA_RESULT, { shelf_id, query, results })
})

// ── GET FULL METADATA (for CROW context) ──────────────────────────────────
station.on(MSG.METADATA_GET, ({ shelf_id }) => {
  const meta = load(shelf_id)
  station.emit(MSG.METADATA_DATA, { shelf_id, meta })
})

// ── SNAPSHOT for SYNC PUSH ────────────────────────────────────────────────
// Called by sync.js before writing the push manifest
function snapshot(shelf_id) {
  const meta = load(shelf_id)
  if (!meta) return null
  return JSON.parse(JSON.stringify(meta))  // deep copy
}

// ── REBUILD from page files (repair utility) ──────────────────────────────
station.on(MSG.METADATA_REBUILD, ({ shelf_id }) => {
  const shelf = db.getShelf(shelf_id)
  if (!shelf) return
  const fresh = _freshMeta(shelf_id, shelf.name)
  const pages = db.getAllPages(shelf_id)
  pages.forEach(page => {
    if (page.page_short_id) {
      fresh.pages[page.page_short_id] = page.title
      fresh.topic_counter[page.page_short_id] = 0
    }
  })
  _cache[shelf_id] = fresh
  _write(shelf_id)
  station.emit(MSG.METADATA_UPDATED, { shelf_id })
  console.log(`[METADATA] Rebuilt for shelf ${shelf_id}`)
})

// ── INTERNALS ──────────────────────────────────────────────────────────────
function _getPath(shelf_id) {
  const shelf = db.getShelf(shelf_id)
  if (!shelf) return null
  return path.join(config.getRacksPath(), shelf.folder_path, 'metadata.json')
}

function _write(shelf_id) {
  const metaPath = _getPath(shelf_id)
  if (!metaPath) return
  const meta = _cache[shelf_id]
  if (!meta) return
  meta.updated = new Date().toISOString()
  const dir = path.dirname(metaPath)
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2))
}

function _freshMeta(shelf_id, shelf_name) {
  return {
    shelf_id,
    shelf_name,
    version:       1,
    updated:       new Date().toISOString(),
    pages:         {},    // { 'BED': 'Kinematics' }
    topics:        {},    // { 'ACYBED': { name, page, tags, linked, subtopics, comments } }
    tags:          {},    // { 'TAG001': 'Motion' }
    tag_counter:   0,     // next tag key counter
    topic_counter: {},    // { 'BED': 5 } — next topic ID counter per page
    page_counter:  0,     // next page ID counter (mirrors DB shelves.page_counter)
  }
}

function _ensureTag(meta, tagName) {
  // Find existing tag
  const existing = Object.entries(meta.tags).find(([_, name]) => name === tagName)
  if (existing) return existing[0]
  // Create new tag
  const key = `TAG${String(meta.tag_counter + 1).padStart(3, '0')}`
  meta.tag_counter++
  meta.tags[key] = tagName
  return key
}

// Direct access for other modules (sync, ai)
function getMeta(shelf_id)   { return load(shelf_id) }

module.exports = { init, load, snapshot, getMeta }
