/**
 * BLOCK 15 — Optimistic Page Renderer (CQRS & Flat List)
 * File: renderer/page-renderer.js
 * 
 * Handles real-time DOM rendering of the flat-list block tree.
 * Uses Optimistic UI to immediately update the local DOM while dispatching 
 * commands asynchronously to the backend Command Station.
 */

class PageRenderer {
  constructor() {
    this.container = document.getElementById('doc')
    this.currentPageId = null
    this.nodes = [] // Flat array of nodes
  }

  // Called when a page is initially loaded or when a massive re-render is needed
  renderFullTree(pageId, treeData) {
    this.currentPageId = pageId
    this.container.innerHTML = ''
    this.nodes = treeData.nodes || []

    const rootNodes = this.nodes.filter(n => !n.parent_id).sort((a, b) => a.order - b.order)
    
    rootNodes.forEach(node => {
      this._renderBlockWithChildren(node, 1, this.container)
    })
  }

  _renderBlockWithChildren(node, depth, parentDOM) {
    const blockDOM = this._buildBlockDOM(node, depth)
    parentDOM.appendChild(blockDOM)

    // Render explicit children (e.g. inside a toggle or nested list)
    const children = this.nodes.filter(n => n.parent_id === node.id).sort((a, b) => a.order - b.order)
    
    if (children.length > 0) {
      const childrenContainer = document.createElement('div')
      childrenContainer.className = 'tch'
      if (node.collapsed) childrenContainer.style.display = 'none'
      
      children.forEach(child => {
        this._renderBlockWithChildren(child, depth + 1, childrenContainer)
      })
      parentDOM.appendChild(childrenContainer)
    }
  }

  // ── Optimistic UI Helpers ────────────────────────────────────────────────

  optimisticInsertBlock(type, content, parentId = null, afterBlockId = null) {
    // Determine order
    let order = 0
    const siblings = this.nodes.filter(n => n.parent_id === parentId).sort((a, b) => a.order - b.order)
    if (afterBlockId) {
      const afterNode = siblings.find(n => n.id === afterBlockId)
      if (afterNode) order = afterNode.order + 1
    }

    const tempId = 'temp_' + Date.now()
    const tempNode = { id: tempId, type, content, tags: [], parent_id: parentId, order }
    
    // Shift siblings in local state
    this.nodes.forEach(n => {
      if (n.parent_id === parentId && n.order >= order) n.order++
    })
    this.nodes.push(tempNode)

    // Dispatch
    window.structra.dispatch('page/block/insert', {
      page_id: this.currentPageId,
      node: { type, content },
      parent_id: parentId,
      order: order
    })

    // Re-render
    this.renderFullTree(this.currentPageId, { nodes: this.nodes })

    // Auto focus new block
    setTimeout(() => {
      const block = this.container.querySelector(`[data-node-id="${tempId}"]`)
      if (block) {
        const bco = block.querySelector('.bco')
        if (bco) bco.focus()
      }
    }, 10)
  }

  optimisticUpdateContent(blockId, newContent) {
    const node = this.nodes.find(n => n.id === blockId)
    if (node) node.content = newContent

    window.structra.dispatch('page/block/update', {
      page_id: this.currentPageId,
      node_id: blockId,
      content: newContent
    })
  }

  optimisticUpdateType(blockId, newType) {
    const node = this.nodes.find(n => n.id === blockId)
    if (node) node.type = newType

    window.structra.dispatch('page/block/update', {
      page_id: this.currentPageId,
      node_id: blockId,
      type: newType
    })

    this.renderFullTree(this.currentPageId, { nodes: this.nodes })
    
    setTimeout(() => {
      const block = this.container.querySelector(`[data-node-id="${blockId}"]`)
      if (block) {
        const bco = block.querySelector('.bco')
        if (bco) bco.focus()
      }
    }, 10)
  }

  optimisticDeleteBlock(blockId) {
    // Cannot delete if it's the last block
    if (this.nodes.length <= 1) return

    const node = this.nodes.find(n => n.id === blockId)
    if (!node) return
    
    // Find previous sibling to focus
    const siblings = this.nodes.filter(n => n.parent_id === node.parent_id).sort((a, b) => a.order - b.order)
    const prevNode = siblings.find(n => n.order === node.order - 1)

    // Remove from local array (very naive, doesn't remove children deeply but renderer handles that)
    this.nodes = this.nodes.filter(n => n.id !== blockId && n.parent_id !== blockId)

    window.structra.dispatch('page/block/delete', {
      page_id: this.currentPageId,
      node_id: blockId
    })

    this.renderFullTree(this.currentPageId, { nodes: this.nodes })

    if (prevNode) {
      setTimeout(() => {
        const block = this.container.querySelector(`[data-node-id="${prevNode.id}"]`)
        if (block) {
          const bco = block.querySelector('.bco')
          if (bco) {
            bco.focus()
            // Move cursor to end
            if (typeof window.getSelection !== "undefined" && typeof document.createRange !== "undefined") {
              const range = document.createRange()
              range.selectNodeContents(bco)
              range.collapse(false)
              const sel = window.getSelection()
              sel.removeAllRanges()
              sel.addRange(range)
            }
          }
        }
      }, 10)
    }
  }

  // ── DOM Construction ─────────────────────────────────────────────────────

  _buildBlockDOM(node, depth) {
    const MAX_DEPTH = 6
    const indent = Math.min(depth - 1, MAX_DEPTH - 1)

    if (node.type === 'divider') {
      const div = document.createElement('div')
      div.className = 'divb'
      div.innerHTML = `<div class="dln"></div>`
      div.dataset.nodeId = node.id
      return div
    }

    const block = document.createElement('div')
    const typeClass = {
      h1: 'nh1', h2: 'nh2', h3: 'nh3',
      text: 'ntx', bullet_item: 'nbul', number_item: 'nbul',
      formula_static: 'nfml', callout: 'ncal', toggle: 'ntog',
      image: 'nimg',
    }
    block.className = `blk ${typeClass[node.type] || 'ntx'} ${indent > 0 ? 'd' + indent : ''}`
    block.dataset.nodeId = node.id

    block.innerHTML = `
      <div class="bpl" title="Add tag">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
      </div>
      <div class="bh" draggable="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="9" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="19" r="1"/></svg>
      </div>
      <div class="bco" contenteditable="${node.type !== 'divider' && node.type !== 'image'}"
           data-ph="${this._placeholder(node.type)}">${node.content || ''}</div>
    `

    const bco = block.querySelector('.bco')
    if (bco && bco.contentEditable === 'true') {
      let saveTimer = null
      bco.addEventListener('input', () => {
        clearTimeout(saveTimer)
        saveTimer = setTimeout(() => {
          this.optimisticUpdateContent(node.id, bco.textContent)
        }, 200)
      })

      bco.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault()
          this.optimisticInsertBlock('text', '', node.parent_id, node.id)
        }
        else if (e.key === 'Backspace' && bco.textContent === '') {
          e.preventDefault()
          this.optimisticDeleteBlock(node.id)
        }
        else if (e.key === '/' && bco.textContent.trim().length === 0) {
          // Expose global hook for Slash Palette
          if (window.showSlashPalette) {
            e.preventDefault()
            window.showSlashPalette(node.id, bco)
          }
        }
      })
    }

    return block
  }

  _placeholder(type) {
    if (type === 'h1') return 'Heading 1'
    if (type === 'h2') return 'Heading 2'
    if (type === 'h3') return 'Heading 3'
    if (type === 'toggle') return 'Toggle'
    return 'Type / for commands'
  }
}

window.pageRenderer = new PageRenderer()
