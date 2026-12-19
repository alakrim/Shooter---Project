import test from 'node:test'
import assert from 'node:assert/strict'
import { drill, sizes, frameStats } from '../src/drill.js'
import { advance, create } from '../src/battle.js'

test('benchmark reports elapsed FPS and nearest-rank p95 with stutters included', () => {
  const samples = [...Array(18).fill(10), 40, 80]
  assert.deepEqual(frameStats(samples), { frames: 20, ms: 300, fps: 66.7, p95: 40, slow: 10 })
  assert.throws(() => frameStats([]))
})
test('every benchmark size sustains a firefight with all five roles and no casualties', () => {
  assert.deepEqual(sizes, [5, 10, 15, 20, 25, 30, 35, 40, 45, 50])
  for (const size of sizes) {
    const { s, controls } = drill(size)
    assert.equal(s.units.length, size * 2)
    let shots = 0
    for (let i = 0; i < 230; i++) {
      advance(s, controls)
      shots += s.events.filter((e) => e.kind === 'shot').length
    }
    assert.ok(shots > 0)
    assert.deepEqual(s.alive, [size, size])
    assert.ok(s.units.every((u) => u.hp === 100 && Number.isFinite(u.x + u.z)))
    for (const side of [0, 1])
      for (let r = 0; r < 5; r++)
        assert.equal(s.units.filter((u) => u.side === side && u.role === r).length, size / 5)
  }
  assert.equal(create().drill, undefined)
  for (const n of [0, 1, 6, 55]) assert.throws(() => drill(n))
})
