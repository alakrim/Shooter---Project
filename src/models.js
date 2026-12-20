import * as T from 'three'

const up = new T.Vector3(0, 1, 0)
export const cube = new T.BoxGeometry().toNonIndexed(),
  stone = new T.DodecahedronGeometry(1),
  shard = new T.IcosahedronGeometry(1)
const shapes = new Map()
export function tube(n, taper, open = false) {
  const key = n + ':' + taper + ':' + open
  if (!shapes.has(key)) shapes.set(key, new T.CylinderGeometry(taper, 1, 1, n, 1, open).toNonIndexed())
  return shapes.get(key)
}
// Bake repeated primitives into one flat-shaded buffer per model or terrain tile.
export class Model {
  p = []
  c = []
  ground = 0
  water = 0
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
      // Hairline wire, branch tips and cable segments join end to end.
      // Omit both discs on these, keeping the visible cylindrical silhouette.
      tube(n, taper, n <= 4 && w <= 0.1),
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
    // Keep positions precise, pack linear albedo and flat normals into six
    // bytes per vertex. No intermediate float normal buffer on mobile.
    const colors = new Uint8ClampedArray(this.c.length)
    for (let i = 0; i < colors.length; i++) colors[i] = this.c[i] * 255
    g.setAttribute('color', new T.BufferAttribute(new Uint8Array(colors.buffer), 3, true))
    const normals = new Int8Array(this.p.length)
    const a = new T.Vector3(),
      b = new T.Vector3(),
      c = new T.Vector3()
    for (let i = 0; i < this.p.length; i += 9) {
      a.fromArray(this.p, i)
      b.fromArray(this.p, i + 3).sub(a)
      c.fromArray(this.p, i + 6).sub(a)
      b.cross(c).normalize().multiplyScalar(127)
      for (let j = i; j < i + 9; j += 3) {
        normals[j] = Math.round(b.x)
        normals[j + 1] = Math.round(b.y)
        normals[j + 2] = Math.round(b.z)
      }
    }
    g.setAttribute('normal', new T.BufferAttribute(normals, 3, true))
    if (this.ground) {
      const mask = new Uint8Array((this.p.length / 3) * 2)
      for (let i = 0; i < this.water; i++) mask[i * 2 + (i < this.ground ? 0 : 1)] = 255
      for (let i = this.timber; i < this.timberEnd; i++) mask[i * 2 + 1] = 100
      // Plank tops get local coordinates in a reserved slice of the timber
      // range. This keeps the grain and fixings aligned on winding paths.
      const corners = [0, 1, 2, 0, 2, 3]
      for (const start of this.boards ?? []) {
        for (let i = 0; i < 6; i++) {
          const j = corners[i],
            k = (start + i) * 2
          mask[k] = j === 1 || j === 2 ? 172 : 25
          mask[k + 1] = j < 2 ? 146 : 58
        }
      }
      g.setAttribute('uv', new T.Uint8BufferAttribute(mask, 2, true))
    }
    this.c.length = this.p.length = 0
    return g
  }
}
