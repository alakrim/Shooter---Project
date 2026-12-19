export function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
// Shared by line of sight, hits, AI, props and the triangulated ground.
export const craters = []
const rng = random(115)
for (let i = 0; i < 62; i++) craters.push({ x: rng() * 114 - 57, z: rng() * 80 - 40, r: rng() * 2.2 + 1.6 })
// Shell holes along the approaches are mirrored for both deployment lines.
for (const [x, z, r] of [
  [4.4, 24.2, 2.38],
  [-3.3, 15.4, 2.89],
  [-34.1, 13.2, 2.4],
  [-14.3, 13.2, 2.31],
  [38.5, 15.4, 2.75],
  [26.4, 23.1, 2.66],
]) {
  craters.push({ x, z, r }, { x: -x, z: -z, r })
}
// The reserve line steps back in traverses. Four sunken communication
// trenches join it to the old forward line. The renderer samples this cut too.
export const reserveLine = (x) => 32 + 1.65 * Math.sin(x * 0.19) + 0.56 * Math.sin(x * 0.54)
export const links = [-57, -30, 10, 38]
export const linkX = (base, z) => base + Math.sin(z * 0.47 + base) * 1.46 + 0.12 * (z - 28)
for (const side of [-1, 1]) {
  for (const [x, z, r] of [
    [-60, 47, 3],
    [-32, 44, 2.4],
    [-14, 38, 3],
    [16, 49, 3],
    [48, 41, 3.8],
    [29, 40, 2.6],
    [-39, 52, 4.2],
  ]) {
    craters.push({ x: x * side, z: z * side, r })
  }
}
function earthwork(x, z) {
  const depth = Math.abs(z)
  if (depth < 15 || depth > 51) return 0
  const side = Math.sign(z)
  const d = Math.abs(depth - reserveLine(x * side))
  const cut = Math.min(1, Math.max(0, (2.86 - d) * 0.61))
  const lip = Math.max(0, 1 - Math.abs(d - 3.32) * 0.76)
  let passage = 0
  for (const base of links) {
    const dist = Math.abs(x * side - linkX(base, depth))
    passage = Math.max(passage, Math.min(1, (2.15 - dist) * 0.72, (depth - 15) * 0.27, (51 - depth) * 0.25))
  }
  return 0.49 * lip * (1 - passage) - Math.max(1.48 * cut, 1.18 * passage)
}

function raw(x, z) {
  const edge = Math.max(Math.abs(x) - 71, Math.abs(z) - 65, 0)
  let y =
    0.14 * Math.sin(x * 0.48 + z * 0.24) +
    0.1 * Math.sin(z * 0.77 - x * 0.19) +
    0.23 * Math.sin(x * 0.14 - z * 0.21)
  y +=
    Math.min(7.7, edge * 0.31) *
    (0.86 + 0.27 * Math.cos(x * 0.26 + z * 0.14) + 0.35 * Math.sin(x * 0.13 - z * 0.29))
  y -= Math.max(0, 1 - Math.abs(Math.abs(z) - 19 - Math.sin(x * 0.5)) * 0.44) * 0.81
  y += earthwork(x, z)
  // Two reverse slopes screen lateral movement. The gap on each ridge is
  // a crossing, not a blanket sight penalty. Rays use this exact mesh.
  const side = x < 0 ? -1 : 1
  const bank = Math.abs(Math.abs(x) - 24 - 1.7 * Math.sin(z * 0.21))
  const pass = Math.min(1, Math.max(0, (Math.abs(z * side - 9) - 2.4) / 4))
  const length = Math.min(1, Math.max(0, (30 - Math.abs(z)) / 9))
  if (bank < 6) y += (1 + Math.cos((bank * Math.PI) / 6)) * 1.24 * pass * length
  // A cut in the quarry floor and a sunken approach beside the mill.
  const cut = Math.hypot((Math.abs(x) - 48) / 13, (side * z + 7) / 11)
  if (cut < 1) y -= (1 + Math.cos(cut * Math.PI)) * (side < 0 ? 0.77 : 0.33)
  y -= Math.max(0, 1 - Math.abs(Math.abs(x) - 61 + Math.sin(z * 0.36)) * 0.38) * 0.86
  for (const c of craters) {
    if (Math.abs(x - c.x) > c.r || Math.abs(z - c.z) > c.r) continue
    const l = Math.hypot(x - c.x, z - c.z) / c.r
    if (l < 1) y += l > 0.69 ? (1 - l) * 0.86 : l * 1.35 - 0.68
  }
  return y
}

// Cache once. Interpolate on the same diagonal used in the mesh.
export const gridZ = 75
const data = new Float32Array(153 * (2 * gridZ + 1))
let peak = -Infinity
for (let z = 0; z <= gridZ * 2; z++)
  for (let x = 0; x < 153; x++) {
    const h = (data[x + z * 153] = raw((x - 76) * 1.1, (z - gridZ) * 1.1))
    if (Math.abs(x - 76) <= 48 && Math.abs(z - gridZ) <= 32) peak = Math.max(peak, h)
  }
export function height(x, z) {
  const u = Math.max(0, Math.min(151.99999, x / 1.1 + 76)),
    v = Math.max(0, Math.min(2 * gridZ - 0.00001, z / 1.1 + gridZ))
  const i = Math.floor(u),
    j = Math.floor(v),
    t = i + j * 153,
    a = u - i,
    b = v - j
  if (a + b < 1) return (1 - a - b) * data[t] + a * data[t + 1] + b * data[t + 153]
  return (a + b - 1) * data[t + 154] + (1 - a) * data[t + 153] + (1 - b) * data[t + 1]
}

function crossing(start, direction) {
  if (!direction) return Infinity
  const index = direction > 0 ? Math.floor(start / 1.1) + 1 : Math.ceil(start / 1.1) - 1
  return (index * 1.1 - start) / direction
}

// Each triangle has linear height. Check every crossed edge (including the
// x + z diagonals) so even a grazing shot cannot skip a narrow trench lip.
export function terrainHit(x, y, z, dx, dy, dz, end) {
  if (
    Math.min(y, y + dy * end) > peak &&
    Math.max(Math.abs(x), Math.abs(x + dx * end)) < 52 &&
    Math.max(Math.abs(z), Math.abs(z + dz * end)) < 35
  )
    return end
  const sx = Math.abs(1.1 / dx),
    sz = Math.abs(1.1 / dz),
    sd = Math.abs(1.1 / (dx + dz))
  let tx = crossing(x, dx),
    tz = crossing(z, dz),
    td = crossing(x + z, dx + dz)
  let from = 0,
    above = y - height(x, z)
  if (above <= 0) return 0
  while (from < end) {
    const t = Math.min(tx, tz, td, end)
    const gap = y + dy * t - height(x + dx * t, z + dz * t)
    if (gap <= 0) return from + ((t - from) * above) / (above - gap)
    if (tx === t) tx += sx
    if (tz === t) tz += sz
    if (td === t) td += sd
    from = t
    above = gap
  }
  return end
}
