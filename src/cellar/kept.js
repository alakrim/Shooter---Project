// What is remembered about the nights down there, and which places there are.
// Small, because the title screen needs it before anything else is loaded.
export const maps = [{ id: 'mill', name: 'The mill cellar' }]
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
export const records = () => ({ round: kept.round ?? 0, killed: kept.killed ?? 0 })
