import { roles, step } from './battle.js'
import { squadNames } from './orders.js'

// What a skirmish cost, squad by squad. Kills count for the squad whoever
// was holding the gun.
export function report(s, frags) {
  const seconds = Math.floor(s.tick * step)
  const score = s.score.map((v) => Math.min(100, Math.floor(v)))
  const how = !s.alive[0]
    ? 'Nobody came back.'
    : s.raid
      ? s.winner === 0 ? 'The command post is ours.' : 'The enemy held their command post until time ran out.'
    : !s.alive[1]
      ? 'There is no one left over there.'
      : Math.max(...score) >= 100
        ? 'The flags decided it, ' + score[0] + ' to ' + score[1] + '.'
        : 'Time ran out at ' + score[0] + ' to ' + score[1] + '.'
  // Squads can be any size, so group the platoon by squad, not by slice.
  const platoon = s.units.slice(0, s.counts?.[0] ?? s.size)
  const squads = []
  for (const u of platoon) (squads[u.squad ?? 0] ??= []).push(u)
  const rows = squads
    .map((squad, i) => {
      if (!squad?.length) return ''
      const alive = squad.filter((u) => u.hp > 0).length
      return (
        '<tr><td>' + (s.mission ? 'Section ' + (i + 1) : (squadNames[i] ?? roles[i]?.name)) +
        '</td><td>' + squad.reduce((count, u) => count + u.kills, 0) +
        '</td><td>' + alive + ' of ' + squad.length + '</td></tr>'
      )
    })
    .join('')
  return (
    '<h2>' + ['The ridge is ours', 'We lost the ridge', 'Nobody holds the ridge'][s.winner] +
    '</h2><p>' + how + ' It took ' + Math.floor(seconds / 60) + ' min ' + (seconds % 60) + ' s. You killed ' + (frags || 'no one') + (frags ? (frags === 1 ? ' man' : ' men') : '') +
    ' yourself.</p><table><thead><tr><th>Squad</th><th>Killed</th><th>Came back</th></tr></thead><tbody>' + rows + '</tbody></table>'
  )
}
