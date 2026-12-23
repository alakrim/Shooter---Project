import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, create, distance, kinds, reachable, rise, wave } from '../src/cellar/sim.js'
import * as plan from '../src/cellar/plan.js'
import * as ground from '../src/cellar/ground.js'
import { cage, call, engine, hatches, holes, lockers, machine, phones, rooms, spots, tonics, tuner, ways } from '../src/cellar/plan.js'
import { cellOf, centre, cols, flow, kindOf, limit, move, rows, walkable } from '../src/cellar/ground.js'
import { haunt, kinds as turns } from '../src/cellar/dread.js'
import { bearing } from '../src/cellar/senses.js'
import { stats } from '../src/cellar/arms.js'
import { fresh, hire, jobs, pay, ring, trade } from '../src/cellar/trade.js'

// The same rules hold in every building: MAP=quarry node --test test/cellar.test.js
plan.use(process.env.MAP ?? 'mill')
const mill = plan.map.id === 'mill'
// What only the mill has: the chapel under it, the cells, the lift.
const below = mill ? test : test.skip
const run = (s, seconds, input = {}, each) => {
  for (let i = 0; i < seconds * 60 && !s.over; i++) {
    advance(s, typeof input === 'function' ? input(s, i) : input)
    if (each?.(s) === false) return
  }
}
// Nobody comes and nothing stirs, unless the test asks for it.
const still = (seed) => {
  const s = create(seed)
  s.until = 1e9
  s.dead.length = 0
  s.fear.next = s.fear.omen = 1e9
  return s
}
// How far it is to a thing, from the room it is in.
const lowest = (field, v) => {
  let best = limit
  for (let a = -5; a <= 5; a++)
    for (let b = -5; b <= 5; b++) {
      const x = v.x + a * 0.25,
        z = v.z + b * 0.25
      if (v.room && (plan.roomAt(x, z)?.id ?? v.room) !== v.room) continue
      best = Math.min(best, field[cellOf(x, z)] ?? limit)
    }
  return best
}
// Stand before a thing and look at it.
const face = (s, v) => {
  let best = null
  for (let a = -6; a <= 6; a++)
    for (let b = -6; b <= 6; b++) {
      const at = { x: v.x + a * 0.2, z: v.z + b * 0.2 },
        d = distance(at, v)
      if (d > 0.75 && d < 1.3 && walkable(at.x, at.z) && (!best || d < best.d)) best = { ...at, d }
    }
  Object.assign(s.p, { x: best.x, z: best.z, vx: 0, vz: 0, yaw: bearing(best, v) })
}
const digest = (s) => JSON.stringify([s.p, s.dead.map((u) => [u.kind, u.x, u.z, u.state, u.hp]), s.doors, s.chairs, s.fear.last, s.nine && [s.nine.x, s.nine.z]])

test('The same night twice is the same night', () => {
  const night = () => {
    const s = create(4242)
    run(s, 70, (s, i) => ({ yaw: i * 0.004, z: 1, fire: i % 90 < 2, run: i % 400 > 300 }))
    return digest(s)
  }
  assert.equal(night(), night())
})

test('Every night can be finished: fuses, engine, machine and lift can all be reached', () => {
  const field = new Uint16Array(cols * rows)
  for (let k = 0; k < 60; k++) {
    const s = create(k * 7919 + 3)
    // Barricades can be broken; what the engine unlocks stays shut until it runs.
    const doors = s.doors.map((d) => ({ ...d, barred: 0 }))
    flow(field, s.p.x, s.p.z, doors)
    const fuses = spots.filter((v, i) => s.spots[i].item === 'fuse')
    assert.equal(fuses.length, 3)
    assert.equal(new Set(fuses.map((v) => v.room)).size, 3, 'three rooms')
    assert.ok(lowest(field, engine) < limit)
    assert.equal(fuses.filter((v) => lowest(field, v) < limit).length, 2, 'the third one costs money')
    flow(field, s.p.x, s.p.z, doors.map((d) => ({ ...d, locked: d.locked && !d.price })))
    for (const v of [...fuses, ...lockers, ...tonics, ...hatches, ...phones, tuner]) assert.ok(lowest(field, v) < limit, 'seed ' + k + ' reaches ' + JSON.stringify(v))
    flow(field, s.p.x, s.p.z, doors.map((d, i) => ({ ...d, locked: d.locked && !ways[i].power })))
    for (const v of [cage, call]) assert.ok(lowest(field, v) < limit)
    // The machine may stand behind a door that costs money.
    assert.ok(lowest(field, machine) < limit || !mill)
  }
})

test('Rounds grow, and each new kind is met on its own terms', () => {
  assert.deepEqual([...new Set(wave(1))], ['walker'])
  assert.ok(wave(2).includes('crawler') && !wave(2).includes('runner'))
  assert.ok(wave(4).includes('dodger') && wave(5).includes('stoker'))
  for (let n = 1; n < 14; n++) assert.ok(wave(n + 1).length >= wave(n).length - 1 && wave(n).length > 0)
  assert.ok(wave(12).length > wave(3).length * 2)
})

test('From every room the dead find their way to you', () => {
  for (const r of rooms) {
    if (ways.some((w) => w.cell && [w.a, w.b].includes(r.id) && mill && r.id !== 'west')) continue
    const s = still(11)
    for (const d of s.doors) Object.assign(d, { barred: 0, locked: false, open: true, swing: 1 })
    let at = null
    for (let i = 0; i < 400 && !at; i++) {
      const x = r.x0 + 0.5 + ((i * 7) % 20) * ((r.x1 - r.x0 - 1) / 20),
        z = r.z0 + 0.5 + Math.floor(i / 20) * ((r.z1 - r.z0 - 1) / 20)
      if (walkable(x, z)) at = { x, z }
    }
    const u = { id: 900, kind: 'walker', ...at, y: 0, yaw: 0, hp: 100, full: 100, state: 'hunt', t: 0, gone: 0, low: false, high: 0, speed: 1.1, pace: 0, seed: 0.4, look: 0, cd: 0, calm: 0, wait: 0, vx: 0, vz: 0, limb: {} }
    s.dead.push(u)
    let near = 99
    run(s, 90, {}, () => {
      s.p.hp = 100
      near = Math.min(near, distance(u, s.p))
      return near > 1.2
    })
    assert.ok(near <= 1.2, `${r.id}: stops ${near.toFixed(1)} m away at ${u.x.toFixed(1)}, ${u.z.toFixed(1)}`)
  }
})

test('What the house does to frighten you never hurts you or shuts you in', () => {
  const met = {}
  for (const kind of turns)
    for (let k = 0; k < 14; k++) {
      const s = still(k * 104729 + 17)
      for (const d of s.doors) d.barred = 0
      if (k % 2) for (const d of s.doors) if (!d.locked) Object.assign(d, { open: true, swing: 1 })
      s.round = 2
      const r = rooms[(k * (mill ? 5 : 7)) % rooms.length]
      Object.assign(s.p, { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, yaw: k })
      if (!walkable(s.p.x, s.p.z)) continue
      let answer = null
      for (let n = 0; n < 30 && answer === null; n++) answer = haunt(s, kind)
      if (!answer) continue
      met[kind] = (met[kind] ?? 0) + 1
      const locked = s.doors.map((d) => [d.locked, d.barred, d.broken])
      run(s, 80, (s) => ({ yaw: s.p.yaw + 0.01 }))
      assert.equal(s.p.hp, 100, kind)
      assert.equal(s.killed, 0)
      assert.equal(s.nine, null, kind + ' is over at some point')
      assert.deepEqual(s.doors.map((d) => [d.locked, d.barred, d.broken]), locked, kind)
      assert.equal(s.p.dark, 0)
    }
  for (const kind of ['nine', 'dark', 'slam', 'above', 'prints', 'roll']) assert.ok(met[kind], kind + ' happens somewhere')
})

test('Number nine goes to what is missing, and is not there to be shot', () => {
  let led = 0,
    tried = 0
  for (let k = 0; k < 40; k++) {
    const s = still(k * 6151 + 9)
    for (const d of s.doors) if (!d.locked) Object.assign(d, { barred: 0, open: true, swing: 1 })
    const r = rooms[(k * 3) % rooms.length]
    Object.assign(s.p, { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, yaw: k * 0.7 })
    if (!walkable(s.p.x, s.p.z)) continue
    tried++
    let answer = null
    for (let n = 0; n < 30 && answer === null; n++) answer = haunt(s, 'nine')
    if (!answer) continue
    led++
    assert.ok(spots.some((v, i) => s.spots[i].item === 'fuse' && v.x === s.nine.to.x && v.z === s.nine.to.z), 'he is on his way to a fuse')
    assert.ok(!s.dead.includes(s.nine))
    s.fuses = 3
    // Shoot at him: he is gone and nobody has died.
    const u = s.nine
    Object.assign(u, { state: 'stand', x: s.p.x + Math.sin(s.p.yaw) * 3, z: s.p.z - Math.cos(s.p.yaw) * 3 })
    advance(s, { fire: true })
    if (s.nine) continue
    assert.equal(s.killed, 0)
  }
  assert.ok(led > tried * 0.22, 'he finds a way in ' + led + ' of ' + tried + ' places')
})

const throughTheNight = (silence) => {
  const s = still(5)
  // The engine: three fuses, four seconds of work.
  face(s, engine)
  advance(s)
  assert.equal(reachable(s).kind, 'none', 'nothing without fuses')
  s.fuses = 3
  run(s, 5, { act: true })
  assert.ok(s.power)
  assert.ok(s.doors.every((d, i) => !ways[i].power || !d.locked), 'the power doors are free')
  s.queue.length = 0
  s.phase = 'quiet'
  s.until = 1e9
  if (silence) {
    s.dead.push({ ...structuredClone({ id: 901, kind: 'runner', x: 0, z: 0, y: 0, yaw: 0, hp: 50, full: 50, state: 'hunt', t: 0, gone: 0, low: false, high: 0, speed: 0, pace: 0, seed: 0.4, look: 0, cd: 9, calm: 9, wait: 0, vx: 0, vz: 0, limb: {} }) })
    face(s, machine)
    run(s, 0.1)
    run(s, 6, { act: true }, () => s.tone)
    assert.equal(s.tone, false)
    assert.equal(s.dead.find((u) => u.id === 901).hp, 0, 'when it is quiet they fall')
    s.until = 1e9
    s.dead.length = 0
  }
  face(s, call)
  run(s, 0.1)
  run(s, 0.7, { act: true })
  assert.equal(s.lift, 'coming')
  s.queue.length = 0
  const opened = new Set()
  run(s, silence ? 46 : 76, {}, () => {
    s.p.hp = 100
    s.dead = s.dead.filter((u) => u.kind === 'matron')
    if (s.dead.length) s.dead.length = 0
    for (const e of s.events) if (e.kind === 'door' && e.how === 'cell') opened.add(e.id)
  })
  assert.equal(s.lift, 'here')
  assert.equal(opened.size, ways.filter((w) => w.cell).length, 'the lift opens the cells')
  face(s, cage)
  run(s, 3, { act: true })
  return s.over
}
test('Two ways out: with the machine still running, or in silence', () => {
  assert.equal(throughTheNight(false), 'out')
  assert.equal(throughTheNight(true), 'done')
})

test('A wheelchair rolls away from you and never stands in your way for good', () => {
  const s = still(8)
  const c = s.chairs[0]
  assert.ok(c)
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const from = { x: c.x - dx * 1.1, z: c.z - dz * 1.1 }
    if (!walkable(from.x, from.z)) continue
    Object.assign(s.p, { ...from, vx: 0, vz: 0, yaw: Math.atan2(dx, -dz) })
    const was = { x: c.x, z: c.z }
    run(s, 2.5, { z: 1, yaw: s.p.yaw })
    assert.ok(distance(c, was) > 0.15 || distance(s.p, from) > 0.8, 'something gives')
    const out = move({ x: c.x, z: c.z }, 0, 0, 0.3)
    assert.ok(distance(out, c) < 0.02, 'the chair stands in nothing')
    assert.ok(distance(c, s.p) > 0.4)
  }
})

test('Some of them step out of the way of a shot', () => {
  let dodged = 0,
    shots = 0
  for (let k = 0; k < 24; k++) {
    const s = still(k * 31 + 1)
    Object.assign(s.p, { x: -8, z: 7, yaw: Math.PI / 2, lamp: true })
    s.dead.push({ id: 950, kind: 'dodger', x: -1, z: 7, y: 0, yaw: -Math.PI / 2, hp: 400, full: 400, state: 'hunt', t: 0, gone: 0, low: false, high: 0, speed: 2.5, pace: 0, seed: 0.4, look: 0, cd: 0, calm: 0, wait: 0, vx: 0, vz: 0, limb: { head: 400, armL: 400, armR: 400, legL: 400, legR: 400 } })
    run(s, 1.2, (s, i) => ({ yaw: Math.PI / 2 + 0.02, fire: i % 30 === 3 }), (s) => {
      for (const e of s.events) {
        if (e.kind === 'shot') shots++
        if (e.kind === 'dodge') dodged++
      }
    })
  }
  assert.ok(dodged >= 8, dodged + ' of ' + shots)
})

test('A door holds them for a while, a nailed hole as well', () => {
  const s = still(21)
  const h = holes[0]
  s.holes[0].boards = 5
  s.round = 1
  s.dead.push({ id: 960, kind: 'walker', x: h.x - h.nx * 1.5, z: h.z - h.nz * 1.5, y: 0, yaw: 0, hp: 100, full: 100, state: 'dig', t: 0, gone: 0, low: false, high: 0, speed: 1, pace: 0, seed: 0.4, look: 0, cd: 0, calm: 0, wait: 0, vx: 0, vz: 0, limb: {}, hole: 0, side: 0 })
  s.holes[0].busy = 1
  let through = null
  run(s, 30, {}, (s) => {
    if (s.dead[0].hole === undefined) {
      through = s.time
      return false
    }
  })
  assert.ok(through > 6 && through < 20, 'five boards take ' + through + ' s')
  assert.ok(Object.values(kinds).every((k) => k.hurt > 0 && k.wind > 0))
})

test('Nobody gets stuck between the furniture', () => {
  let seed = 77
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
  const free = []
  for (let i = 0; i < cols * rows; i++) if (!kindOf[i]) free.push(centre(i))
  for (const kind of ['walker', 'dodger', 'crawler', 'stoker'])
    for (let k = 0; k < 9; k++) {
      const s = still(k + 1),
        K = kinds[kind],
        from = free[Math.floor(rnd() * free.length)],
        to = free[Math.floor(rnd() * free.length)]
      for (const d of s.doors) Object.assign(d, { barred: 0, locked: false, open: true, swing: 1 })
      Object.assign(s.p, { x: to.x, z: to.z, yaw: 1 })
      run(s, 0.25)
      const way = s.field[cellOf(from.x, from.z)]
      if (way >= limit) continue
      const u = rise(s, kind, from.x, from.z, 'hunt')
      Object.assign(u, { hp: 1e6, full: 1e6 })
      let there = false
      run(s, (way / 40 / K.speed[0]) * 2.5 + 20, {}, () => {
        s.p.hp = 100
        there = distance(u, s.p) < K.reach + 0.2
        return !there
      })
      assert.ok(there, `${kind} from ${from.x.toFixed(1)}, ${from.z.toFixed(1)} to ${to.x.toFixed(1)}, ${to.z.toFixed(1)} ends at ${u.x.toFixed(1)}, ${u.z.toFixed(1)}`)
    }
})

test('There is no corner where nobody can come near you', () => {
  // Every place a man could squeeze into, on a fine grid from the lift.
  const h = 0.0625,
    { x0, x1, z0, z1 } = plan.bounds,
    w = Math.ceil((x1 - x0) / h),
    seen = new Uint8Array(w * Math.ceil((z1 - z0) / h)),
    where = (i) => ({ x: x0 + ((i % w) + 0.5) * h, z: z0 + (Math.floor(i / w) + 0.5) * h })
  const first = Math.floor((0 - x0) / h) + w * Math.floor((14.4 - z0) / h),
    queue = [first],
    field = new Uint16Array(ground.cols * ground.rows)
  ground.flow(field, 0, 14.4, plan.ways.map(() => ({ open: true })))
  seen[first] = 1
  for (let n = 0; n < queue.length; n++) {
    const { x, z } = where(queue[n])
    // The way from here leads out, however the grid falls.
    let way = false
    for (let i = -2; i <= 2 && !way; i++) for (let j = -2; j <= 2 && !way; j++) way = ground.reached(field, x + i * ground.cell, z + j * ground.cell)
    assert.ok(way, `${x.toFixed(2)}, ${z.toFixed(2)}`)
    for (const d of [1, -1, w, -w]) {
      const j = queue[n] + d
      if (seen[j]) continue
      seen[j] = 1
      const v = where(j),
        p = ground.move({ ...v }, 0, 0)
      if (Math.hypot(p.x - v.x, p.z - v.z) < 1e-6 && ground.open(v.x, v.z)) queue.push(j)
    }
  }
  assert.ok(queue.length > 60000)
  // And the search from there starts on the right side of the wall.
  for (let n = 0; n < queue.length; n += 61) {
    const { x, z } = where(queue[n])
    ground.flow(field, x, z, plan.ways.map(() => ({ open: true })))
    assert.ok(ground.reached(field, 0.1, 14.4), `from ${x.toFixed(2)}, ${z.toFixed(2)}`)
    if (!ground.walkable(x, z)) assert.ok([-2, -1, 0, 1, 2].some((i) => [-2, -1, 0, 1, 2].some((j) => field[ground.cellOf(x + i * ground.cell, z + j * ground.cell)] <= 28)), `near ${x.toFixed(2)}, ${z.toFixed(2)}`)
  }
})

test('A shot does not wake those behind a locked gate, and the round ends without them', () => {
  const s = create(3)
  s.dead.length = 0
  s.queue.length = 0
  s.phase = 'wave'
  s.round = 2
  const u = { id: 9001, kind: 'walker', x: 0, z: -17.4, y: 0, yaw: 0, hp: 100, full: 100, state: 'hunt', t: 0, gone: 0, low: false, high: 0, speed: 0.8, pace: 0, seed: 0.4, look: 0, cd: 0, calm: 9, wait: 0, vx: 0, vz: 0, wind: 0.4, limb: { head: 50, armL: 40, armR: 40, legL: 60, legR: 60 } }
  s.dead.push(u)
  for (let i = 0; i < 30; i++) advance(s, { yaw: 0, pitch: 0 })
  assert.equal(s.phase, 'quiet')
})

// --- money ---------------------------------------------------------------------
const target = (s, more = {}) => {
  const u = rise(s, 'walker', s.p.x + Math.sin(s.p.yaw) * 1.1, s.p.z - Math.cos(s.p.yaw) * 1.1, 'hunt')
  return Object.assign(u, { hp: 1, yaw: s.p.yaw + Math.PI, cd: 9 }, more)
}
const hold = (s, seconds, input = {}) => {
  advance(s)
  run(s, seconds, { act: true, yaw: s.p.yaw, ...input })
}

test('They pay for every tag, more for a clean one, and nothing for what the silence takes', () => {
  const s = still(31)
  Object.assign(s.p, { x: 0, z: 13, yaw: 0, pitch: 0 })
  target(s, { hp: 100 })
  s.shop.fell = 1e9
  const was = s.p.money
  advance(s, { fire: true, yaw: 0, pitch: -0.12 })
  assert.equal(s.p.money, was + pay.hit, 'a hit')
  Object.assign(s.dead[0], { hp: 1, state: 'hunt' })
  run(s, 0.6, { yaw: 0 })
  Object.assign(s.dead[0], { x: s.p.x, z: s.p.z - 1.2, state: 'hunt', t: 0 })
  advance(s, { fire: true, yaw: 0, pitch: -0.3 })
  assert.ok(s.p.money >= was + pay.hit * 2 + pay.kill, 'and a tag')
  assert.equal(s.p.earned, s.p.money - was)
})

test('A locker sells a gun, then its cartridges, and never gives credit', () => {
  const s = still(32),
    v = lockers[0]
  face(s, v)
  s.p.money = v.price - 1
  hold(s, 1)
  assert.equal(s.offer.kind, 'none')
  assert.equal(s.offer.short, 1)
  assert.equal(s.p.guns.length, 1)
  s.p.money = v.price + 1000
  hold(s, 1)
  assert.equal(s.p.guns[1].id, v.gun)
  assert.equal(s.p.money, 1000, 'paid once, however long the hand stays there')
  run(s, 0.6)
  s.p.guns[1].spare = 0
  hold(s, 1)
  assert.equal(s.p.guns[1].spare, stats(s.p.guns[1]).spare)
  assert.ok(s.p.money < 1000 && s.p.money > 500)
  // Two hands: a third gun takes the place of the one in them.
  face(s, lockers[1])
  s.p.money = 9999
  run(s, 0.6, { yaw: s.p.yaw })
  hold(s, 1)
  assert.deepEqual(s.p.guns.map((g) => g.id), ['revolver', lockers[1].gun])
})

test('The flame thrower burns on after you let go; the horn clears what is in front of you', () => {
  const s = still(38)
  Object.assign(s.p, { x: 0, z: 14, yaw: 0, guns: [fresh('flame')], slot: 0 })
  const near = target(s, { x: 0.2, z: 11.5, hp: 400 }),
    behind = target(s, { x: 0.2, z: 15.4, hp: 400 })
  run(s, 0.5, { fire: true })
  const then = near.hp
  assert.ok(then < 400 && behind.hp === 400)
  const was = s.p.money
  run(s, 1.5, {})
  assert.ok(near.hp < then, 'it sticks')
  assert.ok(s.p.money - was < 200, 'they do not pay for every drop of oil')
  const h = still(39)
  Object.assign(h.p, { x: 0, z: 14, yaw: 0, guns: [fresh('horn')], slot: 0 })
  const row = [-0.8, 0, 0.8].map((x) => target(h, { x, z: 11.2, hp: 200 })),
    back = target(h, { x: 0, z: 15.3, hp: 200 })
  advance(h, { fire: true })
  assert.ok(row.every((u) => u.hp <= 0) && back.hp === 200)
  assert.equal(h.p.guns[0].ammo, 0)
})

test('A door with a slot opens for money, and the works with it', () => {
  const s = still(33)
  const id = ways.findIndex((w) => w.lot),
    w = ways[id]
  Object.assign(s.p, w.axis === 'x' ? { x: w.x - 0.9, z: w.z, yaw: Math.PI / 2 } : { x: w.x, z: w.z - 0.9, yaw: Math.PI })
  s.p.money = 0
  hold(s, 1)
  assert.ok(s.doors[id].locked && s.offer.short === w.price)
  s.p.money = w.price
  hold(s, 0.6)
  assert.ok(!s.doors[id].locked && s.p.money === 0)
  assert.ok(ways.every((v, i) => v.lot !== w.lot || !s.doors[i].locked), 'the other door of the same room as well')
})

test('The hatch sends anything, sometimes nothing, and moves when the rope breaks', () => {
  const got = {}
  let moved = 0
  const s = still(34)
  for (let n = 0; n < 90; n++) {
    const h = s.shop.hatch,
      at = h.at
    face(s, hatches[at])
    s.p.money = ring
    s.p.guns = [s.p.guns[0]]
    s.p.slot = 0
    s.p.swap = 0
    advance(s)
    hold(s, 0.6)
    assert.equal(h.state, 'comes')
    assert.equal(s.p.money, 0)
    run(s, 6, {}, () => h.state !== 'open')
    got[h.item] = (got[h.item] ?? 0) + 1
    if (h.item === 'rope') assert.equal(s.p.money, ring, 'the money comes back')
    else if (stats({ id: h.item })) {
      const { item } = h
      run(s, 0.1)
      run(s, 0.1, { act: true, yaw: s.p.yaw })
      assert.equal(s.p.guns[1].id, item)
    }
    run(s, 12, {}, () => h.state !== 'still')
    assert.equal(h.state, 'still')
    if (h.at !== at) moved++
    s.fear.act = null
    s.p.hp = 100
  }
  assert.ok(got.nothing > 2 && got.rope > 2 && got.rope === moved, JSON.stringify(got))
  assert.ok(Object.keys(got).length > 8, JSON.stringify(got))
  assert.ok(Object.entries(got).filter(([k]) => stats({ id: k })).reduce((a, [, n]) => a + n, 0) > 50, 'mostly guns')
})

test('A bottle is drunk once; the last ration gets you up once', () => {
  const s = still(35)
  for (const v of tonics) {
    face(s, v)
    s.p.money = v.price
    run(s, 2, { yaw: s.p.yaw })
    hold(s, 1)
    assert.ok(s.p.tonics[v.kind], v.kind)
    assert.equal(s.p.money, 0)
  }
  assert.equal(s.p.full, 160)
  Object.assign(s.p, { hp: 5, x: 0, z: 12.4, yaw: 0 })
  const u = target(s, { hp: 100, cd: 0 })
  run(s, 3, { yaw: s.p.yaw })
  assert.equal(s.over, null)
  assert.ok(!s.p.tonics.ration && s.p.hp > 0)
  s.p.hp = 1
  run(s, 12, {}, () => (Object.assign(u, { hp: 100 }), true))
  assert.equal(s.over, 'dead', 'not twice')
})

test('Every job on the telephone can be done and is paid once', () => {
  for (const kind of jobs) {
    const s = still(36)
    Object.assign(s.p, { x: 0, z: 13, yaw: 0 })
    for (const d of s.doors) Object.assign(d, { barred: 0, open: true, swing: 1 })
    advance(s)
    s.shop.fell = 1e9
    assert.ok(hire(s, kind), kind)
    const j = s.shop.job,
      was = s.p.money
    assert.ok(j.say && j.line && j.say.includes('{room}') === !!j.at, j.say)
    const event = { heads: { kind: 'kill', who: 'walker', how: 'shot', part: 'head', x: 0, z: 0 }, club: { kind: 'kill', who: 'walker', how: 'club', part: 'chest', x: 0, z: 0 }, sidearm: { kind: 'kill', who: 'walker', how: 'shot', side: true, x: 0, z: 0 }, boards: { kind: 'nail' }, whole: { kind: 'quiet', n: 1 } }[kind]
    const spot = j.spot !== undefined ? spots[j.spot] : null
    if (spot) face(s, spot)
    if (kind === 'dark') s.p.lamp = false
    const yaw = s.p.yaw
    for (let i = 0; i < 60 * 60 && s.shop.job; i++) {
      if (event || kind === 'legs') {
        s.events.splice(0, 99, event ?? { kind: 'limb', part: 'legL', id: i })
        trade(s)
      } else advance(s, { yaw, act: kind === 'file' })
    }
    assert.equal(s.shop.job, null, kind + ' can be done')
    assert.ok(s.p.money >= was + j.pay, kind + ' is paid')
  }
  // Turning round starts it again.
  const s = still(37)
  hire(s, 'stand')
  const v = spots[s.shop.job.spot]
  for (const d of s.doors) Object.assign(d, { barred: 0, locked: false })
  face(s, v)
  const yaw = s.p.yaw
  run(s, 15, { yaw })
  assert.ok(s.shop.job.got > 12)
  run(s, 0.2, { yaw: yaw + 3 })
  assert.ok(s.shop.job.got < 1)
  run(s, 26, { yaw: yaw + 3 })
  assert.equal(s.shop.job, null)
})
