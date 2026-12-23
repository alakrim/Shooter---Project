import { $, button, dialog, el, remember, settings, sure } from '../ui.js'
import { show, stageRenderer } from '../stage.js'
import { advance, create, distance, step } from './sim.js'
import { notes } from './notes.js'
import { createView } from './view.js'
import { createControls, touch } from './controls.js'
import { createHud, tally } from './hud.js'
import { createSound } from './sound.js'
import { audio } from '../sound.js'

// The cellar from the title screen to the last lamp cell: loads it, runs the
// rules sixty times a second and hands what happened to everybody who shows it.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const store = 'ashline.cellar.v1'
const kept = (() => {
  try {
    return JSON.parse(localStorage.getItem(store)) ?? {}
  } catch {
    return {}
  }
})()
function keep(change) {
  Object.assign(kept, change)
  try {
    localStorage.setItem(store, JSON.stringify(kept))
  } catch {
    // No storage, no record.
  }
}

// The whole building as it is drawn, for as long as somebody is down there.
let view = null,
  loading = null,
  progress = null
async function load() {
  loading ??= createView(stageRenderer(), (k) => progress?.(k)).then(async (v) => {
    await v.warm(stageRenderer(), create(3))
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

export async function cellar({ leave }) {
  let s = null,
    hud = null,
    controls = null,
    phase = 'above',
    dt60 = 0,
    left = 0,
    clock = 0,
    from = null
  const look = { yaw: 0, pitch: 0, x: 0, z: 0, bob: 0 }
  const sound = createSound(),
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

  // --- before
  const bar = el('i')
  function above() {
    phase = 'above'
    page.hidden = false
    const best = kept.round
      ? 'Best so far: ' + (kept.out ? 'you came back up. ' : '') + 'Round ' + kept.round + ', ' + kept.killed + ' put down.'
      : 'Better with headphones.'
    const go = button('Go down', begin, { kind: 'primary', off: !view })
    const load = el('div', '', 'load')
    load.append(bar)
    load.hidden = !!view
    const row = el('div', '', 'row')
    row.append(go, button('Back', out, { kind: 'plain' }))
    page.replaceChildren(
      el('h1', 'The mill cellar'),
      el('p', 'Eighty-one volunteers walked down there. Somebody nailed the drains shut and sent the lift key up without them.'),
      el('p', 'Find three fuses, start the engine, call the lift. They come in rounds, and every round is worse. You see what your lamp sees.'),
      el('p', best, 'soft'),
      load,
      row,
    )
    return { go, load }
  }
  const first = above()
  dark(false)
  // The tap that opened this page is what allows it to make a noise.
  sound.begin()
  sound.tread = (d) => (view.jolt.vy -= 0.5 / (1 + d * d * 0.12))
  const unseen = () => sound.hold(document.hidden || $('#modal').open)
  document.addEventListener('visibilitychange', unseen)
  // A room to look at behind the words.
  function idle() {
    s = create(11)
    view.clear()
    Object.assign(s.p, { x: -12.2, z: 7.25, yaw: 1.3 })
    Object.assign(look, { yaw: s.p.yaw, pitch: -0.05, x: s.p.x, z: s.p.z, bob: 0 })
    clock = 1
  }
  // The lamp fails now and then. Sometimes somebody stands there afterwards.
  function wait() {
    const n = Math.floor(clock / 9),
      t = clock % 9
    s.p.dark = n && t < 0.34 ? 0.2 : 0
    const x = n && t > 0.2 ? [null, -3.6, null, -6.4, null, -8.9][n % 6] : null
    if (x === null) s.nine = null
    else s.nine ??= { kind: 'nine', id: -9, hp: 1, gone: 0, high: 0, look: 0, seed: 0.37, x, y: 0, z: 6.9, yaw: -Math.PI / 2, pace: 0, t: 0, seen: 0, told: true, state: 'stand' }
  }

  try {
    progress = (k) => (bar.style.transform = 'scaleX(' + k * 0.92 + ')')
    await load()
  } catch (error) {
    console.error(error)
    page.append(el('p', 'The cellar could not be loaded. ' + error.message))
    return
  }
  if (!page.isConnected) {
    // Gone again before it was there.
    if (!$('#below')) unload()
    return
  }
  first.go.disabled = false
  first.load.hidden = true
  hud = createHud()
  hud.root.hidden = true
  controls = createControls(hud.root, { pause })

  // --- the loop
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
      left += dt
      let steps = 0
      while (left >= step && steps < 4) {
        left -= step
        steps++
        from = { x: s.p.x, z: s.p.z, bob: s.p.bob }
        if (phase === 'live') {
          controls.drag = drag()
          advance(s, controls.read())
          view.hear(s.events, s)
          sound.hear(s.events, s)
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
      look.x = from ? from.x + (s.p.x - from.x) * k : s.p.x
      look.z = from ? from.z + (s.p.z - from.z) * k : s.p.z
      look.bob = from ? from.bob + (s.p.bob - from.bob) * k : s.p.bob
      view.aim += ((controls.aim && phase === 'live' && !s.p.act && s.p.load <= 0 ? 1 : 0) - view.aim) * (1 - Math.exp(-dt * 11))
      sound.update(s, dt, look.yaw)
      draw(dt)
      if (phase === 'live') hud.show(s, controls, clock)
      return true
    },
    draw(renderer) {
      view.draw(renderer, s)
    },
    leave() {},
  }
  function draw(dt) {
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
    if (!touch) return 1
    for (const u of s.dead) {
      if (u.hp <= 0 || u.state === 'dig' || u.state === 'sleep') continue
      const d = distance(u, s.p)
      if (d > 12) continue
      if (Math.abs(wrap(Math.atan2(u.x - s.p.x, s.p.z - u.z) - controls.yaw)) < 0.26 / Math.max(0.8, d) + 0.02) return 0.62
    }
    return 1
  }

  // --- what happened
  function happen(e) {
    const p = s.p
    switch (e.kind) {
      case 'round':
        hud.round(e.n)
        break
      case 'loot':
        if (e.item === 'note') paper(notes[e.note])
        else hud.found(e, s)
        break
      case 'take':
        controls.aim = false
        break
      case 'shot': {
        const kick = { revolver: 1, trenchgun: 2.1, berthier: 1.8, mp18: 0.42, chauchat: 0.9, lewis: 0.55 }[e.gun]
        view.jolt.vy += 0.62 * kick
        view.jolt.vx += (Math.random() - 0.5) * 0.5 * kick
        // Some of it stays: the hand has to bring the muzzle back.
        controls.pitch = Math.min(1.05, controls.pitch + 0.011 * kick)
        break
      }
      case 'hurt': {
        const a = p.by === null ? 0 : Math.sin(p.by - p.yaw)
        view.jolt.vx += a * 1.5 + (Math.random() - 0.5) * 0.6
        view.jolt.vy -= 0.9 * Math.min(1.6, e.amount / 20)
        navigator.vibrate?.(Math.min(90, 25 + e.amount * 2))
        break
      }
      case 'door':
        // You duck before you know why.
        if (e.how === 'slam' && distance(e, p) < 9) view.jolt.vy -= 0.35
        break
      case 'nine':
        if (e.how === 'face') view.jolt.vy += 0.7
        break
      case 'power':
        hud.say('It runs. The gates are open, and everything in the house has heard it.', 4)
        break
      case 'silence':
        hud.say('The note has stopped. They have all lain down. All but one.', 5)
        break
      case 'lift':
        hud.say(e.how === 'here' ? 'The lift is here.' : 'It is on its way down. So are they.', 3.5)
        break
      case 'cell':
        hud.say('Fresh cell in the lamp.')
        break
      case 'over':
        finish(e.how)
        break
    }
  }
  function paper(text) {
    hold()
    const sheet = el('div'),
      wrap_ = el('section')
    wrap_.id = 'paper'
    sheet.append(el('p', text), button('Put it away', () => {
      wrap_.remove()
      resume()
    }))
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
  function resume() {
    phase = 'live'
    controls.live = true
    left = 0
    if (!touch) hud.root.querySelector('.field').requestPointerLock?.()?.catch?.(() => {})
  }
  function pause() {
    if (phase !== 'live') return
    hold()
    sound.hold(true)
    const speed = el('input')
    Object.assign(speed, { type: 'range', min: 0.4, max: 2, step: 0.05, value: settings.look })
    speed.oninput = () => remember({ look: Number(speed.value) })
    const label = el('label', 'Look speed')
    label.append(speed)
    const noise = button('', () => {
      audio.toggle()
      sound.level()
      state.textContent = audio.enabled ? 'On' : 'Off'
    }, { kind: 'switch' })
    const state = el('b', audio.enabled ? 'On' : 'Off')
    noise.append(el('span', 'Sound'), state)
    dialog(
      el('h2', 'Round ' + s.round),
      label,
      noise,
      el('p', touch ? 'Push the stick all the way to run. Hold the word in the middle to work on something.' : 'WASD to walk, Shift to run, E to work, F lamp, R reload, Q change weapon, H dressing.', 'soft'),
      button('Go on', () => $('#modal').close(), { kind: 'primary' }),
      sure('Give up', 'Tap again to leave the cellar', () => {
        phase = 'above'
        $('#modal').close()
        home()
      }),
    ).onclose = () => {
      $('#modal').onclose = null
      sound.hold(false)
      if (phase === 'held') resume()
    }
  }
  function begin() {
    dark(true, 0.35)
    setTimeout(() => {
      s = create()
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
          ...(touch
            ? [['', 2.5], ['Left thumb walks. Push it all the way to run.', 4.5], ['Right thumb looks around.', 4], ['The lamp eats its cell. Turn it off when you can stand it.', 5]]
            : [['', 2.5], ['WASD walks, Shift runs, the mouse looks.', 4.5], ['E opens, searches and nails shut. F is the lamp.', 5]]),
        )
      }
      if (!touch) hud.root.querySelector('.field').requestPointerLock?.()?.catch?.(() => {})
    }, 380)
  }
  function finish(how) {
    phase = 'over'
    controls.live = false
    controls.let()
    document.exitPointerLock?.()
    hud.root.classList.add('away')
    const better = s.round > (kept.round ?? 0) || (s.round === kept.round && s.killed > kept.killed)
    keep({ told: true, ...(better ? { round: s.round, killed: s.killed } : {}), ...(how !== 'dead' ? { out: true } : {}) })
    setTimeout(
      () => {
        page.hidden = false
        const by = {
          walker: 'One of the patients got you.', runner: 'It was running before you heard it.', dodger: 'He knew where you would shoot.',
          crawler: 'You did not look up.', stoker: 'The stoker was still on shift.', matron: 'You looked away from Sister Agathe.',
        }
        const mark = el('div', '', 'tally')
        if (s.round) mark.innerHTML = tally(s.round)
        page.replaceChildren(
          el('h1', how === 'dead' ? 'You stay down there' : how === 'done' ? 'It is quiet now' : 'You came back up'),
          mark,
          el('p', (how === 'dead' ? (by[s.by] ?? 'The dark got you.') : how === 'done' ? 'The machine is off and the lift goes up. Nobody comes after you.' : 'The gate shuts below you. The note goes on.') + ' ' + (s.round ? 'Round ' + s.round + ', ' : '') + s.killed + ' put down' + (s.shots ? ', ' + Math.round((s.hits / s.shots) * 100) + '% of your shots hit.' : '.')),
          el('p', better && s.round > 0 ? 'Further than ever before.' : kept.round ? 'Best so far: round ' + kept.round + ', ' + kept.killed + ' put down.' : '', 'soft'),
          (() => {
            const row = el('div', '', 'row')
            row.append(button('Go down again', begin, { kind: 'primary' }), button('Leave', home, { kind: 'plain' }))
            return row
          })(),
        )
      },
      how === 'dead' ? 1900 : 700,
    )
  }
  function home() {
    hud.root.hidden = true
    sound.clear()
    idle()
    above()
  }
  function out() {
    document.removeEventListener('visibilitychange', unseen)
    canvas.removeEventListener('webglcontextlost', lost)
    canvas.removeEventListener('webglcontextrestored', again)
    if (controls) {
      show(null)
      unload()
    }
    sound.dispose()
    controls?.dispose()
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
    await load()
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
