import * as T from 'three'
import { shared, treat } from './look.js'

// Arms that can hold many things, and the things themselves. Every grip is the
// same skin somewhere else; on the way from one to the next the card mixes two.
const { max, min } = Math
export const clamp = (v, a, b) => max(a, min(b, v))
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
// Up and down again within a stretch of something.
export const bump = (a, b, c, d, v) => smooth(a, b, v) * (1 - smooth(c, d, v))

// The way of a thing through time: rows of [when, …numbers]. It never swings
// past a row, and it rests where two rows are the same.
export function track(...rows) {
  const n = rows.length,
    m = rows[0].length,
    slope = (i, k) => (rows[i + 1][k] - rows[i][k]) / (rows[i + 1][0] - rows[i][0])
  const lean = rows.map((_, i) =>
    Array.from({ length: m }, (_, k) => {
      if (!k || !i || i === n - 1) return 0
      const a = slope(i - 1, k),
        b = slope(i, k)
      return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
    }),
  )
  const out = new Array(m - 1)
  return (t) => {
    let i = 0
    while (i < n - 2 && t > rows[i + 1][0]) i++
    const a = rows[i],
      b = rows[i + 1],
      h = b[0] - a[0],
      u = clamp((t - a[0]) / h, 0, 1),
      v = 1 - u
    for (let k = 1; k < m; k++) out[k - 1] = v * v * (1 + 2 * u) * a[k] + u * u * (3 - 2 * u) * b[k] + h * u * v * (v * lean[i][k] - u * lean[i + 1][k])
    return out
  }
}

shared.uSpill = { value: new T.Color(0, 0, 0) }
shared.uLens = { value: new T.Vector3() }

// What little light finds its way back to the man who holds the lamp: from the
// lens itself, off the lit wall in front of him, and off everything else.
const spill = /* glsl */ `
{
  vec3 V = normalize(vViewPosition), P = -vViewPosition;
  float right = smoothstep(-0.05, 0.03, P.x), wool = smoothstep(0.75, 0.95, roughnessFactor);
  vec3 L = normalize(vec3(mix(0.55, -0.72, right), 0.40, 0.26));
  float key = max(0.0, (dot(normal, L) + 0.32) / 1.32);
  float wall = max(0.0, (dot(normal, vec3(0.0, 0.17, -0.985)) + 0.42) / 1.42);
  vec3 to = uLens - P;
  float near = dot(to, to);
  float lens = max(0.0, dot(normal, to * inversesqrt(near)) * 0.8 + 0.2) * smoothstep(-0.03, 0.05, to.z) / (1.0 + near * 160.0);
  vec3 h = normalize(L + V);
  float shine = 1.0 - roughnessFactor;
  float sp = pow(max(dot(normal, h), 0.0), mix(120.0, 9.0, roughnessFactor)) * shine * shine;
  float edge = pow(1.0 - abs(dot(normal, V)), 3.0) * (0.02 + 0.16 * shine) * (0.3 + 0.7 * wall);
  outgoingLight += uSpill * (diffuseColor.rgb * (key * key * 0.95 + wall * 0.75 + lens * 1.6 + 0.045) + sp * 0.55 + edge);
}`
const look = (maps) => new T.MeshStandardMaterial({ ...maps, normalScale: new T.Vector2(1.1, -1.1), roughness: 1 })
const everywhere = new T.Sphere(new T.Vector3(), 1e6)

const cut = ({ at, data }, Type, [o, n]) => new Type(data.slice(at + o, at + o + n * Type.BYTES_PER_ELEMENT))

// Steel, wood and tin. Returns a maker: names of pieces in, a group out.
// What `lies` somewhere has the light of its room and not that of your hands.
export function createThings(file, maps, lies = false) {
  const head = file.head.things,
    material = lies ? treat(look(maps), { key: 'lies' }) : treat(look(maps), { key: 'held', extra: { head: 'uniform vec3 uSpill, uLens;\n', finish: spill } })
  const own = {
    position: new T.BufferAttribute(cut(file, Int16Array, head.position), 4),
    normal: new T.BufferAttribute(cut(file, Int8Array, head.normal), 4, true),
    uv: new T.BufferAttribute(cut(file, Uint16Array, head.uv), 2, true),
  }
  const index = new T.BufferAttribute(cut(file, Uint16Array, head.index), 1)
  return (...names) => {
    const g = new T.Group()
    for (const n of names) {
      const b = new T.BufferGeometry()
      for (const k in own) b.setAttribute(k, own[k])
      b.setIndex(index)
      b.setDrawRange(...head.parts[n])
      b.boundingSphere = everywhere
      const m = new T.Mesh(b, material)
      m.scale.setScalar(head.unit)
      m.frustumCulled = false
      m.receiveShadow = m.castShadow = lies
      g.add(m)
    }
    g.rotation.order = 'YXZ'
    return g
  }
}

// Spent brass. It belongs to the hands, so it is gone before it could land.
export function createBrass(hull) {
  const material = treat(new T.MeshStandardMaterial({ color: 0x6f5a33, roughness: 0.36 }), { packed: false, key: 'brass', extra: { head: 'uniform vec3 uSpill, uLens;\n', finish: spill } })
  const tube = new T.CylinderGeometry(0.92, 1, 1, 9, 1).rotateX(Math.PI / 2)
  tube.boundingSphere = everywhere
  const all = Array.from({ length: 7 }, (_, i) => {
    const mesh = i ? new T.Mesh(tube, material) : hull
    mesh.visible = mesh.frustumCulled = false
    return { mesh, v: new T.Vector3(), w: new T.Vector3(), t: 9 }
  })
  let next = 0
  return {
    list: all.map((a) => a.mesh),
    // From where, in which direction, turned like the gun.
    out({ from, fast, size }, gun) {
      if (size) next = (next % (all.length - 1)) + 1
      const a = all[size ? next : 0]
      a.t = 0
      if (size) a.mesh.scale.set(size[0], size[0], size[1])
      a.mesh.position.set(...from).applyEuler(gun.rotation).add(gun.position)
      a.mesh.rotation.copy(gun.rotation)
      a.v.set(...fast).multiplyScalar(0.85 + 0.3 * Math.random()).applyEuler(gun.rotation)
      a.w.set(9 + 9 * Math.random(), 14 * Math.random() - 4, 8 * Math.random() - 4)
    },
    update(dt) {
      for (const a of all) {
        a.t += dt
        a.mesh.visible = a.t < 0.8
        if (!a.mesh.visible) continue
        a.v.y -= 9.8 * dt
        a.mesh.position.addScaledVector(a.v, dt)
        a.mesh.rotation.x += a.w.x * dt
        a.mesh.rotation.y += a.w.y * dt
        a.mesh.rotation.z += a.w.z * dt
      }
    },
  }
}

export function createArm(file, side, maps) {
  const info = file.head.sides[side],
    between = { value: 0 },
    grips = {}
  for (const id in info.poses) {
    const q = info.poses[id]
    grips[id] = {
      at: new T.Vector3(...q.at),
      turn: new T.Quaternion(...q.turn),
      points: new T.BufferAttribute(cut(file, Int16Array, q.position), 4),
      // The fourth number says how much light gets between the hand and the thing.
      skin: new T.BufferAttribute(cut(file, Int8Array, q.normal), 4, true),
    }
  }
  const material = treat(look(maps), {
    key: 'arm',
    extra: {
      uniforms: { uBetween: between },
      vertexHead: 'attribute vec3 next; attribute vec4 grip, gripNext; uniform float uBetween; varying float vOpen;\n',
      vertex: (v) =>
        v
          .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(mix(grip.xyz, gripNext.xyz, uBetween));')
          .replace('#include <begin_vertex>', 'vec3 transformed = mix(position, next, uBetween);\nvOpen = mix(grip.w, gripNext.w, uBetween);'),
      head: 'uniform vec3 uSpill, uLens; varying float vOpen;\n',
      finish: spill + '\noutgoingLight *= 0.12 + 0.88 * vOpen * sqrt(vOpen);',
    },
  })
  const geometry = new T.BufferGeometry()
  geometry.setIndex(new T.BufferAttribute(cut(file, Uint16Array, info.index), 1))
  geometry.setAttribute('uv', new T.BufferAttribute(cut(file, Uint16Array, info.uv), 2, true))
  geometry.boundingSphere = everywhere
  const mesh = new T.Mesh(geometry, material),
    group = new T.Group(),
    holding = {},
    e = new T.Euler(0, 0, 0, 'YXZ'),
    q = new T.Quaternion(),
    one = new T.Vector3(1, 1, 1)
  mesh.scale.setScalar(info.unit)
  mesh.frustumCulled = false
  group.add(mesh)

  let from = '',
    m = 1,
    pace = 7
  const wear = () => {
    geometry.setAttribute('position', grips[from].points)
    geometry.setAttribute('grip', grips[from].skin)
    geometry.setAttribute('next', grips[arm.id].points)
    geometry.setAttribute('gripNext', grips[arm.id].skin)
  }
  const arm = {
    group,
    id: '',
    // Holds it now.
    set(id) {
      from = arm.id = id
      m = 1
      wear()
    },
    // Goes over into another grip within `quick` seconds.
    into(id, quick = 0.15) {
      if (id === arm.id) return
      if (m > 0.5) from = arm.id
      arm.id = id
      m = 0
      pace = 1 / quick
      wear()
    },
    // `off`: how far from where it belongs, x y z and turns about them.
    // `turn`: how the arm turns in the hand, because the elbow stays behind.
    place(dt, off, turn) {
      m = min(1, m + dt * pace)
      const k = m * m * (3 - 2 * m),
        a = grips[from],
        b = grips[arm.id]
      between.value = k
      group.position.lerpVectors(a.at, b.at, k)
      group.quaternion.slerpQuaternions(a.turn, b.turn, k)
      if (turn) group.quaternion.premultiply(turn)
      if (!off) return
      group.position.x += off[0]
      group.position.y += off[1]
      group.position.z += off[2]
      group.quaternion.premultiply(q.setFromEuler(e.set(off[3], off[4], off[5])))
    },
    // A thing that goes where the hand goes, held as in the grip `id`.
    carry(thing, id) {
      if (!holding[id]) {
        const h = (holding[id] = new T.Group())
        h.matrixAutoUpdate = false
        h.matrix.compose(grips[id].at, grips[id].turn, one).invert()
        group.add(h)
      }
      if (thing.parent !== holding[id]) holding[id].add(thing)
    },
  }
  arm.set(Object.keys(grips)[0])
  return arm
}
