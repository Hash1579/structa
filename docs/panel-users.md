# Users — Icon Reference

**Strip position:** 5  
**Icon:** Single person silhouette with + indicator  
**Keyboard shortcut (planned):** `Ctrl+5`

---

## What it is

Users manages **local accounts** — the people who can log into this Structra instance directly. This is distinct from Peers, which manages other nodes on the network.

In a typical single-user setup, there is one user (yourself). In a lab or team setup running on a shared machine (e.g. a server or shared PC), multiple users can have accounts with separate passwords.

Users does **not** control what content peers can access over the network — that is Connect's job. Users controls who can open this application locally.

---

## Layout

- **Sidebar 1** — user list with status badges
- **Sidebar 2** — closed (not used in this panel)
- **Content panel** — selected user's detail form

---

## Sidebar 1 — User list

```
USERS                          [+]  [‹]

[A]  Arjun Mehta              Active
[P]  Priya Nair               Invited
```

Each row shows:
- **Avatar initial** — first letter of the user's name, in a small circle
- **Name**
- **Status badge** — Active (green) or Invited (amber)

The **+** button in the sidebar header creates a new user. An "Add user" flow will appear in the content panel (inline form, planned implementation).

---

## Content panel — User detail

```
[A]  Arjun Mehta
     user_4xk2m9  [Copy]                      Active

Name        [Arjun Mehta                     ]
Email       [arjun@lab.io                    ]
Password    [Str#4291xK        ] [Copy] [↺ New]

Shelf access (via Connect)
  🌡 Thermodynamics · Physics
  🔩 Metals · Materials
```

---

## User ID — the immutable field

Every user is assigned a `user_id` at creation. Format: `user_` + 6 alphanumeric characters. Example: `user_4xk2m9`.

This ID:
- **Never changes**, even if the user's name or email changes
- Is displayed prominently with a Copy button
- Is the reference used in all internal systems (logs, ownership records, future audit trail)
- Is NOT the same as `peer_id` — `peer_id` identifies a network node, `user_id` identifies a local account

**Why this matters:** if you rename a user from "Arjun" to "A. Mehta", nothing breaks. Any system referencing `user_4xk2m9` continues to work. This follows the same principle as the peer ID — use immutable IDs, display names are cosmetic only.

---

## Fields

### Name
Free text. Displayed in the UI, in the avatar initial, and sent as the `user` field in UDP peer discovery broadcasts. Changes take effect immediately.

### Email
Used for identification and (future) invitation system. Not used for authentication in V1 — login is username + password.

### Password
- Displayed in **plaintext** in the panel (as designed — simple local tool, not a public web app)
- **Copy** button copies to clipboard
- **↺ New** generates a new random 10-character password using a safe character set: uppercase, lowercase, digits, `#`, `@`, `!` — no ambiguous characters (`0`, `O`, `l`, `1`, `I`)
- Stored as **bcrypt hash** in `shelves.db` — the plaintext displayed is generated at creation/regeneration and shown once by the UI before hashing. The application must store the plaintext temporarily for display and then hash it.
- In a future release, the plaintext will only be shown once with a "Copy now — won't be shown again" warning

Password generation character set (no ambiguous chars):
```
ABCDEFGHJKMNPQRSTWXYZabcdefghjkmnpqrstwxyz23456789#@!
```

### Shelf access (read-only)

Shows which shelves this user has been granted access to, sourced from the Connect panel's allowed list. This is **read-only information** in the Users panel — you cannot add or remove shelf access from here. Go to Connect to manage access.

This section answers the question: "What can Arjun actually see?" without requiring you to open each shelf in Connect individually.

---

## User status

| Status | Meaning |
|--------|---------|
| **Active** | User has logged in at least once. Account is fully set up. |
| **Invited** | User was created but has not yet logged in. Password was set but unused. |

Status changes automatically — when an Invited user logs in successfully for the first time, their status becomes Active.

---

## Adding a new user (planned flow)

1. Click **+** in sidebar 1 header
2. Content panel shows an inline form:
   - Name (required)
   - Email (optional)
   - Auto-generated password (shown, copyable)
3. Click **Create user**
4. User appears in sidebar 1 as "Invited"
5. Give the user their password (copy it first)

---

## Roles engine — not in V1

The current Users panel deliberately has **no role assignment**. The roles engine (Admin, Editor, Reviewer with capability checklists) is planned for Phase 7 of the build. In V1:

- All local users have full access to the application
- Network access is controlled at the peer level (Connect), not the user level
- There is no per-user shelf restriction for local accounts

When the roles engine is added, a "Roles" section will appear below "Shelf access" in the user detail panel, with a checkbox list of available roles.

---

## Storage

```sql
CREATE TABLE users (
  id            TEXT PRIMARY KEY,     -- "user_4xk2m9"
  name          TEXT NOT NULL,
  email         TEXT,
  password_hash TEXT NOT NULL,         -- bcrypt, cost 12
  avatar_emoji  TEXT DEFAULT '👤',
  status        TEXT DEFAULT 'invited',-- 'active' | 'invited'
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
```

Stored in `shelves.db`. No separate auth database in V1 — kept simple.

---

## What Users does NOT do

- Control network/peer access → Connect
- Manage peer node addresses → Peers
- Assign content roles (Editor, Reviewer) → not in V1
- Handle authentication tokens or sessions → planned for V2
- Send invitation emails → planned (Connect integration)
- Support OAuth or SSO → not in scope for local-first tool
