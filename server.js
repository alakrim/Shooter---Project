import http from 'node:http'
import { networkInterfaces } from 'node:os'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'

// The game for everybody on this network, and one room in which two of them
// can meet. The app does the same by itself (android/Room.java); this is for
// playing from a computer. What is said in the room is in src/link.js.
const mime = {
  html: 'text/html', css: 'text/css', js: 'text/javascript', json: 'application/json', txt: 'text/plain',
  woff: 'font/woff', woff2: 'font/woff2', ogg: 'audio/ogg', bin: 'application/octet-stream',
  svg: 'image/svg+xml', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png',
}
const base = fileURLToPath(new URL('./dist/', import.meta.url))
const largest = 1 << 18
// The first address other devices in the house can reach.
export const address = () =>
  Object.values(networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal && /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(a.address))?.address ?? '127.0.0.1'

export function host() {
  const server = http.createServer(async (req, res) => {
    const file = req.url.split('?')[0].slice(1) || 'index.html'
    const type = mime[file.split('.').pop()]
    if (!/^([\w-]+\/)*[\w-][\w.-]*$/.test(file) || file.includes('..') || !type) return res.writeHead(404).end()
    try {
      let data = await readFile(base + file)
      if (file === 'index.html') data = data.toString().replace('<head>', '<head><meta name="coop" content="' + (room.host ? 'guest' : 'open') + '">')
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': file === 'index.html' ? 'no-store' : 'max-age=600' })
      res.end(data)
    } catch {
      res.writeHead(404).end()
    }
  })
  const sockets = new WebSocketServer({
    server, path: '/room', maxPayload: largest,
    verifyClient: ({ origin, req }) => !origin || origin === 'http://' + req.headers.host || origin === 'https://' + req.headers.host,
  })
  let room = {}
  function empty() {
    const { host, guest, waiting } = room
    room = {}
    for (const peer of [host, guest, waiting]) peer?.close()
  }
  sockets.on('connection', (peer) => {
    peer.on('error', () => peer.terminate())
    peer.on('message', (raw) => {
      const text = raw.toString()
      if (room.guest && peer === room.host) return void (room.guest.bufferedAmount < 1 << 21 ? room.guest.send(text) : empty())
      if (peer === room.guest) return void (room.host.bufferedAmount < 1 << 21 ? room.host.send(text) : empty())
      if (text === 'host') {
        if (room.host) return peer.send('busy')
        room = { host: peer }
        return peer.send('door ' + address() + ':' + server.address().port)
      }
      if (text === 'knock') {
        if (!room.host || room.waiting || room.guest) return peer.send(room.host ? 'busy' : 'closed')
        room.waiting = peer
        return room.host.send('knock')
      }
      if (peer !== room.host || !room.waiting) return
      if (text === 'admit') {
        room.guest = room.waiting
        room.waiting = null
        room.guest.send('open')
        room.host.send('open')
      } else if (text === 'refuse') {
        room.waiting.send('closed')
        room.waiting = null
      }
    })
    peer.on('close', () => {
      if (peer === room.host || peer === room.guest) empty()
      else if (peer === room.waiting) {
        room.waiting = null
        room.host.send('away')
      }
    })
  })
  return server
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8080)
  host().listen(port, '0.0.0.0', () => console.log('Ashline is at http://' + address() + ':' + port))
}
