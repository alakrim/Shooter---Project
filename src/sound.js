import { fires } from './fires.js'
import { cover, distance, fuze, sight, wall } from './battle.js'
import { height } from './ground.js'
import { foley } from './foley.js'
import { reloadPhase, weapons } from './arsenal.js'
import { flareAge, flareX, rainfall } from './conditions.js'
import cues from './sounds.json' with { type: 'json' }
import whispers from './whispers.json' with { type: 'json' }
import { clamp } from './sums.js'

// Keep the near microphone for the listener's own weapon. Walls and distance
// roll off high frequencies, while smoke only affects sight.
export function reportMix(e, p, obstacles) {
  const d = distance(e, p)
  const close = e.id === p.id
  const behind =
    !close &&
    d > 1 &&
    wall(
      e.x,
      e.y,
      e.z,
      (p.x - e.x) / d,
      (height(p.x, p.z) + sight.eyeHeight(p.crouch) - e.y) / d,
      (p.z - e.z) / d,
      d,
      obstacles,
    ) < d
  return {
    mid: !close && (behind || d > 10),
    hz: behind ? 980 : d > 6 ? 15000 / (1 + d * 0.074) : 0,
    gain: close ? 1.31 : ((behind ? 0.53 : 1) * 0.86) / (1 + d * 0.078),
    delay: close ? 0 : d / 343,
  }
}

function bearing(e, p, yaw, d) {
  return ((e.x - p.x) * Math.cos(yaw) + (e.z - p.z) * Math.sin(yaw)) / (d + 0.1)
}

// The crack comes from the nearest point of the actual shot segment.
// Rounds stopped by a parapet or passing high overhead don't buzz the ear.
export function flyby(e, p, yaw) {
  const x = e.ex - e.x,
    z = e.ez - e.z,
    y = e.ey - e.y
  const dx = p.x - e.x,
    dz = p.z - e.z,
    dy = height(p.x, p.z) + sight.eyeHeight(p.crouch) - e.y
  const length2 = x * x + y * y + z * z
  if (length2 < 9) return null
  const t = (dx * x + dy * y + dz * z) / length2
  if (t <= 0 || t >= 1) return null
  const a = x * t - dx,
    b = z * t - dz
  const miss = Math.hypot(a, b, y * t - dy)
  if (miss >= 1.75) return null
  return { pan: (a * Math.cos(yaw) + b * Math.sin(yaw)) / (miss + 0.08), strength: 1 - miss / 1.75 }
}

export const audio = {
  enabled: true,
  active: false,
  voices: 0,
  internal: new Set(),
  async prepare() {
    // Load while the orders map is open. One compressed stream, one decode.
    // Keep procedural sound available while loading and on unsupported devices.
    try {
      const file = await fetch(new URL('./field.ogg', import.meta.url))
      if (!file.ok && file.status !== 0) throw new Error('Audio request failed')
      const decoder = new OfflineAudioContext(1, 1, 32000)
      const bank = await decoder.decodeAudioData(await file.arrayBuffer())
      if (bank.duration < cues.downpour[0] + cues.downpour[1]) throw new Error('Incomplete audio')
      this.bank = bank
    } catch (error) {
      console.warn('Using procedural battlefield audio', error)
    }
    try {
      const file = await fetch(new URL('./whispers.ogg', import.meta.url))
      const decoder = new OfflineAudioContext(1, 1, 16000)
      this.whispers = await decoder.decodeAudioData(await file.arrayBuffer())
    } catch (error) {
      console.warn('Using breath alone for first contact', error)
    }
  },
  toggle() {
    this.enabled = !this.enabled
    this.mix(this.active)
  },
  init() {
    if (!window.AudioContext) return
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext())
      this.master = ctx.createGain()
      this.master.gain.value = 0
      this.master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination)
      // External sound passes through the hearing filter. Breathing and pulse
      // stay close and audible when a blast dulls the rest of the world.
      this.outside = ctx.createBiquadFilter()
      this.outside.frequency.value = 18000
      this.outside.Q.value = -3
      this.outside.connect(this.master)
      this.samples = foley(ctx)
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
      const a = this.noise.getChannelData(0)
      for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1
      const loop = (hz, volume, pan, offset, rain = false) => {
        const wind = ctx.createBufferSource(),
          filter = ctx.createBiquadFilter(),
          gain = ctx.createGain(),
          lr = ctx.createStereoPanner()
        wind.buffer = rain && this.bank ? this.bank : this.noise
        wind.loop = true
        if (rain && this.bank) {
          wind.loopStart = cues.downpour[0]
          wind.loopEnd = wind.loopStart + cues.downpour[1]
          offset += wind.loopStart
        }
        filter.frequency.value = hz
        gain.gain.value = volume
        lr.pan.value = pan
        wind.connect(filter).connect(gain).connect(lr).connect(this.outside)
        wind.start(0, offset)
        return gain.gain
      }
      loop(262, 0.28, 0, 0)
      this.rainLevel = this.bank ? 0.48 : 0.052
      this.rain = [loop(7500, 0, -0.8, 0.72, true), loop(6950, 0, 0.8, 2.37, true)]
      this.whine = ctx.createOscillator()
      this.approach = ctx.createStereoPanner()
      this.warning = ctx.createGain()
      this.warning.gain.value = 0
      this.whine.connect(this.warning).connect(this.approach).connect(this.outside)
      this.whine.start()
    }
    this.ctx.resume().catch(() => {})
    this.mix(true)
  },
  reset() {
    this.quiet()
    this.fireAt =
      this.next =
      this.cryAt =
      this.crackAt =
      this.footAt =
      this.debrisAt =
      this.strikeAt =
      this.beat =
      this.breath =
        0
    this.gaspAt = this.casingAt = this.panic = this.steps = this.shots = this.breathIndex = 0
    this.shock = 0
    this.startle = 0
    this.lastContact = -Infinity
    this.loading = false
    this.reloadPhase = 0
    this.lastTick = -1
    if (this.ctx) {
      this.outside.frequency.setTargetAtTime(18000, this.ctx.currentTime, 0.015)
      this.warning.gain.setTargetAtTime(0, this.ctx.currentTime, 0.01)
    }
  },
  quiet() {
    // A soldier's pulse and breathing must not follow a transfer.
    for (const source of this.internal) source.stop()
    this.internal.clear()
  },
  contact(tick) {
    // One intake of breath on a fresh encounter, never for every soldier in
    // a group. A break in sight of at least twelve seconds re-arms it.
    const fresh = tick - this.lastContact > 360
    this.lastContact = tick
    if (!fresh || !this.ctx || !this.active || !this.enabled || this.panic > 0.1) return
    this.startle = 1
    const t = this.ctx.currentTime
    this.beat = t
    this.breath = t + 0.85
    this.voice(720, 2100, 0.26, 0.105, 0, 'noise', 0, true)
    if (this.bank) this.sample('gear2', 0.16, -0.08, 0.95, true)
    if (!this.whispers || this.voices >= 46 || t < (this.nextWhisper ?? 0)) return
    // Keep the shuffle bag and cooldown across transfers. This is private
    // audio, never a simulation event that another soldier could hear.
    const bag = (this.lines ??= [])
    if (!bag.length) {
      for (let i = 0; i < whispers.length; i++) bag.push(i)
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[bag[i], bag[j]] = [bag[j], bag[i]]
      }
      if (bag.at(-1) === this.lastLine) bag.unshift(bag.pop())
    }
    this.lastLine = bag.pop()
    const [, offset, duration] = whispers[this.lastLine]
    const src = this.ctx.createBufferSource()
    const gain = this.ctx.createGain()
    const rate = 0.97 + Math.random() * 0.06
    src.buffer = this.whispers
    src.playbackRate.value = rate
    gain.gain.value = 0.78
    this.sample(this.bank ? 'pant0' : 'breath', 0.37, 0, 1.08, true)
    this.output(src, src, gain, -0.04, true, t + 0.31, duration / rate, offset)
    this.breath = t + 0.35 + duration / rate
    this.nextWhisper = t + 16
  },
  mix(active) {
    this.active = active
    if (this.ctx)
      this.master.gain.setTargetAtTime(active && this.enabled ? 0.69 : 0, this.ctx.currentTime, 0.018)
  },
  // Limit transients, reserving room for the listener, close cracks and shells.
  output(src, node, gain, pan, close, at, duration, offset = 0) {
    this.voices++
    if (close) this.internal.add(src)
    src.onended = () => {
      this.internal.delete(src)
      this.voices--
    }
    const lr = this.ctx.createStereoPanner()
    lr.pan.value = clamp(pan, -1, 1)
    node
      .connect(gain)
      .connect(lr)
      .connect(close ? this.master : this.outside)
    src.start(at, offset)
    src.stop(at + duration)
  },
  sample(name, volume, pan = 0, rate = 1, close = false, delay = 0, hz = 0) {
    const c = this.ctx
    if (!c || !this.enabled || !this.active || this.voices >= 48) return
    const src = c.createBufferSource(),
      gain = c.createGain()
    const cue = this.bank && cues[name]
    src.buffer = cue ? this.bank : this.samples[name]
    let node = src
    if (hz) {
      node = c.createBiquadFilter()
      node.frequency.value = hz
      src.connect(node)
    }
    src.playbackRate.value = rate
    gain.gain.value = volume
    this.output(
      src,
      node,
      gain,
      pan,
      close,
      c.currentTime + delay,
      (cue ? cue[1] : src.buffer.duration) / rate,
      cue ? cue[0] : 0,
    )
  },
  // A pea whistle: two notes a few hertz apart, chopped by the pea.
  whistle(volume = 1) {
    const c = this.ctx
    if (!c || !this.enabled || !this.active) return
    const t = c.currentTime,
      gain = c.createGain(),
      pea = c.createOscillator(),
      depth = c.createGain()
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.11 * volume, t + 0.05)
    gain.gain.setValueAtTime(0.11 * volume, t + 1.05)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.5)
    pea.frequency.setValueAtTime(29, t)
    pea.frequency.linearRampToValueAtTime(37, t + 1.3)
    depth.gain.value = 0.045 * volume
    pea.connect(depth).connect(gain.gain)
    for (const hz of [2310, 2368]) {
      const o = c.createOscillator()
      o.type = 'triangle'
      o.frequency.setValueAtTime(hz * 0.94, t)
      o.frequency.exponentialRampToValueAtTime(hz, t + 0.09)
      o.connect(gain)
      o.start(t)
      o.stop(t + 1.52)
    }
    pea.start(t)
    pea.stop(t + 1.52)
    gain.connect(this.outside)
  },
  // Two strikes on a suspended shell casing at the command post.
  alarm(post, p, yaw) {
    const d = distance(post, p)
    const pan = bearing(post, p, yaw, d)
    const level = 0.19 / (1 + 0.09 * d)
    for (const delay of [d / 343, d / 343 + 0.38]) {
      this.voice(535, 531, 1.65, level, pan, 'sine', delay)
      this.voice(1431, 1426, 0.87, level * 0.63, pan, 'sine', delay)
      this.voice(2950, 820, 0.12, level * 1.2, pan, 'noise', delay)
    }
  },
  // Steel, cloth and breath. Nothing anybody would hear ten steps away.
  blade(d) {
    const level = 0.32 / (1 + d * d * 0.12)
    if (level < 0.015) return
    this.voice(420, 160, 0.13, level, 0, 'noise')
    this.voice(2600, 900, 0.07, level * 0.4, 0, 'noise', 0.02)
    this.voice(150, 62, 0.2, level * 0.7, 0, 'sine', 0.03)
  },
  // One tick of the officer's watch, close to the ear.
  watch() {
    this.voice(3900, 2600, 0.028, 0.09, 0, 'square', 0, true)
    this.voice(2700, 1900, 0.03, 0.05, 0, 'square', 0.14, true)
  },
  voice(freq, end, duration, volume, pan = 0, mode = 'noise', delay = 0, close = false) {
    const c = this.ctx
    if (!c || !this.enabled || !this.active || this.voices >= 48) return
    const t = c.currentTime + delay,
      gain = c.createGain()
    const src = mode === 'noise' ? c.createBufferSource() : c.createOscillator()
    let node = src
    if (mode === 'noise') {
      src.buffer = this.noise
      node = c.createBiquadFilter()
      src.connect(node)
    } else src.type = mode
    node.frequency.setValueAtTime(freq, t)
    node.frequency.exponentialRampToValueAtTime(end, t + duration)
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.004)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    this.output(src, node, gain, pan, close, t, duration, mode === 'noise' ? Math.random() : 0)
  },
  step(u, p, yaw, surface) {
    if (!this.ctx || !this.enabled || !this.active) return
    const me = u.id === p.id,
      t = this.ctx.currentTime
    const d = distance(u, p)
    if (!me && (t < this.footAt || this.voices >= 32 || d > 8)) return
    const pan = me ? 0 : bearing(u, p, yaw, d)
    if (!me) this.footAt = t + 0.104
    const volume = (u.crouch ? 0.34 : u.sprinting ? 1.35 : 1) * (me ? 0.63 : 0.45 / (1 + d * 0.55))
    const type = surface < 0 ? 'wood' : surface > 0 ? 'water' : 'mud'
    const variant = 1 + Math.floor(Math.random() * (surface > 0 ? 2 : 3))
    this.sample(this.bank ? type + variant : type, volume, pan, 0.9 + Math.random() * 0.17)
    if (me && this.bank && ++this.steps % 2 === 0)
      this.sample(this.steps % 4 ? 'gear1' : 'gear2', volume * 0.29, 0.09, 0.96)
  },
  update(s, p, yaw) {
    if (!this.ctx || !this.enabled || !this.active || this.lastTick === s.tick) return
    const previous = this.lastTick
    const dt = previous < 0 ? 0 : (s.tick - previous) / 30
    this.lastTick = s.tick
    const t = this.ctx.currentTime
    this.shock = Math.max(0, this.shock - dt * 0.56)
    this.panic = Math.max(0, this.panic - dt / 7.5)
    this.startle = Math.max(0, this.startle - dt / 3.2)
    const pressure = Math.max(this.shock, p.suppression * 0.63, clamp((43 - p.hp) / 52, 0, 0.72))
    const focus = Math.max(pressure, this.startle ** 4 * 0.31)
    this.outside.frequency.setTargetAtTime(18000 * Math.exp(-3.34 * focus), t, 0.055)
    // A single nearest fire, sampled a few times a second. Leave headroom
    // for a close pass, speech and the player's weapon in larger battles.
    if (t >= this.fireAt && this.voices < 30) {
      this.fireAt = t + 0.28
      let nearest = 10,
        pan = 0
      for (const [x, z] of fires) {
        const d = Math.hypot(x - p.x, z - p.z)
        if (d >= nearest) continue
        nearest = d
        pan = bearing({ x, z }, p, yaw, d)
      }
      if (nearest < 10) {
        const gain = (1 - nearest / 10) * 0.29
        this.fireAt = t + 0.093 + Math.random() * 0.24
        this.voice(960 + Math.random() * 1900, 420, 0.042 + Math.random() * 0.11, gain, pan)
        if (Math.random() < 0.54) this.voice(550, 154, 0.74, gain * 0.78, pan, 'noise', 0.006)
      }
    }
    // Distant thunder and a hollow flare launch. Drive one-shots off clock
    // crossings so skipped guest frames still play the cue once.
    if (previous >= 0 && dt < 0.6) {
      if (this.bank && previous < 119 && s.tick >= 119)
        this.sample('shell2', 0.15, -0.53, 0.69, false, 0, 315)
      if (flareAge(previous) < 0 && flareAge(s.tick) >= 0) {
        const origin = { x: flareX(s.tick), z: 0 }
        const d = distance(p, origin),
          pan = bearing(origin, p, yaw, d)
        const v = 1 / (1 + d * 0.05)
        this.voice(530, 78, 0.53, v * 0.57, pan)
        this.voice(1890, 490, 0.81, v * 0.2, pan, 'noise', 0.08)
        this.voice(3100, 980, 1.65, v * 0.17, pan, 'noise', 0.73)
      }
    }
    const wet = rainfall(s.tick)
    for (const channel of this.rain) channel.setTargetAtTime(this.rainLevel * (0.3 + 0.7 * wet), t, 0.18)
    let whistle = 0
    if (s.impact) {
      const d = distance(s.impact, p),
        approach = clamp(1 - fuze(s.tick) / 1.67, 0, 1)
      this.approach.pan.setTargetAtTime(bearing(s.impact, p, yaw, d), t, 0.045)
      this.whine.frequency.setTargetAtTime(1630 - 1120 * approach * approach, t, 0.036)
      whistle = (0.094 * approach ** 2) / (1 + d * 0.16)
    }
    this.warning.gain.setTargetAtTime(whistle, t, 0.022)
    if (!p.hp) return
    const loading = p.load > 0
    if (loading !== this.loading) {
      this.loading = loading
      this.sample(this.bank ? (loading ? 'bolt1' : 'bolt2') : 'bolt', 0.42, 0.18, loading ? 0.9 : 1.04)
    }
    if (this.bank && loading) {
      const phase = reloadPhase(p)
      const prev = phase < this.reloadPhase ? 0 : this.reloadPhase
      if (prev < 0.33 && phase >= 0.33) this.sample('gear1', 0.32, 0.26, 0.94, true)
      if (prev < 0.8 && phase >= 0.8) this.sample('bolt1', 0.28, 0.15, 1.22, true)
      this.reloadPhase = phase
    } else this.reloadPhase = 0
    const exertion = Math.max(p.sprinting ? 0.69 : 0, (1 - (p.stamina ?? 1)) * 0.91)
    const nerves = Math.max(pressure, this.panic, this.startle * 0.84, exertion * 0.53)
    if (nerves > 0.22 && t >= this.beat) {
      this.beat = t + 0.9 - 0.43 * nerves
      this.voice(126, 56, 0.25, 0.36 * nerves, 0, 'sine', 0, true)
      this.voice(101, 52, 0.28, 0.29 * nerves, 0, 'sine', 0.146, true)
    }
    if ((nerves > 0.12 || p.walking) && t >= this.breath) {
      const effort = Math.max(this.panic, pressure * 0.72, this.startle * 0.71, exertion)
      const variant = (effort > 0.55 ? 0 : 2) + (this.breathIndex++ % 2)
      const rate = 0.83 + 0.27 * effort + Math.random() * 0.08
      this.breath = t + 1.12 / rate + (1 - effort) * (0.53 + Math.random() * 0.29)
      this.sample(this.bank ? 'pant' + variant : 'breath', 0.16 + 0.94 * effort, 0, rate, true)
    }
  },
  event(e, p, yaw = p.yaw, obstacles, surface) {
    if (!this.ctx || !this.enabled || !this.active) return
    const d = distance(e, p),
      me = p.id === e.id,
      t = this.ctx.currentTime
    const pan = bearing(e, p, yaw, d)
    if (e.kind === 'shell') {
      const frag = !!e.frag
      const v = (frag ? 0.87 : 1.42) / (1 + d * (frag ? 0.115 : 0.062))
      const delay = d / 343
      const cutoff = d > 18 ? 2600 : 0
      if (this.bank) {
        const cue = Math.random() < 0.5 ? 'shell1' : 'shell2'
        this.sample(cue, v * 1.17, pan, (frag ? 1.26 : 0.84) + Math.random() * 0.15, false, delay, cutoff)
        // The returning report is quieter, muffled and offset in the stereo field.
        if (!frag && this.voices < 36) this.sample(cue, v * 0.29, -pan * 0.73, 0.73, false, delay + 0.31, 670)
      } else this.voice(2800, 56, frag ? 0.75 : 1.96, v, pan, 'noise', delay)
      this.voice(frag ? 4600 : 2600, 124, frag ? 0.17 : 0.32, v * 0.67, pan, 'noise', delay)
      this.voice(frag ? 158 : 116, 36, frag ? 0.46 : 1.18, v * 0.58, 0, 'sine', delay + 0.012)
      if (d < 20) {
        // A second impact in the phone speaker's mid bass, then falling grit.
        this.voice(225, 85, 0.33, v * 0.31, pan, 'triangle', delay + 0.062)
        if (this.voices < 36)
          for (let i = 0; i < (frag ? 2 : 4); i++) {
            this.voice(
              2600 + Math.random() * 3200,
              350,
              0.11 + Math.random() * 0.16,
              v * 0.115,
              Math.random() * 1.8 - 0.9,
              'noise',
              delay + 0.23 + i * 0.15 + Math.random() * 0.12,
            )
          }
      }
      this.shock = Math.max(this.shock, clamp(frag ? (9 - d) / 9 : (16 - d) / 11, 0, 1))
      if (d < (frag ? 5 : 9)) this.voice(3040, 2260, frag ? 0.87 : 1.7, 0.023, 0, 'sine', delay + 0.04, true)
    } else if (e.kind === 'shot') {
      if (!me && t >= this.crackAt) {
        const pass = flyby(e, p, yaw)
        if (pass) {
          this.crackAt = t + 0.104
          this.voice(11000, 1500, 0.116, 0.28 + pass.strength * 0.64, pass.pan)
          this.voice(1270, 253, 0.25, 0.058, pass.pan, 'sine', 0.017)
        }
      }
      if (e.stopped && t >= this.debrisAt && this.voices < 35) {
        const end = { x: e.ex, z: e.ez },
          dist = distance(end, p)
        if (dist < 8) {
          this.debrisAt = t + 0.094
          const material = cover[e.cover]?.kind
          const level = material ? 0 : surface?.(e.ex, e.ez)
          const az = bearing(end, p, yaw, dist)
          const gain = 0.62 / (1 + dist * 0.69)
          const lag = Math.hypot(e.ex - e.x, e.ez - e.z) / 650 + dist / 343
          if (material === 'stone') {
            this.voice(8100, 570, 0.138, gain, az, 'noise', lag)
            this.voice(2880, 710, 0.18, gain * 0.092, az, 'sine', lag + 0.016)
          } else if (this.bank) {
            const cue = material === 'timber' || level < 0 ? 'wood2' : level > 0 ? 'water1' : 'mud2'
            this.sample(cue, gain, az, 1.37 + Math.random() * 0.38, false, lag)
          } else this.voice(2600, 210, 0.16, gain, az, 'noise', lag)
        }
      }
      if (!me && (t < this.next || this.voices >= 34)) return
      this.next = t + 0.05
      if (this.bank) {
        const { mid, gain, delay, hz } = reportMix(e, p, obstacles)
        const variant = mid ? 2 : me ? this.shots++ % 2 : Math.floor(Math.random() * 2)
        const gun = weapons[e.gun]
        const rate =
          [0.98, 1.02, 0.92, 0.89, 1.09][e.role] * (gun?.pellets ? 0.8 : gun?.pierce ? 0.72 : 1) +
          (Math.random() - 0.5) * 0.064
        const cue = 'fire' + e.role + variant
        this.sample(cue, gain, pan, rate, false, delay, hz)
        if (me && this.voices < 43) {
          this.voice(201, 68, 0.173, [0.28, 0.14, 0.21, 0.37, 0.22][e.role], 0.06, 'triangle', 0.005)
          this.voice(4100, 1230, 0.08, 0.105, 0.23, 'noise', 0.067, true)
        }
        if (me && t >= this.casingAt) {
          this.casingAt = t + 0.32
          this.sample(Math.random() < 0.5 ? 'case1' : 'case2', 0.15, 0.42, 0.95, false, 0.24)
          // A single short reflection from nearby masonry. Spend at most one
          // extra voice per ejection and stop reflecting after a breach.
          let nearest = 20,
            reflector
          for (const c of obstacles ?? []) {
            if (c.kind !== 'stone') continue
            const d = distance(p, c)
            if (d >= 4 && d < nearest) {
              nearest = d
              reflector = c
            }
          }
          if (reflector && this.voices < 32)
            this.sample(
              cue,
              0.21 / (1 + nearest * 0.1),
              bearing(reflector, p, yaw, nearest),
              rate,
              false,
              (nearest * 2) / 343,
              1860,
            )
        }
        return
      }
      const v = me ? 0.97 : 0.56 / (1 + d * 0.147),
        delay = d / 343
      this.voice(me ? 9700 : 5500 / (1 + d * 0.043), 320, 0.255, v, pan, 'noise', delay)
      const pitch = [151, 240, 143, 109, 195][e.role]
      this.voice(pitch, 43, e.role === 3 ? 0.48 : 0.29, v * 0.64, pan, 'triangle', delay)
      this.voice(1380, 86, 0.74, v * 0.54, -pan, 'noise', delay + 0.075)
      if (me && (e.role === 0 || e.role === 3)) {
        this.voice(4200, 480, 0.14, 0.27, 0.25, 'noise', 0.22)
        this.voice(2670, 760, 0.11, 0.21, 0.23, 'noise', 0.37)
      }
    } else if (e.kind === 'jam') {
      // A dead trigger and the rattle of a working action.
      if (me) {
        this.voice(3100, 1900, 0.05, 0.3, 0.2, 'square')
        this.sample('bolt', 0.36, 0.25, 0.82, false, 0.32)
      }
    } else if (e.kind === 'throw') {
      if (me) {
        this.sample('bolt', 0.29, -0.25, 1.4)
        this.voice(2500, 780, 1.7, 0.3, 0, 'noise', 0.68)
      }
    } else if (e.kind === 'hit' && me && !e.dead && p.hp > 0) {
      // A wound is startling even at high health. A burst prolongs the
      // response without layering gasps or interrupting every breath.
      this.panic = 1
      if (t >= this.gaspAt) {
        this.gaspAt = t + 1.4
        this.quiet()
        this.beat = t
        this.breath = t + 0.215
        this.voice(740, 81, 0.24, 0.89, 0, 'noise', 0, true)
        if (this.bank)
          this.sample(Math.random() < 0.5 ? 'hurt1' : 'hurt2', 0.69, 0, 0.91 + Math.random() * 0.09, true)
      }
    } else if (e.kind === 'hit' && !me) {
      // Short, local fabric snap and body weight. A second, delayed impact
      // and the clatter of loose kit follow the collapse. Limit overlapping
      // sounds in a burst independently from the player's breathing.
      if (d < 18 && t >= this.strikeAt && this.voices < 35) {
        this.strikeAt = t + 0.069
        const gain = (0.48 + Math.min(e.power ?? 0.6, 1) * 0.36) / (1 + d * 0.24)
        const delay = d / 343
        this.voice(3400, 315, 0.084, gain * 0.62, pan, 'noise', delay)
        this.voice(166, 61, 0.118, gain * 0.33, pan, 'triangle', delay + 0.007)
        if (this.bank)
          this.sample('slop', gain * 0.47, pan, 1.93 + Math.random() * 0.29, false, delay + 0.012, 2400)
        if (e.dead) {
          const contact = delay + (e.blast ? 0.67 : e.y < 0.89 ? 0.41 : 0.55)
          const level = surface?.(e.x, e.z) ?? 0
          this.voice(111, 38, 0.22, gain * 0.42, pan, 'sine', contact)
          if (this.bank) {
            this.sample(
              level > 0 ? 'water2' : level < 0 ? 'wood1' : 'mud3',
              gain * 0.91,
              pan,
              0.67,
              false,
              contact,
            )
            this.sample('gear2', gain * 0.69, pan, 0.76, false, contact + 0.067)
          }
        }
      }
      if (t >= this.cryAt && d < 21 && !e.head && this.voices < 36 && (e.dead || e.power > 0.49)) {
        this.cryAt = t + (e.dead ? 0.87 : 1.28)
        const name = (e.dead ? 'fall' : 'cry') + (Math.random() < 0.5 ? '1' : '2')
        this.sample(
          this.bank ? name : 'cry',
          (e.dead ? 0.73 : 0.45) / (1 + d * 0.16),
          pan,
          0.84 + Math.random() * 0.22,
          false,
          0.07 + d / 343,
        )
      }
    } else if (e.dead) {
      if (me) this.quiet()
      if (t >= this.cryAt && d < 29) {
        this.cryAt = t + 0.86
        const name = (Math.random() < 0.33 ? 'cry' : 'fall') + (Math.random() < 0.5 ? '1' : '2')
        this.sample(this.bank ? name : 'cry', 0.76 / (1 + d * 0.16), pan, 0.84 + Math.random() * 0.22)
      }
    } else if (me || e.by === p.id) this.voice(930, 134, 0.23, 0.68)
  },
}
