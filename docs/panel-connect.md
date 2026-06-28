# Connect — Icon Reference

**Strip position:** 4  
**Icon:** Three nodes connected by lines (graph/link icon)  
**Keyboard shortcut (planned):** `Ctrl+4`

---

## What it is

Connect is the **access control layer** for your shared shelves. It answers one question: *for each shelf I am sharing, which peers are allowed to pull from it?*

It sits between Peers (who exists) and Library (what is shared). Without Connect, sharing does not happen — adding someone to Peers gives them zero access to your content. You must explicitly grant access here.

---

## Layout

Connect uses:
- **Sidebar 1** — list of your shared shelves (shelves with at least one allowed peer)
- **Content panel** — detail view of the selected shelf: allowed peer list, version info, push button

Sidebar 2 is closed in this panel. The two-column layout (shelf list + shelf detail) provides everything needed without a third level.

---

## Sidebar 1 — Shared shelf list

```
CONNECT

Thermodynamics    3
Metals            1
```

Each row shows:
- Shelf name
- Number of allowed peers (right-aligned, monospace)

Click a shelf row to load its detail in the content panel.

A shelf only appears here if it has been shared — i.e. at least one peer has been added to its `allowed_users`. Purely private shelves do not appear.

---

## Content panel — Shelf detail

```
Thermodynamics
↳ Physics                              v 26  [▲ Push v27]

ALLOWED PEERS
────────────────────────────────────────────────────────
Peer ID          Name              Status
peer_a8f7d2      Mihail Okonkwo    ● Online       ×
peer_b3k9m1      Priya Nair        ● Online       ×
peer_c2p4x8      Research-PC       ○ Offline      ×

[ Paste peer ID (peer_xxxxxx)…              ] [Add]
```

### Version badge and Push button

Shows the current published version of this shelf. The **▲ Push v27** button is the same push action as the triangle in Library and My Racks — it increments the version and announces to all allowed peers that a new version is available.

Push from Connect is the **canonical location** for pushing. The triangles in Library and My Racks are shortcuts that call the same action.

### Allowed peers table

Columns:
- **Peer ID** — the immutable `peer_id`, truncated to fit. Full ID shown on hover (tooltip planned).
- **Name** — human-readable peer name from `peers.db`. If the peer is not in your known peers list, shows the raw ID only.
- **Status** — live connection status. ● green = online (reachable on last poll), ○ grey = offline.
- **× button** — removes this peer from the shelf's `allowed_users`. Takes effect immediately. The peer's local copy of the shelf remains intact on their machine — they just cannot pull new versions.

---

## Adding a peer to a shelf

Paste a `peer_id` into the input at the bottom of the table and click **Add**. The peer ID must:
- Begin with `peer_`
- Be exactly 11 characters total
- Exist in your `peers.db` (validation planned — currently accepts any well-formed ID)

When a peer is added:
1. Their `peer_id` is appended to `allowed_users` in the shelf's `.shelf.json`
2. The shelf's visibility is set to `"shared"` if it was `"private"`
3. The shelf appears in Library → Shared to Others
4. The push triangle ▲ appears on the shelf row in My Racks and Library

```json
{
  "id": "shelf_001",
  "name": "Thermodynamics",
  "owner": "user_4xk2m9",
  "visibility": "shared",
  "version": 26,
  "allowed_users": [
    "peer_a8f7d2",
    "peer_b3k9m1",
    "peer_c2p4x8"
  ]
}
```

---

## Removing a peer from a shelf

Click the **×** button next to their row. The `peer_id` is removed from `allowed_users` in `.shelf.json`. The peer:
- Can no longer pull new versions
- Their local copy of the shelf at the version they last pulled remains intact
- They are not notified (notification system is a future feature)

If all peers are removed, the shelf's visibility reverts to `"private"` and it disappears from Library → Shared to Others and from the Connect sidebar.

---

## Relationship to Peers panel

Connect reads peer names from `peers.db` for display. But peer IDs can be pasted manually — you do not need to have a peer in your phonebook to add them to a shelf. This allows offline sharing: someone sends you their `peer_id` by any means (email, chat), you add it to your shelf, and when their node comes online it discovers it has access.

---

## Push from Connect

The push button in Connect is functionally identical to the ▲ triangles in Library and My Racks. All three call the same action:

1. Increment shelf version in `.shelf.json`
2. Generate file manifest (hash of every file in `content/`)
3. Store manifest in `versions/` folder
4. Broadcast push announcement over TCP to all currently online allowed peers

Offline peers will discover the new version next time they connect via pull.

---

## Offline peers and pull

If a peer is offline at push time, they do not receive the announcement. This is by design — V1 is **pull-based**, not push-based. When the offline peer next comes online and opens their Library → Shared to Me, they will see that their local version is lower than the owner's published version, and can pull manually.

Future versions may add a persistent announcement queue so offline peers catch up automatically on reconnect.

---

## Per-shelf vs per-rack access

In V1, access is granted at the **shelf level**, not at the rack level. There is no way to grant access to an entire rack at once. This is intentional — it gives fine-grained control and avoids accidental over-sharing.

A peer with access to `Thermodynamics` inside `Physics` cannot see `Wave Mechanics` or any other shelf unless explicitly added to each.

---

## What Connect does NOT do

- Manage peer addresses or discover peers → Peers panel
- Show the content of shelves → Library or My Racks
- Create roles or capability rules → not in V1 (roles engine is Phase 7+)
- Automatically sync → all sync is manual (push/pull initiated by user)
- Grant access to the full rack → shelf-level only in V1

---

## Storage

Allowed users are stored exclusively in `.shelf.json` on disk. The database (`shelves.db`) stores shelf metadata but the `allowed_users` array lives in the file. This means:

- Shelf files are portable — copy the folder to another machine and access control comes with it
- The UI reads `.shelf.json` directly, not a DB table, for the allowed list
- Future sync will need to handle `.shelf.json` as a conflict-prone file if multiple owners are ever supported (not in V1 — single owner only)
