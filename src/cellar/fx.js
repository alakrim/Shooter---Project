import * as T from 'three'
import { hit, ray } from './ground.js'
import { gaps, holes, rooms, roomAt, ways } from './plan.js'
import { shared, treat } from './look.js'

// Everything small and short: smoke, dust, sparks, blood in the air and what
// it leaves on the walls. Drawn in three calls whatever happens.
const { PI, abs, cos, exp, floor, hypot, max, min, random, sin } = Math
const TAU = PI * 2
const some = (a, b) => a + (b - a) * random()

// Sprites side by side: puff, drop, grain, splinter.
function sprites() {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 64
  const x = c.getContext('2d')
  const blob = (cx, r, stops) => {
    const g = x.createRadialGradient(cx, 32, 0, cx, 32, r)
    for (const [o, a] of stops) g.addColorStop(o, 'rgba(255,255,255,' + a + ')')
    x.fillStyle = g
    x.fillRect(cx - 32, 0, 64, 64)
  }
  blob(32, 31, [[0, 0.75], [0.35, 0.5], [0.7, 0.16], [1, 0]])
  blob(96, 22, [[0, 1], [0.6, 1], [0.85, 0.5], [1, 0]])
  blob(160, 16, [[0, 1], [0.4, 0.8], [1, 0]])
  x.fillStyle = '#fff'
  x.fillRect(194, 28, 60, 8)
  const t = new T.CanvasTexture(c)
  t.generateMipmaps = false
  t.minFilter = T.LinearFilter
  return t
}

// Marks, four by four: six splashes, two pools, four holes, two smears, and
// the left and the right foot of somebody without shoes.
export function marks(size = 1024) {
  const n = size / 4,
    c = document.createElement('canvas')
  c.width = c.height = size
  const x = c.getContext('2d')
  let a = 4242
  const r = () => ((a = (a * 16807) % 2147483647) - 1) / 2147483646
  const dot = (px, py, w, h = w, turn = 0, alpha = 1) => {
    x.globalAlpha = alpha
    x.beginPath()
    x.ellipse(px, py, w, h, turn, 0, TAU)
    x.fill()
  }
  for (let i = 0; i < 16; i++) {
    const ox = (i % 4) * n,
      oy = floor(i / 4) * n,
      m = n / 2
    x.save()
    x.beginPath()
    x.rect(ox + 2, oy + 2, n - 4, n - 4)
    x.clip()
    x.translate(ox + m, oy + m)
    x.fillStyle = '#fff'
    if (i < 6) {
      // Thrown: a heavy middle, spokes, drops that flew on.
      for (let k = 0; k < 26; k++) {
        const w = r() * TAU,
          d = r() ** 1.6 * m * 0.3
        dot(cos(w) * d, sin(w) * d, m * (0.05 + r() * 0.13), m * (0.04 + r() * 0.1), w)
      }
      for (let k = 0; k < 46; k++) {
        const w = r() * TAU,
          d = m * (0.2 + 0.7 * r()),
          s = m * 0.05 * (1 - d / m) + 1.2 + r() * 3
        dot(cos(w) * d, sin(w) * d, s * (1.5 + 3 * r()), s * 0.75, w)
        if (r() < 0.35) dot(cos(w) * d * 0.65, sin(w) * d * 0.65, d * 0.35, 1.1 + r() * 2, w)
      }
      // Runs down.
      for (let k = 0; k < 3; k++) {
        const px = (r() - 0.5) * m * 0.5,
          l = m * (0.3 + 0.55 * r())
        x.fillRect(px, 0, 1.6 + r() * 2.4, l)
        dot(px + 1.4, l, 3.2, 4.6)
      }
    } else if (i < 8) {
      for (let k = 0; k < 60; k++) {
        const w = r() * TAU,
          d = r() ** 0.8 * m * 0.62
        dot(cos(w) * d, sin(w) * d, m * (0.12 + r() * 0.16), m * (0.1 + r() * 0.14), w)
      }
    } else if (i < 12) {
      // A bullet in plaster: broken rim, dark middle.
      x.fillStyle = '#cfcfcf'
      for (let k = 0; k < 20; k++) {
        const w = r() * TAU,
          d = r() * m * 0.34
        dot(cos(w) * d, sin(w) * d, m * (0.1 + 0.16 * r()), m * (0.06 + 0.1 * r()), w, 0.8)
      }
      x.strokeStyle = '#cfcfcf'
      for (let k = 0; k < 5; k++) {
        x.globalAlpha = 0.8
        x.lineWidth = 2
        x.beginPath()
        let w = r() * TAU,
          px = 0,
          py = 0
        x.moveTo(0, 0)
        for (let j = 0; j < 5; j++) {
          w += (r() - 0.5) * 0.9
          px += cos(w) * m * 0.16
          py += sin(w) * m * 0.16
          x.lineTo(px, py)
        }
        x.stroke()
      }
      x.fillStyle = '#000'
      dot(0, 0, m * 0.15, m * 0.13, r() * 3)
      for (let k = 0; k < 6; k++) dot((r() - 0.5) * m * 0.2, (r() - 0.5) * m * 0.2, m * 0.06)
    } else if (i > 13) {
      // Heel, the outer edge, the ball, five toes. Toes point up.
      const k = i === 14 ? -1 : 1
      dot(k * m * 0.03, m * 0.6, m * 0.16, m * 0.2)
      for (let j = 0; j < 9; j++) dot(k * m * (0.09 + 0.05 * sin(j * 0.4)), m * (0.42 - j * 0.09), m * (0.1 + j * 0.006), m * 0.1)
      dot(k * m * 0.02, -m * 0.33, m * 0.235, m * 0.16, k * 0.32)
      dot(-k * m * 0.17, -m * 0.6, m * 0.085, m * 0.105)
      for (let j = 0; j < 4; j++) dot(k * m * (-0.02 + j * 0.095), -m * (0.63 - j * j * 0.022), m * (0.058 - j * 0.005), m * (0.066 - j * 0.006))
    } else {
      // Dragged.
      for (let k = 0; k < 24; k++) {
        const py = (r() - 0.5) * m * 0.7,
          px = -m * (0.9 - r() * 0.4)
        x.globalAlpha = 0.25 + 0.6 * r()
        x.fillRect(px, py, m * (0.7 + r()), 1 + r() * m * 0.07)
      }
    }
    x.restore()
  }
  // The edge is torn by the wall it lands on.
  const d = x.getImageData(0, 0, size, size),
    p = d.data
  for (let i = 0; i < p.length; i += 4) {
    const q = i / 4,
      u = q % size,
      v = floor(q / size)
    const g = sin(u * 0.31 + sin(v * 0.17) * 3) * sin(v * 0.27 + sin(u * 0.11) * 4) * 0.5 + (((u * 7919 + v * 6151) % 97) / 97 - 0.5) * 0.7
    const al = p[i + 3] / 255
    p[i + 3] = al <= 0.02 ? 0 : max(0, min(1, (al - 0.32 + g * 0.22) * 2.6)) * 255
  }
  x.putImageData(d, 0, 0)
  const t = new T.CanvasTexture(c)
  t.anisotropy = 4
  t.flipY = false
  return t
}

const quad = () => {
  const g = new T.InstancedBufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3))
  g.setAttribute('normal', new T.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3))
  g.setAttribute('uv', new T.BufferAttribute(new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), 2))
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.boundingSphere = new T.Sphere(new T.Vector3(), 1e6)
  return g
}
const FLY = 260,
  STAY = 170,
  MOTES = 150

export function createFx() {
  const group = new T.Group()

  // --- in the air
  const air = quad()
  const place = new T.InstancedBufferAttribute(new Float32Array(FLY * 4), 4),
    tone = new T.InstancedBufferAttribute(new Float32Array(FLY * 4), 4),
    shape = new T.InstancedBufferAttribute(new Float32Array(FLY * 4), 4)
  for (const b of [place, tone, shape]) b.setUsage(T.DynamicDrawUsage)
  air.setAttribute('place', place)
  air.setAttribute('tone', tone)
  air.setAttribute('shape', shape)
  air.instanceCount = 0
  const seenBy = /* glsl */ `
    uniform vec3 uLamp, uBeam, uHaze; uniform vec4 uGlow; uniform float uBright;
    float beam(vec3 p) {
      vec3 d = p - uLamp; float l = length(d);
      return smoothstep(0.80, 0.97, dot(d / max(l, 1e-3), uBeam)) / (0.6 + l * l * 0.16) * uBright;
    }`
  const mist = new T.Mesh(
    air,
    new T.ShaderMaterial({
      uniforms: { uMap: { value: sprites() }, uBright: { value: 1 }, uFlash: { value: 0 }, uAt: { value: new T.Vector3() }, ...Object.fromEntries(['uLamp', 'uBeam', 'uHaze', 'uGlow'].map((k) => [k, shared[k]])) },
      transparent: true, depthWrite: false, toneMapped: false,
      blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 place, tone, shape; varying vec2 vQ; varying vec4 vTone; varying float vKind; ${seenBy} uniform float uFlash; uniform vec3 uAt;
        void main() {
          vQ = uv; vKind = shape.x; vec4 c = viewMatrix * vec4(place.xyz, 1.0);
          float s = sin(shape.y), k = cos(shape.y);
          vec2 q = position.xy * vec2(place.w, place.w * shape.w);
          c.xy += vec2(q.x * k - q.y * s, q.x * s + q.y * k);
          float l = shape.z > 0.5 ? 1.0 : 0.012 + beam(place.xyz) + uFlash / (0.4 + dot(place.xyz - uAt, place.xyz - uAt) * 0.5);
          vTone = vec4(tone.rgb * l, tone.a);
          if (shape.z > 0.5) vTone.a *= 0.0;
          gl_Position = projectionMatrix * c;
        }`,
      fragmentShader: `varying vec2 vQ; varying vec4 vTone; varying float vKind; uniform sampler2D uMap;
        void main() {
          float a = texture2D(uMap, vec2((vQ.x * 0.96 + 0.02 + vKind) * 0.25, vQ.y)).a;
          vec3 c = vTone.rgb; c = c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14);
          gl_FragColor = vec4(pow(max(c, 0.0), vec3(1.0 / 2.2)) * a * (vTone.a > 0.0 ? vTone.a : 1.0), a * vTone.a);
        }`,
    }),
  )
  mist.frustumCulled = false
  mist.renderOrder = 4
  group.add(mist)
  const list = []
  // kind 0 puff, 1 drop, 2 grain, 3 splinter.
  function spit(kind, x, y, z, vx, vy, vz, life, size, colour, { alpha = 1, grow = 0, drag = 0.4, fall = 9.8, hot = false, long = 1, lands = false } = {}) {
    if (list.length >= FLY) list.shift()
    list.push({ kind, x, y, z, vx, vy, vz, life, t: 0, size, colour, alpha, grow, drag, fall, hot, long, lands, a: random() * TAU, w: some(-3, 3) * (kind === 3 ? 4 : 0.25) })
  }

  // --- dust that is always there
  const dust = quad()
  const seeds = new Float32Array(MOTES * 4)
  for (let i = 0; i < seeds.length; i++) seeds[i] = random()
  dust.setAttribute('seed', new T.InstancedBufferAttribute(seeds, 4))
  dust.instanceCount = MOTES
  const motes = new T.Mesh(
    dust,
    new T.ShaderMaterial({
      uniforms: { uBright: { value: 1 }, ...Object.fromEntries(['uLamp', 'uBeam', 'uHaze', 'uGlow', 'uTime', 'uEye'].map((k) => [k, shared[k]])) },
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false,
      vertexShader: `attribute vec4 seed; varying vec2 vQ; varying float vL; uniform float uTime; uniform vec3 uEye; ${seenBy}
        void main() {
          vQ = position.xy;
          vec3 box = vec3(5.0, 2.6, 5.0);
          vec3 p = seed.xyz * box + vec3(sin(uTime * 0.11 + seed.w * 40.0), -uTime * (0.02 + 0.03 * seed.w), cos(uTime * 0.09 + seed.x * 40.0)) * vec3(0.4, 1.0, 0.4);
          p = mod(p - uEye + box * 0.5, box) - box * 0.5;
          float l = length(p);
          vL = beam(uEye + p) * smoothstep(0.25, 0.6, l) * smoothstep(2.5, 1.6, l) * (0.35 + seed.w);
          vec4 c = viewMatrix * vec4(uEye + p, 1.0);
          c.xy += position.xy * (0.0016 + 0.0028 * seed.w * seed.w);
          gl_Position = projectionMatrix * c;
        }`,
      fragmentShader: 'varying vec2 vQ; varying float vL; void main() { float a = max(0.0, 1.0 - dot(vQ, vQ)); gl_FragColor = vec4(vec3(1.0, 0.9, 0.74) * a * vL * 0.5, 1.0); }',
    }),
  )
  motes.frustumCulled = false
  motes.renderOrder = 3
  group.add(motes)

  // --- on the walls
  const flat = quad()
  const which = new T.InstancedBufferAttribute(new Float32Array(STAY * 4), 4)
  flat.setAttribute('which', which)
  const paint = treat(
    new T.MeshStandardMaterial({ map: marks(), roughness: 0.32, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    {
      packed: false,
      key: 'marks',
      extra: {
        vertexHead: 'attribute vec4 which; varying vec4 vWhich;\n',
        vertex: (v) => v.replace('#include <uv_vertex>', '#include <uv_vertex>\nvWhich = which; vMapUv = (vec2(mod(which.x, 4.0), floor(which.x * 0.25)) + uv * 0.98 + 0.01) * 0.25;'),
        head: 'varying vec4 vWhich;\n',
        fragment: (f) =>
          f.replace('#include <map_fragment>', `vec4 texel = texture2D(map, vMapUv);
            bool shotHole = vWhich.y > 0.5 && vWhich.y < 1.5;
            // Blood, or the water somebody walked in.
            vec3 wet3 = vWhich.y > 1.5 ? vec3(0.011, 0.0098, 0.008) : mix(vec3(0.045, 0.0022, 0.002), vec3(0.018, 0.0024, 0.002), texel.a);
            diffuseColor = vec4(shotHole ? texel.rgb * texel.rgb * 0.34 : wet3, texel.a * vWhich.z);
            if (diffuseColor.a < 0.02) discard;`)
            .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = shotHole ? 0.95 : mix(0.75, 0.16, vWhich.w);'),
      },
    },
  )
  const wall = new T.InstancedMesh(flat, paint, STAY)
  wall.instanceMatrix.setUsage(T.DynamicDrawUsage)
  wall.count = 0
  wall.frustumCulled = false
  wall.renderOrder = 2
  group.add(wall)
  const m4 = new T.Matrix4(),
    n3 = new T.Vector3(),
    u3 = new T.Vector3(),
    s3 = new T.Vector3(),
    q4 = new T.Quaternion(),
    z3 = new T.Vector3(0, 0, 1)
  let at = 0
  const pools = [],
    wet = []
  // One bare foot on the floor. Water dries, the other thing does not.
  function foot(e, water, size = 0.15) {
    const alpha = water ? 0.75 : 0.9
    const i = lay(e.x, 0, e.z, 0, 1, 0, size, e.left ? 14 : 15, { water, alpha, turn: -e.yaw })
    if (water) wet.push({ i, n: at, t: 0, alpha })
  }
  function lay(x, y, z, nx, ny, nz, size, tile, { hole = false, water = false, alpha = 1, wet = 1, turn = random() * TAU, long = 1 } = {}) {
    n3.set(nx, ny, nz)
    q4.setFromUnitVectors(z3, n3)
    // On a wall the drops run down whatever way it faces.
    if (abs(ny) < 0.5) {
      u3.set(0, 1, 0).applyQuaternion(q4)
      const a = Math.atan2(n3.dot(s3.crossVectors(u3, u3.clone().set(0, 1, 0))), u3.y)
      q4.premultiply(new T.Quaternion().setFromAxisAngle(n3, a))
      turn = hole ? turn : some(-0.25, 0.25)
    }
    q4.multiply(new T.Quaternion().setFromAxisAngle(z3, turn))
    m4.compose(s3.set(x + nx * 0.004, y + ny * (0.004 + 0.003 * random()), z + nz * 0.004), q4, u3.set(size * long, size, 1))
    const i = at++ % STAY
    wall.setMatrixAt(i, m4)
    which.setXYZW(i, tile, hole ? 1 : water ? 2 : 0, alpha, wet)
    wall.count = min(STAY, at)
    wall.instanceMatrix.needsUpdate = which.needsUpdate = true
    return i
  }
  // Which way the face looks that was hit there.
  function face(x, y, z, box) {
    const room = roomAt(x, z)
    if (y < 0.03) return [0, 1, 0]
    if (room && y > room.h - 0.04) return [0, -1, 0]
    if (!box) return [0, 1, 0]
    const d = [abs(x - box.x0), abs(x - box.x1), abs(z - box.z0), abs(z - box.z1), abs(y - (box.base ?? 0) - (box.h ?? 9))]
    const k = d.indexOf(min(...d))
    return [[-1, 0, 0], [1, 0, 0], [0, 0, -1], [0, 0, 1], [0, 1, 0]][k]
  }

  const grey = [0.5, 0.46, 0.4],
    red = [0.055, 0.0024, 0.002],
    wood = [0.3, 0.2, 0.12],
    ember = [2.6, 1.3, 0.35]
  function puff(x, y, z, n, colour, { speed = 0.4, size = 0.06, life = 1.2, alpha = 0.3, grow = 0.4, up = 0.1, dir = [0, 0, 0] } = {}) {
    for (let i = 0; i < n; i++) spit(0, x + some(-0.04, 0.04), y + some(-0.04, 0.04), z + some(-0.04, 0.04), dir[0] * speed + some(-speed, speed) * 0.5, dir[1] * speed + some(-speed, speed) * 0.4 + up, dir[2] * speed + some(-speed, speed) * 0.5, life * some(0.7, 1.3), size * some(0.7, 1.4), colour, { alpha: alpha * some(0.6, 1.2), grow, drag: 2.6, fall: -0.06 })
  }
  function chips(x, y, z, n, colour, dir, speed = 2.4) {
    for (let i = 0; i < n; i++) spit(3, x, y, z, dir[0] * speed * random() + some(-1, 1) * speed * 0.5, dir[1] * speed * random() + some(0, 1) * speed * 0.6, dir[2] * speed * random() + some(-1, 1) * speed * 0.5, some(0.6, 1.4), some(0.008, 0.03), colour, { long: some(0.8, 2), drag: 0.5 })
  }
  // It leaves the body the way the bullet went, and lands somewhere.
  function bleed(x, y, z, d, much) {
    puff(x, y, z, 2 + floor(much * 2), red, { speed: 0.9, size: 0.05 + 0.03 * much, life: 0.4, alpha: 0.5, grow: 0.55, up: 0, dir: d })
    for (let i = 0; i < 5 + much * 8; i++) {
      const v = some(0.8, 3.6),
        back = random() < 0.25 ? -0.5 : 1
      spit(1, x, y, z, d[0] * v * back + some(-0.9, 0.9), d[1] * v * back + some(-0.3, 1.5), d[2] * v * back + some(-0.9, 0.9), 1.6, some(0.004, 0.013) * (1 + much * 0.3), red, { long: some(1, 1.8), lands: random() < 0.3 })
    }
    const far = ray(x, y, z, d[0], d[1] - 0.12, d[2], 2.6, null, true)
    if (far < 2.5) {
      const px = x + d[0] * far,
        py = max(0, y + (d[1] - 0.12) * far),
        pz = z + d[2] * far
      lay(px, py, pz, ...face(px, py, pz, hit.box), some(0.2, 0.34) * (0.7 + 0.45 * much) * (0.7 + far * 0.25), floor(random() * 6), { alpha: 0.95 })
    } else if (random() < 0.6) lay(x + d[0] * some(0.5, 1.3), 0, z + d[2] * some(0.5, 1.3), 0, 1, 0, some(0.16, 0.34) * (0.8 + 0.4 * much), floor(random() * 6))
  }

  // Oil: bright and thin at the mouth, rolling and red further out.
  function jet(p, f) {
    for (let i = 0; i < 9; i++) {
      const v = some(9, 15),
        w = random(),
        k = i < 3 ? 0.5 : 0.2
      spit(0, p.x + f[0] * i * 0.05, p.y + f[1] * i * 0.05, p.z + f[2] * i * 0.05, f[0] * v + some(-1.7, 1.7), f[1] * v + some(-0.9, 1.5), f[2] * v + some(-1.7, 1.7), some(0.3, 0.62), some(0.03, 0.06), [(1 - 0.2 * w) * k, (0.4 - 0.24 * w) * k, (0.07 - 0.06 * w) * k], { hot: true, grow: i < 3 ? some(0.25, 0.4) : some(0.7, 1.25), drag: 2.2, fall: -0.9 })
    }
    if (random() < 0.5) spit(0, p.x + f[0] * 3, p.y + f[1] * 3, p.z + f[2] * 3, f[0] * 3, 0.9, f[2] * 3, some(1, 2), 0.3, [0.05, 0.045, 0.04], { alpha: 0.35, grow: 0.7, drag: 1, fall: -0.5 })
  }
  function burning(u) {
    const low = u.low || u.kind === 'crawler' || u.hp <= 0
    spit(0, u.x + some(-0.2, 0.2), (u.y ?? 0) + (low ? some(0.1, 0.4) : some(0.5, 1.5)), u.z + some(-0.2, 0.2), some(-0.2, 0.2), some(0.6, 1.5), some(-0.2, 0.2), some(0.25, 0.55), some(0.06, 0.13), [1.25, some(0.36, 0.6), 0.1], { hot: true, grow: 0.12, drag: 1, fall: -1 })
  }

  const fx = {
    group, spit, lay, puff,
    hear(events, s, view) {
      for (const e of events) {
        const d = [e.dx ?? 0, e.dy ?? 0, e.dz ?? 0]
        switch (e.kind) {
          case 'shot': {
            const p = view.hands.muzzle.clone().applyMatrix4(view.camera.matrixWorld)
            view.camera.getWorldDirection(n3)
            const f = [n3.x, n3.y, n3.z]
            if (e.gun === 'flame') {
              jet(p, f)
              break
            }
            if (e.gun === 'horn') {
              // Nothing to see but the dust that hears it.
              for (let i = 0; i < 26; i++) {
                const v = some(5, 13)
                spit(0, p.x, p.y, p.z, f[0] * v + some(-3, 3), f[1] * v + some(-1.6, 1.6), f[2] * v + some(-3, 3), some(0.5, 1.3), some(0.05, 0.13), grey, { alpha: some(0.08, 0.2), grow: 0.9, drag: 2.4, fall: 0.2 })
              }
              for (let i = 0; i < 9; i++) puff(p.x + f[0] * i, 0.06, p.z + f[2] * i, 2, grey, { speed: 1.2, size: 0.12, life: 1.6, alpha: 0.2, grow: 0.5 })
              break
            }
            puff(p.x, p.y, p.z, e.gun === 'trenchgun' ? 5 : 3, [0.55, 0.53, 0.5], { speed: 1.1, size: 0.045, life: 1.5, alpha: 0.2, grow: 0.34, up: 0.12, dir: f })
            for (let i = 0; i < 5; i++) spit(2, p.x, p.y, p.z, f[0] * some(3, 8) + some(-1, 1), f[1] * 5 + some(-0.6, 1.2), f[2] * some(3, 8) + some(-1, 1), some(0.08, 0.2), 0.008, ember, { hot: true, long: 1 })
            break
          }
          case 'spark': {
            // Once more over the last bit of the way, to learn what it was.
            ray(e.x - d[0] * 0.3, e.y - d[1] * 0.3, e.z - d[2] * 0.3, d[0], d[1], d[2], 0.7, s.doors, true)
            const n = face(e.x, e.y, e.z, hit.box)
            lay(e.x, max(0, e.y), e.z, ...n, some(0.045, 0.075), 8 + floor(random() * 4), { hole: true, wet: 0 })
            puff(e.x + n[0] * 0.04, e.y + n[1] * 0.04, e.z + n[2] * 0.04, 3, grey, { speed: 0.7, size: 0.05, life: 1.1, alpha: 0.34, grow: 0.42, dir: n })
            chips(e.x, e.y, e.z, 5, grey, n)
            if (random() < 0.5) for (let i = 0; i < 4; i++) spit(2, e.x, e.y, e.z, n[0] * some(1, 4) + some(-2, 2), n[1] * 3 + some(-1, 2.5), n[2] * some(1, 4) + some(-2, 2), some(0.12, 0.35), 0.006, ember, { hot: true })
            break
          }
          case 'flesh': {
            if (e.px === undefined || e.how === 'burn') break
            if (e.plate) {
              for (let i = 0; i < 12; i++) spit(2, e.px, e.y, e.pz, -d[0] * some(0, 3) + some(-2.4, 2.4), some(-0.5, 3), -d[2] * some(0, 3) + some(-2.4, 2.4), some(0.15, 0.45), 0.008, ember, { hot: true })
              break
            }
            bleed(e.px, e.y, e.pz, d, e.part === 'head' ? 1.5 : e.how === 'club' ? 0.5 : 0.9)
            break
          }
          case 'limb':
            if (e.px !== undefined) {
              bleed(e.px, e.y, e.pz, d, 2.4)
              bleed(e.px, e.y, e.pz, [d[0] * 0.5 + some(-0.5, 0.5), 0.4, d[2] * 0.5 + some(-0.5, 0.5)], 1.6)
            }
            break
          case 'kill':
            if (e.how !== 'tone' && e.who !== 'matron') pools.push({ id: e.id, t: 0, i: -1 })
            break
          case 'nail':
          case 'plank': {
            const h = holes[e.id]
            puff(h.x + h.nx * 0.1, h.sill + 0.7, h.z + h.nz * 0.1, 4, grey, { size: 0.1, life: 1.6, alpha: 0.22 })
            if (e.kind === 'plank') chips(h.x + h.nx * 0.1, h.sill + 0.7, h.z + h.nz * 0.1, 12, wood, [h.nx, 0, h.nz], 2.6)
            break
          }
          case 'bang': {
            const w = ways[e.id]
            puff(w.x, 1.6, w.z, 3, grey, { size: 0.12, life: 1.4, alpha: 0.18 })
            chips(w.x, 1.2, w.z, 3, wood, [0, 0, 0], 1.6)
            break
          }
          case 'door':
            if (e.how === 'slam') puff(e.x, 1.8, e.z, 5, grey, { speed: 0.5, size: 0.16, life: 2, alpha: 0.16, grow: 0.4 })
            if (e.how === 'break' || e.how === 'pry' || e.how === 'cell') {
              puff(e.x, 1, e.z, 9, grey, { speed: 1.2, size: 0.2, life: 2.2, alpha: 0.28, grow: 0.5 })
              chips(e.x, 1.1, e.z, 22, wood, [0, 0.5, 0], 3.2)
            }
            break
          case 'gap': {
            const g = gaps.find((v) => v.x === e.x && v.z === e.z),
              h = rooms.find((r) => r.id === g?.room)?.h ?? 3
            for (let i = 0; i < 12; i++) spit(0, e.x + some(-0.3, 0.3), h - 0.1, e.z + some(-0.3, 0.3), 0, some(-1.2, 0), 0, some(0.8, 1.8), some(0.05, 0.12), grey, { alpha: 0.24, grow: 0.12, drag: 0.6, fall: 1.4 })
            chips(e.x, h - 0.1, e.z, 9, grey, [0, 0, 0], 1.2)
            break
          }
          case 'print':
            foot(e, false)
            break
          case 'tread':
            if (e.d < 16) foot(e, true)
            break
          case 'above': {
            // It shakes loose what the plaster still holds.
            const h = roomAt(e.x, e.z)?.h
            if (!h || e.n % 3) break
            puff(e.x, h - 0.08, e.z, 3, grey, { size: 0.05, life: 1.8, alpha: 0.24, grow: 0.12, up: -0.5 })
            chips(e.x, h - 0.08, e.z, 2, grey, [0, 0, 0], 0.5)
            break
          }
          case 'land':
          case 'crash':
            puff(e.x, 0.12, e.z, 7, grey, { speed: 1.3, size: 0.14, life: 1.5, alpha: 0.24, grow: 0.4 })
            break
        }
      }
    },
    update(s, dt, view) {
      for (const u of s.dead) if (u.fire > s.time - (u.hp > 0 ? 0 : 2.5) && random() < dt * 34) burning(u)
      mist.material.uniforms.uBright.value = (view.on ?? 1) * 1.7
      motes.material.uniforms.uBright.value = view.on ?? 1
      mist.material.uniforms.uFlash.value = view.hands.flash * 1.5
      mist.material.uniforms.uAt.value.copy(view.hands.muzzle).applyMatrix4(view.camera.matrixWorld)
      let n = 0
      for (let i = list.length - 1; i >= 0; i--) {
        const q = list[i]
        q.t += dt
        if (q.t >= q.life) {
          list.splice(i, 1)
          continue
        }
        const k = exp(-q.drag * dt)
        q.vx *= k
        q.vz *= k
        q.vy = q.vy * k - q.fall * dt
        q.x += q.vx * dt
        q.y += q.vy * dt
        q.z += q.vz * dt
        q.a += q.w * dt
        if (q.y < 0.005 && q.fall > 1) {
          if (q.lands) lay(q.x, 0, q.z, 0, 1, 0, some(0.02, 0.05), 6 + floor(random() * 2))
          if (q.kind === 1) {
            list.splice(i, 1)
            continue
          }
          q.y = 0.005
          q.vy = abs(q.vy) * 0.25
          q.vx *= 0.5
          q.vz *= 0.5
          q.w *= 0.5
        }
        const f = q.t / q.life
        const fade = q.kind === 0 ? min(1, q.t * 14) * (1 - f) ** 1.4 : 1 - f ** 4
        place.setXYZW(n, q.x, q.y, q.z, q.size + q.grow * (1 - exp(-q.t * 2.2)))
        tone.setXYZW(n, q.colour[0], q.colour[1], q.colour[2], q.hot ? 0 : q.alpha * fade)
        // Drops and sparks lie along their way as the eye sees it.
        let turn = q.a,
          long = q.long
        if (q.kind === 1 || q.kind === 2) {
          n3.set(q.vx, q.vy, q.vz).transformDirection(view.camera.matrixWorldInverse)
          turn = Math.atan2(n3.y, n3.x)
          long = 1 / (1 + min(q.kind === 2 ? 9 : 2.4, hypot(q.vx, q.vy, q.vz) * 0.7))
          place.setW(n, (q.size * (q.hot ? 1 - f : 1)) / long)
        } else if (q.kind === 3) long = q.long
        shape.setXYZW(n, q.kind, turn, q.hot ? 1 : 0, long)
        n++
      }
      air.instanceCount = n
      mist.visible = n > 0
      if (n) place.needsUpdate = tone.needsUpdate = shape.needsUpdate = true
      for (let i = wet.length - 1; i >= 0; i--) {
        const q = wet[i]
        q.t += dt
        if (at - q.n > STAY - 2 || q.t > 34) {
          if (q.t > 34) which.setZ(q.i, 0)
          wet.splice(i, 1)
        } else which.setZ(q.i, q.alpha * min(1, (34 - q.t) / 22))
        which.needsUpdate = true
      }
      // What runs out of the fallen.
      for (let i = pools.length - 1; i >= 0; i--) {
        const q = pools[i]
        q.t += dt
        if (q.t < 1.3) continue
        if (q.i < 0) {
          const p = view.dead.where(q.id)
          if (!p || p.y > 0.75) {
            pools.splice(i, 1)
            continue
          }
          q.x = p.x
          q.z = p.z
          q.size = some(0.34, 0.62)
          q.i = lay(q.x, 0, q.z, 0, 1, 0, 0.05, 6 + floor(random() * 2))
          q.k = at
        }
        // Somebody else has that place by now.
        if (at - q.k > STAY - 12 || q.t > 14) {
          pools.splice(i, 1)
          continue
        }
        wall.getMatrixAt(q.i, m4)
        m4.decompose(s3, q4, u3)
        const size = q.size * (1 - exp(-(q.t - 1.2) * 0.35))
        m4.compose(s3, q4, u3.set(size, size, 1))
        wall.setMatrixAt(q.i, m4)
        wall.instanceMatrix.needsUpdate = true
      }
    },
    clear() {
      list.length = pools.length = wet.length = 0
      at = 0
      wall.count = 0
    },
  }
  return fx
}
