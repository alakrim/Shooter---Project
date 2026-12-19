import * as T from 'three'
import { random, cover, objectives } from './battle.js'
import { height, craters } from './ground.js'

const up = new T.Vector3(0, 1, 0)
const cube = new T.BoxGeometry().toNonIndexed(),
  stone = new T.DodecahedronGeometry(1),
  shard = new T.IcosahedronGeometry(1)
const shapes = new Map()
function tube(n, taper) {
  const key = n + ':' + taper
  if (!shapes.has(key)) shapes.set(key, new T.CylinderGeometry(taper, 1, 1, n).toNonIndexed())
  return shapes.get(key)
}
// Bake repeated primitives into one flat-shaded buffer per model or terrain tile.
class Model {
  p = []
  c = []
  matrix = new T.Matrix4()
  v = new T.Vector3()
  color = new T.Color()
  add(shape, x, y, z, w, h, d, color, rx = 0, ry = 0, rz = 0) {
    const q = rx.isQuaternion ? rx : new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz))
    this.matrix.compose(new T.Vector3(x, y, z), q, new T.Vector3(w, h, d))
    this.color.set(color)
    const a = shape.attributes.position
    for (let i = 0; i < a.count; i++) {
      const v = this.v.fromBufferAttribute(a, i).applyMatrix4(this.matrix)
      this.p.push(v.x, v.y, v.z)
      this.c.push(this.color.r, this.color.g, this.color.b)
    }
  }
  box(...args) {
    this.add(cube, ...args)
  }
  bar(x, y, z, x2, y2, z2, w, color, taper = 1, n = 5) {
    const dir = new T.Vector3(x2 - x, y2 - y, z2 - z),
      len = dir.length()
    this.add(
      tube(n, taper),
      (x + x2) / 2,
      (y + y2) / 2,
      (z + z2) / 2,
      w,
      len,
      w,
      color,
      new T.Quaternion().setFromUnitVectors(up, dir.normalize()),
    )
  }
  finish() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3))
    g.computeVertexNormals()
    return g
  }
}
const leather = 0x493324,
  steel = 0x272d2e,
  hide = 0x745133,
  canvas = 0x817352
export function body(side, role = -1) {
  const detail = role >= 0
  const m = new Model(),
    coat = side ? 0x786146 : 0x425969,
    seam = side ? 0x514535 : 0x2d3e4a
  const helm = side ? 0x554634 : 0x344653,
    skin = 0xae7753
  // Local origin is the hip.
  m.add(tube(8, 0.8), 0, -0.045, 0, 0.32, 0.38, 0.24, coat, 0.07)
  m.add(tube(8, 1.22), 0, 0.29, -0.045, 0.24, 0.55, 0.17, coat, -0.15)
  m.add(tube(8, 1), 0, 0.09, -0.016, 0.266, 0.093, 0.198, leather)
  m.add(tube(7, 1), 0, 0.55, -0.11, 0.185, 0.15, 0.16, seam)
  m.add(tube(7, 1.14), 0, 0.7, -0.128, 0.128, 0.245, 0.144, skin)
  m.add(tube(9, 0.93), 0, 0.86, -0.11, 0.19, 0.15, 0.208, helm)
  m.add(tube(9, 0.64), 0, 0.955, -0.11, 0.176, 0.062, 0.197, helm)
  m.add(tube(9, 0.84), 0, 0.791, -0.105, 0.223, 0.058, 0.245, helm, -0.07)
  m.box(0, 0.633, -0.235, 0.15, 0.092, 0.085, leather)
  m.box(0, 0.691, -0.02, 0.205, 0.168, 0.115, 0x382e27)
  for (const s of [-1, 1]) {
    m.box(s * 0.157, 0.185, -0.211, 0.126, 0.138, 0.074, hide, 0, -s * 0.38)
    m.box(s * 0.159, 0.327, -0.216, 0.066, 0.45, 0.033, leather, -0.12, 0, -s * 0.15)
    m.box(s * 0.305, 0.12, 0.02, 0.104, 0.18, 0.18, canvas)
    if (detail) {
      m.box(s * 0.127, 0.694, -0.181, 0.026, 0.188, 0.035, leather, 0.25)
      m.box(s * 0.17, 0.357, -0.243, 0.07, 0.045, 0.02, canvas)
      m.box(s * 0.066, 0.725, -0.267, 0.083, 0.05, 0.024, seam)
      m.box(s * 0.244, -0.073, 0.08, 0.019, 0.245, 0.02, seam, 0.07)
    }
  }
  m.box(0, 0.32, 0.203, 0.434, 0.47, 0.23, canvas, -0.12)
  m.box(0, 0.4, 0.32, 0.455, 0.165, 0.075, 0x958565, -0.11)
  m.bar(-0.268, 0.576, 0.197, 0.268, 0.576, 0.197, 0.097, 0x948469, 1, 8)
  for (const s of [-1, 1]) {
    m.box(s * 0.14, 0.346, 0.349, 0.046, 0.452, 0.03, leather, -0.1)
    if (detail) {
      m.box(s * 0.14, 0.305, 0.377, 0.058, 0.061, 0.019, 0xb0986c)
      m.bar(s * 0.14 - 0.026, 0.576, 0.197, s * 0.14 + 0.026, 0.576, 0.197, 0.103, leather, 1, 8)
    }
  }
  // Arms, stock, receiver, barrel and foresight.
  m.bar(0.235, 0.46, -0.105, 0.417, 0.235, -0.18, 0.117, coat, 0.86)
  m.bar(0.417, 0.235, -0.18, 0.24, 0.465, -0.427, 0.093, coat, 0.75)
  m.bar(-0.235, 0.46, -0.1, -0.194, 0.229, -0.397, 0.116, coat, 0.85)
  m.bar(-0.194, 0.229, -0.397, 0.169, 0.48, -0.729, 0.09, coat, 0.7)
  m.bar(-0.263, 0.396, -0.19, -0.252, 0.35, -0.25, 0.121, side ? 0xb1422d : 0x519dbd)
  m.box(0.219, 0.491, -0.439, 0.092, 0.115, 0.107, hide)
  m.box(0.18, 0.485, -0.738, 0.094, 0.1, 0.132, hide)
  m.box(0.223, 0.532, -0.332, 0.079, 0.13, 0.442, hide, 0.125, -0.07)
  m.box(0.199, 0.548, -0.727, 0.069, 0.083, 0.626, 0x704128, 0, 0.035)
  m.bar(0.206, 0.596, -0.412, 0.176, 0.596, -1.34, 0.021, steel)
  m.box(0.205, 0.592, -0.492, 0.084, 0.085, 0.244, steel)
  m.box(0.214, 0.468, -0.565, 0.058, 0.125, 0.1, steel)
  if (detail) {
    m.box(0.176, 0.618, -1.276, 0.019, 0.066, 0.026, steel)
    m.bar(0.254, 0.596, -0.446, 0.307, 0.556, -0.447, 0.014, steel)
    m.box(0.188, 0.562, -0.98, 0.079, 0.103, 0.059, steel)
    m.box(0.205, 0.65, -0.475, 0.045, 0.054, 0.04, steel)
  }
  // Distinct silhouettes and pack markings at close range.
  if (role === 4) {
    m.box(0, 0.35, 0.383, 0.18, 0.18, 0.018, 0xf5ebca)
    m.box(0, 0.35, 0.397, 0.044, 0.14, 0.012, 0x378476)
    m.box(0, 0.35, 0.398, 0.14, 0.044, 0.012, 0x378476)
  } else if (role === 3) {
    m.bar(0.21, 0.663, -0.448, 0.2, 0.663, -0.79, 0.042, steel, 1, 7)
    m.bar(0.255, 0.18, 0.235, 0.255, 0.73, 0.15, 0.06, 0x494639, 1, 6)
  } else if (role === 2) {
    m.box(0.19, 0.438, -0.62, 0.153, 0.245, 0.18, 0x484944)
    for (let i = 0; i < 8; i++) m.box((i - 3.5) * 0.045, 0.209, 0.37, 0.036, 0.13, 0.033, 0xb99554, -0.2)
    m.bar(0.175, 0.596, -0.78, 0.175, 0.596, -1.34, 0.044, steel)
  } else if (role === 1) {
    m.bar(0.2, 0.48, -0.68, 0.22, 0.48, -0.68, 0.119, steel, 1, 10)
    m.box(0, 0.495, 0.357, 0.182, 0.026, 0.014, 0xd1ae73)
  }
  return m.finish()
}
export function thigh(side) {
  const m = new Model()
  m.bar(0, -0.02, 0, 0, -0.465, 0, 0.13, side ? 0x524738 : 0x364957, 0.84, 7)
  return m.finish()
}
export function boot() {
  const m = new Model()
  m.bar(0, 0.05, 0, 0, -0.34, 0.015, 0.111, leather, 0.71, 6)
  m.box(0, -0.35, -0.055, 0.173, 0.16, 0.306, 0x302725)
  m.box(0, -0.427, -0.055, 0.18, 0.036, 0.316, 0x211c1a)
  return m.finish()
}
export function landscape(scene, material) {
  const r = random(281),
    pick = (a) => a[Math.floor(r() * a.length)]
  const wood = [0x554131, 0x80634c, 0x685340, 0x766553],
    rock = [0x645e54, 0x565450, 0x3f3c39, 0x736a5a]
  const tiles = new Map()
  function tile(x, z) {
    const key = Math.floor(x / 24) + ',' + Math.floor(z / 24)
    if (!tiles.has(key)) tiles.set(key, new Model())
    return tiles.get(key)
  }
  const tone = new T.Color()
  function vertex(x, z) {
    const y = height(x, z)
    return [x, y, z]
  }
  for (let i = -76; i < 76; i++)
    for (let j = -56; j < 56; j++) {
      const x = i * 1.1,
        z = j * 1.1,
        m = tile(x, z)
      const a = vertex(x, z),
        b = vertex(x + 1.1, z),
        c = vertex(x, z + 1.1),
        d = vertex(x + 1.1, z + 1.1)
      const road = Math.abs(Math.abs(z) - Math.abs(0.61 * x)) < 2.8
      for (const tri of [
        [a, c, b],
        [b, c, d],
      ]) {
        const shade = (0.74 + r() * 0.29 + 0.08 * Math.cos(x + z * 0.4)) * (a[1] < -0.28 ? 0.68 : 1)
        tone
          .set(road ? 0x796450 : Math.sin(x * 0.31) * Math.sin(z * 0.47) > 0.38 ? 0x575443 : 0x605347)
          .multiplyScalar(shade)
        for (const v of tri) {
          m.p.push(...v)
          m.c.push(tone.r, tone.g, tone.b)
        }
      }
    }
  for (const c of craters) {
    tile(c.x, c.z).add(
      tube(10, 1),
      c.x,
      height(c.x, c.z) + 0.37,
      c.z,
      c.r * 0.28,
      0.018,
      c.r * 0.25,
      0x687a80,
    )
  }
  for (let i = 0; i < 3200; i++) {
    const x = r() * 128 - 64,
      z = r() * 94 - 47,
      y = height(x, z),
      m = tile(x, z)
    const size = 0.04 + r() ** 4 * 0.25
    if (i % 11 === 0) m.box(x, y + 0.045, z, 0.115, 0.08, 0.5 + r() * 1.7, pick(wood), r() * 0.23, r() * 6)
    else m.add(shard, x, y + 0.015, z, size, size * 0.71, size * 1.28, pick(rock), r(), r())
  }
  // Timber trench revetments, duckboards, stakes and broken wire.
  for (const s of [-1, 1]) {
    for (let i = -49; i <= 49; i++) {
      const z = s * (19 + Math.sin(i * 0.5)),
        m = tile(i, z)
      for (const j of [0, 0.5]) {
        const x = i + j,
          zc = s * (19 + Math.sin(x * 0.5))
        m.box(
          x,
          height(x, zc) + 0.111,
          zc,
          0.45,
          0.106,
          1.95,
          pick(wood),
          0,
          r() * 0.12 - 0.06,
          r() * 0.14 - 0.07,
        )
      }
      if (i % 9 !== 0) {
        const zc = z + s * 1.55,
          y = height(i, zc)
        for (let l = 0; l < 4; l++)
          m.box(i, y + l * 0.23 - 0.29, zc, 1.07, 0.22, 0.11, pick(wood), 0, -s * Math.cos(i * 0.5) * 0.44)
        m.box(i, y + 0.06, zc - s * 0.16, 0.13, 1.25, 0.15, pick(wood), 0, 0, r() * 0.12)
      }
    }
    for (const x0 of [-49, -27, 8, 38]) {
      for (let j = 0; j < 90; j++) {
        const x = x0 + j * 0.09,
          z = s * (10 + Math.sin(j * 0.68) * 0.38),
          y = height(x, z)
        const m = tile(x, z)
        if (j % 30 === 0) m.box(x, y + 0.56, z, 0.108, 1.4, 0.11, pick(wood), 0, 0, 0.18)
        const z2 = s * (10 + Math.sin((j + 1) * 0.68) * 0.38)
        m.bar(
          x,
          y + 0.51 + Math.cos(j * 0.68) * 0.42,
          z,
          x + 0.09,
          height(x + 0.09, z2) + 0.51 + Math.cos((j + 1) * 0.68) * 0.42,
          z2,
          0.018,
          steel,
          1,
          3,
        )
      }
    }
  }
  // One index buffer for both intact barricades and the rubble beneath them.
  // Only rewrite draw indices after a breach, never rebuild the terrain.
  const barriers = new Model(),
    ranges = []
  const debris = random(926)
  for (const c of cover) {
    const start = barriers.p.length / 3
    const m = barriers,
      y = height(c.x, c.z)
    const bag = c.kind === 'bags',
      n = bag ? 8 : Math.ceil(c.w / 1.35),
      rows = bag ? 4 : Math.ceil(c.h / 0.48)
    for (let i = 0; i < n; i++)
      for (let j = -2; j < rows; j++) {
        const w = c.w / n,
          x = c.x - c.w * 0.5 + (i + 0.5) * w + (j % 2) * 0.1
        const color = bag ? pick([0x8b7b5c, 0x71664f, 0x9a8b6a]) : pick(rock)
        const mid = y + ((j + 0.5) * c.h) / rows
        if (bag) m.add(stone, x, mid, c.z, w * 0.66, 0.194, 0.555, color, 0, r() * 0.18, 0)
        else m.box(x, mid, c.z, w - 0.02, c.h / rows - 0.012, c.d, color, 0, 0.06 * r(), r() * 0.05)
      }
    const rubble = barriers.p.length / 3
    for (let i = 0; i < 18; i++) {
      const x = c.x + (debris() - 0.5) * (c.w + 1),
        z = c.z + (debris() - 0.5) * (c.d + 1.4)
      m.add(
        shard,
        x,
        height(x, z) + 0.02,
        z,
        0.18 + debris() * 0.4,
        0.04 + debris() * 0.16,
        0.23 + debris() * 0.18,
        bag ? 0x746044 : 0x57524c,
        0.12,
        debris() * 3,
      )
    }
    ranges.push({ start, rubble, end: barriers.p.length / 3 })
  }
  for (let i = 0; i < 285; i++) {
    const x = r() * 144 - 72,
      z = r() * 104 - 52,
      y = height(x, z),
      m = tile(x, z)
    const edge = Math.abs(x) > 51 || Math.abs(z) > 32
    if (!edge && i % 5) continue
    const h = (edge ? 4 : 1.75) + r() * 6,
      bark = pick([0x332e2b, 0x453731, 0x242427])
    m.bar(x, y - 0.5, z, x + 0.5, y + h, z, h * 0.045, bark, 0.16, 6)
    if (edge && i % 3 === 0) {
      for (let l = 0; l < 4; l++)
        m.add(
          tube(7, 0),
          x + 0.35,
          y + h * (0.45 + l * 0.17),
          z,
          h * (0.235 - 0.038 * l),
          h * 0.55,
          h * (0.235 - 0.038 * l),
          pick([0x243232, 0x333e35, 0x222e27]),
          0.05,
          r(),
        )
    } else {
      for (let j = 0; j < 7; j++) {
        const a = r() * 6.28,
          l = h * (r() * 0.25 + 0.35),
          xx = x + l * 0.39 * Math.cos(a),
          zz = z + l * 0.39 * Math.sin(a)
        m.bar(x + (l * 0.5) / h, y + l, z, xx, y + l * 1.39, zz, h * 0.017, bark, 0.4)
        m.bar(xx, y + l * 1.39, zz, xx - 0.19, y + l * 1.71, zz + 0.16, h * 0.008, bark, 0.1)
      }
    }
    if (edge) m.add(stone, x, y, z, 1 + r() * 2, r() * 2, 1 + r() * 2, pick(rock), 0.2, r())
  }
  for (const f of objectives) tile(f.x, 0).bar(f.x, height(f.x, 0) - 0.5, 0, f.x, 5, 0, 0.069, steel)
  for (const m of tiles.values()) scene.add(new T.Mesh(m.finish(), material))
  const geo = barriers.finish()
  const index = new T.Uint32BufferAttribute(new Uint32Array(geo.attributes.position.count), 1)
  geo.setIndex(index)
  scene.add(new T.Mesh(geo, material))
  return (destroyed) => {
    let count = 0
    ranges.forEach(({ start, rubble, end }, id) => {
      const broken = destroyed.includes(id)
      for (let i = broken ? rubble : start; i < (broken ? end : rubble); i++) index.array[count++] = i
    })
    index.needsUpdate = true
    geo.setDrawRange(0, count)
  }
}
