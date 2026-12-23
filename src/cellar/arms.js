// What a man alone can carry down there. Seconds and metres; `sway` and
// `kick` are radians. `model` is the shape in guns.bin, the revolver has its
// own. Damage is for the chest.
export const arms = {
  revolver: { name: 'Revolver', damage: 58, magazine: 6, spare: 60, every: 0.3, reload: 2.4, spread: 0.012, kick: 0.05, through: 1, found: 12, single: true },
  trenchgun: { name: 'Trench gun', damage: 21, pellets: 8, magazine: 6, spare: 42, every: 0.85, reload: 0.52, shells: true, spread: 0.055, kick: 0.09, through: 1, found: 8, single: true, heavy: 0.95 },
  berthier: { name: 'Berthier carbine', damage: 165, magazine: 5, spare: 40, every: 1.25, reload: 2.5, spread: 0.004, kick: 0.08, through: 3, found: 10, single: true, heavy: 0.96 },
  mp18: { name: 'Bergmann MP 18', damage: 31, magazine: 32, spare: 160, every: 0.13, reload: 2.7, spread: 0.022, kick: 0.018, through: 1, found: 32, heavy: 0.94 },
  chauchat: { name: 'Chauchat', damage: 72, magazine: 20, spare: 80, every: 0.24, reload: 3.4, spread: 0.026, kick: 0.036, through: 2, found: 20, heavy: 0.88 },
  lewis: { name: 'Lewis gun', damage: 58, magazine: 47, spare: 141, every: 0.115, reload: 4.2, spread: 0.028, kick: 0.022, through: 2, found: 47, heavy: 0.82 },
}
export const longGuns = ['trenchgun', 'berthier', 'mp18', 'chauchat', 'lewis']
export const club = { damage: 60, reach: 1.45, every: 0.8, lands: 0.16 }
