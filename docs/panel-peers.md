# Peers — Icon Reference

**Strip position:** 3  
**Icon:** Two person silhouettes  
**Keyboard shortcut (planned):** `Ctrl+3`

---

## What it is

Peers is a **phonebook** — a registry of all other Structra nodes your instance knows about. It does not manage what those peers can access. That is Connect's job. Peers only answers the question: *who exists on this network, and how do I reach them?*

Every peer record stores:
```json
{
  "peer_id": "peer_a8f7d2",
  "name": "Alice-PC",
  "ip": "192.168.1.10",
  "port": 45678,
  "last_seen": "2026-06-03T14:22:00Z"
}
```

These records are stored in `peers.db` (a separate SQLite file from `shelves.db`), so peer data survives even if you reset your shelf data.

---

## No sidebars

Peers opens as a full-width content panel. Sidebar 1 and Sidebar 2 close when you switch to this panel. The phonebook layout does not benefit from a two-level navigation — it is a flat list.

---

## Panel layout

```
Peers
Phonebook of known nodes — IP · port · peer ID

[ Search by name or IP…                        ]

DISCOVERED ON NETWORK  3              [↻ Scan]
─────────────────────────────────────────────
● Alice-PC    192.168.1.10:45678   Seen now    [Saved]
● Bob-PC      192.168.1.11:45678   Seen 2m ago [Save peer]
○ Research-PC 192.168.1.12:45678   Seen 14m    [Save peer]

KNOWN PEERS  1
─────────────────────────────────────────────
● Alice-PC    192.168.1.10:45678   Last seen: now   peer_a8f7d2

┌─ Add peer manually ──────────────────────┐
│ Peer name  [Mihail-PC              ]      │
│ IP address [192.168.1.20  ] Port [45678] │
│ [Add peer]  [Cancel]                      │
└───────────────────────────────────────────┘
```

---

## Discovered on network (UDP)

When UDP discovery is enabled (Settings → UDP peer discovery = on), your node broadcasts a `HELLO` packet on the local subnet every 30 seconds. Any other Structra instance on the same network responds with its metadata:

```json
{
  "peer_name": "Alice-PC",
  "user": "Alice",
  "ip": "192.168.1.10",
  "port": 45678
}
```

These responses populate the Discovered list in real time. They are **not saved** automatically — you must click "Save peer" to persist a peer to `peers.db`.

The **↻ Scan** button triggers an immediate broadcast outside of the 30-second cycle.

### Status dots

- **● green** — peer responded to the most recent broadcast (within last 60 seconds)
- **○ grey** — peer was seen before but did not respond to the latest broadcast (offline or asleep)

---

## Known peers (manual + saved)

A peer enters the Known Peers list in one of two ways:

1. **Saved from discovery** — user clicks "Save peer" on a discovered entry
2. **Added manually** — user fills in the manual form (see below)

Known peers persist across restarts. They are stored in `peers.db`. The node attempts to reach known peers on startup and marks them online/offline accordingly.

Known peers show their `peer_id` (the immutable nanoid assigned at first connection handshake). This ID is what Connect and `.shelf.json` use in `allowed_users` — never the IP, which can change.

---

## Adding a peer manually

Used when UDP discovery is off, or when connecting to a peer on a different subnet (VPN, port-forwarded IP, etc.).

Fields:
- **Peer name** — human label (not verified, just for display)
- **IP address** — IPv4 address
- **Port** — default 45678, but configurable per node

On clicking "Add peer":
1. The node attempts a TCP handshake on the specified IP:port
2. If successful, the remote sends its `peer_id` and display name
3. The record is saved to `peers.db`
4. The peer appears in Known Peers

If the connection fails, an error toast shows: "Could not reach 192.168.1.20:45678 — node offline or wrong IP."

---

## What peer_id is

`peer_id` is a **nanoid generated once** when a Structra instance is first launched and stored in its local config. It never changes even if the IP changes, the machine is renamed, or the user account changes.

Format: `peer_` + 6 alphanumeric characters. Example: `peer_a8f7d2`

This immutability is why peer IDs are used in `allowed_users` rather than usernames or IPs. A user can switch from WiFi to ethernet, get a new DHCP address, and their peer ID remains the same — their access to your shelf is not broken.

---

## Search

The search bar filters the visible list in real time by:
- Peer name (case-insensitive)
- IP address (partial match)
- peer_id (partial match)

---

## What Peers does NOT do

- Control which peers can access which shelves → Connect
- Show shelf contents → Library or My Racks
- Authenticate users → Users panel
- Set permissions → Connect

Peers is only a directory. Adding someone to your Peers list does not give them any access to your shelves. You must explicitly add their peer_id in Connect for a specific shelf.

---

## Storage

```
AppData/
└── peers.db
    ├── peers table
    │   ├── peer_id (TEXT, primary key)
    │   ├── name (TEXT)
    │   ├── ip (TEXT)
    │   ├── port (INTEGER)
    │   └── last_seen (TEXT, ISO 8601)
    └── (future) discovery_log table
```

---

## Network requirements

- UDP port 45678 open on local network (for discovery broadcasts)
- TCP port 45678 open (for peer handshake and file transfer)
- Both configurable in Settings
- Local network only in V1 — no internet peer discovery
