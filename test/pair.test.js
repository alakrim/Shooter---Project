import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, bleeds, create, reachable, rise } from '../src/cellar/sim.js'
import { diff, hosting, pack, patch, visiting } from '../src/cellar/pair.js'
import * as plan from '../src/cellar/plan.js'
import { cage, props } from '../src/cellar/plan.js'
import { hire, pay } from '../src/cellar/trade.js'
import { haunt } from '../src/cellar/dread.js'
import { as, bearing, distance } from '../src/cellar/senses.js'

plan.use(process.env.MAP ?? 'mill')
// Two men and nobody else, unless the test asks for it.
const quiet = (seed = 7) => {
  const s = create(seed, 2)
  s.until = 1e9
  s.dead.length = 0
  s.fear.next = s.fear.omen = 1e9
  return s
}
const run = (s, seconds, inputs = [{}, {}], each) => {
  for (let i = 0; i < seconds * 60 && !s.over; i++) {
    advance(s, typeof inputs === 'function' ? inputs(s, i) : inputs)
    if (each?.(s) === false) return
  }
}
const drop = (s, m) => as(s, m, () => {
  const u = rise(s, 'walker', m.x + 0.4, m.z, 'hunt', { yaw: 0 })
  m.hp = 1
  m.spared = -9
  u.speed = 0
  Object.assign(u, { state: 'attack', t: 1, struck: false, wind: 0.1, yaw: bearing(u, m), of: m.id })
  advance(s, [{ yaw: s.men[0].yaw }, { yaw: s.men[1].yaw }])
  s.dead.length = 0
})

test('Two come in side by side, each with his own purse', () => {
  const s = quiet()
  assert.equal(s.men.length, 2)
  const d = distance(...s.men)
  assert.ok(d > 0.5 && d < 2, 'They stand ' + d + ' apart')
  run(s, 2, [{ z: 1, yaw: s.p.yaw }, {}])
  assert.ok(s.men[0].bob > 0 && s.men[1].bob === 0)
  s.men[1].money = 0
  run(s, 0.1)
  assert.equal(s.men[0].money, pay.start)
  assert.equal(s.p, s.men[0])
})

test('Whoever goes down can be helped up, and the dead leave him alone', () => {
  const s = quiet()
  const [a, b] = s.men
  drop(s, b)
  assert.ok(b.down > bleeds - 1, 'He should lie on the floor')
  assert.equal(s.over, null)
  // One of them comes, and wants the other.
  const u = rise(s, 'walker', b.x + 0.5, b.z, 'hunt', { yaw: 0 })
  run(s, 0.5)
  assert.equal(u.of, a.id)
  s.dead.length = 0
  Object.assign(a, { hp: 100, hurt: -9 })
  const left = b.down
  a.yaw = bearing(a, b)
  assert.equal(as(s, a, () => reachable(s)).kind, 'help')
  const ups = []
  run(s, 4, () => [{ yaw: bearing(a, b), act: true }, {}], (s) => ups.push(...s.events.filter((e) => e.kind === 'up')))
  assert.equal(ups.length, 1)
  assert.equal(b.down, 0)
  assert.ok(b.hp > 20 && b.hp <= 60)
  assert.ok(left > bleeds - 3)
})

test('Nobody comes: he is lost, the Bureau pays, and he wakes up where he came in', () => {
  const s = quiet()
  const [a, b] = s.men
  b.money = 1230
  b.guns.push({ id: 'berthier', tuned: false, ammo: 5, spare: 10 })
  b.tonics.march = true
  drop(s, b)
  const had = a.money
  let lost = 0
  run(s, bleeds + 2, undefined, (s) => {
    lost += s.events.filter((e) => e.kind === 'lost').length
    return !lost
  })
  assert.equal(lost, 1)
  assert.ok(b.out > 0)
  assert.equal(a.money, had + pay.kill)
  run(s, 8)
  assert.equal(b.out, 0)
  assert.equal(b.hp, 100)
  assert.equal(b.guns.length, 1)
  assert.deepEqual(b.tonics, {})
  assert.equal(b.money, 600)
  assert.ok(distance(b, plan.start) < 2)
})

test('It is over when nobody stands any more', () => {
  const s = quiet()
  drop(s, s.men[0])
  assert.equal(s.over, null)
  drop(s, s.men[1])
  assert.equal(s.over, 'dead')
})

test('They go for the nearer one, and for the one who hurts them', () => {
  const s = quiet()
  const [a, b] = s.men
  // On the far side of the first one.
  const u = rise(s, 'walker', a.x + (a.x - b.x) * 1.5, a.z + (a.z - b.z) * 1.5, 'hunt', { yaw: 0 })
  u.speed = 0.01
  run(s, 0.8)
  assert.equal(u.of, a.id)
  Object.assign(a, { hp: 100, hurt: -9 })
  u.of = b.id
  u.grudge = s.time + 4
  run(s, 1)
  assert.equal(u.of, b.id, 'He should still want the one who hurt him')
})

test('Together or not at all, unless one of them is on the floor', () => {
  const s = quiet()
  const [a, b] = s.men
  s.power = true
  s.lift = 'here'
  Object.assign(a, { x: cage.x, z: cage.z })
  a.yaw = 0
  Object.assign(b, props.map(({ x, z }) => ({ x, z })).find((p) => distance(p, cage) > 9))
  const offer = () => as(s, a, () => reachable(s))
  assert.equal(offer().text, 'Not without your comrade')
  Object.assign(b, { x: cage.x + 0.6, z: cage.z })
  assert.equal(offer().kind, 'leave')
  Object.assign(b, { x: plan.start.x, z: plan.start.z, down: 20 })
  assert.equal(offer().text, 'Go without your comrade')
})

test('What walks about down there is meant for one of them', () => {
  const s = quiet()
  s.fear.man = 1
  as(s, s.men[1], () => haunt(s, 'above'))
  let n = 0
  run(s, 2, undefined, (s) => s.events.forEach((e) => {
    if (e.kind !== 'above') return
    n++
    assert.equal(e.man, 1)
  }))
  assert.ok(n > 3)
})

test('Both are paid for a job, whoever picked up the receiver', () => {
  const s = quiet()
  as(s, s.men[1], () => hire(s, 'dark'))
  Object.assign(s.shop.job, { need: 1 })
  s.men[1].lamp = false
  const had = s.men.map((m) => m.money)
  run(s, 1.5)
  assert.equal(s.shop.job, null)
  s.men.forEach((m, i) => assert.ok(m.money > had[i]))
})

test('Differences put one state into the other', () => {
  const a = { a: 1, b: [1, 2, { c: 3 }], d: { e: null, f: 'x' }, g: [1] },
    b = { a: 2, b: [1, 5, { c: 4, h: [] }], d: { f: 'x', i: { j: 1 } }, g: [1, 2] }
  const d = JSON.parse(JSON.stringify(diff(a, b)))
  assert.deepEqual(patch(structuredClone(a), d), b)
  assert.equal(diff(b, structuredClone(b)), undefined)
})

// A night on two devices, with a slow and uneven link in between.
const session = (seconds, delay, jitter, inputs, seed = 11) => {
  let now = 0,
    x = 7
  const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647
  const line = () => {
    const q = []
    let last = 0
    return {
      send: (o) => {
        last = Math.max(last, now + delay + Math.floor(rnd() * (jitter + 1)))
        q.push([last, JSON.stringify(o)])
      },
      take: () => {
        const l = []
        while (q.length && q[0][0] <= now) l.push(JSON.parse(q.shift()[1]))
        return l
      },
    }
  }
  const up = line(),
    down = line(),
    s = create(seed, 2),
    host = hosting(s, down.send),
    guest = visiting(seed, up.send),
    seen = { apart: 0, jump: 0 }
  let was = null
  const each = (order) => {
    now++
    for (const o of up.take()) host.hear(o.l)
    host.step(order[0])
    for (const o of down.take()) guest.hear(o)
    guest.step(order[1])
    const g = guest.s.men[1],
      at = { x: g.x + guest.slip.x, z: g.z + guest.slip.z }
    if (was) seen.jump = Math.max(seen.jump, distance(at, was))
    was = at
    seen.apart = Math.max(seen.apart, distance(g, s.men[1]))
  }
  for (let i = 0; i < seconds * 60 && !s.over; i++) each(inputs(guest.s, s, i))
  // Whoever stands still is in the same place on both sides.
  for (let i = 0; i < 60; i++) each([{ yaw: s.men[0].yaw }, { yaw: guest.s.men[1].yaw }])
  return { s, g: guest.s, seen, late: guest.late }
}

test('The guest walks at once, and both agree in the end', () => {
  const { s, g, seen } = session(20, 4, 5, (g, s, i) => [
    { yaw: i * 0.01, z: 1 },
    { yaw: Math.sin(i * 0.01) * 3, z: 1, x: i % 200 > 150 ? 1 : 0, run: i % 300 > 200, act: i % 40 < 20, lamp: i % 170 === 0 },
  ])
  const at = (m) => [m.x, m.z, m.yaw, m.hp, m.money, m.lamp, m.cell].map((v) => +(+v).toFixed(2))
  assert.deepEqual(at(g.men[1]), at(s.men[1]))
  assert.deepEqual(at(g.men[0]), at(s.men[0]))
  assert.ok(seen.apart > 0.05, 'He should have walked before the host knew')
  assert.ok(seen.jump < 0.16, 'He jumped ' + seen.jump)
  assert.deepEqual(g.dead.map((u) => [u.id, u.state, +u.x.toFixed(1)]), s.dead.map((u) => [u.id, u.state, +u.x.toFixed(1)]))
  assert.deepEqual(pack(g).spots, pack(s).spots)
  assert.deepEqual(g.doors.map((d) => d.open), s.doors.map((d) => d.open))
})

test('What he hits on his screen is hit', () => {
  const seed = 11
  let felt = 0
  const { s, g } = session(6, 6, 4, (g, s, i) => {
    const me = g.men[1]
    if (i === 0) {
      s.dead.length = 0
      s.until = 1e9
      const y = me.yaw
      rise(s, 'walker', s.men[1].x + Math.sin(y) * 2.2, s.men[1].z - Math.cos(y) * 2.2, 'hunt', { yaw: y + Math.PI })
    }
    const u = g.dead.find((u) => u.hp > 0 && u.state !== 'sleep')
    felt += g.events.filter((e) => e.kind === 'flesh' && e.man === 1).length
    return [{}, u ? { yaw: bearing(me, u), pitch: -0.12, fire: i % 30 < 3, aim: true } : { yaw: me.yaw }]
  }, seed)
  assert.ok(s.men[1].hits > 0, 'Nothing was hit')
  assert.equal(felt, s.men[1].hits)
  assert.ok(s.men[1].killed >= 1)
  assert.equal(g.men[1].killed, s.men[1].killed)
  assert.equal(g.men[1].money, s.men[1].money)
  assert.deepEqual(g.men[1].guns, s.men[1].guns)
})

test('Nonsense from the other side does nothing', () => {
  const s = create(3, 2),
    h = hosting(s, () => {})
  for (const bad of [null, 5, 'x', [null], [[]], [['a']], [[1, NaN, 'x', {}, null, 255, [[1, 'nose', 5]]]], [[2, 1e9, 1e9, 1e9, 1e9, 1, [[1, 'head', Infinity, null, 7]]]]]) h.hear(bad)
  for (let i = 0; i < 120; i++) h.step({})
  assert.ok([s.men[1].x, s.men[1].z, s.men[1].yaw, s.men[1].pitch].every(Number.isFinite))
})
