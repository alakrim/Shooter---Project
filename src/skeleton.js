import * as T from 'three'
import gaits from './gaits.json' with { type: 'json' }
import { clamp } from './navigation.js'
import { reloadPhase } from './arsenal.js'

// One infantryman's skeleton. Captured human gaits drive the body, feet are
// planted in world space, and both hands reach for the weapon they carry.
// Bones store a world rotation and position; the shader does the rest.
export const bone = Object.fromEntries(
  [
    'pelvis', 'spine', 'chest', 'neck', 'head',
    'clavicleL', 'armL', 'foreL', 'handL',
    'clavicleR', 'armR', 'foreR', 'handR',
    'thighL', 'calfL', 'footL', 'toeL',
    'thighR', 'calfR', 'footR', 'toeR',
    'pack', 'helmet',
  ].map((name, i) => [name, i]),
)
export const boneCount = Object.keys(bone).length
const V = () => new T.Vector3(),
  Q = () => new T.Quaternion()
const X = new T.Vector3(1, 0, 0),
  Y = new T.Vector3(0, 1, 0),
  Z = new T.Vector3(0, 0, 1)
const ease = (t) => t * t * (3 - 2 * t)
const mix = (a, b, t) => a + (b - a) * t
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

// Fourier series over the gait phase, four harmonics.
function series(c, phase) {
  let y = c[0]
  for (let k = 1; k <= 4; k++) {
    const a = c[2 * k - 1],
      b = c[2 * k]
    if (a || b) y += a * Math.cos(k * phase) + b * Math.sin(k * phase)
  }
  return y
}
function table(t, u) {
  const x = (u - Math.floor(u)) * t.length,
    i = Math.floor(x),
    f = x - i
  return t[i % t.length] * (1 - f) + t[(i + 1) % t.length] * f
}
const channels = ['sway', 'surge', 'bob', 'hipYaw', 'hipPitch', 'hipRoll', 'chestYaw', 'chestPitch', 'chestRoll', 'headYaw', 'headPitch', 'headRoll']
// Oscillation only. Mean posture is set by the pose, not by the performer.
function body(out, phase, run, crouch) {
  for (const name of channels) {
    const w = series(gaits.walk[name], phase) - gaits.walk[name][0]
    const r = series(gaits.run[name], phase) - gaits.run[name][0]
    const c = series(gaits.crouch[name], phase) - gaits.crouch[name][0]
    out[name] = mix(mix(w, r, run), c, crouch)
  }
  return out
}
const step = (name, u, run, crouch) =>
  mix(mix(table(gaits.walk[name], u), table(gaits.run[name], u), run), table(gaits.crouch[name], u), crouch)
export const stanceOf = (run, crouch) => mix(mix(gaits.walk.stance, 0.35, run), gaits.crouch.stance, crouch)

// ---------------------------------------------------------------------------
export class Rig {
  constructor(joints, parents) {
    this.j = Object.fromEntries(Object.entries(joints).map(([k, p]) => [k, new T.Vector3(...p)]))
    const { j } = this
    this.parents = parents
    this.bind = Object.keys(bone).map((k) => j[k].clone())
    this.hip = j.pelvis.y
    this.thigh = j.thighL.distanceTo(j.calfL)
    this.shin = j.calfL.distanceTo(j.footL)
    this.ankle = j.footL.y
    this.arm = j.armL.distanceTo(j.foreL)
    this.fore = j.foreL.distanceTo(j.handL)
    // Rest frames: limb direction plus the hinge axis.
    this.rest = {}
    for (const s of ['L', 'R']) {
      const a = j.foreL && V().subVectors(j['fore' + s], j['arm' + s]).normalize()
      const b = V().subVectors(j['hand' + s], j['fore' + s]).normalize()
      const hinge = V().crossVectors(a, b).normalize()
      this.rest['arm' + s] = frame(Q(), a, hinge).invert()
      this.rest['fore' + s] = frame(Q(), b, hinge).invert()
      const c = V().subVectors(j['calf' + s], j['thigh' + s]).normalize()
      const d = V().subVectors(j['foot' + s], j['calf' + s]).normalize()
      this.rest['thigh' + s] = frame(Q(), c, X).invert()
      this.rest['calf' + s] = frame(Q(), d, X).invert()
      // The palm looks across the curled fingers.
      const f = V().subVectors(j['palm' + s], j['hand' + s]).normalize()
      const across = V().subVectors(j['handTip' + s], j['palm' + s])
      const side = s === 'L' ? -1 : 1
      const palm = V().set(-side * 0.55, -0.62, -0.1)
      palm.addScaledVector(f, -palm.dot(f)).normalize()
      void across
      this.rest['hand' + s] = frame(Q(), f, palm).invert()
      this.rest['palm' + s] = V()
        .subVectors(j['palm' + s], j['hand' + s])
        .multiplyScalar(0.82)
        .addScaledVector(palm, 0.028)
    }
    this.p = Array.from({ length: boneCount }, V)
    this.q = Array.from({ length: boneCount }, Q)
  }
  // Child joint position from a posed parent.
  from(parent, child, out = this.p[bone[child]]) {
    const i = bone[parent]
    return out.subVectors(this.j[child], this.j[parent]).applyQuaternion(this.q[i]).add(this.p[i])
  }
  save(out = new Float32Array(boneCount * 7)) {
    for (let i = 0, o = 0; i < boneCount; i++, o += 7) {
      this.p[i].toArray(out, o)
      this.q[i].toArray(out, o + 3)
    }
    return out
  }
  // Ease from a stored pose (t = 0) to the current one (t = 1).
  blend(from, t) {
    t = ease(t)
    for (let i = 0, o = 0; i < boneCount; i++, o += 7) {
      tmp.fromArray(from, o)
      this.p[i].lerp(tmp, 1 - t)
      blendQ.fromArray(from, o + 3)
      this.q[i].slerp(blendQ, 1 - t)
    }
  }
  // Two texels per bone: rotation, then translation with the bind removed.
  write(data, row) {
    let o = row * boneCount * 8
    for (let i = 0; i < boneCount; i++, o += 8) {
      const q = this.q[i],
        p = tmp.copy(this.bind[i]).applyQuaternion(q)
      data[o] = q.x
      data[o + 1] = q.y
      data[o + 2] = q.z
      data[o + 3] = q.w
      data[o + 4] = this.p[i].x - p.x
      data[o + 5] = this.p[i].y - p.y
      data[o + 6] = this.p[i].z - p.z
      data[o + 7] = 0
    }
  }
}
const blendQ = Q(),
  tmp = V(),
  tmp2 = V(),
  tmp3 = V(),
  m = new T.Matrix4()
// Rotation whose Y axis follows `dir` and whose X axis is closest to `side`.
function frame(out, dir, side) {
  tmp3.copy(side).addScaledVector(dir, -side.dot(dir)).normalize()
  tmp2.crossVectors(tmp3, dir)
  m.makeBasis(tmp3, dir, tmp2)
  return out.setFromRotationMatrix(m)
}
const a = V(),
  b = V(),
  c = V(),
  d = V(),
  hinge = V(),
  qa = Q(),
  qb = Q(),
  euler = new T.Euler()
export const turned = (out, yaw, pitch, roll) => out.setFromEuler(euler.set(pitch, -yaw, roll, 'YXZ'))

// Bend a two-link limb from `root` to `target`. `pole` is where the joint points.
function limb(rig, s, upper, lower, end, root, target, pole, l1, l2, sign) {
  a.subVectors(target, root)
  const reach = clamp(a.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.9985)
  a.normalize()
  hinge.crossVectors(a, pole)
  if (hinge.lengthSq() < 1e-6) hinge.set(1, 0, 0)
  hinge.normalize()
  b.crossVectors(hinge, a)
  const x = (reach * reach + l1 * l1 - l2 * l2) / (2 * reach),
    y = Math.sqrt(Math.max(0, l1 * l1 - x * x))
  c.copy(root).addScaledVector(a, x).addScaledVector(b, y)
  d.copy(root).addScaledVector(a, reach)
  const iu = bone[upper + s],
    il = bone[lower + s],
    ie = bone[end + s]
  rig.p[iu].copy(root)
  rig.p[il].copy(c)
  rig.p[ie].copy(d)
  hinge.multiplyScalar(sign)
  frame(rig.q[iu], a.subVectors(c, root).normalize(), hinge).multiply(rig.rest[upper + s])
  frame(rig.q[il], a.subVectors(d, c).normalize(), hinge).multiply(rig.rest[lower + s])
}

// ---------------------------------------------------------------------------
// Weapon carries, in the frame of the chest facing the aim. `at` is the
// firing hand relative to the base of the neck, the angles turn the muzzle.
const carry = {
  aim: { at: [0.112, -0.052, -0.30], yaw: 0, pitch: 0, roll: 0 },
  low: { at: [0.135, -0.235, -0.255], yaw: -0.30, pitch: -0.42, roll: -0.1 },
  // Up in the shoulder's pocket, muzzle over the parapet, eyes above it.
  ready: { at: [0.128, -0.135, -0.275], yaw: 0.06, pitch: 0.24, roll: -0.06 },
  walk: { at: [0.165, -0.345, -0.235], yaw: -0.78, pitch: 0.16, roll: -0.35 },
  run: { at: [0.18, -0.33, -0.215], yaw: -0.92, pitch: 0.55, roll: -0.45 },
  load: { at: [0.13, -0.235, -0.31], yaw: -0.22, pitch: 0.42, roll: 0.34 },
}
for (const c of Object.values(carry)) {
  c.p = new T.Vector3(...c.at)
  c.q = turned(Q(), c.yaw, c.pitch, c.roll)
}

// How the palms meet the wood: contact point, finger direction and the way
// the palm faces, all in the frame of the weapon.
export const grips = {
  right: { x: -0.004, y: -0.002, along: [-0.28, 0.18, -1], palm: [-1, 0.02, 0.18] },
  left: { x: 0.01, y: -0.022, along: [0.8, 0.15, -0.55], palm: [-0.1, 1, 0.15] },
}
export function newMotion(u) {
  const right = Math.cos(u.yaw),
    ahead = Math.sin(u.yaw)
  return {
    x: u.x, z: u.z, yaw: u.yaw, legs: u.yaw, cycle: u.cycle,
    vx: 0, vz: 0, speed: 0, stride: 0.8,
    packPitch: 0, packRoll: 0,
    weight: +u.walking, run: 0, sprint: 0, crouch: +u.crouch,
    aim: 0, ready: 0, load: 0, bank: 0, lean: 0, sag: 0, twist: 0, gait: 0, hipY: null, drop: 0,
    glance: 0, nod: 0, shot: -100,
    feet: [-1, 1].map((side) => ({
      x: u.x + side * 0.11 * right, z: u.z + side * 0.11 * ahead, y: 0,
      fx: 0, fz: 0, yaw: u.yaw, fromYaw: u.yaw, swing: -1, air: 0, pitch: 0,
    })),
  }
}

// Advance the smooth presentation state. Never touches the simulation.
export function drive(g, u, dt, { player = false, wantAim = 0, ready = 0 } = {}) {
  const k = (rate) => 1 - Math.exp(-dt * rate)
  const alive = u.hp > 0
  const px = g.x,
    pz = g.z,
    cyc = g.cycle
  const follow = alive ? k(26) : 1
  g.x += (u.x - g.x) * follow
  g.z += (u.z - g.z) * follow
  g.cycle += (u.cycle - g.cycle) * follow
  if (dt > 0) {
    const vx = (g.x - px) / dt,
      vz = (g.z - pz) / dt
    const jump = Math.hypot(vx, vz) > 14
    if (!jump) {
      const ax = vx - g.vx,
        az = vz - g.vz
      g.vx += ax * k(11)
      g.vz += az * k(11)
      // Lean into acceleration like a man, not a tank.
      const fwd = (ax * Math.sin(g.yaw) - az * Math.cos(g.yaw)) * 0.045
      g.lean += (clamp(fwd, -0.16, 0.2) - g.lean) * k(6)
    }
    const travelled = Math.hypot(g.x - px, g.z - pz),
      phase = g.cycle - cyc
    if (phase > 0.004 && travelled > 0.0004) g.stride += (clamp((Math.PI * travelled) / phase, 0.3, 1.9) - g.stride) * k(10)
  }
  g.speed = Math.hypot(g.vx, g.vz)
  const lag = wrap(u.yaw - g.yaw)
  g.yaw += lag * k(player ? 20 : 9)
  g.bank += (clamp(lag, -0.7, 0.7) - g.bank) * k(7)
  // Leather straps let the load lag behind a turn or a sudden stop.
  g.packPitch += (g.lean * 0.48 - g.packPitch) * k(8)
  g.packRoll += (g.bank * 0.18 - g.packRoll) * k(7)
  g.weight += ((u.walking && alive ? 1 : 0) - g.weight) * k(u.walking ? 9 : 7)
  g.crouch += ((u.crouch ? 1 : 0) - g.crouch) * k(9)
  g.run += (clamp((g.speed - 1.75) / 1.7, 0, 1) - g.run) * k(7)
  g.sprint += ((u.sprinting && alive ? 1 : 0) - g.sprint) * k(6)
  g.sag += (u.suppression - g.sag) * k(7)
  g.ready += (ready - g.ready) * k(4)
  g.aim += (wantAim - g.aim) * k(wantAim > g.aim ? 10 : 5)
  g.load += ((u.load > 0 || u.jam > 0 ? 1 : 0) - g.load) * k(8)
  // Hips follow the direction of travel, never more than a quarter turn
  // from the shoulders. Backing up keeps them square.
  const heading = u.walking ? Math.atan2(g.vx, -g.vz) : g.yaw
  let rel = wrap(heading - g.yaw)
  const back = Math.abs(rel) > 1.9
  if (back) rel = wrap(rel + Math.PI)
  g.back = back
  const twist = g.weight * clamp(rel, -0.95, 0.95) * 0.8
  g.twist += (twist - g.twist) * k(8)
  const hips = wrap(g.yaw + g.twist - g.legs)
  // Standing men turn their shoulders first and shuffle their feet after.
  const free = 0.42 * (1 - g.weight)
  const need = hips - clamp(hips, -free, free)
  g.legs += need * k(9)
}

const motion = {}
const chestQ = Q(),
  hipQ = Q(),
  headQ = Q(),
  gunQ = Q(),
  gunP = V(),
  neckBase = V(),
  pole = V(),
  target = V(),
  foot = [V(), V()],
  handQ = Q(),
  aimQ = Q(),
  spare = V()

// Pose a living soldier. `ground(x, z)` samples the terrain, `gun` holds the
// weapon's fore-grip and bolt positions, `pitch` tilts the line of aim.
export function stand(rig, g, u, { ground, gun, pitch = 0, facing = g.yaw, time = 0, tick = 0, flinch = 0, push = 0, wring = 0, out }) {
  const phase = g.cycle + u.id * 2.39
  // Phase 0 is the left heel strike.
  const w = g.weight,
    crouch = g.crouch,
    kneel = crouch * (1 - w)
  const run = Math.max(g.run, g.sprint) * (1 - crouch)
  // Under fire nobody stands to attention: knees give, weight goes forward.
  const alert = g.ready * (1 - crouch) * (1 - g.sprint)
  body(motion, phase, run, crouch)
  const L = rig.thigh + rig.shin
  const legSin = Math.sin(g.legs),
    legCos = Math.cos(g.legs)
  const idle = time * 0.9 + u.id * 4.1
  const shift = (1 - w) * (1 - kneel) * Math.sin(idle * 0.55) * 0.016

  // --- feet ---------------------------------------------------------------
  const stance = stanceOf(run, crouch)
  const dirX = g.speed > 0.15 ? g.vx / g.speed : legSin,
    dirZ = g.speed > 0.15 ? g.vz / g.speed : -legCos
  const cycleLength = 2 * g.stride
  let low = Infinity
  for (let i = 0; i < 2; i++) {
    const f = g.feet[i],
      side = i ? 1 : -1
    const spread = mix(mix(0.112 + 0.024 * alert, 0.093, run * w), 0.125, crouch)
    let hx = g.x + side * spread * legCos,
      hz = g.z + side * spread * legSin
    if (f.swing < 0 && Math.hypot(f.x - hx, f.z - hz) > 1.5) {
      f.x = hx
      f.z = hz
    }
    const uu = (phase / (2 * Math.PI) + (i ? 0.5 : 0)) % 1,
      cu = uu < 0 ? uu + 1 : uu
    if (w > 0.35) {
      f.swing = -1
      // Only a new heel strike ends a swing. On long strides the old
      // stretch check could restart the swing on every frame.
      if (cu < f.phase) f.air = 0
      f.phase = cu
      const stretch = Math.hypot(f.x - hx, f.z - hz) > 0.51 + 0.08 * run
      if (f.air || cu >= stance || (stretch && !g.feet[1 - i].air)) {
        if (!f.air) {
          f.air = 1
          f.fx = f.x
          f.fz = f.z
          f.fromYaw = f.yaw
          f.start = Math.min(cu, stance)
        }
        const t = clamp((cu - f.start) / (1 - f.start), 0, 1)
        const left = (1 - cu) * cycleLength + Math.min(0.43, stance * cycleLength * 0.48)
        const lx = hx + dirX * left,
          lz = hz + dirZ * left
        // The performers' own timing: the shin whips through under the hip,
        // then the leg reaches and waits for the ground.
        const e = ease(t) * (1 - 0.28 * run * (1 - t))
        f.x = mix(f.fx, lx, e)
        f.z = mix(f.fz, lz, e)
        f.yaw = f.fromYaw + wrap(g.legs + side * 0.1 - f.fromYaw) * ease(t)
        const swing = Math.sin(t * Math.PI)
        const lift = mix(0.096, 0.215, run) * (1 - 0.4 * crouch)
        f.lift = swing * lift * (1 + 0.26 * Math.cos(t * Math.PI)) * w
      } else f.lift = 0
      const toe = step('footToe', cu, run, crouch)
      f.pitch = clamp(toe * 0.69, -0.93, 0.29) * w * (g.back ? -0.35 : 1)
      f.clock = 0
    } else {
      // At rest: a rifleman's stance, or one knee in the mud. Shuffle a foot
      // when the body has turned or drifted away from it.
      const ahead = side < 0 ? mix(0.13, 0.27, kneel) : mix(-0.13, -0.34, kneel)
      const wide = mix(0.045, 0.06, kneel) * side
      hx += legSin * ahead + legCos * wide
      hz += -legCos * ahead + legSin * wide
      const toe = g.legs + (side < 0 ? -0.07 : 0.29 * (1 - kneel * 0.8))
      const off = Math.hypot(f.x - hx, f.z - hz) + Math.abs(wrap(toe - f.yaw)) * 0.16
      if (f.swing < 0 && !(g.feet[1 - i].swing >= 0) && off > (f.air ? 0.02 : 0.17)) {
        f.swing = 0
        f.fx = f.x
        f.fz = f.z
        f.fromYaw = f.yaw
      }
      f.air = 0
      if (f.swing >= 0) {
        f.swing = Math.min(1, f.swing + g.dt / 0.3)
        const e = ease(f.swing)
        f.x = mix(f.fx, hx, e)
        f.z = mix(f.fz, hz, e)
        f.yaw = f.fromYaw + wrap(toe - f.fromYaw) * e
        f.lift = Math.sin(Math.PI * f.swing) * Math.min(0.09, 0.02 + off * 0.2)
        if (f.swing === 1) f.swing = -1
      } else f.lift = 0
      f.pitch = (f.pitch ?? 0) * 0.8 + (side > 0 ? -1.05 * kneel : 0) * 0.2
    }
    const gy = ground(f.x, f.z)
    f.y = gy
    // Rising on the ball of the foot carries the ankle with it.
    const heel = Math.max(0, Math.sin(-f.pitch)) * 0.125
    foot[i].set(f.x - Math.sin(f.yaw) * -heel * 0.3, gy + rig.ankle + (f.lift ?? 0) + heel, f.z - Math.cos(f.yaw) * heel * 0.3)
    low = Math.min(low, gy)
  }

  // --- hips ---------------------------------------------------------------
  const here = ground(g.x, g.z)
  const base = mix(0.5 * (here + 0.5 * (g.feet[0].y + g.feet[1].y)), low, 0.35)
  const height = mix(rig.hip * 0.985, mix(0.50, 0.68, w), crouch) - 0.035 * w * (1 - crouch) - 0.05 * run * w - 0.05 * g.sag - 0.062 * alert * (1 - 0.5 * w)
  let y = base + height + motion.bob * L * w + 0.004 * Math.sin(idle * 1.9) - flinch * 0.06
  for (let i = 0; i < 2; i++) {
    const f = g.feet[i]
    if (f.air) continue
    const spread = i ? rig.j.thighR.x : rig.j.thighL.x
    const dx = foot[i].x - g.x - spread * legCos,
      dz = foot[i].z - g.z - spread * legSin
    const span = Math.max(0.1, L * L * 0.992 - dx * dx - dz * dz)
    y = Math.min(y, foot[i].y + Math.sqrt(span) + 0.03)
  }
  g.hipY = g.hipY === null || Math.abs(g.hipY - y) > 0.6 ? y : g.hipY + (y - g.hipY) * (1 - Math.exp(-g.dt * 22))
  const sway = motion.sway * L * w + shift
  const { p, q, j } = rig
  p[0].set(g.x + sway * legCos + legSin * motion.surge * -L * w, g.hipY, g.z + sway * legSin - legCos * motion.surge * -L * w)
  const crouchLean = crouch * mix(0.16, 0.52, w)
  const lean = 0.03 + 0.13 * alert * (1 - 0.5 * run) + 0.05 * w + 0.17 * run * w + 0.12 * g.sprint + crouchLean + 0.2 * g.sag * (1 - kneel) + g.lean
  turned(hipQ, g.legs - motion.hipYaw * w * 0.9, -lean * 0.42 + motion.hipPitch * w, motion.hipRoll * w + shift * 1.6)
  q[0].copy(hipQ)

  // --- shoulders and head ---------------------------------------------------
  const steady = g.aim
  const loose = 1 - steady * 0.85
  const breath = Math.sin(time * (2.0 + u.suppression * 2.2 + g.sprint * 2) + u.id * 7) * (0.012 + 0.016 * u.suppression)
  const blade = mix(0.12, 0.42, steady) * (1 - 0.5 * g.sprint)
  turned(
    chestQ,
    facing + blade - motion.chestYaw * w * loose * 0.95 - wring * 0.5,
    -lean + pitch * 0.35 * mix(0.6, 1, steady) + motion.chestPitch * w * loose + breath * 0.5 + push * 0.4 - flinch * 0.12,
    motion.chestRoll * w * loose - 0.10 * g.bank - 0.05 * wrap(facing - g.legs) + wring * 0.35,
  )
  q[1].copy(hipQ).slerp(chestQ, 0.5)
  q[2].copy(chestQ)
  rig.from('pelvis', 'spine')
  rig.from('spine', 'chest')
  rig.from('chest', 'neck')
  rig.from('chest', 'pack')
  const loadBeat = w * Math.cos(2 * phase - 1.08)
  turned(qa, -g.packRoll, g.packPitch + loadBeat * (0.019 + 0.038 * run), g.packRoll + w * Math.sin(phase - 0.6) * 0.037)
  q[bone.pack].copy(chestQ).multiply(qa)
  p[bone.pack].y += loadBeat * (0.009 + 0.013 * run)
  const glance = (1 - steady) * (0.42 * Math.sin(time * 0.43 + u.id * 5.7) * Math.max(0, Math.sin(time * 0.31 + u.id * 1.3)) + 0.05 * Math.sin(time * 1.7 + u.id)) * (1 - 0.6 * w)
  turned(
    headQ,
    facing + g.bank * 0.35 + glance + 0.10 * steady,
    pitch * 0.9 - 0.02 - 0.09 * steady - g.sag * 0.2 + motion.headPitch * w * 0.4 * loose - flinch * 0.3,
    -0.17 * steady + motion.headRoll * w * 0.4 * loose + wring * 0.2,
  )
  q[3].copy(chestQ).slerp(headQ, 0.45)
  q[4].copy(headQ)
  rig.from('neck', 'head')
  rig.from('head', 'helmet')
  q[bone.helmet].copy(headQ)

  // --- weapon ---------------------------------------------------------------
  // Hold the rifle against the upright chest, not against every sway of it.
  turned(aimQ, facing, pitch, 0)
  neckBase.copy(p[bone.neck])
  const r = Math.max(run * w, g.sprint),
    walkW = w * (1 - r) * (1 - crouch * 0.5)
  gunP.copy(carry.low.p).lerp(carry.walk.p, walkW).lerp(carry.ready.p, g.ready).lerp(carry.run.p, r)
  gunQ.copy(carry.low.q).slerp(carry.walk.q, walkW).slerp(carry.ready.q, g.ready).slerp(carry.run.q, r)
  // Arms pump the rifle a little with each stride.
  gunP.x += -motion.chestYaw * 0.10 * w
  gunP.y += (motion.bob * L * 0.4 + Math.sin(phase * 2 - 0.9) * 0.008 * r) * w
  const load = g.load
  gunP.lerp(carry.load.p, load * (1 - r * 0.4))
  gunQ.slerp(carry.load.q, load * (1 - r * 0.4))
  // Rounds go in one by one: a small nod of the wrist for each.
  const thumb = load * Math.sin(time * 9.5)
  gunP.y += thumb * 0.006
  const lift = steady * (1 - load)
  gunP.lerp(carry.aim.p, lift)
  gunQ.slerp(carry.aim.q, lift)
  // A quiet figure still breathes. The hands lag slightly behind the
  // shoulders at low ready, then follow the sights as aim settles.
  gunP.y += breath * 0.49 * loose
  gunP.x -= g.bank * 0.075 * (1 - lift)
  qa.setFromAxisAngle(Z, (g.bank * 0.14 + w * Math.sin(phase - 0.54) * (0.017 + 0.047 * r)) * (1 - lift))
  gunQ.multiply(qa)
  // The bayonet: out as far as the arms go, and back.
  const thrust = u.stab ? Math.sin(Math.PI * (1 - u.stab)) ** 0.7 : 0
  if (thrust) {
    gunP.lerp(carry.ready.p, thrust * 0.8)
    gunQ.slerp(carry.aim.q, thrust * 0.85)
    gunP.z -= 0.36 * thrust
    gunP.y -= 0.05 * thrust
  }
  const kick = u.recoil * 0.085
  gunP.z += kick * 0.6
  qa.setFromAxisAngle(X, u.recoil * 0.075 + breath * 0.28)
  gunQ.multiply(qa)
  // Bring the stock down to the cheek of whoever is standing here.
  gunP.applyQuaternion(aimQ).add(neckBase)
  gunQ.premultiply(aimQ)
  turned(qb, facing, -lean * 0.6, 0)
  tmp.set(0, 0, 0)

  // --- arms -----------------------------------------------------------------
  const shrug = steady * 0.09
  turned(qa, 0, 0, shrug)
  q[bone.clavicleR].copy(chestQ).multiply(qa)
  turned(qa, 0, 0, -shrug * 0.6)
  q[bone.clavicleL].copy(chestQ).multiply(qa)
  rig.from('chest', 'clavicleR')
  rig.from('chest', 'clavicleL')
  // Right hand: the wrist of the stock, or the bolt after a shot.
  const since = (tick - g.shot) / 30
  const cycle = gun.bolt ? clamp((since - 0.13) / Math.max(0.3, gun.bolt), 0, 1) : 1
  let work = cycle > 0 && cycle < 1 && !load ? Math.sin(Math.PI * Math.min(1, cycle * 1.15)) ** 0.6 || 0 : 0
  let pull = work ? Math.max(0, Math.sin(Math.PI * clamp((cycle - 0.2) / 0.55, 0, 1))) : 0
  if (load) {
    work = load
    pull = 0.4 + 0.45 * Math.sin(time * 9.5)
  }
  spare.set(grips.right.x + 0.03 * work, grips.right.y + 0.062 * work, -0.10 * work + 0.095 * pull * work)
  spare.applyQuaternion(gunQ).add(gunP)
  // Fingers run forward along the grip with the palm turned inward.
  handFrame(handQ, rig, 'R', gunQ, tmp2V.set(grips.right.along[0], grips.right.along[1] - 0.2 * work, grips.right.along[2]), tmp3V.set(grips.right.palm[0], grips.right.palm[1] - 0.5 * work, grips.right.palm[2]))
  // Follow the simulation clock, including partial clips and handling bonuses.
  // Clearing a stoppage works the action without reaching for fresh ammunition.
  if (out) out.pickup = false
  let reach = 0
  if (u.load > 0) {
    const progress = reloadPhase(u)
    reach = ease(clamp((progress - 0.05) / 0.27, 0, 1)) * (1 - ease(clamp((progress - 0.44) / 0.35, 0, 1)))
    const arc = (progress < 0.4 ? 0.105 : 0.18) * Math.sin(Math.PI * reach)
    spare.lerp(tmp2V.set(0.267, 0.153, -0.085).applyQuaternion(q[0]).add(p[0]), reach)
    spare.x += Math.cos(facing) * arc
    spare.z += Math.sin(facing) * arc
    handFrame(qb, rig, 'R', q[0], tmp2V.set(0, -1, -0.18), tmp3V.set(-1, 0, 0))
    handQ.slerp(qb, reach)
    if (out) out.pickup = progress >= 0.37 && progress < 0.81
  }
  hold(rig, 'R', spare, handQ, facing, 0.55 - 0.25 * steady - 0.51 * reach, -1)
  // Left hand under the fore-end.
  spare.set(grips.left.x, grips.left.y, -gun.fore).applyQuaternion(gunQ).add(gunP)
  handFrame(handQ, rig, 'L', gunQ, tmp2V.set(...grips.left.along), tmp3V.set(...grips.left.palm))
  hold(rig, 'L', spare, handQ, facing, -0.5, -1)

  // --- legs -----------------------------------------------------------------
  for (let i = 0; i < 2; i++) {
    const s = i ? 'R' : 'L',
      f = g.feet[i]
    rig.from('pelvis', 'thigh' + s, target)
    const kneeYaw = g.legs + wrap(f.yaw - g.legs) * 0.55 + (i ? 1 : -1) * (0.035 + 0.11 * kneel)
    pole.set(Math.sin(kneeYaw), 0.12, -Math.cos(kneeYaw))
    if (kneel > 0.01 && i) pole.y -= kneel * 0.9
    limb(rig, s, 'thigh', 'calf', 'foot', target, foot[i], pole, rig.thigh, rig.shin, 1)
    // Sole follows the ground, heel and toe follow the captured roll.
    const sn = Math.sin(f.yaw),
      cs = Math.cos(f.yaw)
    const slope = f.air ? 0 : Math.atan2(ground(f.x + sn * 0.14, f.z - cs * 0.14) - ground(f.x - sn * 0.08, f.z + cs * 0.08), 0.22)
    turned(q[bone['foot' + s]], f.yaw, f.pitch + slope, 0)
    turned(q[bone['toe' + s]], f.yaw, (f.air ? f.pitch * 0.6 : Math.max(f.pitch, 0)) + slope, 0)
    rig.from('foot' + s, 'toe' + s)
  }
  if (out) {
    out.gunP.copy(gunP)
    out.gunQ.copy(gunQ)
  }
}
const tmp2V = V(),
  tmp3V = V(),
  fingers = V(),
  palmN = V()
function handFrame(out, rig, s, gunQ, along, palm) {
  fingers.copy(along).normalize().applyQuaternion(gunQ)
  palmN.copy(palm).normalize().applyQuaternion(gunQ)
  return frame(out, fingers, palmN).multiply(rig.rest['hand' + s])
}
// Put the palm on `grip` and let the elbow hang where a man's would.
function hold(rig, s, grip, rotation, facing, out, sign) {
  target.copy(rig.rest['palm' + s]).applyQuaternion(rotation).multiplyScalar(-1).add(grip)
  rig.from('clavicle' + s, 'arm' + s)
  const side = s === 'R' ? 1 : -1
  pole.set(Math.cos(facing) * Math.abs(out) * side, -1, Math.sin(facing) * Math.abs(out) * side)
  pole.x -= Math.sin(facing) * 0.25
  pole.z += Math.cos(facing) * 0.25
  limb(rig, s, 'arm', 'fore', 'hand', tmp.copy(rig.p[bone['arm' + s]]), target, pole, rig.arm, rig.fore, sign)
  // A wrist turns only so far from its forearm.
  const h = bone['hand' + s]
  rig.q[h].copy(rotation)
}

// Pose a casualty from the constrained particles in casualty.js.
export function lie(rig, death, u, ground) {
  const { hip, rotation, parts, release } = death
  const { p, q } = rig
  p[0].copy(hip)
  q[0].copy(rotation)
  const loose = ((u.id * 0.618034) % 1) - 0.5
  turned(qa, loose * 0.5 * release, 0.16 * release, loose * 0.3 * release)
  q[2].copy(rotation).multiply(qa)
  q[1].copy(q[0]).slerp(q[2], 0.5)
  rig.from('pelvis', 'spine')
  rig.from('spine', 'chest')
  rig.from('chest', 'neck')
  rig.from('chest', 'pack')
  q[bone.pack].copy(q[2])
  turned(qa, death.head * release, -0.22 * release, death.head * 0.35 * release)
  q[4].copy(q[2]).multiply(qa)
  q[3].copy(q[2]).slerp(q[4], 0.5)
  rig.from('neck', 'head')
  if (death.helmet) {
    p[bone.helmet].copy(death.helmet)
    q[bone.helmet].setFromAxisAngle(Y, -u.yaw).multiply(qa.setFromAxisAngle(Z, death.helmet.w))
  } else {
    rig.from('head', 'helmet')
    q[bone.helmet].copy(q[bone.head])
  }
  for (const s of ['L', 'R']) {
    const side = s === 'R' ? 1 : -1
    q[bone['clavicle' + s]].copy(q[2])
    rig.from('chest', 'clavicle' + s)
    rig.from('clavicle' + s, 'arm' + s)
    const r = (u.id * (side > 0 ? 0.37 : 0.73)) % 1
    // From the rifle to wherever the fall throws the arm.
    spare.set(side * mix(0.02, 0.34 + 0.24 * r, release), mix(0.12, 0.34 * (r - 0.55), release), mix(-0.42, -0.24 + 0.2 * r, release))
    target.copy(spare).applyQuaternion(q[2]).add(p[bone['arm' + s]])
    target.y = Math.max(target.y, ground(target.x, target.z) + 0.05)
    pole.set(side * 0.7, -0.2, 0.6).applyQuaternion(q[2])
    limb(rig, s, 'arm', 'fore', 'hand', tmp.copy(p[bone['arm' + s]]), target, pole, rig.arm, rig.fore, -1)
    q[bone['hand' + s]].copy(q[bone['fore' + s]])
  }
  for (let i = 0; i < 2; i++) {
    const s = i ? 'R' : 'L',
      part = parts[i]
    rig.from('pelvis', 'thigh' + s, target)
    pole.subVectors(part.knee, target).normalize()
    tmp.subVectors(part.foot, target)
    pole.addScaledVector(tmp.normalize(), -pole.dot(tmp)).normalize()
    limb(rig, s, 'thigh', 'calf', 'foot', spare.copy(target), part.foot, pole, rig.thigh, rig.shin, 1)
    q[bone['foot' + s]].copy(part.shoe)
    q[bone['toe' + s]].copy(part.shoe)
    rig.from('foot' + s, 'toe' + s)
  }
}
