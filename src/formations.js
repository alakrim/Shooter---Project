import { plan } from './navigation.js'

// Entries follow the role order on the planning board. Always return fresh orders.
export const formations = [
  {
    name: 'Broad front',
    detail: 'Reset deployment. Screen all three flags and let reserves rotate.',
    orders: plan,
  },
  {
    name: 'Quarry hook',
    detail: 'Swing rifles behind the quarry. Hold the ridge and rush the relay.',
    orders: () => [
      {
        x: -61,
        z: 28,
        flag: 'A',
        via: [
          { x: -59, z: 9 },
          { x: -53, z: -3 },
        ],
      },
      { x: 9, z: 25, flag: 'B' },
      { x: -35, z: 34, tactic: 'Hold', via: [{ x: -35, z: 10 }] },
      { x: -21, z: 24, flag: 'B' },
      { x: -49, z: 24, flag: 'A' },
    ],
  },
  {
    name: 'Twin flanks',
    detail: 'Give up the relay. Dig in at the quarry and attack the mill from two sides.',
    orders: () => [
      { x: -52, z: 26, flag: 'A' },
      {
        x: 61,
        z: 24,
        flag: 'C',
        via: [
          { x: 58, z: 3 },
          { x: 58, z: -12 },
        ],
      },
      { x: 36, z: 27, flag: 'C' },
      { x: -33, z: 33, tactic: 'Hold', via: [{ x: -42, z: 12 }] },
      { x: 48, z: 33, flag: 'C' },
    ],
  },
  {
    name: 'Mill ambush',
    detail: 'Cover the eastern pass with support fire. Send assault behind the mill.',
    orders: () => [
      { x: -9, z: 25, flag: 'B' },
      { x: 62, z: 27, flag: 'C', tactic: 'Flank' },
      { x: 28, z: 26, tactic: 'Hold', via: [{ x: 34, z: 5 }] },
      { x: 7, z: 30, flag: 'B' },
      { x: 46, z: 28, flag: 'C' },
    ],
  },
]
