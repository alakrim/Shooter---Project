import { distance } from './navigation.js'
import { random } from './ground.js'
import { rainfall } from './conditions.js'
import { clamp } from './sums.js'

// Make a handful of ragged, wet clods once. Render short-lived stamps into
// the existing HUD canvas so they can slide down the glass independently.
function clod(seed) {
  const r = random(seed)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const g = canvas.getContext('2d')
  g.translate(128, 128)
  const stain = g.createRadialGradient(0, 0, 9, 0, 0, 105)
  stain.addColorStop(0, '#1c1009ef')
  stain.addColorStop(0.52, '#4528196e')
  stain.addColorStop(1, '#65432d00')
  g.fillStyle = stain
  g.fillRect(-112, -112, 224, 224)
  // A thin translucent wash, clumps of silt, then small satellite drops.
  for (let i = 0; i < 118; i++) {
    const a = 6.283 * r(),
      h = i < 36 ? Math.sqrt(r()) * 34 : 42 + r() * 74
    const radius = i < 36 ? 10 + r() * 21 : 1 + r() ** 4 * 8
    const x = Math.cos(a) * h,
      y = Math.sin(a) * h
    g.fillStyle = ['#221810', '#3c281c', '#291c14', '#523925', '#36241a'][i % 5]
    g.globalAlpha = 0.62 + 0.35 * r()
    g.beginPath()
    g.ellipse(x, y, radius * (1 + r() * 0.59), radius * 0.82, a, 0, 6.284)
    g.fill()
    g.strokeStyle = '#180f0bb2'
    g.lineWidth = 1.6
    g.stroke()
    if (i % 4 === 0) {
      g.strokeStyle = '#e7c89b99'
      g.beginPath()
      g.arc(x, y, radius * 0.75, 3.8, 4.7)
      g.stroke()
    }
  }
  g.globalCompositeOperation = 'source-atop'
  for (let i = 0; i < 950; i++) {
    g.globalAlpha = 0.13 + r() * 0.31
    g.fillStyle = i % 3 ? '#1e120c' : '#bc976b'
    g.fillRect(r() * 170 - 85, r() * 170 - 85, 0.5 + 2 * r(), 0.8 + r() * 1.8)
  }
  return canvas
}

// Positions are normalized to survive resizing. Each stamp has a separate
// arrival time and wash-off time. Cover leaves a lighter dusting.
export function spray(e, p, yaw, tick, sheltered = false) {
  const d = distance(e, p)
  const radius = e.frag ? 8 : 16
  if (d >= radius) return []
  const force = (e.frag ? 0.57 : 1) * (1 - d / radius) * (sheltered ? 0.44 : 1)
  const side = Math.sin(Math.atan2(e.x - p.x, p.z - e.z) - yaw)
  const r = random((tick + 1) * 1097 + p.id * 193 + Math.round((e.x + 64) * 101))
  const n = Math.ceil(2 + 21 * force)
  const drops = []
  for (let i = 0; i < n; i++) {
    const sign = i === 0 && Math.abs(side) > 0.1 ? Math.sign(side) : r() < 0.5 - 0.45 * side ? -1 : 1
    const edge = i < 3 ? 0.4 + r() * 0.11 : 0.13 + r() * 0.38
    const x = 0.5 + sign * edge
    const y = 0.035 + r() * 0.89
    const radius = (i < 3 ? 0.24 + r() * 0.16 : 0.042 + r() ** 2 * 0.23) * (0.35 + force)
    drops.push({
      x,
      y,
      size: Math.min(radius, edge * 1.6 - 0.115),
      angle: r() * 6.28,
      style: i % 4,
      age: -(d * 0.011 + r() * 0.102),
      life: (1.6 + force * 3.65) * (0.67 + r() * 0.48),
      drift: 0.014 + r() ** 2 * 0.105,
      alpha: (0.59 + r() * 0.41) * Math.min(1, 0.38 + force * 1.2),
    })
  }
  return drops
}

export class Mud {
  stamps = Array.from({ length: 4 }, (_, i) => clod(871 + i * 421))
  drops = []
  reset() {
    this.drops.length = 0
  }
  burst(e, p, yaw, tick, sheltered) {
    const drops = spray(e, p, yaw, tick, sheltered)
    if (!drops.length) return
    this.drops = this.drops.concat(drops).slice(-32)
    return -drops[0].age
  }
  draw(ctx, w, h, dt, tick) {
    if (!this.drops.length) return
    const wash = 1 + rainfall(tick) * 0.32
    ctx.save()
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const drop = this.drops[i]
      drop.age += dt * (drop.age < 0 ? 1 : wash)
      if (drop.age < 0) continue
      const t = drop.age / drop.life
      if (t >= 1) {
        this.drops.splice(i, 1)
        continue
      }
      const size = drop.size * Math.min(w, h) * Math.min(1, 0.52 + drop.age * 12)
      const trail = drop.drift * h * t * t
      const x = w * drop.x,
        y = h * drop.y
      ctx.globalAlpha = drop.alpha * clamp((1 - t) * 1.55, 0, 1)
      if (trail > 1 && drop.size > 0.12) {
        ctx.fillStyle = '#37211484'
        ctx.beginPath()
        ctx.ellipse(x, y + trail * 0.5, size * 0.105, size * 0.12 + trail * 0.6, 0, 0, 6.284)
        ctx.fill()
      }
      ctx.save()
      ctx.translate(x, y + trail)
      ctx.rotate(drop.angle)
      ctx.drawImage(this.stamps[drop.style], -size * 0.5, -size * 0.5, size, size)
      ctx.restore()
    }
    ctx.restore()
  }
}
