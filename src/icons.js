const shapes = {
  gauge: '!M4 24a14 14 0 1 1 24 0H4M16 20l7-10M6 17h3M10 9l2 3M23 17h3',
  binoculars:
    '!M2 21a6 6 0 1 0 12 0a6 6 0 1 0-12 0M18 21a6 6 0 1 0 12 0a6 6 0 1 0-12 0M2 20 7 6h6l1 15m4 0 1-15h6l5 14M14 13h4m-4 5h4',

  routes: '!M5 27v-6c0-6 10-6 10-12V4M9 10l6-6 6 6M16 27v-4c0-6 11-2 11-9V9m-4 4 4-4 4 4',
  check: '!M4 16l8 8L28 7',
  frag: '!M12 9V5h8l6 8M20 5a2.8 2.8 0 1 0-5-1M15 9c-12 0-13 20 0 20S27 9 15 9M6 16h18M6 22h18M12 10l-1 9 1 9M18 10l1 9-1 9',
  smoke: '!M8 16h13v13H8zM10 16v-4h9v4M15 12c-9-5 5-7 6-3s10-2 4-6M6 9Q3 3 12 3M9 21h11',

  rifle: 'M2 25l9-10-1-2 2-2 2 1L24 3h2l1-2 2 2-3 3 1 1-8 9-3-1-3 3 1 3-3 2-1-2-5 8z M18 15l3 4-3 2-3-4z',
  assault: 'M3 16 16 5l13 11v6L16 11 3 22z M3 25l13-11 13 11v6L16 20 3 31z',
  ammo: 'M4 13l3-7 3 7v12H4z M13 9l3-7 3 7v16h-6z M22 13l3-7 3 7v12h-6z M4 27h6v2H4z M13 27h6v2h-6z M22 27h6v2h-6z',
  scope: '!M16 3a13 13 0 1 0 .01 0M16 0v11m0 10v11M0 16h11m10 0h11M15 16h2',
  plus: 'M11 3h10v8h8v10h-8v8H11v-8H3V11h8z',
  people:
    'M16 4a5 5 0 1 0 .01 0M6 7a4 4 0 1 0 .01 0M26 7a4 4 0 1 0 .01 0M8 27v-4a8 8 0 0 1 16 0v4zM1 25v-4q0-5 7-5-3 4-2 9zM31 25v-4q0-5-7-5 3 4 2 9z',
  person: 'M16 3a6 6 0 1 0 .01 0M5 28v-4a11 9 0 0 1 22 0v4z',
  next: '!M5 5l10 11L5 27M17 5l10 11-10 11',
  random: '!M2 8h4c9 0 10 16 18 16h5l-5-5m5 5-5 5M2 24h4q4 0 7-5M19 12q3-4 5-4h5l-5-5m5 5-5 5',
  sound: '!M4 12h5l8-7v22l-8-7H4z M21 11q5 5 0 10M25 7q9 9 0 18',
  mute: '!M4 12h5l8-7v22l-8-7H4z M22 12l8 8m0-8-8 8',
  help: '!M16 3a13 13 0 1 0 .01 0M12 12a4 4 0 1 1 7 3q-3 2-3 4M16 22v2',
  reset: '!M4 5v9h9 M5 13a11.5 11.5 0 1 1 1 9',
  hand: '!M12 17V5a2 2 0 0 1 5 0v10-4a2 2 0 0 1 5 0v5-3a2 2 0 0 1 5 0v6q0 11-7 11h-4q-3 0-5-3l-7-9q-1-4 3-3l5 5z',
  pause: 'M7 5h6v22H7zM19 5h6v22h-6z',
  bullet: 'M12 10l4-9 4 9v4h-8zM11 15h10v12H11zM11 28h10v2H11z',
  duck: '!M20 5a2 2 0 1 0 .01 0M16 11l-7 8h11l3 10M10 19l3 8H4M15 13l5 3 7-4',
  enemy: 'M16 4l12 5v6L16 10 4 15V9z M16 13l12 5v6l-12-5-12 5v-6z',
  move: '!M6 25l10-18 10 18-10-5z',
  attack: 'M5 24l13-13-2-2 3-3 5 5-3 3-2-2L8 25l-3-1zM27 24L14 11l2-2-3-3-5 5 3 3 2-2 11 13 3-1z',
  shield: 'M16 3L5 7.5v8C5 22.8 9.8 27.6 16 29.5c6.2-1.9 11-6.7 11-14v-8L16 3zm0 3.2l8 3.3v6c0 5.4-3.2 9.1-8 10.9V6.2z',
  retreat: '!M12 8L5 15l7 7M5 15h14c5 0 8 3 8 8v1',
  follow: '!M10 11a4 4 0 1 0 .01 0M4 25v-2a6 6 0 0 1 12 0v2M19 16h8m-4-4 4 4-4 4',
  chevRight: '!M12 7l9 9-9 9',
  chevLeft: '!M20 7l-9 9 9 9',
  zoomIn: '!M14 5a9 9 0 1 0 .01 0M21 21l7 7M14 10v8M10 14h8',
  zoomOut: '!M14 5a9 9 0 1 0 .01 0M21 21l7 7M10 14h8',
  labels: '!M4 9h16l7 7-7 7H4zM10 16h.01',
  back: '!M25 16H7M14 9l-7 7 7 7',
  bolt: 'M18 3L7 18h8l-2 11 12-16h-8z',
}
export const symbols = ['rifle', 'assault', 'ammo', 'scope', 'plus']
export function icon(name) {
  const d = shapes[name] ?? shapes.person
  const style = d.startsWith('!')
    ? 'fill="none" stroke="currentColor" stroke-width="' +
      (['next', 'duck', 'chevRight', 'chevLeft', 'retreat', 'back'].includes(name) ? 3.2 : 2.3) +
      '" stroke-linecap="round" stroke-linejoin="round"'
    : 'fill="currentColor"'
  return (
    '<svg aria-hidden="true" viewBox="0 0 32 32"><path ' + style + ' d="' + d.replace('!', '') + '"/></svg>'
  )
}
// Military rank chevron insignia (Private through Sergeant Major) for character-free service plates.
export function rankInsignia(rank = 0) {
  const chev = (y) => `<path d="M5 ${y}L16 ${y - 6.5}L27 ${y}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square" stroke-linejoin="miter"/>`
  if (rank <= 0) {
    // Private: single quiet service bar
    return '<svg aria-hidden="true" viewBox="0 0 32 24"><path d="M9 13h14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square"/></svg>'
  }
  if (rank === 1) {
    // Lance Corporal: single chevron
    return `<svg aria-hidden="true" viewBox="0 0 32 24">${chev(16)}</svg>`
  }
  if (rank === 2) {
    // Corporal: two chevrons
    return `<svg aria-hidden="true" viewBox="0 0 32 24">${chev(19)}${chev(12.5)}</svg>`
  }
  if (rank === 3) {
    // Sergeant: three chevrons
    return `<svg aria-hidden="true" viewBox="0 0 32 24">${chev(21)}${chev(15)}${chev(9)}</svg>`
  }
  if (rank === 4) {
    // Staff Sergeant: three chevrons + lower rocker bar
    return `<svg aria-hidden="true" viewBox="0 0 32 28">${chev(19)}${chev(13.5)}${chev(8)}<path d="M7 23.5Q16 26.5 25 23.5" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>`
  }
  // Sergeant Major: three chevrons + upper star + lower rocker
  return `<svg aria-hidden="true" viewBox="0 0 32 30">${chev(21)}${chev(15.5)}${chev(10)}<path d="M7 25.5Q16 28.5 25 25.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M16 1.5l1.1 2.4 2.6.3-2 1.8.6 2.5-2.3-1.3-2.3 1.3.6-2.5-2-1.8 2.6-.3z" fill="currentColor"/></svg>`
}
// Clean NATO-inspired tactical unit emblem for the planning map (no character faces or stick figures).
export function figurine(role) {
  const sym = symbols[role] ?? 'rifle'
  const d = shapes[sym] ?? shapes.rifle
  const isStroke = d.startsWith('!')
  const path = isStroke
    ? `<path d="${d.slice(1)}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`
    : `<path d="${d}" fill="currentColor"/>`
  return (
    '<svg aria-hidden="true" viewBox="0 0 36 36">' +
    '<polygon points="18,2 33,10.5 33,25.5 18,34 3,25.5 3,10.5" fill="#0d1419eb" stroke="currentColor" stroke-width="2"/>' +
    '<g transform="translate(8 8) scale(0.625)">' +
    path +
    '</g></svg>'
  )
}


