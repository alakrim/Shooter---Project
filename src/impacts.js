import * as T from 'three'
import { cover, wall } from './navigation.js'
import { height, random } from './ground.js'
import { clamp } from './sums.js'

// Four masks share a texture and one depth-tested batch. The edges carry
// individual drops, so very little translucent geometry is needed in flight.
function atlas() {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const g = c.getContext('2d'),
    r = random(711)
  function spot(x, y, w, h, angle, alpha, color = '#fff') {
    g.fillStyle = color
    g.globalAlpha = alpha
    g.beginPath()
    g.ellipse(x, y, w, h, angle, 0, Math.PI * 2)
    g.fill()
  }
  for (let k = 0; k < 4; k++) {
    g.save()
    g.translate(128 + (k % 2) * 256, 128 + Math.floor(k / 2) * 256)
    g.beginPath()
    g.rect(-122, -122, 244, 244)
    g.clip()
    if (k === 0) {
      // A dense centre, scalloped leading edge and capillary bleed.
      for (let i = 0; i < 360; i++) {
        const a = r() * 6.283,
          l = r() ** 0.5 * (71 + 10 * Math.sin(5 * a) + 8 * Math.cos(3 * a))
        const b = 2 + 17 * r() ** 2
        spot(l * Math.cos(a), l * Math.sin(a), b, b * 0.81, a, 0.3 + r() * 0.62)
      }
      spot(0, 0, 56, 52, 0.21, 0.76, '#b3b3b3')
      for (let i = 0; i < 155; i++) {
        const a = r() * 6.28,
          l = 66 + r() * 46
        spot(l * Math.cos(a), l * Math.sin(a), 0.75 + r() ** 3 * 4, 0.74 + r() * 2, a, 0.84)
      }
    } else if (k === 1) {
      // A directional fan with a few heavy streaks and satellite drops.
      for (let i = 0; i < 255; i++) {
        const t = r(),
          x = (r() + r() - 1) * (0.18 + t) * 104
        const d = 0.55 + 6 * r() ** 4 * (1.15 - t * 0.57)
        spot(x, 91 - 196 * t, d, d * (1.2 + r() * 2.9), Math.atan2(x, 126 * t + 25), 0.57 + 0.43 * r())
      }
    } else if (k === 2) {
      // Chipped rim around a dark puncture.
      for (let i = 0; i < 88; i++) {
        const a = r() * 6.28,
          l = 18 + r() ** 2 * 81
        spot(l * Math.cos(a), l * Math.sin(a), 8 + r() * 18, 3 + r() * 8, a, r() * 0.78)
      }
      spot(0, 0, 56, 50, 0, 0.92, '#373532')
      spot(1, 2, 37, 35, 0, 1, '#090809')
    } else {
      // Gravity takes the blood down a vertical face.
      for (let i = 0; i < 94; i++) {
        const x = (r() + r() - 1) * 102,
          y = r() * 86 - 83,
          w = 0.85 + r() ** 3 * 10
        spot(x, y, w, w * 1.35, r(), 0.86)
        if (w > 6) spot(x, y + 21, w * 0.26, 17 + r() * 60, 0, 0.78)
      }
    }
    g.restore()
  }
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  return map
}

export function strikeFace(c, x, y, z) {
  const a = Math.abs(Math.abs(x - c.x) - c.w * 0.5),
    b = Math.abs(Math.abs(z - c.z) - c.d * 0.5)
  if (Math.abs(y - c.top) < Math.min(a, b) + 0.001) return { x: 0, y: 1, z: 0 }
  if (a < b) return { x: Math.sign(x - c.x), y: 0, z: 0 }
  return { x: 0, y: 0, z: Math.sign(z - c.z) }
}

const capacity = 320
export class Marks {
  constructor(scene, field) {
    this.field = field
    const geo = new T.BufferGeometry(),
      indices = []
    for (let i = 0; i < capacity; i++) {
      for (const corner of [0, 1, 3, 4]) {
        const v = 9 * i + corner
        indices.push(v, v + 1, v + 4, v, v + 4, v + 3)
      }
    }
    geo.setIndex(indices)
    for (const [name, n] of [
      ['position', 3],
      ['uv', 2],
      ['color', 3],
    ]) {
      const attr = new T.BufferAttribute(new Float32Array(9 * capacity * n), n)
      geo.setAttribute(name, attr.setUsage(T.DynamicDrawUsage))
    }
    const mesh = (this.mesh = new T.Mesh(
      geo,
      new T.MeshBasicMaterial({
        map: atlas(),
        vertexColors: true,
        transparent: true,
        opacity: 0.93,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    ))
    mesh.frustumCulled = false
    mesh.renderOrder = 1
    scene.add(mesh)
    this.reset()
  }
  reset() {
    this.pools = []
    this.spots = []
    this.index = 0
    this.dirty = true
    this.mesh.visible = false
  }
  add(m) {
    this.spots[this.index] = m
    this.index = (this.index + 1) % (capacity - 100)
    this.dirty = true
  }
  breach(ids) {
    if (!ids.length) return
    this.spots = this.spots.filter((m) => m.id === undefined || !ids.includes(m.id))
    this.index = this.spots.length % (capacity - 100)
    this.dirty = true
  }
  bullet(e) {
    const c = cover[e.cover],
      surface = this.field.surface(e.ex, e.ez)
    if (!c && surface > 0) return 'water'
    const material = c?.kind ?? (surface < 0 ? 'timber' : 'mud')
    const normal = c ? strikeFace(c, e.ex, e.ey, e.ez) : null
    const radius = material === 'mud' ? 0.19 : material === 'stone' ? 0.142 : 0.104
    this.add({
      k: 2,
      x: e.ex,
      y: e.ey,
      z: e.ez,
      w: radius,
      h: radius * (material === 'timber' ? 1.63 : 1),
      angle: e.id * 2.39,
      tint: material === 'stone' ? 0xb7a798 : 0x79614b,
      id: e.cover,
      normal,
    })
    return material
  }
  spatter(e, obstacles, startX, startZ) {
    const r = random(e.id * 4267 + e.tick)
    const length = 0.68 + r() * 0.86 + e.power * 0.7
    const y = height(e.x, e.z) + e.y,
      dy = -e.y / length
    const face = {}
    const d = wall(startX, y, startZ, e.dx, dy, e.dz, length, obstacles, face)
    const x = startX + e.dx * d,
      z = startZ + e.dz * d
    const c = cover[face.id],
      size = 0.36 + e.power * 0.45
    if (c) {
      const normal = strikeFace(c, x, y + d * dy, z)
      this.add({
        k: normal.y ? 1 : 3,
        x,
        y: y + d * dy,
        z,
        w: size,
        h: size * 0.87,
        angle: 0,
        tint: 0x750c0a,
        id: c.id,
        normal,
      })
    } else {
      this.add({
        k: 1,
        x: startX + e.dx * d * 0.51,
        z: startZ + e.dz * d * 0.51,
        w: size,
        h: length,
        angle: Math.atan2(e.dx, -e.dz),
        tint: 0x730a07,
      })
    }
    return d
  }
  pool(u, pose, hit) {
    if (this.pools[u.id]) return
    const fraction = hit?.head ? 0.98 : hit?.y < 0.66 ? 0.13 : 0.63
    const p = pose.hip.clone().lerp(pose.neck, fraction)
    const r = random(u.id * 1487 + u.death)
    const size = 0.79 + 0.51 * r() + (hit?.blast ? 0.25 : 0)
    this.pools[u.id] = {
      k: 0,
      x: p.x,
      z: p.z,
      angle: r() * 6.28,
      w: size,
      h: size * (0.73 + r() * 0.38),
      birth: u.death,
    }
    this.dirty = true
  }
  draw(tick) {
    if (!this.dirty && (this.next > tick || !this.growing)) return
    this.next = tick + 3
    this.growing = this.dirty = false
    const geo = this.mesh.geometry,
      { position, color, uv } = geo.attributes
    let index = 0
    const tint = new T.Color()
    const stamp = (m) => {
      const age = m.k ? 1 : clamp((tick - m.birth - 13) / 126, 0, 1)
      if (!m.k && age < 1) this.growing = true
      if (!age || index >= capacity * 9) return
      const scale = Math.sqrt(age)
      const n = m.normal,
        cs = Math.cos(m.angle),
        sn = Math.sin(m.angle)
      tint.set(m.tint ?? 0x780c08)
      if (!m.k) tint.multiplyScalar(1 - 0.48 * age)
      for (let j = 0; j <= 2; j++)
        for (let i = 0; i <= 2; i++) {
          const a = (i - 1) * m.w * 0.5 * scale,
            b = (j - 1) * m.h * 0.5 * scale
          const dx = cs * a + sn * b,
            dz = sn * a - cs * b
          let x = m.x + dx,
            z = m.z + dz,
            y = m.y
          if (n) {
            // Clear the bevels, but never project beyond an exposed edge.
            const wall = cover[m.id]
            const lift = wall.kind === 'bags' ? 0.085 : 0.047
            if (n.y) y += lift
            else {
              x = m.x + n.z * a + n.x * lift
              z = m.z - n.x * a + n.z * lift
              y = Math.min(wall.top, y + b)
            }
            if (!n.x) x = clamp(x, wall.x - wall.w / 2, wall.x + wall.w / 2)
            if (!n.z) z = clamp(z, wall.z - wall.d / 2, wall.z + wall.d / 2)
          } else {
            const level = this.field.surface(x, z)
            y = height(x, z) + 0.016 + Math.abs(level) * 0.01
          }
          position.setXYZ(index, x, y, z)
          color.setXYZ(index, tint.r, tint.g, tint.b)
          uv.setXY(index, ((m.k % 2) + i / 2) * 0.5, (1 - Math.floor(m.k / 2) + j / 2) * 0.5)
          index++
        }
    }
    this.pools.forEach(stamp)
    this.spots.forEach(stamp)
    this.mesh.visible = !!index
    geo.setDrawRange(0, (index / 9) * 24)
    if (!index) return
    for (const attr of [position, color, uv]) {
      attr.clearUpdateRanges()
      attr.addUpdateRange(0, index * attr.itemSize)
      attr.needsUpdate = true
    }
  }
}
