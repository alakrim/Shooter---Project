import { validWatch } from './watch.js'
import { validDirective } from './tactics.js'
import { create, assign, advance, clamp, heir, lead, mateWait } from './battle.js'
import { tactics, field } from './navigation.js'
import { snapshot } from './protocol.js'

export const valid = (orders) =>
  Array.isArray(orders) &&
  orders.length === 5 &&
  orders.every(
    (p) =>
      Number.isFinite(p?.x) &&
      Math.abs(p.x) <= field.deployX &&
      Number.isFinite(p.z) &&
      p.z >= field.front &&
      p.z <= field.rear &&
      (p.via === undefined ||
        (Array.isArray(p.via) &&
          p.via.length <= 2 &&
          p.via.every(
            (v) =>
              Number.isFinite(v?.x) &&
              Number.isFinite(v.z) &&
              Math.abs(v.x) <= field.deployX &&
              Math.abs(v.z) <= field.rear,
          ))) &&
      (p.slots === undefined ||
        (Array.isArray(p.slots) &&
          p.slots.length <= 10 &&
          p.slots.every(
            (v) =>
              Number.isFinite(v?.dx) &&
              Number.isFinite(v.dz) &&
              Math.abs(p.x + v.dx) <= field.deployX + 0.0051 &&
              p.z + v.dz >= field.front - 0.0051 &&
              // The last posts round our flag lie a little behind the line.
              p.z + v.dz <= field.last &&
              (v.watch === undefined || validWatch(v.watch)) &&
              (v.order === undefined || validDirective(v.order, false)),
          ))) &&
      (p.wait === undefined || [0, 20, 40, -1].includes(p.wait)) &&
      (p.how === undefined || ['quiet', 'steady', 'fast'].includes(p.how)) &&
      (p.flag === undefined || ['A', 'B', 'C', 'D'].includes(p.flag)) &&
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
    frag: !!msg.frag,
    crouch: !!msg.crouch,
    sprint: !!msg.sprint,
    whistle: !!msg.whistle,
  }
}

// One authority for both the Node host and the Android room leader.
export function match(orders, size = 25) {
  const peers = [{}, {}]
  const s = create(orders, undefined, size, { mode: 'bases' })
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
