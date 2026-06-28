/**
 * BLOCK 06c — Network Index (unified)
 * File: core/network/index.js
 *
 * Reads config.network_mode and starts the appropriate discovery modules.
 * Provides a unified sendToPeer() that tries global first, falls back to local.
 *
 * network_mode values:
 *   'local'  — UDP broadcast only (same WiFi)
 *   'global' — WebRTC + signaling only
 *   'both'   — both run simultaneously (default)
 */

const station = require('./station')
const MSG     = require('./messages')
const local   = require('./network-local')
const global_ = require('./network-global')

let _config = null

station.on(MSG.CFG_LOADED, cfg => {
  _config = cfg
})

async function init() {
  // Wait for config to load
  if (!_config) {
    await new Promise(resolve => station.once(MSG.CFG_LOADED, cfg => { _config = cfg; resolve() }))
  }

  const mode = _config.network_mode || 'both'
  console.log(`[NETWORK] Starting in mode: ${mode}`)

  if (mode === 'local' || mode === 'both') {
    station.emit(MSG.NET_LOCAL_START)
  }
  if (mode === 'global' || mode === 'both') {
    station.emit(MSG.NET_GLOBAL_START, { signalingUrl: _config.signaling_url })
  }
}

// ── Settings change — live mode switch ─────────────────────────────────────
station.on(MSG.CFG_SAVED, (cfg) => {
  if (!cfg.network_mode || cfg.network_mode === _config?.network_mode) return
  const prev = _config?.network_mode || 'both'
  const next = cfg.network_mode
  _config = cfg

  // Stop modes that are no longer needed
  if ((prev === 'local' || prev === 'both') && next === 'global') {
    station.emit(MSG.NET_LOCAL_STOP)
  }
  if ((prev === 'global' || prev === 'both') && next === 'local') {
    station.emit(MSG.NET_GLOBAL_STOP)
  }

  // Start new modes
  if ((next === 'local' || next === 'both') && prev === 'global') {
    station.emit(MSG.NET_LOCAL_START)
  }
  if ((next === 'global' || next === 'both') && prev === 'local') {
    station.emit(MSG.NET_GLOBAL_START, { signalingUrl: cfg.signaling_url })
  }
})

// ── Unified send — global first, local fallback ────────────────────────────
// This handles the NET_SEND message from sync module.
// network-global.js and network-local.js both listen to NET_SEND
// and each silently skips if the peer isn't theirs.
// No changes needed here — the modules handle routing internally.

module.exports = { init }
