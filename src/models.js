import * as T from 'three'
import { random, cover, objectives } from './battle.js'
import { height, craters } from './ground.js'

const up = new T.Vector3(0, 1, 0)
export const cube = new T.BoxGeometry().toNonIndexed(),
  stone = new T.DodecahedronGeometry(1),
  shard = new T.IcosahedronGeometry(1)
const shapes = new Map()
export function tube(n, taper) {
  const key = n + ':' + taper
  if (!shapes.has(key)) shapes.set(key, new T.CylinderGeometry(taper, 1, 1, n).toNonIndexed())
  return shapes.get(key)
}
// Bake repeated primitives into one flat-shaded buffer per model or terrain tile.
export class Model {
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
  triangle(a, b, c, color, ao = 1) {
    this.color.set(color).multiplyScalar(ao)
    for (const v of [a, b, c]) {
      this.p.push(...v)
      this.c.push(this.color.r, this.color.g, this.color.b)
    }
  }
  // Loft cross-sections from bottom to top. Each band can take its own material.
  loft(n, rings, fold = 0, power = 1) {
    let last
    for (const [y, w, d, z, color, x = 0] of rings) {
      const row = []
      const curve = (f) => Math.sign(f) * Math.abs(f) ** power
      for (let i = 0; i < n; i++) {
        const a = (i * Math.PI * 2) / n
        const pinch = 1 - (i % 2) * fold
        row.push([x + w * curve(Math.sin(a)) * pinch, y, z + d * curve(Math.cos(a)) * pinch])
      }
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        if (last) {
          this.triangle(last[i], last[j], row[i], color)
          this.triangle(row[i], last[j], row[j], color)
        } else this.triangle([x, y, z], row[j], row[i], color, 0.45)
      }
      last = row
    }
    const [y, , , z, color, x = 0] = rings.at(-1)
    for (let i = 0; i < n; i++) this.triangle([x, y, z], last[i], last[(i + 1) % n], color)
  }
  finish() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3))
    g.computeVertexNormals()
    return g
  }
}
const steel = 0x282827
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
