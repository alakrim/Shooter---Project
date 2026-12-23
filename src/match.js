import { validWatch } from './watch.js'
import { validDirective } from './tactics.js'
import { create, assign, advance, clamp } from './battle.js'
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
              p.z + v.dz <= field.rear + 0.0051 &&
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
  }
}

// One authority for both the Node host and the Android room leader.
export function match(orders, size = 25) {
  const peers = [{}, {}]
  const s = create(orders, undefined, size)
  function transfer(peer) {
    const id = assign(
      s,
      peers.map((p) => p.id),
    )
    if (id < 0) return false
    peer.id = id
    peer.input = controls({ yaw: s.units[id].yaw, pitch: -0.152, crouch: s.units[id].crouch })
    peer.spawn = 0
    return true
  }
  for (const peer of peers) {
    transfer(peer)
    peer.cooldown = 0
  }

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
        peer.spawn ||= s.tick + 45
        if (s.tick >= peer.spawn) transfer(peer)
      } else if (peer.swap && s.tick >= peer.cooldown && transfer(peer)) peer.cooldown = s.tick + 240
      peer.swap = false
      if (Date.now() - peer.last > 350) Object.assign(peer.input, { fire: false, x: 0, z: 0 })
      inputs[peer.id] = peer.input
    }
    advance(s, inputs)
    events.push(...s.events)
    for (const peer of peers) peer.input.reload = peer.input.smoke = peer.input.frag = false
    if (s.tick % 2 === 0 || s.winner !== -1) {
      const state = snapshot(s)

      const messages = peers.map((peer, i) => ({
        state,
        id: peer.id,
        ally: peers[1 - i].id,
        cooldown: peer.cooldown,
        events,
      }))
      events = []
      return messages
    }
  }
  return { initial, input, tick }
}
