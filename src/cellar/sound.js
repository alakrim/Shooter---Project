import { audio } from '../sound.js'
import { ahead, cellOf, limit, roomAt, sees } from './ground.js'
import { arms } from './arms.js'
import { cage, engine, machine, map, phones, ways } from './plan.js'
import { guns } from './sky.js'
import { distance } from './sim.js'

// What you hear down there. The bank is made by scripts/cellar/sounds.py; the
// room it sounds in, and the note from the chapel, are made here.
const { PI, abs, atan2, cos, exp, floor, hypot, max, min, random, sin } = Math
const clamp = (v, a, b) => max(a, min(b, v))
const base = import.meta.env.BASE_URL + 'cellar/'
const between = (a, b) => a + random() * (b - a)
const one = (...a) => a[floor(random() * a.length)]

let bank = null,
  cues = null,
  loading = null
export function loadSound() {
  return (loading ??= (async () => {
    try {
      const [file, list] = await Promise.all([fetch(base + 'sounds.ogg'), fetch(base + 'sounds.json')])
      const index = await list.json()
      // One decode, at the rate it was made. Contexts may come and go.
      bank = await new OfflineAudioContext(1, 1, 32000).decodeAudioData(await file.arrayBuffer())
      cues = index
    } catch (error) {
      loading = null
      console.warn('The cellar is silent', error)
    }
  })())
}

// Sound does not come through a wall. It comes through the door that leads to
// you, from as far away as the walk is long.
export function whence(s, x, z) {
  const p = s.p,
    d = hypot(x - p.x, z - p.z)
  if (d < 0.6 || sees(p.x, p.z, x, z, s.doors)) return { x, z, d, shade: 0 }
  const far = s.field[cellOf(x, z)] ?? limit
  if (far >= limit) return { x, z, d: d * 1.3 + 1.5, shade: 0.9 }
  let at = { x, z }
  for (let i = 0; i < 70; i++) {
    const to = ahead(s.field, at.x, at.z, 4)
    if (!to || (to.x === at.x && to.z === at.z)) break
    at = to
    if (sees(p.x, p.z, at.x, at.z, s.doors)) break
  }
  return { x: at.x, z: at.z, d: max(d, far / 40), shade: clamp(0.34 + (far / 40 - d) * 0.035, 0.34, 0.86) }
}

// Bare stone, low vaults, long corridors: hard early on, dark later.
function cellarRoom(ctx) {
  const rate = ctx.sampleRate,
    n = floor(rate * 1.9),
    b = ctx.createBuffer(2, n, rate)
  for (let c = 0; c < 2; c++) {
    const a = b.getChannelData(c)
    let low = 0
    for (let i = 0; i < n; i++) {
      const t = i / rate
      const k = 1 - exp((-2 * PI * (420 + 5200 * exp(-t * 5.5))) / rate)
      low += (random() * 2 - 1 - low) * k
      a[i] = low * (exp(-t * 4.1) + 0.5 * exp(-t * 11)) * min(1, t / 0.012) * (1 + 2.4 * exp(-t * 9))
    }
    for (const [ms, g] of c ? [[8, 0.8], [13, -0.6], [21, 0.5], [34, -0.32], [47, 0.24]] : [[6, 0.8], [15, -0.6], [24, 0.46], [31, -0.34], [52, 0.22]]) {
      const i = floor((ms / 1000) * rate)
      for (let j = 0; j < 30; j++) a[i + j] += g * exp(-j / 6) * 0.9
    }
  }
  return b
}

// What the feet and the voice of each of them are like.
const treads = {
  walker: { stride: 0.56, sound: 'step', rate: 0.78, gain: 0.5, reach: 11 },
  runner: { stride: 1.05, sound: 'step', rate: 0.95, gain: 1.15, reach: 18 },
  dodger: { stride: 0.85, sound: 'step', rate: 1.12, gain: 0.26, reach: 8 },
  crawler: { stride: 0.3, sound: 'step', rate: 1.75, gain: 0.55, reach: 12 },
  stoker: { stride: 0.78, sound: 'boot', rate: 1, gain: 2.1, reach: 30 },
  matron: null,
  nine: null,
}

export function createSound(one = null) {
  let ctx = null,
    master, end_, outside, inside, ears, hall, room_, dry, ring, breath, note, live = false, s = null
  const voices = new Set(),
    loops = {},
    last = {},
    mouths = new Map()
  let clock = 0,
    shots = 0,
    threat = 0,
    heart = 0,
    sting = -99,
    grunt = -9,
    drip = 2,
    pipe = 9,
    groan = 14,
    rat = 30,
    far = 50,
    look = 0,
    spoke = 0,
    dull = 0,
    deaf = 0

  function open() {
    if (ctx || !window.AudioContext) return
    ctx = new AudioContext({ latencyHint: 'interactive' })
    master = ctx.createGain()
    master.gain.value = 0
    const press = ctx.createDynamicsCompressor()
    Object.entries({ threshold: -13, knee: 10, ratio: 6, attack: 0.002, release: 0.2 }).forEach(([k, v]) => (press[k].value = v))
    // The last word: whatever is still too loud bends, it does not break.
    const bend = (end_ = ctx.createWaveShaper())
    bend.curve = Float32Array.from({ length: 1025 }, (_, i) => {
      const x = (i / 512 - 1) * 1.6,
        a = abs(x)
      return a < 0.6 ? x : Math.sign(x) * (0.6 + 0.37 * Math.tanh((a - 0.6) / 0.37))
    })
    const level = ctx.createGain()
    level.gain.value = 1 / 1.6
    master.connect(press).connect(level).connect(bend).connect(ctx.destination)
    // The world goes through your ears. Your own body does not.
    ears = ctx.createBiquadFilter()
    ears.frequency.value = 18000
    ears.Q.value = -3
    outside = ctx.createGain()
    outside.connect(ears).connect(master)
    inside = ctx.createGain()
    inside.connect(master)
    hall = ctx.createConvolver()
    hall.buffer = cellarRoom(ctx)
    const back = (room_ = ctx.createGain())
    back.gain.value = 0.42
    hall.connect(back).connect(ears)
    dry = ctx.createGain()
    dry.connect(outside)
    // What stays in the ear after a blow to the head.
    const whistle = ctx.createOscillator()
    whistle.frequency.value = 3140
    ring = ctx.createGain()
    ring.gain.value = 0
    whistle.connect(ring).connect(master)
    whistle.start()
    hum()
  }
  // The note from the chapel. It rises and falls.
  function hum() {
    const out = ctx.createGain(),
      cut = ctx.createBiquadFilter(),
      side = ctx.createStereoPanner()
    out.gain.value = 0
    cut.frequency.value = 900
    const slow = ctx.createOscillator(),
      slower = ctx.createOscillator()
    slow.frequency.value = 0.083
    slower.frequency.value = 0.031
    slow.start()
    slower.start()
    for (const [k, g, type] of [[1, 0.42, 'sine'], [1.0035, 0.42, 'sine'], [2.002, 0.24, 'sine'], [2.997, 0.1, 'triangle'], [5.01, 0.03, 'sine']]) {
      const o = ctx.createOscillator(),
        v = ctx.createGain(),
        a = ctx.createGain(),
        b = ctx.createGain()
      o.type = type
      o.frequency.value = 138 * k
      v.gain.value = g
      a.gain.value = 7 * k
      b.gain.value = 12 * k
      slow.connect(a).connect(o.frequency)
      slower.connect(b).connect(o.frequency)
      o.connect(v).connect(cut)
      o.start()
    }
    cut.connect(out).connect(side).connect(outside)
    out.connect(hall)
    note = { gain: out.gain, cut: cut.frequency, side: side.pan }
  }

  // --- one sound
  const fall = (d) => 1 / (1 + (d / 3.4) ** 1.5),
    linger = (d) => 1 / (1 + (d / 9) ** 1.6)
  function place(v, quick) {
    // From behind and the side it is the head that tells; far off it is the room.
    const w = v.at ? whence(s, v.at.x, v.at.z) : { d: 0, shade: 0 }
    const t = ctx.currentTime
    const set = (param, value) => (quick ? (param.value = value) : param.setTargetAtTime(value, t, 0.07))
    const g = v.gain * (1 - w.shade * 0.55)
    set(v.near.gain, g * (v.at ? fall(w.d) : 1))
    set(v.send.gain, g * v.wet * (v.at ? linger(w.d) : 1))
    if (v.cut) set(v.cut.frequency, max(260, (15000 / (1 + w.d * 0.09)) * (1 - w.shade) ** 2.1))
    if (v.pan) {
      const l = hypot(w.x - s.p.x, w.z - s.p.z)
      const [x, y, z] = l < 0.4 ? [w.x, v.at.y ?? 0, w.z - 0.02] : [w.x, v.at.y ?? 0, w.z]
      if (v.pan.positionX) {
        set(v.pan.positionX, x)
        set(v.pan.positionY, y)
        set(v.pan.positionZ, z)
      } else v.pan.setPosition(x, y, z)
    }
    v.d = w.d
  }
  // What the comrade does sounds from where he stands. Metal is high, boots are low.
  let theirs = null
  const boots = new Set(['step', 'wet', 'drop'])
  // Two halves of one screen share the loudspeaker: each sounds only for what is
  // nearer to its own man, and the first one keeps the house going.
  const elsewhere = (at) => one && at && s.men.length > 1 && (theirs || hypot(at.x - s.men[1 - s.p.id].x, at.z - s.men[1 - s.p.id].z) < hypot(at.x - s.p.x, at.z - s.p.z))
  function play(name, o = {}) {
    if (one && (theirs || (!o.loop && elsewhere(o.at)))) return null
    if (o.own && theirs) o = { ...o, own: false, at: { x: theirs.x, y: boots.has(name) ? -1.5 : theirs.down ? -1.2 : -0.3, z: theirs.z }, gain: (o.gain ?? 1) * 1.25, wet: (o.wet ?? 0.5) + 0.25, head: true }
    const takes = cues?.[name]
    if (!ctx || !bank || !takes || !live || voices.size >= (o.vital ? 36 : 26)) return null
    let i = o.take ?? floor(random() * takes.length)
    if (o.take === undefined && takes.length > 1 && i === last[name]) i = (i + 1) % takes.length
    last[name] = i
    const [from, long] = takes[i]
    const src = ctx.createBufferSource(),
      near = ctx.createGain(),
      send = ctx.createGain(),
      v = { src, near, send, gain: (o.gain ?? 1) * between(0.92, 1.08), wet: o.wet ?? 0.5, at: o.at, mouth: o.mouth, name, d: 0 }
    src.buffer = bank
    src.playbackRate.value = (o.rate ?? 1) * (1 + (random() - 0.5) * (o.vary ?? 0.09))
    let end = src
    if (o.at) {
      v.cut = ctx.createBiquadFilter()
      v.cut.Q.value = -3
      v.pan = ctx.createPanner()
      v.pan.panningModel = o.head && [...voices].filter((w) => w.pan?.panningModel === 'HRTF').length < 6 ? 'HRTF' : 'equalpower'
      v.pan.rolloffFactor = 0
      end = src.connect(v.cut)
      end.connect(near).connect(v.pan).connect(dry)
    } else end.connect(near).connect(o.own ? inside : dry)
    end.connect(send).connect(hall)
    place(v, true)
    const t = ctx.currentTime + (o.delay ?? 0)
    if (o.fade) {
      const g = near.gain.value
      near.gain.value = 0
      near.gain.setTargetAtTime(g, t, o.fade)
    }
    if (o.loop) {
      Object.assign(src, { loop: true, loopStart: from, loopEnd: from + long })
      src.start(t, from + random() * long * 0.9)
    } else src.start(t, from, long)
    src.onended = () => {
      voices.delete(v)
      near.disconnect()
      send.disconnect()
      v.pan?.disconnect()
    }
    voices.add(v)
    return v
  }
  function stop(v, over = 0.15) {
    if (!v) return
    const t = ctx.currentTime
    v.near.gain.setTargetAtTime(0, t, over / 3)
    v.send.gain.setTargetAtTime(0, t, over / 3)
    v.gain = 0
    v.src.stop(t + over * 2)
  }
  const spot = (e, y = 0) => ({ x: e.x, y, z: e.z })
  // Ears close up after a bang and open again slowly.
  function deafen(k) {
    dull = min(1, dull + k)
  }

  // --- what happened
  const alive = (id) => s.dead.find((u) => u.id === id)
  // Money, omens and number nine are for one pair of ears only.
  const secret = new Set(['pay', 'again', 'file', 'raise', 'nine', 'omen', 'print', 'above', 'click'])
  const heavy = (id) => ['iron', 'gate'].includes(ways[id]?.kind)
  function happen(e) {
    theirs = null
    if (s.men.length > 1 && e.man !== undefined && e.man !== s.p.id) {
      if (secret.has(e.kind)) return
      theirs = s.men[e.man]
    }
    switch (e.kind) {
      case 'down':
        play('drop', { own: true, gain: 1.5, wet: 0.5, vital: true })
        play('hurt', { own: true, rate: 0.82, gain: 1.4, delay: 0.1, vital: true })
        if (!theirs) deaf = 1
        break
      case 'up':
        play('breath', { own: true, gain: 1.5, rate: 1.2, wet: 0.2 })
        play('swap', { own: true, delay: 0.3 })
        break
      case 'lost':
        play('last', { own: true, wet: 0.6, vital: true, gain: theirs ? 0.7 : 1 })
        break
      case 'back':
        play('breath', { own: true, gain: 2, rate: 1.4, wet: 0.3, vital: true })
        break
      case 'step': {
        const wet = ['wash', 'drain'].includes(roomAt(e.x, e.z)?.skin)
        play('step', { own: true, gain: e.loud ? 2.1 : 1.15, rate: e.loud ? 1.06 : 0.94, wet: 0.35, vary: 0.14 })
        if (wet) play('wet', { own: true, gain: e.loud ? 0.7 : 0.42, wet: 0.3 })
        break
      }
      case 'shot': {
        const big = { trenchgun: 0.55, berthier: 0.5, chauchat: 0.3, lewis: 0.17, mp18: 0.1, revolver: 0.26, mauser: 0.2, horn: 0.7 }[e.gun] ?? 0
        if (theirs) {
          if (e.gun === 'flame') {
            his = clock
            break
          }
        } else shots = clock
        if (e.gun === 'flame') {
          if (clock - lit_ > 0.4) play('light', { own: true, vital: true, wet: 0.8 })
          lit_ = clock
          break
        }
        play(e.gun, { own: true, vital: true, gain: 1, wet: 1.15, vary: 0.05 })
        deafen(theirs ? big * 0.8 * fall(hypot(theirs.x - s.p.x, theirs.z - s.p.z)) : big)
        if (e.gun === 'trenchgun') play('pump', { own: true, delay: 0.24, wet: 0.25 })
        if (e.gun === 'berthier') play('bolt', { own: true, delay: 0.34, wet: 0.25 })
        break
      }
      case 'spark':
        if (spark++ < 3) play('spark', { at: spot(e, e.y - 1.6), gain: 0.7, wet: 0.5 })
        break
      case 'click':
        play('click', { own: true })
        break
      case 'load': {
        const long = arms[e.gun].reload * (s.p.tonics.steady ? 0.62 : 1)
        if (e.gun === 'horn') {
          play('open', { own: true, delay: 0.2 * long, rate: 0.8, wet: 0.2 })
          play('ratchet', { own: true, delay: 0.6 * long, wet: 0.3 })
        } else if (e.gun === 'revolver') {
          play('open', { own: true, delay: 0.2, wet: 0.2 })
          play('rounds', { own: true, delay: 0.42 * long, wet: 0.2, gain: 0.8 })
        } else if (!arms[e.gun].shells) {
          play('open', { own: true, delay: 0.12 * long, rate: 0.85, wet: 0.2 })
          play('shell', { own: true, delay: 0.6 * long, rate: 0.8, wet: 0.2 })
        }
        break
      }
      case 'loaded':
        play(arms[e.gun].shells ? 'shell' : ['berthier', 'mauser'].includes(e.gun) ? 'bolt' : 'close', { own: true, wet: 0.2 })
        break
      case 'swap':
      case 'take':
        play(e.kind, { own: true, wet: 0.2 })
        break
      case 'raise':
        play('dodge', { own: true, gain: 0.6, wet: 0.1 })
        break
      case 'swing':
        play('swing', { own: true, wet: 0.2 })
        if (e.hit) play('drop', { own: true, gain: 1.1, rate: 1.5, wet: 0.4 })
        break
      case 'lamp':
        play('lamp', { own: true, take: e.on ? 0 : 1, wet: 0.3 })
        break
      case 'cell':
        play('lamp', { own: true })
        play('open', { own: true, gain: 0.5, delay: 0.1 })
        break
      case 'dress':
        play('dress', { own: true, wet: 0.2 })
        break
      case 'work':
        if (e.what === 'help') play('dress', { own: true, wet: 0.3, vital: true })
        if (e.what === 'search') play('search', { own: true, wet: 0.35 })
        if (e.what === 'pry') play('pry', { own: true, wet: 0.7, gain: 0.9 })
        if (e.what === 'nail') for (const t of [0.05, 0.36, 0.66]) play('nail', { own: true, delay: t, wet: 0.8 })
        if (e.what === 'start') play('breaker', { own: true, wet: 0.7, delay: 0.2 })
        if (e.what === 'stop') play('pry', { own: true, wet: 0.8, rate: 0.8 })
        if (['pay', 'gun', 'rounds', 'ring'].includes(e.what)) play('click', { own: true, gain: 0.5, rate: 0.8 })
        if (e.what === 'tune') play('file', { own: true, wet: 0.5, vital: true })
        if (e.what === 'answer') play('open', { own: true, gain: 0.7, wet: 0.2 })
        if (e.what === 'file') play('search', { own: true, wet: 0.35 })
        if (e.what === 'leave') play('gate', { at: spot(cage), wet: 0.8 })
        break
      case 'nail':
        play('nail', { own: true, wet: 0.8, rate: 0.85 })
        break
      case 'loot':
        play({ fuse: 'take', rounds: 'rounds', dressing: 'dress', cell: 'open', note: 'paper', coins: 'rounds', rat: 'rat', nothing: 'shell' }[e.item], { own: true, wet: 0.3, gain: e.item === 'rat' ? 2.6 : 0.9 })
        break
      // --- money
      case 'pay':
        if (e.why === 'job' || e.why === 'back' || e.why === 'round') play('paid', { own: true, wet: 0.35, vital: true })
        else if (clock - paid > 0.05) {
          paid = clock
          play('tick', { own: true, wet: 0.1, gain: e.amount > 40 ? 1.5 : 0.8 })
        }
        break
      case 'spend':
        play('coins', { at: spot(e, -0.2), wet: 1.1, vital: true })
        break
      case 'filled':
        play('rounds', { own: true, wet: 0.2 })
        play('close', { own: true, wet: 0.2, delay: 0.35 })
        break
      case 'drink':
        play('drink', { own: true, wet: 0.15, vital: true })
        break
      case 'again':
        play('beat', { own: true, gain: 1.6, vital: true })
        play('breath', { own: true, gain: 2, rate: 1.5, delay: 0.15 })
        deafen(0.8)
        break
      case 'tune':
        play('bench', { at: spot(e, -0.5), wet: 0.6, gain: 1.3, vital: true })
        break
      case 'file':
        play('paper', { own: true, wet: 0.3 })
        break
      case 'drop':
        if (e.how === 'falls') play('take', { at: spot(e, -1.4), gain: 1.2, wet: 0.6 })
        else play({ cartridges: 'rounds', pay: 'paid', brandy: 'drink', kit: 'dress' }[e.what], { own: true, wet: 0.3, vital: true })
        break
      case 'hatch': {
        const at = spot(e, -0.2)
        if (e.how === 'rings') {
          play('counter', { at, wet: 0.7, vital: true })
          play('rope', { at, wet: 0.7, delay: 0.25, vital: true, vary: 0 })
        }
        if (e.how === 'opens') {
          play('shutter', { at, wet: 0.6, take: 1, vital: true })
          play('counter', { at, gain: 0.7, rate: 1.12, wet: 0.7, delay: 0.1 })
          if (e.item === 'rope') play('snap', { at, wet: 1, delay: 0.5, vital: true })
        }
        if (e.how === 'shuts') play('shutter', { at, wet: 0.7, take: 0 })
        if (e.how === 'hand') {
          play('seen', { gain: 1.1, wet: 0.6, vital: true, vary: 0.04 })
          play('growl', { at, gain: 1.6, rate: 0.7, head: true, vital: true })
        }
        if (e.how === 'moves') play('counter', { at, wet: 1.3, gain: 2, delay: 1.6, vital: true })
        break
      }
      case 'phone': {
        const at = spot(e)
        if (e.how === 'rings') sing = 0
        if (e.how === 'stops') play('counter', { at, gain: 0.4, rate: 1.3 })
        if (e.how === 'answer') play('line', { own: true, wet: 0.05, vital: true, vary: 0.03 })
        if (e.how === 'nobody') play('nobody', { own: true, wet: 0.05, vital: true, vary: 0.03 })
        break
      }
      case 'job':
        if (e.how === 'step') play('tick', { own: true, gain: 1.6, rate: 0.7 })
        if (e.how === 'lost') play('click', { own: true, gain: 1.4, rate: 0.7 })
        if (e.how === 'turned') play('breath', { own: true, gain: 1.6, rate: 1.3 })
        break
      case 'door': {
        const at = spot(e)
        if (e.how === 'paid') play(heavy(e.id) ? 'iron' : 'door', { at, wet: 0.9, gain: 1.2, delay: 0.35, vital: true })
        if (e.how === 'open') play(heavy(e.id) ? 'iron' : 'door', { at, wet: 0.7 })
        if (e.how === 'creep') play('door', { at, wet: 0.7, gain: 0.7, rate: 0.72, head: true })
        if (e.how === 'shut') play(heavy(e.id) ? 'iron' : 'shut', { at, wet: 0.8 })
        if (e.how === 'pry') play('break', { at, wet: 0.8, gain: 0.8 })
        if (e.how === 'slam') {
          play('shut', { at, wet: 1.2, gain: 2.2, vital: true, rate: 0.9 })
          play('bang', { at, wet: 1.2, gain: 1.2, vital: true })
        }
        if (e.how === 'cell') {
          play('iron', { at, wet: 1.1, gain: 1.5, vital: true })
          play('bang', { at, wet: 1.1, gain: 1.2, vital: true, rate: 0.8 })
        }
        if (e.how === 'break') {
          play('break', { at, wet: 1, vital: true })
          play('bang', { at, wet: 1, vital: true })
        }
        break
      }
      case 'bang':
        play('bang', { at: spot(e), wet: 0.9, gain: heavy(e.id) ? 1.1 : 1 })
        if (heavy(e.id)) play('pipe', { at: spot(e), wet: 0.9, rate: 0.7, gain: 0.8 })
        break
      case 'plank':
        play('plank', { at: spot(e), wet: 0.8, vital: true })
        play('stone', { at: spot(e, -1), wet: 0.5, gain: 0.6, delay: 0.12 })
        break
      case 'gap':
        play('stone', { at: spot(e, 1.4), wet: 0.7, gain: 1.2 })
        play('chitter', { at: spot(e, 1.4), wet: 0.8, delay: 0.35, head: true })
        break
      case 'power':
        stop(loops.engine)
        play('engine', { at: spot(engine), wet: 0.8, vital: true, vary: 0 })
        break
      case 'silence':
        play('breaker', { at: spot(machine), wet: 1, rate: 0.5, vital: true })
        break
      case 'lift':
        if (map.fall) {
          if (e.how === 'here') play('stone', { at: spot(cage), wet: 0.9, vital: true })
          else {
            play('breaker', { own: true, gain: 0.8, rate: 1.5 })
            play('blast', { at: spot(cage, 1), wet: 1, gain: 2.2, vital: true, vary: 0, delay: 0.35 })
          }
          break
        }
        play('bell', { at: spot(cage), wet: 0.9, vital: true, vary: 0.01 })
        if (e.how === 'here') play('gate', { at: spot(cage), wet: 0.8, vital: true, delay: 0.5 })
        break
      case 'round':
        play('round', { gain: 1, wet: 0.5, vital: true, vary: 0.02 })
        if (e.n > 1) play('far', { gain: 0.9, wet: 1.2, delay: 1.4 })
        break
      case 'quiet':
        play('groan', { gain: 0.9, wet: 0.9, delay: 0.8 })
        break
      case 'sister':
        play('lamp', { own: true, gain: 0.7 })
        break
      case 'caught':
        // The humming stops. That is worse.
        if (e.d < 9 && clock - sting > 9) {
          sting = clock
          play('seen', { gain: clamp(1.25 - e.d * 0.09, 0.4, 1.1), wet: 0.7, vital: true, vary: 0.05 })
        }
        break
      case 'vanish':
        play('breath', { at: spot(e), gain: 2.2, wet: 0.9, rate: 1.3, head: true })
        break
      case 'omen': {
        const at = spot(e)
        if (e.what === 'knock') for (const t of [0, 0.42, 0.84]) play('bang', { at, gain: 0.4, rate: 1.25, delay: t, wet: 0.9, vary: 0.02 })
        if (e.what === 'steps') {
          const dx = s.p.x - e.x,
            dz = s.p.z - e.z
          for (let i = 0; i < 6; i++) play('step', { at: { x: e.x + dx * i * 0.11, y: -1.5, z: e.z + dz * i * 0.11 }, gain: 1.7, rate: 0.82, delay: i * 0.58 + random() * 0.05, wet: 0.7, head: true })
        }
        if (e.what === 'breath') play('breath', { at: { x: s.p.x + (e.x - s.p.x) * 0.08, y: 0, z: s.p.z + (e.z - s.p.z) * 0.08 }, gain: 1.5, wet: 0.15, head: true })
        if (e.what === 'drag') play('drag', { at, gain: 1.5, wet: 0.8, head: true })
        if (e.what === 'door') play('door', { at, gain: 0.9, rate: 0.7, wet: 1 })
        if (e.what === 'hum') play('hum', { at, gain: 0.9, rate: 0.94, wet: 1.2, head: true, vary: 0 })
        if (e.what === 'flicker') play('lamp', { own: true })
        break
      }
      // --- what the house does
      case 'nine': {
        const at = spot(e)
        if (e.how === 'here') {
          play('breath', { at, gain: 2, rate: 0.82, wet: 0.7, head: true })
          play('wet', { at: spot(e, -1.5), gain: 1.4, rate: 0.8, wet: 0.6, delay: 0.9, head: true })
        }
        if (e.how === 'seen') play('seen', { gain: clamp(0.75 - e.d * 0.03, 0.3, 0.6), rate: 0.72, wet: 1, vital: true, vary: 0.03 })
        if (e.how === 'gone') {
          play('lamp', { own: true, gain: 1.2 })
          play('breath', { at, gain: 1.6, rate: 1.25, wet: 0.9, head: true })
        }
        if (e.how === 'dark') {
          play('lamp', { own: true, take: 1, gain: 1.3 })
          play('breath', { at: { x: s.p.x - sin(s.p.yaw) * 0.5, y: 0, z: s.p.z + cos(s.p.yaw) * 0.5 }, gain: 1.7, rate: 0.75, wet: 0.2, delay: 0.75, head: true })
        }
        if (e.how === 'face') {
          play('lamp', { own: true, take: 0 })
          play('seen', { gain: 1.25, wet: 0.8, vital: true, vary: 0.03 })
        }
        break
      }
      case 'tread':
        play('step', { at: spot(e, -1.5), gain: 0.75, rate: 0.86, wet: 0.8, head: true })
        play('wet', { at: spot(e, -1.5), gain: 0.5, rate: 0.9, wet: 0.6 })
        break
      case 'print':
        play('wet', { at: spot(e, -1.5), gain: 1.15, rate: 0.86, wet: 0.5, head: true })
        play('step', { at: spot(e, -1.5), gain: 0.35, rate: 1.05, wet: 0.4 })
        break
      case 'above':
        play('step', { at: spot(e, 1.7), gain: 1.1, rate: between(1.5, 1.9), wet: 0.9, head: true })
        if (e.n % 4 === 3) play('stone', { at: spot(e, -1.2), gain: 0.35, wet: 0.5, delay: 0.3 })
        if (e.n === 11) play('chitter', { at: spot(e, 1.7), gain: 0.9, rate: 0.7, wet: 0.9, delay: 0.7, head: true })
        break
      case 'sit':
        for (const t of [0, 0.55]) play('pry', { at: spot(e, -0.7), gain: 0.55, rate: 1.75 - t * 0.4, wet: 0.7, delay: t, head: true })
        play('drag', { at: spot(e, -0.7), gain: 0.7, rate: 1.3, wet: 0.5, delay: 0.2 })
        break
      case 'roll':
        play('squeak', { at: spot(e, -1.2), gain: clamp(0.35 + e.v * 0.5, 0.35, 1), rate: 0.9 + e.v * 0.12, wet: 0.7, head: true })
        break
      // --- them
      case 'rise':
        play('drag', { at: spot(e, -0.8), gain: 1.3, wet: 0.5, head: true })
        play('growl', { at: spot(e, -0.6), gain: 0.8, rate: 0.78, delay: 0.7, wet: 0.6, head: true, mouth: true })
        if (e.bed) play('pry', { at: spot(e, -0.6), gain: 0.35, rate: 1.7, delay: 0.5 })
        break
      case 'scream':
        play({ runner: 'scream', stoker: 'roar' }[e.who] ?? 'growl', { at: alive(e.id) ?? spot(e), wet: 0.9, head: true, mouth: true, vital: true, gain: { runner: 2, stoker: 1.8 }[e.who] ?? 1.1 })
        hush(e.id, 2)
        break
      case 'lunge':
        if (e.who === 'matron') play('pounce', { at: spot(e), gain: 1.4, rate: 0.7, wet: 0.8, vital: true, head: true })
        else if (e.who === 'crawler') play('pounce', { at: alive(e.id) ?? spot(e), wet: 0.6, head: true, mouth: true })
        else if (e.who === 'stoker') play('roar', { at: spot(e), gain: 0.8, rate: 1.35, wet: 0.7, head: true, mouth: true })
        else play('growl', { at: alive(e.id) ?? spot(e), gain: 1.25, rate: { walker: 1.05, runner: 1.35, dodger: 1.18 }[e.who], wet: 0.5, head: true, mouth: true })
        hush(e.id, 1.4)
        break
      case 'dodge':
        play('dodge', { at: spot(e), gain: 1.1, wet: 0.4, head: true })
        break
      case 'miss':
        play('swing', { at: spot(e), gain: 0.8, wet: 0.3 })
        break
      case 'land':
        play('drop', { at: spot(e, -1.4), gain: 1.3, wet: 0.7 })
        play('stone', { at: spot(e, -1.4), gain: 0.6, wet: 0.5 })
        break
      case 'crash':
        play('bang', { at: spot(e), gain: 1.3, wet: 1, vital: true })
        play('stone', { at: spot(e), wet: 0.8 })
        play('roar', { at: spot(e), gain: 0.7, rate: 0.8, delay: 0.3, wet: 0.8 })
        break
      case 'flesh': {
        const at = { x: e.px ?? e.x, y: (e.y ?? 1.2) - 1.6, z: e.pz ?? e.z }
        // What burns is heard in one piece, not drop by drop.
        if (e.how === 'burn') {
          if (clock - (last.struck_ ?? 0) > 0.8 && alive(e.id)?.hp > 0) {
            last.struck_ = clock
            play('struck', { at, gain: 1.1, rate: 1.1, wet: 0.6, head: true, mouth: true })
          }
          break
        }
        if (e.plate) play('pipe', { at, gain: 1, rate: 2.3, wet: 0.5 })
        else play('flesh', { at, gain: 1.1, wet: 0.35 })
        if (e.who === 'matron') play('breath', { at, gain: 1.6, rate: 1.6, wet: 0.6 })
        else if (clock - (last.struck_ ?? 0) > 0.35 && alive(e.id)?.hp > 0 && !e.plate) {
          last.struck_ = clock
          play('struck', { at, gain: e.who === 'stoker' ? 1.1 : 0.9, rate: { stoker: 0.62, crawler: 1.35, runner: 1.12 }[e.who] ?? 0.95, wet: 0.5, head: true, mouth: true })
        }
        break
      }
      case 'limb':
        play('burst', { at: { x: e.px ?? e.x, y: (e.y ?? 1.2) - 1.6, z: e.pz ?? e.z }, gain: e.part === 'head' ? 1.2 : 0.9, wet: 0.5, vital: true })
        break
      case 'kill': {
        const u = alive(e.id)
        if (e.how === 'tone') {
          play('drop', { at: spot(e, -1.4), delay: between(0.3, 0.8), wet: 0.7 })
          break
        }
        if (!(u?.gone & 1)) play('dying', { at: spot(e, -0.4), rate: { stoker: 0.6, crawler: 1.4, runner: 1.1 }[e.who] ?? 0.92, wet: 0.6, head: true, mouth: true })
        play(e.who === 'stoker' ? 'boot' : 'drop', { at: spot(e, -1.5), gain: e.who === 'stoker' ? 1.6 : 1, delay: 0.55, wet: 0.6 })
        break
      }
      case 'hurt':
        play('drop', { own: true, gain: 1.2, rate: 1.25, wet: 0.2, vital: true })
        play('flesh', { own: true, gain: 0.8, wet: 0.2 })
        if (clock - grunt > 0.55) {
          grunt = clock
          play('hurt', { own: true, wet: 0.25, vital: true })
        }
        if (theirs) break
        deafen(e.amount * 0.011)
        if (e.amount > 30) deaf = 1
        break
      case 'over':
        if (e.how === 'dead') play('last', { own: true, wet: 0.5, vital: true })
        for (const k in loops) stop(loops[k], 2.5), delete loops[k]
        break
    }
  }
  let spark = 0,
    paid = -9,
    lit_ = -9,
    his = -9,
    moan = 0,
    sing = 0,
    salvo = -1,
    big = 0
  function hush(id, t) {
    const m = mouths.get(id)
    if (m) m.next = max(m.next, clock + t)
  }

  // --- who is there
  function creatures(dt) {
    const near = []
    for (const u of s.dead) {
      if (u.hp <= 0) continue
      near.push([distance(u, s.p), u])
    }
    near.sort((a, b) => a[0] - b[0])
    let danger = 0
    const talking = [...voices].filter((v) => v.mouth).length
    for (let i = 0; i < near.length; i++) {
      const [d, u] = near[i]
      let m = mouths.get(u.id)
      if (!m) mouths.set(u.id, (m = { next: clock + between(0.4, 2.6), gone: random(), x: u.x, z: u.z, left: 1 }))
      if (u.state !== 'sleep' && u.state !== 'dig') danger += { stoker: 1.6, matron: 1.5, runner: 1.25 }[u.kind] ?? 1 / (1 + (d / 4.5) ** 1.6)
      // Feet.
      const way = hypot(u.x - m.x, u.z - m.z)
      m.x = u.x
      m.z = u.z
      const tread = treads[u.kind]
      if (tread && d < tread.reach && way < 1 && u.y < 0.3 && u.state !== 'dig') {
        m.gone += way / (tread.stride * (u.low ? 1.4 : 1))
        if (m.gone >= 1) {
          m.gone %= 1
          m.left = -m.left
          const high = u.high > 0.5 ? 1.5 : -1.5
          if (u.low) play('drag', { at: { x: u.x, y: -1.5, z: u.z }, gain: 0.5, rate: 1.2, wet: 0.3 })
          else if (i < 7) play(tread.sound, { at: { x: u.x, y: high, z: u.z }, gain: tread.gain * (u.state === 'charge' ? 1.5 : 1), rate: tread.rate, wet: 0.45, vary: 0.16, vital: u.kind === 'stoker' })
          if (u.kind === 'stoker') sound.tread?.(d)
        }
      }
      if (u.kind === 'matron') continue
      // Voices, the nearest first, never all at once.
      if (clock < m.next || i > 8 || u.state === 'headless' || u.gone & 1) continue
      if (u.state === 'sleep') {
        // Some of those who only lie there breathe.
        if (d < 4.5) play('breath', { at: { x: u.x, y: u.y - 1.4, z: u.z }, gain: 0.5, rate: 0.8, wet: 0.2, head: true })
        m.next = clock + between(4.5, 6)
        continue
      }
      if (talking >= 6 || clock - spoke < 0.22 || ['attack', 'leap', 'drop', 'rise'].includes(u.state)) continue
      spoke = clock
      const say = (name, o, a, b) => {
        play(name, { at: u, wet: 0.6, head: true, mouth: true, ...o })
        m.next = clock + between(a, b)
      }
      const pitch = 0.9 + u.seed * 0.22
      if (u.kind === 'walker') d > 8 ? say('moan', { gain: 1.5, rate: pitch }, 6, 12) : random() < 0.5 ? say('rattle', { rate: pitch, gain: 1.4 }, 2.6, 5.5) : say(one('growl', 'moan'), { rate: pitch, gain: 1.1 }, 3, 6)
      else if (u.kind === 'runner') say('growl', { rate: 1.18 + u.seed * 0.2, gain: 0.95 }, 1.1, 2.2)
      else if (u.kind === 'crawler') say('chitter', { rate: 0.88 + u.seed * 0.3, gain: u.high > 0.5 ? 1.25 : 0.95 }, 1.5, 3.6)
      else if (u.kind === 'dodger') say('mutter', { rate: 0.86 + u.seed * 0.18, gain: 1 }, 2.2, 4.8)
      else if (u.kind === 'stoker') say('rattle', { rate: 0.58, gain: 1.6 }, 2.2, 4)
    }
    if (mouths.size > 60) for (const id of mouths.keys()) if (!s.dead.some((u) => u.id === id)) mouths.delete(id)
    threat += (clamp(danger / 2.6, 0, 1) - threat) * (1 - exp(-dt * 1.4))
    // Sister Agathe hums while nobody looks at her.
    const her = near.find((n) => n[1].kind === 'matron')?.[1]
    if (her && !her.held && her.state === 'hunt') {
      if (!loops.her || loops.her.at !== her) {
        stop(loops.her)
        loops.her = play('hum', { at: her, loop: true, gain: 1.1, wet: 1.3, head: true, vital: true, vary: 0, fade: 0.25 })
      }
    } else if (loops.her) {
      stop(loops.her, 0.03)
      delete loops.her
    }
  }

  // --- the house itself
  function house(dt) {
    const p = s.p,
      a = random() * 2 * PI,
      room = roomAt(p.x, p.z),
      damp = ['wash', 'drain'].includes(room?.skin)
    const second = one && !one.lead
    const about = (r, y = 0.8) => ({ x: p.x + sin(a) * r, y, z: p.z - cos(a) * r })
    if (clock > drip && !second) {
      play('drip', { at: about(between(2, 8), -1.4), gain: damp ? 1.3 : 0.8, wet: 1.3 })
      drip = clock + (damp ? between(0.5, 2.4) : between(2.5, 11))
    }
    if (clock > pipe && !second) {
      play('pipe', { at: about(between(5, 12), 1.2), gain: 0.55, rate: between(0.7, 1.05), wet: 1.4 })
      pipe = clock + between(16, 46)
    }
    if (clock > groan && !second) {
      play('groan', { gain: 0.6, rate: between(0.75, 1.05), wet: 1.2 })
      groan = clock + between(24, 60)
    }
    if (clock > rat && !second) {
      play('rat', { at: about(between(4, 9), -1.5), gain: 0.9, wet: 0.9 })
      rat = clock + between(35, 90)
    }
    if (clock > far && !second) {
      if (s.tone) play('far', { gain: 0.55, rate: between(0.85, 1), wet: 1.7 })
      far = clock + between(60, 150)
    }
    const want = (name, on, make) => {
      if (on && !loops[name]) loops[name] = make()
      if (!on && loops[name]) {
        stop(loops[name], 1)
        delete loops[name]
      }
    }
    want('air', !second, () => play('air', { loop: true, gain: airy, wet: 0, vital: true, vary: 0, fade: 1.2 }))
    want('bad', !second, () => play('bad', { loop: true, gain: 0.001, wet: 0.2, vital: true, vary: 0 }))
    want('engine', !second && s.power && clock > engineAt, () => play('running', { at: spot(engine), loop: true, gain: 0.75, wet: 0.9, vital: true, vary: 0, fade: 0.8 }))
    if (!s.power) engineAt = clock + 3.7
    want('hoist', !second && s.lift === 'coming', () => play(map.fall ? 'trickle' : 'hoist', { at: spot(cage, 1.5), loop: true, gain: 0.3, wet: 0.9, vital: true, vary: 0, fade: 0.8 }))
    // What you hold sings while it burns, and what you burnt goes on burning.
    want('flame', clock - lit_ < 0.16 && !s.over, () => play('flame', { own: true, loop: true, gain: 1, wet: 0.9, vital: true, vary: 0, fade: 0.05 }))
    if (s.men.length > 1) {
      const o = s.men[1 - p.id]
      want('fire', !one && clock - his < 0.16 && !s.over, () => play('flame', { at: o, loop: true, gain: 1.2, wet: 0.9, vital: true, vary: 0, fade: 0.05 }))
      // On the floor he can be found by ear.
      if (o.down && !o.out && clock > moan && !s.over) {
        play(random() < 0.6 ? 'breath' : 'hurt', { at: { x: o.x, y: -1.2, z: o.z }, gain: between(0.9, 1.4), rate: between(0.72, 0.86), wet: 0.6, head: true })
        moan = clock + between(1.8, 3.4)
      }
    }
    const torch = s.dead.filter((u) => u.fire > s.time).sort((a, b) => distance(a, p) - distance(b, p))[0]
    want('burn', torch, () => play('burn', { at: { x: torch.x, y: -0.4, z: torch.z }, loop: true, gain: 1.4, wet: 0.4, vary: 0, fade: 0.1 }))
    if (torch && loops.burn) loops.burn.at = { x: torch.x, y: -0.4, z: torch.z }
    const bell = phones[s.shop.phone.at]
    if (bell && !s.over && clock > sing) {
      play('ring', { at: spot(bell), gain: 1.5, wet: 1, vital: true, vary: 0.004, head: true })
      sing = clock + 4
    }
    // The guns behind the horizon. The flash comes first, if you can see it.
    const g = guns(s.time)
    if (g.n >= 0 && g.n !== salvo && !second) {
      salvo = g.n
      const open_ = room?.sky || room?.windows || room?.open
      play('front', { gain: open_ ? 1.5 : 0.35, wet: open_ ? 0.6 : 1, delay: 2.6, rate: between(0.85, 1.05), vital: true })
    }
    // A hall answers longer than a passage.
    const size = room ? (room.x1 - room.x0) * (room.z1 - room.z0) * room.h : 90
    big += (clamp(0.3 + Math.sqrt(size) * 0.0135, 0.34, 0.78) - big) * (1 - exp(-dt * 2))
    room_.gain.setTargetAtTime(big, ctx.currentTime, 0.2)
    if (loops.hoist) loops.hoist.gain = 0.3 + 1.1 * clamp(1 - (s.liftAt - s.time) / 60, 0, 1)
    const t = ctx.currentTime
    // Dread, as loud as they are near.
    loops.bad?.near.gain.setTargetAtTime(0.4 * threat ** 1.5 * (s.tone ? 1 : 0.6), t, 0.8)
    loops.air?.near.gain.setTargetAtTime(airy * (s.phase === 'silence' ? 0.12 : 1 - 0.3 * threat), t, 0.9)
    // The note is in every wall and loudest where it comes from.
    const w = whence(s, machine.x, machine.z)
    note.gain.setTargetAtTime(s.tone && !s.over && !second ? 0.006 + 0.16 / (1 + (w.d / 4) ** 1.7) : 0, t, s.tone ? 0.5 : 0.015)
    note.cut.setTargetAtTime(240 + 2200 / (1 + w.d * 0.22), t, 0.5)
    note.side.setTargetAtTime(clamp(sin(atan2(w.x - p.x, p.z - w.z) - p.yaw) * 0.7, -0.8, 0.8), t, 0.12)
  }
  let engineAt = 0
  const airy = 0.11

  // --- you
  function self(dt) {
    const p = s.p,
      t = ctx.currentTime,
      hurt = clamp(1 - p.hp / 62, 0, 1)
    const stress = s.over ? 0 : max(hurt, threat * 0.8)
    if (clock > heart && stress > 0.4) {
      play('beat', { own: true, gain: 0.15 + stress * 0.95, rate: 0.95 + stress * 0.15, wet: 0, vary: 0.02, vital: true })
      sound.beat?.(stress)
      heart = clock + 60 / (58 + 74 * stress)
    }
    if (!breath && bank) breath = play('pant', { own: true, loop: true, gain: 0.001, wet: 0.08, vary: 0, vital: true })
    const puff = s.over ? 0 : clamp((0.62 - p.breath) / 0.5, 0, 1)
    breath?.near.gain.setTargetAtTime(s.over ? 0 : max(puff * 1.6, hurt * 0.8, 0.1 + threat * 0.25), t, 0.25)
    breath?.src.playbackRate.setTargetAtTime(0.82 + 0.4 * max(puff, hurt * 0.7) + threat * 0.08, t, 0.3)
    // Ears.
    dull *= exp(-dt * 1.5)
    deaf *= exp(-dt * 0.9)
    const gone = s.over === 'dead'
    ears.frequency.setTargetAtTime(gone ? 190 : 18000 * (1 - clamp(dull, 0, 0.94)) ** 2 * (1 - hurt * 0.75) + 300, t, gone ? 0.9 : dull > 0.2 && clock - shots < 0.05 ? 0.012 : 0.06)
    outside.gain.setTargetAtTime(gone ? 0.35 : 1 - 0.55 * clamp(dull, 0, 1), t, 0.03)
    ring.gain.setTargetAtTime(gone ? 0 : 0.011 * deaf ** 1.5 + 0.0035 * clamp(dull - 0.35, 0, 1), t, 0.05)
  }

  const sound = {
    // Anything that should shake when he walks.
    tread: null,
    get context() {
      return ctx
    },
    get out() {
      return end_
    },
    voices,
    get threat() {
      return threat
    },
    play,
    async begin() {
      await loadSound()
      open()
      live = true
      ctx?.resume?.().catch(() => {})
      sound.level()
    },
    level() {
      master?.gain.setTargetAtTime(live && audio.enabled ? 0.95 : 0, ctx.currentTime, 0.05)
    },
    // Everything stops where it is, and goes on from there.
    hold(on) {
      if (!ctx) return
      if (on) ctx.suspend().catch(() => {})
      else ctx.resume().catch(() => {})
      sound.level()
    },
    clear() {
      for (const v of [...voices]) stop(v, 0.1)
      voices.clear()
      for (const k in loops) delete loops[k]
      breath = null
      mouths.clear()
      clock = threat = dull = deaf = spoke = 0
      heart = 0
      sting = grunt = paid = lit_ = -99
      sing = 0
      salvo = -1
      last.struck_ = -9
      drip = 1.5
      pipe = 9
      groan = 14
      rat = 30
      far = 45
      engineAt = 0
    },
    hear(events, state) {
      s = state
      if (!live || !bank) return
      spark = 0
      for (const e of events) happen(e)
    },
    // `quiet`: only the house, for the page before the game.
    update(state, dt, yaw, quiet) {
      s = state
      if (!live || !bank || !ctx) return
      clock += dt
      const p = s.p,
        l = ctx.listener,
        fx = sin(yaw),
        fz = -cos(yaw)
      if (l.positionX) {
        l.positionX.value = p.x
        l.positionZ.value = p.z
        l.forwardX.value = fx
        l.forwardZ.value = fz
      } else {
        l.setPosition(p.x, 0, p.z)
        l.setOrientation(fx, 0, fz, 0, 1, 0)
      }
      if (!quiet) creatures(dt)
      house(dt)
      if (!quiet) self(dt)
      // Follow what moves, and what you have turned a corner on.
      look -= dt
      if (look <= 0) {
        look = 0.12
        for (const v of voices) if (v.at) place(v)
      }
    },
    dispose() {
      live = false
      if (!ctx) return
      const old = ctx
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.1)
      setTimeout(() => old.close().catch(() => {}), 500)
      ctx = null
      voices.clear()
    },
  }
  return sound
}
