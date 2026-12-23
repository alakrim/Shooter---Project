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

// A battle over the line to the other device. Whoever leads runs the match for
// both; to the battle itself this looks like any socket.
export function battleLine(send, plan, size) {
  const lead = !!plan
  let game,
    timer,
    ready = false,
    first = true
  const deliver = (packet) => link.onmessage?.({ data: JSON.stringify(packet) })
  function stop() {
    clearInterval(timer)
    link.readyState = 3
  }
  const link = {
    readyState: 1,
    close: stop,
    // The line has gone, or what came over it makes no sense.
    lost(reason) {
      if (link.readyState === 3) return
      stop()
      link.onclose?.({ reason })
    },
    // Once both have the field ready.
    begin() {
      game = match(plan, size)
      const frames = game.initial()
      send(frames[1])
      timer = setInterval(() => {
        if (!ready) return
        const next = game.tick()
        if (!next) return
        send(next[1])
        if (next[0].state.winner !== -1) stop()
        deliver(next[0])
      }, 1000 / 30)
      return frames[0]
    },
    send(data) {
      const msg = JSON.parse(data)
      if (lead) game.input(0, msg)
      else send(msg)
    },
    // Answers with the first picture of the battle, which is what starts it.
    hear(msg) {
      if (link.readyState === 3) return
      if (lead) {
        if (!soldier(msg?.id, size)) return link.lost('invalid')
        game.input(1, msg)
        ready = true
        return
      }
      if (!validPacket(msg, first, first ? undefined : size)) return link.lost('invalid')
      size = msg.state.size
      if (first) {
        first = false
        return msg
      }
      if (msg.state.winner !== -1) stop()
      deliver(msg)
    },
  }
  return link
}
