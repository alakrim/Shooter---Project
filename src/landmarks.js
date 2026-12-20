// Trestles live inside the intact range of a real, destructible wall. Keep
// solid infill above head level so the openings are honest firing lanes.
const iron = 0x292a28,
  rust = 0x5c4234,
  oak = 0x584031,
  pale = 0x8c6b4d
function wire(m, a, b, sag, n = 8) {
  let last = a
  for (let i = 1; i <= n; i++) {
    const t = i / n
    const p = a.map((v, k) => v + (b[k] - v) * t)
    p[1] -= 4 * t * (1 - t) * sag
    m.bar(...last, ...p, 0.024, iron, 1, 3)
    last = p
  }
}
function wheel(m, x, y, z, r) {
  const pt = (a) => [x + Math.cos(a) * r, y + Math.sin(a) * r, z]
  for (let j = 0; j < 12; j++) {
    const a = (j * Math.PI) / 6
    m.bar(...pt(a), ...pt(a + Math.PI / 6), r * 0.074, iron, 1, 4)
    if (j % 2 === 0) m.bar(x, y, z, ...pt(a), r * 0.053, rust, 1, 3)
  }
  m.bar(x, y, z - 0.18, x, y, z + 0.2, r * 0.18, iron, 1, 7)
}
function quarry(m, x, y, z) {
  // Headframe, winding sheave, snapped haul line and a boarded service deck.
  for (const s of [-1, 1]) {
    for (const k of [-1, 1]) {
      m.bar(x + 2.92 * s, y - 0.38, z + k * 0.54, x + 1.04 * s, y + 8.76, z + k * 0.33, 0.19, oak, 0.77, 5)
    }
    m.bar(x + 2.7 * s, y + 0.48, z, x - 1.6 * s, y + 5.7, z, 0.134, rust, 1, 4)
    m.bar(x + 1.68 * s, y + 5.6, z, x - 1.15 * s, y + 8.51, z, 0.096, oak, 1, 4)
    for (const h of [2.4, 5.6, 8.35]) m.box(x, y + h, z + s * 0.36, 6.3 - h * 0.35, 0.22, 0.21, pale)
  }
  for (let i = 0; i < 11; i++)
    m.box(x + (i - 5) * 0.49, y + 5.76, z, 0.474, 0.15, 1.9, oak, 0, 0, i === 10 ? -0.21 : 0)
  m.box(x, y + 8.6, z, 3.8, 0.24, 1.82, iron)
  wheel(m, x + 0.44, y + 8.98, z + 0.66, 0.99)
  wire(m, [x + 0.41, y + 9.92, z + 0.65], [x - 11.2, y - 2.95, z - 6.1], 0.96)
  wire(m, [x + 1.44, y + 9, z + 0.66], [x + 1.54, y + 4.24, z + 0.89], 0.04)
  m.box(x + 1.54, y + 4.27, z + 0.91, 0.17, 0.48, 0.23, rust)
  for (const i of [-1, 0, 1])
    m.box(x + i * 0.98, y + 9.43, z - 0.47, 0.97, 0.11, 1.24, 0x443f39, -0.52, 0, 0.03 * i)
}
function relay(m, x, y, z) {
  // Field wireless lattice. Missing crossarms on the windward side.
  for (const s of [-1, 1]) {
    m.bar(x + s * 0.36, y - 0.41, z - 1.49, x, y + 11.9, z, 0.135, iron, 0.43, 4)
    m.bar(x + s * 0.36, y - 0.53, z + 1.49, x, y + 11.9, z, 0.159, rust, 0.36, 4)
    for (let i = 0; i < 6; i++) {
      const b = i * 1.72
      m.bar(
        x,
        y + b,
        z + s * (1.46 - b * 0.122),
        x,
        y + b + 1.72,
        z - s * (1.46 - (b + 1.72) * 0.122),
        0.065,
        iron,
        1,
        3,
      )
    }
  }
  for (let i = 0; i < 3; i++) {
    const l = 2.28 - i * 0.37,
      h = y + 7.61 + 1.58 * i
    m.box(x, h, z, 2 * l, 0.14, 0.196, oak, 0, -0.34, 0.08)
    for (const k of [-1, -0.58, 0.58, 1]) {
      const u = x + k * l * 0.91,
        v = z + k * l * 0.33
      m.box(u, h + 0.16 + k * l * 0.08, v, 0.135, 0.283, 0.135, 0x92907b)
    }
  }
  m.bar(x, y + 10, z, x + 0.19, y + 13, z, 0.068, iron, 0.56, 4)
  wire(m, [x + 2.11, y + 8.12, z + 0.75], [x + 10.3, y - 2.7, z + 4.18], 1.1)
  wire(m, [x - 2.11, y + 7.7, z - 0.7], [x - 2.84, y + 5.88, z - 0.77], 0.04)
  wire(m, [x - 2.84, y + 5.88, z - 0.77], [x - 2.99, y + 3.15, z - 0.71], 0.04, 4)
}
function mill(m, x, y, z) {
  // The roof is gone. One sail still carries slats, two are broken stumps.
  const h = y + 6.68
  for (const k of [-1, 1]) {
    for (const s of [-1, 1]) {
      m.bar(x + 2.76 * s, y - 0.56, z + k * 0.55, x + s * 1.41, h + 0.89, z + k * 0.64, 0.232, oak, 0.75, 5)
    }
    m.bar(x + 2.63 * k, y + 0.23, z, x - 1.72 * k, h - 1.18, z, 0.13, pale, 1, 4)
    m.box(x, h - 1.53, z + 0.7 * k, 5.5, 0.28, 0.26, oak)
    m.box(x + 1.09 * k, h + 1.73, z, 3.37, 0.25, 2.4, rust, 0, 0, -0.69 * k)
  }
  for (let j = 0; j < 13; j++) {
    const u = x + (j - 6) * 0.31
    if (j === 2 || j === 9) continue
    m.box(
      u,
      h - 0.05,
      z,
      0.293,
      3.15 + 0.37 * Math.sin(j * 21),
      1.53,
      j % 2 ? oak : pale,
      0,
      0,
      (j - 6) * 0.015,
    )
  }
  m.bar(x, h, z - 1, x, h, z + 1.53, 0.39, iron, 1, 8)
  for (let k = 0; k < 4; k++) {
    const a = 0.52 + k * Math.PI * 0.5,
      l = [5.7, 3.53, 1.74, 5.02][k]
    const beam = (d, t) => [
      x + Math.cos(a) * d - Math.sin(a) * t,
      h + Math.sin(a) * d + Math.cos(a) * t,
      z + 1.38,
    ]
    m.bar(...beam(0, 0), ...beam(l, 0), 0.142, oak, 0.57, 5)
    if (k === 2) continue
    m.bar(...beam(0.95, 0.86), ...beam(l - 0.41, 0.86), 0.059, rust, 1, 4)
    for (let j = 1.14; j < l - 0.21; j += 0.36) {
      if ((j > 2.6 && j < 3.12) || (k === 1 && j > 2.47)) continue
      m.box(...beam(j, 0.39), 0.238, 1.26, 0.094, j > 3.9 ? pale : oak, 0, 0, a)
    }
  }
  wheel(m, x, h, z + 1.65, 0.54)
}
export function landmark(m, c) {
  if (c.kind === 'stone' && c.x === -51 && c.z === 14) quarry(m, c.x, c.top, c.z)
  if (c.kind === 'stone' && c.x === -5.8 && c.z === -2.8) relay(m, c.x, c.top, c.z)
  if (c.kind === 'timber' && c.x === 51 && c.z === -14) mill(m, c.x, c.top, c.z)
}
// Surviving segments of the field telephone line, broken between sectors.
// Place posts on wall crests and leave the deployment area unobstructed.
export function telegraph(m, c) {
  if (c.kind !== 'bags' || Math.abs(c.z) < 13 || Math.abs(c.x) < 6 || c.x > 40) return
  const side = Math.sign(c.z),
    x = c.x + c.w * 0.38 * side,
    z = c.z,
    y = c.top
  const h = 4.23 + 0.82 * Math.sin(x),
    dx = Math.sin(z * 0.39 + x) * 0.54
  m.bar(x, y - 0.22, z, x + dx, y + h, z, 0.119, oak, 0.68, 5)
  for (let i = 0; i < 2; i++) {
    const b = y + h - 0.46 - i * 0.49,
      u = x + dx * (0.91 - i * 0.12)
    m.box(u, b, z, 2.31, 0.119, 0.13, oak, 0, 0.22, -dx * 0.19)
    for (const j of [-1, 1])
      m.box(u + j * 0.88, b + 0.095 - j * dx * 0.18, z - j * 0.19, 0.103, 0.182, 0.101, 0x948977)
    const end = [u + side * 0.88, b + 0.16, z - side * 0.18]
    const r = side * (i === 0 ? 4.7 : 3.26)
    // A snapped line drops vertically after curling over itself.
    if (i === 1) {
      const tail = [u + 0.86 * side, y + h - 1.6, z + 0.21]
      wire(m, end, tail, 0.02, 3)
      wire(m, tail, [tail[0] - 0.12, y + 1.16, tail[2] - 0.16], 0.14, 4)
    } else wire(m, end, [u + r, y - 2.22, z + side * 1.84], 1.07, 7)
  }
}

// Low equipment at the feet of firing positions. Only included in the
// nearest terrain detail range and below crouching sight height.
export function positionKit(tile, cover, height) {
  for (const c of cover) {
    if (c.w < 3.6 || c.id % 3 === 0) continue
    const side = Math.sign(c.z) || 1
    const x = c.x - 0.28 * c.w * side,
      z = c.z + side * (c.d * 0.5 + 0.32),
      y = height(x, z)
    const m = tile(x, z)
    // Split lid, two steel straps and a chalk identification stripe.
    const timber = c.id % 2 ? 0x53472d : 0x575439
    m.box(x, y + 0.117, z, 0.81, 0.298, 0.43, timber)
    m.box(x + 0.013, y + 0.277, z, 0.826, 0.04, 0.47, 0x776748, 0, 0.03, 0.026)
    for (const k of [-1, 1]) {
      m.box(x + 0.275 * k, y + 0.161, z, 0.047, 0.318, 0.476, iron)
      m.box(x + 0.039 * k, y + 0.172, z + side * 0.219, 0.032, 0.105, 0.009, 0xb5af87, 0, 0, 0.29)
    }
    if (c.kind === 'bags') {
      m.box(x + 0.716, y + 0.069, z, 0.73, 0.079, 0.263, oak, 0.13, -0.39, 0.12)
      for (let j = 0; j < 4; j++) {
        const start = x - 0.18 + j * 0.083
        m.bar(start, y + 0.306, z - 0.116, start + 0.03 * j, y + 0.31, z + 0.042, 0.016, 0xb39658, 0.87, 4)
      }
    }
  }
}
