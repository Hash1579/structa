# Structra — Full Implementation Plan
## Strategy 5: Control Station Hub · Solo Developer · 14 Days

---

## 0. Core Principle

**No module imports another module.**
Every module only imports `station` and `MSG`.
The Control Station is the only shared dependency.
This is the only rule. Everything else follows from it.

---

## 1. Project Folder Structure

```
structra/
├── main.js                        ← Electron entry point
├── preload.js                     ← contextBridge IPC
├── package.json
│
├── core/                          ← backend modules (main process)
│   ├── station.js                 ← EventEmitter hub
│   ├── messages.js                ← all MSG constants
│   ├── config.js                  ← config.json R/W
│   ├── identity.js                ← user_id, peer_id generation
│   ├── database.js                ← SQLite, all tables
│   ├── document.js                ← page.json operations
│   ├── network/
│   │   ├── index.js               ← network module entry
│   │   ├── local.js               ← UDP broadcast (WiFi mode)
│   │   └── global.js              ← WebSocket signaling + WebRTC
│   ├── sync.js                    ← push/pull/manifest
│   ├── access.js                  ← allowed_users management
│   └── ai.js                      ← Claude API + tool loop
│
├── signaling-server/              ← deploy separately (Railway)
│   ├── server.js                  ← 50-line WebSocket server
│   └── package.json
│
├── renderer/                      ← React UI (renderer process)
│   ├── index.html
│   └── src/
│       ├── main.jsx
│       ├── store/
│       │   └── station-store.js   ← Zustand, mirrors station state
│       ├── panels/
│       │   ├── MyRacks.jsx
│       │   ├── Library.jsx
│       │   ├── Peers.jsx
│       │   ├── Connect.jsx
│       │   ├── Users.jsx
│       │   └── Settings.jsx
│       └── editor/
│           ├── BlockTree.jsx
│           ├── BlockNode.jsx
│           └── renderers/         ← one file per block type
│               ├── H1.jsx
│               ├── Text.jsx
│               ├── Toggle.jsx
│               ├── Formula.jsx
│               ├── Image.jsx
│               └── Divider.jsx
│
└── data/                          ← runtime data (AppData)
    ├── config.json
    ├── structra.db
    ├── peers.db
    └── racks/                     ← file system mirror
        └── [rack-name]/
            └── [shelf-name]/
                ├── .shelf.json
                ├── content/
                ├── assets/
                └── versions/
```

---

## 2. Control Station — Full Pipeline

### 2.1 station.js

```javascript
// core/station.js
const EventEmitter = require('events')
const station = new EventEmitter()
station.setMaxListeners(100)

// Debug mode: log every message in development
if (process.env.NODE_ENV === 'development') {
  const _emit = station.emit.bind(station)
  station.emit = (event, ...args) => {
    console.log(`[STATION] ${event}`, args[0] ? JSON.stringify(args[0]).slice(0, 80) : '')
    return _emit(event, ...args)
  }
}

module.exports = station
```

### 2.2 messages.js — Complete Message Contract

```javascript
// core/messages.js
const MSG = {

  // ── CONFIG ──────────────────────────────
  CFG_LOAD:        'cfg:load',         // → config reads file
  CFG_LOADED:      'cfg:loaded',       // ← config done, payload: config object
  CFG_SAVE:        'cfg:save',         // → config writes file, payload: partial config
  CFG_SAVED:       'cfg:saved',        // ← write confirmed

  // ── IDENTITY ────────────────────────────
  ID_READY:        'id:ready',         // ← identity loaded, payload: { user_id, peer_id, name }

  // ── DATABASE ────────────────────────────
  DB_CREATE_RACK:  'db:rack:create',   // payload: { name, icon }
  DB_RACK_CREATED: 'db:rack:created',  // payload: rack object
  DB_LIST_RACKS:   'db:rack:list',
  DB_RACKS:        'db:racks',         // payload: rack[]

  DB_CREATE_SHELF: 'db:shelf:create',  // payload: { rack_id, name }
  DB_SHELF_CREATED:'db:shelf:created', // payload: shelf object
  DB_LIST_SHELVES: 'db:shelf:list',    // payload: { rack_id }
  DB_SHELVES:      'db:shelves',       // payload: shelf[]

  DB_CREATE_PAGE:  'db:page:create',   // payload: { shelf_id, title }
  DB_PAGE_CREATED: 'db:page:created',  // payload: page object
  DB_LIST_PAGES:   'db:page:list',     // payload: { shelf_id }
  DB_PAGES:        'db:pages',         // payload: page[]

  DB_CREATE_USER:  'db:user:create',   // payload: { name, email, password }
  DB_USER_CREATED: 'db:user:created',
  DB_LIST_USERS:   'db:user:list',
  DB_USERS:        'db:users',

  DB_SAVE_PEER:    'db:peer:save',     // payload: peer object
  DB_LIST_PEERS:   'db:peer:list',
  DB_PEERS:        'db:peers',

  // ── DOCUMENT ────────────────────────────
  DOC_LOAD:        'doc:load',         // payload: { page_id }
  DOC_LOADED:      'doc:loaded',       // payload: { page_id, tree }
  DOC_INSERT_NODE: 'doc:insert_node',  // payload: { page_id, node, parent_id, order }
  DOC_DELETE_NODE: 'doc:delete_node',  // payload: { page_id, node_id }
  DOC_MOVE_NODE:   'doc:move_node',    // payload: { page_id, node_id, new_parent, new_order }
  DOC_UPDATE_NODE: 'doc:update_node',  // payload: { page_id, node_id, content }
  DOC_ADD_TAG:     'doc:add_tag',      // payload: { page_id, node_id, tag }
  DOC_REMOVE_TAG:  'doc:remove_tag',   // payload: { page_id, node_id, tag }
  DOC_SAVED:       'doc:saved',        // payload: { page_id }
  DOC_UNDO:        'doc:undo',
  DOC_REDO:        'doc:redo',

  // ── NETWORK — LOCAL (WiFi) ───────────────
  NET_LOCAL_START:      'net:local:start',
  NET_LOCAL_STOP:       'net:local:stop',
  NET_LOCAL_PEER_FOUND: 'net:local:peer_found', // payload: { peer_id, name, address }
  NET_LOCAL_PEER_GONE:  'net:local:peer_gone',  // payload: { peer_id }

  // ── NETWORK — GLOBAL (Internet) ──────────
  NET_GLOBAL_START:     'net:global:start',
  NET_GLOBAL_STOP:      'net:global:stop',
  NET_GLOBAL_CONNECTED: 'net:global:connected',
  NET_GLOBAL_PEER_ONLINE:  'net:global:peer_online',  // payload: { peer_id, name }
  NET_GLOBAL_PEER_OFFLINE: 'net:global:peer_offline', // payload: { peer_id }

  // ── NETWORK — CONNECTIONS ────────────────
  NET_CONNECT_PEER:     'net:connect_peer',  // payload: { peer_id } — initiates connection
  NET_PEER_CONNECTED:   'net:peer_connected',// payload: { peer_id, channel }
  NET_PEER_DISCONNECTED:'net:peer_disconnected', // payload: { peer_id }
  NET_SEND:             'net:send',          // payload: { peer_id, message }
  NET_RECEIVED:         'net:received',      // payload: { peer_id, message }

  // ── SYNC ─────────────────────────────────
  SYNC_PUSH:          'sync:push',          // payload: { shelf_id }
  SYNC_PUSH_DONE:     'sync:push_done',     // payload: { shelf_id, version }
  SYNC_PULL:          'sync:pull',          // payload: { shelf_id, peer_id }
  SYNC_PULL_PROGRESS: 'sync:pull_progress', // payload: { shelf_id, pct, file }
  SYNC_PULL_DONE:     'sync:pull_done',     // payload: { shelf_id, version }
  SYNC_PULL_ERROR:    'sync:pull_error',    // payload: { shelf_id, reason }
  SYNC_ANNOUNCE:      'sync:announce',      // payload: { shelf_id, version } — inbound from peer

  // ── ACCESS ───────────────────────────────
  ACCESS_ADD_PEER:    'access:add_peer',    // payload: { shelf_id, peer_id }
  ACCESS_REMOVE_PEER: 'access:remove_peer', // payload: { shelf_id, peer_id }
  ACCESS_LIST:        'access:list',        // payload: { shelf_id }
  ACCESS_LIST_RESULT: 'access:list_result', // payload: { shelf_id, peers[] }
  ACCESS_CHECK:       'access:check',       // payload: { shelf_id, peer_id }
  ACCESS_GRANTED:     'access:granted',
  ACCESS_DENIED:      'access:denied',

  // ── AI ───────────────────────────────────
  AI_QUERY:           'ai:query',           // payload: { prompt, page_id }
  AI_TOOL_CALL:       'ai:tool_call',       // payload: { tool, args }
  AI_TOOL_RESULT:     'ai:tool_result',     // payload: { tool, result }
  AI_RESPONSE:        'ai:response',        // payload: { text }
  AI_ERROR:           'ai:error',           // payload: { reason }

  // ── UI BRIDGE (IPC) ───────────────────────
  UI_READY:           'ui:ready',           // renderer loaded
  UI_NAVIGATE:        'ui:navigate',        // payload: { panel, shelf_id?, page_id? }
  UI_TOAST:           'ui:toast',           // payload: { message, type }
  UI_LOADING:         'ui:loading',         // payload: { key, active }
}

module.exports = MSG
```

### 2.3 Module Initialization Order (main.js)

```javascript
// main.js
const { app, BrowserWindow, ipcMain } = require('electron')
const station = require('./core/station')
const MSG = require('./core/messages')

// Load order is critical — each module listens to station before others emit
const config   = require('./core/config')
const identity = require('./core/identity')
const database = require('./core/database')
const document = require('./core/document')
const network  = require('./core/network')
const sync     = require('./core/sync')
const access   = require('./core/access')
const ai       = require('./core/ai')

// IPC bridge — connects renderer to station
const bridge   = require('./core/bridge')

app.on('ready', async () => {
  // Sequential boot — each waits for previous
  await config.init()       // reads config.json
  await identity.init()     // generates/loads IDs
  await database.init()     // opens SQLite
  await document.init()     // sets up doc ops
  await network.init()      // starts discovery
  await sync.init()         // registers sync handlers
  await access.init()       // loads access rules
  await ai.init()           // loads Claude config

  createWindow()            // then open UI
  bridge.init()             // connect IPC to station
})
```

---

## 3. Identity Block

### Purpose
Generates and persists two permanent IDs. Never changes after first run.

```javascript
// core/identity.js
const { nanoid } = require('nanoid')
const station = require('./station')
const MSG = require('./messages')

let identity = null

async function init() {
  const cfg = await getCfg() // reads from config module via station
  if (!cfg.user_id) {
    identity = {
      user_id: 'user_' + nanoid(6),   // e.g. user_4xk2m9
      peer_id: 'peer_' + nanoid(6),   // e.g. peer_a8f7d2
      name: require('os').hostname()   // default: machine name
    }
    station.emit(MSG.CFG_SAVE, identity)
  } else {
    identity = { user_id: cfg.user_id, peer_id: cfg.peer_id, name: cfg.name }
  }
  station.emit(MSG.ID_READY, identity)
}

// Other modules read identity like this:
station.on(MSG.ID_READY, id => { /* store reference */ })
```

**What it creates in config.json:**
```json
{
  "user_id": "user_4xk2m9",
  "peer_id": "peer_a8f7d2",
  "name": "Arjun-PC",
  "workspace": "My Workspace",
  "port": 45678,
  "network_mode": "both",
  "signaling_url": "wss://structra-signal.railway.app",
  "storage_path": "~/structra/data"
}
```

---

## 4. Database Block

### Schema — complete

```sql
-- racks
CREATE TABLE IF NOT EXISTS racks (
  id         TEXT PRIMARY KEY,   -- 'rack_' + nanoid(6)
  name       TEXT NOT NULL,
  icon       TEXT DEFAULT '📁',
  owner_id   TEXT NOT NULL,       -- user_id
  sort_order INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- shelves
CREATE TABLE IF NOT EXISTS shelves (
  id          TEXT PRIMARY KEY,   -- 'shelf_' + nanoid(6)
  rack_id     TEXT NOT NULL REFERENCES racks(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  icon        TEXT DEFAULT '📂',
  folder_path TEXT NOT NULL,      -- relative: 'physics/thermodynamics'
  version     INTEGER DEFAULT 1,
  visibility  TEXT DEFAULT 'private', -- 'private' | 'shared'
  sort_order  INTEGER DEFAULT 0,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

-- pages
CREATE TABLE IF NOT EXISTS pages (
  id         TEXT PRIMARY KEY,   -- 'page_' + nanoid(6)
  shelf_id   TEXT NOT NULL REFERENCES shelves(id) ON DELETE CASCADE,
  title      TEXT NOT NULL DEFAULT 'Untitled',
  icon_emoji TEXT DEFAULT '📄',
  cover_ref  TEXT,               -- path to cover image or null
  file_path  TEXT NOT NULL,      -- full path to page.json
  sort_order INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- users (local accounts)
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT,
  password_hash TEXT NOT NULL,
  status        TEXT DEFAULT 'invited',
  created_at    INTEGER NOT NULL
);

-- tags (normalised)
CREATE TABLE IF NOT EXISTS tags (
  id   TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS node_tags (
  page_id TEXT NOT NULL,
  node_id TEXT NOT NULL,
  tag_id  TEXT NOT NULL REFERENCES tags(id),
  PRIMARY KEY (page_id, node_id, tag_id)
);
```

### peers.db — separate file

```sql
-- peers (phonebook)
CREATE TABLE IF NOT EXISTS peers (
  id        TEXT PRIMARY KEY,   -- peer_id
  name      TEXT NOT NULL,
  last_seen TEXT,               -- ISO 8601
  source    TEXT DEFAULT 'manual' -- 'local' | 'global' | 'manual'
);
-- Note: IP and port are NEVER stored in the database
-- They are ephemeral, held in memory during the session only
```

---

## 5. Rack Block

### What a Rack Is
A rack is a top-level subject domain. It is a folder on disk and a row in the database. Nothing more.

### Creation Flow
```
UI: user clicks + in My Racks sidebar
→ station.emit(MSG.DB_CREATE_RACK, { name: 'Physics', icon: '⚛' })
→ database.js creates row, generates ID
→ creates folder: data/racks/physics/
→ station.emit(MSG.DB_RACK_CREATED, rackObject)
→ UI sidebar updates
```

### Folder Structure Created
```
data/racks/
└── physics/               ← rack folder, name is slugified rack name
    └── .rack.json         ← rack metadata mirror
```

`.rack.json`:
```json
{
  "id": "rack_7xk2m9",
  "name": "Physics",
  "icon": "⚛",
  "owner_id": "user_4xk2m9",
  "created": "2026-06-03"
}
```

---

## 6. Shelf Block

### What a Shelf Is
A shelf is a sub-topic inside a rack. It is a folder with a `.shelf.json` metadata file, a `content/` subfolder for pages, an `assets/` subfolder for media, and a `versions/` subfolder for sync history.

### Creation Flow
```
UI: user clicks + on rack row hover
→ station.emit(MSG.DB_CREATE_SHELF, { rack_id: 'rack_7xk2m9', name: 'Thermodynamics' })
→ database.js creates row, generates ID
→ creates folder structure on disk
→ writes .shelf.json
→ station.emit(MSG.DB_SHELF_CREATED, shelfObject)
→ UI sidebar shows new shelf
```

### Folder Structure Created
```
data/racks/physics/
└── thermodynamics/
    ├── .shelf.json        ← shelf metadata + access control
    ├── content/           ← all pages live here
    │   └── [page-id]/
    │       ├── page.json  ← full block tree
    │       └── assets/    ← images/files for this page only
    ├── assets/            ← shared assets across all pages in shelf
    └── versions/          ← push manifests (for sync)
        ├── v1.json
        ├── v2.json
        └── v26.json       ← latest
```

### .shelf.json — Full Format
```json
{
  "id": "shelf_3np8q",
  "name": "Thermodynamics",
  "icon": "🌡",
  "owner_id": "user_4xk2m9",
  "owner_peer_id": "peer_a8f7d2",
  "visibility": "shared",
  "version": 26,
  "created": "2026-06-01",
  "updated": "2026-06-03",
  "allowed_users": [
    "peer_b3k9m1",
    "peer_c2p4x8"
  ]
}
```

**Rules:**
- `visibility: "private"` → `allowed_users` is empty, no push/pull possible
- `visibility: "shared"` → `allowed_users` has at least one peer_id
- Changing `allowed_users` never requires a push — access changes are immediate
- The ▲ push triangle appears in UI only when `visibility === "shared"`

---

## 7. Page Block

### What a Page Is
A page is a `page.json` file inside a shelf's `content/[page-id]/` folder. It contains the entire block tree for that document. The database stores only metadata (title, path, sort order). All content lives in the file.

### Creation Flow
```
UI: user clicks + in sidebar 2 (page list)
→ station.emit(MSG.DB_CREATE_PAGE, { shelf_id, title: 'Untitled' })
→ database.js creates row, generates page_id
→ creates folder: content/page_7xm2k/
→ writes initial page.json (empty tree)
→ station.emit(MSG.DB_PAGE_CREATED, pageObject)
→ station.emit(MSG.DOC_LOAD, { page_id })
→ UI opens page in editor
```

### page.json — Full Format
```json
{
  "id": "page_7xm2k",
  "version": 1,
  "created": "2026-06-03T10:00:00Z",
  "updated": "2026-06-03T14:22:00Z",
  "nodes": [
    {
      "id": "nd_h1_001",
      "type": "h1",
      "content": "Introduction to Heat Treatment",
      "tags": ["thermodynamics", "heat-treat"],
      "collapsed": false,
      "children": ["nd_txt_001", "nd_h2_001"]
    },
    {
      "id": "nd_txt_001",
      "type": "text",
      "content": "Heat treatment is a controlled process...",
      "tags": [],
      "children": []
    },
    {
      "id": "nd_h2_001",
      "type": "h2",
      "content": "Phase Transformations",
      "tags": ["phase-change"],
      "collapsed": false,
      "children": ["nd_h3_001", "nd_fml_001"]
    },
    {
      "id": "nd_h3_001",
      "type": "h3",
      "content": "Austenite Formation",
      "tags": [],
      "children": ["nd_txt_002"]
    },
    {
      "id": "nd_txt_002",
      "type": "text",
      "content": "Above A₃ temperature BCC ferrite transforms...",
      "tags": [],
      "children": []
    },
    {
      "id": "nd_fml_001",
      "type": "formula_static",
      "content": "ΔG = ΔH − TΔS",
      "tags": ["equation"],
      "children": []
    },
    {
      "id": "nd_img_001",
      "type": "image",
      "ref": "assets/cct-diagram.webp",
      "caption": "CCT Diagram",
      "tags": ["diagram"],
      "children": []
    },
    {
      "id": "nd_div_001",
      "type": "divider",
      "tags": [],
      "children": []
    },
    {
      "id": "nd_tog_001",
      "type": "toggle",
      "content": "Advanced Notes",
      "collapsed": true,
      "tags": [],
      "children": ["nd_txt_003"]
    },
    {
      "id": "nd_txt_003",
      "type": "text",
      "content": "Faster quench rates suppress diffusion...",
      "tags": [],
      "children": []
    }
  ]
}
```

### Supported Node Types

| type | has content | has children | has ref |
|------|------------|-------------|---------|
| `h1` | ✓ | ✓ | – |
| `h2` | ✓ | ✓ | – |
| `h3` | ✓ | ✓ | – |
| `text` | ✓ | – | – |
| `bullet_item` | ✓ | – | – |
| `number_item` | ✓ | – | – |
| `toggle` | ✓ (label) | ✓ | – |
| `formula_static` | ✓ | – | – |
| `image` | ✓ (caption) | – | ✓ |
| `video` | ✓ (caption) | – | ✓ |
| `callout` | ✓ | – | – |
| `divider` | – | – | – |

---

## 8. Page Parser (document.js)

### Purpose
The document module is the only code that reads or writes `page.json`. It receives operations via station, executes them using Immer (immutable updates), and saves the result. It also maintains an undo stack.

### Operations

```javascript
// core/document.js
const produce = require('immer').produce
const fs = require('fs/promises')
const station = require('./station')
const MSG = require('./messages')
const { nanoid } = require('nanoid')

const MAX_UNDO = 50
const trees = {}    // { page_id: currentTree }
const history = {}  // { page_id: [tree, tree, ...] }

station.on(MSG.DOC_LOAD, async ({ page_id }) => {
  const raw = await fs.readFile(getPath(page_id), 'utf8')
  trees[page_id] = JSON.parse(raw)
  history[page_id] = []
  station.emit(MSG.DOC_LOADED, { page_id, tree: trees[page_id] })
})

station.on(MSG.DOC_INSERT_NODE, ({ page_id, node, parent_id, order }) => {
  applyOp(page_id, tree => {
    const newNode = {
      id: 'nd_' + nanoid(6),
      type: node.type,
      content: node.content || '',
      tags: [],
      children: [],
      ...node
    }
    tree.nodes.push(newNode)

    // Insert into parent's children at correct order
    if (parent_id) {
      const parent = tree.nodes.find(n => n.id === parent_id)
      if (parent) parent.children.splice(order, 0, newNode.id)
    }
  })
})

station.on(MSG.DOC_DELETE_NODE, ({ page_id, node_id }) => {
  applyOp(page_id, tree => {
    // Remove from nodes array
    tree.nodes = tree.nodes.filter(n => n.id !== node_id)
    // Remove from any parent's children array
    tree.nodes.forEach(n => {
      n.children = n.children.filter(id => id !== node_id)
    })
  })
})

station.on(MSG.DOC_MOVE_NODE, ({ page_id, node_id, new_parent, new_order }) => {
  applyOp(page_id, tree => {
    // Remove from current parent
    tree.nodes.forEach(n => { n.children = n.children.filter(id => id !== node_id) })
    // Add to new parent
    const parent = tree.nodes.find(n => n.id === new_parent)
    if (parent) parent.children.splice(new_order, 0, node_id)
  })
})

station.on(MSG.DOC_UPDATE_NODE, ({ page_id, node_id, content }) => {
  applyOp(page_id, tree => {
    const node = tree.nodes.find(n => n.id === node_id)
    if (node) node.content = content
  })
})

station.on(MSG.DOC_ADD_TAG, ({ page_id, node_id, tag }) => {
  applyOp(page_id, tree => {
    const node = tree.nodes.find(n => n.id === node_id)
    if (node && !node.tags.includes(tag)) node.tags.push(tag)
  })
})

station.on(MSG.DOC_UNDO, ({ page_id }) => {
  if (history[page_id]?.length > 0) {
    trees[page_id] = history[page_id].pop()
    save(page_id)
    station.emit(MSG.DOC_LOADED, { page_id, tree: trees[page_id] })
  }
})

// Internal helpers
function applyOp(page_id, mutator) {
  // Push current state to undo history
  history[page_id] = history[page_id] || []
  if (history[page_id].length >= MAX_UNDO) history[page_id].shift()
  history[page_id].push(JSON.parse(JSON.stringify(trees[page_id])))

  // Apply the operation immutably
  trees[page_id] = produce(trees[page_id], mutator)

  // Debounced save (500ms)
  scheduleSave(page_id)
}

const saveTimers = {}
function scheduleSave(page_id) {
  clearTimeout(saveTimers[page_id])
  saveTimers[page_id] = setTimeout(() => save(page_id), 500)
}

async function save(page_id) {
  const tree = trees[page_id]
  tree.updated = new Date().toISOString()
  await fs.writeFile(getPath(page_id), JSON.stringify(tree, null, 2))
  station.emit(MSG.DOC_SAVED, { page_id })
}
```

### How the renderer reads the tree

The tree is a flat array of nodes. The renderer builds a view from it using `children` arrays as the hierarchy:

```javascript
// renderer — BlockTree.jsx
function buildTree(nodes, rootChildren) {
  return rootChildren.map(id => {
    const node = nodes.find(n => n.id === id)
    return {
      ...node,
      childNodes: buildTree(nodes, node.children || [])
    }
  })
}
// Depth cap at 6 levels — visual only, semantic depth is unlimited
const MAX_VISUAL_DEPTH = 6
```

---

## 9. Network Block — Dual Mode

### 9.1 Local Mode (Mini Militia Style — UDP Broadcast)

```javascript
// core/network/local.js
const dgram = require('dgram')
const station = require('../station')
const MSG = require('../messages')

const BROADCAST_ADDR = '255.255.255.255'
const UDP_PORT = 47474        // discovery port (not the sync port)
const INTERVAL_MS = 5000      // broadcast every 5 seconds
const PEER_TIMEOUT_MS = 15000 // remove peer if not seen for 15s

let socket = null
let identity = null
let broadcastTimer = null
const seenPeers = new Map() // peer_id → { name, address, lastSeen }

station.on(MSG.ID_READY, id => { identity = id })

station.on(MSG.NET_LOCAL_START, () => {
  socket = dgram.createSocket({ type: 'udp4', reuseAddr: true })

  socket.bind(UDP_PORT, () => {
    socket.setBroadcast(true)
    startBroadcast()
  })

  socket.on('message', (msg, rinfo) => {
    try {
      const data = JSON.parse(msg.toString())
      if (data.type !== 'STRUCTRA_HELLO') return
      if (data.peer_id === identity.peer_id) return  // ignore self

      const isNew = !seenPeers.has(data.peer_id)
      seenPeers.set(data.peer_id, {
        peer_id: data.peer_id,
        name: data.name,
        address: rinfo.address,  // IP stored internally, never shown in UI
        port: data.sync_port,    // sync port stored internally
        lastSeen: Date.now()
      })

      if (isNew) {
        station.emit(MSG.NET_LOCAL_PEER_FOUND, {
          peer_id: data.peer_id,
          name: data.name
          // Note: address and port intentionally NOT emitted
          // UI only ever sees peer_id and name
        })
      }
    } catch (_) {}
  })

  // Stale peer cleanup
  setInterval(() => {
    const now = Date.now()
    seenPeers.forEach((peer, id) => {
      if (now - peer.lastSeen > PEER_TIMEOUT_MS) {
        seenPeers.delete(id)
        station.emit(MSG.NET_LOCAL_PEER_GONE, { peer_id: id })
      }
    })
  }, 5000)
})

function startBroadcast() {
  const hello = JSON.stringify({
    type: 'STRUCTRA_HELLO',
    peer_id: identity.peer_id,
    name: identity.name,
    sync_port: 45678
  })
  broadcastTimer = setInterval(() => {
    const buf = Buffer.from(hello)
    socket.send(buf, 0, buf.length, UDP_PORT, BROADCAST_ADDR)
  }, INTERVAL_MS)
}

// Internal helper — used by sync module only, never exposed to UI
function getPeerAddress(peer_id) {
  return seenPeers.get(peer_id) // returns { address, port } for sync use
}

module.exports = { getPeerAddress }
```

### 9.2 Global Mode (Internet — WebSocket Signaling + WebRTC)

**Signaling Server — deploy to Railway:**

```javascript
// signaling-server/server.js
const { WebSocketServer } = require('ws')
const wss = new WebSocketServer({ port: process.env.PORT || 8080 })
const peers = new Map()  // peer_id → { socket, name }

console.log('Structra signaling server running')

wss.on('connection', socket => {
  let myId = null

  socket.on('message', raw => {
    let msg
    try { msg = JSON.parse(raw) } catch { return }

    if (msg.type === 'register') {
      myId = msg.peer_id
      peers.set(myId, { socket, name: msg.name })
      // Send current peer list to newcomer (names only, no IPs)
      const peerList = [...peers.entries()]
        .filter(([id]) => id !== myId)
        .map(([id, p]) => ({ peer_id: id, name: p.name }))
      socket.send(JSON.stringify({ type: 'peer_list', peers: peerList }))
      // Announce newcomer to everyone else
      broadcast({ type: 'peer_online', peer_id: myId, name: msg.name }, myId)
    }

    if (msg.type === 'signal') {
      // Route WebRTC handshake signal to target peer
      // Server sees only: { type, to, from, data }
      // Server never sees shelf content, IPs, or file data
      const target = peers.get(msg.to)
      if (target) {
        target.socket.send(JSON.stringify({
          type: 'signal',
          from: myId,
          data: msg.data
        }))
      }
    }
  })

  socket.on('close', () => {
    if (myId) {
      peers.delete(myId)
      broadcast({ type: 'peer_offline', peer_id: myId }, myId)
    }
  })
})

function broadcast(msg, exceptId) {
  const raw = JSON.stringify(msg)
  peers.forEach((p, id) => {
    if (id !== exceptId && p.socket.readyState === 1) p.socket.send(raw)
  })
}
```

```javascript
// core/network/global.js
const WebSocket = require('ws')
const SimplePeer = require('simple-peer')
const wrtc = require('@roamhq/wrtc')  // WebRTC for Node.js
const station = require('../station')
const MSG = require('../messages')

let ws = null
let identity = null
const peers = new Map()  // peer_id → SimplePeer instance

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' }
  // Add TURN server here for production if needed
]

station.on(MSG.ID_READY, id => { identity = id })

station.on(MSG.NET_GLOBAL_START, ({ signalingUrl }) => {
  ws = new WebSocket(signalingUrl)

  ws.on('open', () => {
    ws.send(JSON.stringify({
      type: 'register',
      peer_id: identity.peer_id,
      name: identity.name
    }))
    station.emit(MSG.NET_GLOBAL_CONNECTED)
  })

  ws.on('message', raw => {
    const msg = JSON.parse(raw)

    if (msg.type === 'peer_list') {
      msg.peers.forEach(p => {
        station.emit(MSG.NET_GLOBAL_PEER_ONLINE, { peer_id: p.peer_id, name: p.name })
      })
    }

    if (msg.type === 'peer_online') {
      station.emit(MSG.NET_GLOBAL_PEER_ONLINE, { peer_id: msg.peer_id, name: msg.name })
    }

    if (msg.type === 'peer_offline') {
      peers.delete(msg.peer_id)
      station.emit(MSG.NET_GLOBAL_PEER_OFFLINE, { peer_id: msg.peer_id })
    }

    if (msg.type === 'signal') {
      // Incoming WebRTC signal from a peer initiating connection
      let peer = peers.get(msg.from)
      if (!peer) {
        peer = createPeer(msg.from, false)  // not initiator
      }
      peer.signal(msg.data)
    }
  })
})

station.on(MSG.NET_CONNECT_PEER, ({ peer_id }) => {
  // We initiate the WebRTC connection
  createPeer(peer_id, true)
})

function createPeer(peer_id, initiator) {
  const peer = new SimplePeer({
    initiator,
    wrtc,
    config: { iceServers: ICE_SERVERS }
  })

  peer.on('signal', data => {
    // Route signal through signaling server (no direct IP exposure)
    ws.send(JSON.stringify({ type: 'signal', to: peer_id, data }))
  })

  peer.on('connect', () => {
    station.emit(MSG.NET_PEER_CONNECTED, { peer_id })
  })

  peer.on('data', data => {
    try {
      const msg = JSON.parse(data)
      station.emit(MSG.NET_RECEIVED, { peer_id, message: msg })
    } catch (_) {}
  })

  peer.on('close', () => {
    peers.delete(peer_id)
    station.emit(MSG.NET_PEER_DISCONNECTED, { peer_id })
  })

  peers.set(peer_id, peer)
  return peer
}

// Used internally by sync module to send data
function sendToPeer(peer_id, message) {
  const peer = peers.get(peer_id)
  if (peer && peer.connected) {
    peer.send(JSON.stringify(message))
    return true
  }
  return false
}

module.exports = { sendToPeer }
```

### 9.3 Network Index — Unified Interface

```javascript
// core/network/index.js
const local = require('./local')
const global_ = require('./global')
const station = require('../station')
const MSG = require('../messages')

let config = null

station.on(MSG.CFG_LOADED, cfg => { config = cfg })

async function init() {
  if (config.network_mode === 'local' || config.network_mode === 'both') {
    station.emit(MSG.NET_LOCAL_START)
  }
  if (config.network_mode === 'global' || config.network_mode === 'both') {
    station.emit(MSG.NET_GLOBAL_START, { signalingUrl: config.signaling_url })
  }
}

// Unified send — works for both local and global connected peers
station.on(MSG.NET_SEND, ({ peer_id, message }) => {
  // Try global WebRTC first, fall back to local TCP
  const sent = global_.sendToPeer(peer_id, message)
  if (!sent) {
    const addr = local.getPeerAddress(peer_id)
    if (addr) sendLocalTCP(addr, message)
  }
})
```

### 9.4 What the Peers Panel Receives

The UI never gets IPs or ports. It only ever receives:
```json
{ "peer_id": "peer_a8f7d2", "name": "Alice-PC", "mode": "local" }
{ "peer_id": "peer_b3k9m1", "name": "Bob - Berlin", "mode": "global" }
```

The `mode` field drives the 🛜 / 🌐 icon in the Peers panel. That is the only network detail the user sees.

---

## 10. Sync Block

### Push Flow

```
User clicks ▲ on Thermodynamics shelf
→ station.emit(MSG.SYNC_PUSH, { shelf_id: 'shelf_3np8q' })
→ sync.js:
    1. Read all files in content/ and assets/
    2. Hash each file (SHA-256)
    3. Build manifest:
       { version: 27, files: [{ path, size, hash }] }
    4. Write to versions/v27.json
    5. Update .shelf.json: version → 27
    6. Update DB shelf.version
    7. Send push announcement to all allowed peers:
       { type: 'PUSH_ANNOUNCE', shelf_id, version: 27, owner_peer_id }
→ station.emit(MSG.SYNC_PUSH_DONE, { shelf_id, version: 27 })
→ UI shows toast: "Version 27 pushed. 2 peers notified."
```

### Announcement Handling (receiver side)

```
Receiver gets NET_RECEIVED with { type: 'PUSH_ANNOUNCE', shelf_id, version: 27 }
→ sync.js checks: am I in allowed_users for this shelf?
→ Yes → station.emit(MSG.SYNC_ANNOUNCE, { shelf_id, version: 27 })
→ Library panel updates ▽ button to show "v25 → v27 available"
→ User clicks ▽ to pull (manual, not automatic)
```

### Pull Flow

```
User clicks ▽ on Organic Chem shelf
→ station.emit(MSG.SYNC_PULL, { shelf_id: 'shelf_9km2x', peer_id: 'peer_a8f7d2' })
→ sync.js:
    1. Send MANIFEST_REQUEST to owner peer
    2. Receive v27.json manifest
    3. Compare each file hash against local files
    4. Request only files where hash differs or file missing
    5. Receive files in chunks over WebRTC DataChannel
    6. Write each file to content/ or assets/
    7. Update .shelf.json: version → 27
    8. Update DB shelf.version
→ station.emit(MSG.SYNC_PULL_DONE, { shelf_id, version: 27 })
→ UI toast: "Pulled v27. 2 files updated."
```

### Manifest Format (versions/v27.json)

```json
{
  "shelf_id": "shelf_3np8q",
  "version": 27,
  "created": "2026-06-03T14:22:00Z",
  "files": [
    {
      "path": "content/page_7xm2k/page.json",
      "size": 4210,
      "hash": "sha256:abc123def456..."
    },
    {
      "path": "content/page_7xm2k/assets/cct-diagram.webp",
      "size": 92400,
      "hash": "sha256:xyz789..."
    },
    {
      "path": "assets/shared-formula.png",
      "size": 14200,
      "hash": "sha256:mno345..."
    }
  ]
}
```

---

## 11. Access Block

### How Users Are Added to a Shelf

```
Connect panel → user types peer_id or selects from Peers panel
→ station.emit(MSG.ACCESS_ADD_PEER, { shelf_id, peer_id: 'peer_b3k9m1' })
→ access.js:
    1. Read .shelf.json
    2. Add peer_id to allowed_users[] if not already present
    3. Set visibility: "shared" if it was "private"
    4. Write .shelf.json back
    5. Update DB shelf.visibility
→ station.emit(MSG.ACCESS_LIST_RESULT, { shelf_id, peers: [...] })
→ Connect panel updates the access table
→ Library panel: shelf appears in "Shared to Others" section
→ My Racks sidebar: ▲ push button appears on this shelf
```

### How Pulling Is Gated

When a pull request arrives (the receiver asks for a manifest):
```
→ sync.js receives NET_RECEIVED: { type: 'MANIFEST_REQUEST', shelf_id, requester_peer_id }
→ station.emit(MSG.ACCESS_CHECK, { shelf_id, peer_id: requester_peer_id })
→ access.js checks .shelf.json allowed_users
→ Allowed: station.emit(MSG.ACCESS_GRANTED)
→ Denied:  station.emit(MSG.ACCESS_DENIED)
→ sync.js responds to peer accordingly
```

---

## 12. UI Orchestration — How Panels Connect

### IPC Bridge (preload.js + bridge.js)

```javascript
// preload.js
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('structra', {
  // Renderer → Main (station)
  emit: (event, payload) => ipcRenderer.send('station:emit', { event, payload }),
  // Main (station) → Renderer
  on: (event, callback) => ipcRenderer.on(`station:${event}`, (_, data) => callback(data)),
})
```

```javascript
// core/bridge.js — runs in main process
const { ipcMain } = require('electron')
const station = require('./station')
const MSG = require('./messages')

// Events that should be forwarded to the renderer
const RENDERER_EVENTS = [
  MSG.DB_RACKS, MSG.DB_SHELVES, MSG.DB_PAGES, MSG.DB_PEERS, MSG.DB_USERS,
  MSG.DOC_LOADED, MSG.DOC_SAVED,
  MSG.NET_LOCAL_PEER_FOUND, MSG.NET_LOCAL_PEER_GONE,
  MSG.NET_GLOBAL_PEER_ONLINE, MSG.NET_GLOBAL_PEER_OFFLINE,
  MSG.SYNC_PUSH_DONE, MSG.SYNC_PULL_PROGRESS, MSG.SYNC_PULL_DONE,
  MSG.ACCESS_LIST_RESULT,
  MSG.AI_RESPONSE, MSG.AI_ERROR,
  MSG.UI_TOAST, MSG.UI_LOADING,
]

function init(mainWindow) {
  // Renderer → Station
  ipcMain.on('station:emit', (_, { event, payload }) => {
    station.emit(event, payload)
  })
  // Station → Renderer
  RENDERER_EVENTS.forEach(event => {
    station.on(event, payload => {
      mainWindow.webContents.send(`station:${event}`, payload)
    })
  })
}
```

### Panel-to-Module Mapping

| Panel | Emits (via window.structra.emit) | Listens for |
|-------|----------------------------------|-------------|
| My Racks | DB_LIST_RACKS, DB_CREATE_RACK, DB_LIST_SHELVES, DB_CREATE_SHELF, DOC_LOAD | DB_RACKS, DB_SHELVES, DB_PAGES, DOC_LOADED |
| Library | DB_LIST_SHELVES (filtered) | DB_SHELVES, SYNC_PULL_DONE, NET_LOCAL/GLOBAL events |
| Peers | DB_LIST_PEERS, DB_SAVE_PEER, NET_CONNECT_PEER | DB_PEERS, NET_LOCAL_PEER_FOUND, NET_GLOBAL_PEER_ONLINE |
| Connect | ACCESS_ADD_PEER, ACCESS_REMOVE_PEER, ACCESS_LIST, SYNC_PUSH | ACCESS_LIST_RESULT, SYNC_PUSH_DONE |
| Users | DB_LIST_USERS, DB_CREATE_USER | DB_USERS |
| Settings | CFG_SAVE, NET_LOCAL_STOP/START, NET_GLOBAL_STOP/START | CFG_LOADED |
| Editor | DOC_INSERT_NODE, DOC_UPDATE_NODE, DOC_DELETE_NODE, DOC_ADD_TAG, DOC_UNDO | DOC_LOADED, DOC_SAVED |
| CROW | AI_QUERY | AI_RESPONSE, AI_TOOL_CALL |

---

## 13. AI Block (CROW)

```javascript
// core/ai.js
const Anthropic = require('@anthropic-ai/sdk')
const station = require('./station')
const MSG = require('./messages')

const client = new Anthropic()
let currentPageId = null

station.on(MSG.DOC_LOADED, ({ page_id }) => { currentPageId = page_id })

const TOOLS = [
  {
    name: 'insert_node',
    description: 'Insert a new block node into the current page',
    input_schema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['h1','h2','h3','text','bullet_item','callout','divider','formula_static'] },
        content: { type: 'string' },
        parent_id: { type: 'string', description: 'ID of parent node, or null for root' },
        order: { type: 'number', description: 'Position in parent children array' }
      },
      required: ['type']
    }
  },
  {
    name: 'add_tag',
    description: 'Add a semantic tag to a specific node',
    input_schema: {
      type: 'object',
      properties: {
        node_id: { type: 'string' },
        tag: { type: 'string' }
      },
      required: ['node_id', 'tag']
    }
  },
  {
    name: 'search_pages',
    description: 'Search page content across all pages in the current shelf',
    input_schema: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query']
    }
  },
  {
    name: 'list_shelves',
    description: 'List all available shelves',
    input_schema: { type: 'object', properties: {} }
  },
  {
    name: 'pull_shelf',
    description: 'Pull latest version of a shelf from its owner',
    input_schema: {
      type: 'object',
      properties: {
        shelf_id: { type: 'string' },
        peer_id: { type: 'string' }
      },
      required: ['shelf_id', 'peer_id']
    }
  }
]

station.on(MSG.AI_QUERY, async ({ prompt, page_id, tree }) => {
  const messages = [{
    role: 'user',
    content: `Current page tree:\n${JSON.stringify(tree, null, 2)}\n\nUser request: ${prompt}`
  }]

  let continueLoop = true
  while (continueLoop) {
    const response = await client.messages.create({
      model: 'claude-sonnet-4-5',
      max_tokens: 2048,
      tools: TOOLS,
      messages
    })

    if (response.stop_reason === 'tool_use') {
      for (const block of response.content) {
        if (block.type === 'tool_use') {
          station.emit(MSG.AI_TOOL_CALL, { tool: block.name, args: block.input })
          const result = await executeTool(block.name, block.input)
          messages.push({ role: 'assistant', content: response.content })
          messages.push({ role: 'user', content: [{ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(result) }] })
          station.emit(MSG.AI_TOOL_RESULT, { tool: block.name, result })
        }
      }
    } else {
      const text = response.content.find(b => b.type === 'text')?.text || ''
      station.emit(MSG.AI_RESPONSE, { text })
      continueLoop = false
    }
  }
})

async function executeTool(name, args) {
  return new Promise(resolve => {
    if (name === 'insert_node') {
      station.emit(MSG.DOC_INSERT_NODE, { page_id: currentPageId, node: args, parent_id: args.parent_id, order: args.order || 0 })
      station.once(MSG.DOC_SAVED, () => resolve({ success: true }))
    }
    if (name === 'add_tag') {
      station.emit(MSG.DOC_ADD_TAG, { page_id: currentPageId, node_id: args.node_id, tag: args.tag })
      station.once(MSG.DOC_SAVED, () => resolve({ success: true }))
    }
    if (name === 'pull_shelf') {
      station.emit(MSG.SYNC_PULL, args)
      station.once(MSG.SYNC_PULL_DONE, data => resolve(data))
    }
    if (name === 'list_shelves') {
      station.emit(MSG.DB_LIST_SHELVES, {})
      station.once(MSG.DB_SHELVES, data => resolve(data))
    }
    if (name === 'search_pages') {
      resolve(searchPages(args.query))
    }
  })
}
```

---

## 14. Day-by-Day Build Order (Updated)

### Day 1 — Control Station + Config + Identity
**Build:** `core/station.js` · `core/messages.js` · `core/config.js` · `core/identity.js`
**Test:** Run `node main.js` → config.json written → user_id and peer_id printed to console
**Milestone:** Station running, IDs permanent across restarts

### Day 2 — Database
**Build:** `core/database.js` · both SQLite files · full schema
**Test:** `node -e "require('./core/database').init()"` → tables created, insert test rack
**Milestone:** Create rack/shelf/page in DB, verify with SQLite browser

### Day 3 — Document Runtime
**Build:** `core/document.js` · all operation handlers · Immer undo stack
**Test:** `node -e "station.emit(MSG.DOC_INSERT_NODE, {...})"` → page.json written to disk
**Milestone:** Insert, delete, move, tag nodes. Undo works. File saved.

### Day 4 — Electron Shell + UI Wire
**Build:** `main.js` · `preload.js` · `core/bridge.js` · port renderer HTML
**Test:** App opens, My Racks sidebar reads real SQLite, block editor writes real page.json
**Milestone:** Type content → close app → reopen → content still there

### Day 5 — Network: Local Mode
**Build:** `core/network/local.js`
**Test:** Open Structra on two laptops on same WiFi → both appear in each other's Peers panel
**Milestone:** Names appear with 🛜 icon. No IPs visible anywhere in UI.

### Day 6 — Network: Global Mode + Signaling Server
**Build:** `signaling-server/server.js` · `core/network/global.js` · deploy to Railway
**Test:** Open Structra on two machines on different networks → both appear in Peers panel with 🌐
**Milestone:** Internet peer discovery works. No ports typed by user.

### Day 7 — Sync: Push Side
**Build:** `core/sync.js` (push half) · manifest generator · SHA-256 hasher
**Test:** Click ▲ → versions/v2.json written → announcement sent
**Milestone:** Peer B receives push announcement, Library shows "v2 available"

### Day 8 — Sync: Pull Side
**Build:** `core/sync.js` (pull half) · file request handler · chunked transfer
**Test:** Full push → pull cycle between two machines
**Milestone:** File content on Peer B matches Peer A after pull. Version numbers match.

### Day 9 — Access Control + Connect + Library
**Build:** `core/access.js` · Connect panel wired · Library panel wired
**Test:** Add peer to shelf → share → peer can pull → remove peer → pull refused
**Milestone:** Full access control working end to end

### Day 10 — CROW AI
**Build:** `core/ai.js` · Claude API integration · all tool definitions
**Test:** Ask CROW to "add a callout at the top of this page" → callout appears
**Milestone:** CROW autonomously modifies the document tree

### Day 11 — CROW Shelf Tools
**Build:** pull_shelf, create_page, list_shelves tools · context injection
**Milestone:** "Pull the chemistry shelf and summarise it into a new page" → CROW does it

### Day 12 — Window Embedding
**Build:** PDF.js in image node · HTML5 video node · Electron BrowserView panel
**Milestone:** Open a PDF inside a content panel. Open a web app inside a panel.

### Day 13-14 — Polish + Ship
**Build:** Error handling · loading states · electron-builder config
**Command:** `npx electron-builder --win`
**Milestone:** `.exe` installer works on a clean Windows machine. Full flow tested.

---

## 15. Agent Build Guidelines

These are the rules an AI agent building this system must follow.

### Rule 1: One Module Per Session
Build and fully test one module before starting the next. Never work on two modules simultaneously. The station guarantees they don't interfere, but incomplete modules create confusion.

### Rule 2: Test via Station, Not Direct Calls
All tests should work by emitting messages to the station, not by calling module functions directly. If a module can only be tested by calling its internal function, the interface is wrong.

```javascript
// WRONG — tests internal function
const db = require('./database')
db.createRack({ name: 'Physics' })

// RIGHT — tests via station
station.emit(MSG.DB_CREATE_RACK, { name: 'Physics' })
station.once(MSG.DB_RACK_CREATED, rack => console.log('Created:', rack))
```

### Rule 3: Every Module Must Have a Milestone Test
Before declaring a module done, run this test:
1. Start only the station + this module
2. Emit the trigger message
3. Verify the expected output message is received
4. Verify any files/DB rows written are correct
5. Stop and restart, verify persistence

### Rule 4: Never Store Addresses in UI State
IP addresses and ports are backend-only data. The Zustand store in the renderer must never contain `address`, `ip`, or `port` fields. If an IP needs to reach the UI for any reason, it is a design error — reconsider.

### Rule 5: MSG Constants Are the Specification
Before writing any module code, write the MSG entries it will use. These are the spec. Code follows.

### Rule 6: Shelf Operations Go Through .shelf.json
The source of truth for shelf visibility and allowed_users is `.shelf.json` on disk. The database is a cache for fast queries. If they disagree, `.shelf.json` wins. After any write to `.shelf.json`, update the DB row.

### Rule 7: Document Operations Are Atomic
Every `insert_node`, `delete_node` etc. either fully succeeds or fully fails. Never write a partial tree to disk. Immer ensures this — the mutator either completes or throws without modifying state.

### Rule 8: Network Module Never Knows About Shelves
The network module only knows how to send and receive raw messages between peer_ids. It does not know what a shelf or page is. The sync module knows about shelves and uses the network module to transfer data.

### Rule 9: The Signaling Server Sees Nothing
The signaling server routes WebRTC signals between peers. It must never receive shelf IDs, page content, peer addresses, or access lists. Only: `{ type: 'register', peer_id, name }` and `{ type: 'signal', to, data }`. If anything else needs to go through it, it is a design error.

### Rule 10: Agent Checkpoints
At the end of each of the 14 days, an agent must verify:
- The day's module emits its final MSG correctly
- The day's module listens to its trigger MSG correctly
- No new imports of other core modules were added
- The Electron app still opens without errors
- The specific day milestone is met as written

