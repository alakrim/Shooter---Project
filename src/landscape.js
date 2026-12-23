import { landmark, telegraph, positionKit } from './landmarks.js'
import { fires } from './fires.js'
import * as T from 'three'
import { random, cover, objectives, clamp } from './battle.js'
import { height, craters, gridZ, reserveLine, linkX, links } from './ground.js'
import { field, homePost, raidPost } from './navigation.js'
import { wire } from './bases.js'
import { Model, rounded, shard } from './models.js'
import { aftermath, patchWall } from './aftermath.js'

const iron = 0x332e2b
const wood = [0x564537, 0x806950, 0x5d4938, 0x72604c, 0x897055]
const rock = [0x63574e, 0x514b44, 0x413b36, 0x6a6153]
const gravel = rounded(new T.IcosahedronGeometry(1), 0.75)
const trench = (x) => 19 + Math.sin(x * 0.5)
const paths = [
  [-59.4, 0.08],
  [-48, -0.14],
  [-40.2, -0.12],
  [-14, -0.33],
  [2.25, 0.126],
  [22, -0.37],
  [37.4, 0.28],
  [51, -0.21],
]
const track = (x, slope, z) => x + slope * (z - 21) + Math.sin(z * 0.62) * 0.33

// Rasterize only the exposed tops of boards and water as the world is built.
// One byte per 12.5 cm cell. Negative values are timber height, positive
// values are water depth in cm. Footsteps reuse this map without ray casts.
function surfaces() {
  const width = 1216,
    rows = 1152
  const cells = new Int8Array(width * rows)
  function add(a, b, c, plank = false) {
    const minX = Math.max(-608, Math.floor(Math.min(a[0], b[0], c[0]) * 8))
    const maxX = Math.min(607, Math.floor(Math.max(a[0], b[0], c[0]) * 8))
    const minZ = Math.max(-576, Math.floor(Math.min(a[2], b[2], c[2]) * 8))
    const maxZ = Math.min(575, Math.floor(Math.max(a[2], b[2], c[2]) * 8))
    const dx = b[0] - a[0],
      dz = b[2] - a[2],
      ex = c[0] - a[0],
      ez = c[2] - a[2]
    const inv = 1 / (dx * ez - dz * ex)
    for (let j = minZ; j <= maxZ; j++)
      for (let i = minX; i <= maxX; i++) {
        const x = (i + 0.5) / 8,
          z = (j + 0.5) / 8
        const u = ((x - a[0]) * ez - (z - a[2]) * ex) * inv
        const v = ((z - a[2]) * dx - (x - a[0]) * dz) * inv
        if (u < 0 || v < 0 || u + v > 1) continue
        const y = a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1])
        const cm = Math.min(127, Math.round((y - height(x, z)) * 100))
        const index = i + 608 + (j + 576) * width
        if (cm > Math.abs(cells[index])) cells[index] = plank ? -cm : cm
      }
  }
  return { add, at: (x, z) => cells[Math.floor(x * 8) + 608 + (Math.floor(z * 8) + 576) * width] || 0 }
}

function soil(tiles, tile, r, surface) {
  const clay = new T.Color(0x725743)
  // Bake dark creases at the trench floor, under barricades and along the timber roads.
  function vertex(x, z) {
    const y = height(x, z)
    const east = height(x + 1.1, z),
      west = height(x - 1.1, z)
    const south = height(x, z + 1.1),
      north = height(x, z - 1.1)
    const hollow = Math.max(0, east + west + south + north - 4 * y)
    let shade = clamp(1.02 - hollow * 0.48, 0.29, 1)
    const side = z < 0 ? -1 : 1,
      depth = Math.abs(z)
    if (depth > 7 && depth < 48) {
      for (const [a, b] of paths) {
        const d = Math.abs(track(a, b, depth) - x * side)
        if (d < 1.6) shade *= 0.48 + 0.31 * d
      }
    }
    if (Math.abs(depth - trench(x)) < 1.62) shade *= 0.61
    if (Math.abs(depth - reserveLine(side * x)) < 1.6) shade *= 0.58
    for (const c of cover) {
      const d = Math.max(Math.abs(x - c.x) - c.w * 0.5, Math.abs(z - c.z) - c.d * 0.5)
      if (d < 1.2) shade *= 0.44 + 0.44 * Math.max(d, 0)
    }
    const patch =
      Math.sin(x * 0.71 + z * 0.51) + Math.sin(z * 0.81 - x * 0.47) + 0.41 * Math.sin(x * 1.21 + z * 2.35)
    const color = new T.Color(0x463c36).lerp(clay, clamp(0.47 + 0.25 * patch, 0, 1)).multiplyScalar(shade)
    const normal = new T.Vector3(west - east, 2.2, north - south).normalize()
    return { p: [x, y, z], color, normal }
  }
  const vertices = []
  for (let j = -gridZ; j <= gridZ; j++)
    for (let i = -76; i <= 76; i++) vertices.push(vertex(i * 1.1, j * 1.1))
  for (let i = -76; i < 76; i++)
    for (let j = -gridZ; j < gridZ; j++) {
      const x = i * 1.1,
        z = j * 1.1,
        m = tile(x, z)
      const k = (j + gridZ) * 153 + i + 76
      const a = vertices[k],
        b = vertices[k + 1],
        c = vertices[k + 153],
        d = vertices[k + 154]
      for (const tri of [
        [a, c, b],
        [b, c, d],
      ]) {
        r()
        for (const v of tri) {
          const brightness = 0.93 + 0.07 * Math.sin(v.p[0] * 2.1 + v.p[2] * 3.7)
          m.p.push(...v.p)
          m.c.push(v.color.r * brightness, v.color.g * brightness, v.color.b * brightness)
          m.n.push(v.normal.x, v.normal.y, v.normal.z)
        }
      }
    }
  for (const m of tiles.values()) m.ground = m.p.length / 3
  // Water is a horizontal polygon sunk into the depression. Its perimeter cannot
  // protrude past the terrain, even where two craters overlap on the same slope.
  for (const c of craters) {
    let cx = c.x,
      cz = c.z,
      low = height(cx, cz)
    for (let j = -2; j <= 2; j++)
      for (let i = -2; i <= 2; i++) {
        const x = (Math.round(c.x / 1.1) + i) * 1.1,
          z = (Math.round(c.z / 1.1) + j) * 1.1
        if (Math.hypot(x - c.x, z - c.z) < c.r * 0.63 && height(x, z) < low) {
          cx = x
          cz = z
          low = height(x, z)
        }
      }
    const m = tile(cx, cz),
      level = low + 0.375
    function edge(i) {
      const a = (i / 14) * Math.PI * 2,
        l = c.r * (0.55 + r() * 0.095)
      const x = cx + Math.sin(a) * l,
        z = cz + Math.cos(a) * l
      return [x, Math.min(level, height(x, z) - 0.024), z]
    }
    const first = edge(0)
    let last = first
    for (let j = 1; j <= 14; j++) {
      const next = j === 14 ? first : edge(j)
      m.triangle([cx, level, cz], last, next, 0x39464b)
      surface.add([cx, level, cz], last, next)
      last = next
    }
  }
  for (const m of tiles.values()) m.water = m.p.length / 3
}

function timber(tile, r, pick, surface) {
  const repairs = []
  // Sample the four corners separately. This keeps the planks bedded in the
  // same triangulation used for footsteps and ray casts, even at trench lips.
  function plank(x, z, width, depth, angle) {
    const m = tile(x, z),
      col = pick(wood)
    m.boards ??= []
    m.boards.push(m.p.length / 3)
    const cs = Math.cos(angle),
      sn = Math.sin(angle)
    const p = [],
      bottom = []
    const rise = 0.048 + r() * 0.028
    for (const [i, j] of [
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ]) {
      const u = x + (width * i * cs + depth * j * sn) * 0.5,
        v = z + (depth * j * cs - width * i * sn) * 0.5
      const y = height(u, v) + rise
      p.push([u, y, v])
      bottom.push([u, y - 0.139, v])
    }
    m.triangle(p[0], p[1], p[2], col)
    m.triangle(p[0], p[2], p[3], col)
    surface.add(p[0], p[1], p[2], true)
    surface.add(p[0], p[2], p[3], true)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      m.triangle(bottom[i], bottom[j], p[i], col, 0.59)
      m.triangle(p[i], bottom[j], p[j], col, 0.59)
    }
  }
  for (const s of [-1, 1]) {
    // Tie the stepped reserve trench to its approaches with timberwork.
    // Use long sleepers here so this extra line stays cheap at a distance.
    for (let i = -82; i <= 82; i++) {
      const u = i * 0.8,
        x = s * u,
        d = reserveLine(u),
        z = s * d
      if (links.some((base) => Math.abs(u - linkX(base, d)) < 1.6)) continue
      const angle = Math.atan(0.3135 * Math.cos(u * 0.19) + 0.3024 * Math.cos(u * 0.54))
      if (i % 13 !== 0) plank(x, z, 0.735, 1.64, -angle)
      if (i % 2 !== 0) continue
      for (const edge of [-1, 1]) {
        const v = z + edge * 1.52,
          level = height(x, v)
        const m = tile(x, v)
        for (let l = 0; l < 3; l++)
          m.box(x, level - 0.43 + l * 0.29, v, 1.76, 0.28, 0.14, pick(wood), 0, -angle, 0.018 * r())
        m.box(x - 0.28, level - 0.07, v - edge * 0.14, 0.16, 1.31, 0.19, pick(wood), edge * 0.09, -angle, 0)
      }
    }
    for (const base of links) {
      for (let j = 0; j < 41; j++) {
        const d = 19.8 + j * 0.72,
          x = linkX(base, d)
        if (j % 11 !== 0)
          plank(s * x, s * d, 1.29, 0.635, Math.atan(0.12 + 0.686 * Math.cos(d * 0.47 + base)))
        if (j % 3 === 0 && Math.abs(d - reserveLine(x)) > 2.5) {
          const edge = j % 2 ? 1 : -1,
            z = s * d,
            u = s * x + edge * 1.42
          tile(u, z).box(u, height(u, z) - 0.23, z, 0.19, 1.21, 0.2, pick(wood), 0.05, 0, edge * 0.07)
        }
      }
    }
    for (let i = -169; i < 170; i++) {
      const x = i * 0.397,
        z = s * trench(x)
      if (i % 21 !== 0) plank(x, z, 1.63 + r() * 0.16, 0.345, Math.PI * 0.5 + r() * 0.044 - 0.022)
      if (i % 4) continue
      for (const edge of [-1, 1]) {
        const v = z + edge * 1.27,
          y = height(x, v)
        if (paths.some(([a, b]) => Math.abs(track(a, b, Math.abs(v)) - x * s) < 1.9)) continue
        const a = -s * Math.atan(0.48 * Math.cos(x * 0.5))
        if ((i + 172 + edge * 4) % 20 === 0) repairs.push([tile(x, v), x, y, v, edge, a])
        for (let l = 0; l < 4; l++) {
          tile(x, v).box(x, y + l * 0.207 - 0.31, v, 1.76, 0.2, 0.134, pick(wood), 0, a, r() * 0.1 - 0.05)
        }
        tile(x, v).box(
          x - 0.59,
          y + 0.055,
          v - edge * 0.107 - 0.59 * s * Math.cos(x * 0.5) * 0.49,
          0.148,
          1.13,
          0.16,
          pick(wood),
          0.1 * edge,
          a,
          r() * 0.14,
        )
      }
    }
    for (const [x0, slope] of paths) {
      for (let i = 0; i < 80; i++) {
        const d = 37.5 - i * 0.394,
          x = track(x0, slope, d)
        if (
          Math.abs(d - reserveLine(x)) < 1.45 ||
          Math.abs(d - trench(x * s)) < 1.07 ||
          r() < 0.077 ||
          (d < 9 && r() < 0.62)
        )
          continue
        const a = Math.atan(slope + 0.202 * Math.cos(d * 0.62))
        plank(s * x, s * d, 1.63 + r() * 0.25, 0.342, a + 0.087 * (r() - 0.5))
      }
    }
  }
  return repairs
}

function obstacles(tile, r, pick) {
  function cross(x, z) {
    const m = tile(x, z),
      y = height(x, z) + 0.51,
      a = r() * 0.58
    // Crossed lengths of rusted rail, bolted at the centres.
    for (const sign of [-1, 1]) {
      const angle = sign * 0.735
      m.box(x, y, z, 0.096, 1.91, 0.132, iron, 0, a, angle)
      for (const j of [-1, 1])
        m.box(
          x + j * 0.072 * Math.sin(a),
          y,
          z + j * 0.072 * Math.cos(a),
          0.149,
          1.91,
          0.024,
          0x564234,
          0,
          a,
          angle,
        )
    }
    m.box(x, y, z, 0.133, 0.16, 1.72, iron, 0.59, a, 0.02)
    m.add(gravel, x + 0.124 * Math.sin(a), y, z + 0.124 * Math.cos(a), 0.052, 0.052, 0.04, 0x826245)
  }
  for (const s of [-1, 1]) {
    for (const w of wire) {
      if ((w.side ? -1 : 1) !== s) continue
      const x0 = s > 0 ? w.x0 : -w.x1,
        z0 = Math.abs(w.z),
        len = w.x1 - w.x0
      const z = z0 * s
      const n = Math.floor(len * 11)
      const point = (j) => {
        const x = s * (x0 + j / 11),
          angle = j * 0.614
        return [x, height(x, z) + 0.482 + 0.401 * Math.cos(angle), z + Math.sin(angle) * 0.404]
      }
      let last = point(0)
      for (let j = 1; j <= n; j++) {
        const p = point(j),
          [x, y, v] = p,
          m = tile(x, v)
        m.bar(...last, ...p, 0.016, iron, 1, 3)
        if (j % 4 === 0) {
          m.bar(x - 0.035, y - 0.07, v - 0.043, x + 0.035, y + 0.07, v + 0.043, 0.012, iron, 0.2, 3)
        }
        last = p
      }
      for (let j = 0; j <= len; j += 3) {
        const x = s * (x0 + j),
          m = tile(x, z),
          y = height(x, z)
        if (j === 0) cross(x, z)
        else m.box(x, y + 0.42, z, 0.108, 1.4, 0.11, pick(wood), 0, 0, r() * 0.54 - 0.27)
        if (j + 3 <= len) m.bar(x, y + 0.52, z, x + 3 * s, height(x + 3 * s, z) + 0.52, z, 0.021, iron, 1, 3)
      }
    }
  }
}

function woods(tile, r, pick) {
  for (let i = 0; i < 245; i++) {
    const x = r() * 140 - 70,
      site = r() * 138 - 69
    const edge = Math.abs(x) > 57 || Math.abs(site) > 45
    if (!edge && (i % 4 || Math.abs(site) > 14)) continue
    // Keep decorative trunks and boulders out of the deployment strip
    // and the extra space occupied by the shoulder camera behind it.
    const rear = field.rear + 5
    const z =
      Math.abs(site) >= field.front - 1 && Math.abs(site) < rear
        ? Math.sign(site) * (rear + (Math.abs(site) - field.front + 1) * 0.26)
        : site
    const y = height(x, z),
      m = tile(x, z)
    const h = (edge ? 3.9 : 1.55) + r() * 4.25
    const bark = pick([0x332e2b, 0x453731, 0x242427])
    const dx = (r() - 0.5) * h * 0.31,
      dz = (r() - 0.5) * h * 0.23
    const trunk = (t) => [x + dx * t, y + h * t, z + dz * t]
    m.bar(...trunk(-0.089), ...trunk(0.48), h * 0.034, bark, 0.61, 6)
    m.bar(...trunk(0.48), ...trunk(1), h * 0.021, bark, 0.12, 5)
    for (let j = 0; j < 5; j++) {
      const a = r() * 6.28,
        l = 0.36 + r() * 0.43
      const [u, v, w] = trunk(l),
        k = h * (0.057 + r() * 0.146)
      const bx = u + k * Math.cos(a),
        by = v + h * 0.137,
        bz = w + k * Math.sin(a)
      m.bar(u, v, w, bx, by, bz, h * 0.013, bark, 0.46, 4)
      m.bar(
        bx,
        by,
        bz,
        bx + Math.sin(a) * k * 0.47,
        by + r() * 0.207 * h,
        bz + Math.cos(a) * k * 0.33,
        h * 0.006,
        bark,
        0.02,
        3,
      )
      if (j % 2) m.bar(bx, by, bz, bx + 0.39, by + 0.33, bz - 0.12, h * 0.004, bark, 0.1, 3)
    }
    if (edge) m.add(shard, x, y, z, 1 + r() * 2, r() * 1.7, 1 + r() * 2, pick(rock), 0.2, r())
  }
  // Broken telegraph lines along both rear approaches.
  for (const s of [-1, 1]) {
    let prev
    for (let i = -4; i <= 4; i++) {
      const x = i * 14 + 3,
        z = s * 51,
        y = height(x, z)
      // No poles inside the command posts.
      const post = s > 0 ? homePost : raidPost
      if (Math.abs(x - post.x) < 14) {
        prev = undefined
        continue
      }
      const top = y + 5.5 + r()
      const m = tile(x, z)
      m.bar(x, y - 0.2, z, x + 0.35, top, z, 0.118, 0x43332a, 0.72)
      for (let j = 0; j < 2; j++) m.box(x + 0.309, top - 0.24 - j * 0.51, z, 0.135, 0.112, 2.38, 0x4c3b2a)
      for (const k of [-1, 1]) {
        m.box(x + 0.31, top - 0.114, z + k * 0.869, 0.133, 0.23, 0.134, 0x3e4945)
        if (!prev || i === 0) continue
        for (let l = 0; l < 7; l++) {
          const point = (t) => [
            x + 0.31 - 14 * t,
            top - 0.1 + (prev - top) * t - 4.61 * t * (1 - t),
            z + k * 0.869,
          ]
          m.bar(...point(l / 7), ...point((l + 1) / 7), 0.018, iron, 1, 3)
        }
      }
      prev = top
    }
  }
}

function scatter(tile, r, pick) {
  const chips = random(112)
  for (const c of craters) {
    for (let i = 0; i < 9; i++) {
      const a = i * 2.39,
        l = c.r * (0.311 + chips() * 0.493),
        x = c.x + Math.sin(a) * l,
        z = c.z + Math.cos(a) * l
      const w = 0.074 + chips() * 0.215
      tile(x, z).add(gravel, x, height(x, z), z, w, w * 0.57, w * 1.35, rock[i % 4], 0.24, a)
    }
  }
  // The tail of each tile's buffer holds only small nearby dressing.
  for (let i = 0; i < 3800; i++) {
    const x = r() * 138 - 69,
      z = r() * 116 - 58,
      y = height(x, z),
      m = tile(x, z)
    const size = 0.045 + r() ** 4 * 0.251
    if (i % 11 === 0) {
      const a = r() * Math.PI,
        l = 0.31 + r() * 1.25,
        bx = Math.sin(a) * l * 0.5,
        bz = Math.cos(a) * l * 0.5
      const slope = Math.atan2(height(x - bx, z - bz) - height(x + bx, z + bz), l)
      m.box(x, y + 0.012, z, 0.146, 0.087, l, pick(wood), slope, a)
    } else {
      m.add(gravel, x, y, z, size, size * 0.74, size * 1.29, pick(rock), r() * 0.4, r() * 3)
      if (i % 2)
        m.add(
          gravel,
          x + size * 1.58,
          height(x + size * 1.58, z),
          z,
          size * 0.4,
          size * 0.29,
          size * 0.52,
          pick(rock),
          r(),
          r(),
        )
    }
    if (i % 5 || y < -0.34) continue
    for (let j = 0; j < 12; j++) {
      const u = x + r() * 0.57,
        v = z + r() * 0.69,
        h = height(u, v)
      const a = [u - 0.024, h - 0.024, v],
        b = [u + 0.026, h - 0.019, v + 0.024],
        c = [u + r() * 0.26 - 0.18, h + r() * 0.27 + 0.058, v + r() * 0.14]
      const tint = pick([0x827052, 0x63573e, 0x4c4530])
      m.triangle(a, b, c, tint)
      m.triangle(b, a, c, tint)
    }
  }
}

function barriers(scene, material, r, pick) {
  // One index buffer for both intact barricades and the rubble beneath them.
  // Batch the visible ranges. Only repack indices on a visibility change or a breach.
  const m = new Model(),
    ranges = []
  for (const c of cover) {
    const start = m.p.length / 3,
      bag = c.kind === 'bags'
    const n = bag ? 8 : Math.ceil(c.w / 1.12),
      rows = bag ? 4 : Math.ceil(c.h / 0.37)
    const w = c.w / n,
      dy = c.h / rows
    for (let i = 0; i < n; i++) {
      const u = c.x - c.w * 0.5 + (i + 0.5) * w
      const floor = height(u, c.z)

      for (let j = Math.min(-1, Math.floor((floor - c.top + c.h) / dy)); j < rows; j++) {
        const x = u + (j % 2) * 0.148 + (r() - 0.5) * 0.084,
          z = c.z + (r() - 0.5) * 0.109
        const mid = c.top + (j + 0.5 - rows) * dy
        if (mid + dy * 0.5 < floor - 0.23) continue
        if (c.kind === 'timber') {
          // Stacks of sawn beams with pale end grain, bound by dark straps.
          m.box(u, mid, c.z, w - 0.012, dy - 0.016, c.d, pick(wood))
          const long = c.d > c.w
          for (const sign of [-1, 1]) {
            if (long) m.box(u, mid, c.z + sign * c.d * 0.5, w * 0.9, dy * 0.83, 0.018, 0xa27b56)
            else if (sign < 0 ? i === 0 : i === n - 1)
              m.box(u + sign * w * 0.5, mid, c.z, 0.018, dy * 0.83, c.d * 0.87, 0x99805b)
          }
        } else if (bag) {
          const col = pick([0x74664a, 0x6c614a, 0x958263, 0x817455])
          const fold = 0.025 * Math.sin(i * 37.91 + j * 11.87 + c.id)
          const stuffed = 1 + 0.064 * Math.sin(j * 31.7 + i * 47.83 + c.z)
          // A filled sack sags between its ends and presses into the course
          // below. The tied mouth of every other one shows.
          m.loft(
            10,
            [
              [mid - 0.158, w * 0.4, 0.3, z, 0x4a3e2e, x],
              [mid - 0.092 + fold, w * 0.535, 0.455 * stuffed, z, 0x5b4e3a, x + 0.008],
              [mid + 0.012 + fold, w * 0.565, 0.5 * stuffed, z + 0.012, col, x + 0.02],
              [mid + 0.105 + fold, w * 0.51, 0.435 * stuffed, z + 0.02, col, x + 0.03],
              [mid + 0.154 + fold, w * 0.36, 0.29 * stuffed, z + 0.023, col, x + 0.034],
            ],
            0,
            0.62,
          )
        } else {
          // A wall that runs away from us is laid in blocks along its length.
          const blocks = Math.max(1, Math.round(c.d / 1.12)),
            deep = c.d / blocks
          for (let b = 0; b < blocks; b++) {
            const at = blocks > 1 ? c.z - c.d * 0.5 + (b + 0.5) * deep + (r() - 0.5) * 0.05 : z
            m.box(blocks > 1 ? c.x + (r() - 0.5) * 0.07 : x, mid, at, w + 0.033, dy - 0.009, deep + (blocks > 1 ? 0.02 : 0), pick(rock), 0.036 * r(), 0.054 * r(), r() * 0.048)
            if (j === rows - 1)
              m.add(gravel, x, mid + dy * 0.44, at, w * 0.5, 0.096 * r(), deep * 0.5, pick(rock), 0, 0.05)
          }
        }
      }
    }
    if (!bag) {
      for (const sign of [-1, 1]) {
        const x = c.x + sign * c.w * 0.354
        m.box(x, c.top - c.h * 0.5 - 0.021, c.z, 0.194, c.h + 0.048, c.d + 0.16, 0x4d392b, 0.014, 0, 0.03)
        for (const k of [-1, 1])
          m.box(x, c.top - 0.203, c.z + k * (c.d * 0.5 + 0.088), 0.204, 0.112, 0.033, iron)
      }
    }
    const stack = m.p.length / 3
    landmark(m, c)
    telegraph(m, c)
    const rubble = m.p.length / 3
    for (let i = 0; i < 18; i++) {
      const x = c.x + (r() - 0.5) * (c.w + 1),
        z = c.z + (r() - 0.5) * (c.d + 1.4)
      m.add(
        shard,
        x,
        height(x, z) + 0.02,
        z,
        0.18 + r() * 0.4,
        0.04 + r() * 0.16,
        0.23 + r() * 0.18,
        bag ? 0x746044 : 0x57524c,
        0.12,
        r() * 3,
      )
    }
    const end = m.p.length / 3
    const bounds = new T.Box3()
    const point = new T.Vector3()
    for (let i = start; i < end; i++) bounds.expandByPoint(point.fromArray(m.p, i * 3))
    ranges.push({ start, stack, rubble, end, bounds, state: -1 })
  }
  const geo = m.finish()
  // Tag the intact stack only. Rubble keeps the default stone finish.
  const surface = new Uint8Array(geo.attributes.position.count * 2)
  ranges.forEach(({ start, stack }, i) => {
    const c = cover[i],
      bag = c.kind === 'bags'
    const tag = bag ? 182 : c.kind === 'timber' ? 100 : 0
    for (let k = start; k < stack; k++) {
      surface[k * 2 + 1] = tag
      if (bag) {
        const row = ((geo.attributes.position.getY(k) - c.top) * 4) / c.h
        surface[k * 2] = clamp(Math.round((row + 10) * 20), 0, 220)
      }
    }
  })
  geo.setAttribute('uv', new T.Uint8BufferAttribute(surface, 2, true))
  const index = new T.Uint32BufferAttribute(new Uint32Array(geo.attributes.position.count), 1)
  geo.setIndex(index)
  scene.add(new T.Mesh(geo, material))
  index.setUsage(T.DynamicDrawUsage)
  return (destroyed, frustum, refresh) => {
    let changed = false
    for (let i = 0; i < ranges.length; i++) {
      const range = ranges[i]
      const state = refresh || frustum.intersectsBox(range.bounds) ? (destroyed.includes(i) ? 2 : 1) : 0
      if (range.state !== state) changed = true
      range.state = state
    }
    if (!changed) return
    let count = 0
    for (const { start, rubble, end, state } of ranges) {
      if (!state) continue
      const limit = state === 2 ? end : rubble
      for (let i = state === 2 ? rubble : start; i < limit; i++) index.array[count++] = i
    }
    index.clearUpdateRanges()
    if (count) index.addUpdateRange(0, count)
    index.needsUpdate = true
    geo.setDrawRange(0, count)
  }
}

export function landscape(scene, material) {
  const r = random(281),
    pick = (a) => a[Math.floor(r() * a.length)]
  const tiles = new Map()
  function tile(x, z) {
    const key = Math.floor(x / 19) + ',' + Math.floor(z / 19)
    if (!tiles.has(key)) tiles.set(key, new Model())
    return tiles.get(key)
  }
  const surface = surfaces()
  soil(tiles, tile, r, surface)
  woods(tile, r, pick)
  for (const f of [...objectives, homePost, raidPost])
    tile(f.x, f.z).bar(f.x, height(f.x, f.z) - 0.5, f.z, f.x, height(f.x, f.z) + 5, f.z, 0.052, iron)
  // Brass alarm and its striker hang from both flagpoles. Pack both into
  // the existing ground mesh, with no animated parts or extra render pass.
  for (const { x: px, z: pz } of [homePost, raidPost]) {
    const post = tile(px, pz)
    const py = height(px, pz)
    post.box(px - 0.19, py + 2.29, pz, 0.61, 0.075, 0.082, wood[1])
    post.bar(px - 0.4, py + 2.3, pz, px - 0.4, py + 2.05, pz, 0.014, iron)
    post.bar(px - 0.4, py + 2.07, pz, px - 0.4, py + 1.71, pz, 0.081, 0x99713e, 1, 8)
    post.bar(px - 0.4, py + 2.09, pz, px - 0.4, py + 2.05, pz, 0.094, 0xc49953, 1, 8)
    post.bar(px - 0.14, py + 2.29, pz, px - 0.26, py + 1.66, pz, 0.016, iron)
    post.box(px - 0.26, py + 1.71, pz, 0.054, 0.13, 0.061, iron, 0, 0, -0.2)
  }
  for (const m of tiles.values()) m.timber = m.p.length / 3
  const repairs = timber(tile, r, pick, surface)
  for (const m of tiles.values()) m.timberEnd = m.p.length / 3
  obstacles(tile, r, pick)
  // Low blackened timber and coal beds share the surrounding ground batch.
  const char = random(331)
  for (const [x, z] of fires) {
    const m = tile(x, z)
    for (let i = 0; i < 16; i++) {
      const u = x + (char() - 0.5) * 2,
        v = z + (char() - 0.5) * 1.76
      const y = height(u, v)
      if (i < 5) m.box(u, y + 0.08, v, 0.24, 0.18, 1.52, 0x261d1b, char() * 0.3 - 0.16, i + 0.9)
      else
        m.add(
          gravel,
          u,
          y + 0.063,
          v,
          0.36,
          0.175,
          0.42,
          i % 3 ? 0x211e1c : 0x863417,
          char() * 0.26,
          char() * 3,
        )
    }
  }
  for (const m of tiles.values()) m.base = m.p.length / 3
  scatter(tile, r, pick)
  positionKit(tile, cover, height)
  aftermath(tile, surface, trench)
  for (const args of repairs) patchWall(...args)
  const chunks = []
  for (const m of tiles.values()) {
    const geo = m.finish()
    geo.computeBoundingBox()
    const mesh = new T.Mesh(geo, material)
    scene.add(mesh)
    chunks.push({ mesh, geo, base: m.base, horizon: m.timber, clean: null })
  }
  // The light's frustum differs from the camera's. Keep the whole field for a
  // shadow refresh, and restrict subsequent frames to visible chunks.
  const frustum = new T.Frustum(),
    matrix = new T.Matrix4()
  const drawBarriers = barriers(scene, material, r, pick)
  function cull(cam, refresh, destroyed) {
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
    drawBarriers(destroyed, frustum, refresh)
    for (const { mesh, geo, base, horizon } of chunks) {
      const d = geo.boundingBox.distanceToPoint(cam.position)
      mesh.visible = refresh || (d < 54 && frustum.intersectsBox(geo.boundingBox))
      geo.setDrawRange(0, refresh || d < 17 ? Infinity : d < 39 ? base : horizon)
    }
  }
  // Share the combat buffers with the orthographic table. The wider
  // views do not need individual stones, loose cartridges or small kit.
  function prepareMap(detail) {
    drawBarriers([], frustum, true)
    for (const { geo, base } of chunks) geo.setDrawRange(0, detail ? Infinity : base)
  }
  // Scorch the ground itself so the burn follows every slope. Keep a clean
  // copy only for tiles which take a hit, and restore them on redeploy.
  function scorch(x, z, radius = 4) {
    for (const chunk of chunks) {
      const {
        boundingBox: box,
        attributes: { position, uv, color },
      } = chunk.geo
      if (x < box.min.x - 4 || x > box.max.x + 4 || z < box.min.z - 4 || z > box.max.z + 4) continue
      let first = position.count,
        last = -1
      for (let i = 0; i < position.count; i++) {
        if (uv.getY(i) > 0.9) continue
        const dx = position.getX(i) - x,
          dz = position.getZ(i) - z
        const d2 = ((dx * dx + dz * dz) * 16) / (radius * radius)
        if (d2 > 16) continue
        const fade = clamp(0.17 + 0.054 * d2 + 0.073 * Math.sin(12 * dx + 8 * dz), 0.13, 1)
        if (fade === 1) continue
        chunk.clean ??= color.array.slice()
        first = Math.min(i, first)
        last = i
        for (let j = 3 * i; j < 3 * i + 3; j++) color.array[j] = Math.round(color.array[j] * fade)
      }
      if (last < 0) continue
      color.addUpdateRange(first * 3, (last - first + 1) * 3)
      color.needsUpdate = true
    }
  }
  function reset() {
    for (const chunk of chunks)
      if (chunk.clean) {
        const color = chunk.geo.attributes.color
        color.array.set(chunk.clean)
        color.clearUpdateRanges()
        color.needsUpdate = true
        chunk.clean = null
      }
  }
  return { cull, prepareMap, surface: surface.at, scorch, reset }
}
