import * as T from 'three'
import { create } from './battle.js'
import { height } from './ground.js'
import { basePlan } from './orders.js'

// One gun on its own, turning slowly in front of the wire.
const place = { x: -38, z: 39.5 }
export class Bench {
  constructor(world) {
    this.world = world
    this.time = 0
    this.scene = create(basePlan(5), 3, 5)
    this.scene.units = []
    this.scene.tick = 820
    this.p = new T.Vector3()
    this.q = new T.Quaternion()
    this.turn = new T.Euler()
    this.y = height(place.x, place.z)
    // Left of centre and above the words.
    this.eye = { x: place.x + 0.42, y: this.y + 1.42, z: place.z + 2.8 }
    this.look = { x: place.x + 0.42, y: this.y + 1.2, z: place.z }
  }
  show(index) {
    this.gun = index
  }
  enter() {
    this.world.scale = 1
    this.world.reset()
    this.world.renderTick = this.scene.tick
    this.world.renderer.shadowMap.needsUpdate = true
  }
  resize() {}
  step(dt) {
    this.time += dt
    this.dt = dt
    this.scene.tick += dt * 30
    // Keep the flares and the weather inside a quiet stretch of the night.
    if (this.scene.tick > 2600) this.scene.tick = 820
    return true
  }
  draw() {
    const { time, p, q } = this
    // Side on, a little toward the lamp.
    q.setFromEuler(this.turn.set(0.05, 1.35 + 0.32 * Math.sin(time * 0.35), -0.22, 'YXZ'))
    p.set(0, 0, -0.12).applyQuaternion(q).multiplyScalar(-1)
    p.x += place.x
    p.y += this.y + 1.44
    p.z += place.z + 0.4
    const eye = { x: this.eye.x + Math.sin(time * 0.13) * 0.03, y: this.eye.y + Math.sin(time * 0.21) * 0.008, z: this.eye.z }
    this.world.tableau(this.scene, { eye, look: this.look, fov: 30 }, this.dt, [{ gun: this.gun, p, q }])
  }
}
