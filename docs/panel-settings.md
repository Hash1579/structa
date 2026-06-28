# Settings — Icon Reference

**Strip position:** 6 (bottom, pinned)  
**Icon:** Gear / cog  
**Keyboard shortcut (planned):** `Ctrl+,`

---

## What it is

Settings controls the **runtime configuration** of this Structra instance — workspace identity, storage paths, network behaviour, and appearance. Changes take effect immediately unless noted otherwise.

Settings has no sidebars. It opens as a full-width content panel with grouped sections.

---

## Sections

### 1. Workspace

**Workspace name**  
Human-readable label for this Structra instance. Displayed in the topbar (future), in UDP peer discovery broadcasts, and in the title bar of the native desktop app. Default: `My Workspace`. Changes take effect immediately.

**Storage path**  
The root folder where all rack folders live on disk. Default: `~/structra/racks`. This is the folder that mirrors the database — every rack, shelf, and page has a corresponding subfolder here.

Changing the storage path:
- Does NOT move existing files automatically (in V1)
- Requires you to manually move the `racks/` folder to the new location
- Then restart the application
- A future release will handle migration automatically

---

### 2. Network

**Sync port**  
The TCP port the shelf service listens on. Default: `45678`. This port must be open in your firewall for other peers to reach you. Changing this requires a restart of the shelf service (done automatically on save).

All peers connecting to you must use the port shown here. If you change it, tell your peers the new port so they can update their entries in their Peers panel.

**UDP peer discovery**  
Toggle. Default: on.

When on: your node broadcasts a `HELLO` UDP packet on the local subnet every 30 seconds, and listens for responses from other nodes. This populates the "Discovered on network" section in the Peers panel.

When off: no broadcasts are sent or received. You must add peers manually by IP. Useful for:
- Environments where broadcast traffic is restricted
- Reducing network noise on large subnets
- Privacy preference (don't want to announce your presence)

**Auto-accept known peers**  
Toggle. Default: off.

When on: if a peer in your `peers.db` attempts to pull from a shelf they are listed in, the connection is accepted without any confirmation prompt.

When off: future versions will show a confirmation dialog for each incoming connection. In V1, all connections from listed peers are accepted silently regardless of this setting — the toggle is a placeholder for V2 behaviour.

---

### 3. Appearance

**Light mode (content panel only)**  
Toggle. Default: off (dark).

When on: only the content panel (page editor area) switches to a warm light background (`#f3f0eb`). The strip, both sidebars, topbar, and status bar remain in the dark theme. This matches the design philosophy: the reading/writing surface gets comfortable light, the navigation chrome stays dark to reduce distraction.

This is the same toggle as the sun/moon icon button in the topbar. Both controls are in sync.

---

### 4. About

Read-only information about the running instance.

**Version** — Current build version. Format: `Structra vX.Y.Z-stage`. Example: `Structra v1.0.0-alpha`.

**Database** — The SQLite file in use. `structra.db` lives in the same directory as the application or in the configured AppData path. Contains tables: `users`, `racks`, `shelves`, `pages`, `tags`, `node_tags`, `assets`.

**Shelf service** — Current status of the TCP listener on the configured port. Shows `TCP 45678 · running` when the shelf service is accepting connections, or `TCP 45678 · stopped` if there was a port conflict or the service failed to start.

---

## Full settings reference table

| Setting | Type | Default | Restart required |
|---------|------|---------|-----------------|
| Workspace name | Text | My Workspace | No |
| Storage path | Path | ~/structra/racks | Yes |
| Sync port | Number | 45678 | Yes |
| UDP peer discovery | Toggle | On | No |
| Auto-accept known peers | Toggle | Off | No |
| Light mode | Toggle | Off | No |

---

## Storage

Settings are stored in `config.json` in the application's AppData directory:

```json
{
  "workspace_name": "My Workspace",
  "storage_path": "~/structra/racks",
  "sync_port": 45678,
  "udp_discovery": true,
  "auto_accept_peers": false,
  "light_mode": false,
  "version": "1.0.0-alpha"
}
```

This file is read on startup and written on every settings change. It is separate from both `shelves.db` and `peers.db` so it can be edited directly in a text editor if the UI is unavailable.

---

## AppData folder structure

```
AppData/Structra/
├── config.json         ← this panel writes here
├── shelves.db          ← racks, shelves, pages, users, tags
├── peers.db            ← peer phonebook
└── logs/
    └── structra.log    ← runtime log (future)
```

---

## Planned settings (not in V1)

These settings are designed but not yet implemented:

- **Auto-backup** — scheduled export of `shelves.db` to a specified folder
- **Max shelf version history** — how many old versions to keep in `versions/` before pruning
- **Discovery subnet** — manually specify the broadcast address instead of auto-detecting
- **Theme accent colour** — change the amber (#c8a76a) accent to another colour
- **Font size** — scale the content panel font up or down
- **Keyboard shortcuts** — view and rebind the planned shortcut set
- **Export workspace** — zip the entire racks folder + config for backup or migration

---

## What Settings does NOT do

- Create or delete users → Users panel
- Add or remove peers → Peers panel
- Grant access to shelves → Connect panel
- Push or pull shelf versions → Library or My Racks
