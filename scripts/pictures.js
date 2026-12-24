// Fixed scenes for comparing how the battlefield looks before and after a
// change. With `npm run dev` running: /scripts/pictures.html?of=men
import { advance, create, roles } from '../src/battle.js'
import { weapons } from '../src/arsenal.js'
import { random } from '../src/ground.js'
import { basePlan } from '../src/orders.js'
import { stageRenderer } from '../src/stage.js'
import { World } from '../src/world.js'

Math.random = random(99)
const canvas = document.createElement('canvas')
canvas.id = 'view'
canvas.hidden = true
document.body.append(canvas)
const world = await new World(stageRenderer()).ready
const total = { shots: 0, calls: 0, triangles: 0 }

function keep(label) {
  const { calls, triangles } = world.renderer.info.render
  total.shots++
  total.calls += calls
  total.triangles += triangles
  const figure = document.createElement('figure'),
    image = document.createElement('img')
  image.src = world.renderer.domElement.toDataURL('image/webp', 0.92)
  figure.append(image, `${label} · ${calls} calls · ${triangles} triangles`)
  document.querySelector('main').append(figure)
}
const sets = {
  // Every trade in the plan, and one looking down his sights.
  men() {
    for (const [id, ticks, zoom] of [
      [12, 0],
      [7, 36],
      [17, 0],
      [2, 0],
      [22, 65],
      [12, 0, true],
    ]) {
      const s = create(basePlan(), 17),
        p = s.units[id]
      const input = { yaw: Math.atan2(p.gx - p.x, p.z - p.gz), pitch: -0.152, zoom: !!zoom }
      for (let i = 0; i < ticks; i++) advance(s)
      world.reset()
      if (zoom) world.aim = 1
      world.render(s, p, input, 0.052)
      world.render(s, p, input, 0.056)
      keep(roles[p.role].name + (zoom ? ', aiming' : ''))
    }
  },
  // Every weapon, in a row in front of the camera.
  arms() {
    const order = { x: 20, z: 34, tactic: 'Hold' }
    const all = weapons.map((w, i) => ({ role: [0, 1, 2, 3, 4][w.model] ?? 0, weapon: i }))
    const rows = [all.slice(0, 6), all.slice(6, 11), all.slice(11)]
    const blue = [[{ role: 0, weapon: 0 }], ...rows].map((members) => ({ order, members }))
    for (const [k, row] of rows.entries()) {
      const s = create({ blue, enemy: { count: 1 } }, 17)
      const [eye] = s.units,
        shown = s.units.filter((u) => !u.side && u.squad === k + 1)
      for (const u of s.units) u.x = -400
      Object.assign(eye, { x: -4.2, z: 24.6 })
      shown.forEach((u, i) => Object.assign(u, { x: -1.5 + (i - (shown.length - 1) / 2) * 0.95, z: 21.9 - i * 0.12, yaw: Math.PI / 2 + 0.12, crouch: false }))
      world.reset()
      for (let i = 0; i < 2; i++) world.render(s, eye, { yaw: 0.3, pitch: -0.2 }, 0.05)
      keep(row.map((m) => weapons[m.weapon].name).join(', '))
    }
  },
  // The landmarks from staged places, then the battle as it comes.
  field() {
    const shot = (label, s, p) => {
      world.reset()
      for (let i = 0; i < 2; i++) world.render(s, p, { yaw: p.yaw, pitch: -0.112 }, 0.05)
      keep(label)
    }
    for (const [label, x, z, yaw] of [
      ['Quarry', -48, 36, -0.03],
      ['Mill', 46, 17, 0.03],
      ['Relay', -1, 24, 0.01],
      ['Crossing', -11, 25, 0.23],
    ]) {
      const s = create(basePlan(), 17)
      s.tick = 865
      shot(label, s, Object.assign(s.units[2], { x, z, yaw }))
    }
    const s = create(basePlan(), 17)
    while (s.tick < 1200) {
      advance(s)
      if (s.tick % 400 === 0) shot('After ' + Math.round(s.tick / 30) + ' s', s, s.units[7])
    }
  },
  // A shell, a grenade, and what they throw up out of water and boards. Keep
  // the last two places in step with the footing test in graphics.test.js.
  blasts() {
    const s = create(basePlan(), 17),
      p = s.units[12],
      input = { yaw: 0, pitch: -0.115 }
    s.tick = 875
    const frame = (dt, label) => {
      world.render(s, p, input, dt)
      if (label) keep(label)
    }
    Object.assign(p, { x: -8, z: 25, yaw: 0 })
    for (const frag of [false, true]) {
      world.reset()
      frame(0.1)
      world.event({ kind: 'shell', x: -5, y: 0, z: 9, breached: [], frag }, p)
      let last = 0
      for (const t of [0.09, 0.37, 0.84, 1.51, 2.1, 3.8]) {
        frame(t - last, (frag ? 'Grenade' : 'Shell') + ' +' + t + ' s')
        last = t
      }
    }
    input.pitch = -0.133
    for (const [label, x, z, ex, ez] of [
      ['Flooded crater', 2.3, 30, 4.4, 24.2],
      ['Duckboards', -2, 27, 0.4, 19.2],
    ]) {
      world.reset()
      Object.assign(p, { x, z })
      frame(0.12)
      world.event({ kind: 'shell', x: ex, z: ez, breached: [] }, p)
      frame(0.186, label + ', going up')
      frame(0.258, label + ', coming down')
    }
  },
  // Three men hit in different ways, until they lie still.
  falls() {
    const s = create(basePlan(), 17),
      p = Object.assign(s.units[2], { x: -1.6, z: 24.6, yaw: 0 }),
      input = { yaw: 0, pitch: -0.24 }
    const a = Object.assign(s.units[26], { x: -0.4, z: 23.1, yaw: 2.73 }),
      b = Object.assign(s.units[27], { x: -2.42, z: 22.3, yaw: -2.84, crouch: true }),
      c = Object.assign(s.units[4], { x: 1.75, z: 22.1, yaw: -0.42, walking: true, moveYaw: -0.38 })
    const hit = (u, dead, dx, dz, y, blast = false) => {
      u.hp = dead ? 0 : 42
      if (dead) u.death = s.tick
      world.event({ kind: 'hit', x: u.x, z: u.z, y, head: y > 1.5, blast, dead, id: u.id, tick: s.tick, dx, dz, yaw: u.yaw, low: u.crouch, offset: 0.052, power: dead ? 1.09 : 0.67 }, p)
    }
    s.tick = 862
    world.render(s, p, input, 0.05)
    let last = 0
    for (let t = 0; t <= 170; t++) {
      s.tick = 863 + t
      if (t === 3) hit(a, false, 0.11, -0.994, 1.28)
      if (t === 15) hit(b, true, 0.75, -0.661, 0.69)
      if (t === 26) hit(a, true, 0.28, -0.96, 1.58)
      if (t === 28) hit(c, true, 0.81, 0.586, 1.13, true)
      if (![0, 4, 10, 17, 27, 31, 37, 44, 55, 80, 170].includes(t)) continue
      world.render(s, p, input, Math.max(1, t - last) / 30)
      last = t
      keep('Tick ' + t)
    }
  },
}
const of = new URLSearchParams(location.search).get('of') ?? 'men'
for (const name in sets) {
  const a = document.createElement('a')
  a.href = '?of=' + name
  a.textContent = name
  document.querySelector('nav').append(a)
}
sets[of]()
document.querySelector('#status').textContent = `${canvas.width} × ${canvas.height} · on average ${(total.calls / total.shots).toFixed(1)} calls and ${Math.round(total.triangles / total.shots)} triangles`
document.title = 'Complete'
world.renderer.dispose()
