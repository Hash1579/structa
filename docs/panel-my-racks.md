# My Racks — Icon Reference

**Strip position:** 2  
**Icon:** Three horizontal stacked bars (rack/layer icon)  
**Keyboard shortcut (planned):** `Ctrl+1`

---

## What it is

My Racks is the **primary workspace** — your private knowledge store. Every rack, shelf, and page you create lives here. This is the only panel where you can create, rename, delete, and edit content freely.

It maps directly to the file system:

```
~/structra/racks/
    physics/
        thermodynamics/
            heat-treatment-of-metals/
                page.json
                assets/
        wave-mechanics/
    materials/
        metals/
        ceramics/
    chemistry/
        kinetics/
```

Every action in this panel — creating a rack, adding a shelf, writing a page — creates or modifies actual files and folders on disk simultaneously.

---

## Sidebar 1 — Rack list

The left sidebar shows all your racks as collapsible accordion sections.

### Rack row anatomy

```
▸  ⚛  Physics          +
```

- **Arrow** — collapses/expands the shelf list below
- **Icon** — emoji, set when creating the rack (default 📁)
- **Name** — editable via right-click (planned)
- **+ button** — appears on hover, creates a new shelf inside this rack

### Creating a new rack

Click the **+** button in the sidebar 1 header (top right of "My Racks" label row). An inline text input appears at the top of the rack list. Type a name and press Enter. The rack is created immediately with:

```
structra.db  ← new row in racks table
~/structra/racks/<rack-name>/  ← folder created on disk
```

Press Escape to cancel without creating.

### Creating a new shelf

Click the dim **+** that appears on the right of any rack row when hovering. An inline input appears at the bottom of that rack's shelf list. Type a name and press Enter. The shelf is created with:

```
structra.db  ← new row in shelves table
~/structra/racks/<rack>/<shelf>/  ← folder created on disk
~/structra/racks/<rack>/<shelf>/.shelf.json  ← metadata file
```

`.shelf.json` initial content:
```json
{
  "id": "shelf_xxxx",
  "name": "Thermodynamics",
  "owner": "user_4xk2m9",
  "visibility": "private",
  "version": 1,
  "created": "2026-06-03"
}
```

---

## Shelf row anatomy

```
🌡 Thermodynamics   ▲  v26
```

- **Icon** — shelf type indicator
- **Name** — shelf name
- **▲ push triangle** — only visible on shelves that are shared (visibility = "shared"). Amber coloured. Clicking opens the Push confirmation popover.
- **Version badge** — `v26` — current published version in monospace. Only visible on shelves that have been pushed at least once.

### Private shelf (no sharing)

```
🌡 Thermodynamics        v12
```

No push triangle. Version badge is dimmer (`var(--s5)` background). Version still increments locally on each manual push.

### Shared shelf (in Connect)

```
🌡 Thermodynamics   ▲   v26
```

Push triangle is amber. Shelf also appears in Library → Shared to Others.

---

## Sidebar 2 — Page list

Shows all pages inside the selected shelf. Click any page to open it in the content panel.

Header shows:
- Shelf name as label
- **+** button to add a new page
- **||** button to collapse sidebar 2

The `+` creates a new untitled page:
```
structra.db  ← new row in pages table
~/structra/racks/<rack>/<shelf>/<page-id>/
    page.json  ← empty node tree
```

---

## Content panel — Page view

### Cover image (top)

A 200px tall gradient placeholder. Clicking it or the "Change cover" button (appears on hover, bottom right) will open a file picker in the real app. Cover image is stored as an asset reference in `page.json`.

### Page title

Serif font, 44px, contenteditable textarea. Auto-resizes. Stored in `pages.title` in the database. Also reflected in the breadcrumb.

### Tags row

Below the title, before the first block. Inline amber tag chips. Click `+ tag` to open the tag palette. Tags are stored in both:
- `page.json` inline on each node
- `node_tags` table in SQLite for fast cross-page search

### Block tree

The full document editor. Supported block types:

| Type | Appearance |
|------|-----------|
| `h1` | Serif, 29px |
| `h2` | Serif italic, 21px |
| `h3` | Sans bold, 15px |
| `text` | Sans, 13px, secondary colour |
| `bullet_item` | Indented with · |
| `formula_static` | Monospace, amber, left border |
| `callout` | Card with left border, emoji prefix |
| `toggle` | Expandable with ▸ arrow |
| `divider` | Gradient line with amber centre glow |

Each block has:
- **Drag handle** `⠿` — appears left on hover, for reordering
- **+ tag button** — appears further left on hover, opens tag palette for that block

Type `/` in any text block to open the command palette (planned full implementation).

---

## Folder structure created per page

```
racks/physics/thermodynamics/
└── heat-treatment-of-metals/
    ├── page.json          ← full block tree
    └── assets/
        └── cct-diagram.webp
```

`page.json` structure:
```json
{
  "id": "page_7xm2k",
  "version": 1,
  "updated_at": 1717200000000,
  "nodes": [
    {
      "id": "nd_h1_001",
      "type": "h1",
      "content": "Introduction",
      "tags": ["thermodynamics"],
      "depth": 1,
      "order": 0,
      "children": []
    }
  ]
}
```

---

## Sharing a shelf (right-click flow — planned)

Right-click any shelf in sidebar 1 → **Share** → opens the Connect panel with that shelf pre-selected → add peer IDs → shelf visibility changes from `"private"` to `"shared"` in `.shelf.json` → push triangle ▲ appears.

---

## What My Racks does NOT do

- Show shelves received from others → Library → Shared to Me
- Manage peer access → Connect panel
- Manage peer addresses → Peers panel
- Show global public racks → not in V1

---

## Key design rule

A shelf shared to others is **not removed from My Racks**. It remains fully editable here. Library is a mirror, not a move. You always own your shelves from My Racks.
