/**
 * BLOCK 12 — Preload Script (v3 — final)
 * File: preload.js
 *
 * Changes from v2:
 *   - Added window.electronAPI: openFile, readFile, writeWindowConfig,
 *     writeTable, sendStdin for renderer filesystem and process access
 *   - Added window.streamHandlers for window stdout/stderr/closed events
 */

const { contextBridge, ipcRenderer } = require('electron')
const MSG = require('./core/messages')

// ── window.structra — station IPC ─────────────────────────────────────────
contextBridge.exposeInMainWorld('structra', {

  MSG,

  // Renderer → Station (Legacy)
  emit(event, payload = {}) {
    ipcRenderer.send('st:emit', { event, payload })
  },

  // Renderer → Command Station (CQRS)
  dispatch(command, payload = {}) {
    ipcRenderer.send('st:dispatch', { command, payload })
  },

  // Station → Renderer (returns unsubscribe fn)
  on(event, callback) {
    const handler = (_, data) => callback(data)
    ipcRenderer.on(`st:${event}`, handler)
    return () => ipcRenderer.removeListener(`st:${event}`, handler)
  },

  // One-time listener
  once(event, callback) {
    ipcRenderer.once(`st:${event}`, (_, data) => callback(data))
  },

  platform: process.platform,
})

// ── window.electronAPI — filesystem + native dialogs ─────────────────────
contextBridge.exposeInMainWorld('electronAPI', {

  // Open native file picker — returns file path string or null
  openFile(filters) {
    return ipcRenderer.invoke('dialog:openFile', filters)
  },

  getWorkspaceTree() {
    return ipcRenderer.invoke('fs:getWorkspaceTree')
  },

  maximize() {
    ipcRenderer.send('window:maximize')
  },

  close() {
    ipcRenderer.send('window:close')
  },

  // Read any file from shelf folder (for table / formula rendering)
  readFile(fullPath) {
    return ipcRenderer.invoke('fs:readFile', fullPath)
  },

  // Save window config JSON to shelf windows/ folder
  writeWindowConfig(shelfId, filename, configData) {
    return ipcRenderer.invoke('fs:writeWindowConfig', { shelfId, filename, configData })
  },

  // Save table JSON to shelf tables/ folder
  writeTable(shelfId, filename, tableData) {
    return ipcRenderer.invoke('fs:writeTable', { shelfId, filename, tableData })
  },

  // Send stdin to a running process
  sendStdin(configRef, data) {
    ipcRenderer.send('window:stdin', { config_ref: configRef, data })
  },

  // Subscribe to process stdout
  onStdout(callback) {
    const handler = (_, payload) => callback(payload)
    ipcRenderer.on('window:stdout', handler)
    return () => ipcRenderer.removeListener('window:stdout', handler)
  },

  // Subscribe to process stderr
  onStderr(callback) {
    const handler = (_, payload) => callback(payload)
    ipcRenderer.on('window:stderr', handler)
    return () => ipcRenderer.removeListener('window:stderr', handler)
  },

  // Subscribe to process closed
  onWindowClosed(callback) {
    const handler = (_, payload) => callback(payload)
    ipcRenderer.on('window:closed', handler)
    return () => ipcRenderer.removeListener('window:closed', handler)
  },
})
