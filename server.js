import http from 'node:http'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { WebSocketServer, WebSocket } from 'ws'
import { create, assign, advance, clamp } from './src/battle.js'
import { tactics } from './src/navigation.js'
import { snapshot } from './src/protocol.js'

const mime = {
  html: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  woff: 'font/woff',
  woff2: 'font/woff2',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  txt: 'text/plain',
}
const base = fileURLToPath(new URL('./dist/', import.meta.url))
const send = (peer, value) => {
  if (peer.readyState === WebSocket.OPEN) peer.send(JSON.stringify(value))
}
const valid = (orders) =>
  Array.isArray(orders) &&
  orders.length === 5 &&
  orders.every(
    (p) =>
      Number.isFinite(p?.x) &&
      Math.abs(p.x) <= 51 &&
      Number.isFinite(p.z) &&
      p.z >= 16 &&
      p.z <= 27 &&
      (p.flag === undefined || ['A', 'B', 'C'].includes(p.flag)) &&
      (p.tactic === undefined || tactics.includes(p.tactic)),
  )
const num = (x) => (Number.isFinite(x) ? x : 0)
function controls(msg) {
  return {
    x: clamp(num(msg.x), -1, 1),
    z: clamp(num(msg.z), -1, 1),
    yaw: num(msg.yaw) % (2 * Math.PI),
    pitch: clamp(num(msg.pitch), -0.73, 0.63),
    fire: !!msg.fire,
    zoom: !!msg.zoom,
    reload: !!msg.reload,
    smoke: !!msg.smoke,
    crouch: !!msg.crouch,
  }
}

export function host() {
  const rooms = new Map()
  const server = http.createServer(async (req, res) => {
    const path = req.url.split('?')[0]
    const file = path === '/' ? 'index.html' : path.slice(1)
    const type = mime[file.split('.').pop()]
    if (!/^(assets\/)?[\w.-]+$/.test(file) || !Object.hasOwn(mime, file.split('.').pop())) {
      res.writeHead(404).end()
      return
    }
    try {
      let data = await readFile(base + file)
      if (file === 'index.html')
        data = data.toString().replace('<head>', '<head><meta name="coop" content="enabled">')
      res.writeHead(200, { 'Content-Type': type })
      res.end(data)
    } catch {
      res.writeHead(404).end()
    }
  })
  const sockets = new WebSocketServer({
    server,
    path: '/battle',
    maxPayload: 2048,
    verifyClient: ({ origin, req }) =>
      !origin || origin === 'http://' + req.headers.host || origin === 'https://' + req.headers.host,
  })
  function close(room) {
    rooms.delete(room.code)
    clearTimeout(room.expiry)
    clearInterval(room.timer)
    for (const peer of room.players) peer.close()
  }
  function begin(room) {
    clearTimeout(room.expiry)
    const s = create(room.orders)
    const peers = room.players
    function transfer(peer) {
      const id = assign(
        s,
        peers.map((p) => p.id),
      )
      if (id < 0) return false
      peer.id = id
      peer.input = controls({ yaw: s.units[id].yaw, pitch: -0.152 })
      peer.spawn = 0
      return true
    }
    for (const peer of peers) {
      transfer(peer)
      peer.cooldown = 0
    }
    const initial = snapshot(s)
    for (const peer of peers) send(peer, { start: room.orders, id: peer.id, state: initial })
    let events = []
    room.timer = setInterval(() => {
      const inputs = {}
      for (const peer of peers) {
        if (!s.units[peer.id].hp) {
          peer.spawn ||= s.tick + 45
          if (s.tick >= peer.spawn) transfer(peer)
        } else if (peer.swap && s.tick >= peer.cooldown && transfer(peer)) peer.cooldown = s.tick + 240
        peer.swap = false
        if (Date.now() - peer.last > 350) Object.assign(peer.input, { fire: false, x: 0, z: 0 })
        inputs[peer.id] = peer.input
      }
      advance(s, inputs)
      events.push(...s.events)
      for (const peer of peers) peer.input.reload = peer.input.smoke = false
      if (s.tick % 2 === 0 || s.winner !== -1) {
        const state = snapshot(s)
        for (const peer of peers) {
          if (peer.bufferedAmount > 65536 && s.winner === -1) continue
          send(peer, {
            state,
            id: peer.id,
            ally: peers.find((other) => other !== peer).id,
            cooldown: peer.cooldown,
            events,
          })
        }
        events = []
      }
      if (s.winner !== -1) close(room)
    }, 1000 / 30)
  }
  sockets.on('connection', (peer) => {
    let room
    const timeout = setTimeout(() => peer.close(), 15000)
    peer.on('error', () => peer.terminate())
    peer.on('message', (raw) => {
      let msg
      try {
        msg = JSON.parse(raw)
      } catch {
        return peer.close()
      }
      if (!msg || typeof msg !== 'object') return peer.close()
      if (!room) {
        clearTimeout(timeout)
        if (valid(msg.host) && rooms.size < 24) {
          const code = randomBytes(3).toString('hex').toUpperCase()
          room = { code, players: [peer], orders: msg.host }
          rooms.set(code, room)
          room.expiry = setTimeout(() => close(room), 120000)
          send(peer, { code })
        } else if (typeof msg.join === 'string' && rooms.get(msg.join)?.players.length === 1) {
          room = rooms.get(msg.join)
          room.players.push(peer)
          begin(room)
        } else peer.close(1008, 'Room unavailable')
        return
      }
      if (!peer.input || msg.id !== peer.id) return
      peer.last = Date.now()
      peer.swap ||= !!msg.swap
      const next = controls(msg)
      next.smoke ||= peer.input.smoke
      next.reload ||= peer.input.reload
      peer.input = next
    })
    peer.on('close', () => {
      clearTimeout(timeout)
      if (room && rooms.has(room.code)) close(room)
    })
  })
  return server
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 5173)
  host().listen(port, '0.0.0.0', () => console.log('Ashline co-op listening on port ' + port))
}
