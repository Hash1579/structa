/**
 * BLOCK 13 — Signaling Server
 * File: signaling-server/server.js
 *
 * Deploy to Railway (free tier) with: railway up
 * This server routes WebRTC handshakes between peers.
 * It NEVER sees shelf content, file data, or IP addresses.
 * Only sees: peer_id, name, and opaque WebRTC signal blobs.
 *
 * Install: npm install ws
 * Run:     node server.js
 * Deploy:  railway up (set PORT env var automatically)
 */

const { WebSocketServer } = require('ws')

const PORT = process.env.PORT || 8080
const wss  = new WebSocketServer({ port: PORT })

// In-memory peer registry — resets on server restart (stateless by design)
// key: peer_id, value: { socket, name }
const peers = new Map()

console.log(`[SIGNAL] Structra signaling server running on port ${PORT}`)

wss.on('connection', (socket, req) => {
  let myId   = null
  let myName = null

  socket.on('message', (raw) => {
    let msg
    try { msg = JSON.parse(raw) } catch { return }

    // ── REGISTER ──────────────────────────────────────────────────────────
    if (msg.type === 'register') {
      myId   = msg.peer_id
      myName = msg.name || 'Unknown'

      // Replace any stale socket for this peer_id
      if (peers.has(myId)) {
        try { peers.get(myId).socket.close() } catch (_) {}
      }
      peers.set(myId, { socket, name: myName })

      console.log(`[SIGNAL] + ${myName} (${myId}) — ${peers.size} online`)

      // Send current peer list to newcomer (names only, no IPs or addresses)
      const peerList = []
      peers.forEach((p, id) => {
        if (id !== myId) peerList.push({ peer_id: id, name: p.name })
      })
      _send(socket, { type: 'peer_list', peers: peerList })

      // Announce newcomer to everyone else
      _broadcast({ type: 'peer_online', peer_id: myId, name: myName }, myId)
      return
    }

    // ── SIGNAL (WebRTC handshake routing) ─────────────────────────────────
    // msg.data is an opaque WebRTC blob — server never inspects it
    if (msg.type === 'signal') {
      const target = peers.get(msg.to)
      if (target && target.socket.readyState === 1) {
        _send(target.socket, {
          type: 'signal',
          from: myId,
          data: msg.data,  // forwarded verbatim
        })
      }
      return
    }

    // ── PING (keepalive) ──────────────────────────────────────────────────
    if (msg.type === 'ping') {
      _send(socket, { type: 'pong' })
      return
    }
  })

  socket.on('close', () => {
    if (!myId) return
    peers.delete(myId)
    console.log(`[SIGNAL] - ${myName} (${myId}) — ${peers.size} online`)
    _broadcast({ type: 'peer_offline', peer_id: myId }, myId)
  })

  socket.on('error', () => {
    if (myId) peers.delete(myId)
  })
})

function _send(socket, msg) {
  if (socket.readyState === 1) {
    socket.send(JSON.stringify(msg))
  }
}

function _broadcast(msg, exceptId) {
  const raw = JSON.stringify(msg)
  peers.forEach((p, id) => {
    if (id !== exceptId && p.socket.readyState === 1) {
      p.socket.send(raw)
    }
  })
}

// ── HEALTH CHECK ──────────────────────────────────────────────────────────
// Railway and similar platforms expect an HTTP response for health checks.
// ws package handles this automatically — no extra http server needed.
// If you need an explicit health endpoint, add:
// const http = require('http')
// http.createServer((_, res) => res.end('OK')).listen(3001)
