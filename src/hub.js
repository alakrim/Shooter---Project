// The company between battles: the roll, its stores, the men waiting to join
// it and its papers.
import {
  buyGear, buyWeapon, currentPlan, depot, dismiss, duties, dutyOf, equip, fit, hire, mission, missions,
  missionName, newCampaign, ranks, settle, stock, task, toggleMedic, valid,
} from './campaign.js'
import { gear, weapon, weaponIndex, weapons } from './arsenal.js'
import { codex } from './lore.js'
import { heading } from './report.js'
import { chevrons } from './icons.js'
import { $, button, dialog, el, sure } from './ui.js'
import { language, later, t } from './words.js'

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
  list.push(w.pellets ? t('pump action') : w.auto ? t('{n} rounds a minute', { n: rate }) : w.delay >= 1 ? t('single shots') : t('bolt action, {n} a minute', { n: rate }))
  list.push(w.reload === 'single' ? t('loads a round at a time') : w.reload === 'clip' ? t('clips of {n}', { n: w.clip }) : t('{n} s to reload', { n: w.reloadTime.toLocaleString(language) }))
  if (w.jam) list.push(w.jam >= 0.02 ? t('jams often') : t('can jam'))
  if (w.heat) list.push(t('overheats'))
  if (w.brace) list.push(t('needs a rest'))
  if (w.scope) list.push(t('telescopic sight'))
  if (w.pierce) list.push(t('goes through cover'))
  return list
}
const grades = [later('poor'), later('fair'), later('good'), later('very good'), later('exceptional')]
const grade = (v, lo, hi) => t(grades[Math.max(0, Math.min(4, Math.floor(((v - lo) / (hi - lo)) * 5)))])
const numbers = [null, null, later('two'), later('three'), later('four'), later('five'), later('six'), later('seven'), later('eight'), later('nine'), later('ten')]
// One has a sentence of its own; up to ten the number is written out.
const count = (n, one, many) => t(n === 1 ? one : many, { n: numbers[n] ? t(numbers[n]) : n })
const kills = (n) => (n ? count(n, later('one kill'), later('{n} kills')) : t('no kills'))
const battles = (n) => count(n, later('one battle'), later('{n} battles'))
const lostMen = (n) => cap(count(n, later('one man lost.'), later('{n} men lost.')))
const listed = (xs) => (xs.length > 1 ? t('{some} and {last}', { some: xs.slice(0, -1).join(', '), last: xs.at(-1) }) : xs[0])
const cap = (text) => text[0].toUpperCase() + text.slice(1)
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
    words.append(first, el('span', t('{rank}, {duty}', { rank: t(ranks[s.rank].name), duty: t(duties[dutyOf(s)]).toLowerCase() })), el('span', t(weapon(s.weapon).name)))
    b.append(sign, words)
    list.append(b)
  }
  return list
}
const state = (s) =>
  s.status === 'wounded' ? [t('in hospital'), 'hurt'] : s.reserve ? [t('resting'), 'soft'] : c.lead === s.id ? [t('has the whistle'), 'brass'] : s.battles ? [kills(s.kills), ''] : [t('new'), 'soft']
const by = (a, b) => (a.status === 'wounded') - (b.status === 'wounded') || b.rank - a.rank || b.xp - a.xp
function render() {
  const r = root()
  r.className = 'screen ' + tab
  r.replaceChildren()
  const top = el('header')
  const nav = el('nav')
  for (const [id, name] of [['company', later('The company')], ['stores', later('Stores')], ['recruits', later('Recruits')], ['papers', later('Papers')]])
    nav.append(
      button(t(name), () => {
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
  sheet.append(el('h2', missionName(m.name)), el('p', t(m.brief)))
  sheet.append(el('h3', t(task(m))), line(t('Pay if we win'), money(m.reward)), line(t('Fit to fight'), String(ready)))
  if (hurt.length) {
    const who = hurt.map(surname).join(', ')
    sheet.append(el('p', cap(count(hurt.length, later('one man in hospital'), later('{n} men in hospital'))) + ': ' + who + '.', 'soft'))
  }
  sheet.append(
    el('span', '', 'fill'),
    button(m.mode === 'hold' ? t('Plan the defence') : m.mode === 'bases' ? t('Plan the night') : t('Plan the attack'), () => {
      currentPlan(c)
      save()
      go.plan(c)
    }, { kind: 'primary last', off: !ready }),
    button(t('Leave'), go.leave, { kind: 'plain' }),
  )
}

// --- one man
function man(sheet) {
  const s = c.roster.find((v) => v.id === who)
  if (!s) return choose(null)
  const next = ranks[s.rank + 1],
    w = weapon(s.weapon)
  const trade = t('{rank}, {duty}', { rank: t(ranks[s.rank].name), duty: t(duties[dutyOf(s)]).toLowerCase() })
  const record = s.battles ? cap(battles(s.battles)) + ', ' + kills(s.kills) + '.' : t('Has not seen action.')
  const points = next && s.battles ? Math.max(1, next.xp - s.xp) : 0
  const ahead = !points ? '' : ' ' + (points === 1 ? t('{rank} in 1 point.', { rank: t(next.name) }) : t('{rank} in {n} points.', { rank: t(next.name), n: points }))
  sheet.append(el('h2', s.name), el('p', trade + '. ' + record + ahead))
  sheet.append(
    line(t('Aim'), grade(s.aim, 0.9, 1.35)),
    line(t('Nerve'), grade(s.nerve, 0.85, 1.45)),
    line(t('Hands'), grade(s.handling, 0.94, 1.3)),
    line(t('Health'), String(s.maxHp)),
  )
  sheet.append(el('h3', t(w.name)))
  const spare = Object.entries(c.armoury).filter(([id, n]) => n > 0 && id !== s.weapon)
  if (!spare.length) sheet.append(el('p', t('No other guns in the stores.'), 'soft'))
  for (const [id, n] of spare)
    sheet.append(
      button(n > 1 ? t('Give him the {gun} ({n} left)', { gun: t(weapon(id).name), n }) : t('Give him the {gun}', { gun: t(weapon(id).name) }), () => {
        equip(c, s.id, id)
        changed()
      }),
    )
  sheet.append(el('h3', t('Kit')))
  for (const g of gear)
    if (s[g.id]) sheet.append(el('p', t(g.name)))
    else {
      const b = button(t(g.name) + ', ' + money(g.price), () => {
        buyGear(c, s.id, g.id)
        changed()
      }, { off: c.money < g.price })
      b.title = t(g.detail)
      sheet.append(b)
    }
  sheet.append(el('h3', t('Duty')))
  sheet.append(
    button(c.lead === s.id ? t('Carries the whistle') : t('Give him the whistle'), () => {
      c.lead = c.lead === s.id ? undefined : s.id
      changed()
    }, { on: c.lead === s.id }),
    button(s.medic ? t('Take back the medical bag') : t('Give him the medical bag'), () => {
      toggleMedic(c, s.id)
      changed()
    }, { off: !s.medic && dutyOf({ weapon: s.weapon }) !== 0 }),
    button(s.reserve ? t('Bring him back into the line') : t('Rest him next time'), () => {
      s.reserve = !s.reserve
      const plan = currentPlan(c)
      if (s.reserve) delete plan.posts[s.id]
      currentPlan(c)
      changed()
    }),
  )
  if (c.roster.length > 1)
    sheet.append(
      sure(t('Send him home'), t('Send {name} home for good', { name: surname(s) }), () => {
        dismiss(c, s.id)
        currentPlan(c)
        save()
        who = null
        render()
      }),
    )
  sheet.append(button(t('Back to the company'), () => choose(null), { kind: 'plain stay' }))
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
    b.append(el('span', t(g.name)), el('b', open.includes(g) ? money(g.price) : t('later')))
    if (!open.includes(g)) b.classList.add('later')
    sheet.append(b)
  }
  const bench = el('div', '', 'bench')
  const words = el('div')
  words.append(
    el('h2', t(w.name)),
    el('p', t(w.detail)),
    el('p', [t(w.origin), t('{n} damage', { n: w.pellets ? w.pellets + ' × ' + w.damage : w.damage }), w.range + ' m', ...traits(w)].join(', ') + '.', 'soft'),
  )
  if (owned) words.append(el('p', cap(count(owned, later('one in the stores, waiting for a man.'), later('{n} of them in the stores, waiting for a man.'))), 'brass'))
  bench.append(
    words,
    button(available ? t('Buy for {price}', { price: money(w.price) }) : t('Not to be had yet'), () => {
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
    sheet.append(el('h2', t('Nobody waiting')), el('p', t('More men come up the road after the next battle.')))
    return
  }
  const s = c.recruits.find((r) => r.id === who)
  if (!s) {
    sheet.append(el('h2', cap(count(c.recruits.length, later('one volunteer'), later('{n} volunteers')))), el('p', t('They came up from the depot last night. Most are fresh drafts. Now and then an older corporal walks in from the hospital and asks for better pay.')))
    return
  }
  sheet.append(
    el('h2', s.name),
    el('p', s.rank ? t('{rank}, back from hospital. He knows his worth.', { rank: t(ranks[s.rank].name) }) : t('Private. Fresh from the depot.')),
    line(t('Aim'), grade(s.aim, 0.9, 1.35)),
    line(t('Nerve'), grade(s.nerve, 0.85, 1.45)),
    line(t('Hands'), grade(s.handling, 0.94, 1.3)),
    line(t('Health'), String(s.maxHp)),
    el('span', '', 'fill'),
    button(t('Take him on for {price}', { price: money(s.price) }), () => {
      if (!hire(c, s.id)) return
      currentPlan(c)
      save()
      who = null
      render()
    }, { kind: 'primary', off: c.money < s.price || c.roster.length >= 40 }),
    button(t('Back'), () => choose(null), { kind: 'plain' }),
  )
}

// --- papers
const diary = (l) =>
  l.won
    ? l.mode === 'take' ? t('We took it.') : l.mode === 'bases' || l.mode === 'raid' ? t('Their flag came down.') : t('We held.')
    : l.winner === 2 ? t('Nobody won anything.') : l.mode === 'take' ? t('They kept it.') : l.mode === 'raid' ? t('Their flag still flies.') : t('We were driven off.')
function papers(r, sheet) {
  sheet.remove()
  const page = el('article', '', 'papers')
  const part = (title, ...text) => {
    const s = el('section')
    s.append(el('h2', title), ...text.map((line) => el('p', line)))
    page.append(s)
  }
  part(t('War diary'), ...(c.log.length ? c.log.map((l) => missionName(l.mission) + '. ' + diary(l) + ' ' + (l.lost ? lostMen(l.lost) : t('No one lost.'))) : [t('Nothing written yet.')]))
  part(t('Fallen'), ...(c.fallen.length ? c.fallen.map((f) => t('{rank} {name}, at {mission}, after {battles}.', { rank: t(ranks[f.rank].name), name: f.name, mission: missionName(f.mission), battles: battles(f.battles) })) : [t('No names. Long may it last.')]))
  for (const e of codex) part(t(e.title), ...e.text.map((line) => t(line)))
  const end = el('section')
  end.append(
    sure(t('Begin a new campaign'), t('This company will be gone. Begin again'), () => {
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
    el('h2', t('Five men and a ridge')),
    el('p', t(codex[0].text[1])),
    el('p', t('You have five men and five old Lebel rifles, and people who pay in francs and will not say why the ridge matters. Win, and there is money for guns and recruits. Men who live get better. Men who die stay dead.')),
    button(t('Take command'), () => $('#modal').close(), { kind: 'primary' }),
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
  const names = el('div', '', 'names')
  const add = (e, text, tone = '') => {
    const p = el('p', '', tone)
    p.append(el('b', e.name), ' ' + text)
    names.append(p)
  }
  for (const e of report.fallen) add(e, t('was killed.'), 'lost')
  for (const e of report.wounded) add(e, t('was wounded and misses the next battle.'), 'hurt')
  // Only men with news get a line of their own.
  const same = (e) => !e.promoted && !e.kills && !e.boosts.some(Boolean)
  const quiet = report.soldiers.filter(same).map(surname)
  if (quiet.length) names.append(el('p', quiet.length > 1 ? t('{names} came back.', { names: listed(quiet) }) : t('{name} came back.', { name: quiet[0] }), 'wide'))
  for (const e of report.soldiers.filter((v) => !same(v))) {
    const up = e.boosts.filter(Boolean)
    const news = [
      e.promoted ? t('is now {rank}.', { rank: t(e.promoted) }) : t('came back.'),
      e.kills ? cap(kills(e.kills)) + '.' : '',
      up.length ? t('Better {skills}.', { skills: up.map((u) => t(u)).join(', ').toLowerCase() }) : '',
    ]
    add(e, news.filter(Boolean).join(' '), e.promoted ? 'brass' : '')
  }
  if (report.replacements) names.append(el('p', count(report.replacements, later('The depot has sent one conscript to keep the company alive.'), later('The depot has sent {n} conscripts to keep the company alive.'))))
  dialog(
    el('h2', s.retreat ? t('We fell back') : heading(s)),
    el('p', report.fallen.length ? cap(count(report.fallen.length, later('one man will not answer the next roll call.'), later('{n} men will not answer the next roll call.'))) : t('Everyone is accounted for.')),
    names,
    line(t('Paid'), money(report.pay.total)),
    button(t('Back to the company'), () => m.close(), { kind: 'primary' }),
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
