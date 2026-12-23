import './shadows.js'
import * as T from 'three'
import { craters, height, linkX, links, random, reserveLine } from './ground.js'
import { homePost, raidPost, reach, wire } from './bases.js'
import { cover, objectives } from './navigation.js'
import { landmark } from './landmarks.js'
import { Model } from './models.js'
import { Rig } from './skeleton.js'
import { casting } from './figures.js'

// The staff table: a plaster relief of Black Ridge, inked like a 1917 trench
// map, with painted tin soldiers standing on it. Straight north, seen from
// above. This file only draws; planner.js decides what everything means.
const halfX = 72,
  halfZ = 56,
  rise = 1.55
const land = (x, z) => height(Math.max(-halfX, Math.min(halfX, x)), Math.max(-halfZ, Math.min(halfZ, z))) * rise
const trench = (x) => 19 + Math.sin(x * 0.5)
const ink = { blue: '#1c4f9c', red: '#b5281c', sepia: '#5b4632' }

// Everything a cartographer would print on the plaster.
function print(sites = objectives) {
  const w = 2048,
    h = Math.round((w * halfZ) / halfX),
    canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d'),
    k = w / (2 * halfX)
  const X = (x) => (x + halfX) * k,
    Z = (z) => (z + halfZ) * k
  c.fillStyle = '#ece7da'
  c.fillRect(0, 0, w, h)
  const r = random(77)
  // Uneven plaster, thumbed at the edges.
  for (let i = 0; i < 500; i++) {
    const x = r() * w,
      y = r() * h,
      s = 30 + r() * 150
    const g = c.createRadialGradient(x, y, 0, x, y, s)
    const tone = r() < 0.55 ? '150,128,92' : '255,255,252'
    g.addColorStop(0, `rgba(${tone},.055)`)
    g.addColorStop(1, `rgba(${tone},0)`)
    c.fillStyle = g
    c.fillRect(x - s, y - s, s * 2, s * 2)
  }
  // A wash of colour behind each line: whose ground is whose.
  for (const [side, tone] of [
    [1, '40,98,178'],
    [-1, '190,52,38'],
  ]) {
    const g = c.createLinearGradient(0, Z(side * 23), 0, Z(side * 31))
    g.addColorStop(0, `rgba(${tone},0)`)
    g.addColorStop(1, `rgba(${tone},.17)`)
    c.fillStyle = g
    if (side > 0) c.fillRect(0, Z(23), w, h)
    else c.fillRect(0, 0, w, Z(-23))
  }
  c.lineCap = c.lineJoin = 'round'
  const line = (points, width, style, dash) => {
    c.beginPath()
    points.forEach(([x, z], i) => (i ? c.lineTo(X(x), Z(z)) : c.moveTo(X(x), Z(z))))
    c.strokeStyle = style
    c.lineWidth = width * k
    c.setLineDash((dash ?? []).map((d) => d * k))
    c.stroke()
    c.setLineDash([])
  }
  // Shell holes are hachured, deepest at the rim.
  for (const p of craters) {
    if (Math.abs(p.x) > halfX || Math.abs(p.z) > halfZ) continue
    c.strokeStyle = 'rgba(80,60,40,.42)'
    c.lineWidth = 0.11 * k
    c.beginPath()
    const n = Math.round(9 + p.r * 4)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + p.x,
        inner = p.r * (0.55 + 0.16 * Math.sin(i * 2.7))
      c.moveTo(X(p.x + Math.sin(a) * p.r * 0.93), Z(p.z + Math.cos(a) * p.r * 0.93))
      c.lineTo(X(p.x + Math.sin(a) * inner), Z(p.z + Math.cos(a) * inner))
    }
    c.stroke()
  }
  for (const side of [1, -1]) {
    const tone = side > 0 ? ink.blue : ink.red
    // Fire trench: a heavy line with a traverse every few metres.
    const front = []
    for (let x = -halfX; x <= halfX; x += 0.5) front.push([x, side * trench(x)])
    line(front, 0.62, tone)
    c.beginPath()
    for (let x = -halfX + 2; x < halfX; x += 3.2) {
      c.moveTo(X(x), Z(side * trench(x)))
      c.lineTo(X(x), Z(side * (trench(x) - 1.35)))
    }
    c.lineWidth = 0.42 * k
    c.strokeStyle = tone
    c.stroke()
    const second = []
    for (let x = -halfX; x <= halfX; x += 0.5) second.push([x, side * reserveLine(x * side)])
    line(second, 0.42, tone)
    for (const base of links) {
      const sap = []
      for (let d = 19.5; d < 50; d += 0.5) sap.push([side * linkX(base, d), side * d])
      line(sap, 0.28, tone)
    }
    // Barbed wire, two rows of crosses in the owner's ink. The gaps are lanes.
    for (const w of wire.filter((v) => (v.side ? -1 : 1) === side)) {
      c.beginPath()
      for (let j = 0; w.x0 + j <= w.x1 + 0.1; j += 0.95) {
        const x = w.x0 + j,
          z = w.z + (Math.round(j / 0.95) % 2 ? 0.62 : -0.62),
          s = 0.42
        c.moveTo(X(x - s), Z(z - s))
        c.lineTo(X(x + s), Z(z + s))
        c.moveTo(X(x + s), Z(z - s))
        c.lineTo(X(x - s), Z(z + s))
      }
      c.lineWidth = 0.17 * k
      c.strokeStyle = tone
      c.stroke()
    }
  }
  // The ring a flag is held from.
  for (const o of sites) {
    c.beginPath()
    c.arc(X(o.x), Z(o.z), (o.name === homePost.name || o.name === raidPost.name ? reach : 7) * k, 0, Math.PI * 2)
    c.fillStyle = 'rgba(255,253,246,.62)'
    c.fill()
    c.strokeStyle = '#2b241c'
    c.lineWidth = 0.22 * k
    c.stroke()
  }
  const t = new T.CanvasTexture(canvas)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 8
  return t
}

function block(material, side) {
  const nx = 220,
    nz = Math.round((nx * halfZ) / halfX),
    g = new T.PlaneGeometry(halfX * 2, halfZ * 2, nx, nz).rotateX(-Math.PI / 2)
  const p = g.attributes.position,
    n = g.attributes.normal,
    shade = new Float32Array(p.count * 3),
    v = new T.Vector3()
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i),
      y = land(x, z)
    p.setY(i, y)
    v.set(land(x - 0.7, z) - land(x + 0.7, z), 1.4, land(x, z - 0.7) - land(x, z + 0.7)).normalize()
    n.setXYZ(i, v.x, v.y, v.z)
    // Little of the lamp reaches a trench floor.
    const hollow = land(x + 1.6, z) + land(x - 1.6, z) + land(x, z + 1.6) + land(x, z - 1.6) - 4 * y
    shade.fill(Math.max(0.5, Math.min(1.06, 1 - hollow * 0.09)), i * 3, i * 3 + 3)
  }
  g.setAttribute('color', new T.BufferAttribute(shade, 3))
  const top = new T.Mesh(g, material)
  // Sawn sides, so it reads as an object and not a picture.
  const walls = new Model(),
    base = -9
  const edge = (x0, z0, x1, z1) => {
    const steps = 90
    for (let i = 0; i < steps; i++) {
      const a = [x0 + ((x1 - x0) * i) / steps, z0 + ((z1 - z0) * i) / steps],
        b = [x0 + ((x1 - x0) * (i + 1)) / steps, z0 + ((z1 - z0) * (i + 1)) / steps]
      const A = [a[0], land(...a), a[1]],
        B = [b[0], land(...b), b[1]]
      walls.triangle([a[0], base, a[1]], [b[0], base, b[1]], A, 0xd9d1c0)
      walls.triangle([b[0], base, b[1]], B, A, 0xd9d1c0)
    }
  }
  edge(-halfX, halfZ, halfX, halfZ)
  edge(halfX, halfZ, halfX, -halfZ)
  edge(halfX, -halfZ, -halfX, -halfZ)
  edge(-halfX, -halfZ, -halfX, halfZ)
  return [top, new T.Mesh(walls.finish(), side)]
}

// Cover is cast in the same plaster as the ground. Only men, arrows, flags
// and the three landmarks carry colour, so the eye finds them first.
function works() {
  const m = new Model()
  for (const c of cover) {
    const floor = height(c.x, c.z) * rise,
      h = c.h * 1.5
    if (c.kind === 'bags') {
      const long = Math.max(c.w, c.d),
        n = Math.max(2, Math.round(long / 1.2))
      for (let i = 0; i < n; i++) {
        const t = ((i + 0.5) / n - 0.5) * long,
          x = c.x + (c.w >= c.d ? t : 0),
          z = c.z + (c.w >= c.d ? 0 : t),
          y = land(x, z)
        m.loft(8, [
          [y - 0.3, 0.72, 0.62, z, 0xd6cebc, x],
          [y + h * 0.55, 0.7, 0.58, z, 0xe2dbcb, x],
          [y + h, 0.42, 0.34, z, 0xeee8da, x],
        ])
      }
    } else {
      const tone = c.kind === 'timber' ? 0xd2c5ab : 0xd3cdc0
      m.box(c.x, floor + h * 0.5 - 0.6, c.z, Math.max(0.9, c.w), h + 1.2, Math.max(0.9, c.d), tone)
      m.box(c.x, floor + h, c.z, Math.max(0.9, c.w) * 0.94, 0.12, Math.max(0.9, c.d) * 0.94, c.kind === 'timber' ? 0xe0d6c0 : 0xe6e1d6)
    }
    // Quarry headframe, relay mast and mill, built on their own walls.
    landmark(m, { ...c, top: floor + h - 0.4 })
  }
  return m.finish()
}

export class Relief {
  constructor(renderer, assets) {
    this.renderer = renderer
    this.assets = assets
    this.rigs = assets.sides.map((s) => new Rig(s.header.joints, s.header.parents))
    const scene = (this.scene = new T.Scene())
    scene.background = new T.Color(0x141d27)
    this.camera = new T.PerspectiveCamera(20, 1, 40, 900)
    // A reading lamp at the north-west corner, where map-makers put it.
    const lamp = (this.lamp = new T.DirectionalLight(0xffeccf, 3.7))
    lamp.position.set(-88, 74, -72)
    lamp.castShadow = true
    lamp.shadow.mapSize.set(2048, 2048)
    Object.assign(lamp.shadow.camera, { left: -96, right: 96, top: 82, bottom: -82, near: 10, far: 260 })
    lamp.shadow.normalBias = 0.25
    lamp.shadow.bias = -0.0006
    lamp.shadow.radius = 3
    scene.add(lamp, new T.HemisphereLight(0xc9d8ea, 0x9b8a72, 1.35))

    const plaster = new T.MeshLambertMaterial({ map: print(), vertexColors: true })
    this.plaster = plaster
    plaster.onBeforeCompile = (shader) => {
      shader.vertexShader = 'varying float vLevel;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvLevel=position.y/${rise.toFixed(2)};`)
      shader.fragmentShader =
        'varying float vLevel;\n' +
        shader.fragmentShader.replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          // Contours every half metre, every fourth one heavier.
          float level=vLevel*2., wide=max(fwidth(level),1e-4);
          float d=abs(fract(level+.5)-.5)/wide, major=step(3.5,mod(floor(level+.5)+400.,4.)+.5);
          float line=(1.-smoothstep(.35,1.25,d))*(1.-smoothstep(.22,.5,wide));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.40,.24,.12),line*mix(.20,.46,major));`,
        )
    }
    const side = new T.MeshLambertMaterial({ vertexColors: true })
    for (const mesh of block(plaster, side)) {
      mesh.receiveShadow = mesh.castShadow = true
      scene.add(mesh)
    }
    const built = new T.Mesh(works(), side)
    built.castShadow = built.receiveShadow = true
    scene.add(built)
    const desk = new T.Mesh(new T.PlaneGeometry(900, 900).rotateX(-Math.PI / 2).translate(0, -9, 0), new T.MeshLambertMaterial({ color: 0x26343f }))
    desk.receiveShadow = true
    scene.add(desk)

    this.enamel = new T.MeshLambertMaterial({ vertexColors: true })
    this.enamel.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `vec3 look=normalize(vViewPosition);
        float edge=1.-abs(dot(normal,look));
        vec3 h=normalize(look+mat3(viewMatrix)*vec3(-.66,.55,-.5));
        // Wet enamel under the lamp.
        outgoingLight+=pow(max(0.,dot(normal,h)),42.)*vec3(.5,.45,.36)+edge*edge*.05;
        #include <opaque_fragment>`,
      )
    }
    // A dark line around every figure keeps him off the pale ground.
    this.outline = new T.MeshBasicMaterial({ color: 0x0c1118, side: T.BackSide })
    this.outline.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed=position+normal*.022;')
    }
    this.castings = new Map()
    this.figures = new Map()
    const disc = new T.CylinderGeometry(0.62, 0.7, 0.14, 28)
    this.bases = this.pool(disc, new T.MeshLambertMaterial(), 80)
    this.rings = this.pool(new T.TorusGeometry(0.72, 0.07, 6, 32).rotateX(Math.PI / 2), new T.MeshLambertMaterial({ emissive: 0x3a2c10 }), 80)
    this.arrowGroup = new T.Group()
    scene.add(this.arrowGroup)
    this.flags = [...objectives, homePost, raidPost].map((o) => {
      const group = new T.Group()
      const pole = new T.Mesh(new T.CylinderGeometry(0.16, 0.2, 9, 8).translate(0, 4.5, 0), new T.MeshLambertMaterial({ color: 0x2b241c }))
      const cloth = new T.Mesh(new T.BoxGeometry(5.2, 3.2, 0.24).translate(2.7, 7.3, 0), new T.MeshLambertMaterial({ color: 0x39434c }))
      group.add(pole, cloth)
      group.traverse((m) => (m.castShadow = true))
      group.position.set(o.x, land(o.x, o.z), o.z)
      group.rotation.x = -0.8
      group.visible = objectives.includes(o)
      scene.add(group)
      return { ...o, group, cloth }
    })
    // Where the camera is, and where it is going.
    this.eye = { x: 0, z: 0, span: 122 }
    this.aim = { x: 0, z: 0, span: 122 }
    this.margin = 0
    this.dirty = true
    this.time = 0
  }
  pool(geometry, material, n) {
    const mesh = new T.InstancedMesh(geometry, material, n)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    mesh.count = 0
    mesh.setColorAt(0, new T.Color(1, 1, 1))
    this.scene.add(mesh)
    return mesh
  }
  // The right-hand column of the screen belongs to the orders sheet.
  resize(margin = this.margin) {
    this.margin = margin
    this.width = innerWidth
    this.height = innerHeight
    this.dirty = true
  }
  // Where the camera should settle. Span is metres of ground, top to bottom.
  look(x, z, span, instant = false) {
    Object.assign(this.aim, { x, z, span })
    if (instant) Object.assign(this.eye, this.aim)
    this.dirty = true
  }
  frameCamera() {
    const { camera, eye } = this
    const free = Math.max(200, this.width - this.margin)
    // Never crop the block at the sides on a squarer screen.
    const span = Math.max(eye.span, eye.span > 100 ? ((halfX * 2 + 8) * this.height) / free : 0)
    const pitch = 1.13,
      d = (span * 0.5 * Math.sin(pitch)) / Math.tan((camera.fov * Math.PI) / 360) + 20
    camera.aspect = this.width / this.height
    camera.setViewOffset(this.width, this.height, this.margin / 2, 0, this.width, this.height)
    camera.position.set(eye.x, d * Math.sin(pitch), eye.z + d * Math.cos(pitch))
    camera.near = Math.max(1, d - 160)
    camera.far = d + 260
    camera.lookAt(eye.x, 0, eye.z)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
  project(x, z, y = land(x, z)) {
    const p = (this.tmp ??= new T.Vector3()).set(x, y, z).project(this.camera)
    return [(p.x * 0.5 + 0.5) * this.width, (0.5 - p.y * 0.5) * this.height]
  }
  // The point on the plaster under a finger.
  ground(px, py) {
    const ray = (this.ray ??= new T.Raycaster())
    ray.setFromCamera({ x: (px / this.width) * 2 - 1, y: 1 - (py / this.height) * 2 }, this.camera)
    const { origin: o, direction: d } = ray.ray
    let y = 0,
      x = 0,
      z = 0
    for (let i = 0; i < 8; i++) {
      const t = (y - o.y) / d.y
      x = o.x + d.x * t
      z = o.z + d.z * t
      y += (land(x, z) - y) * 0.7
    }
    return { x, z }
  }
  pixelsPerMetre() {
    const a = this.project(this.eye.x, this.eye.z, 0),
      b = this.project(this.eye.x + 10, this.eye.z, 0)
    return (b[0] - a[0]) / 10
  }
  // figures: [{ id, side, x, z, size, yaw, lift, ring, base, cast: {...} }]
  // Anything not in the list leaves the table.
  place(list) {
    const seen = new Set()
    for (const f of list) {
      seen.add(f.id)
      let s = this.figures.get(f.id)
      if (!s) {
        const from = f.from ?? f
        this.figures.set(f.id, (s = { x: from.x, z: from.z, size: 0, lift: 3, yaw: f.yaw ?? 0, gone: false }))
      }
      s.gone = false
      s.goal = f
      const key = JSON.stringify([f.side, f.cast])
      if (s.key !== key) {
        s.key = key
        s.geometry = casting(this.assets, this.rigs, { side: f.side, ...f.cast })
      }
    }
    for (const [id, s] of this.figures) if (!seen.has(id)) s.gone = true
    this.dirty = true
  }
  // arrows: [{ from, bend?, to, tone, width, faint }]
  arrows(list) {
    const key = JSON.stringify(list)
    if (key === this.arrowKey) return
    this.arrowKey = key
    for (const m of this.arrowGroup.children) m.geometry.dispose()
    this.arrowGroup.clear()
    this.paints ??= {}
    list.forEach((a, i) => {
      const tone = a.tone ?? 0x1550a8,
        name = tone + (a.faint ? 'f' : '')
      const material = (this.paints[name] ??= new T.MeshBasicMaterial({
        color: tone, transparent: true, opacity: a.faint ? 0.42 : 0.94, depthTest: false, depthWrite: false, side: T.DoubleSide,
      }))
      const mesh = new T.Mesh(ribbon(a), material)
      mesh.renderOrder = 2 + i * 0.01
      mesh.frustumCulled = false
      this.arrowGroup.add(mesh)
    })
    this.dirty = true
  }
  // Which flags are on the table. Only these get a ring and a pole.
  setSites(sites) {
    const key = sites.map((o) => o.name).join('')
    if ((this.sites ?? 'ABC') === key) return
    this.sites = key
    for (const f of this.flags) f.group.visible = key.includes(f.name)
    this.plaster.map.dispose()
    this.plaster.map = print(sites)
    this.dirty = true
  }
  flag(name, { owner = -1, wanted = false } = {}) {
    const f = this.flags.find((v) => v.name === name)
    const tone = owner === 0 ? 0x1f66cf : owner === 1 ? 0xd02a1c : 0x39434c
    const scale = wanted ? 1.22 : 1
    if (f.tone === tone && f.scale === scale) return
    f.tone = tone
    f.scale = scale
    f.cloth.material.color.set(tone)
    f.group.scale.setScalar(scale)
    this.dirty = true
  }
  step(dt) {
    this.time += dt
    const k = (rate) => 1 - Math.exp(-dt * rate)
    let moving = false
    const { eye, aim } = this
    for (const axis of ['x', 'z', 'span']) {
      const d = aim[axis] - eye[axis]
      if (Math.abs(d) > 0.03) {
        eye[axis] += d * k(7)
        moving = true
      } else eye[axis] = aim[axis]
    }
    for (const [id, s] of this.figures) {
      const g = s.goal,
        size = s.gone ? 0 : g.size
      const ease = (name, to, rate, eps) => {
        const d = to - s[name]
        if (Math.abs(d) > eps) {
          s[name] += d * k(rate)
          moving = true
        } else s[name] = to
      }
      // A figure under the finger follows at once; the rest slide into place.
      ease('x', g.x, g.held ? 40 : 12, 0.01)
      ease('z', g.z, g.held ? 40 : 12, 0.01)
      ease('size', size, 12, 0.01)
      ease('lift', g.lift ?? 0, 14, 0.01)
      ease('yaw', g.yaw ?? 0, 10, 0.005)
      if (s.gone && s.size < 0.05) this.figures.delete(id)
    }
    return moving
  }
  draw(renderer) {
    this.frameCamera()
    for (const c of this.castings.values()) c.mesh.count = c.rim.count = 0
    this.bases.count = this.rings.count = 0
    const o = (this.dummy ??= new T.Object3D()),
      tint = (this.tint ??= new T.Color())
    for (const s of this.figures.values()) {
      if (s.size < 0.02) continue
      const g = s.goal
      let c = this.castings.get(s.geometry)
      if (!c) {
        c = { mesh: this.pool(s.geometry, this.enamel, 60), rim: this.pool(s.geometry, this.outline, 60) }
        c.rim.castShadow = c.rim.receiveShadow = false
        this.castings.set(s.geometry, c)
      }
      const y = land(s.x, s.z) + s.lift
      // Stand the base clear of the highest ground under its rim.
      const rim = 0.6 * s.size,
        top = Math.max(y, ...[[rim, 0], [-rim, 0], [0, rim], [0, -rim]].map(([a, b]) => land(s.x + a, s.z + b) + s.lift))
      const y0 = y + Math.min(top - y, 0.7 * s.size) * 0.85
      o.position.set(s.x, y0 + 0.12 * s.size, s.z)
      // Lean them back toward the reader, as if the table were tipped.
      o.rotation.set(-0.5, -s.yaw, 0, 'XYZ')
      o.scale.setScalar(s.size)
      o.updateMatrix()
      for (const m of [c.mesh, c.rim]) if (m.count < 60) m.setMatrixAt(m.count++, o.matrix)
      o.rotation.set(0, 0, 0)
      const wide = g.base ?? 1
      o.scale.set(s.size * wide, s.size, s.size * wide)
      o.position.y = y0 + 0.06 * s.size
      o.updateMatrix()
      const n = this.bases.count++
      this.bases.setMatrixAt(n, o.matrix)
      this.bases.setColorAt(n, tint.set(g.commander ? 0xe0ab3c : g.side ? 0x9c2418 : 0x2a62b4))
      if (g.ring) {
        o.position.y = y0 + 0.12 * s.size
        o.updateMatrix()
        const r = this.rings.count++
        this.rings.setMatrixAt(r, o.matrix)
        this.rings.setColorAt(r, tint.set(g.ring === 'gold' ? 0xf0b94a : 0xffffff))
      }
    }
    for (const m of [this.bases, this.rings, ...[...this.castings.values()].flatMap((c) => [c.mesh, c.rim])]) {
      m.visible = m.count > 0
      if (!m.visible) continue
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
    }
    renderer.shadowMap.needsUpdate = true
    renderer.toneMapping = T.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.78
    renderer.render(this.scene, this.camera)
    this.onDraw?.()
  }
}

// An arrow brushed over the ground: tapering tail, broad head.
export function curve({ from, bend, to }, n = 36) {
  if (!bend) return Array.from({ length: n + 1 }, (_, i) => ({ x: from.x + ((to.x - from.x) * i) / n, z: from.z + ((to.z - from.z) * i) / n }))
  // Quadratic through the handle, not merely toward it.
  const cx = 2 * bend.x - (from.x + to.x) / 2,
    cz = 2 * bend.z - (from.z + to.z) / 2
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n,
      a = (1 - t) ** 2,
      b = 2 * t * (1 - t),
      c = t * t
    return { x: a * from.x + b * cx + c * to.x, z: a * from.z + b * cz + c * to.z }
  })
}
function ribbon(a) {
  const pts = curve(a),
    width = a.width ?? 1.5,
    n = pts.length - 1
  const length = pts.reduce((s, p, i) => (i ? s + Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) : 0), 0)
  const head = Math.min(length * 0.45, width * 3.4),
    pos = []
  const at = (d) => {
    let left = d
    for (let i = 1; i <= n; i++) {
      const dx = pts[i].x - pts[i - 1].x,
        dz = pts[i].z - pts[i - 1].z,
        l = Math.hypot(dx, dz)
      if (left <= l || i === n) {
        const t = l ? Math.min(1, left / l) : 0
        return { x: pts[i - 1].x + dx * t, z: pts[i - 1].z + dz * t, nx: l ? -dz / l : 1, nz: l ? dx / l : 0 }
      }
      left -= l
    }
  }
  const quad = (p, w, q, v) => {
    const P = (c, side) => [c.x + c.nx * side, land(c.x, c.z) + 0.6, c.z + c.nz * side]
    pos.push(...P(p, -w), ...P(p, w), ...P(q, v), ...P(p, -w), ...P(q, v), ...P(q, -v))
  }
  const steps = 30,
    start = Math.min(a.gap ?? 0, length * 0.4),
    stop = length - head
  for (let i = 0; i < steps; i++) {
    const t = i / steps,
      u = (i + 1) / steps
    quad(at(start + (stop - start) * t), width * (0.28 + 0.22 * t), at(start + (stop - start) * u), width * (0.28 + 0.22 * u))
  }
  if (a.stop) {
    // A bar across the end: go here, then dig in.
    const e = at(length - width * 0.3)
    const P = (u, v) => {
      const x = e.x + e.nx * u - e.nz * v,
        z = e.z + e.nz * u + e.nx * v
      return [x, land(x, z) + 0.6, z]
    }
    const b = width * 2.3,
      h = width * 0.42
    quad(at(stop), width * 0.5, at(length), width * 0.5)
    pos.push(...P(-b, -h), ...P(b, -h), ...P(b, h), ...P(-b, -h), ...P(b, h), ...P(-b, h))
  } else
    for (let i = 0; i < 5; i++) quad(at(stop + (head * i) / 5), width * 1.35 * (1 - i / 5), at(stop + (head * (i + 1)) / 5), width * 1.35 * (1 - (i + 1) / 5))
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  return g
}
export { land }
