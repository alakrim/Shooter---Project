import * as T from 'three'
import { ring } from './trade.js'
import { hatches, holes, lamps, lockers, map, phones, props, roomAt, roomOf, shaft, stand, tonics, ways } from './plan.js'
import { chairs } from './wheels.js'
import { loadThings } from './things.js'
import { shared, treat } from './look.js'

// Puts the furniture in the rooms and moves what the rules move: doors,
// boards, the lift, the hatch, and what somebody left on the floor.
const { PI, abs, asin, atan2, cos, floor, hypot, max, min, sin } = Math
const m4 = new T.Matrix4(),
  hang = new T.Matrix4(),
  q = new T.Quaternion(),
  p3 = new T.Vector3(),
  one = new T.Vector3(1, 1, 1),
  up = new T.Vector3(0, 1, 0),
  e3 = new T.Euler()
const at = (x, y, z, turn = 0, scale = 1) => m4.compose(p3.set(x, y, z), q.setFromAxisAngle(up, turn), one.clone().multiplyScalar(scale))
const rad = (a) => (a * PI) / 180
// A place on a thing that stands somewhere: sideways, up, in front of it.
const on = (v, x, y, z) => [v.x + x * cos(rad(v.turn)) + z * sin(rad(v.turn)), y, v.z - x * sin(rad(v.turn)) + z * cos(rad(v.turn))]
const eased = (t) => t * t * (3 - 2 * t)
const clamp = (v, a, b) => max(a, min(b, v))

// Leaves of a door: kind, hinge as a share of the width, side it swings to.
const leaves = { door: [['door', 0, 1]], double: [['swing', 0, 1], ['swing', 1, -1]], gate: [['gateL', 0, 1], ['gateR', 1, -1]] }
const plate = (w) => (w.w > 1.6 ? [['iron09', 0, 1], ['iron09', 1, -1]] : [[w.w > 1.2 ? 'iron15' : 'iron1', 0, 1]])
const pile = () => (map.fall ? 'heapQ' : 'heap')
const hung = (w) => (w.kind === 'arch' ? [] : w.kind === 'heap' ? [[pile(), 0, 1]] : (leaves[w.kind] ?? plate(w)))
const swinging = ['door', 'swing', 'iron1', 'iron15', 'iron09', 'gateL', 'gateR', 'heap', 'heapQ']

// The tips of the candles in the holder and of those that stand round it.
const wicks = [[0, 0.585, 0, 0.13], [0.079, 0.53, -0.046, 0.12], [-0.062, 0.546, 0.06, 0.12], [0.028, 0.222, 0.144, 0.1], [0.164, 0.19, 0.097, 0.1], [-0.175, 0.185, 0.113, 0.1], [-0.217, 0.18, 0.042, 0.1], [0.109, 0.14, 0.228, 0.09], [-0.171, 0.13, 0.243, 0.09]]
// The fire behind the bars of the kiln.
const fires = [[-0.17, 0.62, 1.6, 0.34], [0.02, 0.66, 1.6, 0.42], [0.19, 0.6, 1.6, 0.32]]

// What things cost is written on them, in ink, by one hand.
function prices() {
  const list = [
    ...lockers.map((v) => [v, v.price, 0, 2.04, 0.2, 0]),
    ...tonics.map((v) => [v, v.price, 0, 1.94, 0.112, -8]),
    ...hatches.map((v) => [v, ring, 0, 0.62, 0.15, 0]),
    ...props.filter((p) => p.kind === 'slot').map((p) => [p, ways.reduce((a, w) => (w.price && Math.hypot(w.x - p.x, w.z - p.z) < Math.hypot((a?.x ?? 1e3) - p.x, (a?.z ?? 1e3) - p.z) ? w : a), null)?.price, 0, 1.55, 0.042, 0]),
  ]
  const sums = [...new Set(list.map((l) => l[1]))],
    c = document.createElement('canvas')
  c.width = 256
  c.height = 64 * Math.max(1, sums.length)
  const x = c.getContext('2d')
  sums.forEach((n, i) => {
    x.fillStyle = '#b3a88c'
    x.fillRect(0, i * 64, 256, 64)
    x.fillStyle = '#1b1815'
    x.font = '600 46px Besley, serif'
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.setTransform(1, ((i * 37) % 5) * 0.006 - 0.012, 0, 1, 128, i * 64 + 35)
    x.fillText(n + ' fr', 0, 0)
    x.setTransform(1, 0, 0, 1, 0, 0)
  })
  const map_ = new T.CanvasTexture(c)
  map_.colorSpace = T.SRGBColorSpace
  map_.anisotropy = 4
  const pos = [],
    nor = [],
    uv = [],
    index = []
  for (const [v, sum, sx, y, z, lean] of list) {
    const i = sums.indexOf(sum),
      k = pos.length / 3,
      l = rad(lean)
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(...on(v, sx + a * 0.115, y + b * 0.044 * cos(l), z + b * 0.044 * sin(l)))
      nor.push(sin(rad(v.turn)), 0, cos(rad(v.turn)))
      uv.push((a + 1) / 2, 1 - (i + (1 - b) / 2) / sums.length)
    }
    index.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  const m = new T.Mesh(g, treat(new T.MeshStandardMaterial({ map: map_, roughness: 0.9 }), { packed: false, key: 'price' }))
  m.receiveShadow = true
  m.frustumCulled = false
  return m
}

// How far a piece reaches from the point it stands on.
const far = ({ lo, hi }) => hypot(max(abs(lo[0]), abs(hi[0])), max(abs(lo[2]), abs(hi[2])))
// The lamp is held a little beside the eye: whatever is close by stays, its shadow may show.
function within(p, reach, seen, eye, yaw) {
  if (!seen.has(p.room)) return false
  const x = p.x - eye.x,
    z = p.z - eye.z,
    d = hypot(x, z),
    r = reach + 0.35
  if (d < r + 0.5) return true
  const a = atan2(x, -z) - yaw,
    w = atan2(sin(a), cos(a)),
    more = asin(r / d)
  return w > seen.from[p.room] - more && w < seen.to[p.room] + more
}

export async function furnish(surfaces, progress) {
  const things = await loadThings(surfaces, progress)
  const { group, stock, kinds } = things
  const fixed = Object.entries(stand()).filter(([kind]) => kinds[kind] && !['wheelchair', 'fall'].includes(kind)).map(([kind, spots]) => ({ stock: stock(kind, spots.length, { shadow: !kind.startsWith('papers') }), reach: far(kinds[kind]), shown: '', spots: spots.map((s) => ({ ...s, matrix: at(s.x, s.y, s.z, rad(s.turn), s.scale).clone() })) }))
  const moving = {},
    many = {}
  for (const w of ways) for (const [kind] of hung(w)) many[kind] = (many[kind] ?? 0) + 1
  for (const [kind, n] of [...swinging.map((k) => [k, many[k] ?? 0]), ['plank', holes.length * 5], ...(map.fall ? [['fall', 1], ['fallen', 1], ['charges', 1], ['plungerT', 1]] : [['cage', 1], ['lattice', 2]]), ['bulb', lamps.length], ['operating', 2], ['wheelchair', max(1, chairs.length)], ['hatchS', hatches.length], ['hatchT', 1], ['hatchN', hatches.length], ['hatchL', 1], ['dropC', 3], ['dropP', 3], ['dropB', 3], ['dropK', 3]])
    if (n && kinds[kind]) moving[kind] = stock(kind, n, kind === 'plank' ? { tint: (i) => [0.52, 0.47, 0.42].map((v) => v * (0.62 + 0.5 * abs(sin(i * 7.3)))) } : {})
  if (lockers.length + hatches.length) {
    await document.fonts?.load('600 46px Besley').catch(() => {})
    group.add(prices())
  }

  // Flames, and the glow round a burning lamp.
  const glow = new T.InstancedBufferGeometry()
  glow.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3))
  glow.setIndex([0, 1, 2, 0, 2, 3])
  const spots = [
    ...props.filter((p) => p.lit).flatMap((p) => (p.kind === 'lantern' ? [[p.x, (p.y ?? 0) + 0.2, p.z, 0.13, 0, p.room]] : wicks.map(([x, y, z, size]) => [...on(p, x, (p.y ?? 0) + y, z), size, 0, p.room]))),
    ...props.filter((p) => p.kind === 'kiln').flatMap((p) => fires.map(([x, y, z, size]) => [...on(p, x, y, z), size, 0, p.room])),
    ...lamps.filter((l) => l.state).map((l) => [l.x, l.y, l.z, l.kind === 'operating' ? 0.9 : 0.42, l.state, l.room]),
  ]
  const room_ = spots.length + 4
  const where = new T.InstancedBufferAttribute(new Float32Array(room_ * 4), 4),
    which = new T.InstancedBufferAttribute(new Float32Array(room_), 1)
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
          else if (vKind > 2.5) c = vec3(0.95, 0.06, 0.03) * (0.5 * pow(max(0.0, 1.0 - r), 2.4) + 0.8 * smoothstep(0.2, 0.05, r)) * (0.9 + 0.1 * sin(uTime * 9.0));
          else { float on = vKind < 1.5 ? uGlow.y : uGlow.w; c = vec3(1.0, 0.7, 0.4) * on * (0.55 * pow(max(0.0, 1.0 - r), 2.6) + smoothstep(0.16, 0.06, r)); }
          gl_FragColor = vec4(c, 1.0); }`,
    }),
  )
  flames.frustumCulled = false
  group.add(flames)

  // How each board was nailed on: crooked.
  const nailed = holes.map((h) =>
    [0, 1, 2, 3, 4].map((k) => {
      const r = sin(h.id * 91.7 + k * 47.3) * 43758.5
      const a = r - floor(r)
      return { y: h.sill + 0.16 + [0.75, 0.2, 1.3, 0.48, 1.02][k] + (a - 0.5) * 0.05, roll: (a - 0.5) * 0.42 * (k % 2 ? 1 : -1), side: (a - 0.5) * 0.14, out: 0.03 + 0.034 * (k > 2) }
    }),
  )
  const hall = (id) => roomOf[id].skin === 'corridor'
  const doorway = (id, s) => {
    const w = ways[id],
      d = s.doors[id]
    if (w.kind === 'arch') return
    if (w.kind === 'heap') {
      if (!d.broken) moving[pile()].add(at(w.x, 0, w.z, w.axis === 'x' ? PI / 2 : 0))
      return
    }
    const kinds = hung(w)
    if (d.broken && w.kind !== 'gate') {
      // Off its hinges, on the floor.
      kinds.forEach(([kind, , side], i) => {
        const along = w.axis === 'z'
        hang.compose(p3.set(w.x + (along ? (i ? 0.2 : -0.5) : 0.35), 0.05 + i * 0.05, w.z + (along ? 0.4 : i ? 0.2 : -0.5)), q.setFromEuler(e3.set(-PI / 2, 0, (along ? 0.2 : 1.4) + i * 0.5 + side * 0.1)), one)
        moving[kind].add(hang)
      })
      return
    }
    // A leaf opens away from the corridor, into the room.
    const into = w.kind === 'gate' ? 1 : hall(w.b) && !hall(w.a) ? -1 : 1
    const angle = d.swing * (w.kind === 'gate' ? 1.45 : 1.62)
    for (const [kind, hinge, side] of kinds) {
      if (w.axis === 'z') {
        // Wall along x. Hinge on the face the leaf opens to.
        const x = hinge ? w.x1 - 0.01 : w.x0 + 0.01
        const turn = (hinge ? PI : 0) + -into * side * angle
        moving[kind].add(at(x, 0.01, w.z + into * (w.kind === 'gate' ? 0 : 0.13), turn))
      } else {
        const z = hinge ? w.z0 + 0.01 : w.z1 - 0.01
        const turn = PI / 2 + (hinge ? PI : 0) + -into * side * angle
        moving[kind].add(at(w.x + into * (w.kind === 'gate' ? 0 : 0.13), 0.01, z, turn))
      }
    }
  }

  // --- guns that lie somewhere
  const shelf = new T.Group(),
    inTray = new T.Group()
  let guns = null
  group.add(shelf, inTray)
  // Lying across, muzzle up to the left.
  const lay = (g, v, x, y, z, lean) => {
    const w = new T.Group()
    w.position.set(...on(v, x, y, z))
    w.rotation.set(0, rad(v.turn), 0)
    const r = new T.Group()
    r.rotation.z = lean
    g.position.set(0, 0, 0)
    g.rotation.set(0, PI / 2, 0)
    r.add(g)
    w.add(r)
    return w
  }
  const middle = { trenchgun: -0.2, berthier: -0.17, mp18: -0.14, chauchat: -0.24, lewis: -0.3, mauser: -0.06, flame: -0.2, horn: -0.1 }
  const gunLike = (id) => {
    const g = new T.Group(),
      own = (guns[id] ?? guns.berthier).clone()
    own.visible = true
    own.position.set(0, -0.03, -(middle[id] ?? -0.2))
    own.rotation.set(0, 0, 0)
    g.add(own)
    return g
  }
  const hatch = { at: -1, item: null, open: 0, tray: 0 }

  let last = ''
  const room = {
    group, things, moving,
    // The guns are loaded with your hands.
    arm(lying) {
      guns = lying
      for (const v of lockers) {
        const g = lay(gunLike(v.gun), v, 0, 1.33, 0.02, -0.62)
        g.room = v.room
        shelf.add(g)
      }
      for (const id of Object.keys(middle)) {
        const g = gunLike(id)
        g.visible = false
        inTray.add((hatch[id] = g))
      }
    },
    show(s, seen, camera, yaw = 0) {
      // Furniture: only what stands in the part of its room that can be seen.
      for (const f of fixed) {
        let shown = ''
        for (let i = 0; i < f.spots.length; i++) if (within(f.spots[i], f.reach, seen, camera.position, yaw)) shown += String.fromCharCode(i)
        if (shown === f.shown) continue
        f.shown = shown
        f.stock.begin()
        for (const c of shown) f.stock.add(f.spots[c.charCodeAt(0)].matrix)
        f.stock.end()
      }
      const key = [...seen].join() + s.shop.hatch.at
      if (key !== last) {
        last = key
        let n = 0
        for (const p of spots)
          if (seen.has(p[5])) {
            where.setXYZW(n, p[0], p[1], p[2], p[3])
            which.setX(n++, p[4])
          }
        const h = hatches[s.shop.hatch.at]
        if (h && seen.has(h.room)) {
          where.setXYZW(n, ...on(h, -0.43, 1.98, 0.31), 0.3)
          which.setX(n++, 3)
        }
        glow.instanceCount = n
        where.needsUpdate = which.needsUpdate = true
        moving.bulb.begin()
        moving.operating?.begin()
        for (const l of lamps) if (seen.has(l.room)) l.kind === 'operating' ? moving.operating.add(at(l.x, l.y, l.z)) : moving.bulb.add(at(l.x, l.y - 0.14, l.z, l.id))
        moving.bulb.end()
        moving.operating?.end()
        for (const g of shelf.children) g.visible = seen.has(g.room)
      }
      for (const k of swinging) moving[k]?.begin()
      ways.forEach((w, id) => {
        if (seen.has(w.a) || seen.has(w.b)) doorway(id, s)
      })
      for (const k of swinging) moving[k]?.end()
      moving.wheelchair.begin()
      for (const c of s.chairs) if (seen.has(roomAt(c.x, c.z)?.id)) moving.wheelchair.add(at(c.x, 0, c.z, c.turn))
      moving.wheelchair.end()
      moving.plank.begin()
      holes.forEach((h, i) => {
        if (!seen.has(h.room)) return
        const turn = atan2(h.nx, h.nz)
        for (let k = 0; k < s.holes[i].boards; k++) {
          const b = nailed[i][k]
          hang.compose(p3.set(h.x + h.nx * b.out + cos(turn) * b.side, b.y, h.z + h.nz * b.out - sin(turn) * b.side), q.setFromEuler(e3.set(0, turn, b.roll, 'YXZ')), one)
          moving.plank.add(hang)
        }
      })
      moving.plank.end()
      wayOut(s, seen)
      waiter(s, seen)
      left(s)
    },
  }
  // The lift behind its lattice, or what fell on the cart road.
  function wayOut(s, seen) {
    const x = (shaft.x0 + shaft.x1) / 2,
      kinds = map.fall ? ['fall', 'fallen', 'charges', 'plungerT'] : ['cage', 'lattice']
    for (const k of kinds) moving[k].begin()
    if (map.fall) {
      if (seen.has(shaft.room)) {
        moving[s.lift === 'dead' ? 'fall' : 'fallen'].add(at(x, 0, shaft.z0, PI))
        if (s.power && s.lift === 'dead') moving.charges.add(at(x, 0, shaft.z0, PI))
      }
      const q = map.props.find((p) => p.kind === 'plunger')
      if (seen.has(q.room)) moving.plungerT.add(at(...on(q, 0, 0.73 + (s.lift === 'dead' ? 0.2 : 0), 0.02), rad(q.turn)))
    } else if (seen.has(shaft.room)) {
      moving.cage.add(at(x, room.lift ?? 0, shaft.z0 + 0.05))
      moving.lattice.add(at(shaft.x0, 0, shaft.z0 - 0.02))
      moving.lattice.add(at(shaft.x1, 0, shaft.z0 - 0.02, PI))
    }
    for (const k of kinds) moving[k].end()
  }
  // The dumb waiter: shutter, tray, needle, lantern, and what lies in it.
  function waiter(s, seen) {
    if (!moving.hatchS) return
    const h = s.shop.hatch
    for (const k of ['hatchS', 'hatchT', 'hatchN', 'hatchL']) moving[k].begin()
    for (const v of hatches) {
      if (!seen.has(v.room)) continue
      const mine = v.id === h.at,
        a = rad(v.turn)
      // Where the rope is gone somebody has left the shutter half up.
      const open = !mine ? 0.3 + 0.14 * (v.id % 3) : h.state === 'open' ? eased(clamp(h.t / 0.5, 0, 1)) : h.state === 'shuts' ? 1 - eased(clamp(h.t / 0.35, 0, 1)) : 0
      moving.hatchS.add(at(...on(v, 0, 0.835 + open * 0.72, 0.1), a))
      // It never points at a floor for long.
      const turn = !mine ? -PI / 2 : h.state === 'comes' ? 3.4 - h.t * 1.1 + sin(h.t * 7) * 0.12 : h.state === 'still' ? 3.5 : 0.1
      hang.compose(p3.set(...on(v, 0, 1.86, 0.18)), q.setFromEuler(e3.set(0, a, turn, 'YXZ')), one)
      moving.hatchN.add(hang)
      if (!mine) continue
      moving.hatchL.add(at(...on(v, -0.43, 1.88, 0.31), a))
      const here = h.state === 'comes' ? eased(clamp((h.t - 3.2) / 1.2, 0, 1)) : h.state === 'open' && h.item !== 'rope' && h.item !== 'hand' ? 1 : h.state === 'shuts' ? 1 - h.t : 0
      if (here > 0) moving.hatchT.add(at(...on(v, 0, 0.15 + 0.72 * here, -0.02), a))
    }
    for (const k of ['hatchS', 'hatchT', 'hatchN', 'hatchL']) moving[k].end()
    const v = hatches[h.at],
      item = v && seen.has(v.room) && (h.state === 'open' || (h.state === 'shuts' && !h.took)) && hatch[h.item] ? h.item : null
    if (hatch.item !== item) {
      if (hatch.item) hatch[hatch.item].visible = false
      hatch.item = item
      if (item) {
        hatch[item].visible = true
        inTray.position.set(...on(v, 0, 1.22, -0.01))
        inTray.rotation.set(0, rad(v.turn) + PI / 2, 0)
        inTray.children.forEach((g) => (g.rotation.x = 0.85))
      }
    }
  }
  const dropped = { cartridges: 'dropC', pay: 'dropP', brandy: 'dropB', kit: 'dropK' }
  function left(s) {
    if (!moving.dropC) return
    for (const k in dropped) moving[dropped[k]].begin()
    // In the last seconds it is there and not there.
    for (const d of s.shop.drops) if (d.t < 19 || sin(d.t * d.t * 0.7) > -0.2) moving[dropped[d.kind]].add(at(d.x, 0.01, d.z, d.turn, 1.25))
    for (const k in dropped) moving[dropped[k]].end()
  }
  return room
}
