// The company between battles: the roll, its stores, the men waiting to join
// it and its papers.
import {
  buyGear, buyWeapon, currentPlan, depot, dismiss, duties, dutyOf, equip, fit, hire, mission, missions,
  newCampaign, ranks, settle, stock, task, toggleMedic, valid,
} from './campaign.js'
import { gear, weapon, weaponIndex, weapons } from './arsenal.js'
import { codex } from './lore.js'
import { heading } from './report.js'
import { chevrons } from './icons.js'
import { $, button, dialog, el, sure } from './ui.js'

const store = 'ashline.campaign.v1'
const money = (v) => v + ' fr'
export function loadCampaign() {
  try {
    const c = JSON.parse(localStorage.getItem(store) ?? 'null')
    return valid(c) ? c : null
  } catch {
    return null
  }
}
export function saveCampaign(c) {
  try {
    localStorage.setItem(store, JSON.stringify(c))
  } catch {
    // Storage can be full or disabled; the campaign still runs this session.
  }
}
// How a gun behaves, in the words of someone who has carried it.
export function traits(w) {
  const list = []
  const rate = Math.round(60 / w.delay)
  list.push(w.pellets ? 'pump action' : w.auto ? rate + ' rounds a minute' : w.delay >= 1 ? 'single shots' : 'bolt action, ' + rate + ' a minute')
  list.push(w.reload === 'single' ? 'loads a round at a time' : w.reload === 'clip' ? 'clips of ' + w.clip : w.reloadTime + ' s to reload')
  if (w.jam) list.push(w.jam >= 0.02 ? 'jams often' : 'can jam')
  if (w.heat) list.push('overheats')
  if (w.brace) list.push('needs a rest')
  if (w.scope) list.push('telescopic sight')
  if (w.pierce) list.push('goes through cover')
  return list
}
const grade = (v, lo, hi) => ['poor', 'fair', 'good', 'very good', 'exceptional'][Math.max(0, Math.min(4, Math.floor(((v - lo) / (hi - lo)) * 5)))]
const count = (n, one, many = one + 's') => (n === 1 ? 'one ' + one : ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] ? ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] + ' ' + many : n + ' ' + many)
const cap = (t) => t[0].toUpperCase() + t.slice(1)
const surname = (s) => s.name.split(' ').at(-1)

let c = loadCampaign(),
  go,
  tab = 'company',
  who = null
const root = () => $('#hub')
const save = () => saveCampaign(c)

function line(text, value) {
  const r = el('div', '', 'fact')
  r.append(el('span', text), el('b', value))
  return r
}
// A card for every man: what he is, what he carries, what he has done.
function roll(men, about) {
  const list = el('div', '', 'roll')
  for (const s of men) {
    const b = button('', () => choose(who === s.id ? null : s.id), { on: who === s.id, kind: 'card' })
    const sign = el('i')
    sign.innerHTML = chevrons(s.rank)
    const words = el('div')
    const [text, tone] = about(s)
    const first = el('p')
    first.append(el('b', s.name), el('em', text, tone))
    words.append(first, el('span', ranks[s.rank].name + ', ' + duties[dutyOf(s)].toLowerCase()), el('span', weapon(s.weapon).name))
    b.append(sign, words)
    list.append(b)
  }
  return list
}
const state = (s) =>
  s.status === 'wounded' ? ['in hospital', 'hurt'] : s.reserve ? ['resting', 'soft'] : c.lead === s.id ? ['has the whistle', 'brass'] : s.battles ? [count(s.kills, 'kill'), ''] : ['new', 'soft']
const by = (a, b) => (a.status === 'wounded') - (b.status === 'wounded') || b.rank - a.rank || b.xp - a.xp
function render() {
  const r = root()
  r.className = 'screen ' + tab
  r.replaceChildren()
  const top = el('header')
  const nav = el('nav')
  for (const [id, name] of [['company', 'The company'], ['stores', 'Stores'], ['recruits', 'Recruits'], ['papers', 'Papers']])
    nav.append(
      button(name, () => {
        tab = id
        who = null
        go.gun(id === 'stores' ? weaponIndex(shelf) : null)
        render()
      }, { on: tab === id }),
    )
  top.append(nav, el('b', money(c.money), 'money'))
  const sheet = el('aside', '', 'sheet')
  r.append(top, sheet)
  if (tab === 'company') r.append(roll([...c.roster].sort(by), state))
  if (tab === 'recruits') r.append(roll(c.recruits, (s) => [money(s.price), 'brass']))
  if (tab === 'company') who === null ? orders(sheet) : man(sheet)
  else if (tab === 'stores') stores(sheet)
  else if (tab === 'recruits') recruits(sheet)
  else papers(r, sheet)
}
function choose(id) {
  const at = root().querySelector('.roll')?.scrollTop
  who = id
  render()
  if (at) root().querySelector('.roll').scrollTop = at
}

// --- the next attack
function orders(sheet) {
  const m = mission(c),
    ready = fit(c).length,
    hurt = c.roster.filter((s) => s.status === 'wounded')
  sheet.append(el('h2', m.name), el('p', m.brief))
  sheet.append(el('h3', task(m)), line('Pay if we win', money(m.reward)), line('Fit to fight', String(ready)))
  if (hurt.length) sheet.append(el('p', cap(count(hurt.length, 'man', 'men')) + ' in hospital: ' + hurt.map(surname).join(', ') + '.', 'soft'))
  sheet.append(
    el('span', '', 'fill'),
    button(m.mode === 'hold' ? 'Plan the defence' : m.mode === 'bases' ? 'Plan the night' : 'Plan the attack', () => {
      currentPlan(c)
      save()
      go.plan(c)
    }, { kind: 'primary last', off: !ready }),
    button('Leave', go.leave, { kind: 'plain' }),
  )
}

// --- one man
function man(sheet) {
  const s = c.roster.find((v) => v.id === who)
  if (!s) return choose(null)
  const next = ranks[s.rank + 1],
    w = weapon(s.weapon)
  sheet.append(el('h2', s.name), el('p', ranks[s.rank].name + ', ' + duties[dutyOf(s)].toLowerCase() + '. ' + (s.battles ? cap(count(s.battles, 'battle')) + ', ' + count(s.kills, 'kill') + '.' : 'Has not seen action.') + (next && s.battles ? ' ' + next.name + ' in ' + Math.max(1, next.xp - s.xp) + ' points.' : '')))
  sheet.append(
    line('Aim', grade(s.aim, 0.9, 1.35)),
    line('Nerve', grade(s.nerve, 0.85, 1.45)),
    line('Hands', grade(s.handling, 0.94, 1.3)),
    line('Health', String(s.maxHp)),
  )
  sheet.append(el('h3', w.name))
  const spare = Object.entries(c.armoury).filter(([id, n]) => n > 0 && id !== s.weapon)
  if (!spare.length) sheet.append(el('p', 'No other guns in the stores.', 'soft'))
  for (const [id, n] of spare)
    sheet.append(
      button('Give him the ' + weapon(id).name + (n > 1 ? ' (' + n + ' left)' : ''), () => {
        equip(c, s.id, id)
        changed()
      }),
    )
  sheet.append(el('h3', 'Kit'))
  for (const g of gear)
    if (s[g.id]) sheet.append(el('p', g.name))
    else {
      const b = button(g.name + ', ' + money(g.price), () => {
        buyGear(c, s.id, g.id)
        changed()
      }, { off: c.money < g.price })
      b.title = g.detail
      sheet.append(b)
    }
  sheet.append(el('h3', 'Duty'))
  sheet.append(
    button(c.lead === s.id ? 'Carries the whistle' : 'Give him the whistle', () => {
      c.lead = c.lead === s.id ? undefined : s.id
      changed()
    }, { on: c.lead === s.id }),
    button(s.medic ? 'Take back the medical bag' : 'Give him the medical bag', () => {
      toggleMedic(c, s.id)
      changed()
    }, { off: !s.medic && dutyOf({ weapon: s.weapon }) !== 0 }),
    button(s.reserve ? 'Bring him back into the line' : 'Rest him next time', () => {
      s.reserve = !s.reserve
      const plan = currentPlan(c)
      if (s.reserve) delete plan.posts[s.id]
      currentPlan(c)
      changed()
    }),
  )
  if (c.roster.length > 1)
    sheet.append(
      sure('Send him home', 'Send ' + surname(s) + ' home for good', () => {
        dismiss(c, s.id)
        currentPlan(c)
        save()
        who = null
        render()
      }),
    )
  sheet.append(button('Back to the company', () => choose(null), { kind: 'plain stay' }))
}
function changed() {
  save()
  const keep = root().querySelector('.sheet').scrollTop
  choose(who)
  root().querySelector('.sheet').scrollTop = keep
}

// --- one gun at a time on the bench
let shelf = 'smle'
function stores(sheet) {
  const open = stock(c),
    w = weapon(shelf),
    available = open.includes(w),
    owned = c.armoury[w.id] ?? 0
  for (const g of weapons.filter((v) => v.price)) {
    const b = button('', () => {
      shelf = g.id
      go.gun(weaponIndex(g.id))
      const at = root().querySelector('.sheet').scrollTop
      render()
      root().querySelector('.sheet').scrollTop = at
    }, { on: g.id === shelf, kind: 'item' })
    b.append(el('span', g.name), el('b', open.includes(g) ? money(g.price) : 'later'))
    if (!open.includes(g)) b.classList.add('later')
    sheet.append(b)
  }
  const bench = el('div', '', 'bench')
  const words = el('div')
  words.append(
    el('h2', w.name),
    el('p', w.detail),
    el('p', [w.origin, (w.pellets ? w.pellets + ' × ' + w.damage : w.damage) + ' damage', w.range + ' m', ...traits(w)].join(', ') + '.', 'soft'),
  )
  if (owned) words.append(el('p', cap(count(owned, 'one', 'of them')).replace('One one', 'One') + ' in the stores, waiting for a man.', 'brass'))
  bench.append(
    words,
    button(available ? 'Buy for ' + money(w.price) : 'Not to be had yet', () => {
      if (buyWeapon(c, w.id)) {
        save()
        render()
      }
    }, { kind: 'primary', off: !available || c.money < w.price }),
  )
  root().append(bench)
}

// --- volunteers
function recruits(sheet) {
  if (!c.recruits.length) {
    sheet.append(el('h2', 'Nobody waiting'), el('p', 'More men come up the road after the next battle.'))
    return
  }
  const s = c.recruits.find((r) => r.id === who)
  if (!s) {
    sheet.append(el('h2', cap(count(c.recruits.length, 'volunteer'))), el('p', 'They came up from the depot last night. Most are fresh drafts. Now and then an older corporal walks in from the hospital and asks for better pay.'))
    return
  }
  sheet.append(
    el('h2', s.name),
    el('p', s.rank ? ranks[s.rank].name + ', back from hospital. He knows his worth.' : 'Private. Fresh from the depot.'),
    line('Aim', grade(s.aim, 0.9, 1.35)),
    line('Nerve', grade(s.nerve, 0.85, 1.45)),
    line('Hands', grade(s.handling, 0.94, 1.3)),
    line('Health', String(s.maxHp)),
    el('span', '', 'fill'),
    button('Take him on for ' + money(s.price), () => {
      if (!hire(c, s.id)) return
      currentPlan(c)
      save()
      who = null
      render()
    }, { kind: 'primary', off: c.money < s.price || c.roster.length >= 40 }),
    button('Back', () => choose(null), { kind: 'plain' }),
  )
}

// --- papers
const diary = (l) =>
  l.won
    ? { take: 'We took it.', bases: 'Their flag came down.', raid: 'Their flag came down.' }[l.mode] ?? 'We held.'
    : l.winner === 2 ? 'Nobody won anything.' : { take: 'They kept it.', raid: 'Their flag still flies.' }[l.mode] ?? 'We were driven off.'
function papers(r, sheet) {
  sheet.remove()
  const page = el('article', '', 'papers')
  const part = (title, ...text) => {
    const s = el('section')
    s.append(el('h2', title), ...text.map((t) => el('p', t)))
    page.append(s)
  }
  part('War diary', ...(c.log.length ? c.log.map((l) => l.mission + '. ' + diary(l) + ' ' + (l.lost ? cap(count(l.lost, 'man', 'men')) + ' lost.' : 'No one lost.')) : ['Nothing written yet.']))
  part('Fallen', ...(c.fallen.length ? c.fallen.map((f) => ranks[f.rank].name + ' ' + f.name + ', at ' + f.mission + ', after ' + count(f.battles, 'battle') + '.') : ['No names. Long may it last.']))
  for (const e of codex) part(e.title, ...e.text)
  const end = el('section')
  end.append(
    sure('Begin a new campaign', 'This company will be gone. Begin again', () => {
      c = newCampaign()
      hub.campaign = c
      save()
      tab = 'company'
      who = null
      render()
      intro()
    }),
  )
  page.append(end)
  r.append(page)
}
function intro() {
  dialog(
    el('h2', 'Five men and a ridge'),
    el('p', codex[0].text[1]),
    el('p', 'You have five men and five old Lebel rifles, and people who pay in francs and will not say why the ridge matters. Win, and there is money for guns and recruits. Men who live get better. Men who die stay dead.'),
    button('Take command', () => $('#modal').close(), { kind: 'primary' }),
  )
}

// --- what it cost
function result(s) {
  const report = settle(c, s)
  save()
  tab = 'company'
  who = null
  render()
  const m = $('#modal')
  const list = el('div', '', 'names')
  const add = (e, text, tone = '') => {
    const p = el('p', '', tone)
    p.append(el('b', e.name), ' ' + text)
    list.append(p)
  }
  for (const e of report.fallen) add(e, 'was killed.', 'lost')
  for (const e of report.wounded) add(e, 'was wounded and misses the next battle.', 'hurt')
  // Only men with news get a line of their own.
  const same = (e) => !e.promoted && !e.kills && !e.boosts.some(Boolean)
  const quiet = report.soldiers.filter(same).map(surname)
  if (quiet.length) list.append(el('p', (quiet.length > 1 ? quiet.slice(0, -1).join(', ') + ' and ' + quiet.at(-1) : quiet[0]) + ' came back.', 'wide'))
  for (const e of report.soldiers.filter((v) => !same(v))) {
    const up = e.boosts.filter(Boolean)
    add(e, (e.promoted ? 'is now ' + e.promoted + '. ' : 'came back. ') + (e.kills ? cap(count(e.kills, 'kill')) + '. ' : '') + (up.length ? 'Better ' + up.join(', ').toLowerCase() + '.' : ''), e.promoted ? 'brass' : '')
  }
  if (report.replacements) list.append(el('p', 'The depot has sent ' + count(report.replacements, 'conscript') + ' to keep the company alive.'))
  dialog(
    el('h2', s.retreat ? 'We fell back' : heading(s)),
    el('p', report.fallen.length ? cap(count(report.fallen.length, 'man', 'men')) + ' will not answer the next roll call.' : 'Everyone is accounted for.'),
    list,
    line('Paid', money(report.pay.total)),
    button('Back to the company', () => m.close(), { kind: 'primary' }),
  )
}

export const hub = {
  campaign: c,
  save,
  open(routes) {
    go = routes
    who = null
    tab = 'company'
    const fresh = !c
    if (fresh) {
      c = hub.campaign = newCampaign()
      save()
    }
    render()
    if (fresh) intro()
  },
  debrief(s, routes) {
    go = routes
    result(s)
  },
}
void depot
void missions
