import * as T from 'three'
import { track } from './grips.js'
import { bump, smooth } from '../sums.js'

// The guns but the revolver: what moves on them, and how two hands load them. Metres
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
  mauser: { after: 0.02, from: [0.004, 0.1, -0.06], fast: [0.9, 2.2, 0.6], size: [0.005, 0.025] },
}
// The same movements in another time, with another thing in the hand.
const slower = (l, k, id) => ({
  tilt: (t) => l.tilt(t / k),
  way: (t) => l.way(t / k),
  left: l.left.map(([t, g]) => [t * k, g === 'mp18' ? 'trenchgun' : g]),
  item: { ...l.item, id, grip: l.item.id, from: l.item.from * k, until: l.item.until * k },
})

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
// A pistol with a clip. The hand that held the lamp hangs it on the belt and comes
// back with ten. Counted from 0 to 1; the clip lies as it does over the carbine.
loads.mauser = {
  pistol: true,
  tilt: track([0, ...still], [0.12, -0.05, -0.015, -0.1, 0.2, 0.2, 0.4], [0.8, -0.05, -0.015, -0.1, 0.2, 0.2, 0.4], [1, ...still]),
  busy: [0.14, 0.84],
  way: track([0.14, -0.16, -0.3, 0.12, 0.4, 0, 0.5], [0.24, -0.13, -0.18, 0.12, 0.3, 0, 0.4], [0.42, -0.008, 0.052, 0.103, 0.04, 0, 0.06], [0.48, 0, 0.034, 0.103, 0, 0, 0], [0.64, 0, -0.022, 0.1, 0, 0, 0], [0.7, 0, -0.018, 0.1, 0, 0, 0], [0.76, -0.03, 0.06, 0.12, 0, 0, 0.2], [0.86, -0.17, -0.3, 0.14, 0.3, 0, 0.5]),
  item: { id: 'clip', from: 0.1, until: 0.9 },
}
// The oil bottle and the wax hang where the drum hangs.
loads.flame = slower(loads.mp18, 1.7, 'flask')
loads.horn = slower(loads.mp18, 1.18, 'wax')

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
  {
    const g = (out.mauser = gun('mauser', [0.085, -0.249], 'frame', 'barrel', 'stock'))
    const bolt = piece('mauser.bolt'),
      hammer = pivot(0, 0.062, 0.012, 'mauser.hammer')
    g.items = { clip: piece('mauser.clip') }
    g.items.clip.home = [0, 0.118, -0.133]
    g.add(bolt, hammer)
    // `q` from 0 to 1: the bolt goes back, a clip is pressed in, it shuts.
    g.run = (t, q, empty) => {
      bolt.position.z = 0.042 * (q >= 0 ? bump(0.1, 0.2, 0.8, 0.86, q) : empty ? 1 : bump(0, 0.03, 0.05, 0.1, t))
      hammer.rotation.x = 0.75 * smooth(0, 0.04, bolt.position.z) + 0.75 * (q < 0 && t > 0.1 ? 1 : 0)
    }
  }
  {
    const g = (out.flame = gun('flame', [0.048, -0.86], 'frame', 'barrel', 'stock', 'brass'))
    // The needle of the gauge knows how much there is left.
    const dial = new T.Group(),
      needle = piece('flame.needle')
    dial.position.set(0, 0.09 + 0.0046 * Math.sin(0.49), -0.12 + 0.0046 * Math.cos(0.49))
    dial.rotation.x = -0.49
    dial.add(needle)
    g.items = { flask: piece('flame.flask') }
    g.add(dial)
    let at = 0
    g.run = (t, q, empty, dt, full) => {
      at += ((q >= 0 ? 0 : full) - at) * (1 - exp(-min(dt, 0.05) * 7))
      needle.rotation.z = 2.1 - at * 4.2 + (t < 0.12 ? (Math.random() - 0.5) * 0.12 : 0)
    }
  }
  {
    const g = (out.horn = gun('horn', [0.043, -0.79], 'frame', 'barrel', 'stock', 'brass'))
    const wax = new T.Group(),
      roll = pivot(-0.113, 0.0235, 0, 'horn.wax')
    wax.add(roll)
    g.items = { wax }
    // It turns while it sings, and a little longer.
    g.run = (t, q, empty, dt) => {
      if (q < 0) roll.rotation.z -= 16 * exp(-t * 2.2) * min(dt, 0.05)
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
