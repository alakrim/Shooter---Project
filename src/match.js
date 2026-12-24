import { create, assign, advance, heir, lead, mateWait } from './battle.js'
import { field, raidPost } from './navigation.js'
import { snapshot } from './protocol.js'
import { clamp } from './sums.js'

// A plan that came over the line, looked over before anyone acts on it.
const spot = (v, x, z) => Number.isFinite(v?.x) && Number.isFinite(v.z) && Math.abs(v.x) <= x && Math.abs(v.z) <= z
const onField = (v) => spot(v, field.deployX, field.rear)
const maybe = (v, check) => v === undefined || check(v)
const list = (v, most, check) => Array.isArray(v) && v.length <= most && v.every(check)
const via = (v) => list(v, 2, onField)
const theirs = (name) => name === raidPost.name
const place = (p) => (v) =>
  Number.isFinite(v?.dx) &&
  Number.isFinite(v.dz) &&
  Math.abs(p.x + v.dx) <= field.deployX + 0.0051 &&
  p.z + v.dz >= field.front - 0.0051 &&
  // The last posts round our flag lie a little behind the line.
  p.z + v.dz <= field.last &&
  maybe(v.watch, (w) => spot(w, field.deployX, field.last) && Math.abs(w.yaw) <= Math.PI) &&
  maybe(v.order, (o) => maybe(o?.via, via) && (o?.flag === undefined ? onField(o?.target) : theirs(o.flag)))
export const valid = (orders) =>
  list(
    orders,
    5,
    (p) =>
      onField(p) &&
      p.z >= field.front &&
      (p.tactic === 'Hold' ? p.flag === undefined : p.tactic === 'Advance' && theirs(p.flag)) &&
      maybe(p.via, via) &&
      list(p.slots, 10, place(p)) &&
      maybe(p.wait, (v) => [0, 20, -1].includes(v)) &&
      maybe(p.how, (v) => ['quiet', 'steady', 'fast'].includes(v)),
  ) && orders.length === 5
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
    frag: !!msg.frag,
    crouch: !!msg.crouch,
    sprint: !!msg.sprint,
    whistle: !!msg.whistle,
  }
}

// One authority for both the Node host and the Android room leader.
export function match(orders, size = 25) {
  const peers = [{}, {}]
  const s = create(orders, undefined, size)
  // Until `until` a player only rides along with this man, see heir().
  function hand(peer, id, until = 0) {
    if (!until) lead(s, id)
    peer.id = id
    peer.until = until
    peer.fell = 0
    peer.input = controls({ yaw: s.units[id].yaw, pitch: -0.152, crouch: s.units[id].crouch })
  }
  function transfer(peer) {
    const id = assign(
      s,
      peers.map((p) => p.id),
    )
    if (id < 0) return false
    hand(peer, id)
    return true
  }
  // Each starts with a squad of his own.
  peers.forEach((peer, i) => {
    hand(peer, s.units.find((u) => !u.side && u.squad === i).id)
    peer.cooldown = 0
  })

  let events = []
  function input(index, msg) {
    const peer = peers[index]
    if (!peer.input || msg.id !== peer.id) return
    peer.last = Date.now()
    peer.swap ||= !!msg.swap
    const next = controls(msg)
    next.frag ||= peer.input.frag
    next.smoke ||= peer.input.smoke
    next.reload ||= peer.input.reload
    next.whistle ||= peer.input.whistle
    peer.input = next
  }
  function initial() {
    const state = snapshot(s)
    return peers.map((peer) => ({ start: orders, id: peer.id, state }))
  }
  function tick() {
    const inputs = {}
    for (const peer of peers) {
      if (!s.units[peer.id].hp) {
        peer.fell ||= s.tick
        const next = s.tick >= peer.fell + mateWait && heir(s, peer.id, peers.filter((p) => p !== peer).map((p) => p.id))
        if (next) {
          const until = peer.until || (next.own ? 0 : peer.fell + next.wait)
          hand(peer, next.id, until > s.tick ? until : 0)
        }
      } else if (peer.until) {
        if (s.tick >= peer.until) hand(peer, peer.id)
      } else if (peer.swap && s.tick >= peer.cooldown && transfer(peer)) peer.cooldown = s.tick + 240
      peer.swap = false
      if (Date.now() - peer.last > 350) Object.assign(peer.input, { fire: false, x: 0, z: 0 })
      if (!peer.until) inputs[peer.id] = peer.input
    }
    advance(s, inputs)
    events.push(...s.events)
    for (const peer of peers) peer.input.reload = peer.input.smoke = peer.input.frag = peer.input.whistle = false
    if (s.tick % 2 === 0 || s.winner !== -1) {
      const state = snapshot(s)
      const messages = peers.map((peer, i) => ({
        state,
        id: peer.id,
        ally: peers[1 - i].id,
        cooldown: peer.cooldown,
        riding: peer.until,
        events,
      }))
      events = []
      return messages
    }
  }
  return { initial, input, tick, state: s }
}
