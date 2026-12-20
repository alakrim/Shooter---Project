import { cover, field } from '../src/navigation.js'
import { firingLanes } from '../src/recon.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { body, thigh, boot, gun } from '../src/infantry.js'
import { weapons, issue } from '../src/arsenal.js'
import { landscape } from '../src/landscape.js'
import { World } from '../src/world.js'
import { advance, create, plan, roles, sight, visible } from '../src/battle.js'
import { height } from '../src/ground.js'

test('both infantry detail levels carry the right pose capacity and valid arm and cloth weights', () => {
  for (const side of [0, 1]) {
    const distant = body(side)
    assert.equal(distant.attributes.pose.count, 25)
    assert.equal(distant.attributes.motion.count, 25)
    assert.equal(distant.attributes.panel.count, distant.attributes.position.count)
    for (const role of roles.keys()) {
      const near = body(side, role)
      const { position, normal, color, uv, pose, motion, panel } = near.attributes
      assert.equal(pose.count, 5)
      assert.equal(motion.count, pose.count)
      assert.equal(panel.count, position.count)
      assert.ok(panel.normalized)
      for (let channel = 0; channel < 3; channel++)
        assert.ok(panel.array.some((v, i) => i % 3 === channel && v === 255))
      // The pack can bounce independently without dragging any of the head along.
      for (let i = 0; i < panel.count; i++) assert.ok(panel.getX(i) + panel.getY(i) <= 1)
      assert.ok(position.array.every(Number.isFinite))
      assert.ok(uv.array.every((v) => v >= 0 && v <= 1.01))
      assert.ok(uv.array.some((v, i) => i % 2 === 0 && v === 1))
      assert.ok(uv.array.some((v, i) => i % 2 === 1 && v > 0.9))
      assert.equal(normal.count, position.count)
      assert.equal(color.count, position.count)
      // Close soldiers carry their gun as a separate mesh on the same pose.
      const carried = gun(weapons.find((w) => w.id === issue[side][role]))
      assert.ok(
        distant.attributes.position.count < (position.count + carried.attributes.position.count) * 0.2,
      )
    }
  }
  for (const w of weapons) {
    const { position, uv, pose, panel, motion } = gun(w, 8).attributes
    assert.equal(motion.count, pose.count)
    assert.equal(panel.count, position.count)
    assert.ok(position.count > 50, w.id)
    assert.ok(position.array.every(Number.isFinite), w.id)
    assert.ok(
      uv.array.every((v, i) => v === (i % 2 ? 0 : 1)),
      w.id,
    )
    assert.equal(pose.count, 8)
  }
  for (const part of [thigh(0), boot()]) {
    const normal = part.attributes.normal
    assert.ok(normal.normalized)
    const v = new T.Vector3()
    for (let i = 0; i < normal.count; i++)
      assert.ok(Math.abs(v.fromBufferAttribute(normal, i).length() - 1) < 0.01)
  }
})

test('impacts and steps distinguish flooded craters, planks and mud with bounded effects', () => {
  const world = Object.create(World.prototype)
  let surface = 0
  Object.assign(world, {
    cam: { position: new T.Vector3() },
    light: new T.PointLight(),
    field: { reset() {}, surface: () => surface },
    shadow: new T.InstancedMesh(new T.PlaneGeometry(), new T.MeshBasicMaterial(), 8),
    tracks: Array.from({ length: 4 }, () => ({ heel: new T.Matrix4(), toe: new T.Matrix4() })),
    time: { value: 0 },
  })
  world.reset()
  world.shadow.count = 0
  const unit = { x: 0, z: 0, moveYaw: 0, crouch: false, sprinting: false }
  for (let i = 0; i < 20; i++) world.footstep(unit, i)
  world.showTracks()
  assert.equal(world.shadow.count, 8)
  assert.ok(world.shadow.instanceMatrix.array.every(Number.isFinite))
  for (const material of [0, 20, -7]) {
    world.reset()
    surface = material
    world.burst(0, 0)
    assert.equal(
      world.fx.some((f) => f.type === 'spray'),
      surface > 0,
    )
    assert.equal(
      world.fx.some((f) => f.splinter),
      surface < 0,
    )
    assert.equal(world.fx.length, 62)
    world.footstep(unit, 0)
    assert.equal(world.contactCount, surface === 0 ? 1 : 0)
  }
})

test('camera culling preserves breaches and a full shadow refresh restores offscreen tiles', () => {
  const scene = new T.Scene()
  const field = landscape(scene, new T.MeshLambertMaterial())
  assert.ok(field.surface(4.4, 24.2) > 25) // flooded shell hole
  assert.ok(field.surface(0.4, 19.2) < 0) // raised trench board
  assert.equal(field.surface(0, 0), 0) // exposed mud
  // Packed material coordinates must not turn a nail or a seam into
  // water or soil. Both corners of a board stay in the timber range.
  const surfaces = new Set()
  for (const mesh of scene.children) {
    const { position, normal, uv } = mesh.geometry.attributes
    assert.equal(uv.count, position.count)
    assert.ok(uv.normalized)
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i),
        v = uv.getY(i)
      if (v > 0.9) {
        assert.equal(u, 0)
        surfaces.add('water')
      } else if (v > 0.6) {
        assert.ok(u < 0.95)
        surfaces.add('sack')
      } else if (v > 0.2 && u > 0.05) {
        assert.ok(u < 0.95)
        surfaces.add('board')
      } else if (u > 0.95) {
        assert.equal(v, 0)
        assert.ok(normal.getY(i) > 0)
        surfaces.add('soil')
      }
    }
  }
  assert.deepEqual(surfaces, new Set(['soil', 'water', 'board', 'sack']))
  const original = scene.children.map((m) => m.geometry.attributes.color.array.slice())
  const changed = () =>
    scene.children.filter((m, i) => !m.geometry.attributes.color.array.every((v, j) => v === original[i][j]))
  field.scorch(0, 0)
  assert.ok(changed().length > 0 && changed().length < scene.children.length)
  field.reset()
  assert.equal(changed().length, 0)
  const cam = new T.PerspectiveCamera(57, 16 / 9, 0.055, 76)
  cam.position.set(2, 2.4, 28)
  cam.rotation.set(-0.152, 0.18, 0, 'YXZ')
  cam.updateMatrixWorld()
  const barrier = scene.children.find((m) => m.geometry.index).geometry
  const indices = () => barrier.index.array.slice(0, barrier.drawRange.count)
  field.cull(cam, true, [])
  const intact = indices()
  field.cull(cam, true, [0])
  const breached = indices()
  assert.notEqual(intact.length, breached.length)
  field.cull(cam, false, [0])
  assert.ok(scene.children.some((m) => !m.visible))
  assert.ok(indices().length < breached.length)
  const version = barrier.index.version
  field.cull(cam, false, [0])
  assert.equal(barrier.index.version, version)
  field.cull(cam, true, [0])
  assert.ok(scene.children.every((m) => m.visible))
  assert.deepEqual(indices(), breached)
  // The map shares the combat buffers. Returning to the table after a
  // breach must put the barricades back, even on the cheaper overview.
  const mapVertices = (detail) => {
    field.prepareMap(detail)
    assert.deepEqual(indices(), intact)
    return scene.children.reduce((sum, { geometry: g }) => {
      return sum + Math.min(g.drawRange.count, g.index?.count ?? g.attributes.position.count)
    }, 0)
  }
  const wide = mapVertices(false)
  assert.ok(wide > 0 && wide < mapVertices(true))
  field.cull(cam, true, [0])
  assert.deepEqual(indices(), breached)
  field.cull(cam, true, [])
  assert.deepEqual(indices(), intact)
})

test('shots track a target centered in the shoulder camera while standing, crouched or zoomed', () => {
  for (const crouch of [false, true])
    for (const zoom of [false, true]) {
      const s = create(plan(), 17)
      const shooter = s.units[0],
        victim = s.units[25]
      Object.assign(shooter, { x: 0, z: 5, cd: 0 })
      Object.assign(victim, { x: sight.offset(+zoom), z: -3 })
      const y = height(0, 5) + sight.eyeHeight(crouch) + sight.rise(crouch)
      const chest = height(victim.x, victim.z) + sight.eyeHeight(false) - 0.17
      const pitch = Math.atan((chest - y) / 8)
      advance(s, { 0: { x: 0, z: 0, pitch, yaw: 0, zoom, crouch, fire: true } })
      assert.ok(victim.hp < 100)
    }
})

test('survey colors match the center soldier’s range and cover checks after deployment', () => {
  const orders = plan()
  // Start the squad on top of a barricade to exercise collision resolution.
  orders[3] = { x: 23, z: 21 }
  const deployment = create(orders, 3)
  for (const role of [1, 3]) {
    const { cells, columns, rows, origin, range, mist } = firingLanes(orders[role], role)
    const center = deployment.units[role * 5 + 2]
    assert.equal(origin.x, center.x)
    assert.equal(origin.z, center.z)
    assert.equal(range, roles[role].range)
    let blocked = 0,
      clear = 0
    for (let i = 0; i < cells.length; i += 7) {
      const x = (((i % columns) + 0.5) * 168) / columns - 84
      const z = ((Math.floor(i / columns) + 0.5) * field.depth) / rows - field.depth / 2
      const target = { x, z, crouch: false }
      const inReach =
        Math.abs(x) <= 72 && Math.abs(z) <= field.z && Math.hypot(x - center.x, z - center.z) < range
      const expected = inReach && visible(center, target, deployment)
      assert.equal(cells[i], expected ? (Math.hypot(x - center.x, z - center.z) < mist ? 1 : 2) : 0)
      if (inReach) expected ? clear++ : blocked++
    }
    assert.ok(blocked > 0 && clear > 0)
  }
})

test('all flame layers share a bounded batch and empty frames skip the draw', async () => {
  const { combustion } = await import('../src/combustion.js')
  const scene = new T.Scene()
  const fire = combustion(scene, new T.Texture(), { value: 0 })
  fire.begin()
  for (let i = 0; i < 100; i++) fire.add(i, 1, 1, 1, 1, 1, 1)
  fire.finish()
  assert.equal(scene.children.length, 1)
  const mesh = scene.children[0]
  assert.equal(mesh.geometry.instanceCount, 64)
  assert.equal(mesh.geometry.attributes.origin.getX(63), 63)
  fire.begin()
  fire.finish()
  assert.equal(mesh.visible, false)
})

test('breaching each landmark removes its skyline while leaving the others intact', () => {
  const scene = new T.Scene()
  const field = landscape(scene, new T.MeshLambertMaterial())
  const cam = new T.PerspectiveCamera(57, 16 / 9, 0.055, 76)
  cam.updateMatrixWorld()
  const mesh = scene.children.find((m) => m.geometry.index).geometry
  const p = mesh.attributes.position
  const anchors = [
    [-51, 14],
    [51, -14],
    [-5.8, -2.8],
  ]
  function standing(destroyed) {
    field.cull(cam, true, destroyed)
    const result = anchors.map(() => false)
    for (let i = 0; i < mesh.drawRange.count; i++) {
      const n = mesh.index.getX(i)
      if (p.getY(n) < 7.8) continue
      anchors.forEach(([x, z], k) => {
        if (Math.hypot(p.getX(n) - x, p.getZ(n) - z) < 3) result[k] = true
      })
    }
    return result
  }
  assert.deepEqual(standing([]), [true, true, true])
  anchors.forEach(([x, z], k) => {
    const part = cover.find((c) => c.x === x && c.z === z)
    assert.deepEqual(
      standing([part.id]),
      anchors.map((_, j) => j !== k),
    )
  })
})
