import { sizes } from './battle.js'
import { cover } from './navigation.js'
import { match, valid } from './match.js'
import { fields, flagNames } from './protocol.js'

const number = Number.isFinite
const position = (v) => number(v?.x) && number(v.z)
const soldier = (id, size) => Number.isInteger(id) && id >= 0 && id < size
const list = (xs, max, check) => Array.isArray(xs) && xs.length <= max && xs.every(check)
// Two flags and six minutes, see brief() in staff.js.
const last = 10800
const word = (v) => typeof v === 'string' && /^[a-z]{2,10}$/.test(v)
const coverId = (id) => Number.isInteger(id) && id >= 0 && id < cover.length
function event(e, size) {
  if (!position(e)) return false
  if (e.kind === 'shell') return list(e.breached, cover.length, coverId)
  if (e.kind === 'alarm') return [0, 1].includes(e.side)
  if (!Number.isInteger(e.id) || e.id < 0 || e.id >= 2 * size) return false
  if (['throw', 'jam', 'stab', 'whistle'].includes(e.kind)) return true
  if (e.kind === 'hit')
    return (
      [e.y, e.dx, e.dz, e.offset, e.power, e.yaw].every(number) &&
      typeof e.low === 'boolean' &&
      Number.isInteger(e.tick) &&
      e.tick >= 0 &&
      e.tick <= last &&
      Math.abs(e.offset) <= 0.461 &&
      Math.abs(e.dx) <= 1 &&
      Math.abs(e.dz) <= 1 &&
      e.power >= 0 &&
      e.power <= 1.5 &&
      typeof e.dead === 'boolean'
    )
  return (
    e.kind === 'shot' &&
    (e.cover === undefined || coverId(e.cover)) &&
    Number.isInteger(e.role) &&
    e.role >= 0 &&
    e.role < 5 &&
    [e.y, e.ex, e.ey, e.ez, e.dx, e.dz].every(number)
  )
}

export function validPacket(packet, first, expectedSize) {
  const s = packet?.state
  const size = s?.size
  if (
    !sizes.includes(size) ||
    (expectedSize !== undefined && size !== expectedSize) ||
    !soldier(packet.id, size)
  )
    return false
  if (
    first
      ? !valid(packet.start)
      : !list(packet.events, 400, (e) => event(e, size)) ||
        !number(packet.cooldown) ||
        !number(packet.riding) ||
        !soldier(packet.ally, size)
  )
    return false
  return (
    (s.operation === undefined ||
      (Array.isArray(s.operation) &&
        s.operation.length === 2 &&
        Number.isInteger(s.operation[0]) &&
        [-1, 0, 1, 2].includes(s.operation[1]))) &&
    Number.isInteger(s.tick) &&
    s.tick >= 0 &&
    s.tick <= last &&
    s.mode === 'bases' &&
    [-1, 0, 1, 2].includes(s.winner) &&
    list(
      s.flags,
      2,
      (f, i) =>
        position(f) &&
        Array.isArray(f.held) &&
        f.held.length === 2 &&
        f.held.every(number) &&
        f.name === 'HD'[i] &&
        f.side === i &&
        [-1, 0, 1].includes(f.owner) &&
        [f.meter, f.reach, f.inside].every(number),
    ) &&
    s.flags.length === 2 &&
    list(s.teams, 5, (q) => list(q, 2, word) && q.length === 2) &&
    list(
      s.routes,
      size,
      (r) => Array.isArray(r) && r.length === 2 && r.every(Number.isInteger) && r[0] >= -1 && r[0] < flagNames.length && r[1] >= 0 && r[1] <= 12,
    ) &&
    s.routes.length === size &&
    list(s.destroyed, cover.length, coverId) &&
    list(
      s.grenades,
      2 * size,
      (g) => position(g) && soldier(g.id, 2 * size) && [g.y, g.fuse].every(number),
    ) &&
    list(s.screens, size + 1, (c) => position(c) && [c.birth, c.sx, c.sz].every(number)) &&
    (!s.impact || position(s.impact)) &&
    (!s.dust || (position(s.dust) && number(s.dust.birth))) &&
    [s.alive, s.score].every((xs) => list(xs, 2, number) && xs.length === 2) &&
    s.alive.every((n) => Number.isInteger(n) && n >= 0 && n <= size) &&
    list(
      s.units,
      size * 2,
      (values) =>
        list(values, fields.length, (v) => typeof v === 'boolean' || number(v)) &&
        values.length === fields.length,
    ) &&
    s.units.length === size * 2
  )
}

// WebMessagePort carries framed messages to a native Wi-Fi socket. Give the
// existing client the same send/message/close interface as a browser room.
export function phoneRoom(port) {
  let active = false,
    leader = false,
    game,
    size,
    timer,
    ready = false,
    finished = false
  const post = (data) => port.postMessage(data)
  const deliver = (packet) => link.onmessage?.({ data: JSON.stringify(packet) })
  function finish(reason) {
    if (link.readyState === 3) return
    clearInterval(timer)
    link.readyState = 3
    port.onmessage = null
    if (!finished) post('close')
    link.onclose?.({ reason })
  }
  function hostTick() {
    if (!ready) return
    const frames = game.tick()
    if (!frames) return
    finished = frames[0].state.winner !== -1
    post((finished ? 'last ' : 'data ') + JSON.stringify(frames[1]))
    deliver(frames[0])
  }
  const link = {
    readyState: 1,
    close() {
      finish('closed')
    },
    send(data) {
      const msg = JSON.parse(data)
      if (!active) {
        active = true
        leader = !!msg.host
        if (leader) {
          size = msg.size ?? 25
          game = match(msg.host, size)
          post('host')
        } else post('join ' + msg.join)
      } else if (leader) game.input(0, msg)
      else post('data ' + data)
    },
  }
  let first = true
  port.onmessage = ({ data }) => {
    if (data === 'wifi' || data === 'closed') return finish(data)
    if (data.startsWith('code ')) return deliver({ code: data.slice(5) })
    if (data === 'open' && leader) {
      const frames = game.initial()
      post('data ' + JSON.stringify(frames[1]))
      timer = setInterval(hostTick, 1000 / 30)
      deliver(frames[0])
    }
    if (!data.startsWith('data ')) return
    try {
      const payload = JSON.parse(data.slice(5))
      if (leader) {
        if (!soldier(payload?.id, size)) return finish('invalid')
        game.input(1, payload)
        ready = true
      } else {
        if (!validPacket(payload, first, size)) return finish('invalid')
        size = payload.state.size
        first = false
        deliver(payload)
      }
    } catch (error) {
      console.error(error)
      finish('invalid')
    }
  }
  queueMicrotask(() => link.onopen?.())
  return link
}
