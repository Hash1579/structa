/**
 * BLOCK 01 — Control Station
 * File: core/station.js
 * 
 * The only shared dependency across all modules.
 * Pure EventEmitter — no business logic, no imports of other modules.
 * Every module imports this and only this from other modules.
 */

const EventEmitter = require('events')
const station = new EventEmitter()
station.setMaxListeners(100)

// ── Debug logger (development only) ────────────────────────────────────────
if (process.env.NODE_ENV === 'development') {
  const _emit = station.emit.bind(station)
  station.emit = (event, ...args) => {
    const payload = args[0] ? JSON.stringify(args[0]).slice(0, 100) : ''
    console.log(`\x1b[36m[STATION]\x1b[0m ${event} ${payload}`)
    return _emit(event, ...args)
  }
}

module.exports = station
