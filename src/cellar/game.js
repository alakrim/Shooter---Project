import { $, button, dialog, el, remember, settings, sure } from '../ui.js'
import { show, stageRenderer } from '../stage.js'
import { advance, as, create, distance, step } from './sim.js'
import { hosting, visiting } from './pair.js'
import { notes } from './notes.js'
import { map as here, phones, roomOf, use } from './plan.js'
import { t } from '../words.js'
import { bottles } from './trade.js'
import { createView } from './view.js'
import { createControls } from './controls.js'
import { by, kind, pad, plays } from '../pad.js'
import { createHud, phrase, tally } from './hud.js'
import { createSound } from './sound.js'
import { audio } from '../sound.js'
import { keep, kept } from './kept.js'

// The cellar from the title screen to the last lamp cell: loads it, runs the
// rules sixty times a second and hands what happened to everybody who shows it.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

// The whole building as it is drawn, for as long as somebody is down there.
let view = null,
  loading = null,
  progress = null
async function load(two) {
  loading ??= createView(stageRenderer(), (k) => progress?.(k), two).then(async (v) => {
    await v.warm(stageRenderer(), create(3, two ? 2 : 1))
    return v
  })
  try {
    return (view = await loading)
  } catch (error) {
    loading = null
    throw error
  }
}
function unload() {
  view?.dispose()
  view = loading = null
}

// `pair` is there when somebody else comes along, on a device of their own:
// { lead, send, listen, silence, here }, see room.js.
export async function cellar({ leave, map = 'mill', pair = null }) {
  use(map)
  let s = null,
    hud = null,
    controls = null,
    phase = 'above',
    dt60 = 0,
    left = 0,
    clock = 0,
    from = null
  // With two: the link's end on this side, and what is known of the other one.
  let duo = null,
    waits = false,
    held = { mine: false, theirs: false, quiet: false },
    since = 0
  const look = { yaw: 0, pitch: 0, x: 0, z: 0, bob: 0 }
  const sound = createSound(pair?.one ? { lead: pair.lead } : null),
    canvas = $('#view')
  const page = el('section')
  page.id = 'below'
  const veil = el('div')
  veil.id = 'veil'
  document.body.insertBefore(page, $('#modal'))
  document.body.insertBefore(veil, $('#modal'))
  const dark = (on, seconds = 1.4) => {
    veil.style.transitionDuration = seconds + 's'
    veil.style.opacity = on ? 1 : 0
  }

  const shelf = pair ? 'both' : 'best'
  const best = () => kept[shelf]?.[here.id] ?? {}
  // --- before
  const bar = el('i')
  function above() {
    phase = 'above'
    page.hidden = false
    const own = best()
    const go = button(t('Go down'), begin, { kind: 'primary', off: !view || !!pair })
    const load = el('div', '', 'load')
    load.append(bar)
    load.hidden = !!view
    const row = el('div', '', 'row')
    if (!pair || pair.lead) row.append(go)
    row.append(button(t('Back'), out, { kind: 'plain' }))
    page.replaceChildren(
      el('h1', t(here.name)),
      ...here.about.map((v) => el('p', t(v))),
      ...(pair ? [el('p', t('Two of you. Whoever goes down lies there until the other one comes.'))] : []),
      el('p', own.round ? (own.out ? t('Best so far: you came back up. Round {round}, {killed} put down.', own) : t('Best so far: round {round}, {killed} put down.', own)) : t('Better with headphones.'), 'soft'),
      load,
      row,
    )
    return (first = { go, load })
  }
  // Nobody goes before both have everything.
  function both() {
    if (!pair || phase !== 'above' || !view) return
    first.go.disabled = !waits
    first.load.hidden = true
    page.querySelector('.soft').textContent = t(waits && pair.lead ? 'Your friend is ready.' : pair.lead ? 'Your friend is still on the way down…' : 'Your friend opens the door.')
  }
  let first = null
  above()
  pair?.listen({ hear: word, lost: farewell })
  dark(false)
  // The tap that opened this page is what allows it to make a noise.
  sound.begin()
  sound.tread = (d) => {
    view.jolt.vy -= 0.5 / (1 + d * d * 0.12)
    pad.shake(0.8 / (1 + d * d * 0.05), 0, 110)
  }
  // Your heart is in your hands.
  sound.beat = (k) => {
    pad.shake(0.12 + 0.3 * k, 0, 60)
    setTimeout(() => phase === 'live' && pad.shake(0.06 + 0.2 * k, 0, 70), 190)
  }
  const unseen = () => sound.hold(document.hidden || $('#modal').open)
  document.addEventListener('visibilitychange', unseen)
  // A room to look at behind the words.
  function idle() {
    s = create(11)
    view.clear()
    Object.assign(s.p, here.seat)
    Object.assign(look, { yaw: s.p.yaw, pitch: -0.05, x: s.p.x, z: s.p.z, bob: 0 })
    clock = 1
  }
  // The lamp fails now and then. Sometimes somebody stands there afterwards.
  function wait() {
    const n = Math.floor(clock / 9),
      t = clock % 9
    s.p.dark = n && t < 0.34 ? 0.2 : 0
    const x = n && t > 0.2 ? [null, 8.6, null, 5.8, null, 3.3][n % 6] : null
    if (x === null) s.nine = null
    else s.nine ??= { kind: 'nine', id: -9, hp: 1, gone: 0, high: 0, look: 0, seed: 0.37, x: here.seat.x + Math.sin(here.seat.yaw) * x, y: 0, z: here.seat.z - Math.cos(here.seat.yaw) * x, yaw: here.seat.yaw + Math.PI, pace: 0, t: 0, seen: 0, told: true, state: 'stand' }
  }

  try {
    progress = (k) => (bar.style.transform = 'scaleX(' + k * 0.92 + ')')
    await load(!!pair)
  } catch (error) {
    console.error(error)
    page.append(el('p', t('The cellar could not be loaded.') + ' ' + error.message))
    return
  }
  if (!page.isConnected) {
    // Gone again before it was there.
    if (!$('#below')) unload()
    return
  }
  first.go.disabled = !!pair
  first.load.hidden = true
  hud = createHud()
  hud.root.hidden = true
  controls = createControls(hud.root, { pause })
  controls.facts = () => {
    const it = s.p.down ? null : s.offer
    return { act: it && it.kind !== 'none' ? phrase(it) : '', other: s.p.guns.length > 1, dress: s.p.hp < s.p.full - 5 && s.p.dressings > 0, lamp: s.p.lamp }
  }

  // --- the loop
  let ghost = null,
    beat = 0
  let slow = 0,
    frames = 0
  let stopped = false
  const world = {
    enter() {
      view.scale = kept.scale ?? 1
    },
    resize() {
      view.resize(innerWidth, innerHeight, stageRenderer().getPixelRatio())
    },
    step(dt) {
      if (stopped) return true
      clock += dt
      if (phase === 'above') {
        s.time += dt
        wait()
        look.yaw = s.p.yaw + Math.sin(clock * 0.21) * 0.1
        look.pitch = -0.04 + Math.sin(clock * 0.33) * 0.025
        sound.update(s, dt, look.yaw, true)
        draw(dt)
        return true
      }
      if (phase === 'held') return false
      if (phase === 'live' && dt < 0.045) pacing(dt)
      controls.arrows(dt)
      if (duo && phase === 'live' && stalled(dt)) return false
      left += dt
      let steps = 0
      while (left >= step && steps < 4) {
        left -= step
        steps++
        from = { x: s.p.x, z: s.p.z, bob: s.p.bob }
        if (phase === 'live') {
          controls.drag = drag()
          const input = controls.read()
          if (duo) duo.step(input)
          else advance(s, input)
          through(() => {
            view.hear(s.events, s)
            sound.hear(s.events, s)
          })
          for (const e of s.events) happen(e)
        } else advance(s, { yaw: s.p.yaw, pitch: s.p.pitch })
      }
      if (steps === 4) left = 0
      if (phase === 'over') {
        s.time += dt
        for (const u of s.dead) u.t += dt
      }
      const k = from ? clamp(left / step, 0, 1) : 1
      if (phase === 'live') Object.assign(look, { yaw: controls.yaw, pitch: controls.pitch })
      look.x = (from ? from.x + (s.p.x - from.x) * k : s.p.x) + (duo?.slip?.x ?? 0)
      look.z = (from ? from.z + (s.p.z - from.z) * k : s.p.z) + (duo?.slip?.z ?? 0)
      look.bob = from ? from.bob + (s.p.bob - from.bob) * k : s.p.bob
      view.aim += ((controls.aim && phase === 'live' && !s.p.act && s.p.load <= 0 ? 1 : 0) - view.aim) * (1 - Math.exp(-dt * 11))
      draw(dt)
      through(() => sound.update(s, dt, look.yaw))
      if (phase === 'live') hud.show(s, controls, clock, duo && lies())
      return true
    },
    draw(renderer) {
      view.draw(renderer, s)
    },
    leave() {},
  }
  // Whoever is lost sees and hears what the other one does until he wakes up.
  function through(f) {
    const other = s.p.out ? s.men.find((m) => m !== s.p) : null
    if (other) as(s, other, f)
    else f()
  }
  function draw(dt) {
    const own = s.p
    if (own.out) {
      const o = s.men.find((m) => m !== own),
        k = 1 - Math.exp(-dt * 14)
      if (!ghost) ghost = { yaw: o.yaw, pitch: o.pitch, x: o.x, z: o.z, bob: o.bob }
      ghost.yaw = wrap(ghost.yaw + wrap(o.yaw - ghost.yaw) * k)
      for (const a of ['pitch', 'x', 'z', 'bob']) ghost[a] += (o[a] - ghost[a]) * k
      Object.assign(look, ghost)
    } else ghost = null
    through(() => paint(dt))
  }
  function paint(dt) {
    view.place(s, dt, look)
    view.light(s, dt)
    view.cull(s, look)
    view.update(s, dt)
    // Hurt narrows the eye; a heart beats in it.
    const p = s.p,
      bad = clamp(1 - p.hp / 70, 0, 1),
      beat = bad * (0.5 + 0.5 * Math.sin(clock * (5 + bad * 4))) * 0.22
    const hit = Math.max(0, 1 - (s.time - p.hurt) / 0.7)
    view.post.uHurt.value += (clamp(bad * 0.72 + beat + hit * 0.55, 0, 1) - view.post.uHurt.value) * (1 - Math.exp(-dt * 9))
  }
  // Where he lies, on the glass. Behind you, or round the corner: at the edge.
  function lies() {
    const p = s.p,
      o = s.men[1 - p.id]
    if (!o.down || o.out || p.out || p.down) return null
    const d = distance(o, p)
    if (d < 1.9) return null
    const a = wrap(Math.atan2(o.x - p.x, p.z - o.z) - look.yaw),
      { fov, aspect } = view.camera,
      tall = Math.tan((fov * Math.PI) / 360),
      ahead = Math.abs(a) < 1.35
    const x = ahead ? Math.tan(a) / (tall * aspect) : Math.sign(a) * 9,
      y = ahead ? (Math.tan(look.pitch) + (1.05 / Math.max(0.8, d)) * 1) / tall : 0
    return { x: ((clamp(x, -0.86, 0.86) + 1) / 2) * innerWidth, y: ((clamp(y, -0.5, 0.42) + 1) / 2) * innerHeight, d }
  }
  // Nothing has come from the other side for a while: the house waits as well.
  function stalled(dt) {
    since += dt
    const quiet = since > 1.5 && pair.silence > 1500
    if (quiet !== held.quiet) {
      held.quiet = quiet
      hud.root.classList.toggle('waits', quiet)
      sound.hold(quiet)
      if (quiet) hud.say(t('No word from your friend…'), 60)
      else {
        hud.say('', 0)
        left = 0
      }
    }
    if (quiet && (beat += dt) > 0.3) {
      beat = 0
      pair.send({ k: 'here' })
    }
    return quiet
  }
  // Too slow for this phone: fewer pixels, and remember it.
  function pacing(dt) {
    slow += dt
    if (++frames < 100) return
    const mean = slow / frames
    slow = frames = 0
    if (mean > 0.0215 && view.scale > 0.5) {
      view.scale = Math.max(0.5, view.scale - 0.12)
      keep({ scale: view.scale })
      world.resize()
    }
  }
  // A thumb slides less when the mark is on somebody.
  function drag() {
    if (!by.touch && !by.pad) return 1
    for (const u of s.dead) {
      if (u.hp <= 0 || u.state === 'dig' || u.state === 'sleep') continue
      const d = distance(u, s.p)
      if (d > 12) continue
      if (Math.abs(wrap(Math.atan2(u.x - s.p.x, s.p.z - u.z) - controls.yaw)) < 0.26 / Math.max(0.8, d) + 0.02) return 0.62
    }
    return 1
  }

  // --- what happened
  // Things that only concern the one they happen to.
  const personal = new Set(['loot', 'take', 'pay', 'spend', 'drink', 'again', 'tune', 'job', 'file', 'drop', 'shot', 'hurt', 'nine', 'cell'])
  function happen(e) {
    const p = s.p,
      mine = e.man === p.id
    if (!mine && (personal.has(e.kind) || (e.kind === 'hatch' && e.how === 'hand') || (e.kind === 'phone' && ['answer', 'nobody'].includes(e.how)))) return
    switch (e.kind) {
      case 'down':
        hud.say(t(mine ? 'You are down. Your comrade can help you up.' : 'Your comrade is down.'), 4)
        if (mine) {
          controls.aim = false
          pad.shake(1, 0.8, 600)
        }
        break
      case 'up':
        if (mine) hud.say(t('On your feet.'))
        break
      case 'lost':
        hud.say(t(mine ? 'You are gone. For now you see what your comrade sees.' : 'Your comrade is gone. The Bureau has paid for the tag.'), 5)
        break
      case 'back':
        if (mine) {
          Object.assign(controls, { yaw: p.yaw, pitch: 0 })
          hud.say(t('You wake up where you came in. There is a tag on your toe.'), 5)
        } else hud.say(t('Your comrade is back. Do not ask how.'), 4)
        break
      case 'round':
        hud.round(e.n)
        break
      case 'loot':
        if (e.item === 'note') paper(notes[here.id][e.note])
        else hud.found(e, s)
        break
      case 'take':
        controls.aim = false
        hud.say(phrase({ text: { flame: 'The flame thrower. It burns what it touches.', horn: 'A horn. Nobody has written down what it does.' }[e.gun] ?? 'Now you have {gun}.', gun: e.gun }))
        break
      case 'pay':
        hud.tick(e.amount)
        break
      case 'spend':
        hud.tick(-e.amount)
        if (!kept.coin) {
          keep({ coin: true })
          hud.say(t('The coins roll down behind the wall. You do not hear them land.'), 4)
        }
        break
      case 'drink':
        hud.say(t(bottles[e.what].name) + '. ' + t(bottles[e.what].does) + '.')
        break
      case 'again':
        hud.say(t('Not yet. You get up once more.'), 3)
        break
      case 'tune':
        view.jolt.vy -= 0.3
        hud.say(t('Your name is stamped into it. You have not told anybody your name.'), 4)
        break
      case 'hatch':
        if (e.how === 'opens' && e.item === 'nothing') hud.say(t('Nothing. The tray is still warm.'))
        if (e.how === 'opens' && e.item === 'rope') hud.say(t('The rope has snapped. The money comes back.'), 3)
        if (e.how === 'hand') {
          view.jolt.vx += 1.6
          navigator.vibrate?.(120)
          pad.shake(0.7, 1, 220)
          hud.say(t('Somebody down there wanted to know if you are real.'), 3.5)
        }
        if (e.how === 'moves') hud.tell(['', 1], [t('A bell, further away. The lantern burns {room} now.', { room: t(roomOf[e.room].at) }), 4])
        break
      case 'phone':
        if (e.how === 'rings') hud.say(t('A telephone rings {room}.', { room: t(roomOf[phones[e.id].room].at) }), 4)
        if (e.how === 'stops') hud.say(t('It has stopped ringing.'))
        if (e.how === 'answer') hud.say('“' + phrase({ text: e.say, at: e.at }) + '”', 5)
        if (e.how === 'nobody')
          hud.say(t(['Nobody. A coin, still rolling.', 'Your own voice, from yesterday.', 'Nobody. Somebody lays the receiver down very carefully.', 'It counts, in a child’s voice. It is at eighty-two.'][e.n]), 5)
        break
      case 'job':
        if (e.how === 'done') hud.say(t('The Bureau pays {n} francs.', { n: e.pay }))
        if (e.how === 'lost') hud.say(t('A scratch. The Bureau has rung off.'))
        if (e.how === 'turned') hud.say(t('You turned round. From the beginning.'))
        break
      case 'till':
        hud.say(t('It has stopped counting.'), 4)
        break
      case 'file':
        hud.say(t('It is thinner than it was a moment ago.'), 3)
        break
      case 'drop':
        if (e.how === 'taken') hud.say(t({ cartridges: 'Cartridges, as many as you can carry.', pay: 'Pay day. Everything counts twice.', brandy: 'Brandy. For a while they go down like wheat.', kit: 'A surgeon’s kit. You are whole again.' }[e.what]))
        break
      case 'shot': {
        const kick = { revolver: 1, trenchgun: 2.1, berthier: 1.8, mauser: 0.8, mp18: 0.42, chauchat: 0.9, lewis: 0.55, flame: 0.05, horn: 2.4 }[e.gun]
        view.jolt.vy += 0.62 * kick
        pad.kick(0.2 + 0.36 * kick, 40 + 40 * kick)
        view.jolt.vx += (Math.random() - 0.5) * 0.5 * kick
        // Some of it stays: the hand has to bring the muzzle back.
        controls.pitch = Math.min(1.05, controls.pitch + 0.011 * kick)
        break
      }
      case 'hurt': {
        reading?.()
        const a = p.by === null ? 0 : Math.sin(p.by - p.yaw)
        view.jolt.vx += a * 1.5 + (Math.random() - 0.5) * 0.6
        view.jolt.vy -= 0.9 * Math.min(1.6, e.amount / 20)
        navigator.vibrate?.(Math.min(90, 25 + e.amount * 2))
        pad.shake(0.35 + e.amount / 50, 0.5, 90 + e.amount * 4)
        break
      }
      case 'door':
        // You duck before you know why.
        if (e.how === 'slam' && distance(e, p) < 9) view.jolt.vy -= 0.35
        break
      case 'nine':
        if (e.how === 'face') view.jolt.vy += 0.7
        if (e.how === 'face' || e.how === 'dark') pad.shake(0.1, 0.6, 500)
        break
      case 'power':
        hud.say(t(here.goal.started), 4)
        break
      case 'silence':
        hud.say(t('The note has stopped. They have all lain down. All but one.'), 5)
        break
      case 'lift':
        hud.say(t(e.how === 'here' ? here.goal.arrived : here.goal.called), 3.5)
        break
      case 'cell':
        hud.say(t('Fresh cell in the lamp.'))
        break
      case 'over':
        finish(e.how)
        break
    }
  }
  const letters = () => Object.fromEntries(['a', 'x', 'y', 'lb', 'rb'].map((n) => [n, pad.letter(n)]))
  let reading = null
  const unplug = plays({ live: () => false, away: () => reading && (reading(), true) })
  function paper(text) {
    // Two of you: one reads, and the other had better keep his lamp on the door.
    if (duo) {
      controls.live = false
      controls.let()
      document.exitPointerLock?.()
    } else hold()
    const sheet = el('div'),
      wrap_ = el('section')
    wrap_.id = 'paper'
    reading = () => {
      reading = null
      wrap_.remove()
      if (phase === 'live' || !duo) resume()
    }
    sheet.append(el('p', t(text)), button(t('Put it away'), () => reading?.()))
    wrap_.append(sheet)
    document.body.insertBefore(wrap_, $('#modal'))
  }

  // --- stopping and starting
  function hold() {
    phase = 'held'
    controls.live = false
    controls.let()
    document.exitPointerLock?.()
  }
  // The mouse, if that is what is used.
  function grab() {
    if (!by.touch && !by.pad) hud.root.querySelector('.field').requestPointerLock?.()?.catch?.(() => {})
  }
  function resume() {
    if (held.theirs) return moment()
    phase = 'live'
    since = 0
    controls.live = true
    left = 0
    grab()
  }
  function pause() {
    if (phase !== 'live') return
    reading?.()
    hold()
    if (duo) {
      held.mine = true
      pair.send({ k: 'hold', on: true })
    }
    sound.hold(true)
    const speed = el('input')
    Object.assign(speed, { type: 'range', min: 0.4, max: 2, step: 0.05, value: settings.look })
    speed.oninput = () => remember({ look: Number(speed.value) })
    const label = el('label', t('Look speed'))
    label.append(speed)
    const noise = button('', () => {
      audio.toggle()
      sound.level()
      state.textContent = t(audio.enabled ? 'On' : 'Off')
    }, { kind: 'switch' })
    const state = el('b', t(audio.enabled ? 'On' : 'Off'))
    noise.append(el('span', t('Sound')), state)
    dialog(
      el('h2', t('Round {n}', { n: s.round })),
      ...(Object.keys(s.p.tonics).length ? [el('p', Object.keys(s.p.tonics).map((k) => t(bottles[k].name) + ': ' + t(bottles[k].does)).join('. ') + '.', 'soft')] : []),
      label,
      noise,
      el('p', kind() === 'pad' ? t('Left stick walks, press it to run. {a} works, {x} reloads, {y} changes the weapon, {lb} dresses a wound, {rb} is the lamp.', letters()) : t(kind() === 'glass' ? 'Push the stick all the way to run. Hold the word in the middle to work on something.' : 'WASD to walk, Shift to run, E to work, F lamp, R reload, Q change weapon, H dressing.'), 'soft'),
      button(t('Go on'), () => $('#modal').close(), { kind: 'primary' }),
      sure(t('Give up'), t('Tap again to leave the cellar'), () => {
        phase = 'above'
        $('#modal').close()
        if (pair) out()
        else home()
      }),
    ).onclose = () => {
      $('#modal').onclose = null
      sound.hold(false)
      if (phase !== 'held') return
      if (duo) {
        held.mine = false
        pair.send({ k: 'hold', on: false })
      }
      resume()
    }
  }
  // The other one has stopped the game. It stops for both.
  function moment() {
    dialog(el('h2', t('One moment')), el('p', t('Your friend has stopped the game.')), sure(t('Give up'), t('Tap again to leave the cellar'), out))
    $('#modal').onclose = null
    $('#modal').oncancel = (e) => e.preventDefault()
  }
  function word(what) {
    switch (what.k) {
      case 'ready':
        waits = true
        both()
        break
      case 'start':
        descend(what.seed)
        break
      case 'do':
        if (pair.lead) duo?.hear(what.l)
        break
      case 'now':
        if (!pair.lead) duo?.hear(what)
        break
      case 'hold':
        held.theirs = !!what.on
        if (held.mine || !duo) break
        if (held.theirs && phase === 'live') {
          hold()
          sound.hold(true)
          moment()
        } else if (!held.theirs && phase === 'held') {
          $('#modal').oncancel = null
          $('#modal').close()
          sound.hold(false)
          resume()
        }
    }
  }
  // The other one is not there any more.
  function farewell(why) {
    if (pair.one) return out()
    reading?.()
    if (phase === 'live') hold()
    $('#modal').oncancel = null
    dialog(el('h2', t('Your friend has gone')), el('p', t(why === 'left' ? 'They have gone back up.' : 'They left, or the connection dropped.')), button(t('Back'), () => $('#modal').close(), { kind: 'primary' })).onclose = () => {
      $('#modal').onclose = null
      out()
    }
  }
  function begin() {
    const seed = Math.floor(Math.random() * 2 ** 32)
    if (pair) pair.send({ k: 'start', seed })
    descend(seed)
  }
  function descend(seed) {
    // What the other side says from now on is about this night.
    if (pair) duo = pair.lead ? hosting(create(seed, 2), pair.send) : visiting(seed, pair.send)
    const night = duo?.s ?? create(seed)
    held = { mine: false, theirs: false, quiet: false }
    since = 0
    dark(true, 0.35)
    setTimeout(() => {
      s = night
      view.clear()
      sound.clear()
      s.anatomy = (u) => view.dead.anatomy(u)
      Object.assign(controls, { yaw: s.p.yaw, pitch: 0 })
      controls.let()
      from = null
      left = 0
      hud.clear()
      hud.root.hidden = false
      hud.root.classList.remove('away')
      page.hidden = true
      phase = 'live'
      controls.live = true
      dark(false, 2.4)
      if (!kept.told) {
        hud.tell(
          ['', 2.5],
          ...(kind() === 'pad'
            ? [['Left stick walks, press it to run. Right stick looks.', 4.5], ['{a} opens, searches, buys and nails shut. {rb} is the lamp.', 5]]
            : kind() === 'glass'
            ? [['Left thumb walks. Push it all the way to run.', 4.5], ['Right thumb looks around.', 4], ['The lamp eats its cell. Turn it off when you can stand it.', 5]]
            : [['WASD walks, Shift runs, the mouse looks.', 4.5], ['E opens, searches, buys and nails shut. F is the lamp.', 5]]
          ).map(([v, n]) => [t(v, letters()), n]),
        )
      }
      grab()
    }, 380)
  }
  function finish(how) {
    reading?.()
    phase = 'over'
    // Whoever is left behind has not come back up.
    if (s.gone && !s.gone.includes(s.p.id)) how = 'left'
    const dead = how === 'dead' || how === 'left'
    controls.live = false
    controls.let()
    document.exitPointerLock?.()
    hud.root.classList.add('away')
    const own = best(),
      better = s.round > (own.round ?? 0) || (s.round === own.round && s.killed > own.killed)
    keep({ told: true, [shelf]: { ...kept[shelf], [here.id]: { ...own, ...(better ? { round: s.round, killed: s.killed } : {}), ...(dead ? {} : { out: true }) } } })
    setTimeout(
      () => {
        page.hidden = false
        const by = {
          walker: 'One of the patients got you.', runner: 'It was running before you heard it.', dodger: 'He knew where you would shoot.',
          crawler: 'You did not look up.', stoker: 'The stoker was still on shift.', matron: 'You looked away from Sister Agathe.', ...here.by,
        }
        const mark = el('div', '', 'tally')
        if (s.round) mark.innerHTML = tally(s.round)
        const now = best()
        page.replaceChildren(
          el('h1', t(dead ? 'You stay down there' : how === 'done' ? 'It is quiet now' : 'You came back up')),
          mark,
          el('p', t(how === 'left' ? 'Your comrade has gone without you.' : dead ? (by[(duo && s.p.slain) || s.by] ?? 'The dark got you.') : how === 'done' ? here.goal.done : here.goal.out)),
          el('p', [t('Round {round}, {killed} put down.', s), duo && t('{n} of them by you.', { n: s.p.killed }), s.p.shots && t('{n}% of your shots hit.', { n: Math.round((s.p.hits / s.p.shots) * 100) }), t('You earned {n} francs. The wall kept {m} of them.', { n: s.p.earned, m: s.p.paid })].filter(Boolean).join(' ')),
          el('p', better && s.round > 0 ? t('Further than ever before.') : now.round ? t('Best so far: round {round}, {killed} put down.', now) : '', 'soft'),
          (() => {
            const row = el('div', '', 'row')
            if (!pair || pair.lead) row.append(button(t('Go down again'), begin, { kind: 'primary' }))
            else row.append(el('p', t('Your friend decides whether you go down again.')))
            row.append(button(t('Leave'), pair ? out : home, { kind: 'plain' }))
            return row
          })(),
        )
      },
      dead ? 1900 : 700,
    )
  }
  function home() {
    hud.root.hidden = true
    sound.clear()
    idle()
    above()
  }
  let gone = false
  function out() {
    if (gone) return
    gone = true
    $('#modal').onclose = $('#modal').oncancel = null
    if ($('#modal').open) $('#modal').close()
    document.removeEventListener('visibilitychange', unseen)
    canvas.removeEventListener('webglcontextlost', lost)
    canvas.removeEventListener('webglcontextrestored', again)
    if (controls) {
      show(null)
      unload()
    }
    sound.dispose()
    controls?.dispose()
    unplug()
    hud?.dispose()
    page.remove()
    veil.remove()
    leave()
  }
  // A phone may take the card away while you are elsewhere. The pictures were
  // only there, so everything is fetched again and the night goes on.
  function lost() {
    if (phase === 'live') pause()
    show(null)
    dark(true, 0.2)
  }
  async function again() {
    view = loading = null
    await load(!!pair)
    if (!page.isConnected) return unload()
    view.clear()
    show(world)
    world.resize()
    dark(false)
  }
  canvas.addEventListener('webglcontextlost', lost)
  canvas.addEventListener('webglcontextrestored', again)
  idle()
  show(world)
  world.resize()
  if (pair) {
    pair.send({ k: 'ready' })
    both()
  }
  // For tests: the state, and time that passes without a picture.
  window.cellarGame = {
    // Time only passes when it is told to.
    set stopped(v) { stopped = v },
    controls, look, world, begin, hud, sound,
    get s() { return s },
    get renderer() { return stageRenderer() },
    get view() { return view },
    get phase() { return phase },
    pass(seconds, each) {
      const was = stopped
      stopped = false
      for (let t = 0; t < seconds; t += 1 / 60) {
        world.step(1 / 60)
        each?.(t)
      }
      stopped = was
    },
  }
}
