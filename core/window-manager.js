/**
 * BLOCK 17 — Window Manager
 * File: core/window-manager.js
 *
 * Handles WINDOW_LAUNCH — reads config from shelf windows/ folder,
 * spawns the OS process, captures stdout/stderr and streams to renderer.
 *
 * V1: spawn process + stream output (no OS window embedding).
 * V2: Win32 SetParent via ffi-napi to embed native window inside Electron panel.
 *
 * Only imports: station, messages, config, database
 */

const { spawn }  = require('child_process')
const fs         = require('fs')
const path       = require('path')
const station    = require('./station')
const MSG        = require('./messages')
const config     = require('./config')
const db         = require('./database')

// Active processes: configRef → { process, pid }
const _procs = new Map()

function init() {
  console.log('[WINDOW] Manager ready')
}

// ── LAUNCH ─────────────────────────────────────────────────────────────────
station.on(MSG.WINDOW_LAUNCH, ({ config_ref, shelf_id, node_id }) => {
  if (!config_ref || !shelf_id) return

  // Read window config JSON from shelf
  const shelf     = db.getShelf(shelf_id)
  if (!shelf) {
    station.emit(MSG.WINDOW_ERROR, { config_ref, reason: 'Shelf not found' })
    return
  }

  const shelfDir   = path.join(config.getRacksPath(), shelf.folder_path)
  const configPath = path.join(shelfDir, config_ref)

  if (!fs.existsSync(configPath)) {
    station.emit(MSG.WINDOW_ERROR, { config_ref, reason: `Config not found: ${config_ref}` })
    return
  }

  let winConfig
  try {
    winConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'))
  } catch (e) {
    station.emit(MSG.WINDOW_ERROR, { config_ref, reason: `Invalid config JSON: ${e.message}` })
    return
  }

  const { exec, args = '', layout = 'split' } = winConfig
  if (!exec) {
    station.emit(MSG.WINDOW_ERROR, { config_ref, reason: 'No executable defined in window config' })
    return
  }

  // Kill any existing process for this config
  if (_procs.has(config_ref)) {
    try { _procs.get(config_ref).process.kill() } catch (_) {}
    _procs.delete(config_ref)
  }

  // Parse args string into array
  const argArr = args
    ? args.match(/(?:[^\s"]+|"[^"]*")+/g)?.map(a => a.replace(/^"|"$/g, '')) || []
    : []

  console.log(`[WINDOW] Launching: ${exec} ${argArr.join(' ')}`)

  let proc
  try {
    proc = spawn(exec, argArr, {
      shell:  true,
      stdio:  ['pipe', 'pipe', 'pipe'],
      env:    { ...process.env },
      cwd:    shelfDir,    // working dir = shelf folder so relative paths work
    })
  } catch (e) {
    station.emit(MSG.WINDOW_ERROR, { config_ref, reason: `Spawn failed: ${e.message}` })
    return
  }

  _procs.set(config_ref, { process: proc, pid: proc.pid, node_id })

  station.emit(MSG.WINDOW_LAUNCHED, {
    config_ref,
    node_id,
    pid:    proc.pid,
    layout,
  })

  // Stream stdout to renderer
  proc.stdout.on('data', chunk => {
    station.emit('window:stdout', {
      config_ref,
      node_id,
      data: chunk.toString(),
    })
  })

  // Stream stderr to renderer
  proc.stderr.on('data', chunk => {
    station.emit('window:stderr', {
      config_ref,
      node_id,
      data: chunk.toString(),
    })
  })

  proc.on('close', (code) => {
    _procs.delete(config_ref)
    station.emit('window:closed', {
      config_ref,
      node_id,
      exit_code: code,
    })
    console.log(`[WINDOW] ${config_ref} exited with code ${code}`)
  })

  proc.on('error', (err) => {
    _procs.delete(config_ref)
    station.emit(MSG.WINDOW_ERROR, {
      config_ref,
      node_id,
      reason: err.message,
    })
    console.error(`[WINDOW] Process error for ${config_ref}:`, err.message)
  })
})

// ── CLOSE ──────────────────────────────────────────────────────────────────
station.on(MSG.WINDOW_CLOSE, ({ config_ref, node_id }) => {
  const entry = _procs.get(config_ref)
    || [..._procs.values()].find(e => e.node_id === node_id)

  if (!entry) return

  try {
    entry.process.kill('SIGTERM')
    // Force kill after 3s if SIGTERM is ignored
    setTimeout(() => {
      try { entry.process.kill('SIGKILL') } catch (_) {}
    }, 3000)
  } catch (e) {
    console.warn(`[WINDOW] Kill failed for ${config_ref}:`, e.message)
  }

  _procs.delete(config_ref)
})

// ── STDIN (send input to process) ──────────────────────────────────────────
station.on('window:stdin', ({ config_ref, data }) => {
  const entry = _procs.get(config_ref)
  if (entry?.process?.stdin?.writable) {
    entry.process.stdin.write(data + '\n')
  }
})

// ── WRITE WINDOW CONFIG (called from renderer via IPC) ─────────────────────
// This is exposed via ipcMain.handle in main.js so the renderer can
// save window config files to the shelf folder.
function writeWindowConfig(shelf_id, filename, configData) {
  const shelf = db.getShelf(shelf_id)
  if (!shelf) return false
  const dest = path.join(config.getRacksPath(), shelf.folder_path, 'windows', filename)
  try {
    fs.writeFileSync(dest, JSON.stringify(configData, null, 2))
    return true
  } catch (e) {
    console.error('[WINDOW] Write config error:', e.message)
    return false
  }
}

// ── WRITE TABLE JSON (called from renderer via IPC) ────────────────────────
function writeTableFile(shelf_id, filename, tableData) {
  const shelf = db.getShelf(shelf_id)
  if (!shelf) return false
  const dest = path.join(config.getRacksPath(), shelf.folder_path, 'tables', filename)
  try {
    fs.writeFileSync(dest, JSON.stringify(tableData, null, 2))
    return true
  } catch (e) {
    console.error('[WINDOW] Write table error:', e.message)
    return false
  }
}

// ── READ FILE (called from renderer via IPC for table/formula rendering) ───
function readFile(fullPath) {
  try {
    return fs.readFileSync(fullPath, 'utf8')
  } catch (e) {
    throw new Error(`File not found: ${fullPath}`)
  }
}

module.exports = { init, writeWindowConfig, writeTableFile, readFile }
