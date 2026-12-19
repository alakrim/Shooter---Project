import { clamp, distance, fuze, sight } from './battle.js'
import { height } from './ground.js'
import { foley } from './foley.js'
import { rainfall } from './weather.js'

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
      const loop = (hz, volume, pan, offset) => {
        const wind = ctx.createBufferSource(),
          filter = ctx.createBiquadFilter(),
          gain = ctx.createGain(),
          lr = ctx.createStereoPanner()
        wind.buffer = this.noise
        wind.loop = true
        filter.frequency.value = hz
        gain.gain.value = volume
        lr.pan.value = pan
        wind.connect(filter).connect(gain).connect(lr).connect(this.outside)
        wind.start(0, offset)
        return gain.gain
      }
      loop(262, 0.39, 0, 0)
      this.rain = [loop(5500, 0, -0.8, 0.72), loop(4900, 0, 0.8, 1.58)]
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
    this.next = this.cryAt = this.crackAt = this.footAt = this.debrisAt = this.beat = this.breath = 0
    this.shock = 0
    this.loading = false
    this.lastTick = -1
    if (this.ctx) {
      this.outside.frequency.setTargetAtTime(18000, this.ctx.currentTime, 0.015)
      this.warning.gain.setTargetAtTime(0, this.ctx.currentTime, 0.01)
    }
  },
  mix(active) {
    this.active = active
    if (this.ctx)
      this.master.gain.setTargetAtTime(active && this.enabled ? 0.69 : 0, this.ctx.currentTime, 0.018)
  },
  // Limit transients, reserving room for the listener, close cracks and shells.
  output(src, node, gain, pan, close, at, duration, offset = 0) {
    this.voices++
    src.onended = () => this.voices--
    const lr = this.ctx.createStereoPanner()
    lr.pan.value = clamp(pan, -1, 1)
    node
      .connect(gain)
      .connect(lr)
      .connect(close ? this.master : this.outside)
    src.start(at, offset)
    src.stop(at + duration)
  },
  sample(name, volume, pan = 0, rate = 1, close = false) {
    const c = this.ctx
    if (!c || !this.enabled || !this.active || this.voices >= 48) return
    const src = c.createBufferSource(),
      gain = c.createGain()
    src.buffer = this.samples[name]
    src.playbackRate.value = rate
    gain.gain.value = volume
    this.output(src, src, gain, pan, close, c.currentTime, src.buffer.duration / rate)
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
    const volume = (u.crouch ? 0.34 : 1) * (me ? 0.63 : 0.45 / (1 + d * 0.55))
    this.sample(surface < 0 ? 'wood' : surface > 0 ? 'water' : 'mud', volume, pan, 0.9 + Math.random() * 0.2)
  },
  update(s, p, yaw) {
    if (!this.ctx || !this.enabled || !this.active || this.lastTick === s.tick) return
    const dt = this.lastTick < 0 ? 0 : (s.tick - this.lastTick) / 30
    this.lastTick = s.tick
    const t = this.ctx.currentTime
    this.shock = Math.max(0, this.shock - dt * 0.56)
    const pressure = Math.max(this.shock, p.suppression * 0.63, clamp((43 - p.hp) / 52, 0, 0.72))
    this.outside.frequency.setTargetAtTime(18000 * Math.exp(-3.34 * pressure), t, 0.055)
    const wet = rainfall(s.tick)
    for (const channel of this.rain) channel.setTargetAtTime(0.016 + 0.049 * wet, t, 0.18)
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
      this.sample('bolt', 0.37, 0.18, this.loading ? 0.74 : 1.04)
    }
    if (pressure > 0.22 && t >= this.beat) {
      this.beat = t + 0.9 - 0.43 * pressure
      this.voice(126, 56, 0.25, 0.36 * pressure, 0, 'sine', 0, true)
      this.voice(101, 52, 0.28, 0.29 * pressure, 0, 'sine', 0.146, true)
    }
    if ((pressure > 0.2 || p.walking) && t >= this.breath) {
      this.breath = t + 1.79 - 0.6 * pressure
      this.sample('breath', 0.14 + 0.66 * pressure, 0, 0.76 + 0.29 * pressure, true)
    }
  },
  event(e, p, yaw = p.yaw) {
    if (!this.ctx || !this.enabled || !this.active) return
    const d = distance(e, p),
      me = p.id === e.id,
      t = this.ctx.currentTime
    const pan = bearing(e, p, yaw, d)
    if (e.kind === 'shell') {
      const v = 1.42 / (1 + d * 0.062)
      const delay = d / 343
      this.voice(2800, 56, 1.96, v, pan, 'noise', delay)
      this.voice(116, 28, 1.35, v, 0, 'sine', delay)
      this.voice(560, 98, 1.8, v * 0.69, -pan, 'noise', delay + 0.19)
      this.shock = Math.max(this.shock, clamp((16 - d) / 11, 0, 1))
      if (d < 9) this.voice(3040, 2260, 1.7, 0.023, 0, 'sine', 0.04, true)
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
          this.voice(4700, 210, 0.26, 0.61 / (1 + dist), bearing(end, p, yaw, dist))
        }
      }
      if (!me && (t < this.next || this.voices >= 34)) return
      this.next = t + 0.05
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
    } else if (e.kind === 'throw') {
      if (me) {
        this.sample('bolt', 0.29, -0.25, 1.4)
        this.voice(2500, 780, 1.7, 0.3, 0, 'noise', 0.68)
      }
    } else if (e.dead && t >= this.cryAt && d < 29) {
      this.cryAt = t + 0.73
      this.sample('cry', 0.76 / (1 + d * 0.16), pan, 0.75 + Math.random() * 0.42)
    } else if (me || e.by === p.id) this.voice(930, 134, 0.23, 0.68)
  },
}
