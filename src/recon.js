import { roles, visible, sight, weapons } from './battle.js'
import { height } from './ground.js'
import { field, move } from './navigation.js'
import { recognition } from './conditions.js'
import { inArc, arcCos } from './watch.js'

// The steepest rise in Black Ridge is 2.028 m over one 1.1 m cell.
// Keeping tilt below 1.1 / 2.028 gives each pixel one terrain intersection.
export const mapTilt = 0.52
export const overviewFrame = { x: 0, z: 0, w: field.width, h: field.depth, tilt: 0 }
export function projectZ(x, z, tilt) {
  return z - tilt * height(x, z)
}
// Intersect the orthographic ray with the same triangulated surface as
// combat. Bisection also works where fixed-point iteration hits a steep cut.
export function unproject(x, row, tilt) {
  if (!tilt) return row
  let lo = row - 6,
    hi = row + 6
  for (let i = 0; i < 11; i++) {
    const z = (lo + hi) * 0.5
    if (projectZ(x, z, tilt) < row) lo = z
    else hi = z
  }
  return (lo + hi) * 0.5
}
export function pixel(view, p) {
  return [0.5 + (p.x - view.x) / view.w, 0.5 + (projectZ(p.x, p.z, view.tilt) - view.z) / view.h]
}
export function groundPoint(view, u, v) {
  const x = view.x + (u - 0.5) * view.w
  return { x, z: unproject(x, view.z + (v - 0.5) * view.h, view.tilt) }
}

// 0 = occluded, outside the sector or out of range. 1 = identifiable
// moving silhouette at dawn. 2 = unblocked shot, beyond recognition.
export function firingLanes(order, role, columns = 192, view = overviewFrame, gun) {
  const origin = { x: order.x, z: order.z, crouch: !!order.low }
  move(origin, 0, 0)
  const rows = Math.round((columns * view.h) / view.w)
  const range = weapons[gun]?.range ?? roles[role].range
  const mist = Math.min(range, recognition(role, 0, { walking: true }))
  const cells = new Uint8Array(columns * rows)
  const target = { x: 0, z: 0 }
  const eye = height(origin.x, origin.z) + sight.eyeHeight(origin.crouch)
  for (let row = 0; row < rows; row++) {
    const z = view.z + ((row + 0.5) / rows - 0.5) * view.h
    if (Math.abs(z - origin.z) > range + 4) continue
    for (let col = 0; col < columns; col++) {
      target.x = view.x + ((col + 0.5) / columns - 0.5) * view.w
      const dx = target.x - origin.x
      if (Math.abs(target.x) > field.x || Math.abs(dx) >= range) continue
      target.z = unproject(target.x, z, view.tilt)
      if (Math.abs(target.z) > field.z) continue
      const dz = target.z - origin.z,
        d2 = dx * dx + dz * dz
      if (d2 >= range * range) continue
      if (order.yaw !== undefined && d2 >= 16 && !inArc(order.yaw, dx, dz)) continue
      if (visible(origin, target, undefined, eye)) cells[row * columns + col] = d2 < mist * mist ? 1 : 2
    }
  }
  return { origin, range, mist, cells, columns, rows }
}
let mask
export function shade(ctx, view, order, role, gun, coarse = false) {
  const lanes = firingLanes(order, role, coarse ? 76 : 206, view, gun)
  const { columns, rows, cells, origin, range, mist } = lanes
  mask ??= document.createElement('canvas')
  mask.width = columns
  mask.height = rows
  const g = mask.getContext('2d'),
    image = g.createImageData(columns, rows)
  const tones = [
    [5, 14, 24, 80],
    [49, 221, 207, 63],
    [255, 166, 49, 88],
  ]
  for (let i = 0; i < cells.length; i++) image.data.set(tones[cells[i]], i * 4)
  g.putImageData(image, 0, 0)
  const { width, height } = ctx.canvas
  ctx.drawImage(mask, 0, 0, width, height)
  const point = (d, yaw) => {
    const [u, v] = pixel(view, { x: origin.x + Math.sin(yaw) * d, z: origin.z - Math.cos(yaw) * d })
    ctx.lineTo(u * width, v * height)
  }
  ctx.save()
  const yaw = order.yaw ?? 0,
    arc = order.yaw === undefined ? Math.PI : Math.acos(arcCos)
  for (const d of [mist, range]) {
    ctx.beginPath()
    ctx.strokeStyle = d === mist ? '#99fff5cb' : '#ffce87b5'
    ctx.setLineDash(d === mist ? [] : [7, 7])
    ctx.lineWidth = 1.6
    if (arc < Math.PI) point(0, yaw)
    for (let i = 0; i <= 128; i++) point(d, yaw + arc * (i / 64 - 1))
    if (arc < Math.PI) point(0, yaw)
    ctx.stroke()
  }
  ctx.restore()
  return lanes
}
