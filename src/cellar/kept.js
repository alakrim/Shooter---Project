// What is remembered about the nights down there, and which places there are.
// Small, because the title screen needs it before anything else is loaded.
export const maps = [{ id: 'mill', name: 'The mill cellar' }, { id: 'quarry', name: 'The chalk quarry' }]
const store = 'ashline.cellar.v1'
export const kept = (() => {
  try {
    return JSON.parse(localStorage.getItem(store)) ?? {}
  } catch {
    return {}
  }
})()
export function keep(change) {
  Object.assign(kept, change)
  try {
    localStorage.setItem(store, JSON.stringify(kept))
  } catch {
    // No storage, no record.
  }
}
// Nights from before there was more than one place.
if (kept.round && !kept.best) keep({ best: { mill: { round: kept.round, killed: kept.killed, out: kept.out } } })
export const records = () => ({ round: Math.max(0, ...Object.values(kept.best ?? {}).map((b) => b.round ?? 0)) })
