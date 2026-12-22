import * as T from 'three'
import { clamp } from './navigation.js'
import { height, random } from './ground.js'
import { limbs, solveLeg, stepPose, strideLength } from './stride.js'

const up = new T.Vector3(0, 1, 0),
  down = new T.Vector3(0, -1, 0)
const right = new T.Vector3(1, 0, 0),
  forward = new T.Vector3(0, 0, 1)
const delta = new T.Vector3(),
  axis = new T.Vector3(),
  pivot = new T.Vector3()
const spin = new T.Quaternion(),
  swivel = new T.Quaternion()
// Hips to the base of the skull.
const trunk = 0.62
const hz = 45,
  frames = 63
const ease = (t) => {
  t = clamp(t, 0, 1)
  return t * t * (3 - 2 * t)
}
export const groundAt = (field, x, z) => height(x, z) + Math.max(0, -field.surface(x, z)) * 0.01

// Cosmetic only. Each casualty gets six constrained particles for 1.4 seconds.
// Fixed substeps make a skipped render, a soldier swap and a low frame rate
// converge on the same resting pose. No world physics runs on settled bodies.
function joint(x, y, z, radius, vx = 0, vy = 0, vz = 0) {
  const pos = new T.Vector3(x, y, z)
  return { pos, last: new T.Vector3(x - vx / hz, y - vy / hz, z - vz / hz), radius }
}
function connect(a, b, length, weight, minimum = false) {
  delta.subVectors(b, a)
  const d = delta.length()
  if (d < 1e-6 || (minimum && d > length)) return
  delta.multiplyScalar((d - length) / d)
  a.addScaledVector(delta, weight)
  b.addScaledVector(delta, weight - 1)
}

function contact(node, field, walls) {
  const { pos: p, last, radius: r } = node
  for (const c of walls) {
    const x = p.x - c.x,
      z = p.z - c.z,
      dx = c.w * 0.5 + r - Math.abs(x),
      dz = c.d * 0.5 + r - Math.abs(z)
    if (dx <= 0 || dz <= 0 || p.y - r > c.top) continue
    if (last.y >= c.top + r - 0.025) p.y = c.top + r
    else if (dx < dz) p.x += Math.sign(x || 1) * dx
    else p.z += Math.sign(z || 1) * dz
  }
  const floor = groundAt(field, p.x, p.z) + r
  if (p.y <= floor) {
    p.y = floor
    last.y = floor
    last.x += (p.x - last.x) * 0.42
    last.z += (p.z - last.z) * 0.42
  }
}

function orient(out, dir, yaw) {
  return out.setFromUnitVectors(up, dir).multiply(swivel.setFromAxisAngle(up, -yaw))
}

export function collapse(u, hit, field, obstacles) {
  const rand = random((u.id + 1) * 6151 + u.death * 131)
  const { x, z, yaw } = u,
    cs = Math.cos(yaw),
    sn = Math.sin(yaw)
  const ground = (x, z) => groundAt(field, x, z)
  const walls = obstacles.filter(
    (c) => Math.abs(x - c.x) < c.w / 2 + 3.4 && Math.abs(z - c.z) < c.d / 2 + 3.4,
  )
  const moving = +u.walking,
    crouch = +u.crouch,
    run = +u.sprinting
  const gait = u.moveYaw ?? yaw
  const momentum = moving * (run ? 2.16 : crouch ? 0.68 : 1.26)
  // A rifle hit breaks balance. The stride supplies most of a running
  // soldier's travel. Only a close blast can lift the pelvis off the ground.
  const shove = hit?.blast ? 0.75 + hit.power * 1.52 : 0.33 + (hit?.power ?? 0.7) * 0.29
  const bias = (rand() - 0.5) * 0.84
  const vx = Math.sin(gait) * momentum + (hit?.dx ?? -sn) * shove + cs * bias
  const vz = -Math.cos(gait) * momentum + (hit?.dz ?? cs) * shove + sn * bias
  const hop = hit?.blast ? hit.power * 0.94 : 0
  const y = ground(x, z) + limbs.hip - 0.3 * crouch - 0.07 * u.suppression
  const hip = joint(x, y, z, 0.15, vx * 0.71, hop - 0.21, vz * 0.71)
  const neck = joint(x + sn * 0.083, y + trunk, z - cs * 0.083, 0.165, vx * 1.41, hop, vz * 1.41)
  const nodes = [hip, neck]
  const legs = []
  for (const sign of [-1, 1]) {
    const hx = x + cs * sign * limbs.spread,
      hz = z + sn * sign * limbs.spread
    const leg = {}
    stepPose(u.cycle + u.id * 2.39, sign, strideLength(crouch, run ? 4.8 : crouch ? 1.3 : 2.8), moving, leg, run)
    const fx = hx + Math.sin(gait) * leg.forward,
      fz = hz - Math.cos(gait) * leg.forward
    const fy = ground(fx, fz) + limbs.ankle + 0.02 + leg.lift
    solveLeg(y - fy, leg.forward * Math.cos(gait - yaw), leg)
    const knee = joint(
      hx + sn * limbs.thigh * Math.sin(leg.upper),
      y - limbs.thigh * Math.cos(leg.upper),
      hz - cs * limbs.thigh * Math.sin(leg.upper),
      0.116,
      sn * 0.74 + cs * sign * 0.28,
      -0.45,
      -cs * 0.74 + sn * sign * 0.28,
    )
    const foot = joint(fx, fy, fz, 0.096, cs * sign * 0.52, vx * 0.08 + hop * 0.6, sn * sign * 0.52)
    nodes.push(knee, foot)
    legs.push({ sign, knee, foot, splay: sign * (0.14 + rand() * 0.57), extension: 1.04 + rand() * 0.36 })
  }
  const twist = (rand() - 0.5) * 1.34
  const path = new Float32Array((frames + 1) * 18)
  let cursor = 0
  for (let f = 0; f <= frames; f++) {
    if (f) {
      for (const node of nodes) {
        const { pos, last } = node
        delta.subVectors(pos, last).multiplyScalar(0.987)
        last.copy(pos)
        pos.add(delta)
        pos.y -= 9.81 / (hz * hz)
      }
      for (let pass = 0; pass < 4; pass++) {
        connect(hip.pos, neck.pos, trunk, 0.41)
        axis.subVectors(neck.pos, hip.pos).normalize()
        orient(spin, axis, yaw + twist * ease(f / 29))
        axis.copy(right).applyQuaternion(spin)
        for (const { sign, knee, foot, extension } of legs) {
          pivot.copy(hip.pos).addScaledVector(axis, limbs.spread * sign)
          connect(pivot, knee.pos, limbs.thigh, 0.17)
          hip.pos.lerp(delta.copy(pivot).addScaledVector(axis, -limbs.spread * sign), 0.5)
          connect(knee.pos, foot.pos, limbs.shin, 0.43)
          connect(hip.pos, foot.pos, 0.31, 0.16, true)
          // Knees can buckle, but can't fold through the chest.
          connect(neck.pos, knee.pos, 0.87, 0.2, true)
          connect(neck.pos, foot.pos, extension * ease(f / 29), 0.12, true)
        }
        connect(nodes[2].pos, nodes[4].pos, 0.23, 0.5, true)
        connect(nodes[3].pos, nodes[5].pos, 0.24, 0.5, true)
        for (const node of nodes) contact(node, field, walls)
      }
    }
    for (const node of nodes) {
      node.pos.toArray(path, cursor)
      cursor += 3
    }
  }

  const pts = nodes.map(() => new T.Vector3())
  const parts = legs.map(() => ({
    hip: new T.Vector3(),
    thigh: new T.Quaternion(),
    shin: new T.Quaternion(),
    shoe: new T.Quaternion(),
  }))
  const pose = { hip: pts[0], neck: pts[1], rotation: new T.Quaternion(), parts, head: (rand() - 0.5) * 1.18 }
  const weapon = dropGun(u, ground, walls, rand)
  const helmet = hit?.head || (hit?.blast && hit.power >= 1) ? looseHelmet(u, hit, y, field, walls, rand) : null
  let settled = false
  const sample = (age) => {
    if (settled) return pose
    const t = clamp(age * hz, 0, frames)
    const i = Math.min(frames - 1, Math.floor(t))
    for (let k = 0; k < 6; k++) {
      const index = i * 18 + k * 3
      pts[k].fromArray(path, index).lerp(delta.fromArray(path, index + 18), t - i)
    }
    orient(pose.rotation, axis.subVectors(pts[1], pts[0]).normalize(), yaw + twist * ease(t / 29))
    axis.copy(right).applyQuaternion(pose.rotation)
    for (let j = 0; j < 2; j++) {
      const part = parts[j],
        { sign, splay } = legs[j]
      part.hip.copy(pts[0]).addScaledVector(axis, limbs.spread * sign)
      part.knee = pts[2 + j * 2]
      part.foot = pts[3 + j * 2]
      spin.setFromAxisAngle(up, -yaw + splay * ease(t / 31))
      part.thigh.setFromUnitVectors(down, delta.subVectors(part.knee, part.hip).normalize()).multiply(spin)
      part.shin.setFromUnitVectors(down, delta.subVectors(part.foot, part.knee).normalize()).multiply(spin)
      part.shoe.copy(part.shin).multiply(swivel.setFromAxisAngle(up, splay * ease(t / 35)))
    }
    pose.release = ease((t - 2) / 23)
    pose.gun = weapon(age, pose)
    pose.helmet = helmet?.(t)
    settled = t >= frames
    return pose
  }
  sample.rest = {
    hip: new T.Vector3().fromArray(path, frames * 18),
    neck: new T.Vector3().fromArray(path, frames * 18 + 3),
  }
  return sample
}

// The stock and muzzle settle on the local slope. Roll the weapon onto its
// side independently of the falling torso instead of welding it to a hand.
function dropGun(u, ground, walls, rand) {
  const yaw = u.yaw + (rand() - 0.5) * 1.93,
    sn = Math.sin(yaw),
    cs = Math.cos(yaw)
  const side = rand() < 0.75 ? 1 : -1
  const x = u.x + side * 0.54 * cs + 0.42 * sn,
    z = u.z + side * 0.54 * sn - 0.42 * cs
  const center = joint(x, ground(x, z) + 0.08, z, 0.07)
  contact(center, { surface: () => 0 }, walls)
  const final = center.pos
  const front = ground(final.x + sn * 0.65, final.z - cs * 0.65)
  const rear = ground(final.x - sn * 0.65, final.z + cs * 0.65)
  final.y = Math.max(ground(final.x, final.z), (front + rear) * 0.5) + 0.035
  const rotation = new T.Quaternion().setFromEuler(
    new T.Euler(Math.atan2(front - rear, 1.3), -yaw, side * 1.48, 'YXZ'),
  )
  const gun = { position: new T.Vector3(), rotation: new T.Quaternion() }
  const grip = new T.Vector3(0.15, 0.31, -0.3)
  return (age, pose) => {
    const t = clamp((age - 0.035) / 0.63, 0, 1)
    gun.position
      .copy(grip)
      .applyQuaternion(pose.rotation)
      .add(pose.hip)
      .lerp(final, t * t)
    gun.position.y += 0.14 * Math.sin(t * Math.PI)
    gun.rotation.copy(pose.rotation).slerp(rotation, ease(t))
    return gun
  }
}

// Keep the helmet in its original infantry batch. Only a dislodged one
// needs a trajectory and a world-space bone pose.
function looseHelmet(u, hit, y, field, walls, rand) {
  const speed = hit.blast ? 3.7 : 1.75 + rand() * 0.78
  const drift = (rand() - 0.5) * 2
  const hat = joint(
    u.x + Math.sin(u.yaw) * 0.068,
    y + 0.84,
    u.z - Math.cos(u.yaw) * 0.068,
    0.126,
    hit.dx * speed + hit.dz * drift,
    0.84 + rand() * 0.67,
    hit.dz * speed - hit.dx * drift,
  )
  const points = new Float32Array(3 * (frames + 1))
  const { pos, last } = hat
  for (let i = 0; i <= frames; i++) {
    pos.toArray(points, i * 3)
    delta.subVectors(pos, last).multiplyScalar(0.99)
    last.copy(pos)
    pos.add(delta)
    pos.y -= 9.81 / (hz * hz)
    const bounce = (last.y - pos.y) * 0.36
    contact(hat, field, walls)
    if (bounce > 0.011 && pos.y === last.y) last.y -= bounce
  }
  const local = new T.Vector3(),
    flight = new T.Vector4()
  const roll = (rand() > 0.5 ? 1 : -1) * (6.1 + rand() * 2.9)
  return (t) => {
    const i = Math.min(frames - 1, Math.floor(t))
    local.fromArray(points, 3 * i).lerp(delta.fromArray(points, 3 * i + 3), t - i)
    return flight.set(local.x, local.y, local.z, roll * (1 - Math.exp(-t * 0.054)))
  }
}
