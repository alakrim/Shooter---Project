import * as T from 'three'
import { B, Fall, V } from './body.js'
import { Figure, facing, knock, loadDead } from './dead.js'
import { ray, roomAt } from './ground.js'
import { shared } from './look.js'
import { club, stats } from './arms.js'
import { loads } from './works.js'
import { as, lampAt } from './sim.js'
import { wrap } from './senses.js'

// The one who came along. The rules know where he stands, where he looks and
// what is in his hands; how he carries it, how he kneels beside you and how he
// lies there is here. You have a body as well: nobody sees it, but it is in
// the way of his lamp.
const { PI, abs, atan2, cos, exp, floor, hypot, max, min, sin } = Math
const clamp = (v, a, b) => max(a, min(b, v))
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const bump = (a, b, c, d, v) => smooth(a, b, v) * (1 - smooth(c, d, v))
const up = V(0, 1, 0),
  a3 = V(), b3 = V(), c3 = V(), d3 = V(), e3 = V(), f3 = V(), qa = new T.Quaternion(), qb = new T.Quaternion(), G = new T.Quaternion(), eu = new T.Euler(0, 0, 0, 'YXZ')
const pistols = ['revolver', 'mauser']

// Where the gun is, from the right shoulder: x y z, then nose up, to the left, rolled.
const long = {
  low: [-0.035, -0.135, -0.27, -0.42, 0.22, 0.05],
  eye: [-0.06, -0.012, -0.29, 0, 0.02, 0],
  run: [-0.05, -0.27, -0.27, 0.52, 0.92, 0.25],
  work: [0.05, -0.4, -0.12, -0.95, 0.2, 0],
  load: [-0.05, -0.2, -0.27, 0.12, 0.3, -0.35],
}
const short = {
  low: [-0.06, -0.27, -0.37, -0.3, 0.06, 0],
  eye: [-0.11, -0.015, -0.53, 0, 0.03, 0],
  run: [0.02, -0.36, -0.25, -0.35, 0.25, 0],
  work: [0.05, -0.45, -0.1, -1.1, 0.1, 0],
  load: [-0.13, -0.16, -0.31, 0.5, 0.35, 0.4],
}
// Where the left hand is on each of them, in the gun's own frame.
const fore = { trenchgun: [0, 0.004, -0.37], berthier: [0, 0.012, -0.36], mp18: [0, 0.012, -0.3], chauchat: [0, -0.03, -0.33], lewis: [0, -0.005, -0.36], flame: [0, 0, -0.34], horn: [0, 0, -0.34] }

class Man {
  constructor(lib, guns, torch) {
    const f = (this.figure = new Figure('comrade', lib))
    this.pose = f.pose
    this.group = new T.Group()
    this.group.add(f.mesh)
    this.guns = guns
    this.hold = new T.Group()
    this.hold.add(...Object.values(guns))
    this.torch = torch
    this.group.add(this.hold, torch)
    // Where the left foot is furthest ahead, so that both ways of walking keep step.
    this.off = {}
    for (const n of ['walk', 'jog']) {
      const c = f.clips[n]
      let best = 9
      for (let i = 0; i < c.n; i++) {
        this.pose.stand()
        this.pose.play(n, i / lib.motion.hz)
        this.pose.fk()
        const z = this.pose.m[B.footL].z - this.pose.m[B.footR].z
        if (z < best) [best, this.off[n]] = [z, i / c.n]
      }
      c.stride = c.speed * f.rig.leg * (c.n / lib.motion.hz)
      c.long = c.n / lib.motion.hz
    }
    this.lens = V()
    this.muzzle = V()
    this.beam = V(0, 0, -1)
    this.reset()
  }
  reset() {
    this.figure.reset(1, 0.31)
    Object.assign(this, { set: false, x: 0, z: 0, yaw: 0, pitch: 0, feet: 0, vx: 0, vz: 0, cycle: 0, twist: 0, sink: 0, knee: 0, flat: 0, aim: 0, runs: 0, work: 0, load: 0, dip: 0, kick: 0, kickV: 0, since: 9, flash: 0, gun: '', step: false, time: 0, fall: null })
    this.at = [0, 0, 0, 0, 0, 0]
  }
  shot(id) {
    this.kickV += { revolver: 5, trenchgun: 9, berthier: 8, mauser: 4, mp18: 2.4, chauchat: 4.4, lewis: 3, flame: 0.3, horn: 9 }[id] ?? 4
    this.since = 0
    this.flash = id === 'horn' ? 0 : 1
    this.aim = max(this.aim, 0.8)
    this.guns[id]?.shot?.()
  }
  struck(m, e) {
    const f = this.figure
    if (!f.fresh || !(e.amount > 0)) return
    const a = m.by === null || m.by === undefined ? this.yaw : m.by
    f.push(-sin(a), cos(a), min(6, 2 + e.amount * 0.12))
    this.pose.p[B.chest] && f.hurt(a3.copy(this.pose.p[B.chest]).add(b3.set((Math.random() - 0.5) * 0.3, (Math.random() - 0.6) * 0.45, 0).applyQuaternion(this.pose.turn)).addScaledVector(b3.set(sin(a), 0, -cos(a)), 0.14), B.chest, 0.05 + 0.05 * Math.random())
  }
  // `shown`: whether anybody can see him. If not, he only keeps his place.
  update(s, m, dt, shown) {
    const f = this.figure,
      P = this.pose,
      k = (n) => 1 - exp(-dt * n)
    this.time += dt
    this.since += dt
    this.flash = max(0, this.flash - dt / (this.gun === 'flame' ? 0.3 : 0.055))
    if (m.out) {
      this.lie(s, dt)
      return
    }
    if (this.fall) {
      // The one on the floor and the one who has come back are never seen together.
      this.reset()
    }
    // His steps arrive in jerks. He does not walk in jerks.
    if (!this.set || hypot(m.x - this.x, m.z - this.z) > 1.6) Object.assign(this, { x: m.x, z: m.z, yaw: m.yaw, pitch: m.pitch, feet: m.yaw, vx: 0, vz: 0, set: true })
    const ox = this.x,
      oz = this.z
    this.x += (m.x - this.x) * k(17)
    this.z += (m.z - this.z) * k(17)
    if (dt > 0) {
      this.vx += ((this.x - ox) / dt - this.vx) * k(12)
      this.vz += ((this.z - oz) / dt - this.vz) * k(12)
    }
    this.yaw = wrap(this.yaw + wrap(m.yaw - this.yaw) * k(20))
    this.pitch += (m.pitch - this.pitch) * k(20)
    const item = m.guns[m.slot],
      flat = m.down > 0,
      kneels = !flat && m.act && (m.act.kind === 'help' || m.act.kind === 'loot' || m.act.kind === 'body')
    const to = (n, goal, rate) => (this[n] += (goal - this[n]) * k(rate))
    to('flat', flat ? 1 : 0, flat ? 7 : 4)
    to('knee', kneels ? 1 : 0, 6)
    to('work', m.act ? 1 : 0, 8)
    to('runs', m.running ? 1 : 0, 8)
    to('load', m.load > 0 && this.gun === item.id ? 1 : 0, 9)
    to('aim', !m.act && (m.aiming || this.since < 1.4) ? 1 : 0, 9)
    // Another gun: this one down first, then the next one up.
    const other = this.gun !== item.id
    to('dip', other ? 1 : m.swap > 0.6 ? 0.6 : 0, other ? 18 : 8)
    if (other && (this.dip > 0.9 || !this.gun)) {
      this.gun = item.id
      for (const id in this.guns) this.guns[id].visible = id === item.id
    }
    this.kickV += (-this.kick * 240 - this.kickV * 20) * min(dt, 0.03)
    this.kick += this.kickV * min(dt, 0.03)
    if (!shown) {
      f.fresh = false
      // His lamp may still come round the corner.
      const h = flat ? 0.5 : 1.36
      this.beam.set(sin(this.yaw) * cos(this.pitch), sin(this.pitch), -cos(this.yaw) * cos(this.pitch))
      this.lens.set(this.x, h, this.z).addScaledVector(this.beam, 0.3)
      return
    }
    if (f.fresh && this.was !== flat) {
      P.keep()
      f.mixed = 0
      f.mix = flat ? 0.55 : 0.8
    }
    this.was = flat
    f.mixed = min(1, f.mixed + dt / (f.mix || 1))
    P.root.set(this.x, 0, this.z)
    facing(this.yaw, P.turn)
    if (flat) this.floored(m)
    else this.stand(m, dt)
    this.arms(m, item, dt, flat)
    if (f.mixed < 1) P.ease((1 - f.mixed) ** 2)
    knock(f, dt)
    P.fk()
    P.settle()
    f.fresh = true
    f.end()
    this.carry(item)
  }

  // --- on his feet
  stand(m, dt) {
    const P = this.pose,
      f = this.figure,
      { walk, jog } = f.clips
    const speed = hypot(this.vx, this.vz),
      moves = smooth(0.08, 0.6, speed)
    // Which way he goes, seen from the way he looks. Backwards the film runs backwards.
    const way = speed > 0.08 ? wrap(atan2(this.vx, -this.vz) - this.yaw) : 0,
      back = abs(way) > 1.9
    const legs = clamp(back ? wrap(way + PI) : way, -1.15, 1.15) * moves
    // Standing, the feet stay where they are until the turn is too much for a spine.
    const turned = wrap(this.yaw - this.feet)
    if (speed > 0.2) this.feet = wrap(this.feet + turned * (1 - exp(-dt * 10)))
    else {
      if (abs(turned) > 0.75) this.step = true
      if (abs(turned) < 0.06) this.step = false
      if (this.step) this.feet = wrap(this.feet + clamp(turned * 7, -5, 5) * dt)
      if (abs(turned) > 1.25) this.feet = wrap(this.yaw - clamp(turned, -1.25, 1.25))
    }
    const shuffle = this.step && speed < 0.2 ? 0.34 : 0
    this.twist += (legs - this.twist) * (1 - exp(-dt * 9))
    const w = smooth(1.75, 3.6, speed),
      stride = walk.stride * (1 - w) + jog.stride * w
    this.cycle += (dt * (speed > 0.08 ? speed * (back ? -1 : 1) : shuffle ? 1.3 : 0)) / stride
    const c = this.cycle - floor(this.cycle)
    P.stand()
    P.play('walk', (c + this.off.walk) * walk.long, max(moves, shuffle))
    if (w > 0.01) P.play('jog', (c + this.off.jog) * jog.long, w)
    const low = -this.twist + wrap(this.yaw - this.feet) * (1 - moves)
    P.swing('pelvis', qa.setFromAxisAngle(up, low))
    // Shoulders to the front again, and a long gun wants the left one ahead.
    const big = !pistols.includes(this.gun),
      blade = (big ? -0.5 : -0.12) * (1 - this.runs * 0.7) * (1 - this.work)
    P.swing('spine', qa.setFromAxisAngle(up, -low * 0.5 + blade * 0.4))
    P.swing('chest', qa.setFromAxisAngle(up, -low * 0.5 + blade * 0.6))
    const breath = sin(this.time * 1.7) * 0.012 * (1 - moves)
    P.lean('spine', -0.10 - 0.06 * this.aim - 0.12 * this.runs + this.pitch * 0.25 - this.work * (1 - this.knee) * 0.22 - this.knee * 0.35 + this.kick * 0.05 + breath)
    P.lean('chest', this.pitch * 0.3 - this.knee * 0.2)
    P.fk()
    // Nobody walks upright down here.
    const sink = 0.035 + 0.04 * this.aim * (1 - moves) + 0.03 * moves + 0.44 * this.knee,
      feet = ['L', 'R'].map((sd) => [P.m[B['foot' + sd]].clone(), P.l[B['foot' + sd]].clone()])
    P.hips.y -= sink
    P.hips.z += 0.02 * this.aim + 0.05 * this.knee
    if (this.knee > 0.01) {
      feet[0][0].lerp(a3.set(-0.13, P.rig.rest[B.footL].y, -0.27), this.knee)
      feet[1][0].lerp(a3.set(0.14, 0.13, 0.36), this.knee)
      feet[0][1].slerp(qa.identity(), this.knee)
      feet[1][1].slerp(qa.setFromAxisAngle(a3.set(1, 0, 0), -0.95), this.knee)
    }
    P.fk()
    ;['L', 'R'].forEach((sd, i) => {
      P.bend('leg' + sd, feet[i][0], 1, i && this.knee > 0.5 ? b3.set(0.1, -0.9, -0.5) : null)
      P.turnTip(B['foot' + sd], B['toe' + sd], feet[i][1], 1)
    })
    this.head(m, 0.88)
  }
  // Eyes where he looks, whatever the rest is doing.
  head(m, k) {
    const P = this.pose
    eu.set(this.pitch - 0.04 - this.knee * 0.35, -0.0, 0)
    const target = qb.setFromEuler(eu)
    qa.copy(P.l[B.head]).invert().premultiply(target)
    P.swing('neck', G.identity().slerp(qa, k * 0.45))
    qa.copy(P.l[B.head]).invert().premultiply(target)
    P.swing('head', G.identity().slerp(qa, k))
    P.fk(B.neck)
  }

  // --- on the floor: half up on one elbow, pushing himself along with his heels
  floored(m) {
    const P = this.pose,
      t = this.time,
      push = m.bob * PI,
      go = smooth(0.05, 0.3, hypot(this.vx, this.vz)),
      weak = smooth(20, 4, m.down)
    P.stand()
    P.hips.set(0.04, 0.115 + 0.02 * go * abs(sin(push)), 0.12)
    P.lean('pelvis', 0.95 + 0.15 * weak, 0.12, 0)
    P.lean('spine', 0.02 + 0.03 * sin(t * 2.1) + 0.1 * weak)
    P.lean('chest', -0.12 + this.pitch * 0.2, 0.05, 0)
    P.fk()
    for (const [i, sd] of [[-1, 'L'], [1, 'R']]) {
      const pull = go * sin(push + (i < 0 ? 0 : PI))
      P.bend('leg' + sd, a3.set(i * 0.17 + 0.05, 0.07, (i < 0 ? -0.62 : -0.44) + 0.13 * pull), 1, b3.set(i * 0.25, 1, -0.15))
      P.foot(sd, c3.set(i * 0.45, 0.75, -0.5), d3.set(0, 0.5, 0.75), 0.9)
    }
    this.head(m, 0.8)
  }

  // --- what his hands do
  arms(m, item, dt, flat) {
    const P = this.pose,
      little = pistols.includes(this.gun),
      ways = little ? short : long,
      lib = loads[this.gun],
      at = this.at
    const q = m.load > 0 && this.gun === item.id ? 1 - m.load / stats(item).reload : -1
    for (let i = 0; i < 6; i++) {
      let v = ways.low[i] + (ways.eye[i] - ways.low[i]) * this.aim
      v += (ways.run[i] - v) * this.runs * (1 - this.aim)
      v += (ways.load[i] - v) * this.load
      v += (ways.work[i] - v) * this.work
      at[i] = v
    }
    if (flat) {
      // He holds it over his knees.
      ;[-0.12, 0.02, -0.42, 0.0, 0.05, 0].forEach((v, i) => (at[i] += (v - at[i]) * (1 - this.load) * (1 - 0.35 * smooth(16, 3, m.down))))
      at[1] -= 0.12 * smooth(16, 3, m.down)
    }
    const swing = m.swing > 0 ? 1 - m.swing / club.every : -1
    if (swing >= 0) {
      const back = bump(0, 0.14, 0.15, 0.24, swing),
        hit = bump(0.15, 0.27, 0.36, 0.85, swing)
      at[1] += back * 0.18 + hit * 0.05
      at[2] += back * 0.14 - hit * 0.26
      at[3] += back * 0.6 - hit * 0.5
      at[4] += -back * 0.5 + hit * 0.95
    }
    const bob = m.bob * PI,
      moves = min(1, hypot(this.vx, this.vz) / 2)
    at[0] += sin(bob) * 0.012 * moves
    at[1] += abs(cos(bob)) * 0.014 * moves - this.dip * 0.35 + sin(this.time * 1.7) * 0.004
    at[2] += this.kick * 0.12
    at[3] += this.kick * (little ? 0.9 : 0.3) - this.dip * 0.9
    G.setFromEuler(eu.set(at[3] + this.pitch * (1 - this.work) * (1 - this.runs * 0.6), at[4], at[5]))
    const shoulder = P.m[B.armR],
      O = (this.origin ??= V()),
      R = (this.held ??= new T.Quaternion())
    R.copy(G)
    O.set(at[0], at[1], at[2])
    // Up and down with the eyes: the whole reach turns about the shoulder.
    O.applyAxisAngle(a3.set(1, 0, 0), this.pitch * (1 - this.work) * (0.35 + 0.65 * this.aim)).add(shoulder)
    if (flat) O.y = max(0.3, O.y)
    const inGun = (x, y, z, out) => out.set(x, y, z).applyQuaternion(R)
    // The right hand on the grip, elbow down and out.
    inGun(0.018, 0.0, 0.098, a3).add(O)
    P.bend('armR', a3, 1, b3.set(0.75, -0.75, 0.35))
    P.palm('R', inGun(-0.22, -0.28, -1, c3), inGun(1, 0.25, -0.15, d3).normalize())
    const mech = this.guns[this.gun]
    mech?.run?.(this.since, q < 0 || !lib ? -1 : lib.pistol ? q : q * stats({ id: this.gun }).reload, !item.ammo && q < 0, dt, item.ammo / stats(item).magazine)
    // The left one: at the barrel, at the belt for more, or with the lamp.
    const L = P.m[B.armL]
    if (little && !(this.load > 0.3)) {
      const l = e3.set(0.07, -0.25 + 0.015 * sin(bob + 0.5) * moves, -0.36).applyAxisAngle(a3.set(1, 0, 0), this.pitch * 0.6)
      if (flat) l.set(-0.13, -0.33, 0.12)
      else if (this.work > 0.02) l.lerp(b3.set(0.12, this.knee > 0.5 ? -0.3 : -0.06, -0.5), this.work)
      l.add(L)
      if (flat) l.y = 0.09
      P.bend('armL', l, 1, b3.set(-0.7, flat ? 0.3 : -0.8, flat ? 0.9 : 0.25))
      if (flat) P.palm('L', c3.set(-0.5, -0.1, -0.6), up)
      else P.palm('L', c3.set(0.2, 0.1 + sin(this.pitch), -1), d3.set(-0.9, 0.45, 0.1).normalize())
      this.lampHand = !flat && this.work < 0.5
    } else {
      const g = fore[this.gun] ?? (little ? [0, -0.02, -0.02] : [0, 0, -0.33])
      inGun(g[0] - 0.02, g[1] - 0.045, g[2] + 0.09, e3).add(O)
      if (q >= 0) {
        // From the gun to the pouch and back.
        const away = bump(0.12, 0.3, 0.5, 0.66, q),
          near = inGun(-0.03, -0.1, little ? 0.06 : -0.08, b3).add(O)
        e3.lerp(near, bump(0.0, 0.12, 0.86, 1, q)).lerp(f3.copy(P.m[0]).add(c3.set(-0.1, 0.06, -0.17)), away)
      }
      if (this.work > 0.02) e3.lerp(b3.copy(L).add(c3.set(0.12, this.knee > 0.5 ? -0.3 : -0.06, -0.5)), this.work)
      if (flat && !little && q < 0) e3.lerp(b3.set(-0.34, 0.09, 0.2), 0)
      P.bend('armL', e3, 1, b3.set(-0.35, -0.95, 0.1))
      P.palm('L', inGun(0.35, 0.3, -1, c3), inGun(-0.75, -0.65, 0, d3).normalize(), 1 - this.work * 0.6)
      this.lampHand = false
    }
  }
  // The gun and the lamp follow the hands they are in.
  carry(item) {
    const P = this.pose,
      h = this.hold,
      f = this.figure
    if (f.mixed < 1) {
      // Still on the way: they stay with the hand, not where they will be.
      a3.set(0.018, 0, 0.098).applyQuaternion(this.held)
      h.position.copy(P.p[B.handR]).sub(a3.applyQuaternion(P.turn))
    } else h.position.copy(this.origin).applyQuaternion(P.turn).add(P.root)
    h.quaternion.copy(P.turn).multiply(this.held)
    const mech = this.guns[this.gun],
      [high, end] = mech?.muzzle ?? [0.0785, -0.205]
    this.muzzle.set(0, high, end).applyQuaternion(h.quaternion).add(h.position)
    // The lamp: in the other hand, or hooked to the strap on his chest.
    const l = this.torch,
      sway = 0.02 * sin(this.pose.root.x + this.time * 0.9)
    eu.set(this.pitch - 0.03 + sway * 0.5, -this.yaw + 0.02 + sway, 0)
    l.quaternion.setFromEuler(eu)
    if (this.lampHand && f.mixed >= 1) l.position.set(0.0, 0.03, -0.085).applyQuaternion(l.quaternion).add(P.p[B.handL])
    else l.position.set(-0.085, 0.035, -0.17).applyQuaternion(P.q[B.chest]).add(P.p[B.chest])
    this.beam.set(0, 0, -1).applyQuaternion(l.quaternion)
    this.lens.set(0, -0.045, -0.06).applyQuaternion(l.quaternion).add(l.position)
    void item
  }

  // --- gone
  lie(s, dt) {
    const f = this.figure,
      P = this.pose
    if (!this.fall) {
      if (!this.set) return void (this.group.visible = false)
      if (!f.fresh) {
        P.root.set(this.x, 0, this.z)
        facing(this.yaw, P.turn)
        this.floored({ bob: 0, down: 1, pitch: 0 })
        P.settle()
        P.settle()
      }
      this.fall = new Fall(P, dt || 1 / 60, a3.set(0, 0, 0), [['top', sin(this.yaw) * -0.6, 0, cos(this.yaw) * 0.6]])
      this.hold.visible = this.torch.visible = false
    }
    if (this.fall.over && this.rested) return
    this.fall.step(dt, s.doors)
    this.rested = this.fall.over
    f.end()
  }
}

// A lamp that looks at you: a white hole in the dark.
function glare() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const x = c.getContext('2d'),
    g = x.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, '#fff')
  g.addColorStop(0.07, '#fff6e2')
  g.addColorStop(0.16, '#ffe2b266')
  g.addColorStop(0.45, '#ffcf9a18')
  g.addColorStop(1, '#ffb97000')
  x.fillStyle = g
  x.fillRect(0, 0, 128, 128)
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  return t
}
const spark = (map) => {
  const m = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }))
  m.visible = false
  m.renderOrder = 5
  return m
}

export async function createMate(renderer, hands, cookie) {
  const lib = await loadDead(() => {}, 'mate', ['comrade'])
  for (const t of [lib.stock.comrade.material.map, lib.stock.comrade.material.normalMap]) renderer.initTexture(t)
  // By number, because whoever is lost looks out of the other one's eyes.
  const bodies = [0, 1].map(() => new Man(lib, ...hands.twin()))
  const group = new T.Group()
  group.add(...bodies.map((b) => b.group))
  let him = bodies[1],
    me = bodies[0]
  const lamp = new T.SpotLight(0xffe6c2, 0, 26, 0.56, 0.35, 1.4)
  lamp.castShadow = true
  lamp.shadow.mapSize.set(512, 512)
  lamp.shadow.camera.near = 0.2
  lamp.shadow.camera.far = 20
  lamp.shadow.bias = -0.002
  lamp.shadow.normalBias = 0.02
  lamp.shadow.autoUpdate = false
  lamp.map = cookie
  // What his lamp gives back from the wall, and the flash of his shots.
  const bounce = new T.PointLight(0xffd9b0, 0, 7, 1.7)
  const hole = spark(glare()),
    fire = spark(hands.flare)
  group.add(hole, fire)
  // Looks at nothing: only there so that the card draws his shadows.
  const nobody = new T.PerspectiveCamera(1, 1, 0.001, 0.002)
  nobody.position.set(0, -50, 0)
  nobody.updateMatrixWorld()
  const nothing = new T.WebGLRenderTarget(1, 1)
  const at = V()
  let odd = 0,
    lit = false
  const mate = {
    group, bodies, lamp, bounce, lib,
    // Everything that belongs to the pictures of it, for the end.
    paints: [lib.stock.comrade.material, lib.stock.comrade.body, nothing, ...Object.values(lib.stock.comrade.pieces)],
    hear(events, s) {
      for (const e of events) {
        const who = bodies[e.man]
        if (!who) continue
        if (e.kind === 'shot') who.shot(e.gun)
        if (e.kind === 'hurt') who.struck(s.men[e.man], e)
      }
    },
    update(s, dt, camera, rooms) {
      const m = s.men.find((v) => v !== s.p),
        own = s.p
      group.visible = !!m
      if (!m) {
        lamp.intensity = bounce.intensity = 0
        shared.uHaze2.value.setScalar(0)
        return
      }
      him = bodies[m.id]
      me = bodies[own.id]
      const room = roomAt(m.x, m.z)?.id,
        shown = !room || rooms.has(room)
      him.update(s, m, dt, shown)
      him.group.visible = shown && !(m.out && !him.fall)
      him.hold.visible = him.torch.visible = !m.out
      me.update(s, own, dt, true)
      me.group.visible = false
      // --- his lamp
      const on = m.out ? 0 : as(s, m, () => lampAt(s)) * (0.94 + 0.06 * sin(s.time * 21 + 2) * sin(s.time * 6.1))
      const { lens, beam } = him
      // The light starts beyond his own hands, or it would burn them white.
      const room_ = ray(lens.x, lens.y, lens.z, beam.x, beam.y, beam.z, 1, s.doors, true)
      lamp.position.copy(lens).addScaledVector(beam, min(room_ * 0.5, him.lampHand ? 0.3 : 0.5))
      lamp.target.position.copy(lamp.position).addScaledVector(beam, 4)
      lamp.target.updateMatrixWorld()
      const far = on ? ray(lamp.position.x, lamp.position.y, lamp.position.z, beam.x, beam.y, beam.z, 20, s.doors, true) : 0
      mate.far = far + 0.4
      mate.on = on
      at.copy(lamp.position).addScaledVector(beam, max(0.1, min(far * 0.86, far - 0.45)))
      const there = roomAt(at.x, at.z)?.id
      bounce.position.copy(at)
      // Close to his own chest it would paint him white.
      bounce.intensity = there && rooms.has(there) ? (1.3 * on * smooth(0, 1.6, far)) / (0.7 + far * far * 0.12) : 0
      bounce.color.setHex(0xffd9b0)
      if (him.flash > 0 && shown && !m.out) {
        bounce.position.copy(him.muzzle).addScaledVector(beam, 0.1)
        bounce.intensity = 22 * him.flash * (him.gun === 'flame' ? 0.8 : 1)
        bounce.color.setHex(0xffb060)
      }
      fire.visible = him.flash > 0.05 && shown && him.gun !== 'horn'
      if (fire.visible) {
        fire.position.copy(him.muzzle).addScaledVector(beam, 0.06)
        fire.scale.setScalar(({ trenchgun: 0.62, flame: 0.3 }[him.gun] ?? 0.42) * (0.6 + 0.6 * him.flash))
        fire.material.opacity = min(1, him.flash * 1.6)
      }
      const eye = camera.position,
        toEye = a3.copy(eye).sub(lens),
        d = max(0.3, toEye.length()),
        facing_ = toEye.dot(beam) / d
      hole.visible = on > 0 && shown && facing_ > 0
      if (hole.visible) {
        hole.position.copy(lens).addScaledVector(toEye, 0.05 / d)
        const k = 0.12 * facing_ + smooth(0.86, 0.985, facing_)
        hole.scale.setScalar((0.16 + 1.15 * smooth(0.86, 0.99, facing_)) * (0.6 + 0.12 * d))
        hole.material.opacity = min(1, k * on)
      }
      shared.uLamp2.value.copy(lens)
      shared.uBeam2.value.copy(beam)
      shared.uHaze2.value.copy(lamp.color).multiplyScalar(0.014 * on)
      shared.uReach2.value = far + lamp.position.distanceTo(lens)
    },
    // His shadows are cut with the walls around him, not with those around you.
    shade(r, scene, s, house, near) {
      if (!group.visible) return
      odd++
      lit = mate.on > 0 && near.touch
      lamp.intensity = lit ? 46 * mate.on : 0
      if (!lit) shared.uHaze2.value.setScalar(0)
      if (!lit || (odd & 1 && mate.warmed)) return
      mate.warmed = true
      const was = Object.entries(house.byRoom).map(([id, g]) => {
        const v = g.visible
        g.visible = near.his(id)
        return [g, v]
      })
      const v = him.group.visible
      him.group.visible = false
      me.group.visible = true
      lamp.shadow.needsUpdate = true
      const own = near.own
      own.shadow.autoUpdate = false
      const target = r.getRenderTarget()
      r.shadowMap.needsUpdate = true
      r.setRenderTarget(nothing)
      r.render(scene, nobody)
      r.setRenderTarget(target)
      own.shadow.autoUpdate = true
      him.group.visible = v
      me.group.visible = false
      for (const [g, q] of was) g.visible = q
    },
    clear() {
      for (const b of bodies) b.reset()
      mate.warmed = false
    },
  }
  return mate
}
