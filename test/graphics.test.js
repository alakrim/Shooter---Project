import { cover, field } from '../src/navigation.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { readFile } from 'node:fs/promises'
import { gunGeometry, kit, outfit, soldierGeometry } from '../src/army.js'
import { bone, boneCount, Rig } from '../src/skeleton.js'
import { casting } from '../src/figures.js'
import { weapons, issue } from '../src/arsenal.js'
import { landscape } from '../src/landscape.js'
import { World } from '../src/world.js'
import { advance, create, roles, sight, visible } from '../src/battle.js'
import { height } from '../src/ground.js'
import { basePlan } from '../src/orders.js'

async function binary(name) {
  const b = await readFile(new URL('../src/assets/' + name, import.meta.url))
  const n = b.readUInt32LE(0)
  return { header: JSON.parse(b.subarray(4, 4 + n)), data: b.buffer.slice(b.byteOffset, b.byteOffset + b.length), base: 4 + n }
}
test('each army has three detail levels with bounded cost, valid bones and every piece of kit', async () => {
  for (const side of [0, 1]) {
    const file = await binary('soldier' + side + '.bin')
    assert.deepEqual(file.header.bones, Object.keys(bone))
    const sizes = [0, 1, 2].map((lod) => {
      const g = soldierGeometry(file, lod)
      const { position, normal, tint, bones, weights } = g.attributes
      const seen = new Set()
      let lost = 0
      for (let i = 0; i < position.count; i++) {
        seen.add(position.array[i * 4 + 3])
        if (position.getW(i) === kit.helmet) assert.equal(bones.getX(i), bone.helmet)
        if (position.getW(i) === kit.magazine || position.getW(i) === kit.cartridge) {
          assert.equal(lod, 0)
          assert.equal(bones.getX(i), bone.handR)
        }
        if (position.getW(i) === kit.mask) assert.equal(bones.getX(i), bone.head)
        assert.equal(weights.getZ(i) + weights.getW(i), 0, 'two influences per vertex')
        let sum = 0
        for (let k = 0; k < 4; k++) {
          assert.ok(bones.array[i * 4 + k] < boneCount)
          sum += weights.array[i * 4 + k]
        }
        assert.equal(sum, 255)
        const l = Math.hypot(normal.array[i * 4], normal.array[i * 4 + 1], normal.array[i * 4 + 2])
        lost += +(Math.abs(l - 127) > 2)
      }
      assert.ok(lost < position.count * 0.01, 'normals ' + lost)
      // Helmet, mask and pack survive to the last detail level: they are the
      // silhouette.
      for (const part of ['helmet', 'mask', 'pack']) assert.ok(seen.has(kit[part]), part + ' lod ' + lod)
      if (!lod) for (const [name, bit] of Object.entries(kit)) assert.ok(seen.has(bit), name)
      assert.ok(g.index.array.every((v) => v < position.count))
      assert.equal(tint.count, position.count)
      assert.ok(tint.normalized)
      assert.ok(tint.array.some((v, i) => i % 4 === 3 && v < 150), 'steel')
      assert.ok(tint.array.some((v, i) => i % 4 === 3 && v > 200), 'wool')
      return g.index.count / 3
    })
    assert.ok(sizes[0] < 6000 && sizes[1] < 1900 && sizes[2] < 1100, sizes.join())
  }
})
test('the field uniform keeps a mask and pack across roles and preserves campaign headgear', () => {
  const wears = (mask, part) => Boolean(mask & (1 << kit[part]))
  for (const role of roles.keys()) {
    const soldier = outfit({ role, officer: true })
    for (const part of ['helmet', 'mask', 'pack', 'officer']) assert.ok(wears(soldier, part))
    assert.equal(wears(soldier, 'ammo'), role === 2)
    assert.equal(wears(soldier, 'medic'), role === 4)
    assert.ok(!wears(soldier, 'cap'))
  }
  const recruit = outfit({ helmet: false })
  assert.ok(wears(recruit, 'cap') && !wears(recruit, 'helmet'))
  assert.ok(!wears(outfit({ mask: false }), 'mask'))
})

test('the shoulder camera closes in on a sprint and retains a clear line of aim', () => {
  assert.ok(sight.distance(0, 1) < sight.distance(0))
  assert.ok(sight.eyeHeight(false) + sight.rise(false) - sight.distance(0, 1) * Math.tan(28 * Math.PI / 180) > 0.9)
  for (const [aim, offset, distance] of [[0, 0.49, 1.48], [1, 0.40, 1.09]]) {
    assert.ok(Math.abs(sight.offset(aim) - offset) < 1e-6)
    assert.ok(Math.abs(sight.distance(aim) - distance) < 1e-6)
  }
})

test('the relief map can paint both armies and their rifles from the packaged meshes', async () => {
  const sides = await Promise.all([binary('soldier0.bin'), binary('soldier1.bin')])
  const assets = { sides, guns: await binary('guns.bin') }
  const rigs = sides.map(({ header }) => new Rig(header.joints, header.parents))
  for (const side of [0, 1]) {
    const { position, color } = casting(assets, rigs, { side, role: 1 }).attributes
    assert.ok(position.count > 0 && position.array.every(Number.isFinite))
    assert.equal(color.count, position.count)
    assert.ok(color.array.every(Number.isFinite))
    assert.ok(color.array.some((x, i) => i % 3 === (side ? 0 : 2) && x > 0.6))
  }
})

test('every gun has a model with a grip for the left hand', async () => {
  const file = await binary('guns.bin')
  for (const w of weapons) {
    assert.ok(file.header[w.id], w.id)
    const near = gunGeometry(file, w.id, 0),
      far = gunGeometry(file, w.id, 1)
    assert.ok(far.index.count < near.index.count * 0.5, w.id)
    assert.ok(near.attributes.position.array.some((v) => v), w.id)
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
      const s = create(basePlan(), 17)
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
