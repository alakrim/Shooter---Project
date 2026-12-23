import * as T from 'three'
import { holes, lamps, props, roomAt, ways } from './plan.js'
import { chairs } from './wheels.js'
import { loadThings } from './things.js'
import { shared } from './look.js'

// Puts the furniture in the rooms and moves what the rules move: doors,
// boards, the lift.
const m4 = new T.Matrix4(),
  hang = new T.Matrix4(),
  q = new T.Quaternion(),
  p3 = new T.Vector3(),
  one = new T.Vector3(1, 1, 1),
  up = new T.Vector3(0, 1, 0),
  e3 = new T.Euler()
const at = (x, y, z, turn = 0, scale = 1) => m4.compose(p3.set(x, y, z), q.setFromAxisAngle(up, turn), one.clone().multiplyScalar(scale))

// Leaves of a door: kind, hinge as a share of the width, side it swings to.
const leaves = { door: [['door', 0, 1]], double: [['swing', 0, 1], ['swing', 1, -1]], gate: [['gateL', 0, 1], ['gateR', 1, -1]] }
const plate = (w) => (w.w > 1.6 ? [['iron09', 0, 1], ['iron09', 1, -1]] : [[w.w > 1.2 ? 'iron15' : 'iron1', 0, 1]])

// The tips of the candles in the holder and of those that stand round it.
const wicks = [[0, 0.585, 0, 0.13], [0.079, 0.53, -0.046, 0.12], [-0.062, 0.546, 0.06, 0.12], [0.028, 0.222, 0.144, 0.1], [0.164, 0.19, 0.097, 0.1], [-0.175, 0.185, 0.113, 0.1], [-0.217, 0.18, 0.042, 0.1], [0.109, 0.14, 0.228, 0.09], [-0.171, 0.13, 0.243, 0.09]]

export async function furnish(surfaces, progress) {
  const things = await loadThings(surfaces, progress)
  const { group, stock, place } = things
  const fixed = Object.entries(place).filter(([kind]) => kind !== 'wheelchair').map(([kind, spots]) => ({ stock: stock(kind, spots.length, { shadow: !kind.startsWith('papers') }), spots: spots.map((s) => ({ ...s, matrix: at(s.x, s.y, s.z, (s.turn * Math.PI) / 180, s.scale).clone() })) }))
  const moving = {}
  for (const [kind, max] of [['door', 14], ['swing', 10], ['iron1', 6], ['iron15', 4], ['iron09', 4], ['gateL', 2], ['gateR', 2], ['heap', 1], ['plank', 60], ['cage', 1], ['lattice', 2], ['bulb', lamps.length], ['operating', 1], ['wheelchair', chairs.length]]) moving[kind] = stock(kind, max, kind === 'plank' ? { tint: (i) => [0.52, 0.47, 0.42].map((v) => v * (0.62 + 0.5 * Math.abs(Math.sin(i * 7.3)))) } : {})

  // Flames, and the glow round a burning lamp.
  const glow = new T.InstancedBufferGeometry()
  glow.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3))
  glow.setIndex([0, 1, 2, 0, 2, 3])
  const spots = [
    ...props.filter((p) => p.lit).flatMap((p) => (p.kind === 'lantern' ? [[p.x, (p.y ?? 0) + 0.2, p.z, 0.13, 0, p.room]] : wicks.map(([x, y, z, size]) => {
      const a = (p.turn * Math.PI) / 180
      return [p.x + x * Math.cos(a) + z * Math.sin(a), (p.y ?? 0) + y, p.z - x * Math.sin(a) + z * Math.cos(a), size, 0, p.room]
    }))),
    ...lamps.filter((l) => l.state).map((l) => [l.x, l.y, l.z, l.room === 'theatre' ? 0.9 : 0.42, l.state, l.room]),
  ]
  const where = new T.InstancedBufferAttribute(new Float32Array(spots.length * 4), 4),
    which = new T.InstancedBufferAttribute(new Float32Array(spots.length), 1)
  glow.setAttribute('spot', where)
  glow.setAttribute('kind', which)
  const flames = new T.Mesh(
    glow,
    new T.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uGlow: shared.uGlow },
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      vertexShader: `attribute vec4 spot; attribute float kind; varying vec2 vQ; varying float vKind, vPhase; uniform float uTime;
        void main() { vQ = position.xy; vKind = kind; vPhase = spot.x * 7.0 + spot.z * 3.0; vec4 c = viewMatrix * vec4(spot.xyz, 1.0);
        c.xy += position.xy * spot.w * (kind < 0.5 ? vec2(1.0) : vec2(1.0)); c.z += 0.05; gl_Position = projectionMatrix * c; }`,
      fragmentShader: `varying vec2 vQ; varying float vKind, vPhase; uniform float uTime; uniform vec4 uGlow;
        void main() { float r = length(vQ); vec3 c;
          if (vKind < 0.5) { vec2 p = vQ * vec2(5.2, 3.0) + vec2(sin(uTime * 11.0 + vPhase) * 0.18 * (vQ.y + 0.6), 0.35 + 0.1 * sin(uTime * 17.0 + vPhase));
            float f = 1.0 - smoothstep(0.35, 1.0, length(p * vec2(1.0, p.y > 0.0 ? 0.62 : 1.4)));
            c = vec3(1.0, 0.72, 0.36) * f * 1.4 + vec3(1.0, 0.42, 0.12) * 0.34 * pow(max(0.0, 1.0 - r), 2.4); }
          else { float on = vKind < 1.5 ? uGlow.y : uGlow.w; c = vec3(1.0, 0.7, 0.4) * on * (0.55 * pow(max(0.0, 1.0 - r), 2.6) + smoothstep(0.16, 0.06, r)); }
          gl_FragColor = vec4(c, 1.0); }`,
    }),
  )
  flames.frustumCulled = false
  group.add(flames)

  // How each board was nailed on: crooked.
  const nailed = holes.map((h) =>
    [0, 1, 2, 3, 4].map((k) => {
      const r = Math.sin(h.id * 91.7 + k * 47.3) * 43758.5
      const a = r - Math.floor(r)
      return { y: h.sill + 0.16 + [0.75, 0.2, 1.3, 0.48, 1.02][k] + (a - 0.5) * 0.05, roll: (a - 0.5) * 0.42 * (k % 2 ? 1 : -1), side: (a - 0.5) * 0.14, out: 0.03 + 0.034 * (k > 2) }
    }),
  )
  let last = ''
  const doorway = (id, s) => {
    const w = ways[id],
      d = s.doors[id]
    if (w.kind === 'arch') return
    if (w.kind === 'heap') {
      if (d.broken) return
      moving.heap.add(at(w.x, 0, w.z, w.axis === 'x' ? Math.PI / 2 : 0))
      return
    }
    if (d.broken && w.kind !== 'gate') {
      // Off its hinges, on the floor.
      const kinds = leaves[w.kind] ?? plate(w)
      kinds.forEach(([kind, , side], i) => {
        const along = w.axis === 'z'
        hang.compose(p3.set(w.x + (along ? (i ? 0.2 : -0.5) : 0.35), 0.05 + i * 0.05, w.z + (along ? 0.4 : i ? 0.2 : -0.5)), q.setFromEuler(e3.set(-Math.PI / 2, 0, (along ? 0.2 : 1.4) + i * 0.5 + side * 0.1)), one)
        moving[kind].add(hang)
      })
      return
    }
    // A leaf opens away from the corridor, into the room.
    const kinds = leaves[w.kind] ?? plate(w)
    const into = w.kind === 'gate' ? 1 : ['south', 'west', 'east', 'north'].includes(w.b) && !['south', 'west', 'east', 'north'].includes(w.a) ? -1 : 1
    const angle = d.swing * (w.kind === 'gate' ? 1.45 : 1.62)
    for (const [kind, hinge, side] of kinds) {
      if (w.axis === 'z') {
        // Wall along x. Hinge on the face the leaf opens to.
        const x = hinge ? w.x1 - 0.01 : w.x0 + 0.01
        const turn = (hinge ? Math.PI : 0) + -into * side * angle
        moving[kind].add(at(x, 0.01, w.z + into * (w.kind === 'gate' ? 0 : 0.13), turn))
      } else {
        const z = hinge ? w.z0 + 0.01 : w.z1 - 0.01
        const turn = Math.PI / 2 + (hinge ? Math.PI : 0) + -into * side * angle
        moving[kind].add(at(w.x + into * (w.kind === 'gate' ? 0 : 0.13), 0.01, z, turn))
      }
    }
  }
  const room = {
    group, things, moving,
    show(s, seen) {
      const key = [...seen].join()
      if (key !== last) {
        last = key
        for (const f of fixed) {
          f.stock.begin()
          for (const p of f.spots) if (seen.has(p.room)) f.stock.add(p.matrix)
          f.stock.end()
        }
        let n = 0
        for (const p of spots)
          if (seen.has(p[5])) {
            where.setXYZW(n, p[0], p[1], p[2], p[3])
            which.setX(n++, p[4])
          }
        glow.instanceCount = n
        where.needsUpdate = which.needsUpdate = true
        moving.bulb.begin()
        moving.operating.begin()
        for (const l of lamps) if (seen.has(l.room)) l.room === 'theatre' ? moving.operating.add(at(l.x, l.y, l.z)) : moving.bulb.add(at(l.x, l.y - 0.14, l.z, l.id))
        moving.bulb.end()
        moving.operating.end()
      }
      for (const k of ['door', 'swing', 'iron1', 'iron15', 'iron09', 'gateL', 'gateR', 'heap']) moving[k].begin()
      ways.forEach((w, id) => {
        if (seen.has(w.a) || seen.has(w.b)) doorway(id, s)
      })
      for (const k of ['door', 'swing', 'iron1', 'iron15', 'iron09', 'gateL', 'gateR', 'heap']) moving[k].end()
      moving.wheelchair.begin()
      for (const c of s.chairs) if (seen.has(roomAt(c.x, c.z)?.id)) moving.wheelchair.add(at(c.x, 0, c.z, c.turn))
      moving.wheelchair.end()
      moving.plank.begin()
      holes.forEach((h, i) => {
        if (!seen.has(h.room)) return
        const turn = Math.atan2(h.nx, h.nz)
        for (let k = 0; k < s.holes[i].boards; k++) {
          const b = nailed[i][k]
          hang.compose(p3.set(h.x + h.nx * b.out + Math.cos(turn) * b.side, b.y, h.z + h.nz * b.out - Math.sin(turn) * b.side), q.setFromEuler(e3.set(0, turn, b.roll, 'YXZ')), one)
          moving.plank.add(hang)
        }
      })
      moving.plank.end()
      moving.cage.begin()
      moving.lattice.begin()
      if (seen.has('lift')) {
        moving.cage.add(at(0, room.lift ?? 0, 16.05))
        moving.lattice.add(at(-1.3, 0, 15.98))
        moving.lattice.add(at(1.3, 0, 15.98, Math.PI))
      }
      moving.cage.end()
      moving.lattice.end()
    },
  }
  return room
}
