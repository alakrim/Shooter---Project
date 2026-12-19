import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validPacket } from '../src/lan.js'
import { match, valid } from '../src/match.js'
import { plan } from '../src/navigation.js'

test('phone guest can consume a complete host battle including a smoke screen and swaps', () => {
  const orders = plan()
  Object.assign(orders[1], { tactic: 'Flank', flag: 'A' })
  const game = match(orders)
  const [host, guest] = game.initial()
  assert.ok(validPacket(guest, true))
  assert.notEqual(host.id, guest.id)
  game.input(1, { id: guest.id, smoke: true })
  let frames,
    peak = 0,
    sawSmoke = false
  for (let i = 0; i < 5400; i++) {
    const packet = game.tick()
    if (!packet) continue
    frames = packet
    const raw = JSON.stringify(packet[1])
    peak = Math.max(peak, raw.length)
    assert.ok(validPacket(JSON.parse(raw), false))
    assert.equal(packet[0].state, packet[1].state)
    if (i === 1) {
      assert.equal(packet[1].state.screens.length, 1)
      sawSmoke = true
      game.input(1, { id: guest.id, swap: true })
    }
    if (i === 3) assert.notEqual(packet[1].id, guest.id)
    if (packet[1].state.winner !== -1) break
  }
  assert.ok(sawSmoke)
  assert.ok(peak < 65536)
  assert.ok(frames[1].state.winner >= 0)
})
test('unrecognized objectives, tactics, and incomplete snapshots are rejected', () => {
  const orders = plan()
  assert.ok(valid(orders))
  const packet = match(orders).initial()[1]
  assert.ok(!validPacket({ ...packet, state: { tick: 0 } }, true))
  orders[2].tactic = 'unsupported'
  assert.ok(!valid(orders))
  orders[2].tactic = 'Hold'
  orders[2].flag = 'Q'
  assert.ok(!valid(orders))
})
