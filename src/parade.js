import * as T from 'three'
import { outfit } from './army.js'
import { weaponIndex } from './arsenal.js'
import { create } from './battle.js'
import { dutyOf } from './campaign.js'
import { height } from './ground.js'

// Men without a battle around them. The title stands behind a few of them at
// the parapet; the company poses for its photograph behind the lines.
const wall = { x: -9.5, z: 20.3 }
const photo = { x: 6, z: 44.5 }
const standing = (id, x, z, yaw, more = {}) => ({
  id, x, z, yaw, side: 0, hp: 100, maxHp: 100, cycle: 0, walking: false, sprinting: false, crouch: false, suppression: 0,
  recoil: 0, load: 0, jam: 0, target: -1, role: 0, weapon: 1, frag: 1, moveYaw: yaw, death: 0, ready: 0, ...more,
})
export class Parade {
  constructor(world) {
    this.world = world
    this.men = []
    this.eye = new T.Vector3()
    this.look = new T.Vector3()
    this.from = { eye: new T.Vector3(), look: new T.Vector3() }
    this.to = { eye: new T.Vector3(), look: new T.Vector3(), fov: 36 }
    this.fov = 36
    this.time = 0
    this.scene = create(undefined, 3, 5)
    this.scene.units = []
    this.scene.tick = 820
  }
  stage(men) {
    this.men = men
    this.scene.units = men
    this.world.reset()
    this.world.renderTick = this.scene.tick
    this.world.renderer.shadowMap.needsUpdate = true
  }
  aim(eye, look, fov, instant) {
    this.to.eye.set(...eye)
    this.to.look.set(...look)
    this.to.fov = fov
    if (instant) {
      this.eye.copy(this.to.eye)
      this.look.copy(this.to.look)
      this.fov = fov
    }
  }
  // Title: from behind the last man in the trench, looking over the wire.
  watch(c) {
    this.kind = 'watch'
    const faces = (c?.roster ?? []).filter((s) => s.status === 'fit').slice(0, 4)
    const at = [
      [0.5, 2.3, -0.25],
      [-1.35, 1.35, 0.32],
      [-3.4, 0.9, -0.12],
      [2.6, 0.6, 0.1],
    ]
    this.stage(
      at.map(([x, z, yaw], i) =>
        standing(i, wall.x + x, wall.z + z, yaw, {
          weapon: faces[i] ? weaponIndex(faces[i].weapon) : [1, 3, 9, 1][i],
          role: faces[i] ? dutyOf(faces[i]) : [0, 0, 2, 0][i],
          crouch: i === 3,
          ready: 1,
          still: i === 0 ? 0.2 : 1,
        }),
      ),
    )
    const y = height(wall.x, wall.z + 4)
    this.aim([wall.x + 1.55, y + 2.05, wall.z + 4.9], [wall.x - 1.0, y + 1.72, wall.z - 6], 46, true)
  }
  // The company, back row standing, front row kneeling. A man who fell this
  // month leaves his place empty.
  company(roster, gone = 0, instant = true) {
    this.kind = 'company'
    const n = roster.length + Math.min(4, gone),
      front = n > 6 ? Math.floor(n * 0.42) : 0,
      back = n - front
    const place = (i) => {
      const kneel = i >= back,
        row = kneel ? front : back,
        k = kneel ? i - back : i,
        t = k - (row - 1) / 2
      const gap = Math.min(1.02, 13 / row)
      return { x: photo.x + t * gap + (kneel ? 0 : 0.06 * Math.sin(k * 5)), z: photo.z + (kneel ? -1.25 : 0) + 0.05 * t * t * 0.3, kneel, t }
    }
    // Leave the gaps inside the row, where he would have stood.
    const spots = Array.from({ length: n }, (_, i) => place(i))
    const holes = new Set(Array.from({ length: n - roster.length }, (_, i) => Math.floor(((i + 0.6) / (n - roster.length)) * (back - 0.5))))
    const free = spots.filter((_, i) => !holes.has(i))
    this.stage(
      roster.map((s, i) => {
        const p = free[i]
        return standing(i, p.x, p.z, Math.sin(s.id * 7) * 0.16 - p.t * 0.03, {
          ref: s.id,
          weapon: weaponIndex(s.weapon),
          role: dutyOf(s),
          crouch: p.kneel,
          kit: outfit({ id: s.id, role: dutyOf(s), helmet: true, officer: s.officer, mask: false, frags: s.pouch ? 2 : 1 }),
        })
      }),
    )
    this.whole = { width: Math.max(4.5, Math.max(back, front) * Math.min(1.02, 13 / Math.max(back, front)) + 1.4) }
    this.group(instant)
  }
  // A gun on its own, turning slowly in front of the wire.
  gun(index) {
    this.kind = 'gun'
    if (this.men.length) this.stage([])
    this.shown = index
    this.turn = 0
    const y = height(photo.x, photo.z - 6)
    // Left of centre and above the words.
    this.aim([photo.x + 0.42, y + 1.42, photo.z - 3.2], [photo.x + 0.42, y + 1.2, photo.z - 6], 24, true)
    this.bench = { x: photo.x, y: y + 1.44, z: photo.z - 5.6 }
  }
  group(instant = false) {
    const y = height(photo.x, photo.z),
      d = Math.max(5.2, this.whole.width * 0.96)
    // The sheet covers the right third, so the men stand left of centre.
    const shift = this.whole.width * 0.2
    this.aim([photo.x - shift, y + 1.55, photo.z - d], [photo.x - shift, y + 0.95, photo.z], 40, instant)
  }
  face(ref) {
    const u = this.men.find((m) => m.ref === ref)
    if (!u) return
    const y = height(u.x, u.z) - (u.crouch ? 0.55 : 0)
    this.aim([u.x - 0.75, y + 1.62, u.z - 2.45], [u.x - 0.52, y + 1.3, u.z], 34)
  }
  at(px, py) {
    let best = null,
      near = 70
    for (const u of this.men) {
      const p = this.world.project(u.x, height(u.x, u.z) + (u.crouch ? 0.8 : 1.2), u.z)
      if (!p) continue
      const d = Math.hypot(p.x - px, (p.y - py) * 0.6)
      if (d < near) {
        near = d
        best = u
      }
    }
    return best?.ref
  }
  enter() {
    this.world.scale = 1
  }
  resize() {}
  step(dt) {
    this.time += dt
    const k = 1 - Math.exp(-dt * 3.4)
    this.eye.lerp(this.to.eye, k)
    this.look.lerp(this.to.look, k)
    this.fov += (this.to.fov - this.fov) * k
    this.dt = dt
    this.scene.tick += dt * 30
    // Keep the flares and the weather inside a quiet stretch of the night.
    if (this.scene.tick > 2600) this.scene.tick = 820
    return true
  }
  draw() {
    const drift = this.kind === 'watch' ? 0.16 : 0.03
    this.world.tableau(this.scene, {
      eye: { x: this.eye.x + Math.sin(this.time * 0.13) * drift, y: this.eye.y + Math.sin(this.time * 0.21) * drift * 0.25, z: this.eye.z },
      look: this.look,
      fov: this.fov,
    }, this.dt, this.kind === 'gun' ? [this.prop()] : [])
  }
  prop() {
    const p = (this.at0 ??= new T.Vector3()),
      q = (this.q0 ??= new T.Quaternion())
    // Side on, a little toward the lamp.
    q.setFromEuler((this.e0 ??= new T.Euler()).set(0.05, 1.35 + 0.32 * Math.sin(this.time * 0.35), -0.22, 'YXZ'))
    p.set(0, 0, -0.12).applyQuaternion(q).multiplyScalar(-1)
    p.x += this.bench.x
    p.y += this.bench.y
    p.z += this.bench.z
    return { gun: this.shown, p, q }
  }
}
