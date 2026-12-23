import * as T from 'three'
import { map, roomOf, rooms } from './plan.js'
import { shared } from './look.js'

// Light from outside, seen in the air: the moon down a well or through a roof
// without glass, and the morning on the day the road is open. A few thin sheets
// along the way the light goes; from the side they add up to a beam.
const { min } = Math

const vertex = `attribute vec2 way; attribute vec3 face; attribute float seed; varying vec2 vWay; varying vec3 vFace, vTo; varying float vSeed;
  void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWay = way; vFace = face; vSeed = seed; vTo = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }`
const fragment = `uniform sampler2D uNoise; uniform float uTime, uOn; uniform vec3 uColour; varying vec2 vWay; varying vec3 vFace, vTo; varying float vSeed;
  void main() {
    float l = length(vTo), side = 1.0 - abs(vWay.x);
    float streak = texture2D(uNoise, vec2(vWay.x * 0.19 + vSeed, vWay.y * 0.02 + uTime * 0.003)).r;
    float drift = texture2D(uNoise, vec2(vWay.x * 0.3 - uTime * 0.006, vWay.y * 0.35 + vSeed + uTime * 0.004)).g;
    float a = smoothstep(0.0, 0.45, side) * smoothstep(0.3, 0.75, streak) * (0.45 + 0.9 * drift) * smoothstep(0.0, 0.05, vWay.y) * (1.0 - vWay.y * vWay.y);
    a *= smoothstep(0.05, 0.5, abs(dot(vFace, vTo) / l)) * smoothstep(0.4, 2.2, l);
    gl_FragColor = vec4(uColour * (a * uOn), 1.0);
  }`

// An opening (its middle and its two half sides) and the way the light goes, as long as it goes.
function sheets(open) {
  const v = [], way = [], face = [], seed = [], idx = []
  for (const { c, a, b, d } of open)
    for (const [across, along] of [[a, b], [b, a]]) {
      const n = new T.Vector3().crossVectors(across, d).normalize()
      for (const k of [-0.6, 0, 0.6]) {
        const o = c.clone().addScaledVector(along, k), i = v.length / 3
        for (const [s, t] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
          v.push(...o.clone().addScaledVector(across, s).addScaledVector(d, t).toArray())
          way.push(s, t)
          face.push(n.x, n.y, n.z)
          seed.push(k * 0.37 + i * 0.071)
        }
        idx.push(i, i + 1, i + 2, i, i + 2, i + 3)
      }
    }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(v, 3))
  g.setAttribute('way', new T.Float32BufferAttribute(way, 2))
  g.setAttribute('face', new T.Float32BufferAttribute(face, 3))
  g.setAttribute('seed', new T.Float32BufferAttribute(seed, 1))
  g.setIndex(idx)
  return g
}

export function createShafts() {
  const group = new T.Group(),
    list = []
  const add = (room, open, colour, strong, day = false) => {
    const mesh = new T.Mesh(sheets(open), new T.ShaderMaterial({
      uniforms: { uNoise: shared.uNoise, uTime: shared.uTime, uOn: { value: 0 }, uColour: { value: new T.Color(...colour) } },
      transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, toneMapped: false, vertexShader: vertex, fragmentShader: fragment,
    }))
    mesh.renderOrder = 2
    group.add(mesh)
    list.push({ room, mesh, strong, day })
  }
  if (map.moon) {
    const m = new T.Vector3(map.moon[0], map.moon[1], map.moon[2]).normalize()
    for (const r of rooms) {
      const open = [...(r.sky ?? []), ...(r.open ? [r.open] : [])].map(([x0, x1, z0, z1]) => ({
        c: new T.Vector3((x0 + x1) / 2, r.h + 0.1, (z0 + z1) / 2), a: new T.Vector3((x1 - x0) / 2, 0, 0), b: new T.Vector3(0, 0, (z1 - z0) / 2), d: m.clone().multiplyScalar(-(r.h + 0.1) / m.y),
      }))
      if (open.length) add(r.id, open, [0.5, 0.66, 0.9], r.open ? 0.1 : 0.045)
    }
  }
  if (map.fall) {
    const q = map.shaft
    add(q.room, [{ c: new T.Vector3((q.x0 + q.x1) / 2, 1.55, q.z0 + 1.5), a: new T.Vector3(1.05, 0, 0), b: new T.Vector3(0, 1, 0), d: new T.Vector3(-0.07, -0.2, -1).multiplyScalar(min(8, roomOf[q.room].z1 - roomOf[q.room].z0)) }], [0.86, 0.9, 1], 0.24, true)
  }
  return {
    group,
    show(seen, day) {
      for (const q of list) {
        const on = q.day ? day : 1
        q.mesh.visible = seen.has(q.room) && on > 0.01
        q.mesh.material.uniforms.uOn.value = q.strong * on * (q.day ? 1 : 1 + 6 * shared.uGuns.value)
      }
    },
  }
}
