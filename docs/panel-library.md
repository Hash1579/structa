# Library — Icon Reference

**Strip position:** 1 (top)  
**Icon:** Open book  
**Keyboard shortcut (planned):** `Ctrl+2`

---

## What it is

Library is the **read-only view of all knowledge flowing across the network**. It shows two special rack sections that are automatically maintained by the system — you never manually add shelves here. They appear and disappear based on sharing activity.

Library does **not** contain your own private racks. Those live in My Racks. Library is purely about the boundary between your knowledge and others'.

---

## Two rack sections

### ▲ Shared to Others

Every shelf you have shared with at least one other peer appears here automatically. The shelf is still visible in My Racks too — it is not moved, it is mirrored. Deleting it from Library view is not possible; to stop sharing, you remove all peers from that shelf in the Connect panel.

Each shelf row shows:
- Shelf name
- **▲ upward triangle** (push button) — amber coloured
- Version badge `v26` — current published version

### ▽ Shared to Me

Every shelf another peer has granted you access to appears here. When a peer assigns your peer ID to their shelf in their Connect panel, the shelf appears in your Shared to Me section the next time your node discovers or connects to theirs.

Each shelf row shows:
- Shelf name
- Owner label (e.g. `Chemistry ← Mihail`)
- **▽ inverted triangle** (pull button) — blue coloured
- Version badge showing **your local version**, not the remote

---

## Sidebar 1 — Rack toggles

Same accordion structure as My Racks:

```
▲ Shared to Others      ← amber rack header
    Thermodynamics  ▲ v26
    Metals          ▲ v19

▽ Shared to Me          ← blue rack header
    Organic Chem    ▽ v25
    Fluid Dynamics  ▽ v8
```

Clicking a shelf in either section opens Sidebar 2 with the pages inside that shelf.

---

## Sidebar 2 — Page list

Shows the pages inside the selected shelf. For Shared to Me shelves, pages are read-only if you only have read permission. The `+` add page button is hidden for shelves you don't own.

---

## Content panel

Identical to the My Racks content panel — cover image, page title, tags row, and the full block tree. The editing controls (drag handles, `+` tag buttons, contenteditable blocks) are visible but will be disabled in a future release when the permission model is enforced.

---

## ▲ Push — how it works

When you click the ▲ triangle on a shelf in Shared to Others:

1. A confirmation popover appears:
   - Shelf name
   - Current version (`v26`)
   - Next version (`v27`)
   - Number of subscribers

2. You confirm → the system:
   - Increments the shelf version in `.shelf.json`
   - Generates a new file manifest (list of files with hashes and sizes)
   - Broadcasts a push announcement to all connected peers: `{ "shelf": "Thermodynamics", "version": 27 }`

3. **Push does NOT transfer files.** It only announces. Subscribers pull on their own schedule.

---

## ▽ Pull — how it works

When you click the ▽ triangle on a shelf in Shared to Me:

1. A confirmation popover appears:
   - Shelf name
   - Your local version (`v25`)
   - Remote version (`v27`)
   - Source peer name

2. You confirm → the system:
   - Requests `.shelf.json` from the owner's peer
   - Requests the file manifest for `v27`
   - Compares file hashes against your local copies
   - Downloads only the files that have changed or are missing
   - Updates your local version to `v27`

The manifest comparison means only delta files transfer — not the entire shelf.

---

## Version numbers explained

```
v25  ← your local copy
v27  ← owner's published version
```

If local = remote, the pull triangle is still shown but the popover will say "Already up to date."

If the owner's node is offline, pull will fail gracefully with an error toast.

---

## What does NOT live here

- Your private racks → My Racks
- Global/public racks → not implemented in V1
- Peer management → Peers panel
- Per-shelf access control → Connect panel

---

## Relationship to other panels

| Panel | Role |
|-------|------|
| My Racks | Owns the source shelves that appear in "Shared to Others" |
| Connect | Controls which peers are in the allowed list for each shelf |
| Peers | Provides the peer node list that Connect draws from |
| Library | Displays the result of all sharing activity, read-only view |
