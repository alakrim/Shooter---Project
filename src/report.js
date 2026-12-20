import { operations } from './command.js'
import { roles, step, objectives } from './battle.js'
import { icon, symbols } from './icons.js'

// Attribute all squad kills, including any turns the player took as that squad.
export function report(s, frags, online) {
  const seconds = Math.floor(s.tick * step)
  const score = s.score.map((v) => Math.min(100, Math.floor(v)))
  const enemies = s.units.filter((u) => u.side === 1 && u.hp > 0 && u.kind !== 'risen').length
  const result = !s.alive[0]
    ? 'YOUR PLATOON ELIMINATED'
    : !enemies
      ? 'ENEMY PLATOON ELIMINATED'
      : Math.max(...score) >= 100
        ? 'OBJECTIVES SECURED'
        : 'TIME LIMIT'
  // Squads can be any size now, so group the platoon by squad, not by slice.
  const platoon = s.units.slice(0, s.counts?.[0] ?? s.size)
  const squads = []
  for (const u of platoon) (squads[u.squad ?? 0] ??= []).push(u)
  const rows = squads
    .map((squad, i) => {
      if (!squad?.length) return ''
      const { tactic, order } = squad[0]
      const alive = squad.filter((u) => u.hp > 0).length
      return (
        '<tr><td>' +
        icon(symbols[i % symbols.length]) +
        (roles[i]?.name ?? 'Section ' + (i + 1)) +
        '</td><td>' +
        (tactic === 'Hold' ? 'Hold' : tactic + ' → ' + order) +
        '</td><td>' +
        squad.reduce((count, u) => count + u.kills, 0) +
        '</td><td class="' +
        (alive ? '' : 'lost') +
        '">' +
        alive +
        ' / ' +
        squad.length +
        '</td></tr>'
      )
    })
    .join('')
  return (
    '<section id="report"><label>AFTER ACTION / ' +
    (s.mission?.name ?? 'BLACK RIDGE').toUpperCase() +
    '</label><div class="outcome"><h2>' +
    ['VICTORY', 'DEFEAT', 'STALEMATE'][s.winner] +
    '</h2><b>' +
    score[0] +
    ' <small>—</small> <em>' +
    score[1] +
    '</em></b></div><div class="summary">' +
    result +
    ' · ' +
    Math.floor(seconds / 60) +
    ':' +
    String(seconds % 60).padStart(2, '0') +
    ' · ' +
    frags +
    ' PERSONAL KILLS</div><table><thead><tr><th>SQUAD</th><th>ORDER</th><th>KILLS</th><th>ALIVE</th></tr></thead><tbody>' +
    rows +
    '</tbody></table><div class="sectors">' +
    s.flags
      .map(
        (f, i) =>
          '<span>' +
          f.name +
          ' · ' +
          objectives[i].site +
          ' <b>' +
          Math.floor(f.held[0] * step) +
          's</b> / <em>' +
          Math.floor(f.held[1] * step) +
          's</em></span>',
      )
      .join('') +
    '</div><div class="summary">ENEMY · ' +
    operations[s.command.index].name.toUpperCase() +
    (s.command.reserve >= 0 ? '  /  RESERVE → ' + 'ABC'[s.command.reserve] : '') +
    '</div><div class="actions"><button id="leave">' +
    (online ? 'RETURN TO MAP' : 'CHANGE ORDERS') +
    '</button><button class="primary" ' +
    (online ? 'hidden' : '') +
    '>REDEPLOY</button></div></section>'
  )
}
