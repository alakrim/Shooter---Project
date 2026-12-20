import { craters, height, random } from './ground.js'
import { tube } from './models.js'

// Built once at the end of the near-detail buffers. Use a separate stream
// so changing the arrangement never moves planks, walls or collision.
export function aftermath(tile, surface, trench) {
  const rand = random(4719)
  function tuft(x, z, size) {
    if (surface.at(x, z) || height(x, z) < -0.65) return
    const m = tile(x, z)
    const wind = size * (0.15 + rand() * 0.54)
    for (let j = 0; j < 12; j++) {
      const t = j * 2.4,
        dx = Math.sin(t),
        dz = Math.cos(t)
      const reach = size * rand() * 0.53
      const u = x + dx * reach,
        v = z + dz * reach
      const y = height(u, v),
        h = size * (1.17 - 0.53 * rand()) - reach * 0.48
      const w = 0.009 + rand() * 0.014
      const a = [u - w * dz, y - 0.034, v + w * dx],
        b = [u + w * dz, y - 0.034, v - w * dx]
      const tip = [u + dx * reach * 0.72 + wind, y + h, v + dz * reach * 0.76]
      const col = [0x9a7849, 0x867750, 0x625734, 0x6a642e][j % 4]
      m.triangle(a, b, tip, col)
      m.triangle(b, a, tip, col)
      // Dark roots, brighter dry tips. The two faces share the same tint.
      for (let i = m.c.length - 18; i < m.c.length; i++) m.c[i] *= i % 9 < 6 ? 0.37 : 1.55
    }
  }
  for (const c of craters) {
    const a = rand() * 6.28
    for (let i = 0; i < 5; i++) {
      const radius = c.r * (0.82 + rand() * 0.34),
        dir = a + i * 0.26
      tuft(c.x + radius * Math.cos(dir), c.z + radius * Math.sin(dir), 0.16 + rand() * 0.31)
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 112; i++) {
      const x = rand() * 128 - 64
      const z = side * (trench(x) + (i % 2 ? 1 : -1) * (1.77 + rand() * 0.93))
      tuft(x, z, 0.17 + rand() * 0.32)
      if (i % 3 === 0) tuft(x + 0.36, z - 0.16, 0.19)
    }
  }
  // Blast-shattered stumps. Bury each splinter independently on the slope.
  for (let i = 0; i < 53; i++) {
    const x = rand() * 124 - 62,
      z = rand() * 48 - 24
    if (surface.at(x, z)) continue
    const m = tile(x, z),
      y = height(x, z)
    m.add(tube(7, 0.71), x, y - 0.012, z, 0.19, 0.34, 0.163, 0x302a25, 0.05, rand())
    for (let j = 0; j < 7; j++) {
      const t = (j * Math.PI * 2) / 7,
        dx = Math.sin(t),
        dz = Math.cos(t)
      const h = 0.14 + rand() ** 2 * 0.37
      const a = [x + dx * 0.17, y - 0.04, z + dz * 0.17]
      const b = [x + dx * 0.14 + dz * 0.1, y - 0.04, z + dz * 0.14 - dx * 0.1]
      const tip = [x + dx * 0.14 + 0.098 * h, y + h, z + dz * 0.14]
      m.triangle(a, b, tip, 0x483a30)
      m.triangle(b, a, tip, 0xb18a5c)
    }
    const l = rand() * 0.65 + 0.38
    m.bar(x, y + 0.13, z, x + l, height(x + l, z - 0.29), z - 0.29, 0.063, 0x43332a, 0.35, 4)
  }
}

// Corrugated iron patched over the inner face of a breached revetment.
// Follow the plank angle so the folded metal stays against its backing.
export function patchWall(m, x, y, z, edge, angle) {
  const cs = Math.cos(angle),
    sn = Math.sin(angle)
  function point(i, top) {
    const u = i * 0.075 - 0.47
    const d = -edge * (i % 2 ? 0.103 : 0.077)
    const split = i === 11 ? 0.16 : i === 12 ? 0.097 : 0
    return [x + u * cs + d * sn, y + (top ? 0.37 - split - 0.055 * u : -0.44), z - u * sn + d * cs]
  }
  let a = point(0, 0),
    b = point(0, 1)
  for (let i = 1; i <= 16; i++) {
    const p = point(i, 0),
      q = point(i, 1)
    const col = i % 7 === 1 ? 0x76513a : i % 2 ? 0x625c53 : 0x555652
    m.triangle(a, edge > 0 ? b : p, edge > 0 ? p : b, col, 0.7)
    m.triangle(p, edge > 0 ? b : q, edge > 0 ? q : b, col)
    a = p
    b = q
  }
}
