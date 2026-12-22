import http from 'node:http'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { WebSocketServer, WebSocket } from 'ws'
import { sizes } from './src/battle.js'
import { valid, match } from './src/match.js'
const mime = {
  html: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ogg: 'audio/ogg',
  webp: 'image/webp',
  bin: 'application/octet-stream',
  svg: 'image/svg+xml',
  txt: 'text/plain',
}
const base = fileURLToPath(new URL('./dist/', import.meta.url))
const send = (peer, value) => {
  if (peer.readyState === WebSocket.OPEN) peer.send(JSON.stringify(value))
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
    // The opening plan may include fifty positions, stances and bearings.
    maxPayload: 16384,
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
    const game = (room.game = match(room.orders, room.size))
    const messages = game.initial()
    room.players.forEach((peer, i) => send(peer, messages[i]))
    room.timer = setInterval(() => {
      const updates = game.tick()
      if (!updates) return
      const ended = updates[0].state.winner !== -1
      room.players.forEach((peer, i) => {
        if (ended || peer.bufferedAmount <= 65536) send(peer, updates[i])
      })
      if (ended) close(room)
    }, 1000 / 30)
  }
  sockets.on('connection', (peer) => {
    let room
    const timeout = setTimeout(() => peer.close(), 15000)
    peer.on('error', () => peer.terminate())
    peer.on('message', (raw) => {
      if (room && raw.length > 2048) return peer.close(1009)
      let msg
      try {
        msg = JSON.parse(raw)
      } catch {
        return peer.close()
      }
      if (!msg || typeof msg !== 'object') return peer.close()
      if (!room) {
        clearTimeout(timeout)
        if (valid(msg.host) && sizes.includes(msg.size ?? 25) && rooms.size < 24) {
          const code = randomBytes(3).toString('hex').toUpperCase()
          room = { code, players: [peer], orders: msg.host, size: msg.size ?? 25 }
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
      room.game?.input(room.players.indexOf(peer), msg)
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
