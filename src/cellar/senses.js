import { reached, sees } from './ground.js'

// What the rules ask all the time: how far, which way, who sees whom.
export const step = 1 / 60
const { abs, atan2, cos, hypot, max, min, sin } = Math
export const wrap = (a) => atan2(sin(a), cos(a))
export const clamp = (v, a, b) => max(a, min(b, v))
export const distance = (a, b) => hypot(a.x - b.x, a.z - b.z)
export const eye = 1.62
// `man` is who it happened to, or who did it.
export const tell = (s, kind, more) => s.events.push({ kind, man: s.p.id, ...more })

// --- one man or two ------------------------------------------------------------
// All rules speak of `s.p`: the man they are about at this moment. With two of
// them down there the rules step into the shoes of one and then of the other.
export function as(s, man, f) {
  if (man === s.p) return f(man)
  const { p, field } = s
  s.p = man
  s.field = s.fields[man.id]
  const answer = f(man)
  s.p = p
  s.field = field
  return answer
}
export const upright = (m) => !m.down && !m.out
// Does this hold for either of them?
export const anyone = (s, f) => (s.men.length === 1 ? !!f(s.p) : s.men.some((m) => !m.out && as(s, m, f)))
// Can one of them get there, and how far is it for the nearer one?
export const inside = (s, x, z) => s.fields.some((f, i) => !s.men[i].out && reached(f, x, z))
// The way from one to the other, as a yaw.
export const bearing = (a, b) => atan2(b.x - a.x, a.z - b.z)

// Nine is only ever there for one of the two.
export const nineOf = (s) => (s.nine && s.fear.man === (s.me ?? 0) ? s.nine : null)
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
