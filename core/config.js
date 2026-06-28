/**
 * BLOCK 02 — Config Module
 * File: core/config.js
 *
 * Reads and writes config.json.
 * First module to run. All other modules wait for CFG_LOADED.
 * Only dependency: station + messages + fs + path.
 */

const fs   = require('fs')
const path = require('path')
const os   = require('os')
const station = require('./station')
const MSG     = require('./messages')

const CONFIG_PATH = path.join(os.homedir(), '.structra', 'config.json')

const DEFAULTS = {
  workspace:       'My Workspace',
  storage_path:    path.join(os.homedir(), 'structra', 'data'),
  port:            45678,
  network_mode:    'both',              // 'local' | 'global' | 'both'
  signaling_url:   'wss://structra-signal.railway.app',
  user_id:         null,
  peer_id:         null,
  name:            os.hostname(),
  light_mode:      false,
  udp_discovery:   true,
  last_rack_id:    null,
  last_shelf_id:   null,
  last_page_id:    null,
}

let _config = {}

// ── INIT ───────────────────────────────────────────────────────────────────
async function init() {
  const dir = path.dirname(CONFIG_PATH)
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })

  if (fs.existsSync(CONFIG_PATH)) {
    try {
      const raw = fs.readFileSync(CONFIG_PATH, 'utf8')
      _config = { ...DEFAULTS, ...JSON.parse(raw) }
    } catch {
      _config = { ...DEFAULTS }
    }
  } else {
    _config = { ...DEFAULTS }
    _write()
  }

  // Ensure storage path exists
  if (!fs.existsSync(_config.storage_path)) {
    fs.mkdirSync(_config.storage_path, { recursive: true })
  }
  // Ensure racks folder exists inside storage
  const racksDir = path.join(_config.storage_path, 'racks')
  if (!fs.existsSync(racksDir)) fs.mkdirSync(racksDir, { recursive: true })

  station.emit(MSG.CFG_LOADED, _config)
}

// ── LISTENERS ─────────────────────────────────────────────────────────────
station.on(MSG.CFG_SAVE, (partial) => {
  _config = { ..._config, ...partial }
  _write()
  station.emit(MSG.CFG_SAVED, _config)
})

station.on(MSG.CFG_LOAD, () => {
  station.emit(MSG.CFG_LOADED, _config)
})

// ── HELPERS ───────────────────────────────────────────────────────────────
function _write() {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(_config, null, 2))
}

// Exposed for other core modules that need direct config access
// (Only station.js and this file are exceptions to the "no direct import" rule)
function get() { return _config }
function getRacksPath() {
  return path.join(_config.storage_path, 'racks')
}
function getShelfPath(rackSlug, shelfSlug) {
  return path.join(getRacksPath(), rackSlug, shelfSlug)
}
function getPagePath(rackSlug, shelfSlug, pageId) {
  return path.join(getShelfPath(rackSlug, shelfSlug), 'content', pageId, 'page.json')
}

module.exports = { init, get, getRacksPath, getShelfPath, getPagePath }
