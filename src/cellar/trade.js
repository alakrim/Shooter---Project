import { arms, stats } from './arms.js'
import { fail } from './dread.js'
import { hatches, holes, lockers, map, phones, roomAt, roomOf, spots, tonics, tuner, ways } from './plan.js'
import { as, distance, inside, step, tell, upright } from './senses.js'
import { clamp, wrap } from '../sums.js'

// Money. The Bureau pays for every tag that is hung on something that has
// stopped moving, and takes it back at once: whatever is worth having down
// there has a slot in it, with a chute behind the slot. A coin rolls down for
// a long time. Nobody has ever heard one land.
const { PI, abs, floor, max, min, round, sin, cos } = Math

export const pay = { start: 500, hit: 10, kill: 60, head: 40, club: 70, board: 10, boards: 6, round: 100, find: 100 }
const extra = { runner: 10, dodger: 30, crawler: 20, stoker: 400 }
export const ring = 950

export const bottles = {
  ration: { name: 'Last ration', does: 'You get up once more' },
  march: { name: 'Forced March', does: 'Longer legs, longer breath' },
  iron: { name: 'Iron tonic', does: 'You take more' },
  steady: { name: 'Steady drops', does: 'Quicker hands' },
}
const drops = ['cartridges', 'pay', 'brandy', 'kit']

export const purse = () => ({
  // What stands where, and what it is doing.
  hatch: { at: 0, man: 0, state: 'still', t: 0, item: null, pulls: 0 },
  phone: { at: -1, t: 0, next: 1e9, calls: 0 },
  job: null, drops: [], fell: -99, double: -9, brandy: -9, boards: 0, last: '', till: -9,
})

// --- the purse -------------------------------------------------------------------
export function earn(s, amount, why) {
  const n = amount * (s.time < s.shop.double ? 2 : 1)
  s.p.money += n
  s.p.earned += n
  const now = s.events.find((e) => e.kind === 'pay' && e.man === s.p.id)
  if (now) {
    now.amount += n
    if (why !== 'hit') now.why = why
  } else tell(s, 'pay', { amount: n, why })
}
function spend(s, amount, at) {
  s.p.money -= amount
  s.p.paid += amount
  tell(s, 'spend', { amount, x: at.x, z: at.z })
}

// --- guns --------------------------------------------------------------------------
export const fresh = (id, tuned = false) => {
  const g = { id, tuned, ammo: 0, spare: 0 },
    a = stats(g)
  return Object.assign(g, { ammo: a.magazine, spare: a.found * (a.found < a.magazine ? 2 : 1) })
}
export const whole = (g) => {
  const a = stats(g)
  return g.spare >= a.spare
}
function fill(g, magazine) {
  const a = stats(g)
  g.spare = a.spare
  if (magazine) g.ammo = a.magazine
}
// Two hands, two guns. A third takes the place of the one you are holding.
export function give(s, id) {
  const p = s.p,
    g = fresh(id)
  if (p.guns.length < 2) p.guns.push(g)
  else p.guns[p.slot] = g
  p.slot = p.guns.indexOf(g)
  p.load = 0
  p.swap = 0.5
  tell(s, 'take', { gun: id, x: p.x, z: p.z })
}
const again = (g, price) => round((price * (g.tuned ? 1 : 0.4)) / 50) * 50

// --- the hatch -----------------------------------------------------------------------
// A dumb waiter. Ring, and something is sent up from a floor that is on no plan.
const sent = { berthier: 13, trenchgun: 12, mp18: 14, chauchat: 12, lewis: 11, mauser: 11, flame: 7, horn: 5, nothing: 11, hand: 4 }
export const comes = 4.4
export const stays = 10
function draw(s) {
  const h = s.shop.hatch,
    own = s.men[h.man].guns.map((g) => g.id)
  // After a few times the rope has had enough, and goes to another shaft.
  if (h.pulls > 3 && hatches.length > 1 && s.rng() < 0.16 + 0.05 * (h.pulls - 3)) return 'rope'
  const list = Object.entries(sent).filter(([k]) => !own.includes(k) && (k !== 'hand' || h.pulls > 1))
  let roll = s.rng() * list.reduce((a, [, n]) => a + n, 0)
  return list.find(([, n]) => (roll -= n) < 0)?.[0] ?? 'nothing'
}
function hatch(s) {
  const h = s.shop.hatch
  if (h.state === 'still') return
  h.t += step
  const at = hatches[h.at]
  if (h.state === 'comes' && h.t >= comes) {
    h.item = draw(s)
    h.state = 'open'
    h.t = 0
    tell(s, 'hatch', { how: 'opens', item: h.item, x: at.x, z: at.z })
    if (h.item === 'rope') as(s, s.men[h.man], () => earn(s, ring, 'back'))
  } else if (h.state === 'open') {
    // Something that was not sent for.
    if (h.item === 'hand' && h.t > 0.55 && !h.done) {
      h.done = true
      for (const p of s.men)
        if (upright(p) && distance(at, p) < 1.9) {
          p.dark = max(p.dark, 1.9)
          tell(s, 'hatch', { how: 'hand', x: at.x, z: at.z, man: p.id })
        }
    }
    if (h.t >= { nothing: 3.2, hand: 1.5, rope: 3.4 }[h.item] || h.t >= stays) shutter(s)
  } else if (h.state === 'shuts' && h.t >= 1.1) {
    const gone = h.item === 'rope'
    Object.assign(h, { state: 'still', t: 0, item: null, done: false })
    if (gone) {
      const others = hatches.filter((v) => v.id !== h.at),
        near = others.filter((v) => inside(s, v.x + sin((v.turn * PI) / 180) * 0.8, v.z + cos((v.turn * PI) / 180) * 0.8))
      const list = near.length ? near : others
      h.at = list[floor(s.rng() * list.length)].id
      h.pulls = 0
      tell(s, 'hatch', { how: 'moves', x: hatches[h.at].x, z: hatches[h.at].z, room: hatches[h.at].room })
    }
  }
}
function shutter(s) {
  const h = s.shop.hatch,
    at = hatches[h.at]
  h.state = 'shuts'
  h.t = 0
  tell(s, 'hatch', { how: 'shuts', x: at.x, z: at.z })
}

// --- the telephone --------------------------------------------------------------------
// Between two rounds it rings, and somebody at the Bureau wants something.
const works = {
  heads: { pay: 400, need: 5, say: 'Five through the head. Do not ask what for.', line: 'Through the head' },
  club: { pay: 450, need: 3, say: 'Three by hand. The shots are being counted.', line: 'Beaten down' },
  sidearm: { pay: 400, need: 6, say: 'Six with the pistol. The other one is too loud.', line: 'With the pistol', fits: (s) => s.p.guns.some((g) => stats(g).side) },
  legs: { pay: 400, need: 4, say: 'Four legs. From different owners.', line: 'Legs' },
  boards: { pay: 250, need: 6, say: 'Six boards, anywhere. It only has to look shut.', line: 'Boards', fits: (s) => s.holes.some((h, i) => h.boards < 4 && inside(s, holes[i].x + holes[i].nx, holes[i].z + holes[i].nz)) },
  dark: { pay: 450, need: 40, say: 'Put your lamp out for forty seconds. We want to know what it does.', line: 'Lamp out', unit: ' s' },
  file: { pay: 400, need: 1, say: 'A grey file, {room}. Do not open it.', line: 'Grey file, {room}', where: true },
  stand: { pay: 500, need: 25, say: 'Stand {room} for twenty-five seconds. Do not turn round.', line: 'Stand {room}, do not turn round', unit: ' s', where: true },
  whole: { pay: 600, need: 1, say: 'Not a scratch until the round is over. The last man bled on the forms.', line: 'Not a scratch this round' },
}
export const jobs = Object.keys(works)
const about = (s, x, z) => inside(s, x, z) || [-1, 1].some((a) => [-1, 1].some((b) => inside(s, x + a * 0.8, z + b * 0.8)))
export function hire(s, kind) {
  const w = works[kind],
    job = { kind, man: s.p.id, pay: round((w.pay * (1 + 0.06 * max(0, s.round - 1))) / 50) * 50, need: w.need, got: 0, unit: w.unit ?? '' }
  if (w.where) {
    const here = roomAt(s.p.x, s.p.z)?.id,
      list = spots.filter((v) => v.room !== here && roomOf[v.room].at && about(s, v.x, v.z))
    if (!list.length) return false
    const v = list[floor(s.rng() * list.length)]
    Object.assign(job, { room: v.room, spot: v.id })
  }
  // `at` goes where the sentence says {room}.
  Object.assign(job, { say: w.say, line: w.line, at: job.room && roomOf[job.room].at })
  if (kind === 'legs') job.of = []
  s.shop.job = job
  s.shop.last = kind
  return true
}
function answer(s) {
  const q = s.shop.phone,
    at = phones[q.at]
  q.calls++
  q.at = -1
  q.next = 1e9
  // Now and then nobody is there. Not the first time.
  if (q.calls > 1 && s.rng() < 0.18) {
    tell(s, 'phone', { how: 'nobody', x: at.x, z: at.z, n: floor(s.rng() * 4) })
    return earn(s, pay.find, 'back')
  }
  const list = jobs.filter((k) => k !== s.shop.last && (!works[k].fits || works[k].fits(s)))
  while (list.length) if (hire(s, list.splice(floor(s.rng() * list.length), 1)[0])) break
  tell(s, 'phone', { how: 'answer', x: at.x, z: at.z, say: s.shop.job?.say, at: s.shop.job?.at })
}
function telephone(s) {
  const q = s.shop.phone
  if (q.at >= 0) {
    q.t += step
    if (q.t > 34) {
      tell(s, 'phone', { how: 'stops', x: phones[q.at].x, z: phones[q.at].z })
      q.at = -1
    }
    return
  }
  if (s.time < q.next || s.phase !== 'quiet' || s.shop.job) return
  q.next = 1e9
  const off = (v) => min(...s.men.filter(upright).map((p) => distance(v, p))),
    list = phones.filter((v) => about(s, v.x, v.z)).sort((a, b) => off(a) - off(b))
  if (!list.length) return
  // One of the two nearest.
  q.at = list[floor(s.rng() * min(2, list.length))].id
  q.t = 0
  tell(s, 'phone', { how: 'rings', x: phones[q.at].x, z: phones[q.at].z, id: q.at })
}
function done(s) {
  const j = s.shop.job
  s.shop.job = null
  // Whoever held the lamp is paid as well.
  for (const p of s.men)
    if (!p.out)
      as(s, p, () => {
        earn(s, j.pay, 'job')
        tell(s, 'job', { how: 'done', pay: j.pay })
      })
}
function lost(s) {
  s.shop.job = null
  tell(s, 'job', { how: 'lost' })
}
function got(s, n = 1) {
  const j = s.shop.job
  j.got = min(j.need, j.got + n)
  if (j.got >= j.need) done(s)
  else if (n === 1) tell(s, 'job', { how: 'step' })
}
// Lamp out and standing still are for the one who picked up the receiver.
function work(s) {
  const j = s.shop.job,
    p = s.p
  if (!j) return
  if (p.out) return lost(s)
  if (j.kind === 'dark' && !p.lamp) got(s, step)
  if (j.kind === 'stand') {
    // It has to be the same way all the time. Something will try to change that.
    const here = roomAt(p.x, p.z)?.id === j.room
    if (!here || j.yaw === undefined || abs(wrap(p.yaw - j.yaw)) > 1.5) {
      if (here && j.got > 2) tell(s, 'job', { how: 'turned' })
      j.got = 0
      j.yaw = here ? p.yaw : undefined
      j.next = 5
    } else {
      got(s, step)
      if (s.shop.job && j.got > j.next) {
        j.next += 3.5 + s.rng() * 4
        const back = 1.5 + s.rng() * 1.5
        tell(s, 'omen', { what: s.rng() < 0.6 ? 'steps' : 'breath', x: p.x - sin(j.yaw) * back, z: p.z + cos(j.yaw) * back })
      }
    }
  }
}

// --- what is in reach -------------------------------------------------------------------
// `offer(x, z, it)` is the rules' own; whatever costs money goes through `sell`.
const before = (v, d = 0.3) => ({ x: v.x + sin((v.turn * PI) / 180) * d, z: v.z + cos((v.turn * PI) / 180) * d })
export function wares(s, offer) {
  const p = s.p
  const sell = (v, price, it, reach = 1.45, wide = 0.8) => offer(v.x, v.z, p.money >= price ? { need: 0.35, price, ...it } : { ...it, kind: 'none', need: 0, price, short: price - p.money }, reach, wide)
  const close = (v) => abs(v.x - p.x) < 2.6 && abs(v.z - p.z) < 2.6
  for (const v of lockers) {
    if (!close(v)) continue
    const own = p.guns.find((g) => g.id === v.gun),
      at = before(v)
    if (!own) sell(at, v.price, { kind: 'gun', id: v.id, text: arms[v.gun].name })
    else if (whole(own)) offer(at.x, at.z, { kind: 'none', id: v.id, need: 0, text: 'You can carry no more of these' }, 1.45, 0.8)
    else sell(at, again(own, v.price), { kind: 'rounds', id: v.id, text: 'Cartridges for {gun}', gun: v.gun })
  }
  for (const v of tonics) {
    if (!close(v)) continue
    const b = bottles[v.kind],
      at = before(v)
    if (p.tonics[v.kind]) offer(at.x, at.z, { kind: 'none', id: v.id, need: 0, text: 'One bottle is enough' }, 1.45, 0.8)
    else sell(at, v.price, { kind: 'drink', id: v.id, text: b.name, does: b.does })
  }
  const h = s.shop.hatch
  for (const v of hatches) {
    if (!close(v)) continue
    const at = before(v)
    if (v.id !== h.at) offer(at.x, at.z, { kind: 'none', id: v.id, need: 0, text: 'The rope is gone' }, 1.45, 0.8)
    else if (h.state === 'still') sell(at, ring, { kind: 'ring', id: v.id, text: 'Ring for it' })
    else if (h.state === 'open' && !['nothing', 'hand', 'rope'].includes(h.item)) offer(at.x, at.z, { kind: 'lift', id: v.id, need: 0, text: 'Take {gun}', gun: h.item }, 1.6, 0.95)
  }
  if (tuner && close(tuner)) {
    const g = p.guns[p.slot],
      at = before(tuner)
    if (!s.power && !map.current) offer(at.x, at.z, { kind: 'none', need: 0, text: 'No power' }, 1.6, 0.8)
    else if (g.tuned) offer(at.x, at.z, { kind: 'none', need: 0, text: 'It has your name on it already' }, 1.6, 0.8)
    else sell(at, tuner.price, { kind: 'tune', need: 2.6, text: 'Put {gun} in the vice', gun: g.id }, 1.6)
  }
  // Every coin that went down a slot lies here, in tidy stacks. Nobody stops
  // you from taking some of them back. It is only noticed.
  if (map.till && close(map.till)) {
    const n = back(s)
    if (s.round - s.shop.till < 3) offer(map.till.x, map.till.z, { kind: 'none', need: 0, text: 'It is being counted again' }, 1.7, 0.9)
    else if (n) offer(map.till.x, map.till.z, { kind: 'till', need: 3, text: 'Take back {n} francs', n }, 1.7, 0.9)
  }
  const q = s.shop.phone
  if (q.at >= 0) offer(phones[q.at].x, phones[q.at].z, { kind: 'answer', id: q.at, need: 0.4, text: 'Answer it' }, 1.6, 0.95)
  const j = s.shop.job
  if (j?.kind === 'file') offer(spots[j.spot].x, spots[j.spot].z, { kind: 'file', id: j.spot, need: 1.1, text: 'Take the grey file' }, 1.6, 0.95)
  ways.forEach((w, id) => {
    const d = s.doors[id]
    if (!d.price || !close(w)) return
    const x = w.axis === 'z' ? clamp(p.x, w.x0 + 0.2, w.x1 - 0.2) : w.x,
      z = w.axis === 'x' ? clamp(p.z, w.z0 + 0.2, w.z1 - 0.2) : w.z
    sell({ x, z }, d.price, { kind: 'pay', id, text: 'Open' }, 1.5, 0.95)
  })
}
const back = (s) => min(3000, floor((s.p.paid * 0.3) / 50) * 50)
// Says whether it was any of its business.
export function deal(s, it) {
  const p = s.p
  if (it.price) spend(s, it.price, p)
  switch (it.kind) {
    case 'gun':
      give(s, lockers[it.id].gun)
      return true
    case 'rounds': {
      const g = p.guns.find((v) => v.id === lockers[it.id].gun)
      fill(g, false)
      tell(s, 'filled', { gun: g.id, x: p.x, z: p.z })
      return true
    }
    case 'drink': {
      const { kind } = tonics[it.id]
      p.tonics[kind] = true
      if (kind === 'iron') {
        p.full = 160
        p.hp = 160
      }
      p.swap = 1.5
      p.load = 0
      tell(s, 'drink', { what: kind, x: p.x, z: p.z })
      return true
    }
    case 'ring': {
      const h = s.shop.hatch
      Object.assign(h, { state: 'comes', t: 0, item: null, done: false, took: false, man: p.id })
      h.pulls++
      tell(s, 'hatch', { how: 'rings', x: hatches[h.at].x, z: hatches[h.at].z })
      return true
    }
    case 'lift': {
      const h = s.shop.hatch
      give(s, h.item)
      h.took = true
      shutter(s)
      return true
    }
    case 'tune': {
      const g = p.guns[p.slot]
      g.tuned = true
      fill(g, true)
      p.swap = 0.7
      p.load = 0
      tell(s, 'tune', { gun: g.id, x: tuner.x, z: tuner.z })
      return true
    }
    case 'till': {
      const n = back(s)
      s.shop.till = s.round
      p.paid -= n
      earn(s, n, 'back')
      fail(s, 6)
      s.queue.unshift('runner', 'dodger', 'runner', 'crawler', 'runner')
      if (s.phase === 'quiet') s.phase = 'wave'
      tell(s, 'till', { amount: n, x: map.till.x, z: map.till.z })
      return true
    }
    case 'answer':
      answer(s)
      return true
    case 'file':
      tell(s, 'file', { x: p.x, z: p.z })
      got(s)
      return true
    case 'pay': {
      const lot = ways[it.id].lot
      ways.forEach((w, id) => {
        if (id !== it.id && !(lot && w.lot === lot)) return
        Object.assign(s.doors[id], { price: 0, locked: false })
      })
      Object.assign(s.doors[it.id], { open: true, slow: 0.45 })
      tell(s, 'door', { id: it.id, x: ways[it.id].x, z: ways[it.id].z, how: 'paid' })
      return true
    }
  }
  return false
}

// --- what they leave ----------------------------------------------------------------------
function leaves(s, e) {
  if (s.time - s.shop.fell < 22 || s.rng() > 0.05 + 0.02 * min(1, s.killed / 20) || !inside(s, e.x, e.z)) return
  s.shop.fell = s.time
  const kind = drops[floor(s.rng() * drops.length)]
  s.shop.drops.push({ kind, x: e.x, z: e.z, t: 0, turn: s.rng() * 6 })
  tell(s, 'drop', { how: 'falls', what: kind, x: e.x, z: e.z })
}
// One picks it up, both have something from it.
function collect(s) {
  const men = s.men.filter(upright)
  for (const d of s.shop.drops) {
    d.t += step
    if (d.t > 26) d.gone = true
    const by = d.gone ? null : men.find((p) => distance(d, p) <= 0.8)
    if (!by) continue
    d.gone = true
    if (d.kind === 'pay') s.shop.double = s.time + 30
    if (d.kind === 'brandy') s.shop.brandy = s.time + 20
    for (const p of men) {
      if (d.kind === 'cartridges') for (const g of p.guns) fill(g, true)
      if (d.kind === 'kit') {
        p.hp = p.full
        p.dressings = min(3, p.dressings + 1)
        p.cell = 1
      }
    }
    tell(s, 'drop', { how: 'taken', what: d.kind, x: d.x, z: d.z, man: by.id })
  }
  if (s.shop.drops.some((d) => d.gone)) s.shop.drops = s.shop.drops.filter((d) => !d.gone)
}

// --- one step -------------------------------------------------------------------------------
// Comes last: it looks at what has happened and puts a price on it.
export function trade(s) {
  const job = () => s.shop.job,
    hits = new Set(),
    paid = (e, amount, why) => as(s, s.men[e.man ?? 0], () => earn(s, amount, why))
  for (const e of [...s.events]) {
    if (e.kind === 'flesh' && e.how !== 'burn' && !hits.has(e.id + ' ' + e.man)) {
      hits.add(e.id + ' ' + e.man)
      paid(e, pay.hit, 'hit')
    }
    if (e.kind === 'kill' && e.how !== 'tone' && e.who !== 'matron') {
      const head = e.part === 'head'
      paid(e, pay.kill + (extra[e.who] ?? 0) + (e.how === 'club' ? pay.club : head ? pay.head : 0), 'kill')
      const j = job()?.kind
      if ((j === 'heads' && head) || (j === 'club' && e.how === 'club') || (j === 'sidearm' && e.how === 'shot' && e.side)) got(s)
      leaves(s, e)
    }
    if (e.kind === 'limb' && job()?.kind === 'legs' && e.part.startsWith('leg') && !job().of.includes(e.id)) {
      job().of.push(e.id)
      got(s)
    }
    if (e.kind === 'nail') {
      if (s.shop.boards++ < pay.boards * s.men.length) paid(e, pay.board, 'board')
      if (job()?.kind === 'boards') got(s)
    }
    if (e.kind === 'hurt' && job()?.kind === 'whole' && job().man === (e.man ?? 0)) lost(s)
    if (e.kind === 'round') s.shop.boards = 0
    if (e.kind === 'quiet') {
      for (const p of s.men) if (!p.out) as(s, p, () => earn(s, pay.round, 'round'))
      if (job()?.kind === 'whole') got(s)
      s.shop.phone.next = s.time + 4 + s.rng() * 5
    }
  }
  as(s, s.men[s.shop.job?.man ?? 0], () => work(s))
  hatch(s)
  telephone(s)
  collect(s)
}
