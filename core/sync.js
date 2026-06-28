/**
 * BLOCK 08 — Sync Module (updated)
 * File: core/sync.js
 *
 * Changes from v1:
 *   - _scanDir targets: pages/ images/ videos/ tables/ formulas/ (not content/)
 *   - metadata.json included in every push manifest + transferred on pull
 *   - metadata snapshot written to versions/vN-meta.json alongside manifest
 */

const fs       = require('fs')
const path     = require('path')
const crypto   = require('crypto')
const station  = require('./station')
const MSG      = require('./messages')
const config   = require('./config')
const db       = require('./database')
const metadata = require('./metadata')

// Asset folders to include in every sync manifest
const SYNC_DIRS = ['pages', 'images', 'videos', 'tables', 'formulas']

let identity = null
station.on(MSG.ID_READY, id => { identity = id })

function init() {
  console.log('[SYNC] Ready')
}

// ─────────────────────────────────────────────────────────────────────────────
// PUSH
// ─────────────────────────────────────────────────────────────────────────────
station.on(MSG.SYNC_PUSH, async ({ shelf_id }) => {
  station.emit(MSG.UI_LOADING, { key: 'sync_push', active: true })
  try {
    const shelf    = db.getShelf(shelf_id)
    if (!shelf) throw new Error('Shelf not found')

    const shelfDir    = path.join(config.getRacksPath(), shelf.folder_path)
    const versionsDir = path.join(shelfDir, 'versions')
    if (!fs.existsSync(versionsDir)) fs.mkdirSync(versionsDir, { recursive: true })

    // 1. Scan all asset folders
    const allFiles = SYNC_DIRS.flatMap(dir => {
      const full = path.join(shelfDir, dir)
      return fs.existsSync(full) ? _scanDir(full, shelfDir) : []
    })

    // 2. Include metadata.json in manifest
    const metaPath = path.join(shelfDir, 'metadata.json')
    if (fs.existsSync(metaPath)) {
      allFiles.push({
        path: 'metadata.json',
        size: fs.statSync(metaPath).size,
        hash: 'sha256:' + _hashFile(metaPath),
      })
    }

    // 3. Build manifest
    const newVersion = shelf.version + 1
    const manifest = {
      shelf_id,
      version:  newVersion,
      created:  new Date().toISOString(),
      files:    allFiles,
    }

    // 4. Write manifest
    fs.writeFileSync(
      path.join(versionsDir, `v${newVersion}.json`),
      JSON.stringify(manifest, null, 2)
    )

    // 5. Snapshot metadata into versions/
    const metaSnap = metadata.snapshot(shelf_id)
    if (metaSnap) {
      metaSnap.version = newVersion
      fs.writeFileSync(
        path.join(versionsDir, `v${newVersion}-meta.json`),
        JSON.stringify(metaSnap, null, 2)
      )
    }

    // 6. Update .shelf.json
    const shelfJsonPath = path.join(shelfDir, '.shelf.json')
    const shelfJson     = fs.existsSync(shelfJsonPath)
      ? JSON.parse(fs.readFileSync(shelfJsonPath, 'utf8'))
      : {}
    shelfJson.version = newVersion
    shelfJson.updated = new Date().toISOString()
    fs.writeFileSync(shelfJsonPath, JSON.stringify(shelfJson, null, 2))

    // 7. Update DB
    station.emit(MSG.DB_UPDATE_SHELF, { shelf_id, version: newVersion })

    // 8. Announce to allowed peers
    const allowed = shelfJson.allowed_users || []
    allowed.forEach(peer_id => {
      station.emit(MSG.NET_SEND, {
        peer_id,
        message: {
          type:          'PUSH_ANNOUNCE',
          shelf_id,
          shelf_name:    shelf.name,
          version:       newVersion,
          owner_peer_id: identity.peer_id,
          owner_name:    identity.name,
        },
      })
    })

    station.emit(MSG.SYNC_PUSH_DONE, { shelf_id, version: newVersion })
    station.emit(MSG.UI_TOAST, { message: `v${newVersion} pushed to ${allowed.length} peer(s)`, type: 'success' })
  } catch (err) {
    station.emit(MSG.SYNC_PUSH_ERROR, { shelf_id, reason: err.message })
    station.emit(MSG.UI_TOAST, { message: `Push failed: ${err.message}`, type: 'error' })
  } finally {
    station.emit(MSG.UI_LOADING, { key: 'sync_push', active: false })
  }
})

// ─────────────────────────────────────────────────────────────────────────────
// PULL
// ─────────────────────────────────────────────────────────────────────────────
station.on(MSG.SYNC_PULL, async ({ shelf_id, peer_id }) => {
  station.emit(MSG.UI_LOADING, { key: 'sync_pull', active: true })
  station.emit(MSG.SYNC_PULL_PROGRESS, { shelf_id, pct: 0, file: 'Requesting manifest…' })
  try {
    const manifest = await _requestManifest(peer_id, shelf_id)
    if (!manifest) throw new Error('No manifest received')

    const shelf    = db.getShelf(shelf_id)
    const shelfDir = path.join(config.getRacksPath(), shelf.folder_path)

    // Check if already up to date
    const shelfJsonPath = path.join(shelfDir, '.shelf.json')
    const shelfJson     = fs.existsSync(shelfJsonPath)
      ? JSON.parse(fs.readFileSync(shelfJsonPath, 'utf8'))
      : { version: 0 }

    if (shelfJson.version >= manifest.version) {
      station.emit(MSG.UI_TOAST, { message: 'Already up to date', type: 'info' })
      return
    }

    // Diff — find changed or missing files
    const toDownload = manifest.files.filter(mf => {
      const localPath = path.join(shelfDir, mf.path)
      if (!fs.existsSync(localPath)) return true
      return ('sha256:' + _hashFile(localPath)) !== mf.hash
    })

    // Download each
    let done = 0
    for (const mf of toDownload) {
      station.emit(MSG.SYNC_PULL_PROGRESS, {
        shelf_id,
        pct:  Math.round((done / toDownload.length) * 100),
        file: mf.path,
      })
      const data = await _requestFile(peer_id, shelf_id, mf.path)
      const dest = path.join(shelfDir, mf.path)
      if (!fs.existsSync(path.dirname(dest))) fs.mkdirSync(path.dirname(dest), { recursive: true })
      fs.writeFileSync(dest, data)
      done++
    }

    // Update .shelf.json
    shelfJson.version = manifest.version
    shelfJson.updated = new Date().toISOString()
    fs.writeFileSync(shelfJsonPath, JSON.stringify(shelfJson, null, 2))

    // Update DB
    station.emit(MSG.DB_UPDATE_SHELF, { shelf_id, version: manifest.version })

    // Reload metadata from updated metadata.json
    station.emit(MSG.METADATA_REBUILD, { shelf_id })

    station.emit(MSG.SYNC_PULL_PROGRESS, { shelf_id, pct: 100, file: 'Done' })
    station.emit(MSG.SYNC_PULL_DONE, { shelf_id, version: manifest.version })
    station.emit(MSG.UI_TOAST, {
      message: `Pulled v${manifest.version} — ${toDownload.length} file(s) updated`,
      type: 'success',
    })
  } catch (err) {
    station.emit(MSG.SYNC_PULL_ERROR, { shelf_id, reason: err.message })
    station.emit(MSG.UI_TOAST, { message: `Pull failed: ${err.message}`, type: 'error' })
  } finally {
    station.emit(MSG.UI_LOADING, { key: 'sync_pull', active: false })
  }
})

// ── INCOMING MESSAGES ──────────────────────────────────────────────────────
station.on(MSG.NET_RECEIVED, ({ peer_id, message }) => {
  if (!message) return

  if (message.type === 'PUSH_ANNOUNCE') {
    station.emit(MSG.SYNC_ANNOUNCE, {
      shelf_id:   message.shelf_id,
      shelf_name: message.shelf_name,
      version:    message.version,
      peer_id:    message.owner_peer_id,
      owner_name: message.owner_name,
    })
    station.emit(MSG.UI_TOAST, {
      message: `${message.owner_name} pushed v${message.version} of "${message.shelf_name}"`,
      type: 'info',
    })
  }

  if (message.type === 'MANIFEST_REQUEST')   _handleManifestRequest(peer_id, message)
  if (message.type === 'FILE_REQUEST')        _handleFileRequest(peer_id, message)
})

// ── SERVE MANIFEST TO REQUESTER ────────────────────────────────────────────
function _handleManifestRequest(peer_id, message) {
  const { shelf_id } = message
  station.emit(MSG.ACCESS_CHECK_INLINE, {
    shelf_id,
    peer_id,
    onGranted: () => {
      const shelf    = db.getShelf(shelf_id)
      const shelfDir = path.join(config.getRacksPath(), shelf.folder_path)
      const shelfJson = JSON.parse(fs.readFileSync(path.join(shelfDir, '.shelf.json'), 'utf8'))
      const mPath    = path.join(shelfDir, 'versions', `v${shelfJson.version}.json`)
      if (!fs.existsSync(mPath)) return
      const manifest = JSON.parse(fs.readFileSync(mPath, 'utf8'))
      station.emit(MSG.NET_SEND, { peer_id, message: { type: 'MANIFEST_RESPONSE', shelf_id, manifest } })
    },
    onDenied: () => {
      station.emit(MSG.NET_SEND, { peer_id, message: { type: 'ACCESS_DENIED', shelf_id } })
    },
  })
}

// ── SERVE FILE TO REQUESTER ────────────────────────────────────────────────
function _handleFileRequest(peer_id, message) {
  const { shelf_id, file_path: reqPath } = message
  station.emit(MSG.ACCESS_CHECK_INLINE, {
    shelf_id,
    peer_id,
    onGranted: () => {
      const shelf    = db.getShelf(shelf_id)
      const fullPath = path.join(config.getRacksPath(), shelf.folder_path, reqPath)
      if (!fs.existsSync(fullPath)) return
      const payload  = fs.readFileSync(fullPath)
      station.emit(MSG.NET_SEND, {
        peer_id,
        message: { type: 'FILE_RESPONSE', shelf_id, file_path: reqPath, size: payload.length },
        payload,
      })
    },
    onDenied: () => {},
  })
}

// ── PROMISE WRAPPERS ───────────────────────────────────────────────────────
function _requestManifest(peer_id, shelf_id) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Manifest request timed out')), 15000)
    const handler = ({ peer_id: from, message }) => {
      if (from !== peer_id) return
      if (message?.type === 'MANIFEST_RESPONSE' && message.shelf_id === shelf_id) {
        clearTimeout(timeout); station.removeListener(MSG.NET_RECEIVED, handler)
        resolve(message.manifest)
      }
      if (message?.type === 'ACCESS_DENIED' && message.shelf_id === shelf_id) {
        clearTimeout(timeout); station.removeListener(MSG.NET_RECEIVED, handler)
        reject(new Error('Access denied by peer'))
      }
    }
    station.on(MSG.NET_RECEIVED, handler)
    station.emit(MSG.NET_SEND, { peer_id, message: { type: 'MANIFEST_REQUEST', shelf_id } })
    station.emit(MSG.NET_CONNECT_PEER, { peer_id })
  })
}

function _requestFile(peer_id, shelf_id, file_path) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`File timeout: ${file_path}`)), 30000)
    let expectBinary = false
    const handler = ({ peer_id: from, message, binary, data }) => {
      if (from !== peer_id) return
      if (expectBinary && binary) {
        clearTimeout(timeout); station.removeListener(MSG.NET_RECEIVED, handler)
        resolve(data); return
      }
      if (message?.type === 'FILE_RESPONSE' && message.file_path === file_path) {
        expectBinary = true
      }
    }
    station.on(MSG.NET_RECEIVED, handler)
    station.emit(MSG.NET_SEND, { peer_id, message: { type: 'FILE_REQUEST', shelf_id, file_path } })
  })
}

// ── FILE UTILITIES ─────────────────────────────────────────────────────────
function _hashFile(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex')
}

function _scanDir(dir, base = dir) {
  if (!fs.existsSync(dir)) return []
  const results = []
  fs.readdirSync(dir).forEach(name => {
    const full = path.join(dir, name)
    if (fs.statSync(full).isDirectory()) {
      results.push(..._scanDir(full, base))
    } else {
      results.push({
        path: path.relative(base, full).replace(/\\/g, '/'),
        size: fs.statSync(full).size,
        hash: 'sha256:' + _hashFile(full),
      })
    }
  })
  return results
}

module.exports = { init }
