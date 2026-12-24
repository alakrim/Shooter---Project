import { create, move } from './battle.js'
import { basePlan } from './orders.js'

export { sizes } from './battle.js'

// Stress the same firefight at every size. The camera soldier stays back,
// and both lines keep fighting at full strength for the whole sample.
export function drill(size) {
  const s = create(basePlan(size), 0x7f43a821, size)
  s.drill = true
  s.tick = 780
  for (const u of s.units) {
    const i = u.id % size,
      sign = u.side ? -1 : 1
    const col = size === 5 ? i * 1.6 - 3.2 : (i % 10) - 4.5,
      row = Math.floor(i / 10)
    u.x = sign * (col * 1.78 + (row % 2) * 0.73)
    u.z = sign * (5.6 + row * 1.55)
    move(u, 0, 0)
    u.waypoints = []
    u.watch = null
    u.precise = u.hush = false
    u.tactic = 'Advance'
    u.gx = u.x * 0.74
    u.gz = sign * (0.9 + 0.74 * row)
  }
  const player = s.units[0]
  player.x = 0
  player.z = 16.8
  const input = { yaw: 0, pitch: -0.112, x: 0, z: 0 }
  return { s, player, input, controls: { 0: input } }
}

export function frameStats(intervals) {
  if (!intervals.length) throw new RangeError('No frames')
  const sorted = intervals.slice().sort((a, b) => a - b)
  const frames = intervals.length,
    ms = intervals.reduce((sum, n) => sum + n, 0)
  return {
    frames,
    ms: Math.round(ms),
    fps: Math.round((10000 * frames) / ms) / 10,
    p95: Math.round(10 * sorted[Math.ceil(frames * 0.95) - 1]) / 10,
    slow: Math.round((100 * intervals.filter((ms) => ms > 1000 / 30).length) / frames),
  }
}
