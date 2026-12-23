const shapes = {
  frag: '!M12 9V5h8l6 8M20 5a2.8 2.8 0 1 0-5-1M15 9c-12 0-13 20 0 20S27 9 15 9M6 16h18M6 22h18M12 10l-1 9 1 9M18 10l1 9-1 9',
  smoke: '!M8 16h13v13H8zM10 16v-4h9v4M15 12c-9-5 5-7 6-3s10-2 4-6M6 9Q3 3 12 3M9 21h11',
  scope: '!M16 3a13 13 0 1 0 .01 0M16 0v11m0 10v11M0 16h11m10 0h11M15 16h2',
  map: '!M3 7l8-3 10 4 8-3v20l-8 3-10-4-8 3zM11 4v20M21 8v20',
  pause: 'M7 5h6v22H7zM19 5h6v22h-6z',
  bullet: 'M12 10l4-9 4 9v4h-8zM11 15h10v12H11zM11 28h10v2H11z',
  whistle: '!M29 9H15a8.5 8.5 0 1 0 8 11.5V15h6zM14 9V6M8 4l1.5 2.5M2 10l2.5 1.5M14.5 14.7a3.4 3.4 0 1 0 .01 0',
  blade: '!M27 4L11 21l-3-3zM6 15l11 11M9.5 22.5L4 28',
  lamp: '!M8 11h11v16H8zM10.5 11V7.5a3 3 0 0 1 6 0V11M13.5 15.2a3.8 3.8 0 1 0 .01 0M22.5 15l5-2M22.5 19h5.5M22.5 23l5 2',
  dressing: '!M5 10h22v13H5zM5 14h22M16 14v9M10.5 18.5h2M19.5 18.5h2',
  other: '!M4 12h21l-5-5M28 20H7l5 5',
  reload: '!M25 11A10.5 10.5 0 1 0 26.5 17M26 4v8h-8',
  swap: '!M11 8a3.6 3.6 0 1 0 .01 0M4 26c0-9 14-9 14 0M20 9h8l-3-3m3 3-3 3M28 17h-8',
  duck: '!M20 5a2 2 0 1 0 .01 0M16 11l-7 8h11l3 10M10 19l3 8H4M15 13l5 3 7-4',
}
// Four that came with the new front page.
Object.assign(shapes, {
  sound: '!M4 12h5l8-7v22l-8-7H4z M21 11q5 5 0 10M25 7q9 9 0 18',
  mute: '!M4 12h5l8-7v22l-8-7H4z M22 12l8 8m0-8-8 8',
  gear: '!M16 11a5 5 0 1 0 .01 0M16 3v4m0 18v4M3 16h4m18 0h4M6.8 6.8l2.9 2.9m12.6 12.6 2.9 2.9M25.2 6.8l-2.9 2.9M9.7 22.3l-2.9 2.9',
  bolt: 'M18 3L7 18h8l-2 11 12-16h-8z',
})
// Three angles are the most an arm holds. Above that comes a bar, then two.
export function chevrons(rank) {
  const n = Math.min(3, rank),
    bars = rank === 0 ? 1 : Math.max(0, rank - 3)
  const d = Array.from({ length: n }, (_, i) => `M5 ${13 + i * 6}l11-7 11 7`).join('') + Array.from({ length: bars }, (_, i) => `M${rank ? 6 : 10} ${rank ? 29 - i * 5 + (bars > 1 ? 0 : -2) : 16}h${rank ? 20 : 12}`).join('')
  return '<svg aria-hidden="true" viewBox="0 0 32 32"><path fill="none" stroke="currentColor" stroke-width="2.8" d="' + d + '"/></svg>'
}
export function icon(name) {
  const d = shapes[name]
  const style = d.startsWith('!')
    ? 'fill="none" stroke="currentColor" stroke-width="' + (name === 'duck' ? 3.2 : 2.3) + '" stroke-linecap="round" stroke-linejoin="round"'
    : 'fill="currentColor"'
  return '<svg aria-hidden="true" viewBox="0 0 32 32"><path ' + style + ' d="' + d.replace('!', '') + '"/></svg>'
}
