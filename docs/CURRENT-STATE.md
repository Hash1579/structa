# Structra — Current State
> Last updated: 2026-06-10 · Edit after every meaningful change.

---

## Project
Peer-to-peer knowledge management desktop app — Notion (content) + GitHub (versioning) + Discord (access) in one local-first Electron package.

---

## Stack — Decided
| Layer | Choice |
|---|---|
| Shell | Electron 30 |
| UI | HTML/CSS/JS prototype → React + Zustand (production) |
| Backend | Node.js (main process) |
| Database | better-sqlite3 (structra.db + peers.db) |
| P2P Local | UDP broadcast port 47474 + TCP port 45678 |
| P2P Global | WebSocket signaling + WebRTC via simple-peer |
| AI | Claude claude-sonnet-4-5, tool_use loop |
| Formula rendering | KaTeX — faster than MathML, offline, consistent |
| Shipping | electron-builder → .exe / .dmg / .AppImage |

---

## Built ✓

### Architecture
- Control Station (EventEmitter hub), zero cross-module imports
- Full MSG constants (~60 message types across all modules)
- Boot order: Config → Identity → Database → Document → Network → Sync → Access → AI → Bridge

### Core Modules (v3 — all updated, production-ready drafts)
- `core/station.js` — EventEmitter hub with dev logger
- `core/messages.js` — complete MSG constants
- `core/config.js` — config.json R/W, exposes path helpers
- `core/identity.js` — generates `user_id` + `peer_id` (nanoid, permanent)
- `core/database.js` — SQLite schema + CRUD via station messages ⚠️ needs page_counter + page_short_id columns
- `core/document.js` — page.json ops, Immer, undo/redo ⚠️ paths need updating to pages/BED.json
- `core/network-local.js` — UDP broadcast + TCP server, IPs hidden from UI
- `core/network-global.js` — WebSocket signaling + WebRTC DataChannel
- `core/sync.js` — push/pull, SHA-256 manifest, file transfer ⚠️ _scanDir needs updating
- `core/access.js` — allowed_users in .shelf.json, inline access check
- `core/ai.js` — Claude tool_use loop, 10 tools
- `main.js` — Electron entry, boot sequence, window creation
- `preload.js` — contextBridge: window.structra = { emit, on, once, MSG }
- `signaling-server/server.js` — 50-line WebSocket, deploy to Railway

### UI
- `structra-final.html` — 892-line 6-panel shell, all IDs wired
- `renderer-bindings.js` — full IPC bindings, block tree renderer, push/pull, CROW, toasts
- `package.json` — dependencies + electron-builder config

### Documentation
- `IMPLEMENTATION.md` · `BUILD-ORDER.md` · `ARCHITECTURE.md` · 6× `docs-*.md`

### New in v3
- `core/window-manager.js` — process spawn, stdout/stderr stream, write window config + table files
- `core/network-index.js` — unified network start/stop, live mode switching
- `renderer/slash-palette.js` — full slash command palette (all 16 commands), formula editor, table builder, window config dialog
- `renderer/node-renderers.js` — all 14 node type renderers (H1-H3, text, bullet, number, toggle, callout, divider, formula/KaTeX, image, video, table, window)
- `preload.js` (v3) — added `window.electronAPI` (openFile, readFile, writeWindowConfig, writeTable, sendStdin, onStdout, onStderr, onWindowClosed)
- `main.js` (v3) — window manager in boot, all ipcMain handlers for electronAPI, window stream forwarding
- `index.html` — KaTeX CDN injected, node-renderers.js + slash-palette.js script tags added

---

## Shelf Folder Structure — CONFIRMED SPEC

```
racks/[rack-slug]/[shelf-slug]/
├── .shelf.json          ← access control, version, allowed_users
├── metadata.json        ← live shelf index (topics, tags, links)
├── pages/               ← FLAT — all page files (pages/BED.json, pages/DAC.json)
├── images/              ← all images referenced by any page in this shelf
├── videos/
├── tables/              ← JSON table data files
├── formulas/            ← KaTeX .tex files
├── widgets/             ← future: interactive widget definitions
├── windows/             ← embedded OS app window configs
└── versions/            ← push manifests (v1.json … v26.json)
```

**Rule:** When a user uploads a file via `/image`, `/video`, `/table` etc., it goes directly into the corresponding shelf folder. The renderer fetches from there. No per-page asset subfolders.

---

## Page & Topic ID System — DECIDED

```
ACYBED
├── ACY  = Topic ID  (base-26 counter per page,  auto-assigned on H1/H2 node creation)
└── BED  = Page ID   (base-26 counter per shelf, auto-assigned on page creation)
```

- Base-26: A=1, B=2 … Z=26, AA=27 … ZZZ = 17,576 max. Enough for any shelf.
- IDs are permanent — deletion never recycles an ID.
- Page ID stored in `pages.page_short_id` in SQLite + as filename `pages/BED.json`.
- Topic ID stored in `metadata.json` only — not in SQLite.

---

## Page Format (from docx spec)
- H1 = page name (chapter title) — one per page
- H2 = topic heading — gets a topic ID (ACY)
- H3 = subtopic heading — child of H2
- Content nodes (text, image, formula, table, window) attach under headings
- One book chapter = one page. One research paper = one page.

---

## metadata.json — Shelf Index (CONFIRMED SPEC)
```json
{
  "shelf_id": "shelf_3np8q",
  "shelf_name": "Thermodynamics",
  "version": 26,
  "updated": "2026-06-03T14:22:00Z",
  "pages": { "BED": "Kinematics", "DAC": "Dynamics" },
  "topics": {
    "ACYBED": {
      "name": "Projectile Motion",
      "page": "BED",
      "tags": ["TAG001", "TAG002"],
      "linked": ["DEFDAC"],
      "subtopics": ["JKLBED"],
      "comments": "Two-dimensional motion under gravity."
    }
  },
  "tags": { "TAG001": "Motion", "TAG002": "Trajectory" }
}
```
- **Live copy** (`metadata.json`) — updates on every node insert/delete. Used for local search + CROW context.
- **Snapshot copy** (inside `versions/vN.json`) — rebuilt on every Push. Used for sync and remote lookup.

---

## Slash Command System — NEW (not yet built)

| Command | Action | File destination |
|---|---|---|
| `/image` | File picker → copy to shelf | `images/filename.ext` |
| `/video` | File picker → copy to shelf | `videos/filename.ext` |
| `/table` | Table builder → save JSON | `tables/ACYBED-001.json` |
| `/katex` | Inline KaTeX editor | `formulas/ACYBED-001.tex` |
| `/formula` | Alias for `/katex` | same |
| `/window` | App config dialog | `windows/ACYBED-001.json` |
| `/matlab` | `/window` preset for MATLAB | same |
| `/h1` `/h2` `/h3` | Insert heading node | inline in page |
| `/divider` | Insert divider | inline in page |
| `/callout` | Insert callout | inline in page |

Slash palette opens on `/` keypress in any text block. Filter by typing. Escape to close.

---

## Windows System — DECIDED (not yet built)

**What "windows" are:** Embedded OS application windows that run inside a page panel. Not part of the page node tree — they float/overlay within the content area.

**How it works:**
1. User types `/window` or `/matlab` → config dialog appears (app path, file, layout)
2. Config saved to `windows/ACYBED-001.json`:
```json
{
  "id": "ACYBED-001",
  "app": "matlab",
  "exec": "C:/Program Files/MATLAB/R2024a/bin/matlab.exe",
  "args": ["-r", "run('script.m')"],
  "layout": "split",
  "panels": ["input", "output"]
}
```
3. A "window node" is inserted in the page tree with `ref: "ACYBED-001"`
4. User clicks ▶️ on the window block
5. Electron spawns the process in background
6. On Windows: `SetParent(appHwnd, electronPanelHwnd)` via `ffi-napi` to embed the window
7. Two panels render side-by-side inside the content area: input (app UI) + output (stdout / result)
8. Window panels are NOT content nodes — they are overlays positioned within the page area

**V1 scope:** Spawn process + show output in a text panel. Full OS window embedding (SetParent) is V2.

---

## Conflicts — Resolved vs Outstanding

| # | Conflict | Status | Decision |
|---|---|---|---|
| 1 | Folder structure: `content/[id]/page.json` vs `pages/BED.json` | ✅ Resolved | Use `pages/BED.json` — update document.js, database.js, sync.js |
| 2 | Topic ID: nanoid `nd_a8f7d2` vs `ACYBED` base-26 | ✅ Resolved | Use base-26 for H1/H2 nodes in metadata.json, keep nanoid for internal DB ops |
| 3 | metadata.json — not built yet | ✅ Resolved | Build `core/metadata.js` before `core/document.js` |
| 4 | Asset folders: per-page vs shelf-level | ✅ Resolved | Shelf-level `images/ videos/ tables/ formulas/` |
| 5 | sync.js _scanDir targets | ✅ Resolved | Scan `pages/ images/ videos/ tables/ formulas/` |
| 6 | Formula format: KaTeX vs MathML | ✅ Resolved | KaTeX — faster, offline, consistent |
| 7 | Table storage format | ✅ Resolved | JSON in `tables/` |
| 8 | Python renderer | ✅ Resolved | React/JS — fully capable |
| 9 | Window node implementation | ✅ Resolved | Config in `windows/`, V1 = spawn + stdout, V2 = OS window embed |
| 10 | Slash command palette | ✅ Resolved | New UI component, slash triggers palette |

---

## Modules Still Needed (not yet written)

| Module | Purpose |
|---|---|
| `core/metadata.js` | Live shelf index R/W, snapshot on push, CROW query layer |
| `core/ids.js` | Base-26 counter, page ID + topic ID generation, collision-safe |
| `renderer/SlashPalette.jsx` | `/command` UI — filter, select, trigger action |
| `renderer/WindowPanel.jsx` | ▶️ button, process spawn, output display |
| `renderer/FormulaNode.jsx` | KaTeX render inside block tree |
| `renderer/TableNode.jsx` | JSON table renderer inside block tree |

---

## Code Changes Required Before Day 1 Coding

1. **`core/database.js`** — add `page_short_id TEXT` + `page_counter INTEGER DEFAULT 0` to shelves + pages tables
2. **`core/document.js`** — change path: `pages/${shortId}.json` relative to shelf folder
3. **`core/sync.js`** — update `_scanDir` to target `pages/`, `images/`, `videos/`, `tables/`, `formulas/`
4. **Write `core/ids.js`** — base-26 generator, topic ID assigner
5. **Write `core/metadata.js`** — before document.js, not after

---

## Next Steps (immediate)
1. Write `core/ids.js` — base-26 counter utility
2. Write `core/metadata.js` — live index + push snapshot
3. Patch `core/database.js` — add new columns
4. Patch `core/document.js` — new paths
5. Patch `core/sync.js` — new scan targets
6. Then begin Day 1 build

---

## Future Upgrades (Backlog)
- OS window embedding via SetParent (Win32 / macOS) — V2
- Full slash command palette with all node types
- Graph view — linked topics as node graph via metadata.json `linked[]`
- Roles engine (Editor / Reviewer) — Phase 7
- Global shelf registry — public discovery
- TURN relay for corporate firewalls
- Review Rack — version approval workflow
- Auto-sync on peer reconnect
- Notification badge on Connect icon
- Keyboard shortcuts (Ctrl+K palette, Ctrl+1–6 panels)
- Export workspace as zip
- metadata.json search API: `find_topic()`, `find_related()`, `find_page()`
- Multiple MATLAB / simulation windows per page
- Widget system (interactive calculators, sliders) — Phase 8+

---

## Milestone Tracker
| Day | Module | Status |
|---|---|---|
| Pre | ids.js + metadata.js + patch 3 files | ✅ Done |
| 1 | Station + Config + Identity | ⬜ Not started |
| 2 | Database | ⬜ Not started |
| 3 | Document Runtime | ⬜ Not started |
| 4 | Electron shell + UI wire | ⬜ Not started |
| 5 | Network: Local (UDP/TCP) | ⬜ Not started |
| 6 | Network: Global (WebRTC) + deploy signaling | ⬜ Not started |
| 7 | Sync: Push side | ⬜ Not started |
| 8 | Sync: Pull side | ⬜ Not started |
| 9 | Access + Connect + Library | ⬜ Not started |
| 10 | CROW core (Claude API + tools) | ⬜ Not started |
| 11 | CROW shelf tools + metadata queries | ⬜ Not started |
| 12 | Slash palette + KaTeX + Table nodes | ⬜ Not started |
| 13 | Window node V1 (spawn + stdout) | ⬜ Not started |
| 14 | electron-builder + .exe + end-to-end test | ⬜ Not started |

> Status: ⬜ Not started · 🔄 In progress · ✅ Done · ❌ Blocked
