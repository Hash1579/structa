const station = require('./station')
const database = require('./database')
const permissionManager = require('./permission-manager')
const documentManager = require('./document') // The newly refactored DAO
const MSG = require('./messages')

function init() {
  permissionManager.load()

  // The single entry point for all UI and Network mutations
  station.on('dispatch', ({ peerId, command, payload }) => {
    console.log(`[COMMAND STATION] Received ${command} from ${peerId}`)
    
    // 1. Permission Evaluation
    if (!permissionManager.isAllowed(peerId, command)) {
      console.warn(`[COMMAND STATION] Permission denied for ${peerId} to execute ${command}`)
      station.emit('dispatch:error', { command, error: 'Permission denied' })
      return
    }

    // 2. Routing to Data Layer
    try {
      handleCommand(command, payload)
    } catch (err) {
      console.error(`[COMMAND STATION] Execution failed for ${command}:`, err)
      station.emit('dispatch:error', { command, error: err.message })
    }
  })
}

function handleCommand(command, payload) {
  switch (command) {
    // ── Workspace: Racks ──
    case 'workspace/rack/create':
      database.createRack(payload)
      broadcastSync()
      break
    case 'workspace/rack/delete':
      database.deleteRack(payload)
      broadcastSync()
      break
    case 'workspace/rack/update':
      database.updateRack(payload)
      broadcastSync()
      break
    
    // ── Workspace: Shelves ──
    case 'workspace/shelf/create':
      database.createShelf(payload)
      broadcastSync()
      break
    case 'workspace/shelf/delete':
      database.deleteShelf(payload)
      broadcastSync()
      break
    case 'workspace/shelf/update':
      database.updateShelf(payload)
      broadcastSync()
      break
      
    // ── Workspace: Pages ──
    case 'workspace/page/create':
      const newPage = database.createPage(payload)
      station.emit('page:created', { page_id: newPage.id })
      broadcastSync()
      break
    case 'workspace/page/delete':
      database.deletePage(payload)
      broadcastSync()
      break

    // ── Page: Blocks ──

    case 'page/load':
      // The frontend can dispatch this to trigger the backend to load into memory
      // and immediately dispatch DOC_LOADED state back to the UI.
      const tree = documentManager.loadPage(payload.page_id)
      if (tree) {
        const pageMeta = database.getPage(payload.page_id)
        let shelfDir = ''
        if (pageMeta) {
          const shelf = database.getShelf(pageMeta.shelf_id)
          if (shelf) {
            const config = require('./config').get()
            const path = require('path')
            shelfDir = path.join(config.storage_path, 'racks', shelf.folder_path)
          }
        }
        station.emit(MSG.DOC_LOADED, { page_id: payload.page_id, tree, page: pageMeta, shelfDir })
      }
      break

    case 'page/block/insert':
      documentManager.insertNode(payload.page_id, payload.node, payload.parent_id, payload.order)
      broadcastSync()
      break

    case 'page/block/update':
      documentManager.updateNode(payload.page_id, payload.node_id, payload.content, payload.type)
      broadcastSync()
      break

    case 'page/block/delete':
      documentManager.deleteNode(payload.page_id, payload.node_id)
      broadcastSync()
      break

    case 'page/block/move':
      documentManager.moveNode(payload.page_id, payload.node_id, payload.new_parent_id, payload.new_order)
      broadcastSync()
      break

    case 'page/block/update_title':
      documentManager.updateTitle(payload.page_id, payload.title)
      // Also update the database record if necessary
      database.updatePage({ page_id: payload.page_id, title: payload.title })
      broadcastSync()
      break

    case 'page/block/update_cover':
      database.updatePage({ page_id: payload.page_id, cover_ref: payload.cover_ref })
      broadcastSync()
      break

    case 'page/block/update_icon':
      database.updatePage({ page_id: payload.page_id, icon_emoji: payload.icon_emoji })
      broadcastSync()
      break

    // ── Workspace: Assets ──
    case 'workspace/asset/upload':
      const result = documentManager.uploadAsset(payload.shelf_id, payload.file_path, payload.type)
      // We can emit back to the frontend the successful placement so it knows the relative path
      station.emit('asset:uploaded', { shelf_id: payload.shelf_id, ...result })
      break

    default:
      console.warn(`[COMMAND STATION] Unknown command path: ${command}`)
  }
}

function broadcastSync() {
  // We notify the UI that it's safe to refresh its view.
  station.emit('state:sync')
}

module.exports = { init }
