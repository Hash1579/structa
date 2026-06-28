/**
 * BLOCK 14 — Renderer UI Bindings
 * File: renderer/src/bindings.js
 *
 * This is the single file that connects the HTML UI to the backend.
 * Import this once in your main renderer entry (index.html or main.jsx).
 *
 * Pattern:
 *   UI element click  →  window.structra.emit(MSG, payload)
 *   station event     →  update DOM / Zustand store
 *
 * Every panel section is its own init function.
 * Call initAll() once the DOM is ready.
 */

// ── Shorthand aliases ──────────────────────────────────────────────────────
console.log('[PIPELINE:FRONTEND_LOG] bindings.js is evaluating...');
const S   = window.structra          // the IPC bridge
const MSG = window.structra.MSG      // all message constants

// ── In-memory UI state ────────────────────────────────────────────────────
const state = {
  racks:          [],
  shelves:        [],     // shelves for current rack
  pages:          [],     // pages for current shelf
  peers:          {},     // { peer_id: { name, mode, online } }
  currentRackId:  null,
  currentShelfId: null,
  currentPageId:  null,
  currentTree:    null,
  connectedShelf: null,   // shelf selected in Connect panel
  sharedShelves:  [],     // shelves with visibility=shared
  tagsVisible:    true,
  indexOpen:      false,
  lightMode:      false,
  crowExpanded:   false,
}

// ═══════════════════════════════════════════════════════════════════════════
// INIT — call once after DOM ready
// ═══════════════════════════════════════════════════════════════════════════
function initAll() {
  try {
    initGlobal()
    initMyRacks()
    initLibrary()
    initPeers()
    initConnect()
    initUsers()
    initSettings()
    initEditor()
    initCROW()
    initToasts()
    initPropModal()
    initEmojiPicker()

    // Boot — request config and racks on startup
    console.log('[PIPELINE:FRONTEND] Emitting DB_LIST_RACKS to backend...')
    S.emit(MSG.CFG_LOAD)
    S.emit(MSG.DB_LIST_RACKS)
    S.emit(MSG.DB_LIST_USERS)
    S.emit(MSG.DB_LIST_PEERS)

    S.on(MSG.CFG_LOADED, (cfg) => {
      if (cfg.last_rack_id) {
        state.currentRackId = cfg.last_rack_id
        if (cfg.last_shelf_id) {
          state.currentShelfId = cfg.last_shelf_id
          if (cfg.last_page_id) {
            state.currentPageId = cfg.last_page_id
            window.structra.dispatch('page/load', { page_id: state.currentPageId, file_path: '' })
          }
        }
        fetchAndRenderWorkspace()
      }
    })
  } catch (e) {
    console.log(`[PIPELINE:FRONTEND_CRASH] Error in initAll: ${e.stack || e}`)
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// GLOBAL — toast, loading, network status
// ═══════════════════════════════════════════════════════════════════════════
function initGlobal() {
  // Sync announce — update Library pull buttons
  S.on(MSG.SYNC_ANNOUNCE, ({ shelf_id, version, owner_name, shelf_name }) => {
    const pullBtn = document.querySelector(`[data-shelf-id="${shelf_id}"] .tri-pull`)
    if (pullBtn) {
      pullBtn.setAttribute('title', `Pull v${version} from ${owner_name}`)
      pullBtn.classList.add('available')
    }
    showToast(`${owner_name} pushed v${version} of "${shelf_name}"`, 'info')
  })

  // Keyboard shortcuts
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
      if (state.currentPageId) S.emit(MSG.DOC_UNDO, { page_id: state.currentPageId })
    }
    if ((e.ctrlKey || e.metaKey) && (e.shiftKey && e.key === 'z' || e.key === 'y')) {
      if (state.currentPageId) S.emit(MSG.DOC_REDO, { page_id: state.currentPageId })
    }
    if (e.key === 'Escape') {
      if (state.crowExpanded) collapseCrow()
    }
  })
}

// ═══════════════════════════════════════════════════════════════════════════
// MY RACKS PANEL (CQRS)
// ═══════════════════════════════════════════════════════════════════════════
async function initMyRacks() {
  // Direct Read Pipeline (bypasses Command Station)
  await fetchAndRenderWorkspace()

  // Listen for backend State Syncs (when a background command finishes writing)
  S.on('state:sync', async () => {
    console.log('[PIPELINE:FRONTEND] State Sync signal received, fetching new tree')
    await fetchAndRenderWorkspace()
  })

  // ── Create rack button ─────────────────────────────────────────────────
  const createRackBtn = document.getElementById('rack-create-btn')
  if (createRackBtn) {
    createRackBtn.addEventListener('click', () => startCreateRack())
  }

  // ── Create rack input ──────────────────────────────────────────────────
  const rackInp = document.getElementById('rack-inp')
  if (rackInp) {
    rackInp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const name = rackInp.value.trim()
        if (name) {
          // Optimistic UI dispatch
          window.structra.dispatch('workspace/rack/create', { name, icon: '📁' })
        }
        rackInp.value = ''
        rackInp.style.display = 'none'
      }
      if (e.key === 'Escape') {
        rackInp.value = ''
        rackInp.style.display = 'none'
      }
    })
  }
}

async function fetchAndRenderWorkspace() {
  if (typeof window.electronAPI === 'undefined') return
  try {
    const tree = await window.electronAPI.getWorkspaceTree()
    state.racks = tree
    
    // Seed Classroom if empty
    if (!tree.some(r => r.name === 'Classroom')) {
      // S.dispatch('system/seed_onboarding') // Not implemented yet, we can skip for now
    } else {
      renderRackList(tree)
    }
  } catch (e) {
    console.error('[PIPELINE:FRONTEND_CRASH] Failed to fetch workspace tree:', e)
  }
}

// ── Render rack accordion list ─────────────────────────────────────────────
function renderRackList(racks) {
  console.log('[PIPELINE:FRONTEND] renderRackList called with', racks.length, 'racks')
  const body = document.querySelector('#s1-racks .sb1b')
  if (!body) {
    console.error('[PIPELINE:FRONTEND] CRITICAL: Could not find #s1-racks .sb1b in DOM!')
    return
  }

  const inp = document.getElementById('rack-inp')

  body.innerHTML = ''
  if (inp) body.appendChild(inp)

  racks.forEach(rack => {
    console.log('[PIPELINE:FRONTEND] Rendering rack row for:', rack.name)
    const section = document.createElement('div')
    section.className = 'rack-section'
    section.dataset.rackId = rack.id

    const row = document.createElement('div')
    row.className = 'rr'
    row.innerHTML = `
      <svg class="rr-arr" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polyline points="9 18 15 12 9 6"/></svg>
      <span class="rr-ico">${rack.icon || '📁'}</span>
      <span class="rr-name">${rack.name}</span>
      <button class="rr-add" title="Add shelf">+</button>
    `

    row.addEventListener('click', (e) => {
      if (e.target.classList.contains('rr-add')) return
      toggleRackRow(row, rack.id)
    })

    row.addEventListener('contextmenu', (e) => {
      e.preventDefault()
      openPropModal({ mode: 'edit_rack', rack })
    })

    row.querySelector('.rr-add').addEventListener('click', (e) => {
      e.stopPropagation()
      startCreateShelf(rack.id, section)
    })

    const shelfList = document.createElement('div')
    shelfList.className = 'sl'
    shelfList.id = `sl-${rack.id}`

    section.appendChild(row)
    section.appendChild(shelfList)
    body.appendChild(section)
  })

  // Re-open the currently selected rack
  if (state.currentRackId) {
    const row = body.querySelector(`[data-rack-id="${state.currentRackId}"] .rr`)
    if (row) toggleRackRow(row, state.currentRackId, true)
  }
}

function toggleRackRow(row, rackId, forceOpen = false) {
  const arr      = row.querySelector('.rr-arr')
  const shelfList = document.getElementById(`sl-${rackId}`)
  if (!shelfList) return
  const isOpen   = row.classList.contains('open') && !forceOpen
  row.classList.toggle('open', !isOpen)
  arr?.classList.toggle('open', !isOpen)
  shelfList.classList.toggle('open', !isOpen)
  if (!isOpen) {
    state.currentRackId = rackId
    S.emit(MSG.CFG_SAVE, { last_rack_id: rackId })
    // Direct render from already fetched tree
    const rack = state.racks.find(r => r.id === rackId)
    if (rack) renderShelfList(rack.shelves, rackId)
  }
}

// ── Render shelf rows inside a rack ────────────────────────────────────────
function renderShelfList(shelves, rackId) {
  const list = document.getElementById(`sl-${rackId}`)
  if (!list) return
  list.innerHTML = ''

  shelves.forEach(shelf => {
    const row = document.createElement('div')
    row.className = 'sr'
    row.dataset.shelfId = shelf.id

    const isShared = shelf.visibility === 'shared'
    row.innerHTML = `
      <svg class="sr-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
      <span class="sr-name">${shelf.name}</span>
      ${isShared ? `
        <button class="tri tri-p" title="Push new version" data-shelf-id="${shelf.id}">
          <svg viewBox="0 0 24 24" fill="currentColor"><polygon points="12 4 20 18 4 18"/></svg>
        </button>
      ` : ''}
      <span class="sr-ver">${isShared ? `v${shelf.version}` : ''}</span>
    `

    row.addEventListener('click', (e) => {
      if (e.target.closest('.tri-p')) return
      selectShelf(shelf, row)
    })

    row.addEventListener('contextmenu', (e) => {
      e.preventDefault()
      openPropModal({ mode: 'edit_shelf', shelf })
    })

    const pushBtn = row.querySelector('.tri-p')
    if (pushBtn) {
      pushBtn.addEventListener('click', (e) => {
        e.stopPropagation()
        // showPushConfirm(shelf)
      })
    }

    list.appendChild(row)
  })
}

function selectShelf(shelf, rowEl) {
  document.querySelectorAll('.sr').forEach(r => r.classList.remove('on'))
  rowEl?.classList.add('on')
  state.currentShelfId = shelf.id
  S.emit(MSG.CFG_SAVE, { last_shelf_id: shelf.id })
  document.getElementById('sb2-title').textContent = shelf.name
  document.getElementById('bc1').textContent = shelf.name
  document.getElementById('bc2').textContent = ''
  
  // Direct render pages from the already fetched shelf tree
  renderPageList(shelf.pages)
  
  document.getElementById('sb2').classList.add('open')
  document.getElementById('stinfo').textContent = `${shelf.name}`
}

// ── Shelf creation ──────────────────────────────────────────────────────────
function startCreateRack() {
  const inp = document.getElementById('rack-inp')
  if (inp) { inp.style.display = 'block'; inp.focus() }
}

function startCreateShelf(rackId, sectionEl) {
  openPropModal({ mode: 'create_shelf', rackId })
}

// ═══════════════════════════════════════════════════════════════════════════
// LIBRARY PANEL (Shared to Others / Shared to Me)
// ═══════════════════════════════════════════════════════════════════════════
function initLibrary() {

  S.on(MSG.DB_SHELVES, (shelves) => {
    const sharedOut = shelves.filter(s => s.visibility === 'shared')
    state.sharedShelves = sharedOut
    renderLibrarySharedOut(sharedOut)
  })

  S.on(MSG.SYNC_PULL_DONE, ({ shelf_id, version }) => {
    const badge = document.querySelector(`#lib-shared-in [data-shelf-id="${shelf_id}"] .sr-ver`)
    if (badge) badge.textContent = `v${version}`
  })

  // Push triangle in Library > Shared to Others
  document.addEventListener('click', (e) => {
    const tri = e.target.closest('#lib-shared-out .tri-p')
    if (!tri) return
    const shelf_id = tri.dataset.shelfId
    const shelf    = state.shelves.find(s => s.id === shelf_id)
    if (shelf) showPushConfirm(shelf)
  })

  // Pull triangle in Library > Shared to Me
  document.addEventListener('click', (e) => {
    const tri = e.target.closest('#lib-shared-in .tri-d')
    if (!tri) return
    const shelf_id = tri.dataset.shelfId
    const peer_id  = tri.dataset.peerId
    showPullConfirm(shelf_id, peer_id)
  })
}

function renderLibrarySharedOut(shelves) {
  const list = document.getElementById('sl-out')
  if (!list) return
  list.innerHTML = ''
  shelves.forEach(shelf => {
    const row = document.createElement('div')
    row.className = 'sr on'
    row.dataset.shelfId = shelf.id
    row.innerHTML = `
      <svg class="sr-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
      <span class="sr-name">${shelf.name}</span>
      <button class="tri tri-p" data-shelf-id="${shelf.id}" title="Push new version">
        <svg viewBox="0 0 24 24" fill="currentColor"><polygon points="12 4 20 18 4 18"/></svg>
      </button>
      <span class="sr-ver">v${shelf.version}</span>
    `
    row.addEventListener('click', (e) => {
      if (e.target.closest('.tri-p')) return
      selectShelf(shelf, row)
    })
    list.appendChild(row)
  })
}

// ═══════════════════════════════════════════════════════════════════════════
// PAGE LIST (Sidebar 2)
// ═══════════════════════════════════════════════════════════════════════════
function initEditor() {

  window.pageRenderer = new PageRenderer()

  const createPageBtn = document.getElementById('page-create-btn')
  if (createPageBtn) {
    createPageBtn.addEventListener('click', () => {
      if (!state.currentShelfId) return showToast('Select a shelf first', 'error')
      window.structra.dispatch('workspace/page/create', { shelf_id: state.currentShelfId, title: 'Untitled' })
    })
  }

  S.on('page:created', ({ page_id }) => {
    state.currentPageId = page_id
    S.emit(MSG.CFG_SAVE, { last_page_id: page_id })
  })

  // Receive loaded page tree → render block editor
  S.on(MSG.DOC_LOADED, ({ page_id, tree, page, shelfDir }) => {
    state.currentPageId = page_id
    state.currentTree   = tree
    state.currentShelfDir = shelfDir // Save for asset uploads
    renderBlockTree(tree)

    // Handle cover image
    const coverDiv = document.getElementById('page-cover')
    if (coverDiv && page) {
      if (page.cover_ref && shelfDir) {
        const src = `file://${shelfDir}/${page.cover_ref}`.replace(/\\/g, '/')
        coverDiv.style.backgroundImage = `url("${src}")`
        coverDiv.style.backgroundSize = 'cover'
        coverDiv.style.backgroundPosition = 'center'
      } else {
        coverDiv.style.backgroundImage = 'none'
      }
    }

    // Handle page icon
    const piconDiv = document.querySelector('.picon')
    if (piconDiv && page) {
      piconDiv.textContent = page.icon_emoji || '📄'
    }
  })

  S.on(MSG.DOC_SAVED, () => {
    // Visual feedback: "Saved" flash in status bar
    const info = document.getElementById('stinfo')
    if (info) {
      const prev = info.textContent
      info.textContent = prev + ' · Saved'
      setTimeout(() => info.textContent = prev, 1200)
    }
  })

  // Add page button
  document.querySelector('.sb2h .sbb')?.addEventListener('click', () => {
    if (state.currentShelfId) {
      // Optimistic UI dispatch
      window.structra.dispatch('workspace/page/create', { shelf_id: state.currentShelfId, title: 'Untitled' })
    }
  })

  // Page title edit
  const ptitle = document.getElementById('ptitle')
  if (ptitle) {
    let _ptitleTimer = null
    ptitle.addEventListener('input', () => {
      clearTimeout(_ptitleTimer)
      _ptitleTimer = setTimeout(() => {
        if (state.currentPageId) {
          // Optimistic UI dispatch
          window.structra.dispatch('page/block/update_title', { page_id: state.currentPageId, title: ptitle.value })
        }
      }, 200)
    })
  }

  // Change cover button
  const covBtn = document.querySelector('.cov-chg')
  if (covBtn) {
    covBtn.addEventListener('click', async () => {
      if (!state.currentShelfId || !state.currentPageId || !window.electronAPI) return
      try {
        const file = await window.electronAPI.openFile({
          filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }]
        })
        if (file) {
          // Upload asset
          window.structra.dispatch('workspace/asset/upload', {
            shelf_id: state.currentShelfId,
            file_path: file,
            type: 'image'
          })
          // We also need to listen for asset:uploaded to update cover_ref, but since we dispatch:
          // Actually, we can listen to asset:uploaded in initEditor
        }
      } catch (err) {
        console.error(err)
      }
    })
  }

  S.on('asset:uploaded', (res) => {
    if (state.currentPageId && res.dest_path.startsWith('images/')) {
      window.structra.dispatch('page/block/update_cover', {
        page_id: state.currentPageId,
        cover_ref: res.dest_path
      })
      // Update UI cover image
      const coverDiv = document.getElementById('page-cover')
      if (coverDiv && state.currentShelfDir) {
        const src = `file://${state.currentShelfDir}/${res.dest_path}`.replace(/\\/g, '/')
        coverDiv.style.backgroundImage = `url("${src}")`
        coverDiv.style.backgroundSize = 'cover'
        coverDiv.style.backgroundPosition = 'center'
      }
    }
  })
}

function renderPageList(pages) {
  const body = document.getElementById('sb2-body')
  if (!body) return
  body.innerHTML = ''
  pages.forEach(page => {
    const row = document.createElement('div')
    row.className = 'pr'
    row.dataset.pageId = page.id
    row.innerHTML = `
      <span class="pr-ico" style="margin-right:6px">${page.icon_emoji || '📄'}</span>
      ${page.title}
    `
    row.addEventListener('click', () => {
      document.querySelectorAll('.pr').forEach(r => r.classList.remove('on'))
      row.classList.add('on')
      state.currentPageId = page.id
      S.emit(MSG.CFG_SAVE, { last_page_id: page.id })
      document.getElementById('bc2').textContent = page.title
      document.getElementById('ptitle').value = page.title
      
      // Dispatch load to command-station
      window.structra.dispatch('page/load', { page_id: page.id, file_path: page.file_path })
    })
    body.appendChild(row)
  })
}

// ── Block tree renderer (Moved to page-renderer.js) ─────────────────────────
function renderBlockTree(tree) {
  if (window.pageRenderer) {
    window.pageRenderer.renderFullTree(state.currentPageId, tree)
  }
}

function _placeholder(type) {
  const map = { h1: 'Heading 1', h2: 'Heading 2', h3: 'Heading 3',
    text: 'Type something…', bullet_item: 'List item',
    formula_static: 'Formula…', callout: 'Callout text…', toggle: 'Toggle label…' }
  return map[type] || ''
}

// ═══════════════════════════════════════════════════════════════════════════
// PEERS PANEL
// ═══════════════════════════════════════════════════════════════════════════
function initPeers() {

  // Saved peers from DB
  S.on(MSG.DB_PEERS, (peers) => {
    renderKnownPeers(peers)
  })

  // Live discovery — local WiFi
  S.on(MSG.NET_LOCAL_PEER_FOUND, ({ peer_id, name }) => {
    state.peers[peer_id] = { peer_id, name, mode: 'local', online: true }
    appendDiscoveredPeer({ peer_id, name, mode: 'local' })
  })
  S.on(MSG.NET_LOCAL_PEER_GONE, ({ peer_id }) => {
    delete state.peers[peer_id]
    document.querySelector(`[data-peer-id="${peer_id}"]`)?.remove()
  })

  // Live discovery — global internet
  S.on(MSG.NET_GLOBAL_PEER_ONLINE, ({ peer_id, name }) => {
    state.peers[peer_id] = { peer_id, name, mode: 'global', online: true }
    appendDiscoveredPeer({ peer_id, name, mode: 'global' })
  })
  S.on(MSG.NET_GLOBAL_PEER_OFFLINE, ({ peer_id }) => {
    if (state.peers[peer_id]) state.peers[peer_id].online = false
    const card = document.querySelector(`[data-peer-id="${peer_id}"]`)
    if (card) card.querySelector('.sdot')?.classList.replace('on', 'off')
  })

  // Manual add form
  document.querySelector('.apf .ba')?.addEventListener('click', () => {
    const nameInp = document.querySelector('#peers-name')
    const ipInp   = document.querySelector('#peers-ip')
    const portInp = document.querySelector('#peers-port')
    if (!ipInp?.value) return showToast('Enter an IP address', 'error')
    // Trigger connection attempt — network module handles it
    // peer_id will come back via NET_PEER_CONNECTED
    showToast(`Connecting to ${ipInp.value}…`, 'info')
  })

  // Scan button
  document.querySelector('.scan-btn')?.addEventListener('click', () => {
    showToast('Scanning network…', 'info')
    // Network module broadcasts on interval; this just shows feedback
  })
}

function appendDiscoveredPeer({ peer_id, name, mode }) {
  const container = document.querySelector('.discovered-peers') || document.querySelector('.fpanel')
  if (!container) return
  if (document.querySelector(`[data-peer-id="${peer_id}"]`)) return // already shown

  const card = document.createElement('div')
  card.className = 'pcard'
  card.dataset.peerId = peer_id
  card.innerHTML = `
    <div class="pav">${name[0].toUpperCase()}</div>
    <div class="pinf">
      <div class="pname">${name}</div>
      <div class="pip">${mode === 'local' ? '🛜 Local network' : '🌐 Internet'}</div>
    </div>
    <div class="sdot on"></div>
    <button class="pact" data-peer-id="${peer_id}" data-name="${name}">Save peer</button>
  `
  card.querySelector('.pact').addEventListener('click', function() {
    S.emit(MSG.DB_SAVE_PEER, { peer_id, name, source: mode })
    this.textContent = 'Saved'
    this.className   = 'pact saved'
  })
  container.insertBefore(card, container.querySelector('.apf'))
}

function renderKnownPeers(peers) {
  const list = document.querySelector('.known-peers-list')
  if (!list) return
  list.innerHTML = ''
  peers.forEach(peer => {
    const card = document.createElement('div')
    card.className = 'pcard'
    card.dataset.peerId = peer.id
    card.innerHTML = `
      <div class="pav">${peer.name[0].toUpperCase()}</div>
      <div class="pinf">
        <div class="pname">${peer.name}</div>
        <div class="pip">${peer.source === 'local' ? '🛜 Local' : '🌐 Global'}</div>
        <div class="pseen">Last seen: ${peer.last_seen ? new Date(peer.last_seen).toLocaleString() : 'Never'}</div>
      </div>
      <span style="font-size:10px;font-family:var(--mono);color:var(--t4)">${peer.id}</span>
    `
    list.appendChild(card)
  })
}

// ═══════════════════════════════════════════════════════════════════════════
// CONNECT PANEL
// ═══════════════════════════════════════════════════════════════════════════
function initConnect() {

  // Receive access list for selected shelf
  S.on(MSG.ACCESS_LIST_RESULT, ({ shelf_id, peers, version }) => {
    if (shelf_id !== state.connectedShelf) return
    renderAccessList(peers, version)
  })

  S.on(MSG.ACCESS_PEER_ADDED,   () => { if (state.connectedShelf) S.emit(MSG.ACCESS_LIST, { shelf_id: state.connectedShelf }) })
  S.on(MSG.ACCESS_PEER_REMOVED, () => { if (state.connectedShelf) S.emit(MSG.ACCESS_LIST, { shelf_id: state.connectedShelf }) })

  // Shelf selected in Connect sidebar
  document.querySelectorAll('.csi').forEach(item => {
    item.addEventListener('click', function() {
      document.querySelectorAll('.csi').forEach(i => i.classList.remove('on'))
      this.classList.add('on')
      const shelfId = this.dataset.shelfId
      state.connectedShelf = shelfId
      S.emit(MSG.ACCESS_LIST, { shelf_id: shelfId })
      const shelfName = this.textContent.trim().split('\n')[0]
      document.getElementById('conn-shelf-name').textContent = shelfName
    })
  })

  // Add peer button
  document.querySelector('.aabtn')?.addEventListener('click', () => {
    const inp    = document.querySelector('.aainp')
    const peerId = inp?.value.trim()
    if (!peerId || !state.connectedShelf) return
    S.emit(MSG.ACCESS_ADD_PEER, { shelf_id: state.connectedShelf, peer_id: peerId })
    if (inp) inp.value = ''
  })

  // Push button in Connect detail
  document.querySelector('.pbtn')?.addEventListener('click', () => {
    if (state.connectedShelf) {
      const shelf = state.shelves.find(s => s.id === state.connectedShelf)
      if (shelf) showPushConfirm(shelf)
    }
  })

  // Push done → update version badge
  S.on(MSG.SYNC_PUSH_DONE, ({ shelf_id, version }) => {
    const badge = document.querySelector('.vbadge')
    if (badge) badge.textContent = `v ${version}`
  })
}

function renderAccessList(peerIds, version) {
  const tbody = document.querySelector('#conn-detail .aro')?.parentElement
  if (!tbody) return
  // Remove existing rows (keep header)
  document.querySelectorAll('#conn-detail .aro').forEach(r => r.remove())

  const addRow = document.querySelector('.aarow')
  peerIds.forEach(peer_id => {
    const peer   = state.peers[peer_id]
    const name   = peer?.name || peer_id
    const online = peer?.online ? 'on' : 'off'
    const row    = document.createElement('div')
    row.className = 'aro'
    row.innerHTML = `
      <span class="arid" title="${peer_id}">${peer_id}</span>
      <span class="arn">${name}</span>
      <span class="arst"><div class="sdot ${online}"></div>${online === 'on' ? 'Online' : 'Offline'}</span>
      <button class="arrm" data-peer-id="${peer_id}">×</button>
    `
    row.querySelector('.arrm').addEventListener('click', function() {
      S.emit(MSG.ACCESS_REMOVE_PEER, {
        shelf_id: state.connectedShelf,
        peer_id:  this.dataset.peerId,
      })
    })
    if (addRow) tbody.insertBefore(row, addRow)
    else tbody.appendChild(row)
  })
}

// ═══════════════════════════════════════════════════════════════════════════
// USERS PANEL
// ═══════════════════════════════════════════════════════════════════════════
function initUsers() {

  S.on(MSG.DB_USERS, (users) => {
    renderUserList(users)
  })

  S.on(MSG.DB_USER_CREATED, (user) => {
    S.emit(MSG.DB_LIST_USERS)
    showToast(`User "${user.name}" created`, 'success')
  })
}

function renderUserList(users) {
  const body = document.querySelector('#s1-users .sb1b')
  if (!body) return
  // Keep the + button header row, rebuild items
  const addBtn = body.querySelector('.sbb')
  body.innerHTML = ''
  users.forEach(user => {
    const item = document.createElement('div')
    item.className = 'usi'
    item.dataset.userId = user.id
    item.innerHTML = `
      <div class="uavsm">${user.name[0].toUpperCase()}</div>
      ${user.name}
      <span class="ubdg ${user.status}">${user.status}</span>
    `
    item.addEventListener('click', () => {
      document.querySelectorAll('.usi').forEach(i => i.classList.remove('on'))
      item.classList.add('on')
      loadUserDetail(user)
    })
    body.appendChild(item)
  })
}

function loadUserDetail(user) {
  const udName = document.querySelector('.udname')
  if (udName) udName.textContent = user.name
  
  const udId = document.querySelector('.udid code')
  if (udId) udId.textContent = user.id
  
  const udStatus = document.querySelector('.ud-status')
  if (udStatus) {
    udStatus.classList.remove('active','invited')
    udStatus.classList.add(user.status)
    udStatus.textContent = user.status
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// SETTINGS PANEL
// ═══════════════════════════════════════════════════════════════════════════
function initSettings() {

  S.on(MSG.CFG_LOADED, (cfg) => {
    const workspaceInp = document.querySelector('#settings-workspace')
    const portInp      = document.querySelector('#settings-port')
    if (workspaceInp) workspaceInp.value = cfg.workspace || ''
    if (portInp)      portInp.value      = cfg.port     || 45678

    const udpTog = document.getElementById('udp-toggle')
    if (udpTog) udpTog.classList.toggle('on', cfg.udp_discovery !== false)
  })

  // Light mode toggle (from Settings panel)
  document.getElementById('light-tog')?.addEventListener('click', function() {
    this.classList.toggle('on')
    const on = this.classList.contains('on')
    document.body.classList.toggle('light', on)
    state.lightMode = on
    S.emit(MSG.CFG_SAVE, { light_mode: on })
  })

  // Network mode select
  document.querySelectorAll('[name="net-mode"]').forEach(radio => {
    radio.addEventListener('change', () => {
      S.emit(MSG.CFG_SAVE, { network_mode: radio.value })
    })
  })
}

// ═══════════════════════════════════════════════════════════════════════════
// CROW AI CHATBAR
// ═══════════════════════════════════════════════════════════════════════════
function initCROW() {

  S.on(MSG.AI_THINKING, () => {
    const inp = document.getElementById('crow-inp')
    if (inp) inp.placeholder = 'CROW is thinking…'
  })

  S.on(MSG.AI_TOOL_CALL, ({ tool }) => {
    const inp = document.getElementById('crow-inp')
    if (inp) inp.placeholder = `Using ${tool}…`
  })

  S.on(MSG.AI_RESPONSE, ({ text }) => {
    const inp = document.getElementById('crow-inp')
    if (inp) inp.placeholder = 'Ask anything about this page…'
    showCROWResponse(text)
    // Re-render block tree since AI may have modified it
    if (state.currentPageId) S.emit(MSG.DOC_LOAD, { page_id: state.currentPageId })
  })

  S.on(MSG.AI_ERROR, ({ reason }) => {
    const inp = document.getElementById('crow-inp')
    if (inp) inp.placeholder = 'Ask anything about this page…'
    showToast(`CROW: ${reason}`, 'error')
  })
}

function sendCROWQuery(prompt) {
  if (!prompt.trim()) return
  S.emit(MSG.AI_QUERY, {
    prompt,
    page_id: state.currentPageId,
    tree:    state.currentTree,
  })
}

function showCROWResponse(text) {
  const toast = document.createElement('div')
  toast.style.cssText = `
    position:fixed;bottom:80px;left:50%;transform:translateX(-50%);
    background:var(--s2);border:1px solid var(--b2);color:var(--t1);
    font-size:12px;padding:10px 16px;border-radius:8px;z-index:800;
    box-shadow:0 8px 24px rgba(0,0,0,.4);max-width:500px;line-height:1.5;
  `
  toast.textContent = text
  document.body.appendChild(toast)
  setTimeout(() => toast.remove(), 5000)
}

function collapseCrow() {
  state.crowExpanded = false
  const crow = document.getElementById('crow')
  if (!crow) return
  crow.classList.remove('expanded')
  crow.style.width = ''
  crow.style.left  = ''
  crow.style.right = '18px'
  const inp = document.getElementById('crow-inp')
  if (inp) inp.value = ''
}

// ═══════════════════════════════════════════════════════════════════════════
// PUSH / PULL CONFIRMATION
// ═══════════════════════════════════════════════════════════════════════════
function showPushConfirm(shelf) {
  const nextVer = (shelf.version || 0) + 1
  document.getElementById('pop-t').textContent  = `Push "${shelf.name}" → v${nextVer}`
  document.getElementById('pop-b').textContent  = 'Announces a new version. Peers pull when ready. No files transfer until they pull.'
  document.getElementById('pop-i').innerHTML    = `Shelf: <span>${shelf.name}</span>\nVersion: <span>v${shelf.version}</span> → <span>v${nextVer}</span>`
  document.getElementById('pop-ok').className   = 'pok'
  document.getElementById('pop-ok').textContent = `Push v${nextVer}`
  document.getElementById('pop-ok').onclick = () => {
    S.emit(MSG.SYNC_PUSH, { shelf_id: shelf.id })
    closeOverlay()
  }
  document.getElementById('ov').classList.add('show')
}

function showPullConfirm(shelf_id, peer_id) {
  const shelf  = state.shelves.find(s => s.id === shelf_id) || {}
  const peer   = state.peers[peer_id] || {}
  document.getElementById('pop-t').textContent  = `Pull "${shelf.name || shelf_id}"`
  document.getElementById('pop-b').textContent  = 'Downloads the latest version. Only changed files are transferred.'
  document.getElementById('pop-i').innerHTML    = `Shelf: <span>${shelf.name || shelf_id}</span>\nLocal: <span>v${shelf.version || '?'}</span>\nFrom: <span>${peer.name || peer_id}</span>`
  document.getElementById('pop-ok').className   = 'pok pull'
  document.getElementById('pop-ok').textContent = 'Pull latest'
  document.getElementById('pop-ok').onclick = () => {
    S.emit(MSG.SYNC_PULL, { shelf_id, peer_id })
    closeOverlay()
  }
  document.getElementById('ov').classList.add('show')
}

function closeOverlay() {
  document.getElementById('ov')?.classList.remove('show')
}

// ── Sync progress ────────────────────────────────────────────────────────
S.on(MSG.SYNC_PULL_PROGRESS, ({ pct, file }) => {
  showToast(`Pulling… ${pct}% — ${file}`, 'info')
})

// ═══════════════════════════════════════════════════════════════════════════
// TAG PALETTE
// ═══════════════════════════════════════════════════════════════════════════
let _tagTargetNodeId = null

function openTagPalette(node_id) {
  _tagTargetNodeId = node_id
  const pal = document.getElementById('tagpal')
  if (pal) pal.classList.add('on')
  document.getElementById('tp-inp')?.focus()
}

document.getElementById('tp-inp')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const val = e.target.value.trim().toLowerCase().replace(/\s+/g, '-')
    if (val && _tagTargetNodeId && state.currentPageId) {
      S.emit(MSG.DOC_ADD_TAG, { page_id: state.currentPageId, node_id: _tagTargetNodeId, tag: val })
      e.target.value = ''
    }
  }
  if (e.key === 'Escape') document.getElementById('tagpal')?.classList.remove('on')
})

document.querySelector('.tp-add')?.addEventListener('click', () => {
  const val = document.getElementById('tp-inp')?.value.trim().toLowerCase().replace(/\s+/g, '-')
  if (val && _tagTargetNodeId && state.currentPageId) {
    S.emit(MSG.DOC_ADD_TAG, { page_id: state.currentPageId, node_id: _tagTargetNodeId, tag: val })
    document.getElementById('tp-inp').value = ''
  }
})

document.querySelectorAll('.tp-sugg').forEach(s => {
  s.addEventListener('click', () => {
    const tag = s.textContent.trim().replace('◈', '').trim()
    if (tag && _tagTargetNodeId && state.currentPageId) {
      S.emit(MSG.DOC_ADD_TAG, { page_id: state.currentPageId, node_id: _tagTargetNodeId, tag })
    }
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// TOAST NOTIFICATIONS
// ═══════════════════════════════════════════════════════════════════════════
function initToasts() {
  S.on(MSG.UI_TOAST, ({ message, type }) => showToast(message, type))
}

function showToast(message, type = 'info') {
  const colors = { success: '#1D9E75', error: '#D85A30', info: 'var(--a)' }
  const toast  = document.createElement('div')
  toast.style.cssText = `
    position:fixed;bottom:40px;left:50%;transform:translateX(-50%);
    background:var(--s3);border:1px solid var(--b2);color:var(--t1);
    font-size:12px;padding:8px 16px;border-radius:7px;z-index:800;
    box-shadow:0 8px 24px rgba(0,0,0,.4);
    border-left:3px solid ${colors[type] || colors.info};
  `
  toast.textContent = message
  document.body.appendChild(toast)
  setTimeout(() => toast.remove(), 2500)
}

// ═══════════════════════════════════════════════════════════════════════════
// BOOT
// ═══════════════════════════════════════════════════════════════════════════
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAll)
} else {
  initAll()
}

// Export for use in inline script or as ES module
if (typeof module !== 'undefined') module.exports = { initAll, state }
let _propModalContext = null

function openPropModal(context) {
  _propModalContext = context
  const overlay = document.getElementById('prop-modal-overlay')
  if (!overlay) return
  const header = document.getElementById('prop-header')
  const nameInp = document.getElementById('prop-name')
  const typeSel = document.getElementById('prop-type')
  const typeField = document.getElementById('prop-type-field')
  const pushBtn = document.getElementById('prop-btn-push')
  const delBtn = document.getElementById('prop-btn-delete')

  nameInp.value = ''
  typeSel.value = 'private'
  typeField.style.display = 'flex'
  pushBtn.style.display = 'none'
  delBtn.style.display = 'block'

  if (context.mode === 'create_shelf') {
    header.textContent = 'Create Shelf'
    delBtn.style.display = 'none'
  } else if (context.mode === 'edit_rack') {
    header.textContent = 'Edit Rack'
    nameInp.value = context.rack.name
    typeField.style.display = 'none'
  } else if (context.mode === 'edit_shelf') {
    header.textContent = 'Edit Shelf'
    nameInp.value = context.shelf.name
    typeSel.value = context.shelf.visibility || 'private'
    if (typeSel.value === 'shared' || typeSel.value === 'admin') {
      pushBtn.style.display = 'block'
    }
  }

  overlay.style.display = 'flex'
  nameInp.focus()
}

function initPropModal() {
  const overlay = document.getElementById('prop-modal-overlay')
  if (!overlay) return
  
  const nameInp = document.getElementById('prop-name')
  const typeSel = document.getElementById('prop-type')
  const pushBtn = document.getElementById('prop-btn-push')
  const delBtn = document.getElementById('prop-btn-delete')
  const saveBtn = document.getElementById('prop-btn-save')

  typeSel.addEventListener('change', () => {
    if (typeSel.value === 'shared' || typeSel.value === 'admin') {
      pushBtn.style.display = 'block'
    } else {
      pushBtn.style.display = 'none'
    }
  })

  saveBtn.addEventListener('click', () => {
    const name = nameInp.value.trim()
    if (!name) return

    if (_propModalContext.mode === 'create_shelf') {
      state.currentRackId = _propModalContext.rackId
      S.dispatch('workspace/shelf/create', { rack_id: _propModalContext.rackId, name, type: typeSel.value })
    } else if (_propModalContext.mode === 'edit_rack') {
      S.dispatch('workspace/rack/update', { rack_id: _propModalContext.rack.id, name })
    } else if (_propModalContext.mode === 'edit_shelf') {
      S.dispatch('workspace/shelf/update', { shelf_id: _propModalContext.shelf.id, name, type: typeSel.value })
    }
    overlay.style.display = 'none'
  })

  delBtn.addEventListener('click', () => {
    if (confirm('Are you sure you want to delete this?')) {
      if (_propModalContext.mode === 'edit_rack') {
        S.emit(MSG.DB_DELETE_RACK, { rack_id: _propModalContext.rack.id })
      } else if (_propModalContext.mode === 'edit_shelf') {
        S.emit(MSG.DB_DELETE_SHELF, { shelf_id: _propModalContext.shelf.id })
      }
      overlay.style.display = 'none'
    }
  })

  pushBtn.addEventListener('click', () => {
    if (_propModalContext.mode === 'edit_shelf') {
      showPushConfirm(_propModalContext.shelf)
      overlay.style.display = 'none'
    }
  })
}

// ═══════════════════════════════════════════════════════════════════════════
// EMOJI PICKER
// ═══════════════════════════════════════════════════════════════════════════
function initEmojiPicker() {
  const picker = document.getElementById('emoji-picker')
  if (!picker) return

  const emojis = ['📁','📂','📄','📝','📚','📖','🎓','✏️','💡','🌟','🔥','✨','🚀','🎯','🎨','🎵','⚙️','🔧','🔒','🌍','🏠','🏢','💻','📱','📊','📈','📦','🎁']
  emojis.forEach(e => {
    const btn = document.createElement('button')
    btn.textContent = e
    btn.style.cssText = 'background:none;border:none;font-size:20px;cursor:pointer;padding:4px;border-radius:4px;'
    btn.onmouseover = () => btn.style.background = 'var(--s2)'
    btn.onmouseout = () => btn.style.background = 'none'
    btn.onclick = () => {
      picker.style.display = 'none'
      if (picker._targetType === 'rack') {
        window.structra.dispatch('workspace/rack/update', { rack_id: picker._targetId, icon: e })
      } else if (picker._targetType === 'shelf') {
        window.structra.dispatch('workspace/shelf/update', { shelf_id: picker._targetId, icon: e })
      } else if (picker._targetType === 'page') {
        window.structra.dispatch('page/block/update_icon', { page_id: picker._targetId, icon_emoji: e })
      }
      picker._targetType = null
      picker._targetId = null
    }
    picker.appendChild(btn)
  })

  // Global click to close picker
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#emoji-picker') && !e.target.closest('.rr-ico') && !e.target.closest('.picon')) {
      picker.style.display = 'none'
    }
  })

  // Hook rack & page icons
  document.addEventListener('click', (e) => {
    const rrico = e.target.closest('.rr-ico')
    if (rrico) {
      e.stopPropagation()
      const row = rrico.closest('.rr').parentElement
      const rackId = row.dataset.rackId
      const rect = rrico.getBoundingClientRect()
      picker.style.display = 'flex'
      picker.style.left = `${rect.left}px`
      picker.style.top = `${rect.bottom + 4}px`
      picker._targetType = 'rack'
      picker._targetId = rackId
    }

    const srico = e.target.closest('.sr-ico')
    if (srico) {
      e.stopPropagation()
      const row = srico.closest('.sr')
      const shelfId = row.dataset.shelfId
      const rect = srico.getBoundingClientRect()
      picker.style.display = 'flex'
      picker.style.left = `${rect.left}px`
      picker.style.top = `${rect.bottom + 4}px`
      picker._targetType = 'shelf'
      picker._targetId = shelfId
    }

    const picon = e.target.closest('.picon')
    if (picon) {
      e.stopPropagation()
      if (!state.currentPageId) return
      const rect = picon.getBoundingClientRect()
      picker.style.display = 'flex'
      picker.style.left = `${rect.left}px`
      picker.style.top = `${rect.bottom + 4}px`
      picker._targetType = 'page'
      picker._targetId = state.currentPageId
    }
  })
}

// ── Boot ──────────────────────────────────────────────────────────────────
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAll)
} else {
  initAll()
}
