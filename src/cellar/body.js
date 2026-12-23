import * as T from 'three'
import { near, shut, leaves } from './ground.js'

// A skeleton: recorded motion laid on it, limbs bent to a point, and what is
// left of it when nobody holds it up any more.
const { PI, abs, atan2, floor, hypot, max, min, sqrt } = Math
export const bones = ['pelvis', 'spine', 'chest', 'neck', 'head', 'jaw', 'clavicleL', 'armL', 'foreL', 'handL', 'gripL', 'clavicleR', 'armR', 'foreR', 'handR', 'gripR', 'thighL', 'calfL', 'footL', 'toeL', 'thighR', 'calfR', 'footR', 'toeR']
export const B = Object.fromEntries(bones.map((n, i) => [n, i]))
export const parent = [-1, 0, 1, 2, 3, 4, 2, 6, 7, 8, 9, 2, 11, 12, 13, 14, 0, 16, 17, 18, 0, 20, 21, 22]
const count = bones.length
// Every bone that hangs on a bone, itself included.
const under = bones.map((_, b) => bones.map((_, c) => c).filter((c) => { for (let k = c; k >= 0; k = parent[k]) if (k === b) return true; return false }))
const heads = { spine: 'chest', chest: 'neck', neck: 'head', clavicleL: 'armL', clavicleR: 'armR', armL: 'foreL', armR: 'foreR', foreL: 'handL', foreR: 'handR', handL: 'gripL', handR: 'gripR', thighL: 'calfL', thighR: 'calfR', calfL: 'footL', calfR: 'footR', footL: 'toeL', footR: 'toeR' }

const V = (...a) => new T.Vector3(...a)
const front = V(0, 0, -1),
  rear = V(0, 0, 1)
const v1 = V(), v2 = V(), v3 = V(), v4 = V(), v5 = V(), v6 = V(), n1 = V(), q1 = new T.Quaternion(), q2 = new T.Quaternion(), q3 = new T.Quaternion(), m1 = new T.Matrix4()

export function makeRig(k, head, tracks) {
  const rest = k.rest.map((v) => V(...v))
  const off = rest.map((v, b) => (b ? v.clone().sub(rest[parent[b]]) : v.clone()))
  const end = (b) => {
    const n = bones[b]
    if (heads[n]) return rest[B[heads[n]]]
    if (n === 'head') return V(...k.ends.head)
    if (k.ends[n]) return V(...k.ends[n])
    return null
  }
  const dir = [],
    len = [],
    hinge = [],
    align = []
  for (let b = 0; b < count; b++) {
    const e = end(b)
    const d = e ? e.clone().sub(rest[b]) : V(0, 1, 0)
    len.push(d.length())
    dir.push(d.normalize())
    // The axis a joint bends around: elbows close forwards, knees backwards.
    hinge.push(V().crossVectors(d, b >= B.thighL ? rear : front).normalize())
    const src = head.dirs[bones[b]]
    align.push(src && hypot(...src) > 0.5 && e ? new T.Quaternion().setFromUnitVectors(d, V(...src).normalize()) : new T.Quaternion())
  }
  const leg = len[B.thighL] + len[B.calfL]
  return { rest, off, dir, len, hinge, align, leg, ends: Object.fromEntries(Object.entries(k.ends).map(([n, v]) => [n, V(...v)])), eyes: k.eyes, mouth: V(...k.mouth), back: { L: V(...k.back.L).normalize(), R: V(...k.back.R).normalize() }, floor: {} }
}

const arms = new Set(['clavicleL', 'armL', 'foreL', 'handL', 'clavicleR', 'armR', 'foreR', 'handR'])
export class Pose {
  constructor(rig, motion) {
    this.rig = rig
    this.motion = motion
    const quats = () => Array.from({ length: count }, () => new T.Quaternion()),
      points = () => Array.from({ length: count }, () => V())
    // l, m: turned and placed inside the body's own space. q, p: in the world.
    Object.assign(this, { l: quats(), m: points(), q: quats(), p: points(), old: quats(), from: V(), hips: V(), root: V(), turn: new T.Quaternion(), was: points() })
  }
  // Standing with the arms hanging.
  stand() {
    for (const q of this.l) q.identity()
    this.hips.copy(this.rig.rest[0])
    for (const [s, k] of [['L', 1], ['R', -1]]) this.swing('arm' + s, q1.setFromAxisAngle(rear, 0.62 * k))
  }
  // Turn a bone and everything on it.
  swing(name, by) {
    for (const c of under[B[name]]) this.l[c].premultiply(by)
  }
  lean(name, x = 0, y = 0, z = 0) {
    this.swing(name, q3.setFromEuler(e1.set(x, y, z, 'YXZ')))
  }
  // Lay a clip over what is there. `only`: 'arms', 'rest' or everything.
  play(name, time, weight = 1, only = '', flip = false) {
    const M = this.motion,
      c = M.clips[name],
      n = c.n,
      loop = c.speed > 0
    let f = time * M.hz
    f = loop ? ((f % n) + n) % n : max(0, min(n - 1.001, f))
    const a = floor(f),
      b = loop ? (a + 1) % n : min(n - 1, a + 1),
      k = f - a,
      tr = M.tracks.length
    for (let i = 0; i < tr; i++) {
      const name2 = M.tracks[i]
      if (only && arms.has(name2) !== (only === 'arms')) continue
      const to = flip ? M.other[i] : i
      const bone = B[M.tracks[to]]
      const o = (a * tr + i) * 4,
        w = (b * tr + i) * 4,
        t = c.turns
      const sign = t[o] * t[w] + t[o + 1] * t[w + 1] + t[o + 2] * t[w + 2] + t[o + 3] * t[w + 3] < 0 ? -1 : 1
      q1.set(t[o] * (1 - k) + t[w] * k * sign, t[o + 1] * (1 - k) + t[w + 1] * k * sign, t[o + 2] * (1 - k) + t[w + 2] * k * sign, t[o + 3] * (1 - k) + t[w + 3] * k * sign)
      if (flip) q1.set(q1.x, -q1.y, -q1.z, q1.w)
      q1.normalize().multiply(this.rig.align[bone])
      if (weight >= 1) this.l[bone].copy(q1)
      else blend(this.l[bone], q1, weight)
    }
    // Jaw and fingers go with what they hang on.
    this.l[B.jaw].copy(this.l[B.head])
    this.l[B.gripL].copy(this.l[B.handL])
    this.l[B.gripR].copy(this.l[B.handR])
    if (only !== 'arms') {
      const h = c.hips,
        L = this.rig.leg
      v1.set((h[a * 3] * (1 - k) + h[b * 3] * k) * (flip ? -1 : 1), h[a * 3 + 1] * (1 - k) + h[b * 3 + 1] * k, h[a * 3 + 2] * (1 - k) + h[b * 3 + 2] * k).multiplyScalar(L / 8192)
      v1.y += this.sole(name)
      if (weight >= 1) this.hips.copy(v1)
      else this.hips.lerp(v1, weight)
    }
  }
  // How much to lift a clip so that its lowest foot stands on the floor.
  sole(name) {
    const r = this.rig
    if (r.floor[name] !== undefined) return r.floor[name]
    r.floor[name] = 0
    const keep = this.l.map((q) => q.clone()),
      hips = this.hips.clone(),
      c = this.motion.clips[name]
    let low = []
    for (let f = c.speed > 0 ? 0 : c.n - 8; f < c.n; f += 3) {
      this.play(name, f / this.motion.hz)
      this.fk()
      for (const b of [B.footL, B.toeL, B.footR, B.toeR]) low.push(this.m[b].y - r.rest[b].y)
    }
    low.sort((a, b) => a - b)
    this.l.forEach((q, i) => q.copy(keep[i]))
    this.hips.copy(hips)
    return (r.floor[name] = -low[floor(low.length * 0.06)])
  }
  fk(from = 0) {
    const { l, m, rig } = this
    if (!from) m[0].copy(this.hips)
    for (let b = max(1, from); b < count; b++) m[b].copy(rig.off[b]).applyQuaternion(l[parent[b]]).add(m[parent[b]])
  }
  // Point a bone along `d`, its joint bending around `n`.
  aim(b, d, n) {
    const { dir, hinge } = this.rig
    q1.setFromUnitVectors(dir[b], d)
    v6.copy(hinge[b]).applyQuaternion(q1)
    const angle = atan2(n1.crossVectors(v6, n).dot(d), v6.dot(n))
    this.l[b].setFromAxisAngle(d, angle).multiply(q1)
  }
  // Bend an arm or a leg so that the hand or the foot is at `to`. `pole`: the
  // side the elbow or the knee points to; without it, where it is now.
  bend(limb, to, weight = 1, pole = null) {
    const { l, m, rig } = this,
      s = limb.at(-1),
      leg = limb[0] === 'l'
    const up = B[(leg ? 'thigh' : 'arm') + s],
      low = B[(leg ? 'calf' : 'fore') + s],
      tip = B[(leg ? 'foot' : 'hand') + s],
      last = B[(leg ? 'toe' : 'grip') + s]
    const a = rig.len[up],
      b = rig.len[low],
      A = m[up]
    v1.copy(m[tip]).lerp(to, weight).sub(A)
    const D = max(abs(a - b) + 0.02, min((a + b) * 0.995, v1.length()))
    v1.normalize()
    v2.copy(m[low]).sub(A).normalize()
    if (pole) v2.lerp(v3.copy(pole).normalize(), weight)
    v2.addScaledVector(v1, -v2.dot(v1))
    if (v2.lengthSq() < 1e-6) v2.set(0, leg ? 0 : -1, leg ? -1 : 0).addScaledVector(v1, leg ? v1.z : v1.y)
    v2.normalize()
    const x = (a * a - b * b + D * D) / (2 * D),
      y = sqrt(max(0, a * a - x * x))
    const dir1 = v3.copy(v1).multiplyScalar(x).addScaledVector(v2, y)
    const dir2 = v4.copy(v1).multiplyScalar(D).sub(dir1)
    const n = v5.crossVectors(v2, v1).normalize()
    q2.copy(l[low]).invert().multiply(l[tip])
    q3.copy(l[tip]).invert().multiply(l[last])
    m[low].copy(A).add(dir1)
    m[tip].copy(m[low]).add(dir2)
    this.aim(up, dir1.normalize(), n)
    this.aim(low, dir2.normalize(), n)
    l[tip].copy(l[low]).multiply(q2)
    l[last].copy(l[tip]).multiply(q3)
    m[last].copy(rig.off[last]).applyQuaternion(l[tip]).add(m[tip])
  }
  // Lay a hand flat: fingers along `d`, back of the hand to `up`.
  palm(s, d, up, weight = 1) {
    const b = B['hand' + s],
      { dir, back } = this.rig
    q1.setFromUnitVectors(dir[b], v1.copy(d).normalize())
    v2.copy(back[s]).applyQuaternion(q1)
    q1.premultiply(q2.setFromAxisAngle(v1, atan2(v3.crossVectors(v2, up).dot(v1), v2.dot(up))))
    this.turnTip(b, B['grip' + s], q1, weight)
  }
  // A foot with its sole on the floor, toes along `d`.
  foot(s, d, up, weight = 1) {
    const b = B['foot' + s],
      { dir } = this.rig
    q1.setFromUnitVectors(v2.set(0, 0, -1), v1.copy(d).normalize())
    v2.set(0, 1, 0).applyQuaternion(q1)
    q1.premultiply(q2.setFromAxisAngle(v1, atan2(v3.crossVectors(v2, up).dot(v1), v2.dot(up))))
    this.turnTip(b, B['toe' + s], q1, weight)
    void dir
  }
  turnTip(b, last, q, weight) {
    const { l, m, rig } = this
    q3.copy(l[b]).invert().multiply(l[last])
    if (weight >= 1) l[b].copy(q)
    else l[b].slerp(q, weight)
    l[last].copy(l[b]).multiply(q3)
    m[last].copy(rig.off[last]).applyQuaternion(l[b]).add(m[b])
  }
  // Remember this pose, to come out of it softly.
  keep() {
    this.l.forEach((q, i) => this.old[i].copy(q))
    this.from.copy(this.hips)
  }
  ease(k) {
    for (let b = 0; b < count; b++) blend(this.l[b], this.old[b], k)
    this.hips.lerp(this.from, k)
  }
  // Out into the world.
  settle() {
    for (let b = 0; b < count; b++) {
      this.was[b].copy(this.p[b])
      this.q[b].copy(this.turn).multiply(this.l[b])
      this.p[b].copy(this.m[b]).applyQuaternion(this.turn).add(this.root)
    }
  }
  // Four texels a bone. `lost`: bones that shrink into the joint they hung on.
  write(out, lost = 0) {
    const { rest } = this.rig
    for (let b = 0; b < count; b++) {
      const o = b * 16,
        cut = lost && cutAt[b] >= 0 && lost & (1 << cutBit[b])
      if (cut) {
        const p = this.p[cutAt[b]]
        out.fill(0, o, o + 12)
        out[o + 12] = p.x
        out[o + 13] = p.y
        out[o + 14] = p.z
        out[o + 15] = 1
        continue
      }
      m1.makeRotationFromQuaternion(this.q[b])
      v1.copy(rest[b]).applyMatrix4(m1)
      m1.setPosition(this.p[b].x - v1.x, this.p[b].y - v1.y, this.p[b].z - v1.z)
      m1.toArray(out, o)
    }
  }
  // A point on the body as it is now, back to where it is at rest.
  home(b, point, out) {
    return out.copy(point).sub(this.p[b]).applyQuaternion(q1.copy(this.q[b]).invert()).add(this.rig.rest[b])
  }
}
const e1 = new T.Euler()
function blend(a, b, k) {
  const s = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0 ? -k : k,
    j = 1 - k
  a.set(a.x * j + b.x * s, a.y * j + b.y * s, a.z * j + b.z * s, a.w * j + b.w * s).normalize()
}
// Where a lost piece ends, and which bit says it is lost (see `part` in sim).
const cutAt = new Array(count).fill(-1),
  cutBit = new Array(count).fill(0)
export const pieces = { head: ['head', 'jaw'], armL: ['foreL', 'handL', 'gripL'], armR: ['foreR', 'handR', 'gripR'], legL: ['calfL', 'footL', 'toeL'], legR: ['calfR', 'footR', 'toeR'] }
Object.values(pieces).forEach((names, bit) => {
  for (const n of names) {
    cutAt[B[n]] = B[names[0]]
    cutBit[B[n]] = bit
  }
})

// --- falling ------------------------------------------------------------------
// Seventeen points on rods. Enough for a body that only has to come to rest.
const points = ['pelvis', 'neck', 'top', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'calfL', 'footL', 'thighR', 'calfR', 'footR', 'toeL', 'toeR']
const I = Object.fromEntries(points.map((n, i) => [n, i]))
const thickness = [0.11, 0.075, 0.075, 0.075, 0.045, 0.035, 0.075, 0.045, 0.035, 0.1, 0.06, 0.05, 0.1, 0.06, 0.05, 0.03, 0.03]
const rods = [
  ['armL', 'armR', 1, 1], ['thighL', 'thighR', 1, 1], ['pelvis', 'thighL', 1, 1], ['pelvis', 'thighR', 1, 1], ['neck', 'armL', 1, 1], ['neck', 'armR', 1, 1], ['pelvis', 'neck', 0.84, 1.01],
  ['armL', 'thighL', 0.76, 1.06], ['armR', 'thighR', 0.76, 1.06], ['armL', 'thighR', 0.8, 1.05], ['armR', 'thighL', 0.8, 1.05],
  ['neck', 'top', 1, 1], ['top', 'armL', 0.72, 1.2], ['top', 'armR', 0.72, 1.2], ['top', 'pelvis', 0.86, 1.04],
  ['armL', 'foreL', 1, 1], ['foreL', 'handL', 1, 1], ['armL', 'handL', 0.42, 1], ['armR', 'foreR', 1, 1], ['foreR', 'handR', 1, 1], ['armR', 'handR', 0.42, 1],
  ['foreL', 'thighL', 0.5, 9], ['foreR', 'thighR', 0.5, 9], ['foreL', 'armR', 0.62, 9], ['foreR', 'armL', 0.62, 9],
  ['thighL', 'calfL', 1, 1], ['calfL', 'footL', 1, 1], ['thighL', 'footL', 0.42, 1], ['thighR', 'calfR', 1, 1], ['calfR', 'footR', 1, 1], ['thighR', 'footR', 0.42, 1],
  ['calfL', 'calfR', 0.55, 9], ['footL', 'footR', 0.5, 9], ['calfL', 'armL', 0.42, 9], ['calfR', 'armR', 0.42, 9],
  ['footL', 'toeL', 1, 1], ['footR', 'toeR', 1, 1], ['calfL', 'toeL', 0.9, 1.12], ['calfR', 'toeR', 0.9, 1.12],
].map(([a, b, lo, hi]) => [I[a], I[b], lo, hi])

export class Fall {
  // `push`: speed of the whole body; `kick(i, name)`: more for one point.
  constructor(pose, dt, push, hit = null) {
    this.pose = pose
    const r = pose.rig
    const rest = points.map((n) => (n === 'top' ? r.ends.head : r.rest[B[n]]))
    this.rods = rods.map(([a, b, lo, hi]) => {
      const l = rest[a].distanceTo(rest[b])
      return [a, b, l * lo, l * hi]
    })
    this.a = points.map((n) => (n === 'top' ? this.topOf(pose, pose.p, pose.q, V()) : pose.p[B[n]].clone()))
    const k = 1 / 60 / max(1 / 240, dt)
    this.b = this.a.map((p, i) => {
      const n = points[i]
      const w = n === 'top' ? pose.was[B.head] : pose.was[B[n]]
      const now = n === 'top' ? pose.p[B.head] : pose.p[B[n]]
      const own = v1.copy(now).sub(w).multiplyScalar(k)
      if (own.lengthSq() > 0.01) own.setLength(0.1)
      return p.clone().sub(own).addScaledVector(push, -1 / 60)
    })
    if (hit) for (const [n, dx, dy, dz] of hit) this.b[I[n]].add(v1.set(dx, dy, dz).multiplyScalar(-1 / 60))
    // How each bone sat on the one before it. A dead wrist hangs open.
    this.own = pose.q.map((q, b) => (b ? pose.q[parent[b]].clone().invert().multiply(q) : null))
    for (const n of ['handL', 'handR', 'clavicleL', 'clavicleR']) this.own[B[n]].slerp(new T.Quaternion(), 0.6)
    this.t = 0
    this.rest = 0
    this.over = false
    this.late = 0
  }
  topOf(pose, p, q, out) {
    return out.copy(pose.rig.ends.head).sub(pose.rig.rest[B.head]).applyQuaternion(q[B.head]).add(p[B.head])
  }
  step(dt, doors) {
    if (this.over) return
    this.late += min(dt, 0.05)
    while (this.late >= 1 / 60) {
      this.late -= 1 / 60
      this.once(doors)
    }
    this.solve()
  }
  once(doors) {
    const { a, b } = this
    this.t += 1 / 60
    let moved = 0
    for (let i = 0; i < a.length; i++) {
      const p = a[i],
        w = b[i]
      const vx = (p.x - w.x) * 0.992,
        vy = (p.y - w.y) * 0.996 - 9.8 / 3600,
        vz = (p.z - w.z) * 0.992
      w.copy(p)
      p.x += vx
      p.y += vy
      p.z += vz
      moved = max(moved, abs(vx) + abs(vy + 9.8 / 3600) + abs(vz))
    }
    const boxes = new Set([...near(a[0].x, a[0].z), ...near(a[1].x, a[1].z), ...near(a[11].x, a[11].z)])
    if (doors) leaves.forEach((l, k) => shut(doors[k]) && abs((l.x0 + l.x1) / 2 - a[0].x) < 2 && abs((l.z0 + l.z1) / 2 - a[0].z) < 2 && boxes.add(l))
    for (let round = 0; round < 7; round++) {
      for (const [i, j, lo, hi] of this.rods) {
        const p = a[i],
          q = a[j]
        const dx = q.x - p.x,
          dy = q.y - p.y,
          dz = q.z - p.z,
          l = hypot(dx, dy, dz) || 1e-6
        const want = l < lo ? lo : l > hi ? hi : l
        if (want === l) continue
        const k = ((l - want) / l) * 0.5
        p.x += dx * k
        p.y += dy * k
        p.z += dz * k
        q.x -= dx * k
        q.y -= dy * k
        q.z -= dz * k
      }
      // Knees do not fold forwards, elbows not backwards.
      v1.copy(a[I.thighR]).sub(a[I.thighL])
      v2.copy(a[I.neck]).sub(a[I.pelvis])
      const f = v3.crossVectors(v1, v2).normalize().negate()
      for (const s of 'LR') {
        this.fold(I['thigh' + s], I['calf' + s], I['foot' + s], f, 0.012)
        this.fold(I['arm' + s], I['fore' + s], I['hand' + s], v4.copy(f).negate(), 0.006)
      }
      for (let i = 0; i < a.length; i++) {
        const p = a[i],
          r = thickness[i]
        if (p.y < r) {
          p.y = r
          this.rub(i, 0.35)
        }
        for (const x of boxes) {
          if (x.base > 1.4) continue
          const top = x.base + x.h
          if (p.x < x.x0 - r || p.x > x.x1 + r || p.z < x.z0 - r || p.z > x.z1 + r || p.y > top + r || p.y < x.base) continue
          const out = [p.x - x.x0 + r, x.x1 + r - p.x, p.z - x.z0 + r, x.z1 + r - p.z, x.h > 1.3 ? 9 : top + r - p.y],
            k = out.indexOf(min(...out))
          if (k === 0) p.x = x.x0 - r
          if (k === 1) p.x = x.x1 + r
          if (k === 2) p.z = x.z0 - r
          if (k === 3) p.z = x.z1 + r
          if (k === 4) p.y = top + r
          this.rub(i, 0.3)
        }
      }
    }
    this.rest = moved < 0.0022 ? this.rest + 1 : 0
    if (this.rest > 20 || this.t > 6) this.over = true
  }
  fold(i, j, k, f, least) {
    const { a } = this
    const p = a[i],
      q = a[j],
      r = a[k]
    const off = (q.x - (p.x + r.x) / 2) * f.x + (q.y - (p.y + r.y) / 2) * f.y + (q.z - (p.z + r.z) / 2) * f.z
    if (off >= least) return
    const g = (least - off) * 0.4
    q.addScaledVector(f, g)
    p.addScaledVector(f, -g / 2)
    r.addScaledVector(f, -g / 2)
  }
  rub(i, k) {
    const p = this.a[i],
      w = this.b[i]
    w.x += (p.x - w.x) * k
    w.z += (p.z - w.z) * k
    w.y += (p.y - w.y) * 0.75
  }
  // From points back to bones.
  solve() {
    const { a, pose } = this,
      { q, p, rig } = pose,
      { rest } = rig
    const frame = (out, x, y, x0, y0) => {
      m1.makeBasis(v4.copy(x).addScaledVector(y, -x.dot(y) / y.lengthSq()).normalize(), v5.copy(y).normalize(), v6.crossVectors(v4, v5))
      out.setFromRotationMatrix(m1)
      m1.makeBasis(v4.copy(x0).addScaledVector(y0, -x0.dot(y0) / y0.lengthSq()).normalize(), v5.copy(y0).normalize(), v6.crossVectors(v4, v5))
      out.multiply(q1.setFromRotationMatrix(m1).invert())
    }
    v2.copy(a[I.neck]).sub(a[I.pelvis])
    const y0 = n1.copy(rest[B.neck]).sub(rest[0])
    frame(q[0], v1.copy(a[I.thighR]).sub(a[I.thighL]), v2, v3.copy(rest[B.thighR]).sub(rest[B.thighL]), y0)
    frame(q[B.chest], v1.copy(a[I.armR]).sub(a[I.armL]), v2, v3.copy(rest[B.armR]).sub(rest[B.armL]), y0)
    q[B.spine].copy(q[0]).slerp(q[B.chest], 0.5)
    p[0].copy(a[I.pelvis])
    const place = (b) => p[b].copy(rig.off[b]).applyQuaternion(q[parent[b]]).add(p[parent[b]])
    const point = (b, d) => {
      const at = v2.copy(rig.dir[b]).applyQuaternion(q[b])
      q[b].premultiply(q1.setFromUnitVectors(at, d.normalize()))
    }
    place(B.spine)
    place(B.chest)
    place(B.neck)
    // The chest line may end beside the neck point; the rest hangs on it.
    const to = v1.copy(a[I.top]).sub(a[I.neck]).normalize()
    q[B.neck].slerp(q[B.chest], 0.3)
    point(B.neck, v3.copy(to))
    place(B.head)
    point(B.head, v3.copy(a[I.top]).sub(p[B.head]))
    q[B.jaw].copy(q[B.head])
    place(B.jaw)
    for (const s of 'LR') {
      for (const [b, i, j] of [['clavicle' + s, null, 'arm' + s], ['arm' + s, 'arm' + s, 'fore' + s], ['fore' + s, 'fore' + s, 'hand' + s], ['thigh' + s, 'thigh' + s, 'calf' + s], ['calf' + s, 'calf' + s, 'foot' + s], ['foot' + s, 'foot' + s, 'toe' + s]]) {
        const k = B[b]
        place(k)
        q[k].copy(q[parent[k]]).multiply(this.own[k])
        if (i !== null) point(k, v3.copy(a[I[j]]).sub(a[I[i]]))
      }
      const h = B['hand' + s],
        g = B['grip' + s],
        t = B['toe' + s]
      q[h].copy(q[B['fore' + s]]).multiply(this.own[h])
      place(h)
      q[g].copy(q[h])
      place(g)
      place(t)
      q[t].copy(q[B['foot' + s]])
    }
  }
}
export { V, PI }
