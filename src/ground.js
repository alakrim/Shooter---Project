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
function raw(x, z) {
  const edge = Math.max(Math.abs(x) - 52, Math.abs(z) - 35, 0)
  let y =
    0.14 * Math.sin(x * 0.48 + z * 0.24) +
    0.1 * Math.sin(z * 0.77 - x * 0.19) +
    0.23 * Math.sin(x * 0.14 - z * 0.21)
  y +=
    Math.min(7.7, edge * 0.31) *
    (0.86 + 0.27 * Math.cos(x * 0.26 + z * 0.14) + 0.35 * Math.sin(x * 0.13 - z * 0.29))
  y -= Math.max(0, 1 - Math.abs(Math.abs(z) - 19 - Math.sin(x * 0.5)) * 0.44) * 0.81
  for (const c of craters) {
    if (Math.abs(x - c.x) > c.r || Math.abs(z - c.z) > c.r) continue
    const l = Math.hypot(x - c.x, z - c.z) / c.r
    if (l < 1) y += l > 0.69 ? (1 - l) * 0.86 : l * 1.35 - 0.68
  }
  return y
}

// Cache once. Interpolate on the same diagonal used in the mesh.
const data = new Float32Array(153 * 113)
for (let z = 0; z < 113; z++)
  for (let x = 0; x < 153; x++) data[x + z * 153] = raw((x - 76) * 1.1, (z - 56) * 1.1)
export function height(x, z) {
  const u = Math.max(0, Math.min(151.99999, x / 1.1 + 76)),
    v = Math.max(0, Math.min(111.99999, z / 1.1 + 56))
  const i = Math.floor(u),
    j = Math.floor(v),
    t = i + j * 153,
    a = u - i,
    b = v - j
  if (a + b < 1) return (1 - a - b) * data[t] + a * data[t + 1] + b * data[t + 153]
  return (a + b - 1) * data[t + 154] + (1 - a) * data[t + 153] + (1 - b) * data[t + 1]
}
