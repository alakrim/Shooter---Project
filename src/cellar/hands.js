import * as T from 'three'
import { arms, club, stats } from './arms.js'
import { createArm, createBrass, createThings } from './grips.js'
import { fetched, parse, picture } from './house.js'
import { shared } from './look.js'
import { createWorks, loads, throws } from './works.js'
import { bump, clamp, smooth } from '../sums.js'

// Your own two hands and what is in them. They hang on the camera at a third
// of their size, so they never reach into a wall.
const { PI, abs, exp, max, min, sin } = Math
const SMALL = 0.32

// Where each thing is held: hip and eye, x y z and a turn about x, y, z.
const holds = {
  revolver: { hip: [0.112, -0.142, -0.36, 0.045, 0.13, 0.07], eye: [0, -0.0992, -0.45, 0, 0, 0] },
  trenchgun: { hip: [0.12, -0.165, -0.3, 0.03, 0.09, 0.03], eye: [0, -0.0925, -0.27, 0, 0, 0] },
  berthier: { hip: [0.12, -0.16, -0.3, 0.03, 0.085, 0.03], eye: [0, -0.0845, -0.28, 0, 0, 0] },
  mp18: { hip: [0.12, -0.165, -0.31, 0.03, 0.09, 0.03], eye: [0, -0.0905, -0.29, 0, 0, 0] },
  chauchat: { hip: [0.12, -0.205, -0.33, 0.03, 0.09, 0.03], eye: [0, -0.1385, -0.29, 0, 0, 0] },
  lewis: { hip: [0.13, -0.265, -0.33, 0.03, 0.09, 0.03], eye: [0, -0.201, -0.3, 0, 0, 0] },
  mauser: { hip: [0.112, -0.15, -0.36, 0.045, 0.13, 0.07], eye: [0, -0.1062, -0.42, 0, 0, 0] },
  flame: { hip: [0.12, -0.185, -0.3, 0.03, 0.09, 0.03], eye: [0.03, -0.155, -0.3, 0, 0.03, 0] },
  horn: { hip: [0.125, -0.2, -0.3, 0.03, 0.09, 0.03], eye: [0.02, -0.185, -0.3, 0, 0.02, 0] },
}
// How long loading takes when nobody hurries. A row of a track is in seconds.
const plain = Object.fromEntries(Object.entries(arms).map(([id, a]) => [id, a.reload]))
// Hands that fit something else as well. The pistols leave one for the lamp.
const held = { mauser: 'revolver', flame: 'trenchgun', horn: 'trenchgun' }
const pistols = ['revolver', 'mauser']

function flare() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const x = c.getContext('2d')
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 62)
  g.addColorStop(0, '#fff')
  g.addColorStop(0.16, '#ffe9b8')
  g.addColorStop(0.4, '#ff9a3c66')
  g.addColorStop(1, '#ff6a0000')
  x.fillStyle = g
  x.fillRect(0, 0, 128, 128)
  x.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * PI * 2 + ((i * 7919) % 13) * 0.04,
      l = 34 + ((i * 6151) % 29)
    x.beginPath()
    x.moveTo(64 + Math.cos(a - 0.16) * 11, 64 + sin(a - 0.16) * 11)
    x.lineTo(64 + Math.cos(a) * l, 64 + sin(a) * l)
    x.lineTo(64 + Math.cos(a + 0.16) * 11, 64 + sin(a + 0.16) * 11)
    x.fillStyle = '#ffce7a99'
    x.fill()
  }
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  return t
}

const pair = (name) => Promise.all([picture(name + '.webp', { colour: true, repeat: false }), picture(name + '-n.jpg', { repeat: false })]).then(([map, normalMap]) => ({ map, normalMap }))

export async function createHands() {
  const [file, maps, armoury, metal] = await Promise.all([fetched('hands.bin').then(parse), pair('hands'), fetched('guns.bin').then(parse), pair('guns')])
  const piece = createThings(file, maps),
    make = createThings(armoury, metal),
    works = createWorks(make),
    brass = createBrass(make('trenchgun.shell')),
    right = createArm(file, 'right', maps),
    left = createArm(file, 'left', maps),
    lamp = piece('lamp')
  const group = new T.Group()
  group.scale.setScalar(SMALL)
  // The revolver opens to its side, so the drum hangs on a hinge of its own.
  const pistol = piece('revolver', 'grip', 'ring'),
    hinge = new T.Group(),
    drum = piece('cylinder'),
    rounds = piece('rounds'),
    crane = piece('crane'),
    hammer = piece('hammer')
  const low = 0.0425,
    axis = 0.0685
  hinge.position.set(0, low, 0)
  const turn = new T.Group()
  turn.position.set(0, axis - low, 0)
  drum.position.set(0, -axis, 0)
  rounds.position.set(0, -axis, 0)
  turn.add(drum, rounds)
  crane.position.set(0, -low, 0)
  hinge.add(turn, crane)
  const pin = new T.Group()
  pin.position.set(0, 0.066, 0.008)
  hammer.position.set(0, -0.066, -0.008)
  pin.add(hammer)
  pistol.add(hinge, pin)

  const gun = new T.Group()
  gun.rotation.order = 'YXZ'
  gun.add(pistol, right.group, ...Object.values(works))
  const other = new T.Group()
  other.rotation.order = 'YXZ'
  other.add(left.group, lamp)
  group.add(gun, other, ...brass.list)

  const fire = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: flare(), transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }))
  fire.frustumCulled = false
  fire.visible = false
  fire.renderOrder = 5
  gun.add(fire)

  const at6 = [0, 0, 0, 0, 0, 0],
    // Where the hands and the gun are on their way to, a little late.
    tilt = [0, 0, 0, 0, 0, 0],
    leftOff = [0, 0, 0, 0, 0, 0],
    rightOff = [0, 0, 0, 0, 0, 0],
    calmly = [0, 0, 0, 0, 0, 0],
    follow = (to, goal, k) => {
      for (let i = 0; i < 6; i++) to[i] += (goal[i] - to[i]) * k
    },
    drift = { x: 0, y: 0 },
    was = { yaw: 0, pitch: 0, id: '', ammo: 0 },
    v = new T.Vector3(),
    v4 = new T.Quaternion(),
    calmQ = new T.Quaternion(),
    e = new T.Euler(0, 0, 0, 'YXZ')
  let kick = 0,
    kickV = 0,
    since = 9,
    flash = 0,
    drumTurn = 0,
    drumGoal = 0,
    low2 = 0,
    runs = 0,
    work = 0,
    dip = 1,
    time = 0,
    dry = false,
    due = 0,
    // The lamp on its way to the belt, and whether its hand is at the gun.
    down = 0,
    busy = false,
    solid = null,
    plainly = null
  const lend = (yes) => {
    busy = yes
    ;(yes ? gun : other).add(left.group)
    left.set(yes ? 'clip' : 'lamp')
    lamp.visible = !yes
    leftOff.fill(0)
  }
  const hands = {
    group, gun, other, works, left, right,
    // The same guns once more, for whoever has to pay for them.
    lying: () => createWorks((solid ??= createThings(armoury, metal, true))),
    // And for the comrade: everything, and a lamp.
    twin: () => [{ ...hands.lying(), revolver: (plainly ??= createThings(file, maps, true))('revolver', 'grip', 'ring', 'cylinder', 'rounds', 'crane', 'hammer') }, plainly('lamp')],
    flare: fire.material.map,
    flash: 0,
    long: false,
    // In front of the camera, in metres: where the muzzle and the lens are.
    muzzle: new T.Vector3(0.1, -0.08, -0.8),
    lens: new T.Vector3(-0.2, -0.19, -0.42),
    hear(events) {
      for (const e of events) {
        if (e.kind === 'shot') {
          kickV += { revolver: 5.2, trenchgun: 8, berthier: 7, mauser: 4, mp18: 2.2, chauchat: 4, lewis: 2.6, flame: 0.35, horn: 9 }[e.gun]
          since = 0
          flash = e.gun === 'horn' ? 0 : 1
          drumGoal++
          works[e.gun]?.shot?.()
          // The one before is thrown out even if this one follows at once.
          if (due) brass.out(due, gun)
          due = throws[e.gun] ?? 0
          fire.rotation.z = Math.random() * 7
        }
        if (e.kind === 'click') drumGoal++
      }
    },
    reset() {
      dip = 1
      since = 9
      due = 0
      was.id = ''
    },
    update(s, dt, look, aim, on, far) {
      const p = s.p,
        item = p.guns[p.slot],
        h = holds[item.id]
      time += dt
      since += dt
      // Another weapon: down with this one first, then up with the next.
      if (was.id !== item.id && (dip > 0.94 || !was.id)) {
        was.id = item.id
        for (const id in works) works[id].visible = id === item.id
        const short = pistols.includes(item.id),
          grip = held[item.id] ?? item.id
        pistol.visible = item.id === 'revolver'
        lamp.visible = short
        ;(short ? other : gun).add(left.group)
        right.set(grip)
        left.set(short ? 'lamp' : grip)
        for (const a of [tilt, leftOff, rightOff]) a.fill(0)
        hands.long = !short
        busy = false
        down = 0
        dry = false
        since = max(since, 5)
      }
      const shown = holds[was.id] ?? h,
        self = stats(item),
        mech = works[was.id],
        // Two hands on it, or one.
        both = mech && loads[was.id] && !loads[was.id].pistol ? mech : null
      const hide = was.id !== item.id || s.over ? 1 : 0
      dip += (hide - dip) * (1 - exp(-dt * (hide ? 17 : 8)))

      // The hands follow the eyes a little late.
      const k = 1 / max(dt, 0.004)
      const dy = clamp(Math.atan2(sin(look.yaw - was.yaw), Math.cos(look.yaw - was.yaw)) * k, -6, 6),
        dp = clamp((look.pitch - was.pitch) * k, -5, 5)
      was.yaw = look.yaw
      was.pitch = look.pitch
      const soft = 1 - exp(-dt * 9)
      drift.x += (dy * 0.011 - drift.x) * soft
      drift.y += (dp * 0.01 - drift.y) * soft
      kickV += (-kick * 260 - kickV * 21) * min(dt, 0.03)
      kick += kickV * min(dt, 0.03)
      runs += ((p.running ? 1 : 0) - runs) * (1 - exp(-dt * 8))
      work += ((p.act ? 1 : 0) - work) * (1 - exp(-dt * 9))
      const swap = p.swap > 0 && p.swap > 0.6 ? 1 : 0
      low2 += (swap - low2) * (1 - exp(-dt * 10))

      const bob = (look.bob ?? p.bob) * PI,
        step = min(1, p.moving * 1.5) * (1 - aim * 0.85),
        long = !!both
      for (let i = 0; i < 6; i++) at6[i] = shown.hip[i] + (shown.eye[i] - shown.hip[i]) * aim
      const calm = 1 - aim * 0.8
      at6[0] += sin(bob) * 0.011 * step - drift.x * calm + sin(time * 0.9) * 0.0012 * calm
      at6[1] += -abs(Math.cos(bob)) * 0.011 * step + 0.006 * step + drift.y * calm + sin(time * 1.5) * 0.0016 * calm
      at6[4] -= drift.x * 1.6 * calm
      at6[3] += drift.y * 1.4 * calm
      at6[5] += sin(bob) * 0.02 * step
      // Recoil: back, up, and a twist of the wrist.
      at6[2] += kick * 0.22
      at6[3] += kick * (long ? 0.5 : 1.5) * (1 - aim * 0.45)
      at6[1] += kick * 0.03
      // Running: across the body.
      at6[0] += runs * -0.02
      at6[1] -= runs * 0.05
      at6[4] += runs * (long ? 0.75 : 0.35)
      at6[3] -= runs * (long ? 0.25 : 0.4)
      at6[1] -= (work * 0.16 + dip * 0.34 + low2 * 0.2) * 1
      at6[3] -= work * 0.5 + dip * 0.8
      // A blow with whatever is in the hand. The arms do not turn as far as the gun does.
      let bent = 0
      if (p.swing > 0) {
        const q = 1 - p.swing / club.every
        const back = bump(0, 0.14, 0.15, 0.24, q),
          hit = bump(0.15, 0.27, 0.36, 0.85, q)
        calmQ.setFromEuler(e.set(at6[3] + hit * (long ? 0.3 : 0.1), at6[4], at6[5]))
        at6[0] += back * 0.06 - hit * (long ? 0.05 : 0.1)
        at6[1] += back * 0.09 - hit * 0.02
        at6[2] += back * 0.08 - hit * (long ? 0.06 : 0.12)
        at6[3] += back * 0.7 - hit * 0.55
        at6[4] += hit * 0.75
        at6[5] += hit * 0.5
        bent = max(back * 0.6, hit * (long ? 0.95 : 0.8))
      }
      // Loading: q goes from 0 to 1, or is below 0.
      const q = p.load > 0 && was.id === item.id ? 1 - p.load / self.reload : -1
      let reach = 0
      if (both) {
        // A quick hand does the same in less time.
        const l = loads[was.id],
          sec = q < 0 ? -1 : q * plain[was.id]
        if (q >= 0) dry ||= !item.ammo
        else if (dry) {
          // The first shell after an empty gun still has to go into the barrel.
          if (was.id === 'trenchgun' && item.ammo && since > 1) since = 0.1
          dry = false
        }
        mech.run(since, sec, !item.ammo && q < 0, dt, item.ammo / self.magazine)
        follow(tilt, q < 0 ? calmly : l.tilt(sec), 1 - exp(-dt * 13))
        for (let i = 0; i < 6; i++) at6[i] += tilt[i]
        // Which grip, and how far from it.
        const own = held[was.id] ?? was.id
        let grip = own
        if (q >= 0) for (const [t, id] of l.left) if (sec >= t) grip = id
        left.into(grip, grip === 'shell' ? 0.12 : 0.17)
        const way = q < 0 ? mech.left ?? calmly : l.way(sec)
        follow(leftOff, way, q < 0 && mech.left && since < 1 ? 1 : 1 - exp(-dt * 26))
        if (mech.right) {
          right.into(mech.grip ? 'bolt' : own, 0.13)
          follow(rightOff, mech.right, mech.grip ? 1 - exp(-dt * 40) : 1 - exp(-dt * 20))
          at6[5] -= (mech.rock ?? 0) * 0.1
          at6[3] += (mech.rock ?? 0) * 0.03
          at6[2] += (mech.rock ?? 0) * 0.012
        }
        // A fresh magazine comes with the hand that brings it.
        const { id, from, until, show, rest } = l.item,
          thing = mech.items[id],
          taken = sec >= from && sec < until
        if (taken) left.carry(thing, l.item.grip ?? id)
        else if (thing.parent !== mech.home) mech.home.add(thing)
        if (show) thing.visible = sec >= show[0] && sec < show[1]
        if (rest) thing.position.fromArray(!taken && sec >= 0 ? rest(sec) : calmly)
      } else {
        let open = 0
        follow(rightOff, calmly, 1)
        const l = mech && loads[was.id]
        if (l) {
          const [from, until] = l.busy,
            want = q >= from && q < until
          down += ((q >= 0 && q < until ? 1 : 0) - down) * (1 - exp(-dt * (q >= 0 && q < until ? 22 : 9)))
          if (want !== busy) {
            lend(want)
            if (want) for (let i = 0; i < 6; i++) leftOff[i] = l.way(q)[i]
          }
          follow(leftOff, busy ? l.way(q) : calmly, busy ? 1 - exp(-dt * 26) : 1)
          follow(tilt, q < 0 ? calmly : l.tilt(q), 1 - exp(-dt * 13))
          for (let i = 0; i < 6; i++) at6[i] += tilt[i]
          const thing = mech.items[l.item.id]
          thing.visible = busy
          if (busy) left.carry(thing, l.item.id)
          else if (thing.parent !== mech.home) mech.home.add(thing)
        } else follow(leftOff, calmly, 1)
        if (q >= 0 && !l) {
          const w = bump(0, 0.13, 0.84, 1, q)
          open = bump(0.1, 0.2, 0.76, 0.84, q)
          at6[0] -= w * 0.055
          at6[1] += w * 0.035
          at6[2] += w * 0.05
          at6[3] += w * (0.42 + bump(0.2, 0.28, 0.32, 0.42, q) * 0.75)
          at6[4] += w * 0.2
          at6[5] += w * 0.75
          reach = w
          at6[1] += (sin(q * 60) * 0.0035 + sin(q * 38) * 0.002) * bump(0.42, 0.48, 0.7, 0.76, q)
        }
        mech?.run(since, q, !item.ammo && q < 0, dt)
        hinge.rotation.z = -open * 1.45
        // The old ones slide out of their own weight, the new ones go in.
        const fell = max(0, q - 0.25) * self.reload
        rounds.position.z = q < 0 ? 0 : q < 0.5 ? min(0.4, 4.2 * fell * fell) : 0.07 * (1 - smooth(0.55, 0.68, q))
        rounds.visible = q < 0.45 || q > 0.55
        drumTurn += (drumGoal - drumTurn) * (1 - exp(-dt * 26))
        turn.rotation.z = drumTurn * (PI / 3)
        pin.rotation.x = 0.55 * (since < 0.3 ? bump(0.05, 0.14, 0.2, 0.26, since) : 0)
      }
      gun.position.set(at6[0], at6[1], at6[2])
      gun.rotation.set(at6[3], at6[4], at6[5])
      if (bent) {
        calmQ.premultiply(v4.copy(gun.quaternion).invert())
        v4.identity().slerp(calmQ, bent)
      }
      right.place(dt, rightOff, bent && v4)
      left.place(dt, leftOff, bent && (both || busy) && v4)
      if (due && since >= due.after) {
        brass.out(due, gun)
        due = 0
      }
      brass.update(dt)

      // The other hand and its lamp.
      const l = [-0.158, -0.152, -0.35, 0.02, -0.1, 0.03]
      l[0] += aim * 0.03 - drift.x * 0.8 + sin(bob + 0.5) * 0.009 * step
      l[1] += -abs(Math.cos(bob + 0.4)) * 0.012 * step + 0.006 * step + drift.y * 0.8 + sin(time * 1.3 + 1) * 0.002 - runs * 0.03
      l[4] -= drift.x * 1.3
      l[3] += drift.y * 1.2
      l[0] += reach * 0.07
      l[2] += reach * 0.05
      l[4] -= reach * 0.35
      l[1] -= dip * 0.3 + down * 0.3 + low2 * 0.24 + work * 0.03 + (p.lamp ? 0 : 0.03)
      l[3] -= dip * 0.5
      other.position.set(l[0], l[1], l[2])
      other.rotation.set(l[3], l[4], l[5])
      // With a long gun the lamp hangs on the chest.
      if (hands.long) hands.lens.lerp(v.set(-0.05, -0.27, -0.12), 1 - exp(-dt * 6))
      else hands.lens.lerp(v.set(l[0], l[1] - 0.045, l[2] - 0.05), 1 - exp(-dt * 20))
      shared.uLens.value.copy(hands.lens).multiplyScalar(SMALL)

      const [up, end] = mech ? mech.muzzle : [0.0785, -0.205]
      hands.muzzle.set(0, up, end).applyEuler(gun.rotation).add(gun.position)
      flash = max(0, flash - dt / (was.id === 'flame' ? 0.3 : 0.055))
      hands.flash = flash
      fire.visible = flash > 0.05
      fire.position.set(0, up, end - 0.05)
      fire.scale.setScalar(({ trenchgun: 0.42, revolver: 0.26, mauser: 0.24, flame: 0.16, horn: 0 }[was.id] ?? 0.3) * (0.6 + 0.5 * flash))
      fire.material.opacity = min(1, flash * 1.6)
      // How much of the light finds its way back.
      const back = on * (0.16 + 0.5 / (0.8 + far * 0.55))
      shared.uSpill.value.setRGB(1, 0.86, 0.68).multiplyScalar(back * 2.6 + 0.012)
      if (flash > 0) {
        const k = was.id === 'flame' ? 0.32 : 1
        shared.uSpill.value.r += flash * 2.6 * k
        shared.uSpill.value.g += flash * 1.7 * k
        shared.uSpill.value.b += flash * 0.9 * k
      }
    },
  }
  return hands
}
