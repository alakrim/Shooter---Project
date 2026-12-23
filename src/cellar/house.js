import * as T from 'three'
import { each, map, rooms, thick, ways } from './plan.js'
import { shared, treat } from './look.js'

// The building as it is drawn: loading it, and knowing which rooms can be
// seen from where you stand.
const base = (import.meta.env?.BASE_URL ?? './') + 'cellar/'
// A phone with little memory gets every picture at half size.
export const lean = typeof navigator !== 'undefined' && (navigator.deviceMemory ?? 8) <= 4
export const fetched = async (name) => {
  const r = await fetch(base + name)
  if (!r.ok) throw new Error('Missing ' + name)
  return r.arrayBuffer()
}
export function parse(data) {
  const n = new DataView(data).getUint32(0, true)
  return { head: JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, n))), at: 4 + n, data }
}
export async function picture(name, { colour = false, repeat = true, half = lean, aniso = 4 } = {}) {
  const blob = new Blob([await fetched(name)])
  let bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: 'none' })
  if (half && bitmap.width > 256) {
    const small = await createImageBitmap(bitmap, { resizeWidth: bitmap.width / 2, resizeHeight: bitmap.height / 2, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    bitmap.close()
    bitmap = small
  }
  const t = new T.Texture(bitmap)
  t.flipY = false
  t.premultiplyAlpha = false
  t.colorSpace = colour ? T.SRGBColorSpace : T.NoColorSpace
  t.wrapS = t.wrapT = repeat ? T.RepeatWrapping : T.ClampToEdgeWrapping
  t.minFilter = T.LinearMipmapLinearFilter
  t.anisotropy = aniso
  t.needsUpdate = true
  // The pixels live on the card from here on.
  t.onUpdate = () => {
    bitmap.close()
    t.onUpdate = null
  }
  return t
}

// Paint, blood and damp only change what the wall already gives back, so they
// need no light of their own: twice the picture times what is there.
const written = (map) =>
  new T.ShaderMaterial({
    uniforms: { map: { value: map } },
    vertexShader: 'varying vec2 vAt; void main() { vAt = uv / 32000.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D map; varying vec2 vAt; void main() { vec4 t = texture2D(map, vAt); gl_FragColor = vec4(mix(vec3(0.5), t.rgb, t.a), 1.0); }',
    transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    blending: T.CustomBlending, blendSrc: T.DstColorFactor, blendDst: T.SrcColorFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
  })

const floors = new Set(['tiles', 'boards', 'square', 'flags', 'concrete'])
export async function loadHouse(progress = () => {}) {
  const own = map.id + '/'
  const { head, at, data } = parse(await fetched(own + 'house.bin'))
  progress(0.1)
  const names = [...new Set(head.meshes.map((m) => m.surf))].filter((n) => !['marks', 'sheets', 'pane'].includes(n))
  let done = 0
  const surfaces = {}
  const [light, marks, sheets] = await Promise.all([
    picture(own + 'light.webp', { repeat: false, half: false, aniso: 1 }),
    picture(own + 'marks.webp', { repeat: false }),
    picture(own + 'sheets.webp', { colour: true, repeat: false }),
    ...names.map(async (n) => {
      const [map, normalMap] = await Promise.all([picture(`s/${n}.webp`, { colour: true }), picture(`s/${n}-n.jpg`)])
      surfaces[n] = { map, normalMap }
      progress(0.1 + (0.8 * ++done) / names.length)
    }),
  ])
  shared.uLight.value = light
  const v = head.vertices
  const attributes = {
    position: new T.BufferAttribute(new Int16Array(data, at + head.position, v * 4), 4),
    normal: new T.BufferAttribute(new Int8Array(data, at + head.normal, v * 4), 4, true),
    uv: new T.BufferAttribute(new Int16Array(data, at + head.uv, v * 2), 2),
    light: new T.BufferAttribute(new Uint16Array(data, at + head.light, v * 2), 2, true),
  }
  const index = new T.BufferAttribute(new (head.wide ? Uint32Array : Uint16Array)(data, at + head.index, head.indices), 1)
  if (head.probes) {
    const [w, h, d] = head.probes.size
    const grid = (o) => {
      const t = new T.Data3DTexture(new Uint8Array(data, at + o, w * h * d * 4), w, h, d)
      t.minFilter = t.magFilter = T.LinearFilter
      t.needsUpdate = true
      return t
    }
    shared.uProbe.value = grid(head.probes.at)
    shared.uFrom.value = grid(head.probes.lamps)
    shared.uFire.value = grid(head.probes.flames)
    const [sx, sy, sz] = head.probes.step
    shared.uSpan.value.set(1 / (w * sx), 1 / (h * sy), 1 / (d * sz))
    shared.uOrigin.value.fromArray(head.probes.origin).sub(new T.Vector3(sx / 2, sy / 2, sz / 2))
  }
  // A burrow swallows the light: the further behind the wall, the darker.
  const deep = new Uint8Array(v).fill(255),
    places = attributes.position.array
  for (const m of head.meshes) {
    if (m.surf !== 'earth') continue
    const r = rooms.find((q) => q.id === m.room)
    if (!r) continue
    for (let i = m.first; i < m.first + m.count; i++) {
      const k = index.array[i],
        x = places[k * 4] / 1000 + m.from[0],
        y = places[k * 4 + 1] / 1000,
        z = places[k * 4 + 2] / 1000 + m.from[2]
      const behind = Math.max(r.x0 - x, x - r.x1, r.z0 - z, z - r.z1, (y - r.h) * 1.6, 0) - 0.35
      deep[k] = 255 * Math.exp(-Math.max(0, behind) * 1.15)
    }
  }
  attributes.deep = new T.BufferAttribute(deep, 1, true)
  const group = new T.Group(),
    byRoom = Object.fromEntries([...rooms.map((r) => r.id), ...ways.map((w) => 'way:' + w.id)].map((id) => [id, new T.Group()])),
    materials = {}
  const material = (n) => {
    if (n === 'marks') return written(marks)
    // Painted over in the first year, scratched since.
    if (n === 'pane') return treat(new T.MeshStandardMaterial({ color: 0x0b1013, roughness: 0.22, transparent: true, opacity: 0.86, side: T.DoubleSide }), { packed: false, key: n })
    if (n === 'sheets') return treat(new T.MeshStandardMaterial({ map: sheets, roughness: 0.92, alphaTest: 0.5 }), { wall: true, packed: false, key: n, extra: { vertex: (s) => s.replace('#include <uv_vertex>', 'vMapUv = uv / 32000.0;') } })
    const floor = floors.has(n)
    const m = new T.MeshStandardMaterial({ ...surfaces[n], roughness: 1, metalness: n === 'iron' || n === 'steel' ? 0.35 : 0 })
    m.normalScale.set(1.15, 1.15)
    return treat(m, { wall: true, floor, key: n === 'earth' ? 'earth' : 'house', extra: {
      ...(n === 'earth' ? { vertexHead: 'attribute float deep; varying float vDeep;\n', head: 'varying float vDeep;\n', finish: 'outgoingLight *= vDeep;' } : {}),
      vertex: (s) => s.replace('#include <uv_vertex>', 'vMapUv = uv / 1024.0;\nvNormalMapUv = vMapUv;' + (n === 'earth' ? 'vDeep = deep;' : '')),
    } })
  }
  for (const m of head.meshes) {
    const g = new T.BufferGeometry()
    for (const k in attributes) g.setAttribute(k, attributes[k])
    g.setIndex(index)
    g.setDrawRange(m.first, m.count)
    const mesh = new T.Mesh(g, (materials[m.surf] ??= material(m.surf)))
    mesh.position.fromArray(m.from)
    mesh.scale.setScalar(0.001)
    mesh.receiveShadow = true
    if (m.surf === 'marks') mesh.renderOrder = 1
    if (m.surf === 'pane') mesh.castShadow = false
    // Known from the file. The corners are shared by the whole building.
    const ball = new T.Box3(new T.Vector3(...m.lo), new T.Vector3(...m.hi)).getBoundingSphere(new T.Sphere())
    ball.center.sub(mesh.position).multiplyScalar(1000)
    ball.radius = ball.radius * 1000 + 50
    g.boundingSphere = ball
    byRoom[m.room].add(mesh)
  }
  group.add(...Object.values(byRoom))
  group.updateMatrixWorld(true)
  return { group, byRoom, materials, surfaces, attributes }
}

// --- which rooms can be seen ---------------------------------------------------
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
// `out.from` and `out.to`: between which angles each of them is seen.
const out = Object.assign(new Set(), { from: {}, to: {} })
let through
each(() => (through = Object.fromEntries(rooms.map((r) => [r.id, ways.map((w, k) => [w, k]).filter(([w]) => w.a === r.id || w.b === r.id)]))))
export function visible(x, z, yaw, half, doors) {
  out.clear()
  // In a doorway you stand in both rooms.
  const here = rooms.filter((r) => x > r.x0 - thick && x < r.x1 + thick && z > r.z0 - thick && z < r.z1 + thick)
  const walk = (room, a0, a1, came, depth) => {
    out.from[room] = out.has(room) ? Math.min(out.from[room], a0) : a0
    out.to[room] = out.has(room) ? Math.max(out.to[room], a1) : a1
    out.add(room)
    if (depth > 7) return
    for (const [w, k] of through[room]) {
      if (k === came) continue
      const d = doors[k]
      if (!(d.open || d.broken || d.swing > 0.01 || w.kind === 'gate' || w.kind === 'heap')) continue
      let lo = 9,
        hi = -9
      const dx = Math.max(w.x0 - x, 0, x - w.x1),
        dz = Math.max(w.z0 - z, 0, z - w.z1)
      if (dx * dx + dz * dz < 0.5) {
        lo = a0
        hi = a1
      } else {
        for (const [cx, cz] of [[w.x0, w.z0], [w.x1, w.z0], [w.x0, w.z1], [w.x1, w.z1]]) {
          const a = wrap(Math.atan2(cx - x, z - cz) - yaw)
          lo = Math.min(lo, a)
          hi = Math.max(hi, a)
        }
        // Behind you.
        if (hi - lo > Math.PI) continue
        lo = Math.max(lo, a0)
        hi = Math.min(hi, a1)
      }
      if (hi - lo < 0.002) continue
      walk(w.a === room ? w.b : w.a, lo, hi, k, depth + 1)
    }
  }
  for (const r of here) walk(r.id, -half, half, -1, 0)
  return out
}
