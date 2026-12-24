// The small sums everything here is made of.
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
export const mix = (a, b, t) => a + (b - a) * t
// An angle, brought back to within half a turn.
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
// From 0 at a to 1 at b, with a soft start and a soft end.
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
// Up and down again within a stretch of something.
export const bump = (a, b, c, d, v) => smooth(a, b, v) * (1 - smooth(c, d, v))
