import { trialSeed } from './seeds.js'
import { advance, assign, create, plan, step } from '../src/battle.js'

// Compare the same 24 seeds with different approaches. Time to a battlefield
// shot and time to the player's first wound are intentionally separate.
const trials = 24
const seconds = 22
function run(approach) {
  const shots = [],
    hits = [],
    wounds = []
  for (let i = 0; i < trials; i++) {
    const orders = plan()
    if (approach === 'Front line') for (const p of orders) p.z = 27
    const s = create(orders, trialSeed(i))
    const sprint = approach === 'Sprint forward'
    const moving = sprint || approach === 'Push forward'
    const p = moving || approach === 'Stay crouched' ? s.units[assign(s)] : null
    const inputs = p
      ? { [p.id]: { x: 0, z: moving ? 1 : 0, sprint, crouch: !moving, yaw: p.yaw, pitch: 0 } }
      : {}
    let shot, hit, wound
    while (s.winner < 0 && s.tick < seconds / step) {
      advance(s, inputs)
      for (const e of s.events) {
        if (e.kind === 'shot') shot ??= s.tick
        if (e.kind !== 'hit') continue
        hit ??= s.tick
        if (e.id === p?.id) wound ??= s.tick
      }
      if (shot && hit && (!p || wound)) break
    }
    if (shot) shots.push(shot * step)
    if (hit) hits.push(hit * step)
    if (wound) wounds.push(wound * step)
  }
  const median = (a) => {
    if (!a.length) return '—'
    a.sort((a, b) => a - b)
    const i = Math.floor(a.length / 2)
    return ((a[i] + a[Math.floor((a.length - 1) / 2)]) / 2).toFixed(2)
  }
  return {
    approach,
    'first fire (min)': shots.length ? Math.min(...shots).toFixed(2) : '—',
    'first fire (median)': median(shots),
    'first damage (median)': median(hits),
    'player hit by 22 s': ['Default', 'Front line'].includes(approach) ? '—' : wounds.length,
  }
}
console.log(trials, 'matches per approach. Times in seconds. First two rows are bot-only.')
console.table(['Default', 'Front line', 'Push forward', 'Sprint forward', 'Stay crouched'].map(run))
