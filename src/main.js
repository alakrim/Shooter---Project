import '@fontsource/besley/latin-600-italic.css'
import '@fontsource/besley/latin-800.css'
import '@fontsource/besley/latin-ext-800.css'
import '@fontsource/libre-franklin/latin-500.css'
import '@fontsource/libre-franklin/latin-700.css'
import '@fontsource/libre-franklin/latin-ext-500.css'
import '@fontsource/libre-franklin/latin-ext-700.css'
import './style.css'
import { sizes, weapons } from './battle.js'
import { create } from './battle.js'
import { currentPlan, deployed, dutyOf, duties, fit, mission, ranks, sections, setup, task } from './campaign.js'
import { hub } from './hub.js'
import { icon } from './icons.js'
import { phoneRoom } from './lan.js'
import { muster, observed, planFor, resize, squadNames } from './orders.js'
import { Planner } from './planner.js'
import { onLeave, prepareWorld, start } from './play.js'
import { Relief } from './relief.js'
import { Bench } from './bench.js'
import { createMenuBackdrop } from './backdrop.js'
import { maps, records } from './cellar/kept.js'
import { loadArmy } from './army.js'
import { weapon, weaponIndex, issue } from './arsenal.js'
import { audio } from './sound.js'
import { show, stageRenderer } from './stage.js'
import { $, button, dialog, el, remember, settings, sure } from './ui.js'

for (const node of document.querySelectorAll('[data-icon]')) node.innerHTML = icon(node.dataset.icon)
document.body.classList.toggle('touch', matchMedia('(pointer:coarse)').matches)

// --- what a menu can stand in front of: a painting, a gun, or the map -------
let guns, planner, scene
async function curtain() {
  await Promise.all([audio.prepare(), loadArmy(), ...['italic 600 20px Besley', '800 20px Besley', '500 20px "Libre Franklin"'].map((f) => document.fonts.load(f).catch(() => {}))])
}
const ready = curtain()
async function bench() {
  await ready
  const world = await prepareWorld()
  if (!world) return null
  return (guns ??= new Bench(world))
}
export async function table() {
  await ready
  return (planner ??= new Planner(new Relief(stageRenderer(), await loadArmy()), $('#table')))
}
function screen(name) {
  for (const id of ['title', 'hub', 'table']) $('#' + id).hidden = id !== name
  painted(name === 'title' || name === 'hub' ? chosen : null)
  $('#live').hidden = true
}

// The ridge or the cellar, painted, with the shells and the bad lamp alive.
function painted(which) {
  $('#scene').hidden = !which
  if (!which) return scene?.stop()
  show(null)
  scene ??= createMenuBackdrop($('#scene'))
  scene.setMode(which === 'dead' ? 'zombie' : 'classical')
  scene.start()
}

// --- title ------------------------------------------------------------------
// Two games under one name. Whichever is chosen brings its own picture and
// opens its own ways in.
let chosen = 'war'
function title() {
  screen('title')
  const c = hub.campaign
  $('#where').textContent = 'Black Ridge, Picardy. November 1917.'
  const loud = button('', () => {
    audio.toggle()
    noise()
  })
  const noise = () => {
    loud.innerHTML = icon(audio.enabled ? 'sound' : 'mute')
    loud.setAttribute('aria-label', audio.enabled ? 'Sound is on' : 'Sound is off')
  }
  noise()
  const gear = button('', options)
  gear.innerHTML = icon('gear')
  gear.setAttribute('aria-label', 'Settings')
  $('#extras').replaceChildren(loud, gear)
  const best = records()
  const ways = {
    war: {
      name: 'Classical',
      about: 'Two trenches, two flags. Lead your own company through the campaign, or fight one night on the ridge.',
      go: [
        button(c ? 'Continue the campaign' : 'Start the campaign', () => company(), { kind: 'primary' }),
        button('Single battle', () => skirmish()),
        ...(coop ? [button('Play with a friend', () => coop())] : []),
      ],
    },
    dead: {
      name: 'Zombies',
      about: 'You alone, a lamp, and whatever they sealed in. ' + (best.round ? 'Your best so far is round ' + best.round + '.' : 'Better with headphones.'),
      go: maps.map((m, i) => button(m.name, () => below(m.id), i ? {} : { kind: 'primary' })),
    },
  }
  const pick = (id) => {
    chosen = id
    for (const node of $('#menu').children) node.classList.toggle('on', node.dataset.way === id)
    $('#title').classList.toggle('dead', id === 'dead')
    painted(id)
  }
  $('#menu').replaceChildren(
    ...Object.entries(ways).map(([id, w]) => {
      const part = el('section'),
        head = button(w.name, () => pick(id), { kind: 'way' }),
        more = el('div'),
        row = el('div', '', 'row')
      part.dataset.way = id
      head.onpointerenter = (e) => e.pointerType === 'mouse' && pick(id)
      row.append(...w.go)
      more.append(el('p', w.about), row)
      part.append(head, more)
      return part
    }),
  )
  pick(chosen)
  // The ridge is got ready behind the picture, so the next page opens at once.
  setTimeout(() => $('#title').hidden || bench(), 1500)
}
// The cellar brings its own pictures and sounds, so it is only fetched when asked for.
async function below(map) {
  chosen = 'dead'
  screen('cellar')
  show(null)
  const { cellar } = await import('./cellar/game.js')
  cellar({ map, leave: title })
}
const routes = {
  plan: (c) => attack(c),
  leave: () => title(),
  // The stores show the gun itself, everything else the painted ridge.
  async gun(index) {
    if (index === null) return painted('war')
    const b = await bench()
    if (!b || $('#hub').hidden || !$('#hub').classList.contains('stores')) return
    b.show(index)
    painted(null)
    show(b)
  },
}
function company() {
  chosen = 'war'
  screen('hub')
  hub.open(routes)
}

// --- single battle ----------------------------------------------------------
// Three ways to fight one night on the ridge. Each keeps its own plan.
const kinds = {
  bases: { name: 'Two flags', about: 'Take their flag before first light, and do not lose yours.', go: 'Begin the battle', odds: 1 },
  raid: { name: 'Raid', about: 'Nobody comes for you tonight. Get in quietly and lower their flag.', go: 'Move out', odds: 0.65 },
  hold: { name: 'Hold', about: 'There are more of them. Keep your flag up until first light.', go: 'Stand to', odds: 1.8 },
}
const store = 'ashline.battle.v3'
const fresh = (kind, size) => ({ orders: planFor[kind](size), commander: '1:0' })
let battle = load() ?? { kind: 'bases', perSide: 25, plans: { bases: fresh('bases', 25) } }
function load() {
  try {
    const v = JSON.parse(localStorage.getItem(store))
    const good = (p) => p.orders.length === 5 && p.orders.every((o) => o.slots.length === v.perSide / 5) && typeof p.commander === 'string'
    if (!sizes.includes(v.perSide) || !kinds[v.kind] || !Object.keys(v.plans).every((k) => kinds[k] && good(v.plans[k]))) return null
    v.plans.bases ??= fresh('bases', v.perSide)
    return v
  } catch {
    return null
  }
}
function keep() {
  try {
    localStorage.setItem(store, JSON.stringify(battle))
  } catch {
    // Without storage the plan lasts as long as the page.
  }
}
const labels = ['Riflemen', 'Raiders', 'Machine gun', 'Marksmen', 'Reserve']
const sight = (s, seed, all) => observed(s, seed, all).map((g) => ({ ...g, label: labels[g.men[0].role] }))
let seed = newSeed()
function newSeed() {
  return Math.floor(Math.random() * 2 ** 31)
}
async function skirmish() {
  screen('table')
  const t = await table()
  let plan, kind, seen, theirs
  const survey = () => {
    const s = create(plan.orders, seed, battle.perSide, { mode: battle.kind, odds: kind.odds })
    theirs = s.alive[1]
    seen = sight(s, seed)
  }
  const choose = (name) => {
    battle.kind = name
    kind = kinds[name]
    plan = battle.plans[name] ??= fresh(name, battle.perSide)
    model.mode = name
    survey()
  }
  const model = {
    squads: () =>
      plan.orders.map((order, k) => ({
        k,
        name: squadNames[k],
        order,
        x: order.x,
        z: order.z,
        late: order.wait,
        men: order.slots.map((slot, i) => ({
          key: k + ':' + i,
          id: i,
          name: squadNames[k].replace(/men$/, 'man').replace(/s$/, '') + ' ' + (i + 1),
          short: String(i + 1),
          note: weapons[weaponIndex(issue[0][k])].name,
          role: k,
          weapon: weaponIndex(issue[0][k]),
          x: order.x + slot.dx,
          z: order.z + slot.dz,
          slot,
        })),
      })),
    commander: () => plan.commander,
    setCommander: (key) => (plan.commander = key),
    seen: () => seen,
    changed: keep,
    sheet(sheet, t) {
      const strength = el('div', '', 'pick')
      const step = (d) => {
        const n = sizes[sizes.indexOf(battle.perSide) + d]
        if (!n) return
        battle.perSide = n
        for (const p of Object.values(battle.plans)) {
          resize(p.orders, n)
          if (Number(p.commander.split(':')[1]) >= n / 5) p.commander = '1:0'
        }
        t.commit()
        survey()
        t.refresh()
        t.write()
      }
      strength.append(button('−', () => step(-1), { off: battle.perSide === sizes[0] }), el('b', battle.perSide + ' against ' + theirs), button('+', () => step(1), { off: battle.perSide === sizes.at(-1) }))
      const type = el('div', '', 'pick three')
      for (const name of Object.keys(kinds))
        type.append(
          button(kinds[name].name, () => {
            choose(name)
            keep()
            t.open(model)
          }, { on: battle.kind === name }),
        )
      sheet.append(
        type,
        el('p', kind.about),
        strength,
        report(seen),
        el('span', '', 'fill'),
        button(kind.go, () => fight(), { kind: 'primary' }),
        row(
          sure('Start over', 'Clear my plan', () => {
            Object.assign(plan, fresh(battle.kind, battle.perSide))
            t.commit()
          }),
          button('Back', title, { kind: 'plain' }),
        ),
      )
    },
  }
  function fight() {
    keep()
    audio.init()
    const [k, i] = plan.commander.split(':').map(Number)
    const id = (k * battle.perSide) / 5 + i
    start(plan.orders, { size: battle.perSide, seed, mode: battle.kind, odds: kind.odds, commander: id, lead: id, again: true })
  }
  onLeave(() => {
    seed = newSeed()
    skirmish()
  })
  choose(battle.kind)
  t.open(model)
  show(t)
}
function report(seen) {
  const box = el('div', '', 'report')
  box.append(el('h3', 'Seen so far'))
  for (const g of seen) box.append(el('p', g.text[0].toUpperCase() + g.text.slice(1) + '.'))
  return box
}
function row(...nodes) {
  const r = el('div', '', 'row')
  r.append(...nodes)
  return r
}

// --- campaign attack --------------------------------------------------------
async function attack(c) {
  screen('table')
  const t = await table()
  const m = mission(c)
  // The enemy does not redeploy because you closed the map.
  const dice = (c.seed ^ Math.imul(c.battles + 7, 0x9e3779b1)) >>> 1
  const commander = () => {
    const ready = deployed(c)
    return (ready.find((s) => s.id === c.lead) ?? [...ready].sort((a, b) => b.rank - a.rank || b.xp - a.xp)[0])?.id
  }
  let seen = []
  const survey = () => (seen = deployed(c).length ? sight(create(setup(c), dice), dice, c.photo === c.battles) : [])
  survey()
  const model = {
    mode: m.mode,
    place: m.place,
    sections: sections.map((s) => s),
    assign(id, k) {
      const plan = currentPlan(c),
        post = plan.posts[id]
      for (const key of ['order', 'watch', 'auto', 'hand']) delete post[key]
      post.squad = k
      const mates = Object.values(plan.posts).filter((p) => p.squad === k).length
      Object.assign(post, muster(plan.orders[k], mates, 'Line', m.place).at(-1))
    },
    squads() {
      const plan = currentPlan(c)
      return plan.orders
        .map((order, k) => ({
          k,
          name: sections[k],
          order,
          x: order.x,
          z: order.z,
          late: order.wait,
          men: deployed(c)
            .filter((s) => plan.posts[s.id].squad === k)
            .map((s) => ({
              key: s.id,
              id: s.id,
              name: ranks[s.rank].name + ' ' + s.name,
              short: s.name.split(' ').at(-1),
              note: duties[dutyOf(s)] + ', ' + weapon(s.weapon).name + '.',
              role: dutyOf(s),
              weapon: weaponIndex(s.weapon),
              x: order.x + plan.posts[s.id].dx,
              z: order.z + plan.posts[s.id].dz,
              slot: plan.posts[s.id],
            })),
        }))
        .filter((q) => q.men.length)
    },
    commander,
    setCommander: (id) => (c.lead = id),
    seen: () => seen,
    changed: () => hub.save(),
    sheet(sheet, t) {
      const box = report(seen)
      if (c.photo !== c.battles && seen.length)
        box.append(
          button('Buy an air photograph, 60 fr', () => {
            c.money -= 60
            c.photo = c.battles
            survey()
            t.commit()
          }, { off: c.money < 60 }),
        )
      else if (seen.length) box.firstChild.textContent = 'The photograph shows all of them'
      sheet.append(
        el('h2', m.name),
        el('p', task(m) + '.'),
        box,
        el('span', '', 'fill'),
        button(m.mode === 'hold' ? 'Stand to' : 'Move out', go, { kind: 'primary', off: !deployed(c).length }),
        button('Back to the company', company, { kind: 'plain' }),
      )
    },
  }
  function go() {
    hub.save()
    audio.init()
    start(setup(c), {
      seed: dice,
      commander: commander(),
      lead: commander(),
      debrief: (s) => {
        screen('hub')
        hub.debrief(s, routes)
      },
    })
  }
  t.open(model)
  show(t)
}

// --- settings ---------------------------------------------------------------
function options() {
  const flip = (name, get, set) => {
    const b = button('', () => {
      set()
      state.textContent = get() ? 'On' : 'Off'
    }, { kind: 'switch' })
    const state = el('b', get() ? 'On' : 'Off')
    b.append(el('span', name), state)
    return b
  }
  const speed = el('label', 'Look speed')
  const slider = Object.assign(el('input'), { type: 'range', min: 0.5, max: 2, step: 0.1, value: settings.look })
  slider.oninput = () => remember({ look: Number(slider.value) })
  speed.append(slider)
  dialog(
    el('h2', 'Settings'),
    flip('Sound', () => audio.enabled, () => audio.toggle()),
    flip('Mark the enemies your men can see', () => settings.mark, () => remember({ mark: !settings.mark })),
    flip('Show who is about to notice you', () => settings.glance, () => remember({ glance: !settings.glance })),
    speed,
    row(
      button('Speed test', async () => {
        if (!(await bench())) return
        $('#modal').close()
        show(null)
        const { benchmark } = await import('./benchmark.js')
        benchmark(title)
      }),
      button('Credits', credits),
    ),
    button('Done', () => $('#modal').close(), { kind: 'primary' }),
  )
}
function credits() {
  const text = [
    'Oculus Audio Pack 01 by Oculus VR, LLC: voice, gear, footsteps and rain. Edited, filtered, mixed and converted to mono. CC BY 4.0. developers.meta.com/vr/downloads/package/oculus-audio-pack-1, creativecommons.org/licenses/by/4.0',
    'The Free Firearm Sound Library by Ben Jaszczak, Brian Nelson, Kevin Heras and Matthew Nanney. Water and blast effects by rubberduck. CC0 1.0.',
    'The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.',
    'Soldiers built on the MakeHuman base body. Ground, timber and sacking from Poly Haven. CC0 1.0.',
    'Besley by Owen Earl and Libre Franklin by Impallari Type. SIL Open Font License 1.1.',
  ]
  dialog(el('h2', 'Credits'), ...text.map((t) => el('p', t)), button('Back', options, { kind: 'primary' }))
}

// --- two players on one network ---------------------------------------------
let coop = null
if (document.querySelector('meta[name=coop]')) installCoop()
if (location.origin === 'https://appassets.androidplatform.net') {
  window.addEventListener('message', (e) => {
    if (e.data === 'ashline-lan' && e.ports.length === 1) installCoop(e.ports[0])
  })
}
function installCoop(port) {
  const size = port ? 10 : 6
  coop = () => {
    const code = Object.assign(el('input'), { id: 'code', placeholder: size + '-letter code', maxLength: size, autocomplete: 'off' })
    code.setAttribute('aria-label', 'Room code')
    dialog(
      el('h2', 'Play with a friend'),
      el('p', 'Two of you lead one platoon, ' + battle.perSide + ' against ' + battle.perSide + '. Both phones need to be on the same trusted Wi-Fi. Whoever hosts brings the battle plan.'),
      Object.assign(button('Host with my plan', () => connect({ host: battle.plans.bases.orders, size: battle.perSide }), { kind: 'primary' }), { id: 'host' }),
      code,
      Object.assign(button('Join with a code', () => connect({ join: code.value.toUpperCase().trim() })), { id: 'join' }),
      Object.assign(button('Back', () => $('#modal').close(), { kind: 'plain' }), { id: 'cancel' }),
    )
  }
  if (!$('#title').hidden) title()
  async function connect(request) {
    audio.init()
    const loading = el('h2', 'Getting the field ready…')
    const modal = dialog(loading)
    const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const cancelledLoad = () => !modal.open || !loading.isConnected
    await nextFrame()
    await nextFrame()
    if (cancelledLoad() || !(await prepareWorld(true))) return
    await nextFrame()
    if (cancelledLoad()) return
    const socket = port
      ? phoneRoom(port)
      : new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/battle')
    let cancelled = false
    const head = el('h2', 'Connecting…'),
      text = el('p', 'Waiting for the host.')
    dialog(head, text, button('Cancel', cancel))
    function cancel() {
      cancelled = true
      audio.mix(false)
      socket.close()
      modal.close()
      modal.removeEventListener('cancel', cancel)
    }
    modal.addEventListener('cancel', cancel)
    socket.onopen = () => socket.send(JSON.stringify(request))
    socket.onmessage = (e) => {
      if (cancelled) return
      const msg = JSON.parse(e.data)
      if (msg.code) {
        head.textContent = msg.code
        head.className = 'code'
        text.textContent = port
          ? 'On the other phone, choose Play with a friend and enter this code. It works for two minutes.'
          : 'Your friend opens this address on the same network and joins with this code. It works for two minutes.'
      } else if (msg.start) {
        modal.removeEventListener('cancel', cancel)
        modal.close()
        onLeave(title)
        start(msg.start, { connection: { socket, msg } })
      }
    }
    socket.onclose = (event) => {
      if (cancelled) return
      cancel()
      dialog(
        el('h2', 'No room there'),
        el('p', event.reason === 'wifi' ? 'Connect both phones to the same private Wi-Fi and try again.' : 'Check the code and the network, or host a new room.'),
        button('Back', () => modal.close(), { kind: 'primary' }),
      )
    }
  }
}
void fit
title()
