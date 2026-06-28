/**
 * BLOCK 05 — Document Module (updated)
 * File: core/document.js
 *
 * Changes from v1:
 *   - File path: pages/BED.json (relative to shelf folder) instead of content/[id]/page.json
 *   - H1/H2 node insert triggers METADATA_ADD_TOPIC automatically
 *   - H1/H2 content update triggers METADATA_UPDATE_TOPIC
 *   - DOC_LOAD resolves full path from shelf folder_path + page file_path
 *   - Asset uploads (/image /video etc.) are placed in shelf-level folders
 *
 * Changes from v2 (CQRS & Flat Lists):
 *   - Stripped station.on listeners; converted to DAO functions for Command Station
 *   - Converted tree structure from explicit `children` arrays to Flat List with `parent_id` and `order`
 *   - Increased SAVE_DELAY to 10 seconds for aggressive debouncing.
 *   - Added forceSaveAll() for graceful shutdown.
 */

const fs      = require('fs')
const path    = require('path')
const produce = require('immer').produce
const station = require('./station')
const MSG     = require('./messages')
const config  = require('./config')
const db      = require('./database')
const metadata = require('./metadata')

const { customAlphabet } = require('nanoid')
const nano = customAlphabet('abcdefghjkmnpqrstwxyz23456789', 6)
const nid  = () => 'nd_' + nano()   // internal node nanoid — separate from topic IDs

const MAX_UNDO   = 50
const SAVE_DELAY = 10000 // 10 seconds debounce

// Runtime state
const trees      = {}   // { page_id: tree }
const history    = {}   // { page_id: tree[] }
const future     = {}   // { page_id: tree[] }
const saveTimers = {}   // { page_id: timer }
const pageMeta   = {}   // { page_id: { shelf_id, page_short_id, shelf_folder } }

const HEADING_TYPES = new Set(['h1', 'h2'])

function init() {
  console.log('[DOCUMENT] Ready')
}

function _migrateTreeToFlatList(tree) {
  let migrated = false
  if (tree.rootChildren !== undefined || tree.nodes.some(n => n.children !== undefined)) {
    const setParentAndOrder = (id, parent_id, order) => {
      const node = tree.nodes.find(n => n.id === id)
      if (!node) return
      node.parent_id = parent_id
      node.order = order
      if (node.children !== undefined) {
        node.children.forEach((childId, idx) => setParentAndOrder(childId, node.id, idx))
        delete node.children
      }
    }
    
    if (tree.rootChildren !== undefined) {
      tree.rootChildren.forEach((childId, idx) => setParentAndOrder(childId, null, idx))
      delete tree.rootChildren
    } else {
      // In case there is no rootChildren but there are nodes without parent_id
      tree.nodes.forEach((n, idx) => {
        if (n.parent_id === undefined) {
          n.parent_id = null
          n.order = idx
        }
      })
    }
    migrated = true
  }
  return migrated
}

function loadPage(page_id) {
  const page  = db.getPage(page_id)
  if (!page) {
    station.emit(MSG.UI_TOAST, { message: 'Page not found', type: 'error' })
    return null
  }

  const shelf = db.getShelf(page.shelf_id)
  if (!shelf) return null

  const shelfDir  = path.join(config.getRacksPath(), shelf.folder_path)
  const fullPath  = path.join(shelfDir, page.file_path)

  pageMeta[page_id] = {
    shelf_id:     page.shelf_id,
    page_short_id: page.page_short_id,
    shelf_folder:  shelfDir,
    full_path:     fullPath,
  }

  if (!fs.existsSync(fullPath)) {
    const tree = _emptyTree(page_id, page.title)
    trees[page_id] = tree
    history[page_id] = []
    future[page_id]  = []
    _ensureDir(fullPath)
    fs.writeFileSync(fullPath, JSON.stringify(tree, null, 2))
    return tree
  }

  try {
    const tree = JSON.parse(fs.readFileSync(fullPath, 'utf8'))
    const didMigrate = _migrateTreeToFlatList(tree)
    trees[page_id] = tree
    history[page_id] = []
    future[page_id]  = []
    if (didMigrate) _scheduleSave(page_id) // Save migrated structure
    return tree
  } catch (e) {
    station.emit(MSG.UI_TOAST, { message: `Failed to load page: ${e.message}`, type: 'error' })
    return null
  }
}

function updateTitle(page_id, newTitle) {
  _mutate(page_id, tree => {
    tree.title = newTitle
  })
}

function insertNode(page_id, nodeData, parent_id = null, order = 0) {
  const newNode = {
    id:        nid(),
    type:      nodeData.type || 'text',
    content:   nodeData.content || '',
    tags:      nodeData.tags || [],
    collapsed: false,
    ref:       nodeData.ref || null,
    caption:   nodeData.caption || null,
    parent_id: parent_id,
    order:     order
  }

  _mutate(page_id, tree => {
    // Shift siblings down
    tree.nodes.forEach(n => {
      if (n.parent_id === parent_id && n.order >= order) {
        n.order++
      }
    })
    tree.nodes.push(newNode)
  })

  // Register heading in metadata
  if (HEADING_TYPES.has(newNode.type) && pageMeta[page_id]) {
    const { shelf_id, page_short_id } = pageMeta[page_id]
    station.emit(MSG.METADATA_ADD_TOPIC, {
      shelf_id,
      page_short_id,
      node_id:          newNode.id,
      name:             newNode.content || 'Untitled',
      type:             newNode.type,
      parent_topic_id:  _findParentTopicId(trees[page_id], parent_id, shelf_id, page_short_id),
    })
  }

  return newNode
}

function updateNode(page_id, node_id, content, type = undefined) {
  _mutate(page_id, tree => {
    const node = tree.nodes.find(n => n.id === node_id)
    if (node) {
      if (content !== undefined) node.content = content
      if (type !== undefined) node.type = type
    }
  })

  const node = trees[page_id]?.nodes.find(n => n.id === node_id)
  if (node && HEADING_TYPES.has(node.type) && pageMeta[page_id]) {
    const { shelf_id } = pageMeta[page_id]
    const meta = metadata.getMeta(shelf_id)
    if (meta) {
      const entry = Object.entries(meta.topics).find(([_, t]) => t.node_id === node_id)
      if (entry) {
        station.emit(MSG.METADATA_UPDATE_TOPIC, { shelf_id, combined_id: entry[0], name: content })
      }
    }
  }
}

function deleteNode(page_id, node_id) {
  const node = trees[page_id]?.nodes.find(n => n.id === node_id)
  if (!node) return

  _mutate(page_id, tree => {
    const toDelete = new Set(_collectDescendantsFlat(tree.nodes, node_id))
    toDelete.add(node_id)
    tree.nodes = tree.nodes.filter(n => !toDelete.has(n.id))
    
    // Normalize sibling orders
    const siblings = tree.nodes.filter(n => n.parent_id === node.parent_id).sort((a,b) => a.order - b.order)
    siblings.forEach((n, idx) => { n.order = idx })
  })

  if (node && HEADING_TYPES.has(node.type) && pageMeta[page_id]) {
    station.emit(MSG.METADATA_REBUILD, { shelf_id: pageMeta[page_id].shelf_id })
  }
}

function moveNode(page_id, node_id, new_parent_id, new_order) {
  _mutate(page_id, tree => {
    const node = tree.nodes.find(n => n.id === node_id)
    if (!node) return
    const old_parent_id = node.parent_id
    
    // Shift old siblings up
    tree.nodes.forEach(n => {
      if (n.parent_id === old_parent_id && n.order > node.order) n.order--
    })
    
    // Shift new siblings down
    tree.nodes.forEach(n => {
      if (n.parent_id === new_parent_id && n.order >= new_order) n.order++
    })
    
    node.parent_id = new_parent_id
    node.order = new_order
  })
}

function toggleNode(page_id, node_id) {
  _mutate(page_id, tree => {
    const node = tree.nodes.find(n => n.id === node_id)
    if (node) node.collapsed = !node.collapsed
  })
}

function uploadAsset(shelf_id, srcPath, type) {
  const shelf = db.getShelf(shelf_id)
  if (!shelf) throw new Error("Shelf not found")

  const dirMap   = { image: 'images', video: 'videos', table: 'tables', formula: 'formulas', widget: 'widgets' }
  const destDir  = dirMap[type] || 'images'
  const filename = path.basename(srcPath)
  const shelfDir = path.join(config.getRacksPath(), shelf.folder_path)
  const destPath = path.join(shelfDir, destDir, filename)

  _ensureDir(destPath)
  fs.copyFileSync(srcPath, destPath)
  
  return {
    dest_path: `${destDir}/${filename}`,
    filename: filename
  }
}

function undo(page_id) {
  const hist = history[page_id]
  if (!hist?.length) return
  future[page_id] = future[page_id] || []
  future[page_id].push(JSON.parse(JSON.stringify(trees[page_id])))
  trees[page_id] = hist.pop()
  _scheduleSave(page_id)
  return trees[page_id]
}

function redo(page_id) {
  const fut = future[page_id]
  if (!fut?.length) return
  history[page_id] = history[page_id] || []
  history[page_id].push(JSON.parse(JSON.stringify(trees[page_id])))
  trees[page_id] = fut.pop()
  _scheduleSave(page_id)
  return trees[page_id]
}

function forceSaveAll() {
  console.log('[DOCUMENT] forceSaveAll triggered. Flushing pending writes...')
  Object.keys(saveTimers).forEach(page_id => {
    if (saveTimers[page_id]) {
      clearTimeout(saveTimers[page_id])
      saveTimers[page_id] = null
      _save(page_id)
    }
  })
}

function hasPendingSaves() {
  return Object.values(saveTimers).some(timer => timer !== null && timer !== undefined)
}

// ── INTERNALS ──────────────────────────────────────────────────────────────
function _mutate(page_id, mutator) {
  if (!trees[page_id]) return
  const hist = history[page_id] = history[page_id] || []
  if (hist.length >= MAX_UNDO) hist.shift()
  hist.push(JSON.parse(JSON.stringify(trees[page_id])))
  future[page_id] = []
  trees[page_id]  = produce(trees[page_id], mutator)
  _scheduleSave(page_id)
}

function _scheduleSave(page_id) {
  clearTimeout(saveTimers[page_id])
  saveTimers[page_id] = setTimeout(() => _save(page_id), SAVE_DELAY)
}

function _save(page_id) {
  const tree = trees[page_id]
  if (!tree || !pageMeta[page_id]) return
  tree.updated = new Date().toISOString()
  const fullPath = pageMeta[page_id].full_path
  _ensureDir(fullPath)
  fs.writeFileSync(fullPath, JSON.stringify(tree, null, 2))
  console.log(`[DOCUMENT] Saved ${page_id}`)
  saveTimers[page_id] = null
}

function _ensureDir(filePath) {
  const dir = path.dirname(filePath)
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
}

function _emptyTree(page_id, title = 'Untitled') {
  return {
    id:           page_id,
    title,
    version:      2,
    created:      new Date().toISOString(),
    updated:      new Date().toISOString(),
    nodes:        [],
  }
}

function _collectDescendantsFlat(nodes, parent_id) {
  const children = nodes.filter(n => n.parent_id === parent_id)
  if (!children.length) return []
  return children.flatMap(c => [c.id, ..._collectDescendantsFlat(nodes, c.id)])
}

function _findParentTopicId(tree, parent_node_id, shelf_id, page_short_id) {
  if (!parent_node_id || !tree) return null
  const meta = metadata.getMeta(shelf_id)
  if (!meta) return null
  const entry = Object.entries(meta.topics).find(([_, t]) => t.node_id === parent_node_id)
  return entry ? entry[0] : null
}

function getTree(page_id) { return trees[page_id] }

module.exports = { 
  init, 
  getTree,
  loadPage,
  insertNode,
  updateNode,
  deleteNode,
  moveNode,
  toggleNode,
  updateTitle,
  uploadAsset,
  undo,
  redo,
  forceSaveAll,
  hasPendingSaves
}
