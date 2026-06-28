# Structra — Build Order & Strategy Analysis
## Solo developer · Electron + React · 2-week prototype

---

## The One Rule

**No module imports another module.**

Every module only imports the Control Station and emits/listens to named message types. Config, Network, Document, Sync, AI — none of them know each other exist. The station routes everything. This is what makes solo development manageable: build and test one module at a time, never touch the others.

---

## Five Strategies — Tradeoffs

### Strategy 1: Bottom-Up (Infrastructure First)
**Order:** Config → DB → Network → Sync → Document → UI

| | |
|---|---|
| Daily win | ★☆☆☆☆ — nothing visible for 8 days |
| Foundation | ★★★★★ — rock solid, no rebuilding |
| Solo momentum | ★★☆☆☆ — motivation dies |
| Rebuild risk | ★☆☆☆☆ — almost zero |

**Verdict:** Wrong for solo. A week of invisible work kills momentum.

---

### Strategy 2: Top-Down (UI First)
**Order:** UI (mock data) → Document → DB → Network → Sync

| | |
|---|---|
| Daily win | ★★★★★ — demo in 3 days |
| Foundation | ★★☆☆☆ — refactor risk later |
| Solo momentum | ★★★★☆ — visible progress |
| Rebuild risk | ★★★★☆ — high when networking connects |

**Verdict:** You already have the UI prototype. This strategy solves a problem you don't have.

---

### Strategy 3: Vertical Feature Slices
**Order:** Save page → Add peer → Share shelf → Pull → AI

| | |
|---|---|
| Daily win | ★★★★☆ — always something working |
| Foundation | ★★★☆☆ — inconsistent architecture |
| Solo momentum | ★★★★☆ — natural checkpoints |
| Rebuild risk | ★★★☆☆ — architecture tangles by slice 3 |

**Verdict:** Good instinct, wrong execution. Use these as milestones, not architecture units.

---

### Strategy 4: Walking Skeleton
**Order:** Thin version of everything → fatten each module

| | |
|---|---|
| Daily win | ★★★☆☆ |
| Foundation | ★★★★☆ — integration validated early |
| Solo momentum | ★★★☆☆ — stubs feel wasteful |
| Rebuild risk | ★★☆☆☆ — low |

**Verdict:** Strong concept but stub code confuses solo developers about what's real.

---

### Strategy 5: Control Station Hub ← RECOMMENDED
**Order:** Hub → Identity → DB → Document → Network → Sync → Access → AI → Polish

| | |
|---|---|
| Daily win | ★★★★☆ — real milestone every day |
| Foundation | ★★★★★ — cleanest architecture |
| Solo momentum | ★★★★★ — each day is one module |
| Rebuild risk | ★☆☆☆☆ — modules never touch each other |

**Verdict:** Right for solo. Each module is a contained unit tested in isolation. Adding a new feature means adding new message types, nothing else.

---

## Control Station Architecture

```
                    ┌─────────────────┐
                    │  CONTROL STATION │
                    │   EventEmitter   │
                    │   message router │
                    └────────┬─────────┘
                             │
        ┌────────────────────┼────────────────────┐
        │                    │                    │
   ┌────┴─────┐        ┌─────┴─────┐        ┌────┴──────┐
   │  Config  │        │ Identity  │        │ Database  │
   │config.js │        │identity.js│        │database.js│
   └──────────┘        └───────────┘        └───────────┘
        │                    │                    │
        └────────────────────┼────────────────────┘
                             │
        ┌────────────────────┼────────────────────┐
        │                    │                    │
   ┌────┴─────┐        ┌─────┴─────┐        ┌────┴──────┐
   │ Document │        │  Network  │        │   Sync    │
   │document.js│       │network.js │        │  sync.js  │
   └──────────┘        └───────────┘        └───────────┘
        │                    │                    │
        └────────────────────┼────────────────────┘
                             │
              ┌──────────────┼──────────────┐
              │              │              │
         ┌────┴────┐   ┌─────┴────┐   ┌────┴────┐
         │ Access  │   │    AI    │   │UI Bridge│
         │access.js│   │  ai.js   │   │ipcMain  │
         └─────────┘   └──────────┘   └─────────┘
```

### Message type examples

```javascript
// /core/messages.js — the only shared contract
const MSG = {
  // Document
  DOC_INSERT_NODE:  'doc:insert_node',
  DOC_DELETE_NODE:  'doc:delete_node',
  DOC_MOVE_NODE:    'doc:move_node',
  DOC_ADD_TAG:      'doc:add_tag',
  DOC_SAVED:        'doc:saved',
  DOC_LOADED:       'doc:loaded',

  // Network
  NET_PEER_FOUND:         'net:peer_found',
  NET_PEER_CONNECTED:     'net:peer_connected',
  NET_PEER_DISCONNECTED:  'net:peer_disconnected',
  NET_HANDSHAKE_DONE:     'net:handshake_done',

  // Sync
  SYNC_PUSH:          'sync:push',
  SYNC_PUSH_DONE:     'sync:push_done',
  SYNC_PULL:          'sync:pull',
  SYNC_PULL_PROGRESS: 'sync:pull_progress',
  SYNC_PULL_DONE:     'sync:pull_done',

  // AI
  AI_QUERY:       'ai:query',
  AI_TOOL_CALL:   'ai:tool_call',
  AI_TOOL_RESULT: 'ai:tool_result',
  AI_RESPONSE:    'ai:response',
};
```

---

## Day-by-Day Build Order

### Phase 0 — Foundation (Days 1–2)
No UI. No networking. Pure logic and data.

**Day 1: Control Station + Config + Identity**
- `core/station.js` — EventEmitter hub, setMaxListeners(50)
- `core/messages.js` — all MSG constants
- `core/config.js` — reads/writes config.json (workspace name, port, paths)
- `core/identity.js` — generates user_id and peer_id on first run, persists to config
- `main.js` — Electron entry point, loads all core modules
- ✓ Milestone: Station running, IDs generated, config written to disk

**Day 2: Database module**
- `core/database.js` — better-sqlite3, full schema
- Tables: users, racks, shelves, pages, peers, tags, node_tags
- All CRUD via station messages (never called directly)
- Test via Node script: create rack → create shelf → create page → verify
- ✓ Milestone: Full schema working, verified without UI

---

### Phase 1 — Document Runtime (Days 3–4)

**Day 3: Document operations API**
- `core/document.js` — page.json read/write
- `insert_node(type, content, parent_id, order)` 
- `delete_node(node_id)`
- `move_node(node_id, new_parent_id, new_order)`
- `add_tag(node_id, tag)`
- Undo stack using Immer structural sharing
- All ops emit DOC_SAVED after writing
- Test via Node script
- ✓ Milestone: Create page.json, insert blocks, save, reload — content intact

**Day 4: Electron UI shell — wire to real data**
- Port HTML prototype into Electron renderer
- `ipcMain` bridge: all IPC messages forward to station, station events forward to IPC
- My Racks sidebar reads real SQLite (racks table)
- Block editor writes real page.json via document module
- ✓ Milestone: Type content, close app, reopen — content persists

---

### Phase 2 — Network Layer (Days 5–6)

**Day 5: TCP server + UDP peer discovery**
- `core/network.js`
- TCP server on configured port (default 45678)
- UDP broadcast `HELLO` packet every 30 seconds
- UDP listener: parse response → emit NET_PEER_FOUND
- TCP peer handshake: exchange peer_ids
- ✓ Milestone: Two machines on same WiFi discover each other. Peers panel shows them.

**Day 6: Peers panel wired + peer persistence**
- Save discovered peers to peers.db
- Manual add-peer form → TCP handshake → save
- Online/offline status via periodic ping
- Peers panel reads real peer list
- ✓ Milestone: Add peer by IP, persists across restart, status dot works

---

### Phase 3 — Sync Engine (Days 7–8)

**Day 7: Push side**
- `core/sync.js`
- File manifest generator: hash (SHA-256) every file in `shelf/content/`
- Write manifest to `shelf/versions/v{N}.json`
- Increment version in `.shelf.json`
- Broadcast push announcement to all connected allowed peers over TCP
- ▲ push button triggers real push
- ✓ Milestone: Push a version. Another machine receives the announcement.

**Day 8: Pull side**
- Request manifest from peer via TCP
- Hash diff: which files are missing or changed
- Download only changed files (chunked TCP transfer)
- Update local `.shelf.json` to new version
- ▽ pull button + progress indicator in Library panel
- ✓ Milestone: Full push → pull cycle between two machines on same WiFi

---

### Phase 4 — Access Control (Day 9)

**Day 9: Connect + Library panels + access.js**
- `core/access.js` — reads/writes `allowed_users` in `.shelf.json`
- Connect panel: add/remove peers from a shelf's allowed list
- Share a shelf → visibility becomes "shared" → appears in Library
- Peers not in allowed_users get TCP refused on pull attempt
- Library panel (Shared to Others / Shared to Me) reads real data
- ✓ Milestone: Share a shelf to peer A. Peer B tries to pull → refused.

---

### Phase 5 — AI (CROW) (Days 10–11)

**Day 10: Core agent loop**
- `core/ai.js` — Claude API + tool_use
- Tool definitions matching the document operations:
  - `insert_node(type, content, parent_id)`
  - `delete_node(node_id)`
  - `add_tag(node_id, tag)`
  - `search_pages(query)` → scans page.json files
  - `list_shelves()` → reads DB
- Inject current page tree as context on every call
- Tool execution loop: model calls tool → execute → result back → loop
- CROW chatbar wired to real Claude API
- ✓ Milestone: CROW inserts blocks and tags them autonomously

**Day 11: Shelf-aware CROW tools**
- `pull_shelf(shelf_id)` → emits SYNC_PULL
- `create_page(shelf_id, title)` → emits DB_CREATE_PAGE
- `get_peer_list()` → reads peers.db
- ✓ Milestone: "Pull the chemistry shelf and create a summary page" → CROW does it all

---

### Phase 6 — Window Embedding (Day 12)

**Day 12: PDF, video, web apps**
- PDF.js: `image` node type with `ref` → renders full PDF in panel
- HTML5 video: `video` node type → plays any Chromium-supported format
- Electron BrowserView: embed any URL as a live panel
- ✓ Milestone: Open a PDF inside a page panel. Open a web tool inside a panel.

---

### Phase 7 — Polish + Ship (Days 13–14)

**Day 13: Error handling + end-to-end test**
- Error toasts for: peer offline, pull failed, push refused
- Loading states on pull progress
- Test full flow on a second physical machine

**Day 14: electron-builder + installer**
```bash
npx electron-builder --win   # → Structra-Setup-1.0.0.exe
npx electron-builder --mac   # → Structra-1.0.0.dmg
npx electron-builder --linux # → Structra-1.0.0.AppImage
```
- ✓ Milestone: Someone else installs the .exe, discovers your machine on WiFi, pulls a shelf, CROW modifies their page. Shipped.

---

## Module Dependency Table

| Module | Depends on | Talks to (via station) |
|--------|-----------|----------------------|
| station.js | nothing | everything |
| config.js | nothing | station |
| identity.js | config | station |
| database.js | config | station |
| document.js | config | station (reads db:result) |
| network.js | identity, config | station |
| sync.js | config | station (uses net:*, db:*, doc:*) |
| access.js | config | station (uses db:*) |
| ai.js | config | station (calls doc:*, sync:*, db:*) |
| ipcMain bridge | station | renderer (React UI) |

---

## File Structure

```
structra/
├── main.js                    ← Electron entry, loads all core modules
├── preload.js                 ← contextBridge for IPC
├── core/
│   ├── station.js             ← EventEmitter hub
│   ├── messages.js            ← all MSG constants
│   ├── config.js              ← config.json R/W
│   ├── identity.js            ← user_id, peer_id
│   ├── database.js            ← SQLite, all tables
│   ├── document.js            ← page.json operations
│   ├── network.js             ← TCP + UDP
│   ├── sync.js                ← push/pull/manifest
│   ├── access.js              ← allowed_users
│   └── ai.js                  ← Claude API + tools
├── renderer/                  ← React app (existing HTML prototype)
│   ├── src/
│   │   ├── App.jsx
│   │   ├── store/zustand.js   ← global state
│   │   ├── panels/
│   │   │   ├── MyRacks.jsx
│   │   │   ├── Library.jsx
│   │   │   ├── Peers.jsx
│   │   │   ├── Connect.jsx
│   │   │   ├── Users.jsx
│   │   │   └── Settings.jsx
│   │   └── editor/
│   │       ├── BlockTree.jsx
│   │       └── renderers/
│   └── index.html
├── data/
│   ├── structra.db            ← SQLite
│   ├── peers.db               ← peer phonebook
│   └── config.json
└── racks/                     ← file system mirror
    └── physics/
        └── thermodynamics/
            ├── .shelf.json
            ├── content/
            └── versions/
```

---

## Key Insight

The HTML prototype you already have is your UI. You do not need a "UI first" strategy. The bottleneck is the backend architecture. Start with the station and work inward. Every day ends with a module that is testable in isolation. By day 8 you have push and pull working between two real machines. Everything after that is layering on top of a solid foundation.
