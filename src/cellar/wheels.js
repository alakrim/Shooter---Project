import { move } from './ground.js'
import { each, props } from './plan.js'
import { distance, step, tell, upright } from './senses.js'
import { wrap } from '../sums.js'

// The wheelchairs are the only furniture that moves. Whoever walks into one
// pushes it: you, one of them, or somebody you do not see.
const { cos, exp, hypot, min, sin } = Math
export let chairs
each(() => (chairs = props.filter((p) => p.kind === 'wheelchair')))
const round = 0.33
const gap = 0.6

export const standing = () => chairs.map((c) => ({ id: c.id, x: c.x, z: c.z, turn: (c.turn * Math.PI) / 180, vx: 0, vz: 0, spin: 0, gone: 0 }))

function shove(s, c, who, mine) {
  const dx = c.x - who.x,
    dz = c.z - who.z,
    l = hypot(dx, dz)
  if (l >= gap || l < 1e-5) return
  const k = (gap - l) / l,
    x = c.x,
    z = c.z
  move(c, dx * k, dz * k, round, s.doors)
  // It keeps the pace it was pushed at for a while.
  const v = 0.5 / step
  c.vx += ((c.x - x) * v - c.vx) * 0.3
  c.vz += ((c.z - z) * v - c.vz) * 0.3
  // Pushed off its middle it turns.
  c.spin += (dx * cos(c.turn) - dz * sin(c.turn)) * k * 1.2
  if (!mine) return
  // Where it cannot go, you do not go either.
  const left = gap - distance(c, who)
  if (left > 0) move(who, (-dx / l) * left, (-dz / l) * left, 0.27, s.doors)
}

// How loud it was, for those who sleep.
export function wheels(s) {
  let noise = null
  for (const c of s.chairs) {
    for (const p of s.men) if (upright(p) && distance(c, p) < gap) shove(s, c, p, true)
    for (const u of s.dead) if (u.hp > 0 && u.high < 0.5 && u.state !== 'sleep' && Math.abs(u.x - c.x) < gap && Math.abs(u.z - c.z) < gap) shove(s, c, u, false)
    const v = hypot(c.vx, c.vz)
    if (v < 0.02 && Math.abs(c.spin) < 0.01) {
      c.vx = c.vz = c.spin = 0
      continue
    }
    // Wheels run the way they point and drag across it.
    const fx = sin(c.turn),
      fz = cos(c.turn),
      along = c.vx * fx + c.vz * fz
    const free = exp(-step * 0.55),
      hard = exp(-step * 5)
    c.vx = along * fx * free + (c.vx - along * fx) * hard
    c.vz = along * fz * free + (c.vz - along * fz) * hard
    const x = c.x,
      z = c.z
    move(c, c.vx * step, c.vz * step, round, s.doors)
    c.turn = wrap(c.turn + min(3, Math.max(-3, c.spin)) * step)
    c.spin *= exp(-step * 3)
    const way = hypot(c.x - x, c.z - z)
    if (way < v * step * 0.4) {
      c.vx *= 0.6
      c.vz *= 0.6
    }
    c.gone += way
    if (c.gone > 0.42) {
      c.gone = 0
      tell(s, 'roll', { x: c.x, z: c.z, v })
      if (v > 0.5) noise = c
    }
  }
  return noise
}
