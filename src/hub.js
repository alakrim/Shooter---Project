// Company headquarters between battles: the roster, the quartermaster, the
// recruiting depot, the archive and the next mission's briefing.
import {
  newCampaign,
  valid,
  mission,
  missions,
  ranks,
  duties,
  dutyOf,
  stock,
  buyWeapon,
  equip,
  buyGear,
  toggleMedic,
  hire,
  dismiss,
  settle,
  setup,
  deployed,
  fit,
  currentPlan,
} from './campaign.js'
import { weapons, weapon, gear } from './arsenal.js'
import { codex } from './lore.js'
import { icon, symbols, rankInsignia } from './icons.js'

const store = 'ashline.campaign.v1'
const $ = (q) => document.querySelector(q)
const money = (v) => v + ' fr'
const esc = (t) =>
  String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch])

// Character-free military service insignia plate: rank chevrons, role emblem and serial tag.
function servicePlate(s) {
  const cls =
    'insignia' + (s.rank >= 2 ? ' veteran' : '') + (s.status === 'wounded' ? ' wounded' : '')
  const serial = 'AS-' + String(s.id).padStart(3, '0')
  return (
    '<span class="' +
    cls +
    '" aria-hidden="true"><span class="ins-rank">' +
    rankInsignia(s.rank) +
    '</span><span class="ins-role">' +
    icon(symbols[dutyOf(s)]) +
    '</span><span class="ins-serial">' +
    serial +
    '</span></span>'
  )
}
function profile(w) {
  const row = (weapons.indexOf(w) * 100) / (weapons.length - 1)
  return '<div class="profile" aria-hidden="true"><i style="background-position:0 ' + row + '%"></i></div>'
}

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

// Plain-language handling notes for the quartermaster's ledger.
export function traits(w) {
  const list = []
  const rate = Math.round(60 / w.delay)
  list.push(w.auto ? rate + ' rpm automatic' : w.delay >= 1 ? 'single shot' : 'bolt · ' + rate + ' rpm')
  list.push(
    w.reload === 'single'
      ? 'loads one round at a time'
      : w.reload === 'clip'
        ? w.clip + '-round clips'
        : w.reloadTime + ' s reload',
  )
  if (w.pellets) list.push(w.pellets + ' pellets per shell')
  if (w.jam) list.push(w.jam >= 0.02 ? 'prone to jams' : 'occasional jams')
  if (w.heat) list.push('barrel overheats')
  if (w.brace) list.push('best fired braced')
  if (w.scope) list.push('optical scope')
  if (w.pierce) list.push('punches through cover')
  return list
}
function stat(label, value, max, min = 0.8, text) {
  const pct = Math.max(4, Math.min(100, ((value - min) / (max - min)) * 100))
  return (
    '<div class="stat"><span>' +
    label +
    '</span><i><b style="width:' +
    pct +
    '%"></b></i><em>' +
    (text ?? value.toFixed(2)) +
    '</em></div>'
  )
}
const gunStats = (w) =>
  stat(
    'Damage',
    w.damage * (w.pellets ?? 1),
    160,
    0,
    String(w.pellets ? w.pellets + '×' + w.damage : w.damage),
  ) +
  stat('Range', w.range, 70, 0, w.range + ' m') +
  stat('Magazine', w.magazine, 100, 0, String(w.magazine)) +
  stat('Handling', w.speed ?? 1, 1.05, 0.7, Math.round((w.speed ?? 1) * 100) + '%')

export function campaignHub({ onDeploy, onLeave, onHome, modal }) {
  let c = loadCampaign()
  let tab = 'company'
  const root = $('#hub')
  function save() {
    saveCampaign(c)
  }
  function header() {
    const m = mission(c)
    const chapter =
      c.chapter < missions.length ? 'OPERATION ' + (c.chapter + 1) + ' / ' + missions.length : 'ENDLESS FRONT'
    root.querySelector('.bar').innerHTML =
      (onHome ? '<button id="hub-home" class="ghost-back">' + icon('back') + '<span>MODES</span></button>' : '') +
      '<h1><i class="brand"></i>ASHLINE COMPANY</h1><span class="funds">' +
      money(c.money) +
      '</span><span class="bar-stat">' +
      fit(c).length +
      ' FIT · ' +
      c.roster.length +
      ' ON ROLL</span><button id="hub-leave">SKIRMISH</button>'
    if (onHome) {
      $('#hub-home').onclick = () => {
        root.hidden = true
        onHome()
      }
    }
    $('#hub-leave').onclick = () => {
      root.hidden = true
      onLeave()
    }
    const count = deployed(c).length
    const spec = setup(c)
    root.querySelector('.brief').innerHTML =
      '<button class="read-brief" aria-label="Read the full mission briefing"><label>' +
      chapter +
      '</label><h2>' +
      esc(m.name) +
      '</h2><p>' +
      esc(m.brief) +
      '</p><small>' +
      count +
      ' deployed · roughly ' +
      spec.enemy.count +
      ' hostiles' +
      ' · ' +
      money(m.reward) +
      ' base pay</small><span>FULL BRIEFING ' +
      icon('next') +
      '</span></button><button class="primary" id="deploy"' +
      (count ? '' : ' disabled') +
      '>PLAN DEPLOYMENT ' +
      icon('next') +
      '</button>'
    root.querySelector('.read-brief').onclick = () => {
      modal.innerHTML =
        '<label>' +
        chapter +
        '</label><h2>' +
        esc(m.name) +
        '</h2><p>' +
        esc(m.brief) +
        '</p><button class="primary">BACK TO COMPANY</button>'
      modal.querySelector('button').onclick = () => modal.close()
      modal.showModal()
    }
    $('#deploy').onclick = () => {
      root.hidden = true
      onDeploy(c)
    }
  }
  function tabs() {
    const nav = root.querySelector('nav')
    nav.innerHTML = ''
    for (const [id, name, count] of [
      ['company', 'Company', c.roster.length],
      ['quartermaster', 'Quartermaster', null],
      ['depot', 'Depot', c.recruits.length],
      ['archive', 'Archive', null],
    ]) {
      const b = document.createElement('button')
      b.innerHTML = name + (count !== null ? ' <em>' + count + '</em>' : '')
      b.setAttribute('aria-pressed', String(tab === id))
      b.onclick = () => {
        tab = id
        render()
      }
      nav.append(b)
    }
  }
  function card(s, extra = '') {
    const w = weapon(s.weapon)
    const next = ranks[s.rank + 1]
    const tags = []
    if (s.status === 'wounded') tags.push('<em class="hurt">WOUNDED</em>')
    if (s.reserve) tags.push('<em>RESERVE</em>')
    return (
      '<button class="soldier" data-id="' +
      s.id +
      '">' +
      servicePlate(s) +
      '<div><strong>' +
      ranks[s.rank].short +
      ' ' +
      esc(s.name) +
      '</strong><small>' +
      duties[dutyOf(s)] +
      ' · ' +
      w.name +
      '</small><span class="tags">' +
      tags.join('') +
      '</span>' +
      (next
        ? '<i class="xp"><b style="width:' +
          Math.min(100, ((s.xp - ranks[s.rank].xp) / (next.xp - ranks[s.rank].xp)) * 100) +
          '%"></b></i>'
        : '') +
      '</div>' +
      extra +
      '</button>'
    )
  }
  function company(pane) {
    pane.innerHTML =
      '<div class="cards roll">' +
      c.roster
        .map((s) => card(s, '<span class="record">' + s.kills + ' K · ' + s.battles + ' B</span>'))
        .join('') +
      '</div>'
    for (const el of pane.querySelectorAll('.soldier')) el.onclick = () => soldierSheet(Number(el.dataset.id))
  }
  function soldierSheet(id) {
    const s = c.roster.find((v) => v.id === id)
    if (!s) return
    const w = weapon(s.weapon)
    const next = ranks[s.rank + 1]
    modal.innerHTML =
      '<label>' +
      ranks[s.rank].name.toUpperCase() +
      ' · ' +
      duties[dutyOf(s)].toUpperCase() +
      '</label><h2>' +
      esc(s.name) +
      '</h2>' +
      profile(w) +
      '<div class="stats">' +
      stat('Aim', s.aim, 1.35) +
      stat('Nerve', s.nerve, 1.45) +
      stat('Handling', s.handling, 1.3) +
      stat('Pace', s.pace, 1.12, 0.9) +
      stat('Health', s.maxHp, 165, 60, String(s.maxHp)) +
      '</div><p>' +
      s.battles +
      ' battles · ' +
      s.kills +
      ' kills · ' +
      s.xp +
      ' XP' +
      (next ? ' · ' + next.name + ' at ' + next.xp : '') +
      (s.status === 'wounded' ? ' · <strong>Wounded, back after the next mission</strong>' : '') +
      '</p><h3>' +
      w.name +
      '</h3><p class="note">' +
      traits(w).join(' · ') +
      '</p><div class="choices" id="arms"></div><h3>Kit</h3><div class="choices" id="kit"></div><div class="choices" id="duty"></div><button class="primary">BACK</button>'
    const arms = $('#arms')
    const racks = Object.entries(c.armoury).filter(([gid, n]) => n > 0 && gid !== s.weapon)
    if (!racks.length)
      arms.innerHTML = '<small>Nothing spare on the rack right now. Pick up another weapon from the quartermaster first.</small>'
    for (const [gid, n] of racks) {
      const b = document.createElement('button')
      b.textContent = 'Take ' + weapon(gid).name + ' (' + n + ')'
      b.onclick = () => {
        equip(c, s.id, gid)
        save()
        soldierSheet(id)
        render()
      }
      arms.append(b)
    }
    const kit = $('#kit')
    for (const g of gear) {
      const b = document.createElement('button')
      b.innerHTML = s[g.id] ? '✓ ' + g.name : g.name + ' · ' + money(g.price)
      b.title = g.detail
      b.disabled = !!s[g.id] || c.money < g.price
      b.onclick = () => {
        buyGear(c, s.id, g.id)
        save()
        soldierSheet(id)
        render()
      }
      kit.append(b)
    }
    const duty = $('#duty')
    const medic = document.createElement('button')
    medic.textContent = s.medic ? 'Stand down as medic' : 'Carry the medical bag'
    medic.disabled = !s.medic && dutyOf({ weapon: s.weapon }) !== 0
    medic.onclick = () => {
      toggleMedic(c, s.id)
      save()
      soldierSheet(id)
      render()
    }
    const bench = document.createElement('button')
    bench.textContent = s.reserve ? 'Return to the line' : 'Keep in reserve'
    bench.onclick = () => {
      s.reserve = !s.reserve
      const plan = currentPlan(c)
      if (s.reserve) delete plan.posts[s.id]
      currentPlan(c)
      save()
      soldierSheet(id)
      render()
    }
    const leave = document.createElement('button')
    leave.textContent = 'Discharge'
    leave.disabled = c.roster.length <= 1
    leave.onclick = () => {
      leave.textContent = 'Tap again to discharge ' + s.name
      leave.onclick = () => {
        dismiss(c, s.id)
        currentPlan(c)
        save()
        modal.close()
        render()
      }
    }
    duty.append(medic, bench, leave)
    modal.querySelector('.primary').onclick = () => modal.close()
    if (!modal.open) modal.showModal()
  }
  function quartermaster(pane) {
    const open = stock(c)
    pane.innerHTML =
      '<p class="lead">Sergeant Corrigan keeps a back room full of rifles, carbines and captured automatics. Anything you buy goes onto the company rack until you assign it from a soldier’s sheet; helmets, plates and extra grenades are issued to each man individually.</p><div class="cards wide"></div>'
    const list = pane.querySelector('.cards')
    for (const w of weapons) {
      if (!w.price) continue
      const available = open.includes(w)
      const owned = c.armoury[w.id] ?? 0
      const el = document.createElement('div')
      el.className = 'gun' + (available ? '' : ' locked')
      el.innerHTML =
        '<div><strong>' +
        w.name +
        '</strong><small>' +
        w.origin +
        ' · ' +
        w.kind +
        (owned ? ' · ' + owned + ' on rack' : '') +
        '</small>' +
        profile(w) +
        '<p>' +
        w.detail +
        '</p><div class="stats">' +
        gunStats(w) +
        '</div><small class="note">' +
        traits(w).join(' · ') +
        '</small></div>'
      const b = document.createElement('button')
      b.className = 'buy'
      b.textContent = available ? 'BUY · ' + money(w.price) : 'NOT YET IN STOCK'
      b.disabled = !available || c.money < w.price
      b.onclick = () => {
        if (buyWeapon(c, w.id)) {
          save()
          render()
        }
      }
      el.append(b)
      list.append(el)
    }
  }
  function depot(pane) {
    pane.innerHTML =
      '<p class="lead">Replacements and transfer requests turn up here after every fight. Most are fresh drafts, though once things heat up you will occasionally spot an older corporal out of hospital asking for better pay.</p><div class="cards"></div>'
    const list = pane.querySelector('.cards')
    if (!c.recruits.length)
      list.innerHTML = '<p class="lead">Nobody is waiting at the depot right now. Check back after the next action.</p>'
    for (const r of c.recruits) {
      const el = document.createElement('div')
      el.className = 'recruit'
      el.innerHTML =
        card(r) +
        '<div class="stats">' +
        stat('Aim', r.aim, 1.35) +
        stat('Nerve', r.nerve, 1.45) +
        stat('Handling', r.handling, 1.3) +
        stat('Health', r.maxHp, 165, 60, String(r.maxHp)) +
        '</div>'
      const b = document.createElement('button')
      b.className = 'buy'
      b.textContent = 'ENLIST · ' + money(r.price)
      b.disabled = c.money < r.price || c.roster.length >= 40
      b.onclick = () => {
        if (hire(c, r.id)) {
          currentPlan(c)
          save()
          render()
        }
      }
      el.append(b)
      list.append(el)
    }
  }
  function archive(pane) {
    pane.innerHTML =
      '<div class="archive-grid">' +
      codex
        .map(
          (e) =>
            '<article><h3>' +
            e.title +
            '</h3>' +
            e.text.map((t) => '<p>' + t + '</p>').join('') +
            '</article>',
        )
        .join('') +
      '<article><h3>Roll of Honour</h3>' +
      (c.fallen.length
        ? c.fallen
            .map(
              (f) =>
                '<p>' +
                ranks[f.rank].short +
                ' ' +
                esc(f.name) +
                ' · ' +
                f.kills +
                ' kills · lost at ' +
                esc(f.mission) +
                '</p>',
            )
            .join('')
        : '<p>No losses recorded so far.</p>') +
      '</article><article><h3>War Diary</h3>' +
      (c.log.length
        ? c.log
            .map(
              (l) =>
                '<p>' +
                esc(l.mission) +
                ' · ' +
                (l.won ? 'Held' : 'Driven back') +
                ' · ' +
                money(l.pay) +
                ' · ' +
                l.lost +
                ' lost</p>',
            )
            .join('')
        : '<p>No entries logged yet.</p>') +
      '</article></div><div class="archive-foot"><button id="restart">START A NEW CAMPAIGN</button></div>'
    $('#restart').onclick = () => {
      $('#restart').textContent = 'TAP AGAIN TO ERASE THIS COMPANY'
      $('#restart').onclick = () => {
        c = newCampaign()
        save()
        tab = 'company'
        render()
      }
    }
  }
  function render() {
    header()
    tabs()
    const pane = root.querySelector('.pane')
    pane.scrollTop = 0
    ;({ company, quartermaster, depot, archive })[tab](pane)
  }
  return {
    get campaign() {
      return c
    },
    open() {
      c ??= loadCampaign()
      if (!c) {
        c = newCampaign()
        save()
        root.hidden = false
        render()
        intro()
        return
      }
      root.hidden = false
      render()
    },
    save,
    // Settle the battle, save, and show what it cost and what it earned.
    debrief(s) {
      const name = mission(c).name
      const report = settle(c, s)
      save()
      root.hidden = false
      tab = 'company'
      render()
      const line = (e) =>
        '<li><strong>' +
        esc(e.name) +
        '</strong> · ' +
        e.kills +
        ' kills · +' +
        e.xp +
        ' XP' +
        (e.promoted ? ' · <b class="up">promoted ' + e.promoted + '</b>' : '') +
        (e.boosts.length ? ' · ' + e.boosts.filter(Boolean).join(', ') + ' up' : '') +
        '</li>'
      modal.innerHTML =
        '<label>AFTER ACTION / ' +
        esc(name).toUpperCase() +
        '</label><h2>' +
        (report.won ? 'VICTORY' : report.winner === 2 ? 'STALEMATE' : 'DRIVEN BACK') +
        '</h2><p>Base pay ' +
        money(report.pay.base) +
        ' · bounties ' +
        money(report.pay.kills) +
        ' · ground ' +
        money(report.pay.flags) +
        ' · <strong>' +
        money(report.pay.total) +
        '</strong></p>' +
        (report.soldiers.length
          ? '<h3>Returned fit</h3><ul>' + report.soldiers.map(line).join('') + '</ul>'
          : '') +
        (report.wounded.length ? '<h3>Wounded</h3><ul>' + report.wounded.map(line).join('') + '</ul>' : '') +
        (report.fallen.length
          ? '<h3>Killed in action</h3><ul class="fallen">' + report.fallen.map(line).join('') + '</ul>'
          : '') +
        (report.replacements
          ? '<p>The depot sent over ' + report.replacements + ' fresh replacements so the company can still field a section.</p>'
          : '') +
        '<button class="primary">RETURN TO COMPANY</button>'
      modal.classList.add('debrief')
      modal.addEventListener('close', () => modal.classList.remove('debrief'), { once: true })
      modal.querySelector('.primary').onclick = () => modal.close()
      if (!modal.open) modal.showModal()
    },
  }
  function intro() {
    modal.innerHTML =
      '<label>PICARDY, NOVEMBER 1917 · BLACK RIDGE</label><h2>THE ASHLINE COMPANY</h2>' +
      codex[0].text.map((t) => '<p>' + t + '</p>').join('') +
      '<p>You start with five riflemen, five worn Lebel rifles, and orders from a liaison office that pays in francs and answers very few questions. Hold ground to bring in Bureau pay, pick up better weapons from Sergeant Corrigan, and fill empty bunks at the depot. Men who make it back steady their nerves and earn promotion; anyone killed out on the chalk is gone for good.</p><button class="primary">TAKE COMMAND</button>'
    modal.querySelector('.primary').onclick = () => modal.close()
    modal.showModal()
  }
}
