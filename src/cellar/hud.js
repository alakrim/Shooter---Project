import { el } from '../ui.js'
import { icon } from '../icons.js'
import { t } from '../words.js'
import { called, stats } from './arms.js'
import { map } from './plan.js'
import { bleeds, distance, purpose } from './sim.js'
import './cellar.css'

// The little that is on screen down there. Rounds are chalk strokes on the
// wall of the picture, everything else is a word or a number you need now.
// A line of the rules in the player's own language: { text, gun, at, n }.
export const phrase = (v) => t(v.text, { gun: v.gun && t(called(v.gun)), room: v.at && t(v.at), n: v.n })
const bottle = '<svg viewBox="0 0 12 26"><path d="M4.5 1h3v6c0 2.4 3 2.6 3 6v10.5a1.5 1.5 0 0 1-1.5 1.5h-6A1.5 1.5 0 0 1 1.5 23.5V13c0-3.4 3-3.6 3-6z"/></svg>'

// Strokes in fives, the way a man on guard counts nights.
export function tally(n) {
  let d = '',
    x = 6
  const wob = (k) => (Math.abs(Math.sin(k * 127.1 + 3.7) * 43758.5) % 1) * 3 - 1.5
  for (let i = 0; i < n; i++) {
    const k = i % 5
    if (k < 4) {
      d += 'M' + (x + wob(i)).toFixed(1) + ' ' + (5 + wob(i + 40)).toFixed(1) + 'L' + (x + wob(i + 80)).toFixed(1) + ' ' + (29 + wob(i + 9)).toFixed(1)
      x += 8
    } else {
      d += 'M' + (x - 38).toFixed(1) + ' ' + (25 + wob(i)).toFixed(1) + 'L' + (x + 1).toFixed(1) + ' ' + (8 + wob(i + 3)).toFixed(1)
      x += 10
    }
  }
  return '<svg viewBox="0 0 ' + x + ' 34" style="width:' + (x / 34).toFixed(2) + 'em" role="img" aria-label="' + t('Round {n}', { n }) + '"><path d="' + d + '"/></svg>'
}

export function createHud() {
  const root = el('section')
  root.id = 'cellar'
  root.innerHTML =
    '<div class="field"></div><div class="mark"></div><div class="from"></div><div class="lies" hidden>' + icon('dressing') + '<b></b></div>' +
    '<div class="round"></div><div class="lines"><p class="goal"></p><p class="job"></p><p class="mate" hidden><span></span><i></i></p></div><p class="say" role="status"></p>' +
    '<div class="ebbs" hidden><b></b><i></i><span></span></div>' +
    '<div class="purse"><b></b><span class="ticks"></span><p class="luck"></p><p class="drunk"></p></div>' +
    '<button class="pause" aria-label="' + t('Pause') + '">' + icon('pause') + '</button>' +
    '<div class="stick"><i></i></div>' +
    '<button class="lamp" aria-label="' + t('Lamp') + '">' + icon('lamp') + '<svg class="arc" viewBox="0 0 36 36"><circle cx="18" cy="18" r="16.4" pathLength="100"/></svg><b></b></button>' +
    '<button class="act"><i></i><span></span><em></em></button>' +
    '<button class="dress" aria-label="' + t('Use a dressing') + '">' + icon('dressing') + '<b></b></button>' +
    '<button class="other" aria-label="' + t('Change weapon') + '">' + icon('other') + '</button>' +
    '<button class="aim" aria-label="' + t('Aim') + '">' + icon('scope') + '</button>' +
    '<button class="fire" aria-label="' + t('Fire') + '">' + icon('bullet') + '</button>' +
    '<button class="reload" aria-label="' + t('Reload') + '"><b></b></button>'
  document.body.insertBefore(root, document.querySelector('#modal'))
  const q = (n) => root.querySelector('.' + n)
  const n = Object.fromEntries(['mark', 'from', 'round', 'goal', 'job', 'luck', 'drunk', 'ticks', 'say', 'lamp', 'act', 'dress', 'other', 'aim', 'fire', 'reload', 'mate', 'lies', 'ebbs'].map((k) => [k, q(k)]))
  const arc = q('arc circle'),
    bar = q('act i'),
    word = q('act span'),
    price = q('act em'),
    money = q('purse b')
  const was = {}
  // Touch the page only when something is different.
  const set = (key, value, apply) => {
    if (was[key] === value) return
    was[key] = value
    apply(value)
  }
  let sayTill = 0,
    goalTill = 0
  const queue = []
  // Two of you: how he is, where he lies, and how long either of you has.
  function company(s, p, o, where) {
    set('mate', o.out ? 'out' : o.down ? 'down' : 'up', (v) => {
      n.mate.hidden = false
      n.mate.className = 'mate ' + v
      n.mate.firstChild.textContent = t(v === 'out' ? 'Your comrade is gone until the next round' : v === 'down' ? 'Your comrade is down' : 'Your comrade')
    })
    const well = o.out ? 0 : o.down ? o.down / bleeds : Math.max(0, Math.min(1, o.hp / o.full))
    set('well', Math.round(well * 50), (v) => (n.mate.lastChild.style.transform = 'scaleX(' + v / 50 + ')'))
    set('lies', !!where, (v) => (n.lies.hidden = !v))
    if (where) {
      n.lies.style.transform = 'translate(-50%,-50%) translate(' + where.x.toFixed(1) + 'px,' + where.y.toFixed(1) + 'px)'
      set('away', Math.round(where.d) + ' m · ' + Math.ceil(o.down), (v) => (n.lies.lastChild.textContent = v))
    }
    set('state', p.out ? 'gone' : p.down ? 'fallen' : '', (v) => {
      root.classList.toggle('gone', v === 'gone')
      root.classList.toggle('fallen', v === 'fallen')
      n.ebbs.hidden = v !== 'fallen'
    })
    if (p.down) {
      const helped = s.time - p.helped < 0.2,
        act = helped && o.act?.kind === 'help' ? o.act : null
      set('ebb', Math.round((act ? act.t / act.need : p.down / bleeds) * 100), (v) => (n.ebbs.children[1].style.transform = 'scaleX(' + v / 100 + ')'))
      set('left', act ? '' : Math.ceil(p.down), (v) => (n.ebbs.firstChild.textContent = v))
      set('hope', act ? t('Your comrade has got you') : o.out || o.down ? '' : t('Your comrade is {n} m away', { n: Math.round(distance(o, p)) }), (v) => (n.ebbs.lastChild.textContent = v))
      n.ebbs.classList.toggle('held', !!act)
    }
  }
  const hud = {
    root,
    say(text, seconds = 2.6) {
      queue.length = 0
      queue.push([text, seconds])
      sayTill = 0
    },
    // One after the other.
    tell(...lines) {
      queue.push(...lines)
    },
    show(s, c, now, where = null) {
      const p = s.p,
        g = p.guns[p.slot],
        a = stats(g)
      if (now > sayTill) {
        const next = queue.shift()
        set('say', next?.[0] ?? '', (v) => {
          n.say.textContent = v
          n.say.classList.toggle('on', !!v)
        })
        sayTill = next ? now + next[1] : 0
      }
      set('goal', phrase(purpose(s)), (v) => {
        n.goal.textContent = v
        n.goal.classList.add('new')
        goalTill = now + 5
      })
      if (goalTill && now > goalTill) {
        goalTill = 0
        n.goal.classList.remove('new')
      }
      const j = s.shop.job
      set('job', j ? phrase({ text: j.line, at: j.at }) + (j.need > 1 ? '  ' + Math.floor(j.got) + ' / ' + j.need + j.unit : '') : '', (v) => (n.job.textContent = v))
      set('money', p.money, (v) => (money.textContent = v + ' fr'))
      const left = (till) => Math.ceil(till - s.time)
      set('luck', [left(s.shop.double) > 0 && t('Double pay') + ' ' + left(s.shop.double), left(s.shop.brandy) > 0 && t('Brandy') + ' ' + left(s.shop.brandy)].filter(Boolean).join('   '), (v) => (n.luck.textContent = v))
      set('drunk', Object.keys(p.tonics).length, (v) => (n.drunk.innerHTML = bottle.repeat(v)))
      const it = s.over ? null : s.offer
      set('offer', it ? it.kind + it.text + it.gun + it.price + (it.short ?? '') : '', () => {
        n.act.hidden = !it
        if (!it) return
        word.textContent = phrase(it) + (it.does ? '. ' + t(it.does) : '')
        price.textContent = it.price ? it.price + ' fr' + (it.short ? ', ' + t('{n} short', { n: it.short }) : '') : ''
        n.act.classList.toggle('mere', it.kind === 'none')
      })
      const k = p.act ? (p.act.kind === 'pry' ? 1 - s.doors[p.act.id].barred / p.act.need : p.act.t / p.act.need) : 0
      set('work', Math.round(Math.max(0, Math.min(1, k)) * 60), (v) => (bar.style.transform = 'scaleX(' + v / 60 + ')'))
      set('ammo', g.ammo + ' · ' + g.spare, (v) => (n.reload.firstChild.textContent = v))
      n.reload.classList.toggle('low', g.ammo <= a.magazine * 0.34)
      n.reload.classList.toggle('busy', p.load > 0)
      set('dress', p.hp < p.full - 5 && p.dressings ? p.dressings : 0, (v) => {
        n.dress.hidden = !v
        n.dress.lastChild.textContent = v > 1 ? v : ''
      })
      n.dress.classList.toggle('now', p.hp < 45)
      set('other', p.guns.length > 1, (v) => (n.other.hidden = !v))
      set('aim', c.aim, (v) => n.aim.classList.toggle('on', v))
      set('lamp', p.lamp, (v) => n.lamp.classList.toggle('on', v))
      set('cell', Math.round(p.cell * 50), (v) => (arc.style.strokeDasharray = v * 2 + ' 200'))
      set('cells', p.cells, (v) => (n.lamp.lastChild.textContent = v || ''))
      n.lamp.classList.toggle('low', p.cell < 0.2)
      n.mark.classList.toggle('off', c.aim || p.running || !!p.act || !!s.over)
      const spread = 5 + a.spread * 220 * (1 + p.moving) + (p.cd > 0 ? 5 : 0)
      set('spread', Math.round(spread), (v) => (n.mark.style.width = n.mark.style.height = v + 'px'))
      const st = q('stick')
      st.classList.toggle('run', p.running)
      st.classList.toggle('winded', p.spent)
      // Which side the blow came from.
      const since = s.time - p.hurt
      const show = since < 1.1 && p.by !== null
      n.from.classList.toggle('on', show)
      if (show) n.from.style.transform = 'rotate(' + (p.by - p.yaw) + 'rad)'
      if (s.men.length > 1) company(s, p, s.men[1 - p.id], where)
    },
    round(k) {
      n.round.innerHTML = tally(k)
      n.round.classList.remove('fresh')
      void n.round.offsetWidth
      n.round.classList.add('fresh')
    },
    // What came in or went out, one after the other under the purse.
    tick(amount) {
      const v = el('i', (amount > 0 ? '+' : '−') + Math.abs(amount))
      v.classList.toggle('out', amount < 0)
      v.onanimationend = () => v.remove()
      n.ticks.append(v)
      if (n.ticks.children.length > 6) n.ticks.firstChild.remove()
    },
    found(e, s) {
      const w = {
        fuse: () => t(map.goal.found[s.fuses - 1]),
        rounds: () => t('{n} cartridges for {gun}.', { n: stats(s.p.guns.find((g) => g.id === e.gun)).found, gun: t(called(e.gun)) }),
        dressing: () => t('A clean dressing.'),
        cell: () => t('A cell for the lamp.'),
        coins: () => t('A pay packet. The name has been cut out.'),
        rat: () => t('Only a rat.'),
        nothing: () => t('Nothing.'),
      }[e.item]
      if (w) hud.say(w())
    },
    clear() {
      for (const k in was) delete was[k]
      queue.length = 0
      sayTill = goalTill = 0
      n.round.innerHTML = n.ticks.innerHTML = ''
      n.act.hidden = n.dress.hidden = n.other.hidden = n.mate.hidden = n.lies.hidden = n.ebbs.hidden = true
      root.classList.remove('gone', 'fallen', 'waits')
    },
    dispose() {
      root.remove()
    },
  }
  hud.clear()
  return hud
}
