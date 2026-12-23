import test from 'node:test'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { host } from '../server.js'
import { basePlan } from '../src/orders.js'
import WebSocket from 'ws'
import { create } from '../src/battle.js'
import { match } from '../src/match.js'
import { validPacket } from '../src/lan.js'

test(
  'two clients share a battle, swap uniquely and cannot set their own health',
  { timeout: 8000 },
  async (t) => {
    const server = host().listen(0, '127.0.0.1')
    await once(server, 'listening')
    const url = 'ws://127.0.0.1:' + server.address().port + '/battle'
    const a = new WebSocket(url),
      b = new WebSocket(url)
    t.after(() => {
      a.terminate()
      b.terminate()
      server.close()
    })
    const read = async (ws) => JSON.parse((await once(ws, 'message'))[0])
    await Promise.all([once(a, 'open'), once(b, 'open')])
    const orders = basePlan()
    for (const o of orders)
      o.slots = Array.from({ length: 10 }, (_, i) => ({
        dx: i,
        dz: 0,
        watch: { x: o.x + i, z: 20, yaw: i * 0.2, low: i % 2 === 0 },
      }))
    a.send(JSON.stringify({ host: orders, size: 50 }))
    const { code } = await read(a)
    assert.match(code, /^[A-F0-9]{6}$/)
    b.send(JSON.stringify({ join: code }))
    const [first, second] = await Promise.all([read(a), read(b)])
    assert.notEqual(first.id, second.id)
    assert.deepEqual(first.state, second.state)
    assert.equal(first.state.units.length, 100)
    for (const client of [first, second]) assert.deepEqual(client.start, orders)
    a.send(JSON.stringify({ id: first.id, swap: true, hp: 9999 }))
    let msg = await read(a)
    while (msg.id === first.id) msg = await read(a)
    assert.notEqual(msg.id, second.id)
    assert.equal(msg.ally, second.id)
    assert.equal(msg.state.units[msg.id][3], 100)
    assert.ok(msg.cooldown > msg.state.tick)
    a.close()
    await once(b, 'close')
  },
)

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
