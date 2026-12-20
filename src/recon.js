import { cover, move, roles, visible } from './battle.js'
import { height, random, reserveLine, links, linkX } from './ground.js'
import { recognition } from './conditions.js'

import { field } from './navigation.js'
const { width: w, depth: h } = field
// Same frame as the orders map. Sample the center soldier after
// collision resolution. Each cell represents a standing target before combat.
export function firingLanes(order, role, columns = 192) {
  const origin = { x: order.x, z: order.z }
  move(origin, 0, 0)
  const rows = Math.round((columns * h) / w),
    range = roles[role].range
  const cells = new Uint8Array(columns * rows)
  const target = { x: 0, z: 0 }
  for (let i = 0; i < rows; i++) {
    target.z = ((i + 0.5) * h) / rows - h / 2
    const dz = target.z - origin.z
    if (Math.abs(target.z) > field.z || Math.abs(dz) >= range) continue
    for (let j = 0; j < columns; j++) {
      target.x = ((j + 0.5) * w) / columns - w / 2
      const dx = target.x - origin.x
      if (Math.abs(target.x) > field.x || dx * dx + dz * dz >= range * range) continue
      if (visible(origin, target)) cells[i * columns + j] = 1
    }
  }
  const mist = Math.min(range, recognition(role, 0, { walking: true }))
  return { origin, range, mist, cells, columns, rows }
}

function relief() {
  const paper = document.createElement('canvas'),
    randomGrain = random(438)
  const width = (paper.width = 720),
    heightPx = (paper.height = 480)
  const ctx = paper.getContext('2d'),
    image = ctx.createImageData(width, heightPx)
  // Oblique hill shading and contour lines every 25 cm reveal subtle folds
  // in the ground that matter from a soldier's eye height.
  for (let row = 0; row < heightPx; row++)
    for (let col = 0; col < width; col++) {
      const x = (col * w) / width - w / 2,
        z = (row * field.depth) / heightPx - field.depth / 2,
        h = height(x, z)
      const rise = height(x + 0.42, z + 0.42) - height(x - 0.42, z - 0.42)
      const contour = Math.abs(h * 4 - Math.round(h * 4))
      const line = contour < 0.05 ? 21 * (1 - contour / 0.05) : 0
      const shade = 42 + Math.max(-24, Math.min(26, h * 23 + rise * 31)) + line + randomGrain() * 8
      const i = 4 * (row * width + col)
      image.data[i] = shade * 0.8
      image.data[i + 1] = shade + 9
      image.data[i + 2] = shade + 13
      image.data[i + 3] = 255
    }
  ctx.putImageData(image, 0, 0)
  return paper
}

export function surveys(map, canvas) {
  let base,
    frame = 0,
    last
  const mask = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  function render(order, role, coarse) {
    base ??= relief()
    const factor = canvas.width / w,
      vertical = canvas.height / h
    ctx.setTransform(factor, 0, 0, vertical, (w / 2) * factor, (h / 2) * vertical)
    ctx.drawImage(base, -w / 2, -h / 2, w, h)
    if (order) {
      const { origin, range, mist, columns, rows, cells } = firingLanes(order, role, coarse ? 84 : 192)
      mask.width = columns
      mask.height = rows
      const m = mask.getContext('2d'),
        image = m.createImageData(columns, rows)
      for (let i = 0; i < cells.length; i++) {
        if (!cells[i]) continue
        const k = i * 4
        image.data[k] = 255
        image.data[k + 1] = 182
        image.data[k + 2] = 73
        const x = (((i % columns) + 0.5) * w) / columns - w / 2
        const z = ((Math.floor(i / columns) + 0.5) * h) / rows - h / 2
        image.data[k + 3] = (x - origin.x) ** 2 + (z - origin.z) ** 2 < mist ** 2 ? 150 : 66
      }
      m.putImageData(image, 0, 0)
      ctx.drawImage(mask, -w / 2, -h / 2, w, h)
      ctx.save()
      ctx.setLineDash([0.68, 0.56])
      ctx.strokeStyle = '#ffcb73cc'
      ctx.lineWidth = 0.16
      ctx.beginPath()
      ctx.arc(origin.x, origin.z, range, 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.strokeStyle = '#a8e7ffdb'
      ctx.lineWidth = 0.23
      ctx.beginPath()
      ctx.arc(origin.x, origin.z, mist, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }
    // Raised outlines mark the actual footprints used to block a shot.
    for (const c of cover) {
      const x = c.x - c.w * 0.5,
        z = c.z - c.d * 0.5
      ctx.fillStyle = '#061017bb'
      ctx.fillRect(x + 0.16, z + 0.32, c.w, c.d)
      ctx.fillStyle = c.kind === 'bags' ? '#c3b699' : '#acb8bb'
      ctx.fillRect(x, z, c.w, c.d)
      ctx.lineWidth = 0.13
      ctx.strokeStyle = '#1b2124'
      ctx.strokeRect(x, z, c.w, c.d)
      if (c.kind === 'bags')
        for (let i = 1; i < 8; i++) {
          ctx.fillStyle = '#675942'
          ctx.fillRect(x + (c.w * i) / 8, z, 0.105, c.d)
        }
    }
  }
  return function refresh(on, order, role, dragging) {
    map.classList.toggle('survey', on)
    canvas.hidden = false
    if (!on) {
      if (frame) cancelAnimationFrame(frame)
      frame = 0
      if (last !== 'base') render(null, -1, false)
      last = 'base'
      return
    }
    const key = [role, order?.x, order?.z, dragging].join('/')
    if (key === last) return
    last = key
    if (frame) cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      frame = 0
      render(order, role, dragging)
    })
  }
}

// Ink the real trench network over the aerial photograph once. The survey
// replaces this plate when a commander asks for precise sight lines.
export function trenchPlate(map) {
  const page = document.createElement('canvas')
  page.width = 1152
  page.height = 768
  page.className = 'earthworks'
  page.setAttribute('aria-hidden', 'true')
  const g = page.getContext('2d')
  g.translate(page.width / 2, page.height / 2)
  g.scale(page.width / w, page.height / h)
  const cuts = new Path2D()
  function line(a, b, point) {
    cuts.moveTo(...point(a))
    for (let i = a + 0.34; i < b; i += 0.34) cuts.lineTo(...point(i))
  }
  for (const s of [-1, 1]) {
    line(-67, 67, (x) => [x * s, reserveLine(x) * s])
    line(-67, 67, (x) => [x, (19 + Math.sin(x * 0.5)) * s])
    for (const base of links) line(17, 49, (d) => [s * linkX(base, d), s * d])
  }
  for (const [color, width] of [
    ['#bca97c70', 3.3],
    ['#251e1ada', 2.93],
    ['#080e13bb', 1.9],
  ]) {
    g.strokeStyle = color
    g.lineWidth = width
    g.stroke(cuts)
  }
  g.strokeStyle = '#c2b9a268'
  g.lineWidth = 1.28
  g.setLineDash([0.38, 0.29])
  g.stroke(cuts)
  map.insertBefore(page, map.querySelector('.grid'))
}
