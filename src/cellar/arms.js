// What a man alone can carry down there. Seconds and metres; `spread`
// and `kick` are radians. Damage is for the chest.
export const arms = {
  revolver: { name: 'Revolver', damage: 58, magazine: 6, spare: 60, every: 0.3, reload: 2.4, spread: 0.012, kick: 0.05, through: 1, found: 12, single: true, side: true },
  mauser: { name: 'Mauser C96', damage: 62, magazine: 10, spare: 80, every: 0.16, reload: 2.2, spread: 0.014, kick: 0.036, through: 2, found: 20, single: true, side: true },
  trenchgun: { name: 'Trench gun', damage: 21, pellets: 8, magazine: 6, spare: 42, every: 0.85, reload: 0.52, shells: true, spread: 0.055, kick: 0.09, through: 1, found: 8, single: true, heavy: 0.95 },
  berthier: { name: 'Berthier carbine', damage: 165, magazine: 5, spare: 40, every: 1.25, reload: 2.5, spread: 0.004, kick: 0.08, through: 3, found: 10, single: true, heavy: 0.96 },
  mp18: { name: 'Bergmann MP 18', damage: 31, magazine: 32, spare: 160, every: 0.13, reload: 2.7, spread: 0.022, kick: 0.018, through: 1, found: 32, heavy: 0.94 },
  chauchat: { name: 'Chauchat', damage: 72, magazine: 20, spare: 80, every: 0.24, reload: 3.4, spread: 0.026, kick: 0.036, through: 2, found: 20, heavy: 0.88 },
  lewis: { name: 'Lewis gun', damage: 58, magazine: 47, spare: 141, every: 0.115, reload: 4.2, spread: 0.028, kick: 0.022, through: 2, found: 47, heavy: 0.82 },
  // Only the hatch has these.
  flame: { name: 'Wex flame thrower', damage: 26, magazine: 100, spare: 200, every: 0.1, reload: 4.6, spread: 0, kick: 0.002, through: 99, found: 100, heavy: 0.84, flame: 6.4 },
  horn: { name: 'horn', damage: 900, magazine: 1, spare: 9, every: 1.1, reload: 3.2, spread: 0, kick: 0.06, through: 99, found: 4, single: true, heavy: 0.9, horn: 11 },
}
// What the bench in the laboratory makes of a gun.
const tuned = Object.fromEntries(
  Object.entries(arms).map(([id, a]) => [
    id,
    { ...a, damage: a.damage * 2.1, magazine: a.magazine === 1 ? 2 : Math.round(a.magazine * 1.5), spare: Math.round(a.spare * 1.5), through: a.through + 1, reload: a.shells ? a.reload : a.reload * 0.88, every: a.every * 0.92, kick: a.kick * 0.85, found: Math.round(a.found * 1.5) },
  ]),
)
export const stats = (g) => (g.tuned ? tuned : arms)[g.id]
// In the middle of a sentence, and at the start of one.
export const called = (id, first = false) => {
  const n = arms[id].name.replace(/^(Trench|Revolver)/, (v) => v.toLowerCase())
  return first ? n[0].toUpperCase() + n.slice(1) : n
}
export const club = { damage: 60, reach: 1.45, every: 0.8, lands: 0.16 }
