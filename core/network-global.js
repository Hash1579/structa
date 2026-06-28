/**
 * BLOCK 07 — Network: Global Mode (Internet, no port forwarding)
 * File: core/network/global.js
 *
 * WebSocket signaling server routes the WebRTC handshake.
 * After handshake, all data flows peer-to-peer via DataChannel.
 * Signaling server NEVER sees shelf content, IPs, or file data.
 * IPs are handled entirely by WebRTC — never visible to user or UI.
 */

const WebSocket  = require('ws')
const SimplePeer = require('simple-peer')
const wrtc       = require('@roamhq/wrtc')
const station    = require('./station')
const MSG        = require('./messages')

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  // Add TURN here when needed for restrictive networks:
  // { urls: 'turn:your-turn-server.com', username: 'user', credential: 'pass' }
]

let ws         = null   // WebSocket to signaling server
let identity   = null
let config     = null
let reconnectTimer = null
const peers    = new Map()  // peer_id → SimplePeer instance

// ── IDENTITY & CONFIG ──────────────────────────────────────────────────────
station.on(MSG.ID_READY,   id  => { identity = id  })
station.on(MSG.CFG_LOADED, cfg => { config   = cfg })

// ── START ──────────────────────────────────────────────────────────────────
station.on(MSG.NET_GLOBAL_START, () => {
  if (!identity) return console.error('[NET:GLOBAL] Identity not ready')
  const url = config?.signaling_url || 'wss://structra-signal.railway.app'
  _connect(url)
})

station.on(MSG.NET_GLOBAL_STOP, () => {
  clearTimeout(reconnectTimer)
  peers.forEach(p => { try { p.destroy() } catch (_) {} })
  peers.clear()
  if (ws) { try { ws.close() } catch (_) {} ws = null }
  console.log('[NET:GLOBAL] Stopped')
})

// ── SIGNALING CONNECTION ───────────────────────────────────────────────────
function _connect(url) {
  console.log('[NET:GLOBAL] Connecting to signaling server:', url)
  ws = new WebSocket(url)

  ws.on('open', () => {
    console.log('[NET:GLOBAL] Signaling connected')
    // Register this peer — server broadcasts our name to others
    _signal({ type: 'register', peer_id: identity.peer_id, name: identity.name })
    station.emit(MSG.NET_GLOBAL_CONNECTED)
  })

  ws.on('message', raw => {
    let msg
    try { msg = JSON.parse(raw) } catch { return }
    _handleSignal(msg)
  })

  ws.on('close', () => {
    console.log('[NET:GLOBAL] Signaling disconnected — reconnecting in 5s')
    reconnectTimer = setTimeout(() => _connect(url), 5000)
  })

  ws.on('error', err => {
    console.error('[NET:GLOBAL] Signaling error:', err.message)
  })
}

// ── HANDLE SIGNALING MESSAGES ──────────────────────────────────────────────
function _handleSignal(msg) {
  switch (msg.type) {
    case 'peer_list':
      // Received on connect — list of currently online peers
      msg.peers.forEach(p => {
        station.emit(MSG.NET_GLOBAL_PEER_ONLINE, {
          peer_id: p.peer_id,
          name:    p.name,
          mode:    'global',  // UI uses this for the 🌐 icon
        })
      })
      break

    case 'peer_online':
      station.emit(MSG.NET_GLOBAL_PEER_ONLINE, {
        peer_id: msg.peer_id,
        name:    msg.name,
        mode:    'global',
      })
      // Save to phonebook
      station.emit(MSG.DB_SAVE_PEER, {
        peer_id: msg.peer_id,
        name:    msg.name,
        source:  'global',
      })
      break

    case 'peer_offline':
      peers.delete(msg.peer_id)
      station.emit(MSG.NET_GLOBAL_PEER_OFFLINE, { peer_id: msg.peer_id })
      break

    case 'signal':
      // Incoming WebRTC offer/answer/ICE candidate from another peer
      _handleWebRTCSignal(msg.from, msg.data)
      break
  }
}

// ── INITIATE CONNECTION ────────────────────────────────────────────────────
station.on(MSG.NET_CONNECT_PEER, ({ peer_id }) => {
  if (peers.has(peer_id)) return  // already connected
  _createPeer(peer_id, true)      // true = we are the initiator
})

// ── WEBRTC PEER ────────────────────────────────────────────────────────────
function _createPeer(peer_id, initiator) {
  const peer = new SimplePeer({
    initiator,
    wrtc,
    config: { iceServers: ICE_SERVERS },
    trickle: true,
  })

  peer.on('signal', data => {
    // Route WebRTC signal through signaling server
    // Server sees only: { type, to, data } — no content
    _signal({ type: 'signal', to: peer_id, data })
  })

  peer.on('connect', () => {
    console.log(`[NET:GLOBAL] P2P connected to ${peer_id}`)
    station.emit(MSG.NET_PEER_CONNECTED, { peer_id, mode: 'global' })
  })

  peer.on('data', raw => {
    // Binary or JSON data arriving over DataChannel
    try {
      if (raw instanceof Uint8Array || Buffer.isBuffer(raw)) {
        // Binary chunk — pass to sync module as-is
        station.emit(MSG.NET_RECEIVED, { peer_id, binary: true, data: raw })
      } else {
        const msg = JSON.parse(raw.toString())
        station.emit(MSG.NET_RECEIVED, { peer_id, message: msg })
      }
    } catch (_) {}
  })

  peer.on('close', () => {
    peers.delete(peer_id)
    station.emit(MSG.NET_PEER_DISCONNECTED, { peer_id })
    console.log(`[NET:GLOBAL] P2P disconnected from ${peer_id}`)
  })

  peer.on('error', err => {
    console.error(`[NET:GLOBAL] Peer ${peer_id} error:`, err.message)
    peers.delete(peer_id)
    station.emit(MSG.NET_PEER_DISCONNECTED, { peer_id })
  })

  peers.set(peer_id, peer)
  return peer
}

function _handleWebRTCSignal(from_peer_id, signalData) {
  let peer = peers.get(from_peer_id)
  if (!peer) {
    // Incoming connection — we are NOT the initiator
    peer = _createPeer(from_peer_id, false)
  }
  peer.signal(signalData)
}

// ── SEND DATA ──────────────────────────────────────────────────────────────
station.on(MSG.NET_SEND, ({ peer_id, message, payload }) => {
  const peer = peers.get(peer_id)
  if (!peer || !peer.connected) return  // not a global peer, local module handles

  try {
    if (payload && payload.length > 0) {
      // Send header first, then binary payload as separate chunks
      peer.send(JSON.stringify({ ...message, _hasPayload: true }))
      peer.send(payload)
    } else {
      peer.send(JSON.stringify(message))
    }
  } catch (err) {
    console.error(`[NET:GLOBAL] Send error to ${peer_id}:`, err.message)
  }
})

// ── SIGNALING HELPER ───────────────────────────────────────────────────────
function _signal(msg) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg))
  }
}

// ── EXPOSED API ────────────────────────────────────────────────────────────
function isConnected(peer_id) {
  const p = peers.get(peer_id)
  return p && p.connected
}

module.exports = { isConnected }
