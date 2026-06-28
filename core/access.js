/**
 * BLOCK 09 — Access Control Module
 * File: core/access.js
 *
 * Manages allowed_users in .shelf.json for each shared shelf.
 * Source of truth is the FILE, not the database.
 * If .shelf.json and DB disagree, .shelf.json wins.
 */

const fs      = require('fs')
const path    = require('path')
const station = require('./station')
const MSG     = require('./messages')
const config  = require('./config')
const db      = require('./database')

function init() {
  console.log('[ACCESS] Ready')
}

// ── ADD PEER TO SHELF ──────────────────────────────────────────────────────
station.on(MSG.ACCESS_ADD_PEER, ({ shelf_id, peer_id }) => {
  const result = _mutateShelfJson(shelf_id, json => {
    if (!json.allowed_users) json.allowed_users = []
    if (!json.allowed_users.includes(peer_id)) {
      json.allowed_users.push(peer_id)
    }
    json.visibility = 'shared'
    return json
  })
  if (!result) return

  // Sync visibility to DB so Library panel can query it
  station.emit(MSG.DB_UPDATE_SHELF, { shelf_id, visibility: 'shared' })
  station.emit(MSG.ACCESS_PEER_ADDED, { shelf_id, peer_id })
  station.emit(MSG.ACCESS_LIST, { shelf_id })  // refresh list for Connect panel
})

// ── REMOVE PEER FROM SHELF ─────────────────────────────────────────────────
station.on(MSG.ACCESS_REMOVE_PEER, ({ shelf_id, peer_id }) => {
  const result = _mutateShelfJson(shelf_id, json => {
    json.allowed_users = (json.allowed_users || []).filter(id => id !== peer_id)
    if (json.allowed_users.length === 0) json.visibility = 'private'
    return json
  })
  if (!result) return

  const shelf = db.getShelf(shelf_id)
  const visibility = result.allowed_users.length === 0 ? 'private' : 'shared'
  station.emit(MSG.DB_UPDATE_SHELF, { shelf_id, visibility })
  station.emit(MSG.ACCESS_PEER_REMOVED, { shelf_id, peer_id })
  station.emit(MSG.ACCESS_LIST, { shelf_id })
})

// ── LIST PEERS FOR SHELF ───────────────────────────────────────────────────
station.on(MSG.ACCESS_LIST, ({ shelf_id }) => {
  const json = _readShelfJson(shelf_id)
  if (!json) return
  station.emit(MSG.ACCESS_LIST_RESULT, {
    shelf_id,
    peers: json.allowed_users || [],
    visibility: json.visibility || 'private',
    version: json.version || 1,
  })
})

// ── ACCESS CHECK (used by sync module inline callback) ────────────────────
station.on(MSG.ACCESS_CHECK_INLINE, ({ shelf_id, peer_id, onGranted, onDenied }) => {
  const json = _readShelfJson(shelf_id)
  if (!json) { onDenied(); return }
  const allowed = json.allowed_users || []
  if (allowed.includes(peer_id)) {
    onGranted()
  } else {
    onDenied()
    station.emit(MSG.ACCESS_DENIED, { shelf_id, peer_id })
    console.warn(`[ACCESS] Denied ${peer_id} access to ${shelf_id}`)
  }
})

// ── HELPERS ────────────────────────────────────────────────────────────────
function _getShelfJsonPath(shelf_id) {
  const shelf = db.getShelf(shelf_id)
  if (!shelf) return null
  return path.join(config.getRacksPath(), shelf.folder_path, '.shelf.json')
}

function _readShelfJson(shelf_id) {
  const p = _getShelfJsonPath(shelf_id)
  if (!p || !fs.existsSync(p)) return null
  try { return JSON.parse(fs.readFileSync(p, 'utf8')) }
  catch { return null }
}

function _mutateShelfJson(shelf_id, mutator) {
  const p = _getShelfJsonPath(shelf_id)
  if (!p) return null
  let json = fs.existsSync(p)
    ? JSON.parse(fs.readFileSync(p, 'utf8'))
    : _defaultShelfJson(shelf_id)
  json = mutator(json)
  json.updated = new Date().toISOString()
  fs.writeFileSync(p, JSON.stringify(json, null, 2))
  return json
}

function _defaultShelfJson(shelf_id) {
  const shelf = db.getShelf(shelf_id)
  return {
    id:            shelf_id,
    name:          shelf?.name || '',
    visibility:    'private',
    version:       shelf?.version || 1,
    allowed_users: [],
    created:       new Date().toISOString(),
    updated:       new Date().toISOString(),
  }
}

// Exposed for sync module to check access synchronously
function checkAccess(shelf_id, peer_id) {
  const json = _readShelfJson(shelf_id)
  if (!json) return false
  return (json.allowed_users || []).includes(peer_id)
}

function getShelfJson(shelf_id) {
  return _readShelfJson(shelf_id)
}

module.exports = { init, checkAccess, getShelfJson }
