/**
 * BLOCK 03 — Identity Module
 * File: core/identity.js
 *
 * Generates user_id and peer_id once on first launch.
 * Persists them via config module.
 * Emits ID_READY when done — all network modules wait for this.
 */

const { customAlphabet } = require('nanoid')
const station = require('./station')
const MSG     = require('./messages')

// URL-safe, no ambiguous chars (0/O, l/1/I removed)
const nanoid = customAlphabet('abcdefghjkmnpqrstwxyz23456789', 6)

let _identity = null

station.on(MSG.CFG_LOADED, (config) => {
  if (config.user_id && config.peer_id) {
    // IDs already exist — load them
    _identity = {
      user_id: config.user_id,
      peer_id: config.peer_id,
      name:    config.name,
    }
  } else {
    // First run — generate permanent IDs
    _identity = {
      user_id: 'user_' + nanoid(),   // e.g. user_4xk2m9
      peer_id: 'peer_' + nanoid(),   // e.g. peer_a8f7d2
      name:    config.name,
    }
    // Persist immediately via config module
    station.emit(MSG.CFG_SAVE, {
      user_id: _identity.user_id,
      peer_id: _identity.peer_id,
    })
  }

  console.log(`[IDENTITY] user_id=${_identity.user_id}  peer_id=${_identity.peer_id}`)
  station.emit(MSG.ID_READY, _identity)
})

// Direct getter for modules that need it synchronously
function get() { return _identity }

module.exports = { get }
