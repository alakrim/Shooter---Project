import { plan, field, clamp, move } from './navigation.js'
import { defaultSkirmishPlan } from './tactics.js'
import { watchAt } from './watch.js'

const clampSlot = (anchor, dx, dz) => {
  const p = { x: clamp(anchor.x + dx, -field.deployX, field.deployX), z: clamp(anchor.z + dz, field.front, field.rear) }
  move(p, 0, 0)
  return { dx: Math.round((p.x - anchor.x) * 100) / 100, dz: Math.round((p.z - anchor.z) * 100) / 100 }
}

// Entries follow the role order on the planning board. Always return fresh orders.
export const formations = [
  {
    name: 'Broad front',
    detail: 'Reset to a balanced line covering all three flags, letting spare sections shift wherever the pressure lands.',
    orders: plan,
  },
  {
    name: 'Quarry hook',
    detail: 'Work the riflemen around behind the sunken quarry while support pins the ridge and assault pushes the relay.',
    orders: () => [
      {
        x: -61,
        z: 39,
        flag: 'A',
        via: [
          { x: -59, z: 9 },
          { x: -53, z: -3 },
        ],
      },
      { x: 9, z: 36, flag: 'B' },
      { x: -35, z: 45, tactic: 'Hold', via: [{ x: -35, z: 10 }] },
      { x: -21, z: 35, flag: 'B' },
      { x: -49, z: 35, flag: 'A' },
    ],
  },
  {
    name: 'Twin flanks',
    detail: 'Leave the open centre alone, dig in along the quarry rim, and squeeze the mill from both edges.',
    orders: () => [
      { x: -52, z: 37, flag: 'A' },
      {
        x: 61,
        z: 35,
        flag: 'C',
        via: [
          { x: 58, z: 3 },
          { x: 58, z: -12 },
        ],
      },
      { x: 36, z: 38, flag: 'C' },
      { x: -33, z: 44, tactic: 'Hold', via: [{ x: -42, z: 12 }] },
      { x: 48, z: 44, flag: 'C' },
    ],
  },
  {
    name: 'Mill ambush',
    detail: 'Set up heavy fire across the eastern pass so the assault squad can slip behind the mill under cover.',
    orders: () => [
      { x: -9, z: 36, flag: 'B' },
      { x: 62, z: 38, flag: 'C', tactic: 'Flank' },
      { x: 28, z: 37, tactic: 'Hold', via: [{ x: 34, z: 5 }] },
      { x: 7, z: 41, flag: 'B' },
      { x: 46, z: 39, flag: 'C' },
    ],
  },
  {
    name: 'Ridge overwatch',
    detail: 'Spread out with custom lanes across the ridge: flank the quarry, suppress the relay, watch the mill, and keep medics trailing the push.',
    orders: (size = 25) => defaultSkirmishPlan(size),
  },
  {
    name: 'Buddy pairs',
    detail: 'Pair soldiers up so nobody crosses no-man’s-land alone, backed by crouched covering fire and medic escorts.',
    orders: (size = 25) => {
      const n = Math.max(1, Math.floor(size / 5))
      const anchors = [
        { x: -48, z: 40, flag: 'A', tactic: 'Advance' },
        { x: -12, z: 38, flag: 'B', tactic: 'Advance' },
        { x: 6, z: 44, flag: 'B', tactic: 'Hold' },
        { x: 46, z: 41, flag: 'C', tactic: 'Hold' },
        { x: 26, z: 39, flag: 'C', tactic: 'Advance' },
      ]
      return anchors.map((sq, k) => ({
        ...sq,
        slots: Array.from({ length: n }, (_, i) => {
          if (i === 2) return { dx: 0, dz: 0 }
          const base = clampSlot(sq, ((i % 5) - 2) * 2.6, Math.floor(i / 5) * 2.4 + (i % 2) * 1.4)
          if (k === 2 && i === 0)
            return { ...base, watch: watchAt({ x: 4, z: 26 }, 0.05, true), order: { action: 'suppress', flag: 'B' } }
          if (k === 3 && i === 0)
            return { ...base, watch: watchAt({ x: 48, z: 34 }, -0.08, true), order: { action: 'defend', low: true } }
          if (k === 4 && i === 0 && n >= 1)
            return { ...base, order: { action: 'heal', follow: { squad: 1, member: 0 } } }
          if (i === 1 || i === 4)
            return { ...base, order: { action: k === 4 ? 'heal' : undefined, follow: { squad: k, member: i - 1 } } }
          return base
        }),
      }))
    },
  },
]

