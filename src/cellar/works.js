import * as T from 'three'
import { bump, smooth, track } from './grips.js'

// The five long guns: what moves on them, and how two hands load them. Metres
// in the frame of the gun: muzzle to -z, the middle of the grip at the origin.
// A row of a track is [seconds, x, y, z, turns about x, y, z].
const { PI, exp, min } = Math
const still = [0, 0, 0, 0, 0, 0]

// Where a spent case leaves the gun, how fast, and how long after the shot.
export const throws = {
  trenchgun: { after: 0.26, from: [0.02, 0.062, -0.13], fast: [1.5, 1.0, 0.7] },
  berthier: { after: 0.52, from: [0.006, 0.07, -0.13], fast: [1.1, 1.7, 0.5], size: [0.0052, 0.05] },
  mp18: { after: 0.02, from: [0.022, 0.07, -0.28], fast: [2.0, 1.5, 0.3], size: [0.0048, 0.019] },
  chauchat: { after: 0.07, from: [0.026, 0.09, -0.27], fast: [1.9, 0.8, 0.3], size: [0.0058, 0.05] },
  lewis: { after: 0.03, from: [0.03, 0.075, -0.2], fast: [2.1, 0.4, 0.2], size: [0.0052, 0.055] },
}

export const loads = {
  // One shell after the other from below, the gun rolled over.
  trenchgun: {
    tilt: track([0, -0.07, 0.075, 0.03, 0.2, 0.12, -0.95], [1, -0.07, 0.075, 0.03, 0.2, 0.12, -0.95]),
    left: [[0, 'shell']],
    way: track([0, 0.1, -0.19, 0.1, 0.35, 0, 0.2], [0.06, 0.1, -0.19, 0.1, 0.35, 0, 0.2], [0.25, 0, -0.034, 0.014, 0.05, 0, 0], [0.37, 0, 0.004, -0.045, 0, 0, 0], [0.41, 0, 0, -0.04, 0, 0, 0], [0.52, 0.1, -0.19, 0.1, 0.35, 0, 0.2]),
    item: { id: 'shell', from: 0, until: 9, show: [0.05, 0.36] },
  },
  // Bolt open, a clip pressed in from above, bolt closed.
  berthier: {
    tilt: track([0, ...still], [0.35, -0.06, 0.05, 0.02, 0.12, 0.16, 0.42], [1.95, -0.06, 0.05, 0.02, 0.12, 0.16, 0.42], [2.5, ...still]),
    left: [[0, 'berthier'], [0.4, 'clip'], [1.66, 'berthier']],
    way: track([0, ...still], [0.4, ...still], [0.64, -0.13, -0.26, 0.08, 0.4, 0, 0.5], [0.74, -0.13, -0.26, 0.08, 0.4, 0, 0.5], [1.12, -0.012, 0.03, 0.012, 0.05, 0, 0.1], [1.22, 0, 0.005, 0, 0, 0, 0], [1.4, 0, -0.062, 0, 0, 0, 0], [1.5, 0, -0.058, 0.004, 0, 0, 0], [1.66, -0.05, 0.03, 0.03, 0, 0, 0.2], [1.95, ...still]),
    item: { id: 'clip', from: 0, until: 1.38, show: [0.6, 1.9], rest: track([1.38, 0, -0.062, 0], [1.52, 0, -0.106, 0], [2, 0, -0.106, 0]) },
    bolt: track([0, 0, 0], [0.16, 0, 0], [0.3, 1, 0], [0.48, 1, 1], [1.74, 1, 1], [1.94, 1, 0], [2.08, 0, 0]),
    hold: [0.02, 2.12],
  },
  // The drum comes off to the left.
  mp18: {
    tilt: track([0, ...still], [0.4, -0.05, 0.045, 0.02, 0.1, 0.22, -0.2], [2.05, -0.05, 0.045, 0.02, 0.1, 0.22, -0.2], [2.6, ...still]),
    left: [[0, 'mp18'], [0.1, 'drum'], [2.06, 'mp18']],
    way: track([0, ...still], [0.44, ...still], [0.6, -0.03, 0, 0, 0, 0, 0], [0.76, -0.09, -0.03, 0.02, 0, 0, 0.15], [1.02, -0.17, -0.34, 0.1, 0.3, 0, 0.5], [1.18, -0.17, -0.34, 0.1, 0.3, 0, 0.5], [1.6, -0.075, -0.012, 0.01, 0, 0, 0.1], [1.74, -0.03, 0, 0, 0, 0, 0], [1.86, ...still], [2.7, ...still]),
    item: { id: 'drum', from: 0.44, until: 1.88 },
  },
  // The half moon drops out below.
  chauchat: {
    tilt: track([0, ...still], [0.45, -0.05, 0.075, 0.03, 0.16, 0.2, -0.3], [2.55, -0.05, 0.075, 0.03, 0.16, 0.2, -0.3], [3.2, ...still]),
    left: [[0, 'chauchat'], [0.1, 'mag'], [2.62, 'chauchat']],
    way: track([0, ...still], [0.48, ...still], [0.66, 0, -0.025, 0, 0.06, 0, 0], [0.9, -0.03, -0.12, 0, 0.12, 0, 0.1], [1.2, -0.12, -0.36, 0.08, 0.2, 0, 0.3], [1.4, -0.12, -0.36, 0.08, 0.2, 0, 0.3], [1.95, -0.02, -0.1, 0, 0.1, 0, 0.05], [2.2, 0, -0.024, 0, 0.05, 0, 0], [2.36, ...still], [3.4, ...still]),
    item: { id: 'mag', from: 0.48, until: 2.38 },
  },
  // The pan is lifted off like a lid.
  lewis: {
    tilt: track([0, ...still], [0.45, -0.05, -0.02, 0.0, -0.05, 0.16, 0.2], [3.0, -0.05, -0.02, 0.0, -0.05, 0.16, 0.2], [3.7, ...still]),
    left: [[0, 'lewis'], [0.1, 'pan'], [3.06, 'lewis']],
    way: track([0, ...still], [0.52, ...still], [0.74, 0, 0.035, 0, 0, 0, 0.05], [1.0, -0.05, 0.05, 0.02, 0, 0, 0.15], [1.4, -0.2, -0.32, 0.12, 0, 0, 0.5], [1.65, -0.2, -0.32, 0.12, 0, 0, 0.5], [2.25, -0.05, 0.07, 0.01, 0, 0, 0.12], [2.6, 0, 0.034, 0, 0, 0, 0.03], [2.78, ...still], [4.2, ...still]),
    item: { id: 'pan', from: 0.52, until: 2.84 },
  },
}

export function createWorks(piece) {
  const pivot = (x, y, z, ...names) => {
    const g = new T.Group(),
      p = piece(...names)
    g.position.set(x, y, z)
    p.position.set(-x, -y, -z)
    g.add(p)
    return g
  }
  const gun = (id, muzzle, ...fixed) => {
    const g = piece(...fixed.map((n) => `${id}.${n}`))
    g.muzzle = muzzle
    g.rotation.order = 'YXZ'
    return g
  }
  const out = {}
  // `t` seconds since the last shot, `q` seconds into the loading or -1. Each
  // tells the hands where they have to be: `left`, `right`, and `grip`.
  {
    const g = (out.trenchgun = gun('trenchgun', [0.066, -0.7136], 'frame', 'barrel', 'stock'))
    const pump = piece('trenchgun.pump', 'trenchgun.bar'),
      bolt = piece('trenchgun.bolt'),
      hammer = pivot(0, 0.029, -0.048, 'trenchgun.hammer')
    g.items = { shell: piece('trenchgun.shell') }
    g.items.shell.home = [0, 0.0125, -0.165]
    g.add(pump, bolt, hammer)
    g.left = [0, 0, 0, 0, 0, 0]
    g.run = (t) => {
      const k = bump(0.15, 0.33, 0.39, 0.6, t)
      pump.position.z = k * 0.085
      bolt.position.z = k * 0.075
      hammer.rotation.x = 0.84 * (t < 0.2 ? 1 - smooth(0, 0.025, t) : smooth(0.2, 0.31, t)) + 0.12 * k
      g.left[2] = k * 0.085
    }
  }
  {
    const g = (out.berthier = gun('berthier', [0.056, -0.665], 'frame', 'barrel', 'stock'))
    const bolt = pivot(0, 0.056, 0, 'berthier.bolt'),
      after = track([0, 0, 0], [0.27, 0, 0], [0.41, 1, 0], [0.58, 1, 1], [0.66, 1, 1], [0.84, 1, 0], [0.97, 0, 0])
    g.items = { clip: piece('berthier.clip') }
    g.items.clip.home = [0, 0.118, -0.133]
    g.add(bolt)
    g.right = [0, 0, 0, 0, 0, 0]
    g.run = (t, q) => {
      const l = loads.berthier,
        [up, back] = q >= 0 ? l.bolt(q) : after(t)
      bolt.rotation.z = up * 1.48
      bolt.position.z = back * 0.08
      // The hand goes with the knob but does not turn with it: the arm stays below.
      const a = -0.877 + up * 1.48
      g.right[0] = 0.0572 * Math.cos(a) - 0.0366
      g.right[1] = 0.0572 * Math.sin(a) + 0.044
      g.right[2] = back * 0.08
      g.right[5] = up * -0.3
      g.grip = q >= 0 ? q > l.hold[0] && q < l.hold[1] : t > 0.13 && t < 1.0
      if (!g.grip) g.right.fill(0)
      g.rock = q >= 0 ? 0 : bump(0.27, 0.45, 0.8, 1.05, t)
    }
  }
  {
    const g = (out.mp18 = gun('mp18', [0.06, -0.548], 'frame', 'barrel', 'stock'))
    const handle = piece('mp18.handle')
    g.items = { drum: piece('mp18.drum') }
    g.add(handle)
    g.run = (t, q, empty) => (handle.position.z = -0.14 * (empty ? 1 : bump(0, 0.03, 0.04, 0.1, t)))
  }
  {
    const g = (out.chauchat = gun('chauchat', [0.096, -0.791], 'frame', 'barrel', 'stock'))
    const handle = piece('chauchat.handle')
    g.items = { mag: piece('chauchat.mag') }
    g.add(handle)
    g.run = (t, q, empty) => (handle.position.z = -0.13 * (empty ? 1 : bump(0, 0.05, 0.08, 0.2, t)))
  }
  {
    const g = (out.lewis = gun('lewis', [0.09, -0.9956], 'frame', 'barrel', 'stock'))
    const handle = piece('lewis.handle'),
      pan = new T.Group(),
      wheel = pivot(0, 0, -0.152, 'lewis.pan')
    pan.add(wheel)
    g.items = { pan }
    g.add(handle)
    let goal = 0
    // It steps round with every shot.
    g.shot = () => (goal += (PI * 2) / 25)
    g.run = (t, q, empty, dt) => {
      handle.position.z = -0.12 * (empty ? 1 : bump(0, 0.03, 0.04, 0.095, t))
      wheel.rotation.y += (goal - wheel.rotation.y) * (1 - exp(-min(dt, 0.05) * 30))
    }
  }
  for (const id in out) {
    const g = out[id]
    // Where a magazine is when no hand has it.
    g.home = new T.Group()
    g.add(g.home)
    for (const k in g.items) {
      const i = g.items[k],
        h = i.home
      if (!h) continue
      // Drawn at the origin; it belongs in the gun.
      const w = new T.Group()
      i.position.set(...h)
      w.add(i)
      g.items[k] = w
      w.visible = false
    }
    g.add(g.home)
    for (const k in g.items) g.home.add(g.items[k])
  }
  return out
}
