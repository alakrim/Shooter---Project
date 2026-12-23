import { el } from '../ui.js'
import { icon } from '../icons.js'
import { arms } from './arms.js'
import { purpose } from './sim.js'
import './cellar.css'

// The little that is on screen down there. Rounds are chalk strokes on the
// wall of the picture, everything else is a word or a number you need now.
const numbers = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve']
const said = (n) => numbers[n] ?? String(n)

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
  return '<svg viewBox="0 0 ' + x + ' 34" style="width:' + (x / 34).toFixed(2) + 'em" role="img" aria-label="Round ' + n + '"><path d="' + d + '"/></svg>'
}

export function createHud() {
  const root = el('section')
  root.id = 'cellar'
  root.innerHTML =
    '<div class="field"></div><div class="mark"></div><div class="from"></div>' +
    '<div class="round"></div><p class="goal"></p><p class="say" role="status"></p>' +
    '<button class="pause" aria-label="Pause">' + icon('pause') + '</button>' +
    '<div class="stick"><i></i></div>' +
    '<button class="lamp" aria-label="Lamp">' + icon('lamp') + '<svg class="arc" viewBox="0 0 36 36"><circle cx="18" cy="18" r="16.4" pathLength="100"/></svg><b></b></button>' +
    '<button class="act"><i></i><span></span></button>' +
    '<button class="dress" aria-label="Use a dressing">' + icon('dressing') + '<b></b></button>' +
    '<button class="other" aria-label="Change weapon">' + icon('other') + '</button>' +
    '<button class="aim" aria-label="Aim">' + icon('scope') + '</button>' +
    '<button class="fire" aria-label="Fire">' + icon('bullet') + '</button>' +
    '<button class="reload" aria-label="Reload"><b></b></button>'
  document.body.insertBefore(root, document.querySelector('#modal'))
  const q = (n) => root.querySelector('.' + n)
  const n = Object.fromEntries(['mark', 'from', 'round', 'goal', 'say', 'lamp', 'act', 'dress', 'other', 'aim', 'fire', 'reload'].map((k) => [k, q(k)]))
  const arc = q('arc circle'),
    bar = q('act i'),
    word = q('act span')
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
    show(s, c, now) {
      const p = s.p,
        g = p.guns[p.slot],
        a = arms[g.id]
      if (now > sayTill) {
        const next = queue.shift()
        set('say', next?.[0] ?? '', (t) => {
          n.say.textContent = t
          n.say.classList.toggle('on', !!t)
        })
        sayTill = next ? now + next[1] : 0
      }
      set('goal', purpose(s), (t) => {
        n.goal.textContent = t
        n.goal.classList.add('new')
        goalTill = now + 5
      })
      if (goalTill && now > goalTill) {
        goalTill = 0
        n.goal.classList.remove('new')
      }
      const it = s.over ? null : s.offer
      set('offer', it ? it.kind + it.text : '', () => {
        n.act.hidden = !it
        if (!it) return
        word.textContent = it.text
        n.act.classList.toggle('mere', it.kind === 'none')
      })
      const k = p.act ? (p.act.kind === 'pry' ? 1 - s.doors[p.act.id].barred / p.act.need : p.act.t / p.act.need) : 0
      set('work', Math.round(Math.max(0, Math.min(1, k)) * 60), (v) => (bar.style.transform = 'scaleX(' + v / 60 + ')'))
      set('ammo', g.ammo + ' · ' + g.spare, (t) => {
        n.reload.firstChild.textContent = t
      })
      n.reload.classList.toggle('low', g.ammo <= a.magazine * 0.34)
      n.reload.classList.toggle('busy', p.load > 0)
      set('dress', p.hp < 95 && p.dressings ? p.dressings : 0, (v) => {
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
    },
    round(k) {
      n.round.innerHTML = tally(k)
      n.round.classList.remove('fresh')
      void n.round.offsetWidth
      n.round.classList.add('fresh')
    },
    found(e, s) {
      const w = {
        fuse: () => (s.fuses < 3 ? 'A fuse. ' + (3 - s.fuses === 1 ? 'One more.' : 'Two more.') : 'The third fuse. The engine is in the boiler room.'),
        rounds: () => said(arms[e.gun].found) + ' rounds for the ' + arms[e.gun].name.replace(/^(Trench|Lewis|Revolver)/, (v) => v.toLowerCase()).replace('lewis', 'Lewis') + '.',
        dressing: () => 'A clean dressing.',
        cell: () => 'A cell for the lamp.',
        rat: () => 'Only a rat.',
        nothing: () => 'Nothing.',
      }[e.item]
      if (w) hud.say(w())
    },
    clear() {
      for (const k in was) delete was[k]
      queue.length = 0
      sayTill = goalTill = 0
      n.round.innerHTML = ''
      n.act.hidden = n.dress.hidden = n.other.hidden = true
    },
    dispose() {
      root.remove()
    },
  }
  hud.clear()
  return hud
}
