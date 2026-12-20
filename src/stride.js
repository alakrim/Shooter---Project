import { clamp } from './navigation.js'

// Footfalls use the distance integrated by the simulation. Stagger the pairs
// without storing extra animation state in network packets.
export const phase = (unit) => unit.cycle + unit.id * 2.39
export const strideLength = (crouch, sprint = 0) => (crouch ? 0.59 : 1.02 + 0.32 * sprint)
export const footfall = (unit) => Math.floor(phase(unit) / Math.PI)

// One contact, one swing. Over the planted portion subtract exactly as much
// distance as the hip has advanced. Accelerate the return with a cubic ease.
export function stepPose(cycle, sign, stride, weight, out, sprint = 0) {
  const phase = (cycle / Math.PI + (sign < 0 ? 1 : 0)) % 2
  const contact = 0.68 - 0.14 * sprint
  const t = clamp((phase - contact) / (2 - contact), 0, 1)
  const lift = 4 * t * (1 - t)
  const travel = phase < contact ? contact * 0.5 - phase : contact * (t * t * (3 - 2 * t) - 0.5)
  out.forward = (1 - weight) * sign * 0.083 + weight * travel * stride
  out.lift = lift * lift * weight * Math.abs(stride) * (0.23 + 0.039 * sprint)
  out.toe = lift * weight * (t - 0.68) * (1.25 + 0.49 * sprint)
}

// Two rigid links from hip to ankle. Clamp at the reach limit on steep
// crater lips. Angles are measured forward from the downward vertical.
export function solveLeg(drop, forward, out) {
  const reach = clamp(Math.hypot(drop, forward), 0.104, 0.7649)
  const angle = Math.atan2(forward, drop)
  const thigh = 0.425,
    shin = 0.34
  const pivot = (reach * reach + thigh * thigh - shin * shin) / (2 * reach)
  out.upper = angle + Math.acos(clamp(pivot / thigh, -1, 1))
  out.lower = angle - Math.acos(clamp((reach - pivot) / shin, -1, 1))
}
