/**
 * BLOCK 06 — Network: Local Mode (Mini Militia / WiFi)
 * File: core/network/local.js
 *
 * UDP broadcast peer discovery on the local network.
 * No server. No internet. Works offline.
 * IPs and ports are NEVER emitted to the UI — only peer_id and name.
 *
 * Also runs a raw TCP server for shelf file transfer on local network.
 */

const dgram   = require('dgram')
const net     = require('net')
const station = require('./station')
const MSG     = require('./messages')

const UDP_PORT       = 47474       // discovery broadcast port
const BROADCAST_ADDR = '255.255.255.255'
const BROADCAST_MS   = 5000        // announce every 5s
const PEER_TIMEOUT   = 15000       // remove peer if silent for 15s

let identity     = null
let config       = null
let udpSocket    = null
let tcpServer    = null
let broadcastTimer = null
let cleanupTimer   = null

// Internal phonebook — stores IPs/ports but NEVER sends them to UI
const _peers = new Map()  // peer_id → { peer_id, name, address, port, lastSeen }

// Pending TCP response handlers — sync module registers these
const _tcpHandlers = new Map()  // message.type → handler(socket, message, peer_id)

// ── INIT ───────────────────────────────────────────────────────────────────
station.on(MSG.ID_READY, id => { identity = id })
station.on(MSG.CFG_LOADED, cfg => { config = cfg })

station.on(MSG.NET_LOCAL_START, () => {
  if (!identity) return console.error('[NET:LOCAL] Identity not ready')
  _startUDP()
  _startTCP()
  console.log('[NET:LOCAL] Started — UDP discovery + TCP server')
})

station.on(MSG.NET_LOCAL_STOP, () => {
  clearInterval(broadcastTimer)
  clearInterval(cleanupTimer)
  if (udpSocket) try { udpSocket.close() } catch (_) {}
  if (tcpServer) try { tcpServer.close() } catch (_) {}
  udpSocket = null
  tcpServer = null
  _peers.clear()
  console.log('[NET:LOCAL] Stopped')
})

// ── UDP DISCOVERY ──────────────────────────────────────────────────────────
function _startUDP() {
  udpSocket = dgram.createSocket({ type: 'udp4', reuseAddr: true })

  udpSocket.bind(UDP_PORT, () => {
    udpSocket.setBroadcast(true)
    _broadcast()
    broadcastTimer = setInterval(_broadcast, BROADCAST_MS)
  })

  udpSocket.on('message', (msg, rinfo) => {
    let data
    try { data = JSON.parse(msg.toString()) } catch { return }
    if (data.type !== 'STRUCTRA_HELLO') return
    if (data.peer_id === identity.peer_id) return  // ignore self

    const isNew = !_peers.has(data.peer_id)
    _peers.set(data.peer_id, {
      peer_id:  data.peer_id,
      name:     data.name,
      address:  rinfo.address,   // stored internally, NEVER sent to UI
      port:     data.sync_port,  // stored internally, NEVER sent to UI
      lastSeen: Date.now(),
    })

    if (isNew) {
      // Save to phonebook DB
      station.emit(MSG.DB_SAVE_PEER, {
        peer_id: data.peer_id,
        name:    data.name,
        source:  'local',
      })
      // Notify UI — name and mode only, no address
      station.emit(MSG.NET_LOCAL_PEER_FOUND, {
        peer_id: data.peer_id,
        name:    data.name,
        mode:    'local',  // UI uses this for the 🛜 icon
      })
    } else {
      // Update last seen
      _peers.get(data.peer_id).lastSeen = Date.now()
    }
  })

  udpSocket.on('error', (err) => {
    console.error('[NET:LOCAL] UDP error:', err.message)
  })

  // Stale peer cleanup
  cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - PEER_TIMEOUT
    _peers.forEach((peer, id) => {
      if (peer.lastSeen < cutoff) {
        _peers.delete(id)
        station.emit(MSG.NET_LOCAL_PEER_GONE, { peer_id: id })
      }
    })
  }, 5000)
}

function _broadcast() {
  if (!udpSocket || !identity) return
  const msg = JSON.stringify({
    type:      'STRUCTRA_HELLO',
    peer_id:   identity.peer_id,
    name:      identity.name,
    sync_port: config?.port || 45678,
  })
  const buf = Buffer.from(msg)
  udpSocket.send(buf, 0, buf.length, UDP_PORT, BROADCAST_ADDR)
}

// ── TCP SERVER (shelf file transfer) ──────────────────────────────────────
function _startTCP() {
  const port = config?.port || 45678
  tcpServer = net.createServer(socket => {
    let chunks = []
    let header = null

    socket.on('data', data => {
      chunks.push(data)
      const buf = Buffer.concat(chunks)

      // Simple framing: first 4 bytes = JSON header length, then header JSON, then binary payload
      if (!header && buf.length >= 4) {
        const headerLen = buf.readUInt32BE(0)
        if (buf.length >= 4 + headerLen) {
          header = JSON.parse(buf.slice(4, 4 + headerLen).toString())
          const payload = buf.slice(4 + headerLen)
          _handleIncoming(socket, header, payload)
          chunks = []
          header = null
        }
      }
    })

    socket.on('error', () => {})
  })

  tcpServer.listen(port, () => {
    console.log(`[NET:LOCAL] TCP server listening on port ${port}`)
  })

  tcpServer.on('error', err => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[NET:LOCAL] Port ${port} in use. Change in Settings.`)
      station.emit(MSG.UI_TOAST, { message: `Port ${port} in use — change in Settings`, type: 'error' })
    }
  })
}

function _handleIncoming(socket, header, payload) {
  // Route to sync module via station
  station.emit(MSG.NET_RECEIVED, {
    peer_id: header.peer_id,
    message: header,
    payload,
    _socket: socket,  // sync module uses this to respond
  })
}

// ── SEND TO LOCAL PEER ─────────────────────────────────────────────────────
station.on(MSG.NET_SEND, ({ peer_id, message, payload = Buffer.alloc(0) }) => {
  const peer = _peers.get(peer_id)
  if (!peer) return  // not a local peer, global module will handle

  const headerBuf = Buffer.from(JSON.stringify({
    ...message,
    peer_id: identity.peer_id,
  }))
  const lenBuf = Buffer.allocUnsafe(4)
  lenBuf.writeUInt32BE(headerBuf.length, 0)
  const frame = Buffer.concat([lenBuf, headerBuf, payload])

  const client = net.createConnection({ host: peer.address, port: peer.port }, () => {
    client.write(frame)
    client.end()
  })
  client.on('error', () => {
    station.emit(MSG.NET_LOCAL_PEER_GONE, { peer_id })
    _peers.delete(peer_id)
  })
})

// ── EXPOSED API ────────────────────────────────────────────────────────────
// Used by sync module only — never exposed to UI
function getPeerAddress(peer_id) { return _peers.get(peer_id) }
function isLocal(peer_id)        { return _peers.has(peer_id) }

module.exports = { getPeerAddress, isLocal }
