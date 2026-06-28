/**
 * BLOCK 15 — Slash Command Palette
 * File: renderer/slash-palette.js
 *
 * Triggered by typing "/" in any text/empty block.
 * Shows filtered command list. On select, inserts correct node type
 * or triggers file picker for assets.
 *
 * Usage: import initSlashPalette from './slash-palette.js'
 *        initSlashPalette() — call once after DOM ready
 */

const COMMANDS = [
  // ── Headings ──────────────────────────────────────────────────────────
  { id: 'h1',      label: 'Heading 1',      icon: 'H1', desc: 'Large section title',   group: 'Structure', nodeType: 'h1' },
  { id: 'h2',      label: 'Heading 2',      icon: 'H2', desc: 'Topic heading',          group: 'Structure', nodeType: 'h2' },
  { id: 'h3',      label: 'Heading 3',      icon: 'H3', desc: 'Subtopic heading',       group: 'Structure', nodeType: 'h3' },
  // ── Text blocks ───────────────────────────────────────────────────────
  { id: 'text',    label: 'Text',           icon: '¶',  desc: 'Plain paragraph',        group: 'Content',   nodeType: 'text' },
  { id: 'bullet',  label: 'Bullet list',    icon: '•',  desc: 'Unordered list item',    group: 'Content',   nodeType: 'bullet_item' },
  { id: 'number',  label: 'Numbered list',  icon: '1.', desc: 'Ordered list item',      group: 'Content',   nodeType: 'number_item' },
  { id: 'toggle',  label: 'Toggle',         icon: '▸',  desc: 'Collapsible section',    group: 'Content',   nodeType: 'toggle' },
  { id: 'callout', label: 'Callout',        icon: '💡', desc: 'Highlighted note',       group: 'Content',   nodeType: 'callout' },
  { id: 'divider', label: 'Divider',        icon: '—',  desc: 'Horizontal rule',        group: 'Content',   nodeType: 'divider' },
  // ── Media / assets ────────────────────────────────────────────────────
  { id: 'image',   label: 'Image',          icon: '🖼',  desc: 'Upload to images/',      group: 'Assets',    action: 'upload', assetType: 'image',
    filters: [{ name: 'Images', extensions: ['png','jpg','jpeg','webp','gif','svg'] }] },
  { id: 'video',   label: 'Video',          icon: '🎬', desc: 'Upload to videos/',      group: 'Assets',    action: 'upload', assetType: 'video',
    filters: [{ name: 'Videos', extensions: ['mp4','webm','mov','avi','mkv'] }] },
  { id: 'table',   label: 'Table',          icon: '▦',  desc: 'Insert data table',      group: 'Assets',    action: 'table' },
  // ── Formulas ──────────────────────────────────────────────────────────
  { id: 'katex',   label: 'Formula (KaTeX)','icon': 'Σ', desc: 'Mathematical formula',  group: 'Math',      action: 'formula' },
  { id: 'formula', label: 'Formula',        icon: 'ƒ',  desc: 'Alias for KaTeX',        group: 'Math',      action: 'formula' },
  // ── Windows ───────────────────────────────────────────────────────────
  { id: 'window',  label: 'Window',         icon: '⧉',  desc: 'Embed an OS application',group: 'Windows',   action: 'window' },
  { id: 'matlab',  label: 'MATLAB',         icon: '🔬', desc: 'Run MATLAB, show output',group: 'Windows',   action: 'window', appPreset: 'matlab' },
  { id: 'python',  label: 'Python',         icon: '🐍', desc: 'Run Python script',      group: 'Windows',   action: 'window', appPreset: 'python' },
  { id: 'terminal',label: 'Terminal',       icon: '>_', desc: 'Embed a terminal',        group: 'Windows',   action: 'window', appPreset: 'terminal' },
]

// ── State ─────────────────────────────────────────────────────────────────
let _visible    = false
let _query      = ''
let _selected   = 0
let _filtered   = []
let _triggerEl  = null   // the contenteditable that opened the palette
let _pageId     = null
let _nodeId     = null
let _shelfId    = null

// ── Init ──────────────────────────────────────────────────────────────────
function initSlashPalette() {
  _buildDOM()
  _attachGlobalListeners()
  console.log('[SLASH] Palette ready')
}

// ── DOM ───────────────────────────────────────────────────────────────────
function _buildDOM() {
  const existing = document.getElementById('slash-palette')
  if (existing) existing.remove()

  const el = document.createElement('div')
  el.id = 'slash-palette'
  el.innerHTML = `
    <div class="sp-search">
      <span class="sp-slash">/</span>
      <input class="sp-inp" id="sp-inp" placeholder="Type a command…" autocomplete="off">
    </div>
    <div class="sp-list" id="sp-list"></div>
  `
  document.body.appendChild(el)

  // Style
  const style = document.createElement('style')
  style.textContent = `
    #slash-palette {
      position: fixed;
      z-index: 2000;
      background: var(--s2);
      border: 1px solid var(--b3);
      border-radius: 10px;
      width: 280px;
      box-shadow: 0 16px 50px rgba(0,0,0,.55);
      overflow: hidden;
      display: none;
    }
    #slash-palette.open { display: block; }
    .sp-search {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 9px 13px;
      border-bottom: 1px solid var(--b1);
    }
    .sp-slash {
      font-size: 15px;
      color: var(--a);
      font-family: var(--mono);
      flex-shrink: 0;
    }
    .sp-inp {
      flex: 1;
      background: transparent;
      border: none;
      outline: none;
      font-size: 13px;
      font-family: var(--sans);
      color: var(--t1);
    }
    .sp-inp::placeholder { color: var(--t3); }
    .sp-list {
      max-height: 280px;
      overflow-y: auto;
      padding: 4px;
      scrollbar-width: thin;
    }
    .sp-group {
      font-size: 10px;
      color: var(--t3);
      text-transform: uppercase;
      letter-spacing: .08em;
      padding: 6px 10px 3px;
    }
    .sp-item {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 7px 10px;
      border-radius: 6px;
      cursor: pointer;
      transition: background .1s;
    }
    .sp-item:hover, .sp-item.sel {
      background: var(--s4);
    }
    .sp-item.sel { background: var(--a3); }
    .sp-icon {
      width: 28px;
      height: 28px;
      border-radius: 5px;
      background: var(--s4);
      border: 1px solid var(--b1);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 12px;
      font-family: var(--mono);
      color: var(--t2);
      flex-shrink: 0;
    }
    .sp-item.sel .sp-icon { background: var(--a3); border-color: var(--a2); color: var(--a); }
    .sp-label { font-size: 13px; color: var(--t1); }
    .sp-desc  { font-size: 11px; color: var(--t3); margin-top: 1px; }
    .sp-empty { padding: 16px; text-align: center; font-size: 12px; color: var(--t3); }
  `
  document.head.appendChild(style)

  // Input handler
  document.getElementById('sp-inp').addEventListener('input', e => {
    _query    = e.target.value
    _selected = 0
    _render()
  })

  document.getElementById('sp-inp').addEventListener('keydown', e => {
    if (e.key === 'ArrowDown')  { e.preventDefault(); _selected = Math.min(_selected + 1, _filtered.length - 1); _render() }
    if (e.key === 'ArrowUp')    { e.preventDefault(); _selected = Math.max(_selected - 1, 0); _render() }
    if (e.key === 'Enter')      { e.preventDefault(); _select(_filtered[_selected]) }
    if (e.key === 'Escape')     { _close() }
  })
}

// ── Open palette at cursor position ───────────────────────────────────────
function _open(triggerEl, pageId, nodeId, shelfId) {
  _triggerEl = triggerEl
  _pageId    = pageId
  _nodeId    = nodeId
  _shelfId   = shelfId
  _query     = ''
  _selected  = 0
  _visible   = true

  // Position below the trigger element
  const rect  = triggerEl.getBoundingClientRect()
  const pal   = document.getElementById('slash-palette')
  const top   = Math.min(rect.bottom + 6, window.innerHeight - 300)
  const left  = Math.min(rect.left, window.innerWidth - 300)

  pal.style.top  = top  + 'px'
  pal.style.left = left + 'px'
  pal.classList.add('open')

  const inp = document.getElementById('sp-inp')
  inp.value = ''
  inp.focus()

  _render()
}

// ── Expose global hook for Page Renderer ──────────────────────────────────
window.showSlashPalette = function(nodeId, domElement) {
  _open(domElement, window.pageRenderer.currentPageId, nodeId, window.state?.currentShelfId)
}

function _close() {
  _visible = false
  document.getElementById('slash-palette').classList.remove('open')
  if (_triggerEl) _triggerEl.focus()
}

// ── Render filtered list ──────────────────────────────────────────────────
function _render() {
  const q   = _query.toLowerCase()
  _filtered = q
    ? COMMANDS.filter(c => c.label.toLowerCase().includes(q) || c.id.includes(q) || c.group.toLowerCase().includes(q))
    : COMMANDS

  const list = document.getElementById('sp-list')
  list.innerHTML = ''

  if (_filtered.length === 0) {
    list.innerHTML = `<div class="sp-empty">No commands match "${_query}"</div>`
    return
  }

  // Group by group label
  const groups = {}
  _filtered.forEach((cmd, i) => {
    if (!groups[cmd.group]) groups[cmd.group] = []
    groups[cmd.group].push({ cmd, i })
  })

  Object.entries(groups).forEach(([groupName, items]) => {
    const groupEl = document.createElement('div')
    groupEl.className = 'sp-group'
    groupEl.textContent = groupName
    list.appendChild(groupEl)

    items.forEach(({ cmd, i }) => {
      const item = document.createElement('div')
      item.className = 'sp-item' + (i === _selected ? ' sel' : '')
      item.dataset.index = i
      item.innerHTML = `
        <div class="sp-icon">${cmd.icon}</div>
        <div>
          <div class="sp-label">${cmd.label}</div>
          <div class="sp-desc">${cmd.desc}</div>
        </div>
      `
      item.addEventListener('mousedown', e => {
        e.preventDefault()
        _selected = i
        _select(cmd)
      })
      list.appendChild(item)
    })
  })

  // Scroll selected into view
  const selEl = list.querySelector('.sel')
  if (selEl) selEl.scrollIntoView({ block: 'nearest' })
}

// ── Execute command ────────────────────────────────────────────────────────
async function _select(cmd) {
  if (!cmd) return
  _close()

  // Remove the "/" that triggered the palette from the block content
  if (_triggerEl) {
    const text = _triggerEl.textContent
    if (text.endsWith('/') || text === '/') {
      _triggerEl.textContent = text.slice(0, -1)
    }
  }

  const S = window.structra
  if (!S) return

  switch (cmd.action) {
    // ── Upload file to shelf asset folder ────────────────────────────────
    case 'upload': {
      const filePath = await window.electronAPI?.openFile(cmd.filters)
      if (!filePath) return
      
      S.dispatch('workspace/asset/upload', {
        shelf_id:  _shelfId,
        file_path: filePath,
        type:      cmd.assetType,
      })

      // Insert image block
      S.dispatch('page/block/insert', {
        page_id:   _pageId,
        node:      { type: cmd.assetType === 'image' ? 'image' : 'video', content: '', ref: filePath, caption: '' },
        parent_id: null,
        order:     9999,
      })
      break
    }

    // ── Insert inline node (or convert existing empty node) ────────────────
    default: {
      if (cmd.nodeType) {
        if (_triggerEl && _triggerEl.textContent.trim() === '') {
          // Convert the current empty block to the new type
          S.dispatch('page/block/update', {
            page_id: _pageId,
            node_id: _nodeId,
            type: cmd.nodeType,
            content: ''
          })
          
          if (window.pageRenderer) {
            window.pageRenderer.optimisticUpdateType(_nodeId, cmd.nodeType)
          }
        } else {
          // Insert as a new sibling
          S.dispatch('page/block/insert', {
            page_id:   _pageId,
            node:      { type: cmd.nodeType, content: '' },
            parent_id: null,
            order:     9999,
          })
        }
      }
    }
  }
}

// ── Global listener — attach to all contenteditable blocks ────────────────
function _attachGlobalListeners() {
  // Delegate keydown on doc — catch "/" in any block
  document.addEventListener('keydown', e => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey) return
    const el = document.activeElement
    if (!el || el.contentEditable !== 'true') return

    // Only trigger if "/" is first char or block is empty
    const text = el.textContent.trim()
    if (text !== '' && text !== '/') return

    // Gather context from data attributes
    const blk  = el.closest('[data-node-id]')
    const page = document.getElementById('doc')?.dataset?.pageId
      || window._state?.currentPageId

    const shelf = window._state?.currentShelfId

    if (page) {
      // Small delay so the "/" is typed first
      setTimeout(() => _open(el, page, blk?.dataset?.nodeId, shelf), 10)
    }
  }, true)

  // Close on click outside
  document.addEventListener('mousedown', e => {
    if (_visible && !e.target.closest('#slash-palette')) _close()
  })
}

// ── FORMULA EDITOR ────────────────────────────────────────────────────────
function openFormulaEditor(pageId) {
  const existing = document.getElementById('formula-editor')
  if (existing) existing.remove()

  const ed = document.createElement('div')
  ed.id = 'formula-editor'
  ed.innerHTML = `
    <div class="fe-head">
      <span class="fe-title">Formula (KaTeX)</span>
      <button class="fe-close">✕</button>
    </div>
    <div class="fe-body">
      <textarea class="fe-inp" id="fe-inp" placeholder="E.g. \\frac{d}{dx}f(x) = \\lim_{h \\to 0}\\frac{f(x+h)-f(x)}{h}" rows="3"></textarea>
      <div class="fe-preview" id="fe-preview"></div>
      <div class="fe-hints">
        <span class="fe-hint" onclick="insertKaTeX('\\\\frac{a}{b}')">a/b</span>
        <span class="fe-hint" onclick="insertKaTeX('\\\\sqrt{x}')">√x</span>
        <span class="fe-hint" onclick="insertKaTeX('\\\\int_{a}^{b}')">∫</span>
        <span class="fe-hint" onclick="insertKaTeX('\\\\sum_{i=0}^{n}')">Σ</span>
        <span class="fe-hint" onclick="insertKaTeX('\\\\infty')">∞</span>
        <span class="fe-hint" onclick="insertKaTeX('\\\\alpha')">α</span>
        <span class="fe-hint" onclick="insertKaTeX('\\\\Delta')">Δ</span>
        <span class="fe-hint" onclick="insertKaTeX('\\\\vec{v}')">v⃗</span>
      </div>
      <div class="fe-acts">
        <button class="fe-insert" onclick="commitFormula('${pageId}')">Insert formula</button>
        <button class="fe-cancel">Cancel</button>
      </div>
    </div>
  `

  // Style
  const style = document.getElementById('fe-style') || document.createElement('style')
  style.id = 'fe-style'
  style.textContent = `
    #formula-editor {
      position: fixed;
      top: 50%; left: 50%;
      transform: translate(-50%, -50%);
      z-index: 2100;
      background: var(--s2);
      border: 1px solid var(--b3);
      border-radius: 12px;
      width: 460px;
      box-shadow: 0 24px 60px rgba(0,0,0,.6);
      overflow: hidden;
    }
    .fe-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 11px 16px;
      border-bottom: 1px solid var(--b1);
    }
    .fe-title { font-size: 13px; font-weight: 500; color: var(--t1); }
    .fe-close {
      background: none; border: none; color: var(--t3);
      cursor: pointer; font-size: 13px; padding: 0 3px;
    }
    .fe-close:hover { color: var(--t1); }
    .fe-body { padding: 16px; }
    .fe-inp {
      width: 100%;
      background: var(--s3);
      border: 1px solid var(--b2);
      border-radius: 6px;
      padding: 10px 12px;
      font-family: var(--mono);
      font-size: 13px;
      color: var(--a);
      outline: none;
      resize: vertical;
      min-height: 70px;
      margin-bottom: 12px;
      line-height: 1.6;
    }
    .fe-inp:focus { border-color: var(--a2); }
    .fe-preview {
      background: var(--s3);
      border-radius: 6px;
      padding: 12px 16px;
      min-height: 48px;
      margin-bottom: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 18px;
      overflow-x: auto;
    }
    .fe-hints {
      display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px;
    }
    .fe-hint {
      font-size: 12px;
      font-family: var(--mono);
      padding: 3px 9px;
      border-radius: 5px;
      background: var(--s4);
      border: 1px solid var(--b1);
      color: var(--t2);
      cursor: pointer;
      transition: all .1s;
    }
    .fe-hint:hover { background: var(--a3); border-color: var(--a2); color: var(--a); }
    .fe-acts { display: flex; gap: 8px; justify-content: flex-end; }
    .fe-insert {
      padding: 6px 16px;
      border-radius: 6px;
      border: 1px solid var(--a2);
      background: var(--a3);
      color: var(--a);
      font-size: 12px;
      cursor: pointer;
      font-family: var(--sans);
    }
    .fe-insert:hover { background: var(--a2); }
    .fe-cancel {
      padding: 6px 12px;
      border-radius: 6px;
      border: 1px solid var(--b2);
      background: transparent;
      color: var(--t2);
      font-size: 12px;
      cursor: pointer;
      font-family: var(--sans);
    }
    .fe-cancel:hover { background: var(--s4); }
  `
  document.head.appendChild(style)
  document.body.appendChild(ed)

  // Live preview
  const inp = document.getElementById('fe-inp')
  inp.addEventListener('input', () => _renderKaTeXPreview(inp.value))
  inp.focus()

  ed.querySelector('.fe-close').onclick = () => ed.remove()
  ed.querySelector('.fe-cancel').onclick = () => ed.remove()
}

window.insertKaTeX = function(snippet) {
  const inp = document.getElementById('fe-inp')
  if (!inp) return
  const pos  = inp.selectionStart
  const val  = inp.value
  inp.value  = val.slice(0, pos) + snippet + val.slice(pos)
  inp.selectionStart = inp.selectionEnd = pos + snippet.length
  inp.focus()
  _renderKaTeXPreview(inp.value)
}

window.commitFormula = function(pageId) {
  const inp   = document.getElementById('fe-inp')
  const latex = inp?.value.trim()
  if (!latex || !window.structra) return
  window.structra.emit(window.structra.MSG.DOC_INSERT_NODE, {
    page_id:   pageId,
    node:      { type: 'formula_static', content: latex },
    parent_id: null,
    order:     9999,
  })
  document.getElementById('formula-editor')?.remove()
}

function _renderKaTeXPreview(latex) {
  const preview = document.getElementById('fe-preview')
  if (!preview) return
  if (!window.katex) {
    preview.textContent = latex || '—'
    return
  }
  try {
    preview.innerHTML = window.katex.renderToString(latex, {
      throwOnError:  false,
      displayMode:   true,
      errorColor:    '#E05252',
    })
  } catch (e) {
    preview.textContent = e.message
  }
}

// ── TABLE BUILDER ─────────────────────────────────────────────────────────
function openTableBuilder(pageId, shelfId) {
  const existing = document.getElementById('table-builder')
  if (existing) existing.remove()

  const tb = document.createElement('div')
  tb.id = 'table-builder'

  const rows = 3, cols = 3
  let tableData = {
    headers: Array(cols).fill('').map((_, i) => `Column ${i + 1}`),
    rows:    Array(rows).fill(null).map(() => Array(cols).fill('')),
  }

  tb.innerHTML = `
    <div class="tb-head">
      <span class="tb-title">Insert Table</span>
      <button class="tb-close" onclick="document.getElementById('table-builder').remove()">✕</button>
    </div>
    <div class="tb-body">
      <div class="tb-controls">
        <button class="tb-ctrl" onclick="tbAddCol()">+ Column</button>
        <button class="tb-ctrl" onclick="tbAddRow()">+ Row</button>
        <button class="tb-ctrl tb-del" onclick="tbDelCol()">− Column</button>
        <button class="tb-ctrl tb-del" onclick="tbDelRow()">− Row</button>
      </div>
      <div class="tb-grid-wrap" id="tb-grid-wrap"></div>
      <div class="tb-acts">
        <button class="fe-insert" onclick="commitTable('${pageId}', '${shelfId}')">Insert table</button>
        <button class="fe-cancel" onclick="document.getElementById('table-builder').remove()">Cancel</button>
      </div>
    </div>
  `

  const style = document.getElementById('tb-style') || document.createElement('style')
  style.id = 'tb-style'
  style.textContent = `
    #table-builder {
      position: fixed; top: 50%; left: 50%;
      transform: translate(-50%, -50%);
      z-index: 2100;
      background: var(--s2);
      border: 1px solid var(--b3);
      border-radius: 12px;
      width: 560px;
      max-height: 80vh;
      overflow-y: auto;
      box-shadow: 0 24px 60px rgba(0,0,0,.6);
    }
    .tb-head {
      display: flex; align-items: center; justify-content: space-between;
      padding: 11px 16px; border-bottom: 1px solid var(--b1);
      position: sticky; top: 0; background: var(--s2); z-index: 1;
    }
    .tb-title { font-size: 13px; font-weight: 500; color: var(--t1); }
    .tb-close { background: none; border: none; color: var(--t3); cursor: pointer; font-size: 13px; }
    .tb-body { padding: 14px 16px; }
    .tb-controls { display: flex; gap: 6px; margin-bottom: 12px; }
    .tb-ctrl {
      padding: 4px 10px; border-radius: 5px;
      border: 1px solid var(--b2); background: transparent;
      color: var(--t2); font-size: 11px; cursor: pointer; font-family: var(--sans);
    }
    .tb-ctrl:hover { background: var(--s4); color: var(--t1); }
    .tb-ctrl.tb-del { border-color: rgba(224,82,82,.3); color: var(--err); }
    .tb-ctrl.tb-del:hover { background: rgba(224,82,82,.08); }
    .tb-grid { border-collapse: collapse; width: 100%; margin-bottom: 14px; }
    .tb-grid th, .tb-grid td {
      border: 1px solid var(--b2); padding: 0;
    }
    .tb-grid th { background: var(--s3); }
    .tb-grid input {
      width: 100%; padding: 6px 8px;
      background: transparent; border: none; outline: none;
      font-size: 12px; font-family: var(--sans);
      color: var(--t1);
    }
    .tb-grid th input { color: var(--a); font-weight: 500; }
    .tb-acts { display: flex; gap: 8px; justify-content: flex-end; }
  `
  document.head.appendChild(style)
  document.body.appendChild(tb)

  window._tbData = tableData

  function renderGrid() {
    const wrap = document.getElementById('tb-grid-wrap')
    if (!wrap) return
    const d = window._tbData
    let html = '<table class="tb-grid"><thead><tr>'
    d.headers.forEach((h, i) => {
      html += `<th><input value="${h}" onchange="window._tbData.headers[${i}]=this.value" placeholder="Header"></th>`
    })
    html += '</tr></thead><tbody>'
    d.rows.forEach((row, ri) => {
      html += '<tr>'
      row.forEach((cell, ci) => {
        html += `<td><input value="${cell}" onchange="window._tbData.rows[${ri}][${ci}]=this.value" placeholder="Cell"></td>`
      })
      html += '</tr>'
    })
    html += '</tbody></table>'
    wrap.innerHTML = html
  }

  window.tbAddCol = () => {
    const d = window._tbData
    d.headers.push(`Column ${d.headers.length + 1}`)
    d.rows.forEach(r => r.push(''))
    renderGrid()
  }
  window.tbAddRow = () => {
    const d = window._tbData
    d.rows.push(Array(d.headers.length).fill(''))
    renderGrid()
  }
  window.tbDelCol = () => {
    const d = window._tbData
    if (d.headers.length <= 1) return
    d.headers.pop(); d.rows.forEach(r => r.pop()); renderGrid()
  }
  window.tbDelRow = () => {
    const d = window._tbData
    if (d.rows.length <= 1) return
    d.rows.pop(); renderGrid()
  }

  renderGrid()
}

window.commitTable = function(pageId, shelfId) {
  const S   = window.structra
  const MSG = S?.MSG
  if (!S || !MSG) return
  const tableData = window._tbData
  const filename  = `table-${Date.now()}.json`

  // Insert node referencing the table file
  S.emit(MSG.DOC_INSERT_NODE, {
    page_id:   pageId,
    node:      { type: 'table', content: '', ref: `tables/${filename}`, caption: '' },
    parent_id: null,
    order:     9999,
  })

  // Write table JSON via main process (file goes in shelf's tables/ folder)
  if (window.electronAPI?.writeTable) {
    window.electronAPI.writeTable(shelfId, filename, tableData)
  }

  document.getElementById('table-builder')?.remove()
}

// ── WINDOW CONFIG ─────────────────────────────────────────────────────────
function openWindowConfig(pageId, shelfId, preset) {
  const existing = document.getElementById('window-config')
  if (existing) existing.remove()

  const presets = {
    matlab:   { label: 'MATLAB',   exec: '', args: '' },
    python:   { label: 'Python',   exec: 'python',   args: '' },
    terminal: { label: 'Terminal', exec: 'cmd.exe',  args: '' },
  }
  const p = presets[preset] || { label: 'Application', exec: '', args: '' }

  const wc = document.createElement('div')
  wc.id = 'window-config'
  wc.innerHTML = `
    <div class="fe-head">
      <span class="fe-title">Configure: ${p.label}</span>
      <button class="fe-close" onclick="document.getElementById('window-config').remove()">✕</button>
    </div>
    <div class="fe-body">
      <div class="fr" style="margin-bottom:10px">
        <div class="fl">Application path or command</div>
        <input class="fi" id="wc-exec" placeholder="e.g. C:/MATLAB/bin/matlab.exe" value="${p.exec}">
      </div>
      <div class="fr" style="margin-bottom:10px">
        <div class="fl">Arguments (optional)</div>
        <input class="fi" id="wc-args" placeholder="e.g. -r &quot;run('script.m')&quot;" value="${p.args}">
      </div>
      <div class="fr" style="margin-bottom:14px">
        <div class="fl">Layout</div>
        <select class="sinput" id="wc-layout">
          <option value="single">Single panel (full width)</option>
          <option value="split" selected>Split (input + output)</option>
        </select>
      </div>
      <div class="fe-acts">
        <button class="fe-insert" onclick="commitWindow('${pageId}','${shelfId}','${preset||'app'}')">Add window</button>
        <button class="fe-cancel" onclick="document.getElementById('window-config').remove()">Cancel</button>
      </div>
    </div>
  `
  document.body.appendChild(wc)
  wc.style.cssText = `
    position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);
    z-index:2100;background:var(--s2);border:1px solid var(--b3);
    border-radius:12px;width:440px;box-shadow:0 24px 60px rgba(0,0,0,.6);
  `
}

window.commitWindow = function(pageId, shelfId, appPreset) {
  const S      = window.structra
  const MSG    = S?.MSG
  if (!S || !MSG) return
  const exec   = document.getElementById('wc-exec')?.value.trim()
  const args   = document.getElementById('wc-args')?.value.trim()
  const layout = document.getElementById('wc-layout')?.value || 'split'
  if (!exec) return

  const configRef = `window-${Date.now()}.json`
  const config    = { app: appPreset, exec, args, layout, panels: layout === 'split' ? ['input','output'] : ['main'] }

  S.emit(MSG.DOC_INSERT_NODE, {
    page_id:   pageId,
    node:      { type: 'window', content: exec, ref: `windows/${configRef}`, caption: '' },
    parent_id: null,
    order:     9999,
  })

  if (window.electronAPI?.writeWindowConfig) {
    window.electronAPI.writeWindowConfig(shelfId, configRef, config)
  }

  document.getElementById('window-config')?.remove()
}

export { initSlashPalette, openFormulaEditor, openTableBuilder, openWindowConfig }
