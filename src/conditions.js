// Fixed 30 Hz clock. No dependence on renderer quality or host frame rate.
const saturate = (v) => Math.max(0, Math.min(1, v))
export function rainfall(tick) {
  return 0.63 + 0.25 * Math.sin(tick * 0.012) + 0.12 * Math.cos(tick * 0.027)
}

// An illumination round rises over the line, burns, then gutters out.
// A new round lights a different stretch of the front on each pass.
export function flareAge(tick) {
  return ((tick % 1110) - 330) / 30
}
export function flareLight(tick) {
  const age = flareAge(tick)
  return saturate((age - 0.68) * 7) * saturate((8 - age) / 2.2)
}
export function flareX(tick, age = flareAge(tick)) {
  return [5, -25, 34][Math.floor(tick / 1110) % 3] - 1.15 * age
}

export function fogDensity(tick) {
  const dawn = saturate((680 - tick) / 480)
  return 0.036 + rainfall(tick) * 0.006 + dawn * 0.023 - flareLight(tick) * 0.006
}

// Recognition distance at a fixed silhouette contrast. An illuminated
// position or muzzle flash stands out, while a motionless figure blends in.
const contrast = [0.98, 0.88, 1.05, 1.29, 0.93]
export function recognition(role, tick, target) {
  const lit = flareLight(tick)
  const light = lit ? lit * saturate(1 - Math.abs(target.x - flareX(tick)) / 54) : 0
  const stance = target.crouch ? 0.72 : 1
  const still = target.walking ? 1 : 0.83
  const silhouette = target.recoil > 0.06 ? 1.37 : stance * still
  return (contrast[role] * silhouette * (1 + 0.28 * light)) / fogDensity(tick)
}
