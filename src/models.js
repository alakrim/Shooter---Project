import * as T from 'three'

const up = new T.Vector3(0, 1, 0)
export const cube = new T.BoxGeometry().toNonIndexed(),
  stone = new T.DodecahedronGeometry(1),
  shard = new T.IcosahedronGeometry(1)
// Broken stone keeps its planes but loses the faceted, paper-model look.
for (const shape of [stone, shard]) rounded(shape)
export function rounded(shape, amount = 0.62) {
  const p = shape.attributes.position,
    n = shape.attributes.normal,
    v = new T.Vector3(),
    f = new T.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize()
    f.fromBufferAttribute(n, i).lerp(v, amount).normalize()
    n.setXYZ(i, f.x, f.y, f.z)
  }
  return shape
}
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
  n = []
  ground = 0
  water = 0
  matrix = new T.Matrix4()
  v = new T.Vector3()
  color = new T.Color()
  add(shape, x, y, z, w, h, d, color, rx = 0, ry = 0, rz = 0) {
    const q = rx.isQuaternion ? rx : new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz))
    this.matrix.compose(new T.Vector3(x, y, z), q, new T.Vector3(w, h, d))
    this.color.set(color)
    const { position: a, normal } = shape.attributes
    // Normals take the inverse scale, then the same turn.
    const iw = 1 / w,
      ih = 1 / h,
      id = 1 / d
    for (let i = 0; i < a.count; i++) {
      const v = this.v.fromBufferAttribute(a, i).applyMatrix4(this.matrix)
      this.p.push(v.x, v.y, v.z)
      this.c.push(this.color.r, this.color.g, this.color.b)
      v.set(normal.getX(i) * iw, normal.getY(i) * ih, normal.getZ(i) * id).applyQuaternion(q).normalize()
      this.n.push(v.x, v.y, v.z)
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
  triangle(a, b, c, color, ao = 1, normals) {
    this.color.set(color).multiplyScalar(ao)
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2],
      vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2]
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx,
      l = 1 / (Math.hypot(x, y, z) || 1)
    let i = 0
    for (const v of [a, b, c]) {
      this.p.push(v[0], v[1], v[2])
      this.c.push(this.color.r, this.color.g, this.color.b)
      const n = normals?.[i++]
      if (n) this.n.push(n[0], n[1], n[2])
      else this.n.push(x * l, y * l, z * l)
    }
  }
  // Loft cross-sections from bottom to top. Each band can take its own
  // material. Shading runs smoothly around and over the form.
  loft(n, rings, fold = 0, power = 1) {
    const rows = rings.map(([y, w, d, z, , x = 0]) =>
      Array.from({ length: n }, (_, i) => {
        const a = (i * Math.PI * 2) / n,
          curve = (f) => Math.sign(f) * Math.abs(f) ** power,
          pinch = 1 - (i % 2) * fold
        return [x + w * curve(Math.sin(a)) * pinch, y, z + d * curve(Math.cos(a)) * pinch]
      }),
    )
    const tip = (k) => [rings[k][5] ?? 0, rings[k][0], rings[k][3]]
    const last = rings.length - 1
    const normal = (j, i) => {
      const e = rows[j][(i + 1) % n],
        w = rows[j][(i + n - 1) % n],
        u = j < last ? rows[j + 1][i] : tip(last),
        d = j ? rows[j - 1][i] : tip(0)
      const ax = e[0] - w[0],
        az = e[2] - w[2],
        bx = u[0] - d[0],
        by = u[1] - d[1],
        bz = u[2] - d[2]
      // Around the form crossed with up it, facing out.
      const x = -az * by,
        y = az * bx - ax * bz,
        z = ax * by,
        l = Math.hypot(x, y, z) || 1
      const s = x * (rows[j][i][0] - tip(j)[0]) + z * (rows[j][i][2] - tip(j)[2]) < 0 ? -1 : 1
      return [(x / l) * s, (y / l) * s, (z / l) * s]
    }
    const normals = rows.map((row, j) => row.map((_, i) => normal(j, i)))
    for (let j = 0; j <= last; j++)
      for (let i = 0; i < n; i++) {
        const k = (i + 1) % n,
          color = rings[j][4]
        if (j) {
          this.triangle(rows[j - 1][i], rows[j - 1][k], rows[j][i], color, 1, [normals[j - 1][i], normals[j - 1][k], normals[j][i]])
          this.triangle(rows[j][i], rows[j - 1][k], rows[j][k], color, 1, [normals[j][i], normals[j - 1][k], normals[j][k]])
        } else this.triangle(tip(0), rows[0][k], rows[0][i], color, 0.45)
        if (j === last) this.triangle(tip(j), rows[j][i], rows[j][k], color, 1, [[0, 1, 0], normals[j][i], normals[j][k]])
      }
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
    for (let i = 0; i < normals.length; i++) normals[i] = Math.round(this.n[i] * 127)
    g.setAttribute('normal', new T.BufferAttribute(normals, 3, true))
    if (this.ground) {
      const mask = new Uint8Array((this.p.length / 3) * 2)
      for (let i = 0; i < this.water; i++) mask[i * 2 + (i < this.ground ? 0 : 1)] = 255
      for (let i = this.water; i < this.timber; i++) mask[i * 2 + 1] = 20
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
    this.c.length = this.p.length = this.n.length = 0
    return g
  }
}
