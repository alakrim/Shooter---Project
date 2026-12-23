import { objectives, roles, step } from './battle.js'
import { squadNames } from './orders.js'
import { later, t } from './words.js'

// How a night between two flags ended, in one line each.
// Kept the place, lost it, they kept it, it is ours.
const sites = {
  A: [later('We kept the quarry'), later('We lost the quarry'), later('They kept the quarry'), later('The quarry is ours')],
  B: [later('We kept the relay'), later('We lost the relay'), later('They kept the relay'), later('The relay is ours')],
  C: [later('We kept the mill'), later('We lost the mill'), later('They kept the mill'), later('The mill is ours')],
}
export function heading(s) {
  if (!s.teams) return [t('The ridge is ours'), t('We lost the ridge'), t('Nobody holds the ridge')][s.winner]
  if (s.winner === 2) return t('Both flags still fly')
  const site = objectives.find((o) => o.name === s.place)?.name
  if (site && s.mode === 'hold') return t(sites[site][s.winner ? 1 : 0])
  if (site) return t(sites[site][s.winner ? 2 : 3])
  if (s.mode === 'hold') return s.winner ? t('We lost the flag') : t('The flag is still up')
  if (s.winner === 0) return t('Their flag is ours')
  return s.mode === 'bases' ? t('We lost the flag') : t('Their flag still flies')
}
function ends(s) {
  if (s.winner === 2) return t('First light, and nobody has won anything. Most nights are like that.')
  if (s.mode === 'hold') return s.winner ? t('They pulled it down.') : t('First light, and they went back where they came from.')
  if (s.winner === 0) return s.mode === 'bases' ? t('It came down before ours did.') : t('It came down before first light.')
  return s.mode === 'bases' ? t('Too many of us were somewhere else.') : t('First light, and everyone still out there had to crawl home.')
}

// What a skirmish cost, squad by squad. Kills count for the squad whoever
// was holding the gun.
export function report(s, frags) {
  const seconds = Math.floor(s.tick * step)
  const score = s.score.map((v) => Math.min(100, Math.floor(v)))
  const how = !s.alive[0]
    ? t('Nobody came back.')
    : !s.alive[1]
      ? t('There is no one left over there.')
      : s.teams
        ? ends(s)
        : Math.max(...score) >= 100
          ? t('The flags decided it, {a} to {b}.', { a: score[0], b: score[1] })
          : t('Time ran out at {a} to {b}.', { a: score[0], b: score[1] })
  // Squads can be any size, so group the platoon by squad, not by slice.
  const platoon = s.units.slice(0, s.counts?.[0] ?? s.size)
  const squads = []
  for (const u of platoon) (squads[u.squad ?? 0] ??= []).push(u)
  const rows = squads
    .map((squad, i) => {
      if (!squad?.length) return ''
      const alive = squad.filter((u) => u.hp > 0).length
      return (
        '<tr><td>' + (s.mission ? t('Section {n}', { n: i + 1 }) : t(squadNames[i] ?? roles[i]?.name)) +
        '</td><td>' + squad.reduce((count, u) => count + u.kills, 0) +
        '</td><td>' + t('{alive} of {all}', { alive, all: squad.length }) + '</td></tr>'
      )
    })
    .join('')
  const took = t('It took {min} min {sec} s.', { min: Math.floor(seconds / 60), sec: seconds % 60 })
  const own = !frags ? t('You killed no one yourself.') : frags === 1 ? t('You killed 1 man yourself.') : t('You killed {n} men yourself.', { n: frags })
  return (
    '<h2>' + heading(s) +
    '</h2><p>' + how + ' ' + took + ' ' + own +
    '</p><table><thead><tr><th>' + t('Squad') + '</th><th>' + t('Killed') + '</th><th>' + t('Came back') + '</th></tr></thead><tbody>' + rows + '</tbody></table>'
  )
}
