import * as T from 'three'
import { fetched, parse, picture } from './house.js'
import { treat } from './look.js'

// Furniture, doors and boards. Everything of one kind is drawn in one go;
// which of them are drawn depends on the rooms in sight.
const plain = { glass: { roughness: 0.13 }, plain: { roughness: 0.62 } }
export async function loadThings(surfaces, progress = () => {}) {
  const { head, at, data } = parse(await fetched('things.bin'))
  const names = new Set(Object.values(head.kinds).flatMap((k) => k.parts.map((p) => p.surf)))
  const [map, normalMap] = await Promise.all([
    picture('things.webp', { colour: true, repeat: false }),
    picture('things-n.jpg', { repeat: false }),
    ...[...names].filter((n) => !surfaces[n] && !plain[n] && n !== 'sheet').map(async (n) => {
      const [map, normalMap] = await Promise.all([picture(`s/${n}.webp`, { colour: true }), picture(`s/${n}-n.jpg`)])
      surfaces[n] = { map, normalMap }
    }),
  ])
  progress(1)
  surfaces.sheet = { map, normalMap }
  const v = head.vertices
  const attributes = {
    position: new T.BufferAttribute(new Int16Array(data, at + head.position, v * 4), 4),
    normal: new T.BufferAttribute(new Int8Array(data, at + head.normal, v * 4), 4, true),
    uv: new T.BufferAttribute(new Int16Array(data, at + head.uv, v * 2), 2),
    color: new T.BufferAttribute(new Uint8Array(data, at + head.tint, v * 4), 4, true),
  }
  const index = new T.BufferAttribute(new Uint32Array(data, at + head.index, head.indices), 1)
  const materials = {}
  const material = (surf, thin) =>
    (materials[surf + thin] ??= (() => {
      const bare = plain[surf]
      const m = new T.MeshStandardMaterial({ ...(bare ? bare : surfaces[surf]), ...(bare ? {} : { roughness: 1 }), vertexColors: true, side: thin ? T.DoubleSide : T.FrontSide })
      if (surf === 'steel' || surf === 'iron') m.metalness = 0.3
      m.shadowSide = T.DoubleSide
      return treat(m, {
        packed: !bare,
        key: (surf === 'sheet' ? 'sheet' : bare ? 'bare' : 'tile') + thin,
        extra: {
          vertex: (s) => (bare ? s : s.replace('#include <uv_vertex>', `vMapUv = uv / ${surf === 'sheet' ? '32000.0' : '1024.0'};\nvNormalMapUv = vMapUv;`)),
          fragment: (f) => f.replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor.rgb * 2.0;'),
        },
      })
    })())
  const group = new T.Group()
  const unit = new T.Matrix4()
  // One kind, as many of it as `max`.
  const stock = (kind, max, { shadow = true, tint = null } = {}) => {
    const k = head.kinds[kind]
    const matrix = new T.InstancedBufferAttribute(new Float32Array(max * 16), 16)
    matrix.setUsage(T.DynamicDrawUsage)
    const meshes = k.parts.map((p) => {
      const g = new T.BufferGeometry()
      for (const n in attributes) g.setAttribute(n, attributes[n])
      g.setIndex(index)
      g.setDrawRange(p.first, p.count)
      const m = new T.InstancedMesh(g, material(p.surf, p.thin), max)
      m.instanceMatrix = matrix
      if (tint) m.instanceColor = new T.InstancedBufferAttribute(Float32Array.from({ length: max * 3 }, (_, i) => tint((i / 3) | 0)[i % 3]), 3)
      m.count = 0
      m.frustumCulled = false
      m.castShadow = shadow && p.surf !== 'glass'
      m.receiveShadow = true
      group.add(m)
      return m
    })
    let n = 0
    return {
      kind, meshes, lo: k.lo, hi: k.hi, matrix,
      begin: () => (n = 0),
      add(m) {
        if (n >= max) return
        unit.makeScale(k.unit, k.unit, k.unit).premultiply(m)
        unit.toArray(matrix.array, n++ * 16)
      },
      end() {
        for (const m of meshes) {
          m.count = n
          m.visible = n > 0
        }
        matrix.needsUpdate = true
      },
    }
  }
  return { group, stock, place: head.place, kinds: head.kinds, materials }
}
