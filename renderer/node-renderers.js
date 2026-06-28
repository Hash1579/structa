/**
 * BLOCK 16 — Node Renderers
 * File: renderer/node-renderers.js
 *
 * One render function per node type.
 * Called by renderNode() in renderer-bindings.js.
 *
 * Each function receives: node, nodeMap, depth, context
 * Returns: HTMLElement
 *
 * KaTeX is loaded via CDN in index.html.
 * Table data is fetched from shelf tables/ folder via electronAPI.
 * Window nodes render a ▶ button that triggers WINDOW_LAUNCH.
 */

// ── Constants ──────────────────────────────────────────────────────────────
const MAX_VISUAL_DEPTH = 6

// Shared drag handle + plus button HTML
function _handleHTML(nodeId) {
  return `
    <div class="bpl" data-node-id="${nodeId}" title="Add tag / command">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
        <line x1="12" y1="5" x2="12" y2="19"/>
        <line x1="5" y1="12" x2="19" y2="12"/>
      </svg>
    </div>
    <div class="bh" draggable="true" data-node-id="${nodeId}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
        <circle cx="9" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="19" r="1"/>
        <circle cx="15" cy="5" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="19" r="1"/>
      </svg>
    </div>
  `
}

// ── HEADING renderers ──────────────────────────────────────────────────────
function renderH1(node, _map, depth, ctx) {
  const el = document.createElement('div')
  el.className = `blk nh1 ${_depthClass(depth)}`
  el.dataset.nodeId = node.id
  el.innerHTML = `
    ${_handleHTML(node.id)}
    <div class="bco" contenteditable="true"
         data-ph="Heading 1" data-node-id="${node.id}"
         data-page-id="${ctx.pageId}">${_esc(node.content)}</div>
  `
  _wireEdit(el, node, ctx)
  return el
}

function renderH2(node, _map, depth, ctx) {
  const el = document.createElement('div')
  el.className = `blk nh2 ${_depthClass(depth)}`
  el.dataset.nodeId = node.id
  el.innerHTML = `
    ${_handleHTML(node.id)}
    <div class="bco" contenteditable="true"
         data-ph="Heading 2" data-node-id="${node.id}"
         data-page-id="${ctx.pageId}">${_esc(node.content)}</div>
  `
  _wireEdit(el, node, ctx)
  return el
}

function renderH3(node, _map, depth, ctx) {
  const el = document.createElement('div')
  el.className = `blk nh3 ${_depthClass(depth)}`
  el.dataset.nodeId = node.id
  el.innerHTML = `
    ${_handleHTML(node.id)}
    <div class="bco" contenteditable="true"
         data-ph="Heading 3" data-node-id="${node.id}"
         data-page-id="${ctx.pageId}">${_esc(node.content)}</div>
  `
  _wireEdit(el, node, ctx)
  return el
}

// ── TEXT renderer ──────────────────────────────────────────────────────────
function renderText(node, _map, depth, ctx) {
  const el = document.createElement('div')
  el.className = `blk ntx ${_depthClass(depth)}`
  el.dataset.nodeId = node.id
  el.innerHTML = `
    ${_handleHTML(node.id)}
    <div class="bco" contenteditable="true"
         data-ph="Type something… (/ for commands)"
         data-node-id="${node.id}"
         data-page-id="${ctx.pageId}">${_esc(node.content)}</div>
  `
  _wireEdit(el, node, ctx)
  _wireSlash(el, ctx)
  return el
}

// ── BULLET / NUMBER renderers ──────────────────────────────────────────────
function renderBulletItem(node, _map, depth, ctx) {
  const el = document.createElement('div')
  el.className = `blk nbul ${_depthClass(depth)}`
  el.dataset.nodeId = node.id
  el.innerHTML = `
    ${_handleHTML(node.id)}
    <div class="bco" contenteditable="true"
         data-ph="List item" data-node-id="${node.id}"
         data-page-id="${ctx.pageId}">${_esc(node.content)}</div>
  `
  _wireEdit(el, node, ctx)
  return el
}

function renderNumberItem(node, _map, depth, ctx) {
  const el = document.createElement('div')
  el.className = `blk nnum ${_depthClass(depth)}`
  el.dataset.nodeId = node.id
  el.innerHTML = `
    ${_handleHTML(node.id)}
    <div class="bco" contenteditable="true"
         data-ph="List item" data-node-id="${node.id}"
         data-page-id="${ctx.pageId}">${_esc(node.content)}</div>
  `
  _wireEdit(el, node, ctx)
  return el
}

// ── TOGGLE renderer ────────────────────────────────────────────────────────
function renderToggle(node, nodeMap, depth, ctx) {
  const wrap = document.createElement('div')
  wrap.className = `blk-toggle-wrap ${_depthClass(depth)}`
  wrap.dataset.nodeId = node.id

  const row = document.createElement('div')
  row.className = 'blk ntog'
  row.dataset.nodeId = node.id
  row.innerHTML = `
    ${_handleHTML(node.id)}
    <div class="bco" style="display:flex;align-items:flex-start;gap:7px;cursor:pointer;user-select:none">
      <svg class="tarr ${node.collapsed ? '' : 'o'}"
           viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <polyline points="9 18 15 12 9 6"/>
      </svg>
      <span contenteditable="true"
            data-ph="Toggle label…" data-node-id="${node.id}"
            data-page-id="${ctx.pageId}">${_esc(node.content)}</span>
    </div>
  `

  // Children container
  const children = document.createElement('div')
  children.className = 'tch'
  children.style.display = node.collapsed ? 'none' : ''

  if (node.children?.length) {
    node.children.forEach(childId => {
      const child = nodeMap[childId]
      if (child) children.appendChild(renderNode(child, nodeMap, depth + 1, ctx))
    })
  }

  // Toggle click
  row.querySelector('.bco').addEventListener('click', () => {
    const arr  = row.querySelector('.tarr')
    const open = children.style.display === 'none'
    children.style.display = open ? '' : 'none'
    arr?.classList.toggle('o', open)
    if (window.structra) {
      window.structra.emit(window.structra.MSG.DOC_TOGGLE_NODE, {
        page_id: ctx.pageId, node_id: node.id,
      })
    }
  })

  // Edit label
  const label = row.querySelector('[contenteditable]')
  if (label) _wireEdit({ querySelector: sel => label.matches(sel) ? label : null }, node, ctx, label)

  wrap.appendChild(row)
  wrap.appendChild(children)
  return wrap
}

// ── CALLOUT renderer ───────────────────────────────────────────────────────
function renderCallout(node, _map, depth, ctx) {
  const el = document.createElement('div')
  el.className = `blk ncal ${_depthClass(depth)}`
  el.dataset.nodeId = node.id
  el.innerHTML = `
    ${_handleHTML(node.id)}
    <div class="bco">
      <span class="cal-icon">💡</span>
      <span contenteditable="true"
            data-ph="Callout text…" data-node-id="${node.id}"
            data-page-id="${ctx.pageId}">${_esc(node.content)}</span>
    </div>
  `
  const span = el.querySelector('[contenteditable]')
  if (span) _wireEditEl(span, node, ctx)
  return el
}

// ── DIVIDER renderer ───────────────────────────────────────────────────────
function renderDivider(node, _map, depth, _ctx) {
  const el = document.createElement('div')
  el.className = `divb ${_depthClass(depth)}`
  el.dataset.nodeId = node.id
  el.innerHTML = `${_handleHTML(node.id)}<div class="dln"></div>`
  return el
}

// ── FORMULA (KaTeX) renderer ───────────────────────────────────────────────
function renderFormula(node, _map, depth, ctx) {
  const el = document.createElement('div')
  el.className = `blk nfml ${_depthClass(depth)}`
  el.dataset.nodeId = node.id

  const latex  = node.content || ''
  let rendered = latex

  if (window.katex && latex) {
    try {
      rendered = window.katex.renderToString(latex, {
        throwOnError: false,
        displayMode:  true,
        errorColor:   '#E05252',
      })
    } catch (e) {
      rendered = `<span style="color:var(--err);font-size:12px">${e.message}</span>`
    }
  }

  el.innerHTML = `
    ${_handleHTML(node.id)}
    <div class="bco nfml-rendered" data-latex="${_esc(latex)}"
         title="Click to edit formula" style="cursor:pointer">
      ${rendered || `<span style="color:var(--t3);font-family:var(--mono);font-size:12px">${latex || 'Empty formula — click to edit'}</span>`}
    </div>
  `

  // Click to edit — reopens formula editor
  el.querySelector('.nfml-rendered').addEventListener('click', () => {
    if (typeof openFormulaEditor === 'function') {
      openFormulaEditor(ctx.pageId, node.id, latex)
    }
  })

  return el
}

// ── IMAGE renderer ─────────────────────────────────────────────────────────
function renderImage(node, _map, depth, ctx) {
  const el = document.createElement('div')
  el.className = `blk nimg ${_depthClass(depth)}`
  el.dataset.nodeId = node.id

  const src    = node.ref ? _resolveAsset(node.ref, ctx.shelfDir) : ''
  const caption = node.caption || ''

  el.innerHTML = `
    ${_handleHTML(node.id)}
    <div class="bco">
      ${src
        ? `<img src="${src}" alt="${_esc(caption)}"
               style="max-width:100%;border-radius:6px;display:block;margin-bottom:4px"
               loading="lazy" onerror="this.style.display='none'">`
        : `<div class="img-placeholder">🖼 Image not found: ${_esc(node.ref || '')}</div>`
      }
      ${caption
        ? `<div class="img-caption" contenteditable="true"
                data-ph="Caption…" data-node-id="${node.id}"
                data-page-id="${ctx.pageId}">${_esc(caption)}</div>`
        : `<div class="img-caption" contenteditable="true"
                data-ph="Add caption…" data-node-id="${node.id}"
                data-page-id="${ctx.pageId}"></div>`
      }
    </div>
  `
  return el
}

// ── VIDEO renderer ─────────────────────────────────────────────────────────
function renderVideo(node, _map, depth, ctx) {
  const el = document.createElement('div')
  el.className = `blk nvid ${_depthClass(depth)}`
  el.dataset.nodeId = node.id

  const src = node.ref ? _resolveAsset(node.ref, ctx.shelfDir) : ''

  el.innerHTML = `
    ${_handleHTML(node.id)}
    <div class="bco">
      ${src
        ? `<video controls style="max-width:100%;border-radius:6px;display:block;margin-bottom:4px">
             <source src="${src}">
             Your browser does not support this video format.
           </video>`
        : `<div class="img-placeholder">🎬 Video not found: ${_esc(node.ref || '')}</div>`
      }
      ${node.caption
        ? `<div class="img-caption">${_esc(node.caption)}</div>`
        : ''
      }
    </div>
  `
  return el
}

// ── TABLE renderer ─────────────────────────────────────────────────────────
function renderTable(node, _map, depth, ctx) {
  const el = document.createElement('div')
  el.className = `blk ntbl ${_depthClass(depth)}`
  el.dataset.nodeId = node.id

  // Show loading state immediately; fetch JSON async
  el.innerHTML = `
    ${_handleHTML(node.id)}
    <div class="bco">
      <div class="tbl-wrap" id="tbl-${node.id}">
        <div class="tbl-loading">Loading table…</div>
      </div>
      ${node.caption ? `<div class="img-caption">${_esc(node.caption)}</div>` : ''}
    </div>
  `

  // Async load table JSON
  const ref     = node.ref     // e.g. "tables/table-1717200000.json"
  const shelfDir = ctx.shelfDir

  if (ref && shelfDir && window.electronAPI?.readFile) {
    const fullPath = `${shelfDir}/${ref}`
    window.electronAPI.readFile(fullPath)
      .then(raw => {
        const data  = JSON.parse(raw)
        const wrap  = document.getElementById(`tbl-${node.id}`)
        if (wrap) wrap.innerHTML = _buildTableHTML(data)
      })
      .catch(() => {
        const wrap = document.getElementById(`tbl-${node.id}`)
        if (wrap) wrap.innerHTML = `<div class="tbl-loading">Table file not found</div>`
      })
  } else {
    // Fallback — try to use node.content as inline JSON
    if (node.content) {
      try {
        const data = JSON.parse(node.content)
        const wrap = document.getElementById(`tbl-${node.id}`)
        if (wrap) wrap.innerHTML = _buildTableHTML(data)
      } catch (_) {}
    }
  }

  return el
}

function _buildTableHTML(data) {
  if (!data?.headers) return '<div class="tbl-loading">Invalid table data</div>'
  let html = '<table class="tbl-render"><thead><tr>'
  data.headers.forEach(h => { html += `<th>${_esc(h)}</th>` })
  html += '</tr></thead><tbody>'
  data.rows.forEach(row => {
    html += '<tr>'
    row.forEach(cell => { html += `<td>${_esc(String(cell))}</td>` })
    html += '</tr>'
  })
  html += '</tbody></table>'
  return html
}

// ── WINDOW renderer ────────────────────────────────────────────────────────
function renderWindow(node, _map, depth, ctx) {
  const el = document.createElement('div')
  el.className = `blk nwin ${_depthClass(depth)}`
  el.dataset.nodeId = node.id

  const appName = node.content || node.ref || 'Application'
  const ref     = node.ref    // e.g. "windows/window-1234.json"

  el.innerHTML = `
    ${_handleHTML(node.id)}
    <div class="bco">
      <div class="win-panel" id="win-${node.id}">
        <div class="win-header">
          <div class="win-icon">⧉</div>
          <div class="win-name">${_esc(appName)}</div>
          <div class="win-status" id="wst-${node.id}">Not running</div>
          <button class="win-play" data-ref="${ref}" data-shelf="${ctx.shelfId}"
                  data-node="${node.id}" onclick="launchWindow(this)">
            ▶ Run
          </button>
          <button class="win-kill" data-node="${node.id}"
                  onclick="killWindow(this)" style="display:none">
            ⏹ Stop
          </button>
        </div>
        <div class="win-output-wrap" id="wout-${node.id}" style="display:none">
          <div class="win-output" id="stdout-${node.id}"></div>
        </div>
      </div>
    </div>
  `

  return el
}

// ── Window launch / kill wired globally ───────────────────────────────────
window.launchWindow = function(btn) {
  const ref     = btn.dataset.ref
  const shelfId = btn.dataset.shelf
  const nodeId  = btn.dataset.node
  if (!window.structra || !ref) return

  const statusEl = document.getElementById(`wst-${nodeId}`)
  const outWrap  = document.getElementById(`wout-${nodeId}`)
  const stdout   = document.getElementById(`stdout-${nodeId}`)

  if (statusEl) statusEl.textContent = 'Starting…'
  if (outWrap)  outWrap.style.display = ''

  btn.style.display = 'none'
  const killBtn = btn.parentElement?.querySelector('.win-kill')
  if (killBtn) killBtn.style.display = ''

  window.structra.emit(window.structra.MSG.WINDOW_LAUNCH, {
    config_ref: ref,
    shelf_id:   shelfId,
    node_id:    nodeId,
  })

  // Listen for launched
  window.structra.once(window.structra.MSG.WINDOW_LAUNCHED, ({ config_ref, pid }) => {
    if (config_ref !== ref) return
    if (statusEl) statusEl.textContent = `Running · PID ${pid}`
    if (stdout)   stdout.textContent   = ''
  })

  // Listen for error
  window.structra.once(window.structra.MSG.WINDOW_ERROR, ({ config_ref, reason }) => {
    if (config_ref !== ref) return
    if (statusEl) statusEl.textContent = `Error: ${reason}`
    if (stdout)   stdout.textContent   = `Error: ${reason}`
    btn.style.display = ''
    if (killBtn) killBtn.style.display = 'none'
  })
}

window.killWindow = function(btn) {
  const nodeId = btn.dataset.node
  const statusEl = document.getElementById(`wst-${nodeId}`)
  if (statusEl) statusEl.textContent = 'Stopped'
  btn.style.display = 'none'
  const playBtn = btn.parentElement?.querySelector('.win-play')
  if (playBtn) playBtn.style.display = ''
  if (window.structra) {
    window.structra.emit(window.structra.MSG.WINDOW_CLOSE, { node_id: nodeId })
  }
}

// ── UNIFIED renderNode dispatcher ─────────────────────────────────────────
const RENDERERS = {
  h1:           renderH1,
  h2:           renderH2,
  h3:           renderH3,
  text:         renderText,
  bullet_item:  renderBulletItem,
  number_item:  renderNumberItem,
  toggle:       renderToggle,
  callout:      renderCallout,
  divider:      renderDivider,
  formula_static: renderFormula,
  image:        renderImage,
  video:        renderVideo,
  table:        renderTable,
  window:       renderWindow,
}

function renderNode(node, nodeMap, depth, ctx) {
  if (!node) return document.createElement('div')
  const renderer = RENDERERS[node.type] || renderText
  const el       = renderer(node, nodeMap, Math.min(depth, MAX_VISUAL_DEPTH), ctx)

  // Append tags row if any tags
  if (node.tags?.length) {
    const tagRow = _buildTagRow(node, ctx)
    el.after(tagRow)
  }

  return el
}

// ── Inline styles injected once ───────────────────────────────────────────
function injectRendererStyles() {
  if (document.getElementById('nr-styles')) return
  const s = document.createElement('style')
  s.id = 'nr-styles'
  s.textContent = `
    .nnum .bco { font-size:13px;color:var(--t2);line-height:1.75;padding-left:22px;position:relative; }
    .nnum .bco::before { content:counter(list-item)'.';position:absolute;left:2px;color:var(--t3);counter-increment:list-item; }
    .nfml .bco.nfml-rendered { padding:8px 13px;background:var(--a3);border-radius:5px;border-left:2px solid var(--a2);overflow-x:auto; }
    .katex-display { margin:0 !important; }
    .nimg .bco, .nvid .bco { padding:4px 0; }
    .img-placeholder { padding:20px;background:var(--s3);border-radius:6px;font-size:12px;color:var(--t3);text-align:center;border:1px dashed var(--b2); }
    .img-caption { font-size:12px;color:var(--t3);padding:3px 4px;font-style:italic; }
    .img-caption:empty::before { content:attr(data-ph);color:var(--t4); }
    .tbl-wrap { overflow-x:auto; }
    .tbl-render { border-collapse:collapse;width:100%;font-size:12px; }
    .tbl-render th, .tbl-render td { border:1px solid var(--b2);padding:6px 10px;text-align:left; }
    .tbl-render th { background:var(--s3);color:var(--a);font-weight:500; }
    .tbl-render tr:hover td { background:rgba(255,255,255,.02); }
    .tbl-loading { padding:12px;font-size:12px;color:var(--t3);text-align:center; }
    .win-panel { background:var(--s3);border-radius:8px;border:1px solid var(--b2);overflow:hidden; }
    .win-header { display:flex;align-items:center;gap:10px;padding:9px 14px;border-bottom:1px solid var(--b1); }
    .win-icon { font-size:16px; }
    .win-name { font-size:13px;color:var(--t1);flex:1; }
    .win-status { font-size:11px;color:var(--t3);font-family:var(--mono); }
    .win-play { padding:4px 12px;border-radius:5px;border:1px solid var(--ok);background:rgba(76,175,80,.1);color:var(--ok);font-size:11px;cursor:pointer;font-family:var(--sans); }
    .win-play:hover { background:rgba(76,175,80,.2); }
    .win-kill { padding:4px 12px;border-radius:5px;border:1px solid var(--err);background:rgba(224,82,82,.1);color:var(--err);font-size:11px;cursor:pointer;font-family:var(--sans); }
    .win-output-wrap { max-height:280px;overflow-y:auto; }
    .win-output { font-family:var(--mono);font-size:11px;color:var(--t2);padding:10px 14px;line-height:1.7;white-space:pre-wrap; }
  `
  document.head.appendChild(s)
}

// ── Helpers ────────────────────────────────────────────────────────────────
function _depthClass(d) { return d > 0 ? `d${Math.min(d, MAX_VISUAL_DEPTH)}` : '' }
function _rawEsc(str)   { return String(str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;') }
function _esc(str) {
  let html = _rawEsc(str)
  html = html.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
  html = html.replace(/\*([^\*]+?)\*/g, '<i>$1</i>')
  html = html.replace(/`(.+?)`/g, '<code style="background:var(--s3);color:var(--a);padding:1px 4px;border-radius:3px;font-family:var(--mono);font-size:11px">$1</code>')
  return html
}

function _resolveAsset(ref, shelfDir) {
  if (!ref || !shelfDir) return ''
  // Electron file:// protocol for local assets
  return `file://${shelfDir}/${ref}`.replace(/\\/g, '/')
}

function _buildTagRow(node, ctx) {
  const row = document.createElement('div')
  row.className = 'btgs'
  node.tags.forEach(tag => {
    const chip = document.createElement('span')
    chip.className = 'btg'
    chip.innerHTML = `${_esc(tag)}<span class="tx" data-tag="${_esc(tag)}" data-node="${node.id}">×</span>`
    chip.querySelector('.tx').addEventListener('click', () => {
      if (window.structra) {
        window.structra.emit(window.structra.MSG.DOC_REMOVE_TAG, {
          page_id: ctx.pageId, node_id: node.id, tag,
        })
      }
    })
    row.appendChild(chip)
  })
  return row
}

// Wire contenteditable → debounced DOC_UPDATE_NODE
function _wireEdit(blockEl, node, ctx, targetEl) {
  const bco = targetEl || blockEl.querySelector('.bco[contenteditable]')
  if (!bco) return
  _wireEditEl(bco, node, ctx)
}

function _wireEditEl(el, node, ctx) {
  let timer = null

  // Markdown rendering
  el.addEventListener('focus', () => {
    if (el.innerHTML !== _rawEsc(node.content || '')) {
      el.innerHTML = _rawEsc(node.content || '')
      const range = document.createRange()
      const sel = window.getSelection()
      range.selectNodeContents(el)
      range.collapse(false) // move cursor to the end
      sel.removeAllRanges()
      sel.addRange(range)
    }
  })
  el.addEventListener('blur', () => {
    el.innerHTML = _esc(node.content || '')
  })

  el.addEventListener('input', () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      node.content = el.textContent
      if (window.structra) {
        window.structra.emit(window.structra.MSG.DOC_UPDATE_NODE, {
          page_id: ctx.pageId,
          node_id: node.id,
          content: node.content,
        })
      }
    }, 400)
  })

  el.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      const myWrapper = el.closest('.blk').classList.contains('ntog') ? el.closest('.blk-toggle-wrap') : el.closest('.blk')
      const parentContainer = myWrapper.parentElement
      const siblings = Array.from(parentContainer.children).filter(c => c.classList.contains('blk') || c.classList.contains('blk-toggle-wrap'))
      const currentIndex = siblings.indexOf(myWrapper)
      const order = currentIndex === -1 ? 9999 : currentIndex + 1
      
      let parent_id = null
      const toggleParent = parentContainer.closest('.blk-toggle-wrap')
      if (toggleParent && parentContainer.classList.contains('tch')) {
        parent_id = toggleParent.dataset.nodeId
      }

      if (window.structra) {
        window.structra.emit(window.structra.MSG.DOC_INSERT_NODE, {
          page_id:   ctx.pageId,
          node:      { type: 'text', content: '' },
          parent_id: parent_id,
          order:     order,
        })
      }
    }
    if (e.key === 'Backspace' && el.textContent === '') {
      e.preventDefault()
      const myWrapper = el.closest('.blk').classList.contains('ntog') ? el.closest('.blk-toggle-wrap') : el.closest('.blk')
      const prevBlock = myWrapper.previousElementSibling
      
      if (window.structra) {
        window.structra.emit(window.structra.MSG.DOC_DELETE_NODE, {
          page_id: ctx.pageId,
          node_id: node.id,
        })
        if (prevBlock) {
          const prevBco = prevBlock.querySelector('.bco[contenteditable="true"]')
          if (prevBco) {
            setTimeout(() => {
              prevBco.focus()
              const range = document.createRange()
              const sel = window.getSelection()
              range.selectNodeContents(prevBco)
              range.collapse(false)
              sel.removeAllRanges()
              sel.addRange(range)
            }, 10)
          }
        }
      }
    }
  })
}

// Wire slash trigger on empty blocks
function _wireSlash(blockEl, ctx) {
  const bco = blockEl.querySelector('.bco')
  if (!bco) return
  bco.addEventListener('keydown', e => {
    if (e.key === '/' && bco.textContent.trim() === '') {
      setTimeout(() => {
        if (typeof initSlashPalette !== 'undefined' && window._slashPaletteOpen !== true) {
          window._openSlash?.(bco, ctx.pageId, blockEl.dataset.nodeId, ctx.shelfId)
        }
      }, 10)
    }
  })
}

// Export
window.renderNode          = renderNode
window.injectRendererStyles = injectRendererStyles
window.RENDERERS           = RENDERERS

export { renderNode, injectRendererStyles, RENDERERS }
