/**
 * BLOCK 11 — Electron Entry Point (v3 — final)
 * File: main.js
 *
 * Changes from v2:
 *   - Added window-manager module to boot sequence
 *   - Added ipcMain handlers for electronAPI bridge:
 *       dialog:openFile      → native file picker
 *       fs:readFile          → read shelf asset files for renderer
 *       fs:writeWindowConfig → save window config to shelf windows/
 *       fs:writeTable        → save table JSON to shelf tables/
 *       window:stdout/stderr → forward to renderer
 *   - window:stdout / window:closed forwarded to renderer via webContents
 */

require('dotenv').config()

const { app, BrowserWindow, ipcMain, dialog } = require('electron')
const path = require('path')

// ── Core modules ───────────────────────────────────────────────────────────
const station  = require('./core/station')
const MSG      = require('./core/messages')
const config   = require('./core/config')
                 require('./core/identity')
const database = require('./core/database')
const cmdStation = require('./core/command-station')
const metadata = require('./core/metadata')
const document = require('./core/document')
const network  = require('./core/network-index')
const sync     = require('./core/sync')
const access   = require('./core/access')
const ai       = require('./core/ai')
const winMgr   = require('./core/window-manager')
                 require('./core/network-local')
                 require('./core/network-global')

let mainWindow = null

// ── Boot ───────────────────────────────────────────────────────────────────
app.on('ready', async () => {
  await config.init()
  database.init()
  cmdStation.init()
  metadata.init()
  document.init()
  winMgr.init()
  await network.init()
  sync.init()
  access.init()
  ai.init()
  createWindow()
})

// ── Window ─────────────────────────────────────────────────────────────────
function createWindow() {
  mainWindow = new BrowserWindow({
    width:           1300,
    height:          820,
    minWidth:        960,
    minHeight:       620,
    backgroundColor: '#0b0b0d',
    titleBarStyle:   'hidden',
    trafficLightPosition: { x: 16, y: 12 },
    webPreferences: {
      preload:          path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration:  false,
      sandbox:          false,
    },
  })

  const isDev = process.env.NODE_ENV === 'development'
  
  _initBridge()
  _initElectronAPI()
  
  mainWindow.loadFile(path.join(__dirname, 'index.html'))
  if (isDev) mainWindow.webContents.openDevTools({ mode: 'detach' })

  mainWindow.on('close', (e) => { 
    if (document.hasPendingSaves()) {
      const choice = dialog.showMessageBoxSync(mainWindow, {
        type: 'info',
        buttons: ['Sync and Exit', 'Cancel'],
        title: 'Syncing Changes',
        message: 'You have unsaved changes syncing to the local database. Close anyway?'
      })
      if (choice === 1) {
        e.preventDefault()
        return
      }
    }
    document.forceSaveAll()
  })

  mainWindow.on('closed', () => { mainWindow = null })
  mainWindow.webContents.once('did-finish-load', () => {
    station.emit(MSG.UI_READY)
  })

  // Forward renderer logs to backend console
  mainWindow.webContents.on('console-message', (event, level, message, line, sourceId) => {
    console.log(`[PIPELINE:FRONTEND_LOG] ${message}`)
  })
}

// ── Station ↔ Renderer bridge ──────────────────────────────────────────────
const RENDERER_EVENTS = [
  MSG.DB_RACKS, MSG.DB_RACK_CREATED, MSG.DB_RACK_DELETED,
  MSG.DB_SHELVES, MSG.DB_SHELF_CREATED, MSG.DB_SHELF_UPDATED, MSG.DB_SHELF_DELETED,
  MSG.DB_PAGES, MSG.DB_PAGE_CREATED, MSG.DB_PAGE_UPDATED, MSG.DB_PAGE_DELETED,
  MSG.DB_USERS, MSG.DB_USER_CREATED,
  MSG.DB_PEERS, MSG.DB_PEER_SAVED,
  MSG.DOC_LOADED, MSG.DOC_SAVED, MSG.DOC_NODE_INSERTED, MSG.DOC_NODE_DELETED,
  MSG.METADATA_UPDATED, MSG.METADATA_RESULT, MSG.METADATA_DATA, MSG.METADATA_TOPIC_ADDED,
  MSG.NET_LOCAL_PEER_FOUND, MSG.NET_LOCAL_PEER_GONE,
  MSG.NET_GLOBAL_PEER_ONLINE, MSG.NET_GLOBAL_PEER_OFFLINE, MSG.NET_GLOBAL_CONNECTED,
  MSG.NET_PEER_CONNECTED, MSG.NET_PEER_DISCONNECTED,
  MSG.SYNC_PUSH_DONE, MSG.SYNC_PUSH_ERROR,
  MSG.SYNC_PULL_PROGRESS, MSG.SYNC_PULL_DONE, MSG.SYNC_PULL_ERROR,
  MSG.SYNC_ANNOUNCE,
  MSG.ACCESS_LIST_RESULT, MSG.ACCESS_PEER_ADDED, MSG.ACCESS_PEER_REMOVED,
  MSG.SLASH_FILE_PLACED,
  MSG.WINDOW_LAUNCHED, MSG.WINDOW_ERROR,
  MSG.AI_THINKING, MSG.AI_TOOL_CALL, MSG.AI_TOOL_RESULT, MSG.AI_RESPONSE, MSG.AI_ERROR,
  MSG.UI_TOAST, MSG.UI_LOADING, MSG.CFG_SAVED,
]

// Window output events (not in MSG constants — raw strings)
const WINDOW_STREAM_EVENTS = ['window:stdout', 'window:stderr', 'window:closed', 'state:sync']

function _initBridge() {
  // Station → Renderer
  RENDERER_EVENTS.forEach(event => {
    station.on(event, payload => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(`st:${event}`, payload)
      }
    })
  })

  // Window stream events → Renderer
  WINDOW_STREAM_EVENTS.forEach(event => {
    station.on(event, payload => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(event, payload)
      }
    })
  })

  // Renderer → Station
  ipcMain.on('st:emit', (_, { event, payload }) => {
    station.emit(event, payload)
  })

  // Renderer → Command Station
  ipcMain.on('st:dispatch', (event, { command, payload }) => {
    // In a real app, we'd get the peer_id from the authenticated session.
    // For local UI, we assume 'user_local'.
    station.emit('dispatch', { peerId: 'user_local', command, payload })
  })
}

// ── electronAPI IPC handlers ───────────────────────────────────────────────
function _initElectronAPI() {

  // Native file open dialog
  ipcMain.handle('dialog:openFile', async (_, filters) => {
    if (!mainWindow) return null
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters:    filters || [{ name: 'All Files', extensions: ['*'] }],
    })
    return result.canceled ? null : result.filePaths[0]
  })

  // Direct workspace tree read (CQRS query)
  ipcMain.handle('fs:getWorkspaceTree', async () => {
    const racks = database.listRacks()
    const shelves = database.listShelves()
    
    // Attach shelves to racks
    for (const rack of racks) {
      rack.shelves = shelves.filter(s => s.rack_id === rack.id)
      for (const shelf of rack.shelves) {
        shelf.pages = database.getAllPages(shelf.id)
      }
    }
    return racks
  })

  // Read any file in the shelf folder (for table/formula rendering)
  ipcMain.handle('fs:readFile', async (_, fullPath) => {
    return winMgr.readFile(fullPath)
  })

  // Write window config JSON to shelf windows/ folder
  ipcMain.handle('fs:writeWindowConfig', async (_, { shelfId, filename, configData }) => {
    return winMgr.writeWindowConfig(shelfId, filename, configData)
  })

  // Write table JSON to shelf tables/ folder
  ipcMain.handle('fs:writeTable', async (_, { shelfId, filename, tableData }) => {
    return winMgr.writeTableFile(shelfId, filename, tableData)
  })

  // Send stdin to a running window process
  ipcMain.on('window:stdin', (_, { config_ref, data }) => {
    station.emit('window:stdin', { config_ref, data })
  })

  ipcMain.on('window:maximize', () => {
    if (mainWindow) {
      if (mainWindow.isMaximized()) mainWindow.unmaximize()
      else mainWindow.maximize()
    }
  })
  
  ipcMain.on('window:close', () => {
    if (mainWindow) mainWindow.close()
  })
}

// ── App lifecycle ──────────────────────────────────────────────────────────
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (!mainWindow) createWindow()
})

process.on('uncaughtException', err => {
  console.error('[MAIN] Uncaught exception:', err)
  station.emit(MSG.UI_TOAST, { message: `Error: ${err.message}`, type: 'error' })
})
