import { field, clamp, move } from './navigation.js'

// The observation cone matches the acquisition threshold in combat.
// Always check terrain, range and weather separately.
export const arcCos = 0.32
export const inArc = (yaw, x, z, d = Math.hypot(x, z)) => x * Math.sin(yaw) - z * Math.cos(yaw) >= arcCos * d
export function validWatch(v) {
  return (
    Number.isFinite(v?.x) &&
    Math.abs(v.x) <= field.deployX &&
    Number.isFinite(v.z) &&
    Math.abs(v.z) <= field.last &&
    Number.isFinite(v.yaw) &&
    Math.abs(v.yaw) <= Math.PI &&
    typeof v.low === 'boolean'
  )
}
export function watchAt(position, yaw = 0, low = false) {
  const v = {
    x: clamp(position.x, -field.deployX, field.deployX),
    z: clamp(position.z, -field.rear, field.rear),
    yaw,
    low,
  }
  move(v, 0, 0)
  return v
}
