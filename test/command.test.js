import assert from 'node:assert/strict'
import test from 'node:test'
import { create, plan } from '../src/battle.js'
import { command, operations } from '../src/command.js'
import { height, linkX } from '../src/ground.js'
import { receive, snapshot } from '../src/protocol.js'
import { trialSeed } from '../scripts/seeds.js'

test('all five operations stage a reserve and only disclose orders at debrief', () => {
  for (const size of [5, 25, 50])
    for (const i of operations.keys()) {
      const s = create(plan(), trialSeed(i), size)
      assert.equal(s.command.index, i)
      assert.equal(snapshot(s).operation, undefined)
      const reserve = s.units.filter((u) => u.side && u.role === 4)
      s.tick = 480
      command(s)
      assert.equal(s.command.reserve, -1)
      assert.ok(reserve.every((u) => u.tactic === 'Hold'))
      s.flags[1].meter = 0.7
      command(s)
      const f = s.flags[s.command.reserve]
      assert.ok(f)
      assert.ok(reserve.every((u) => u.tactic === 'Advance' && u.order === f.name && !u.waypoints.length))
      s.winner = 1
      const client = create(plan(), 1, size)
      receive(client, snapshot(s))
      assert.equal(client.command.index, i)
      assert.equal(client.command.reserve, s.command.reserve)
    }
})
test('unseen enemy movements cannot change the reserve decision', () => {
  const send = (x) => {
    const s = create(plan(), trialSeed(0))
    s.tick = 720
    s.units.slice(0, 25).forEach((u) => (u.x = x))
    command(s)
    return s.command.reserve
  }
  assert.equal(send(-60), send(60))
  assert.ok(send(0) >= 0)
})
test('both reserve trenches and their connections provide real elevation cover', () => {
  for (const sign of [-1, 1]) {
    assert.ok(height(0, 32 * sign) < height(0, 28 * sign) - 1)
    assert.ok(height(sign * linkX(-30, 25), 25 * sign) < height(-25 * sign, 25 * sign) - 1)
  }
})
