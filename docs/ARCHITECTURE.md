# Structra — Database Architecture & Tech Stack

---

## 1. Mental Model First

Before tables, the conceptual hierarchy:

```
Workspace (one per instance)
└── Rack              (a subject domain — "Physics")
    └── Shelf         (a sub-topic — "Thermodynamics")
        └── Page      (a document — "Heat Treatment of Metals")
            └── Node  (a block — heading, text, image, formula…)
                └── Tag  (semantic label on any node)
```

Permissions live at the **Shelf** level.  
Roles are global and reused across shelves.  
Users are assigned roles; roles are assigned to shelves with read/edit flags.

---

## 2. Entity Definitions

### 2.1 `users`

```sql
CREATE TABLE users (
  id           TEXT PRIMARY KEY,          -- nanoid, e.g. "usr_4xk2m9"
  name         TEXT NOT NULL,
  email        TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,            -- bcrypt hash, never plaintext
  avatar_emoji TEXT DEFAULT '👤',
  created_at   INTEGER NOT NULL,          -- unix timestamp ms
  updated_at   INTEGER NOT NULL
);
```

**Notes:**
- `id` uses nanoid (not auto-increment) so IDs are portable across instances
- `password_hash` is bcrypt with cost factor ≥ 12
- No roles stored here — roles are a join table

---

### 2.2 `roles`

```sql
CREATE TABLE roles (
  id           TEXT PRIMARY KEY,          -- "role_admin", "role_editor" etc
  name         TEXT NOT NULL UNIQUE,      -- "Admin", "Editor", "Reviewer"
  description  TEXT,
  can_manage_users  INTEGER DEFAULT 0,   -- boolean: 0 or 1
  can_create_racks  INTEGER DEFAULT 0,
  created_at   INTEGER NOT NULL
);
```

**Built-in roles (seeded on first run):**

| id | name | can_manage_users | can_create_racks |
|----|------|-----------------|-----------------|
| role_admin | Admin | 1 | 1 |
| role_editor | Editor | 0 | 0 |
| role_reviewer | Reviewer | 0 | 0 |

---

### 2.3 `user_roles`

```sql
CREATE TABLE user_roles (
  user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id   TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, role_id)
);
```

A user can hold multiple roles. The most permissive wins.

---

### 2.4 `racks`

```sql
CREATE TABLE racks (
  id           TEXT PRIMARY KEY,          -- "rack_9km2x"
  name         TEXT NOT NULL,
  icon         TEXT DEFAULT '📁',         -- emoji
  owner_id     TEXT NOT NULL REFERENCES users(id),
  folder_path  TEXT NOT NULL,             -- "racks/physics" — relative to workspace root
  sort_order   INTEGER DEFAULT 0,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
```

**File system mirror:**
```
workspace/
└── racks/
    ├── physics/
    ├── materials/
    └── chemistry/
```

Each rack folder is created/renamed when the rack record changes.

---

### 2.5 `shelves`

```sql
CREATE TABLE shelves (
  id           TEXT PRIMARY KEY,          -- "shelf_3np8q"
  rack_id      TEXT NOT NULL REFERENCES racks(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  icon         TEXT DEFAULT '📂',
  folder_path  TEXT NOT NULL,             -- "racks/physics/thermodynamics"
  sort_order   INTEGER DEFAULT 0,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
```

**File system mirror:**
```
racks/physics/
├── thermodynamics/
├── wave-mechanics/
└── electromagnetism/
```

---

### 2.6 `shelf_permissions`

This is the core of the permission model.  
Permissions are per **shelf × role**, not per user directly.

```sql
CREATE TABLE shelf_permissions (
  shelf_id   TEXT NOT NULL REFERENCES shelves(id) ON DELETE CASCADE,
  role_id    TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  can_read   INTEGER DEFAULT 1,           -- 1 = yes
  can_edit   INTEGER DEFAULT 0,
  PRIMARY KEY (shelf_id, role_id)
);
```

**To answer "can user X edit shelf Y":**
```sql
SELECT sp.can_edit
FROM shelf_permissions sp
JOIN user_roles ur ON ur.role_id = sp.role_id
WHERE sp.shelf_id = ? AND ur.user_id = ?
  AND sp.can_edit = 1
LIMIT 1;
```

If any matching row exists → user can edit.

---

### 2.7 `pages`

```sql
CREATE TABLE pages (
  id           TEXT PRIMARY KEY,          -- "page_7xm2k"
  shelf_id     TEXT NOT NULL REFERENCES shelves(id) ON DELETE CASCADE,
  title        TEXT NOT NULL DEFAULT 'Untitled',
  icon_emoji   TEXT DEFAULT '📄',
  cover_ref    TEXT,                      -- path to cover image file or null
  sort_order   INTEGER DEFAULT 0,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
```

**File system mirror:**
Each page maps to a `page.json` file inside its shelf folder:
```
racks/physics/thermodynamics/
├── heat-treatment-of-metals/
│   └── page.json
└── carnot-cycle/
    └── page.json
```

`page.json` stores the full node tree for that page (see §2.8).

---

### 2.8 `page.json` — Node Tree (document runtime)

This is **not a database table** — it is the content file on disk.  
The DB stores the page record; the file stores the content.

```json
{
  "id": "page_7xm2k",
  "version": 1,
  "updated_at": 1717200000000,
  "nodes": [
    {
      "id": "nd_h1_001",
      "type": "h1",
      "content": "Introduction to Heat Treatment",
      "tags": ["thermodynamics", "heat-treat"],
      "depth": 1,
      "order": 0,
      "children": ["nd_txt_001", "nd_h2_001"]
    },
    {
      "id": "nd_txt_001",
      "type": "text",
      "content": "Heat treatment is a controlled process…",
      "tags": [],
      "depth": 1,
      "order": 1,
      "children": []
    },
    {
      "id": "nd_h2_001",
      "type": "h2",
      "content": "Phase Transformations",
      "tags": ["phase-change"],
      "depth": 2,
      "order": 2,
      "children": ["nd_h3_001"]
    },
    {
      "id": "nd_img_001",
      "type": "image",
      "ref": "assets/cct-diagram.webp",
      "caption": "CCT Diagram — Fe-C Phase",
      "tags": ["diagram"],
      "depth": 2,
      "order": 5,
      "children": []
    },
    {
      "id": "nd_div_001",
      "type": "divider",
      "tags": [],
      "depth": 1,
      "order": 6,
      "children": []
    }
  ]
}
```

**Supported node types:**

| type | content field | has children |
|------|--------------|-------------|
| `h1` | string | yes |
| `h2` | string | yes |
| `h3` | string | yes |
| `text` | string | no |
| `bullet_item` | string | no |
| `number_item` | string | no |
| `toggle` | string (label) | yes |
| `formula_static` | string (LaTeX/text) | no |
| `image` | — | no |
| `callout` | string | no |
| `divider` | — | no |

---

### 2.9 `tags` (normalised)

For fast search and cross-page tag queries, tags are stored in the DB as well as inline in `page.json`.

```sql
CREATE TABLE tags (
  id    TEXT PRIMARY KEY,                 -- "tag_thermodynamics"
  name  TEXT NOT NULL UNIQUE             -- "thermodynamics"
);

CREATE TABLE node_tags (
  page_id  TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  node_id  TEXT NOT NULL,                -- matches id in page.json
  tag_id   TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (page_id, node_id, tag_id)
);
```

When a tag is added in the UI:
1. Insert into `tags` if not exists
2. Insert into `node_tags`
3. Update `page.json` inline array

---

### 2.10 `assets`

```sql
CREATE TABLE assets (
  id          TEXT PRIMARY KEY,           -- "ast_2mn8x"
  page_id     TEXT REFERENCES pages(id) ON DELETE SET NULL,
  filename    TEXT NOT NULL,
  mime_type   TEXT NOT NULL,
  file_path   TEXT NOT NULL,             -- relative: "racks/physics/.../assets/cct.webp"
  size_bytes  INTEGER,
  created_at  INTEGER NOT NULL
);
```

---

## 3. Full Schema Relationships

```
users ──< user_roles >── roles ──< shelf_permissions >── shelves ──< pages
                                                          shelves >── racks
pages ──< node_tags >── tags
pages ──< assets
```

---

## 4. Complete Folder Structure

```
workspace/
├── structra.db                    ← SQLite database (all metadata)
├── racks/
│   ├── physics/
│   │   ├── thermodynamics/
│   │   │   ├── heat-treatment-of-metals/
│   │   │   │   ├── page.json
│   │   │   │   └── assets/
│   │   │   │       └── cct-diagram.webp
│   │   │   └── carnot-cycle/
│   │   │       └── page.json
│   │   └── wave-mechanics/
│   │       └── ...
│   └── materials/
│       └── metals/
│           └── ...
└── config.json                    ← workspace settings, theme, version
```

---

## 5. Technology Options

### Setup A — Desktop App (Recommended for solo / small team)
**Tauri + React + SQLite**

| Layer | Technology | Why |
|-------|-----------|-----|
| Shell | **Tauri** (Rust) | 10× lighter than Electron, native file system access |
| Frontend | **React + Vite** | Fast iteration, large ecosystem |
| State | **Zustand** | Minimal, perfect weight for a tree editor |
| Styling | **Tailwind CSS** | No component library conflicts |
| Database | **SQLite** via `tauri-plugin-sql` | Zero config, single file, embedded |
| File I/O | Tauri `fs` commands | Native read/write for `page.json` |
| Math | **KaTeX** (CDN) | Formula rendering, tiny |
| Drag & Drop | **@dnd-kit/core** | Tree-compatible, actively maintained |

**Pros:** Works offline, no server needed, single distributable binary, fast  
**Cons:** Desktop only, no browser access, Rust learning curve for backend commands  
**Best for:** A focused tool you install and run — like Obsidian

---

### Setup B — Local Web Server (Access from browser on your network)
**Fastify + SQLite + React**

| Layer | Technology | Why |
|-------|-----------|-----|
| Runtime | **Node.js** | Simple, JS all the way through |
| Server | **Fastify** | Faster than Express, schema-validated routes |
| Database | **better-sqlite3** | Synchronous SQLite, dead simple API |
| ORM | None — raw SQL | Keeps the schema transparent and explicit |
| Frontend | **React + Vite** | Same as above |
| State | **Zustand + React Query** | Zustand for UI, React Query for server state |
| Styling | **Tailwind CSS** | |
| Auth | **jose** (JWT) | Lightweight, no Passport overhead |
| File I/O | Node.js `fs/promises` | Direct |

**Pros:** Works in any browser on your network, easy to share with a team on LAN, simple deployment  
**Cons:** Requires Node running as a server, slightly more setup than Tauri  
**Best for:** Lab/team environment on a local network, no cloud needed

---

### Setup C — Self-Hosted Web App (Cloud or VPS, multi-user)
**Next.js + PostgreSQL + Prisma**

| Layer | Technology | Why |
|-------|-----------|-----|
| Framework | **Next.js 15** (App Router) | Full-stack in one project, API routes built-in |
| Database | **PostgreSQL** | Production-grade, scales well |
| ORM | **Prisma** | Type-safe, auto-generated client, easy migrations |
| Auth | **NextAuth.js** | Battle-tested, supports credentials + OAuth |
| Frontend State | **Zustand** | Same as above |
| Styling | **Tailwind CSS** | |
| File Storage | **Local disk** or **S3-compatible** | Assets for images |
| Deployment | **Railway / Fly.io / self-VPS** | One-click or simple Docker |

**Pros:** Multi-user from day one, accessible anywhere, proper production path  
**Cons:** Needs a server always running, more complex, PostgreSQL setup overhead  
**Best for:** When you want multiple people to access it from different locations

---

## 6. Recommended Order of Build

```
Phase 1 — Racks only (current focus)
  ├── Create workspace + structra.db
  ├── CRUD for racks, shelves, pages
  ├── File system mirror (folder create/rename on record change)
  ├── page.json read/write
  ├── Node tree editor (Enter/Double-Enter, depth, block types)
  └── Tags (inline + normalised DB)

Phase 2 — Users & Permissions
  ├── User table + bcrypt auth
  ├── Roles + shelf_permissions
  └── UI: Users panel, role assign, shelf permission toggle

Phase 3 — Connect (peer sync)
  ├── CROW ID generation
  ├── IP/port sync server
  ├── Role-based access over network
  └── Shelf mirroring protocol
```

---

## 7. Key Design Decisions

**Why SQLite over PostgreSQL for Phase 1?**  
SQLite lives in a single file next to your data. Zero config. Runs embedded in Tauri or Node. For a single-user or small-team tool that isn't cloud-hosted, it is the right choice. Migrate to PostgreSQL when multi-server access becomes a real requirement.

**Why `page.json` files instead of storing nodes in the DB?**  
The document tree changes constantly during editing — every keystroke is a mutation. Writing individual DB rows for each node on every change would be slow and complex. A single JSON file write (debounced 500ms) is fast, atomic, and gives you a human-readable, portable format. The DB stores *metadata* (title, tags, timestamps); the file stores *content*.

**Why nanoid over UUID or auto-increment?**  
nanoid IDs are shorter (`page_7xm2k` vs `550e8400-e29b...`), URL-safe, and generated client-side without a DB round-trip. This matters when you later implement peer sync — IDs must be globally unique across machines without coordination.

**Tag normalisation — why both inline and in DB?**  
Inline tags in `page.json` make the file self-contained and portable. The `node_tags` DB table makes cross-page tag search fast (one SQL query vs scanning every JSON file). Both stay in sync on every save.
