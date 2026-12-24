// The observation cone matches the acquisition threshold in combat.
// Always check terrain, range and weather separately.
export const arcCos = 0.32
export const inArc = (yaw, x, z, d = Math.hypot(x, z)) => x * Math.sin(yaw) - z * Math.cos(yaw) >= arcCos * d
