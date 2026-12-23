import * as T from 'three'
import { B, Fall, Pose, V, makeRig, pieces } from './body.js'
import { fetched, parse, picture } from './house.js'
import { shared, treat } from './look.js'
import { kinds, lying, part, rising } from './sim.js'
import { holes, props, roomAt, ways } from './plan.js'
import { bearing, distance, nineOf, wrap } from './senses.js'

// The dead as you see them. The rules say where somebody is and what they are
// about; everything they do with their arms, their neck and their mouth is here.
const { PI, abs, atan2, cos, exp, floor, hypot, max, min, sin } = Math
const clamp = (v, a, b) => max(a, min(b, v))
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const up = V(0, 1, 0)
const a3 = V(), b3 = V(), c3 = V(), d3 = V(), e3 = V(), f3 = V(), g3 = V(), qa = new T.Quaternion(), qb = new T.Quaternion(), eu = new T.Euler(), m4 = new T.Matrix4()
// Something between -1 and 1 that wanders.
const drift = (t, k) => sin(t * 1.7 + k * 12.9) * 0.5 + sin(t * 3.1 + k * 78.2) * 0.3 + sin(t * 7.7 + k * 37.7) * 0.2
const hash = (n) => {
  const v = sin(n * 127.1 + 11.7) * 43758.5453
  return v - floor(v)
}

export const looks = ['patient', 'volunteer', 'orderly', 'runner', 'dodger', 'crawler', 'stoker', 'matron']
const lookOf = (u) => (u.kind === 'walker' ? ['patient', 'patient', 'volunteer', 'orderly'][u.look] : u.kind)
// Eighty-one of them walked in. Nobody but nine himself is nine.
const numberOf = (look, seed) => {
  if (look === 'nine') return 9
  if (look !== 'patient') return 0
  const n = 1 + floor(hash(seed + 3) * 81)
  return n === 9 ? 19 : n
}
// How they walk. `arms`: borrowed from another recording.
const gaits = {
  walker: [{ walk: 'lurch' }, { walk: 'drag' }, { walk: 'shuffle', arms: 'drag' }, { walk: 'hurt', arms: 'lurch' }, { walk: 'mummy', arms: 'lurch' }, { walk: 'drag', arms: 'lurch' }],
  runner: [{ walk: 'sprint' }, { walk: 'run' }],
  dodger: [{ walk: 'jog', arms: 'stalk', slow: 'stalk' }],
  stoker: [{ walk: 'heavy' }],
  matron: [{ walk: 'glide', arms: 'drag' }],
  crawler: [{ walk: 'sneak' }],
  nine: [{ walk: 'glide' }],
}
const WOUNDS = 8,
  SIDE = 12

const wounds = /* glsl */ `
varying vec3 vRest; varying float vEye;
uniform highp sampler2D boneTexture;
uniform sampler2D uDigits;
float gore, deep;
// Stencilled on every gown: small over the heart, large on the back.
float stamped() {
  float n = texelFetch(boneTexture, ivec2(8, 8), 0).x;
  bool rear = vRest.z > 0.0;
  float tall = rear ? 0.2 : 0.06, two = step(9.5, n);
  vec2 p = (rear ? vec2(vRest.x, vRest.y - 1.29) : vec2(-vRest.x - 0.085, vRest.y - 1.3)) / tall, e = fwidth(vRest.xy);
  float x = p.x / 0.68 + 0.5 * (1.0 + two), k = floor(x), size = log2(max(1.0, max(e.x, e.y) / tall * 96.0));
  if (n < 0.5 || x < 0.0 || x >= 1.0 + two || abs(p.y) > 0.5) return 0.0;
  float digit = two > 0.5 && k < 0.5 ? floor(n * 0.1) : mod(n, 10.0);
  return textureLod(uDigits, vec2((digit + fract(x)) * 0.1, 0.5 + p.y), size).r * smoothstep(0.2, 0.5, texture2D(uNoise, vRest.xy * 6.0 + vRest.z).g);
}
void bleed() {
  gore = 0.0; deep = 0.0;
  float ragged = texture2D(uNoise, vRest.xy * 2.3 + vRest.zx * 1.7).r - 0.5 + 0.5 * (texture2D(uNoise, vRest.yz * 7.0 + vRest.x).g - 0.5);
  for (int i = 0; i < ${WOUNDS}; i++) {
    vec4 w = texelFetch(boneTexture, ivec2(i, 8), 0);
    if (w.w <= 0.0) continue;
    vec3 d = (vRest - w.xyz) / w.w;
    // It runs down.
    if (d.y < 0.0) d.y *= 0.42;
    float r = length(d) + ragged * 0.75;
    gore = max(gore, 1.0 - smoothstep(0.5, 1.0, r));
    deep = max(deep, 1.0 - smoothstep(0.12, 0.3, length((vRest - w.xyz) / w.w)));
  }
}
`

// The figures of the numbers, cut from tin.
async function digits() {
  await document.fonts?.load?.('800 80px Besley').catch(() => {})
  const c = document.createElement('canvas')
  c.width = 640
  c.height = 96
  const x = c.getContext('2d')
  x.fillRect(0, 0, 640, 96)
  x.fillStyle = '#fff'
  x.font = '800 104px Besley, serif'
  x.textAlign = 'center'
  x.textBaseline = 'alphabetic'
  for (let i = 0; i < 10; i++) x.fillText(i, i * 64 + 32, 85, 60)
  x.fillStyle = '#000'
  for (const i of [0, 4, 6, 8, 9]) x.fillRect(i * 64 + 30, 0, 4, 96)
  const t = new T.CanvasTexture(c)
  t.anisotropy = 4
  return t
}

export async function loadDead(progress = () => {}, name = 'dead', list = looks) {
  shared.uDigits ??= { value: await digits() }
  const { head, at, data } = parse(await fetched(name + '.bin'))
  progress(0.3)
  const v = head.vertices,
    raw = new Int16Array(data, at + head.position, v * 4),
    eye = new Uint8Array(v)
  for (let i = 0; i < v; i++) eye[i] = max(0, raw[i * 4 + 3]) >> 7
  const attributes = {
    position: new T.BufferAttribute(raw, 4),
    normal: new T.BufferAttribute(new Int8Array(data, at + head.normal, v * 4), 4, true),
    uv: new T.BufferAttribute(new Uint16Array(data, at + head.uv, v * 2), 2, true),
    skinIndex: new T.BufferAttribute(new Uint8Array(data, at + head.joints, v * 4), 4),
    skinWeight: new T.BufferAttribute(new Uint8Array(data, at + head.weights, v * 4), 4, true),
    eye: new T.BufferAttribute(eye, 1, true),
  }
  const index = new T.BufferAttribute(new Uint16Array(data, at + head.index, head.indices), 1)
  const tracks = head.tracks,
    motion = { hz: head.hz, tracks, other: tracks.map((n) => tracks.indexOf(/[LR]$/.test(n) ? n.slice(0, -1) + (n.endsWith('L') ? 'R' : 'L') : n)), clips: {} }
  for (const [k, c] of Object.entries(head.clips)) motion.clips[k] = { n: c.n, speed: c.speed, hips: new Int16Array(data, at + c.hips, c.n * 3), turns: new Int16Array(data, at + c.turns, c.n * tracks.length * 4) }
  const stock = {}
  let done = 0
  await Promise.all(
    list.map(async (look) => {
      const [map, normalMap] = await Promise.all([picture(`${name}-${look}.webp`, { colour: true, repeat: false }), picture(`${name}-${look}-n.jpg`, { repeat: false })])
      const k = head.kinds[look]
      const cloth = (more) => {
        const material = new T.MeshStandardMaterial({ map, normalMap, roughness: 1, alphaTest: 0.45, side: T.DoubleSide, ...more })
        material.normalScale.set(1.1, -1.1)
        material.shadowSide = T.DoubleSide
        return treat(material, {
        key: 'dead',
        extra: {
          vertexHead: 'attribute float eye;\nvarying vec3 vRest; varying float vEye;\n',
          vertex: (s) => s.replace('#include <begin_vertex>', `#include <begin_vertex>\nvRest = position * ${head.unit}; vEye = eye;`),
          head: wounds,
          fragment: (f) =>
            f
              .replace('#include <map_fragment>', '#include <map_fragment>\nbleed();\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.006, 0.005) * (1.0 - 0.8 * deep), gore * 0.94);\n// Linen that has been worn for a month, not washed for the lamp.\ndiffuseColor.rgb /= 1.0 + max(0.0, dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)) - 0.16) * 2.6;\ndiffuseColor.rgb *= 1.0 - 0.86 * stamped() * (1.0 - gore);')
              .replace('float roughnessFactor = roughness * pack.z;', 'float roughnessFactor = mix(roughness * pack.z, 0.16, gore);')
              // An arm throws no black hole on the chest behind it.
              .replace('#include <lights_fragment_begin>', T.ShaderChunk.lights_fragment_begin.replace('spotLightShadow.shadowIntensity', '0.88')),
          // What a lamp finds at the back of an eye.
          finish: 'outgoingLight += vEye * vec3(0.85, 1.0, 0.8) * dot(reflectedLight.directDiffuse, vec3(0.5)) * 5.0 * pow(max(0.0, dot(normal, normalize(vViewPosition))), 2.0);',
        },
        })
      }
      const geometry = (first, n) => {
        const g = new T.BufferGeometry()
        for (const n in attributes) g.setAttribute(n, attributes[n])
        g.setIndex(index)
        g.setDrawRange(first, n)
        return g
      }
      stock[look] = { rig: makeRig(k, head, tracks), material: cloth(look === 'comrade' ? { color: new T.Color(0.2, 0.25, 0.33) } : {}), body: geometry(k.first, k.count), low: k.low, full: [k.first, k.count], pieces: Object.fromEntries(Object.entries(k.pieces).map(([n, [a, c]]) => [n, geometry(a, c)])) }
      // He keeps himself clean. Nobody knows where.
      if (look === 'patient') stock.nine = { ...stock.patient, material: cloth({ color: new T.Color(1.45, 1.6, 1.75) }) }
      progress(0.3 + (0.7 * ++done) / list.length)
    }),
  )
  return { stock, motion, unit: head.unit }
}

const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
function skin(geometry, material, unit, low = null, full = null) {
  const data = new Float32Array(SIDE * SIDE * 4),
    boneTexture = new T.DataTexture(data, SIDE, SIDE, T.RGBAFormat, T.FloatType)
  const mesh = new T.SkinnedMesh(geometry, material)
  mesh.skeleton = { boneTexture, update() {}, dispose() { boneTexture.dispose() } }
  mesh.bindMatrix.makeScale(unit, unit, unit)
  mesh.bindMatrixInverse.identity()
  mesh.updateMatrixWorld = () => {}
  mesh.boundingSphere = new T.Sphere(V(), 1.25)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.customDepthMaterial = depth
  if (low) {
    // Shadows are cut from a plainer copy.
    mesh.onBeforeShadow = (r, o, c, sc, g) => g.setDrawRange(...low)
    mesh.onAfterShadow = (r, o, c, sc, g) => g.setDrawRange(...full)
  }
  return { mesh, data, boneTexture }
}

export class Figure {
  constructor(look, lib) {
    const s = lib.stock[look]
    Object.assign(this, skin(s.body, s.material, lib.unit, s.low, s.full))
    this.look = look
    this.pose = new Pose(s.rig, lib.motion)
    this.clips = lib.motion.clips
    this.rig = s.rig
    this.jolt = V()
    this.jerk = V()
    this.reset(0)
  }
  reset(id, seed = hash(id)) {
    Object.assign(this, { id, seed, phase: seed * 9, state: '', t: 0, mix: 0, mixed: 1, tilt: 0, tilting: 0, next: 0, gape: 0, fall: null, fresh: false, wounds: 0, done: false, reach: [0, 0], tap: 0, lost: 0, knows: false })
    this.jolt.set(0, 0, 0)
    this.jerk.set(0, 0, 0)
    this.plant = null
    this.data.fill(0, 96 * 4)
    this.data[104 * 4] = numberOf(this.look, seed)
  }
  hurt(point, bone, r) {
    const o = (96 + (this.wounds++ % WOUNDS)) * 4
    this.pose.home(bone, point, a3)
    this.data[o] = a3.x
    this.data[o + 1] = a3.y
    this.data[o + 2] = a3.z
    this.data[o + 3] = r
  }
  push(dx, dz, k) {
    // Away from the shot: turn about the axis across it, in the body's space.
    a3.set(dz, 0, -dx).applyQuaternion(qa.copy(this.pose.turn).invert())
    this.jerk.addScaledVector(a3, k)
  }
  end() {
    this.pose.write(this.data, this.lost)
    this.boneTexture.needsUpdate = true
    this.mesh.boundingSphere.center.copy(this.pose.p[B.chest])
  }
}

export const facing = (yaw, out) => out.setFromAxisAngle(up, -yaw)
const gone = (u, n) => (u.gone & part[n]) !== 0

// --- what a body does -----------------------------------------------------------
function act(f, u, s, dt, eye) {
  const { pose: P, rig, seed } = f,
    k = kinds[u.kind]
  if (f.state !== u.state || f.low !== u.low) {
    // Anything new starts from the old.
    const soft = { attack: 0.09, dodge: 0.05, leap: 0.09, reel: 0.05, drop: 0.08, tear: 0.3, climb: 0.18, fall: 0.18, howl: 0.16, rise: 0.4, headless: 0.1 }[u.state] ?? 0.24
    if (f.fresh) {
      P.keep()
      f.mixed = 0
      f.mix = soft
    }
    f.state = u.state
    f.low = u.low
  }
  f.t += dt
  f.mixed = min(1, f.mixed + dt / (f.mix || 1))
  P.root.set(u.x, u.y, u.z)
  facing(u.yaw, P.turn)
  // You, in his own space.
  const you = c3.copy(eye).sub(P.root).applyQuaternion(qa.copy(P.turn).invert())
  const far = hypot(you.x, you.z)
  const crawl = u.kind === 'crawler' || (u.low && u.state !== 'fall' ? true : u.low && u.t > 0.12)
  const t = f.t + seed * 40

  if (crawl && !['drop', 'climb', 'dig', 'tear'].includes(u.state)) return scuttle(f, u, s, dt, you, far)

  const g = gaits[u.kind][floor(seed * 97) % gaits[u.kind].length],
    flip = floor(seed * 1931) % 2 === 1
  let look = 1,
    wild = 0,
    mouth = 0.25 + 0.25 * drift(t * 0.7, seed)
  const reach = [0, 0]
  const go = (name, speed = u.pace, arms = g.arms) => {
    const c = f.clips[name]
    f.phase += dt * clamp(speed / (c.speed * rig.leg), speed < 0.05 ? 0 : 0.35, 2.6)
    P.play(name, f.phase, smooth(0.02, 0.4, speed), '', flip)
    if (arms) P.play(arms, f.phase * 0.7 + seed * 3, smooth(0.02, 0.4, speed), 'arms', flip)
  }
  P.stand()
  // Nobody stands straight.
  P.lean('spine', -0.12 - 0.1 * seed, 0, 0.1 * (seed - 0.5) + 0.04 * drift(t * 0.5, seed + 1))
  P.lean('neck', -0.16, 0, 0.25 * (hash(seed * 77) - 0.5))

  switch (u.state) {
    case 'rise': {
      const q = clamp(u.t / rising, 0, 1)
      if (u.prone) P.play('push', 0.25 + q * 2.95)
      else P.play('up', 0.45 + q * 3.95)
      if (u.stand || u.slip) {
        // On a bed the hips stay on the mattress until the feet are down.
        const e = smooth(0.4, 0.72, q)
        P.hips.x *= e
        P.hips.z *= e
      }
      look = smooth(0.25, 0.6, q)
      mouth = 0.5
      break
    }
    case 'dig':
      go(g.walk)
      P.lean('spine', -0.35)
      break
    case 'tear': {
      const h = holes[u.hole]
      f.tap += dt
      P.lean('spine', -0.2 + 0.09 * sin(t * 9), 0.08 * sin(t * 7), 0)
      P.fk()
      for (const [i, sd] of [[0, 'L'], [1, 'R']]) {
        if (gone(u, 'arm' + sd)) continue
        // Hands on the boards, pulling and beating by turns.
        const beat = max(0, sin(t * 6.5 + i * 2.4 + seed * 9))
        a3.set(h.x - h.nx * (0.02 + 0.22 * beat), h.sill + 0.55 + 0.42 * drift(t * 0.9, i + seed) + 0.12 * beat, h.z - h.nz * (0.02 + 0.22 * beat))
        a3.x += h.nz * (i ? -0.24 : 0.24) + abs(h.nz) * drift(t * 0.6, i + 3) * 0.12
        a3.z += -h.nx * (i ? -0.24 : 0.24)
        toBody(P, a3)
        P.bend('arm' + sd, a3, 1, d3.set(i ? 0.7 : -0.7, -0.5, 0.4))
        P.palm(sd, e3.set(0, 0.5, -1), up, 0.8)
      }
      mouth = 0.6 + 0.4 * sin(t * 5)
      gaze(f, you, 0.7, 0.9)
      finish(f, u, dt, mouth, t)
      return
    }
    case 'climb': {
      const long = u.kind === 'crawler' ? 0.6 : u.kind === 'runner' ? 0.8 : 1.35,
        q = clamp(u.t / long, 0, 1)
      P.play(g.walk, f.phase, 1, '', flip)
      // Over the sill head first, then up from his hands.
      P.play('push', 0.55 + q * 2.6, smooth(0, 0.22, q))
      P.hips.y = max(P.hips.y, 0.32) + 0.14 * sin(PI * q)
      P.hips.z *= smooth(0.35, 1, q)
      look = 0.9
      mouth = 0.8
      break
    }
    case 'drop': {
      P.play('push', 1.35, 1)
      P.lean('pelvis', 0.5)
      P.hips.y = 0.42
      P.fk()
      for (const [i, sd] of [[-1, 'L'], [1, 'R']]) {
        P.bend('arm' + sd, a3.set(i * 0.42, 0.2, -0.75), 0.9)
        P.bend('leg' + sd, a3.set(i * 0.36, 0.05, 0.35), 0.8, d3.set(i, 0.6, -0.5))
      }
      mouth = 1
      gaze(f, you, 1, 1.4)
      finish(f, u, dt, mouth, t)
      return
    }
    case 'fall':
      // Down on all fours, then up again.
      P.play('push', 1.2 + clamp(u.t / 1.5, 0, 1) * 1.95)
      P.hips.z *= clamp(u.t / 1.5, 0, 1)
      look = 0.6
      break
    case 'howl': {
      const q = sin(PI * clamp(u.t / 0.75, 0, 1))
      P.lean('spine', 0.28 * q)
      P.lean('head', 0.45 * q)
      P.fk()
      for (const [i, sd] of [[-1, 'L'], [1, 'R']]) if (!gone(u, 'arm' + sd)) P.bend('arm' + sd, a3.set(i * (0.62 + 0.03 * sin(t * 40)), 1.12, -0.1), q, d3.set(i, -0.2, 0.6))
      mouth = 1.3
      look = 0.4
      wild = 0.05 * q
      break
    }
    case 'reel':
      go(g.walk, 0)
      P.lean('pelvis', 0.16)
      mouth = 0.9
      look = 0.4
      break
    case 'headless':
      go(g.walk, 0.7)
      P.lean('spine', 0.2 * sin(t * 5), 0.4 * sin(t * 3.1), 0.25 * sin(t * 4.2))
      P.fk()
      for (const [i, sd] of [[-1, 'L'], [1, 'R']]) if (!gone(u, 'arm' + sd)) P.bend('arm' + sd, a3.set(i * 0.3 + 0.25 * sin(t * 6 + i), 1.25 + 0.3 * sin(t * 7.3 + i * 2), -0.35), 0.8)
      look = 0
      break
    case 'dodge': {
      const q = clamp(u.t / 0.3, 0, 1),
        side = -(u.way ?? 1)
      go('jog', 2.6, 'stalk')
      const l = sin(PI * min(1, q * 1.15)) * 0.62
      P.lean('pelvis', -0.25, 0, l * side)
      P.lean('neck', 0, 0, -l * side * 0.8)
      P.hips.y -= 0.2 * sin(PI * q)
      P.hips.x += -side * 0.1
      look = 1
      break
    }
    case 'leap': {
      const q = clamp(u.t / 0.55, 0, 1)
      P.play('sprint', 0.18, 1, '', flip)
      P.lean('pelvis', -0.75 * sin(PI * clamp(q * 1.1, 0, 1)))
      reach[0] = reach[1] = 1
      mouth = 1
      break
    }
    case 'attack': {
      const w = u.wind || 0.3,
        back = smooth(0, w * 0.6, u.t) * (1 - smooth(w * 0.7, w, u.t)),
        hit = smooth(w * 0.68, w * 1.02, u.t) * (1 - smooth(w + k.rest * 0.35, w + k.rest, u.t))
      go(g.walk, max(u.pace, 0.06))
      P.lean('spine', 0.22 * back - 0.5 * hit, 0, 0)
      P.hips.z -= 0.24 * hit
      P.hips.y -= 0.06 * hit
      reach[0] = max(0.35, hit, back * 0.9)
      reach[1] = max(0.3, hit * 0.95, back)
      if (u.kind === 'stoker') reach[0] = reach[1] = max(hit, back)
      f.raise = back
      mouth = 0.5 + 0.9 * max(back, hit)
      break
    }
    case 'bang': {
      const w = ways[u.door],
        q = u.t / (u.kind === 'runner' ? 0.55 : 0.95),
        blow = exp(-u.t * 9)
      P.lean('spine', 0.12 - 0.35 * blow)
      P.hips.z -= 0.12 * blow
      P.fk()
      for (const [i, sd] of [[-1, 'L'], [1, 'R']]) {
        if (gone(u, 'arm' + sd)) continue
        const mine = (floor(f.tap) % 2 === 0) === (i < 0) || u.kind === 'stoker',
          lift = mine ? smooth(0.35, 0.9, q) : 0.25
        a3.set(w.x, 1.35 + 0.35 * lift + 0.12 * i * drift(t, 2), w.z)
        toBody(P, a3)
        a3.x = i * 0.2
        a3.z += 0.12 + 0.34 * lift
        P.bend('arm' + sd, a3, 1, d3.set(i * 0.8, -0.4, 0.5))
      }
      mouth = 0.7
      gaze(f, you, 0.5, 0.8)
      finish(f, u, dt, mouth, t)
      return
    }
    case 'charge': {
      const q = smooth(0, 0.5, u.t)
      go(u.t < 0.55 ? g.walk : 'run', u.t < 0.55 ? 0.1 : 4.2)
      P.lean('spine', -0.62 * q)
      P.lean('head', 0.25 * q)
      if (u.t < 0.55) P.hips.z += 0.12 * q
      look = 0.3
      break
    }
    case 'daze':
      P.lean('pelvis', -0.3, 0, 0.12 * sin(t * 2.2))
      P.lean('spine', -0.45 + 0.05 * sin(t * 6))
      P.hips.y -= 0.12
      look = 0
      break
    default: {
      if (u.kind === 'nine') {
        // He walks like somebody who knows the way in the dark.
        go('glide', u.pace)
        P.lean('spine', 0.1 * seed + 0.06)
        look = u.state === 'lead' && u.pace > 0.3 && far > 3.5 ? 0.12 : 1
        mouth = u.state === 'point' ? 0.5 : 0.1
        if (u.state === 'peer') P.lean('spine', -0.2, 0, 0.1)
        P.fk()
        // The arms only hang.
        for (const [i, sd] of [[-1, 'L'], [1, 'R']]) {
          const A = P.m[B['arm' + sd]],
            away = 0.05 * sin(f.phase * 4.2 + i) * min(1, u.pace)
          P.bend('arm' + sd, a3.set(A.x + i * 0.07, A.y - 0.54, A.z - 0.03 + away), 1, d3.set(i * 0.3, -0.2, 1))
          P.palm(sd, e3.set(i * 0.05, -1, -0.12), f3.set(i, 0, 0.2), 0.8)
        }
        if (u.state === 'point') {
          toBody(P, a3.set(u.aim.x, 1.4, u.aim.z))
          const sd = a3.x < 0 ? 'L' : 'R',
            A = P.m[B['arm' + sd]]
          a3.sub(A).setLength((rig.len[B.armL] + rig.len[B.foreL]) * 0.97).add(A)
          P.bend('arm' + sd, a3, 1, d3.set(sd === 'L' ? -0.6 : 0.6, -0.8, 0.3))
          P.palm(sd, e3.copy(a3).sub(A).normalize(), f3.set(0, 1, 0.1), 0.9)
        }
        break
      }
      // Hunting.
      if (u.kind === 'matron') {
        if (u.held || u.pace < 0.02) {
          // Caught in the light she does not move. Not a finger.
          if (!f.frozen) f.frozen = f.phase + 0.01
          P.play('glide', f.frozen, 0.8)
          P.play('drag', f.frozen, 0.6, 'arms')
          const near = 1 - smooth(1.5, 9, far)
          reach[0] = 0.25 + 0.75 * near
          reach[1] = near * 0.9
          f.stiff = true
          mouth = 0.3 + near
        } else {
          f.frozen = 0
          f.stiff = false
          go('glide', u.pace)
          reach[0] = reach[1] = 1 - smooth(1.5, 6, far)
        }
        break
      }
      if (u.kind === 'dodger' && u.pace < 1.4) go('stalk')
      else go(g.walk)
      if (u.kind === 'runner') {
        P.lean('spine', -0.3)
        P.lean('chest', 0, 0.16 * sin(f.phase * 9), 0)
        wild = 0.04
        mouth = 0.8 + 0.3 * sin(t * 6)
        const r = 1 - smooth(2.2, 6, far)
        reach[0] = r * (0.75 + 0.25 * drift(t * 2, seed))
        reach[1] = r * (0.75 + 0.25 * drift(t * 2, seed + 5))
      } else if (u.kind === 'dodger') {
        P.lean('spine', -0.24)
        const r = 1 - smooth(1.4, 3.2, far)
        reach[0] = reach[1] = r
      } else if (u.kind === 'stoker') {
        P.lean('spine', -0.14)
      } else {
        // The arms come up when they know you are there.
        const r = 1 - smooth(1.8, 5.5, far)
        reach[0] = r * clamp(0.75 + 0.5 * drift(t * 0.8, seed), 0, 1)
        reach[1] = r * clamp(0.65 + 0.6 * drift(t * 0.7, seed + 7), 0, 1)
      }
    }
  }
  P.fk()
  gaze(f, you, look, u.kind === 'dodger' ? 1.3 : 0.95, wild)
  // Arms.
  for (const [i, sd] of [[0, 'L'], [1, 'R']]) {
    const slow = u.state === 'attack' ? 30 : 5
    f.reach[i] += (reach[i] - f.reach[i]) * (1 - exp(-dt * slow))
    const r = f.stiff ? reach[i] : f.reach[i]
    if (r < 0.02 || gone(u, 'arm' + sd)) continue
    const w = i ? 1 : -1,
      A = P.m[B['arm' + sd]],
      long = (rig.len[B.armL] + rig.len[B.foreL]) * 0.94
    a3.copy(you)
    a3.y -= 0.2
    a3.x += w * 0.1
    a3.sub(A)
    const d = a3.length()
    a3.setLength(min(d - 0.12, long * (u.state === 'attack' ? 1 : 0.86 + 0.1 * drift(t * 1.3, seed + w))))
    if (!f.stiff) a3.add(b3.set(w * 0.05 + 0.07 * drift(t * 1.4, seed + w), 0.07 * drift(t * 1.7, seed + 2 + w), 0))
    if (u.state === 'attack' && f.raise > 0) a3.lerp(b3.set(w * 0.32, 0.42, 0.02), f.raise)
    a3.add(A)
    P.bend('arm' + sd, a3, r, d3.set(w * 0.75, -0.8, 0.25))
    P.palm(sd, e3.copy(a3).sub(P.m[B['fore' + sd]]).normalize().addScaledVector(up, 0.25), f3.set(w * 0.35, 1, 0.1).normalize(), r * 0.85)
  }
  finish(f, u, dt, mouth, t)
}
const toBody = (P, v) => v.sub(P.root).applyQuaternion(qa.copy(P.turn).invert())

// Eyes on you, as far as a neck goes. Some a little further.
function gaze(f, you, weight, limit, wild = 0) {
  const P = f.pose
  const face = d3.copy(e3.set(0, 0, -1)).applyQuaternion(P.l[B.head]),
    to = e3.copy(you).sub(P.m[B.head]).normalize()
  qa.setFromUnitVectors(face, to)
  const angle = 2 * Math.acos(min(1, abs(qa.w)))
  const k = weight * min(1, limit / max(0.001, angle))
  qb.identity().slerp(qa, k * 0.4)
  P.swing('neck', qb)
  P.swing('head', qb.identity().slerp(qa, k * 0.6))
  if (wild) P.lean('head', wild * sin(f.t * 47), wild * sin(f.t * 53), wild * sin(f.t * 41))
  P.fk(B.neck)
}
function finish(f, u, dt, mouth, t) {
  const P = f.pose
  // Now and then the head snaps over.
  if (!f.stiff) {
    f.next -= dt
    if (f.next <= 0) {
      f.next = 0.6 + 3.2 * Math.random() ** 2
      f.tilting = (Math.random() - 0.5) * (u.kind === 'walker' ? 0.9 : u.kind === 'matron' ? 1.3 : 0.55)
    }
    f.tilt += (f.tilting - f.tilt) * (1 - exp(-dt * 16))
    f.gape += (mouth - f.gape) * (1 - exp(-dt * 12))
  }
  qa.setFromAxisAngle(d3.set(0, 0, -1).applyQuaternion(P.l[B.head]), f.tilt)
  P.swing('head', qa)
  P.l[B.jaw].multiply(qa.setFromAxisAngle(d3.set(1, 0, 0), 0.24 - 0.42 * clamp(f.gape, 0, 1.4)))
  if (f.mixed < 1) P.ease((1 - f.mixed) ** 2)
  knock(f, dt)
  P.fk()
  P.settle()
  f.fresh = true
  void t
}
// What a hit does to somebody who does not fall.
export function knock(f, dt) {
  const { jolt, jerk, pose: P } = f
  if (jolt.lengthSq() + jerk.lengthSq() < 1e-6) return
  for (let n = 0; n < 2; n++) {
    const h = min(dt, 0.04) / 2
    jerk.addScaledVector(jolt, -190 * h).multiplyScalar(exp(-13 * h))
    jolt.addScaledVector(jerk, h)
  }
  const a = jolt.length()
  if (a > 0.9) jolt.setLength(0.9)
  if (a < 1e-4) return
  P.swing('spine', qa.setFromAxisAngle(d3.copy(jolt).normalize(), min(a, 0.9)))
  P.swing('head', qa.setFromAxisAngle(d3, -min(a, 0.9) * 0.55))
}

// --- on all fours ------------------------------------------------------------
const corners = [['armL', -1, 1], ['armR', 1, 0], ['legL', -1, 0], ['legR', 1, 1]]
function scuttle(f, u, s, dt, you, far) {
  const { pose: P, rig, seed } = f
  const own = u.kind === 'crawler',
    t = f.t + seed * 40
  const room = roomAt(u.x, u.z),
    H = room?.h ?? 3
  // Floor and ceiling are the same to it. In between it turns over.
  const h = own ? smooth(0, 1, u.high) : 0
  P.root.set(u.x, u.y + h * H, u.z)
  if (h > 0) {
    // About its own length, so that it leaves with the head first.
    qa.setFromAxisAngle(d3.set(0, 0, -1), PI * h)
    P.turn.multiply(qa)
    P.root.y -= 0.32 * sin(PI * h)
  }
  toBody(P, you.copy(f.eye))
  const leap = u.state === 'leap' ? sin(PI * clamp(u.t / 0.5, 0, 1)) : 0,
    hit = u.state === 'attack' ? smooth(0, u.wind || 0.2, u.t) * (1 - smooth(0.35, 0.8, u.t)) : 0
  const wag = sin(f.phase * PI)
  const tall = own ? 0.33 + 0.04 * sin(t * 2.3) + 0.12 * hit : 0.13
  for (const q of P.l) q.identity()
  // Belly down.
  P.hips.set(own ? 0.03 * wag : 0.05 * wag, tall, own ? 0.24 : 0.3)
  P.lean('pelvis', -PI / 2 + (own ? 0.12 : 0.02) + 0.5 * leap + 0.35 * hit, 0, 0)
  P.swing('pelvis', qa.setFromAxisAngle(up, (own ? 0.16 : 0.1) * wag))
  P.swing('spine', qa.setFromAxisAngle(up, (own ? -0.3 : -0.24) * wag))
  P.lean('spine', own ? 0.1 : 0.16, 0, 0)
  P.lean('chest', own ? 0.1 : 0.14, 0, 0)
  P.fk()
  const lean = own && !leap
  // The head bends back until it sees you, whichever way up it is.
  P.lean('neck', 0.5)
  P.lean('head', 0.55)
  P.fk(B.neck)
  gaze(f, you, 1, 1.25, u.state === 'attack' || leap ? 0.06 : 0)

  // Hands and feet stay where they were put until the body has gone past.
  f.plant ??= corners.map(() => ({ at: V(), from: V(), to: V(), t: 1, set: false }))
  const speed = max(u.pace, u.low ? 0.25 : 0.4),
    reachOf = own ? 0.52 : 0.66
  let air = 0
  for (const q of f.plant) if (q.t < 1) air++
  const legs = own ? 4 : 2
  for (let i = 0; i < legs; i++) {
    const [limb, side, pair] = corners[i],
      q = f.plant[i]
    if (gone(u, limb)) continue
    const arm = i < 2
    const home = arm ? a3.set(side * (own ? 0.36 : 0.26), 0, own ? -0.62 : -0.62) : a3.set(side * 0.4, 0, own ? 0.42 : 0.5)
    // Where it wants to be, ahead of the way it goes.
    home.z -= clamp(speed * 0.1, 0, 0.26)
    home.applyQuaternion(P.turn).add(P.root)
    const miss = q.set ? hypot(q.at.x - home.x, q.at.z - home.z) + abs(q.at.y - home.y) * 2 : 9
    if (miss > 1.4 || !q.set) {
      q.at.copy(home)
      q.set = true
      q.t = 1
    } else if (q.t >= 1 && miss > reachOf * (0.42 + 0.12 * hash(seed * 31 + i)) && (air < 2 || miss > reachOf) && f.turnOf !== 1 - pair) {
      q.t = 0
      q.from.copy(q.at)
      air++
      f.turnOf = pair
      f.phase += 0.5
    }
    if (q.t < 1) {
      q.t = min(1, q.t + dt / (own ? clamp(0.26 / speed, 0.07, 0.2) : 0.42))
      const e = q.t * q.t * (3 - 2 * q.t)
      q.at.copy(q.from).lerp(b3.copy(home).addScaledVector(b3.copy(home).sub(q.from), 0.35), e)
      q.at.addScaledVector(b3.set(0, 1, 0).applyQuaternion(P.turn), sin(PI * q.t) * (own ? 0.13 : 0.1))
      if (q.t >= 1) f.turnOf = -1
    }
    const to = toBody(P, b3.copy(q.at))
    to.y = max(to.y, 0) + (arm ? 0.05 : 0.07)
    if (leap) to.lerp(arm ? g3.set(side * 0.24, 0.5, -1.05) : g3.set(side * 0.3, 0.12, 1.05), leap)
    if (hit && arm && (side > 0 || hit > 0.5)) to.lerp(g3.copy(you).multiplyScalar(0.7).add(f3.set(side * 0.15, 0, 0)), hit)
    P.bend(limb, to, 1, arm ? d3.set(side * (own ? 0.8 : 1), own ? 0.9 : 0.5, own ? 0.5 : 0.35) : d3.set(side * 0.9, 1, -0.5))
    if (arm) P.palm(limb.at(-1), e3.set(side * 0.35, -0.12, -1), up, leap ? 0.2 : 0.95)
    else P.foot(limb.at(-1), e3.set(side * 0.5, -0.45, -1), up, leap ? 0 : 0.8)
  }
  if (!own) {
    // The legs come along, or what there is of them.
    for (const [i, sd] of [[-1, 'L'], [1, 'R']]) {
      P.bend('leg' + sd, a3.set(i * (0.14 + 0.05 * wag * i), 0.07, 1.05 - 0.1 * max(0, wag * i)), 1, d3.set(i * 0.6, 0.15, -1))
      P.foot(sd, e3.set(i * 0.6, -0.5, 1), f3.set(0, -1, 0.4), 0.8)
    }
  }
  void lean
  void far
  finish(f, u, dt, 0.7 + 0.5 * sin(t * 5) + hit, t)
}

// --- lying ---------------------------------------------------------------------
// On the back or on the face, limbs where they fell. The middle of the body is
// at the root.
function lie(f, seed, prone, bed, you = null) {
  const { pose: P } = f
  const r = (k) => hash(seed * 13.7 + k) - 0.5
  for (const q of P.l) q.identity()
  P.hips.set(0, prone ? 0.115 : 0.105, prone ? 0.06 : -0.02)
  P.lean('pelvis', prone ? -PI / 2 : PI / 2, 0, 0)
  if (bed) {
    // Laid out by somebody, once.
    P.lean('spine', -0.05, 0.06 * r(1), 0)
    P.lean('head', -0.12, 0, 0)
    P.swing('head', qa.setFromAxisAngle(d3.set(0, 0, 1), 1.1 * r(2)))
  } else {
    P.swing('spine', qa.setFromAxisAngle(up, 0.5 * r(1)))
    P.swing('head', qa.setFromAxisAngle(d3.set(0, 0, 1), prone ? 1.2 * Math.sign(r(2)) : 1.3 * r(2)))
  }
  P.fk()
  const low = -P.hips.y
  void low
  for (const [i, sd] of [[-1, 'L'], [1, 'R']]) {
    // Lying on the back his left is on the other side of the picture.
    const w = prone ? i : i,
      k = i > 0 ? 10 : 20
    const back = prone ? -1 : 1
    const over = r(k) + 0.5
    if (bed) {
      if (over < 0.35) P.bend('arm' + sd, a3.set(w * 0.52, -0.22, 0.1), 1, d3.set(w, 0.1, 0.2))
      else if (over < 0.7) P.bend('arm' + sd, a3.set(w * 0.06, 0.24, 0.16), 1, d3.set(w, 0.2, 0.1))
      else P.bend('arm' + sd, a3.set(w * 0.27, 0.06, -0.08), 1, d3.set(w, 0.2, 0))
    } else {
      const a = 0.25 + 2.1 * over
      const A = P.m[B['arm' + sd]]
      P.bend('arm' + sd, a3.set(A.x + w * 0.5 * sin(a), 0.05, A.z + back * -0.5 * cos(a) * (prone ? -1 : 1)), 1, d3.set(w, 0.15, prone ? 0.3 : -0.3))
    }
    P.palm(sd, e3.copy(P.m[B['hand' + sd]]).sub(P.m[B['fore' + sd]]).normalize(), f3.set(0, prone ? 1 : over < 0.5 ? -1 : 1, 0), 0.8)
    const bent = bed ? 0 : max(0, r(k + 3)) * 0.8
    const z = prone ? 0.86 : -0.88
    P.bend('leg' + sd, a3.set(w * (0.13 + (bed ? 0.03 : 0.2 * (r(k + 4) + 0.5))), 0.06 + (bed ? 0.02 : 0), P.hips.z + z * (1 - bent * 0.35)), 1, d3.set(w * (0.3 + bent * 3), prone ? 0.02 : 1, 0))
    if (prone) P.foot(sd, e3.set(w * 0.4, -0.25, 1), f3.set(0, -1, 0.3), 0.9)
    else P.foot(sd, e3.set(w * 0.55, 1, -0.25), f3.set(0, 0.2, 1), 0.9)
  }
  if (you) {
    // Nobody saw him turn his head.
    gaze(f, you, 1, 1.35)
  }
  P.l[B.jaw].multiply(qa.setFromAxisAngle(d3.set(1, 0, 0), -0.12 * (r(5) + 0.5)))
  P.fk()
}
// Up from the pillow as far as the hips let him, and the face to you.
function sitUp(f, u, dt, eye) {
  const P = f.pose,
    b = props[u.prop],
    l = lying(b),
    q = smooth(0, 1, u.sits.q)
  P.root.set(b.x, l.y, b.z)
  facing(l.yaw, P.turn)
  const you = toBody(P, c3.copy(eye)).clone()
  lie(f, u.seed, false, true, you)
  P.keep()
  P.play('up', 0.45 + q * 1.15)
  P.hips.x = P.hips.z = 0
  P.ease((1 - smooth(0, 0.4, q)) ** 1.5)
  P.fk()
  gaze(f, you, smooth(0.25, 0.8, q), 1.5)
  P.l[B.jaw].multiply(qa.setFromAxisAngle(d3.set(1, 0, 0), 0.2 - 0.34 * smooth(0.5, 1, q)))
  P.fk()
  P.settle()
  f.end()
  void dt
}

// ---------------------------------------------------------------------------------
export async function createDead(renderer, progress) {
  const lib = await loadDead(progress)
  for (const l of looks) for (const t of [lib.stock[l].material.map, lib.stock[l].material.normalMap]) renderer.initTexture(t)
  const group = new T.Group()
  const spare = Object.fromEntries([...looks, 'nine'].map((l) => [l, []])),
    active = new Map(),
    still = new Map(),
    flying = []
  const take = (look, id, seed) => {
    const f = spare[look].pop() ?? new Figure(look, lib)
    if (!f.mesh.parent) group.add(f.mesh)
    f.reset(id, seed)
    f.lib = lib
    return f
  }
  const drop = (f) => {
    f.mesh.visible = false
    spare[f.look].push(f)
  }
  // Those who only lie there.
  const resting = props.filter((b) => b.dead || b.kind === 'body')
  const layOut = (f, x, y, z, yaw, seed, prone, bed, eye = null) => {
    f.pose.root.set(x, y, z)
    facing(yaw, f.pose.turn)
    lie(f, seed, prone, bed, eye && toBody(f.pose, c3.copy(eye)).clone())
    f.pose.settle()
    f.end()
  }

  const dead = {
    paints: Object.values(lib.stock).flatMap((q) => [q.material, q.body, ...Object.values(q.pieces)]),
    group, lib, active, still, flying,
    // Called with what the rules said happened since the last picture.
    hear(events, s) {
      for (const e of events) {
        const f = active.get(e.id)
        if (e.kind === 'flesh' && f?.fresh) {
          const n = e.part
          const b = B[{ head: 'head', chest: 'chest', armL: 'foreL', armR: 'foreR', legL: 'calfL', legR: 'calfR' }[n]]
          if (!e.plate) {
            if (e.y !== undefined) f.hurt(a3.set(e.px, e.y, e.pz), b, e.how === 'club' ? 0.075 : 0.06 + 0.05 * Math.random())
          }
          f.push(e.dx, e.dz, e.plate ? 2.2 : n === 'chest' ? 5 : n === 'head' ? 6 : 3)
          f.last = e
        }
        if (e.kind === 'limb' && f) tear(f, e, s)
      }
    },
    update(s, dt, eye, seen) {
      const now = new Set()
      for (const u of nineOf(s) ? [...s.dead, s.nine] : s.dead) {
        now.add(u.id)
        let f = active.get(u.id)
        if (!f) {
          f = take(lookOf(u), u.id, u.seed)
          active.set(u.id, f)
          const st = u.prop !== undefined && still.get(u.prop)
          if (st) {
            drop(st)
            still.delete(u.prop)
          }
        }
        const room = u.hole !== undefined ? holes[u.hole].room : roomAt(u.x, u.z)?.id
        const show = !room || seen.has(room)
        f.eye = eye
        // Doors away nobody needs to see him move, but he goes on.
        f.mesh.visible = show
        f.lost = u.gone
        if (!show && u.hp > 0) {
          f.fresh = false
          continue
        }
        if (u.state === 'sleep') {
          f.fresh = true
          if (u.sits) {
            sitUp(f, u, dt, eye)
            f.done = false
            continue
          }
          // Those who will get up have their face to you whenever you look.
          // They never move while you do.
          f.next -= dt
          const off = abs(wrap(bearing(s.p, u) - s.p.yaw)),
            turned = f.next <= 0 && off > 1.15 && distance(u, s.p) < 9 && s.time > 60
          if (f.done && !turned) continue
          const b = props[u.prop],
            l = lying(b)
          layOut(f, b.x, l.y, b.z, l.yaw, u.seed, l.prone, !!b.dead, turned || f.knows ? eye : null)
          f.knows ||= turned
          f.next = 0.5
          f.done = true
          continue
        }
        f.done = false
        if (u.hp <= 0) {
          if (!f.fall) {
            if (!f.fresh) {
              // He went down while nobody was looking.
              act(f, { ...u, state: 'hunt', hp: 1, y: 0 }, s, 0.016, eye)
              f.pose.settle()
            }
            const e = f.last
            a3.set(sin(u.yaw) * (u.pace ?? 0) * 0.6, 0, -cos(u.yaw) * (u.pace ?? 0) * 0.6)
            const hit = []
            if (e && (u.dx || u.dz)) {
              const h = e.how === 'club' ? 1.6 : 1
              if (e.part === 'head') hit.push(['top', e.dx * 5 * h, 0.8, e.dz * 5 * h], ['neck', e.dx * 1.6, 0, e.dz * 1.6])
              else if (e.part === 'chest') hit.push(['neck', e.dx * 3.2 * h, 0.5, e.dz * 3.2 * h], ['pelvis', e.dx * 1.6, 0, e.dz * 1.6], ['top', e.dx * 1.2, 0, e.dz * 1.2])
              else hit.push(['neck', e.dx * 1.6, 0, e.dz * 1.6])
            }
            hit.push(['pelvis', (hash(u.id) - 0.5) * 0.9, 0, (hash(u.id + 5) - 0.5) * 0.9], ['calfL', sin(u.yaw) * 0.7, 0, -cos(u.yaw) * 0.7], ['calfR', sin(u.yaw) * 0.5, 0, -cos(u.yaw) * 0.5])
            f.fall = new Fall(f.pose, dt || 1 / 60, a3, hit)
            if (u.t > 1) for (let i = 0; i < 150 && !f.fall.over; i++) f.fall.once(s.doors)
          }
          if (f.fall.over && f.rested) continue
          f.fall.step(dt, s.doors)
          f.rested = f.fall.over
          f.end()
          continue
        }
        f.fall = null
        f.rested = false
        act(f, u, s, min(dt, 0.05), eye)
        f.end()
      }
      for (const [id, f] of active)
        if (!now.has(id)) {
          drop(f)
          active.delete(id)
        }
      for (const b of resting) {
        const show = seen.has(b.room) && !s.dead.some((u) => u.prop === b.id) && !s.risen?.has(b.id)
        let f = still.get(b.id)
        if (show && !f) {
          const l = lying(b)
          f = take(b.dead ? 'patient' : ['volunteer', 'orderly', 'patient'][b.id % 3], b.id)
          still.set(b.id, f)
          layOut(f, b.x, l.y, b.z, l.yaw, b.id * 0.37, l.prone, !!b.dead)
        }
        if (f) f.mesh.visible = show
      }
      for (let i = flying.length - 1; i >= 0; i--) if (!fly(flying[i], dt)) flying.splice(i, 1)
    },
    clear() {
      for (const f of [...active.values(), ...still.values()]) drop(f)
      active.clear()
      still.clear()
      while (flying.length) fly(flying.pop(), 99)
    },
    // Where his hips came to rest.
    where(id) {
      const f = active.get(id)
      return f?.fresh ? f.pose.p[B.pelvis] : null
    },
    // Where the bullets look for him: the bones that were drawn last.
    anatomy(u) {
      const f = active.get(u.id)
      if (!f?.fresh || !f.mesh.visible) return null
      const p = f.pose.p,
        k = u.kind === 'stoker' ? 1.3 : 1,
        a = (n) => p[B[n]].toArray()
      const top = a3.copy(f.rig.ends.head).sub(f.rig.rest[B.head]).multiplyScalar(0.55).applyQuaternion(f.pose.q[B.head]).add(p[B.head])
      return [
        ['head', a('head'), top.toArray(), 0.115 * k], ['chest', a('pelvis'), a('neck'), 0.165 * k],
        ['armL', a('armL'), a('foreL'), 0.055 * k], ['armL', a('foreL'), a('gripL'), 0.05 * k], ['armR', a('armR'), a('foreR'), 0.055 * k], ['armR', a('foreR'), a('gripR'), 0.05 * k],
        ['legL', a('thighL'), a('calfL'), 0.085 * k], ['legL', a('calfL'), a('footL'), 0.065 * k], ['legR', a('thighR'), a('calfR'), 0.085 * k], ['legR', a('calfR'), a('footR'), 0.065 * k],
      ]
    },
  }
  // A piece comes off and goes its own way.
  function tear(f, e) {
    const names = pieces[e.part],
      b = B[names[0]]
    if (!f.fresh) return
    const g = lib.stock[f.look].pieces[e.part]
    if (!g.drawRange.count) return
    const { mesh, data, boneTexture } = skin(g, lib.stock[f.look].material, lib.unit)
    f.pose.write(f.data, 0)
    data.set(f.data)
    // Everything that is not the piece closes up at the cut.
    const p = f.pose.p[b]
    for (let c = 0; c < 24; c++)
      if (!names.some((n) => B[n] === c)) {
        data.fill(0, c * 16, c * 16 + 12)
        data[c * 16 + 12] = p.x
        data[c * 16 + 13] = p.y
        data[c * 16 + 14] = p.z
        data[c * 16 + 15] = 1
      }
    group.add(mesh)
    const k = e.how === 'club' ? 2 : 3.2
    flying.push({
      mesh, data, boneTexture, start: data.slice(0, 384), mid: p.clone().lerp(f.pose.p[B[names[1]]], 0.7), at: V(), v: V(e.dx * k + (Math.random() - 0.5) * 1.6, 1.4 + Math.random() * 1.8, e.dz * k + (Math.random() - 0.5) * 1.6),
      q: new T.Quaternion(), spin: V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(16), t: 0, r: e.part === 'head' ? 0.1 : 0.05, rest: false,
    })
    if (flying.length > 8) fly(flying[0], 99)
  }
  function fly(o, dt) {
    o.t += dt
    if (o.t > 40) {
      group.remove(o.mesh)
      o.boneTexture.dispose()
      return false
    }
    if (o.rest) return true
    const h = min(dt, 0.04)
    o.v.y -= 9.8 * h
    o.at.addScaledVector(o.v, h)
    if (o.mid.y + o.at.y < o.r) {
      o.at.y = o.r - o.mid.y
      o.v.set(o.v.x * 0.5, abs(o.v.y) * 0.25, o.v.z * 0.5)
      o.spin.multiplyScalar(0.4)
      if (o.v.length() < 0.35) o.rest = true
    }
    const w = o.spin.length()
    if (w > 0.01) o.q.premultiply(qa.setFromAxisAngle(d3.copy(o.spin).divideScalar(w), w * h))
    m4.makeRotationFromQuaternion(o.q)
    a3.copy(o.mid).applyQuaternion(o.q)
    m4.setPosition(o.mid.x + o.at.x - a3.x, o.mid.y + o.at.y - a3.y, o.mid.z + o.at.z - a3.z)
    const m = new T.Matrix4()
    for (let c = 0; c < 24; c++) m.fromArray(o.start, c * 16).premultiply(m4).toArray(o.data, c * 16)
    o.boneTexture.needsUpdate = true
    o.mesh.boundingSphere.center.copy(o.mid).add(o.at)
    return true
  }
  void eu
  void wrap
  void shared
  void c3
  return dead
}
