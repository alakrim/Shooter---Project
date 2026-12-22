import * as T from 'three'
import { gunGeometry, kit, outfit, soldierGeometry } from './army.js'
import { weapons } from './arsenal.js'
import { boneCount, drive, newMotion, stand } from './skeleton.js'
import { strideLength } from './stride.js'

// Tin soldiers for the relief map. The men who fight are posed once, frozen
// and painted by hand: French blue against German red, the way both staffs
// coloured their maps. Each casting is a single small mesh.
const paint = [
  { cloth: [0.085, 0.3, 0.72], key: (r, g, b) => b > r * 0.96 },
  { cloth: [0.74, 0.06, 0.035], key: (r, g, b) => g > r * 0.93 && r + g + b < 1.6 },
]
const palettes = new Map()
function palette(texture) {
  if (!palettes.has(texture)) {
    const size = 256,
      canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const c = canvas.getContext('2d', { willReadFrequently: true })
    c.drawImage(texture.image, 0, 0, size, size)
    palettes.set(texture, c.getImageData(0, 0, size, size).data)
  }
  return palettes.get(texture)
}
const linear = (v) => (v / 255) ** 2.2

// Stances a commander would recognise at arm's length.
const poses = {
  stand: {},
  aim: { aim: 1 },
  walk: { v: 1.5, phase: 0.6 },
  run: { v: 4.4, phase: 3.9 },
  kneel: { crouch: true, aim: 1 },
}
const roleOf = { 0: 'walk', 1: 'run', 2: 'kneel', 3: 'aim', 4: 'stand' }

const cache = new Map()
export function casting(assets, rigs, { side, role = 0, officer = false, helmet = true, weapon = 3, id = 2, pose, lod = 1 }) {
  pose ??= officer ? 'stand' : side ? 'aim' : roleOf[role]
  const name = [side, role, officer, helmet, weapon, pose, id % 3, lod].join()
  if (cache.has(name)) return cache.get(name)
  const rig = rigs[side],
    p = poses[pose]
  const u = {
    id: 0, x: 0, z: 0, yaw: 0, cycle: p.phase ?? 0, walking: !!p.v, crouch: !!p.crouch, sprinting: false,
    suppression: 0, recoil: 0, load: 0, jam: 0, hp: 100,
  }
  const n = 80,
    dt = 1 / 60,
    v = p.v ?? 0,
    beat = (Math.PI * v * dt) / strideLength(u.crouch, v)
  u.z = v * dt * n
  u.cycle -= beat * n
  const g = newMotion(u),
    out = { gunP: new T.Vector3(), gunQ: new T.Quaternion() }
  const grip = assets.guns.header[weapons[weapon].id]
  for (let i = 0; i < n; i++) {
    u.z -= v * dt
    u.cycle += beat
    g.dt = dt
    drive(g, u, dt, { wantAim: p.aim ?? 0 })
    stand(rig, g, u, { ground: () => 0, gun: grip, time: 2 + i * dt, out })
  }
  const bones = new Float32Array(boneCount * 8)
  rig.write(bones, 0)

  const body = soldierGeometry(assets.sides[side], lod),
    gun = gunGeometry(assets.guns, weapons[weapon].id, 1)
  const mask = outfit({ id, role, officer, helmet }) & ~(1 << kit.scarf)
  const index = body.index.array,
    P = body.attributes.position,
    N = body.attributes.normal,
    U = body.attributes.uv,
    B = body.attributes.bones,
    W = body.attributes.weights
  const pos = [],
    nor = [],
    col = []
  const pixels = palette(assets.colour[side]),
    { cloth, key } = paint[side]
  const q = new T.Quaternion(),
    a = new T.Vector3(),
    b = new T.Vector3(),
    at = new T.Vector3(),
    dir = new T.Vector3(),
    s = 2 / 32767
  function skin(i) {
    at.set(0, 0, 0)
    dir.set(0, 0, 0)
    for (let k = 0; k < 4; k++) {
      const w = W.array[i * 4 + k] / 255
      if (!w) continue
      const o = B.array[i * 4 + k] * 8
      q.set(bones[o], bones[o + 1], bones[o + 2], bones[o + 3])
      a.set(P.array[i * 4] * s, P.array[i * 4 + 1] * s, P.array[i * 4 + 2] * s).applyQuaternion(q)
      at.addScaledVector(a.add(b.set(bones[o + 4], bones[o + 5], bones[o + 6])), w)
      dir.addScaledVector(a.set(N.array[i * 4], N.array[i * 4 + 1], N.array[i * 4 + 2]).applyQuaternion(q), w)
    }
    dir.normalize()
    pos.push(at.x, at.y, at.z)
    nor.push(dir.x, dir.y, dir.z)
    const px = Math.min(255, (U.array[i * 2] / 65535) * 256) | 0,
      py = Math.min(255, (U.array[i * 2 + 1] / 65535) * 256) | 0,
      o = (py * 256 + px) * 4
    let r = linear(pixels[o]),
      gr = linear(pixels[o + 1]),
      bl = linear(pixels[o + 2])
    const lum = r * 0.3 + gr * 0.55 + bl * 0.15
    if (key(r ** 0.45, gr ** 0.45, bl ** 0.45)) {
      const t = Math.min(1.75, (side ? 0.6 : 0.8) + lum * (side ? 7 : 5))
      r = cloth[0] * t
      gr = cloth[1] * t
      bl = cloth[2] * t
    } else {
      // Enamel is brighter than leather and skin.
      r = Math.min(1, r * 2.3)
      gr = Math.min(1, gr * 2.05)
      bl = Math.min(1, bl * 1.9)
    }
    col.push(r, gr, bl)
  }
  for (let i = 0; i < index.length; i += 3) {
    if (!((mask >> P.array[index[i] * 4 + 3]) & 1)) continue
    for (let k = 0; k < 3; k++) skin(index[i + k])
  }
  const GI = gun.index.array,
    GP = gun.attributes.position,
    GN = gun.attributes.normal,
    GT = gun.attributes.tint
  for (const i of GI) {
    // Thicken the barrel a little or it vanishes at this scale.
    a.set(GP.array[i * 4] * s * 1.7, (GP.array[i * 4 + 1] * s - 0.04) * 1.5 + 0.04, GP.array[i * 4 + 2] * s).applyQuaternion(out.gunQ).add(out.gunP)
    pos.push(a.x, a.y, a.z)
    a.set(GN.array[i * 4], GN.array[i * 4 + 1], GN.array[i * 4 + 2]).normalize().applyQuaternion(out.gunQ)
    nor.push(a.x, a.y, a.z)
    col.push(...[0, 1, 2].map((k) => linear(GT.array[i * 4 + k]) * 0.9))
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(col, 3))
  // Centre the casting over its base.
  geo.computeBoundingBox()
  const c = geo.boundingBox
  geo.translate(-(c.min.x + c.max.x) * 0.25, 0, -(u.z + 0) - (pose === 'kneel' ? 0.1 : 0))
  cache.set(name, geo)
  return geo
}
