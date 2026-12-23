import test from 'node:test'
import assert from 'node:assert/strict'
import { basePlan } from '../src/orders.js'
import { create } from '../src/battle.js'
import { match } from '../src/match.js'
import { battleLine, validPacket } from '../src/lan.js'

test('two ends of a line share a battle, swap uniquely and cannot set their own health', { timeout: 8000 }, async (t) => {
  const orders = basePlan()
  for (const o of orders)
    o.slots = Array.from({ length: 10 }, (_, i) => ({ dx: i, dz: 0, watch: { x: o.x + i, z: 20, yaw: i * 0.2, low: i % 2 === 0 } }))
  // What goes over the line is text, there and back.
  let a, b
  const copy = (m) => JSON.parse(JSON.stringify(m)),
    started = new Promise((r) => {
      b = battleLine((m) => a.hear(copy(m)), null, undefined)
      a = battleLine((m) => { const first = b.hear(copy(m)); if (first) r(first) }, orders, 50)
    })
  t.after(() => (a.close(), b.close()))
  const first = a.begin(),
    second = await started
  assert.notEqual(first.id, second.id)
  assert.deepEqual(copy(first.state), second.state)
  assert.equal(first.state.units.length, 100)
  for (const end of [first, second]) assert.deepEqual(copy(end.start), copy(orders))
  const until = (end, ok) => new Promise((r) => (end.onmessage = ({ data }) => { const m = JSON.parse(data); if (ok(m)) r(m) }))
  b.send(JSON.stringify({ id: second.id }))
  const swapped = until(a, (m) => m.id !== first.id)
  a.send(JSON.stringify({ id: first.id, swap: true, hp: 9999 }))
  const msg = await swapped
  assert.notEqual(msg.id, second.id)
  assert.equal(msg.ally, second.id)
  assert.equal(msg.state.units[msg.id][3], 100)
  assert.ok(msg.cooldown > msg.state.tick)
  // The guest walks because he pushes, on the picture that comes back to him.
  const there = second.state.units[second.id].slice(1, 3)
  const walked = until(b, (m) => Math.hypot(m.state.units[second.id][1] - there[0], m.state.units[second.id][2] - there[1]) > 0.5)
  const push = setInterval(() => b.send(JSON.stringify({ id: second.id, z: 1, yaw: 0 })), 33)
  await walked
  clearInterval(push)
  // Nonsense closes it.
  const shut = new Promise((r) => (b.onclose = r))
  b.hear({ id: 1, state: 'no' })
  assert.equal((await shut).reason, 'invalid')
})

test('a player who falls goes on as a mate, and rides along once his squad is gone', () => {
  const game = match(basePlan())
  const [a, b] = game.initial()
  const s = create(a.start, 3, a.state.size, { mode: a.state.mode })
  assert.equal(s.units[a.id].squad, 0)
  assert.equal(s.units[b.id].squad, 1)
  const step = () => game.tick() ?? game.tick()
  const kill = (ids) => {
    for (const id of ids) game.state.units[id].hp = 0
  }
  kill([a.id])
  let frame
  for (let i = 0; i < 30; i++) frame = step()[0]
  assert.equal(frame.id, a.id)
  for (let i = 0; i < 12; i++) frame = step()[0]
  assert.notEqual(frame.id, a.id)
  assert.equal(s.units[frame.id].squad, 0)
  assert.equal(frame.riding, 0)
  kill(s.units.filter((u) => !u.side && u.squad === 0).map((u) => u.id))
  for (let i = 0; i < 45; i++) frame = step()[0]
  assert.notEqual(s.units[frame.id].squad, 0)
  assert.notEqual(frame.id, frame.ally)
  assert.ok(frame.riding > frame.state.tick)
  // Pushing the stick does nothing for a man who is not yours yet.
  while (frame.riding) frame = step()[0]
  assert.ok(frame.state.tick >= 540)
})

test('the whistle of either player sends a waiting squad', () => {
  const orders = basePlan()
  orders[1].wait = -1
  const game = match(orders)
  const [, b] = game.initial()
  const job = (frame) => frame.state.teams[1]
  let frame
  for (let i = 0; i < 20; i++) frame = game.tick() ?? game.tick()
  assert.deepEqual(job(frame[1]), ['attack', 'await'])
  game.input(1, { id: b.id, whistle: true })
  let heard = false
  for (let i = 0; i < 20; i++) {
    frame = game.tick() ?? game.tick()
    heard ||= frame[0].events.some((e) => e.kind === 'whistle')
    assert.ok(validPacket(JSON.parse(JSON.stringify(frame[1])), false))
  }
  assert.ok(heard)
  assert.equal(job(frame[1])[1], 'march')
})
