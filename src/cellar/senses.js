import { sees } from './ground.js'

// What the rules ask all the time: how far, which way, who sees whom.
export const step = 1 / 60
const { abs, atan2, cos, hypot, max, min, sin } = Math
export const wrap = (a) => atan2(sin(a), cos(a))
export const clamp = (v, a, b) => max(a, min(b, v))
export const distance = (a, b) => hypot(a.x - b.x, a.z - b.z)
export const eye = 1.62
export const tell = (s, kind, more) => s.events.push({ kind, ...more })
// The way from one to the other, as a yaw.
export const bearing = (a, b) => atan2(b.x - a.x, a.z - b.z)

export const lampAt = (s) => (s.p.lamp && s.p.dark <= 0 ? (s.p.cell > 0.2 ? 1 : 0.35 + s.p.cell * 3.25) : 0)
// Is the beam on this spot?
export function lit(s, u, wide = 0.4) {
  const p = s.p
  if (!lampAt(s)) return false
  const d = distance(u, p)
  if (d > 15) return false
  if (d > 0.5 && abs(wrap(bearing(p, u) - p.yaw)) > wide) return false
  return sees(p.x, p.z, u.x, u.z, s.doors)
}
// Is it before his eyes, light or no light?
export const seen = (s, u) => abs(wrap(bearing(s.p, u) - s.p.yaw)) < 0.72 && distance(u, s.p) < 26 && sees(s.p.x, s.p.z, u.x, u.z, s.doors)
