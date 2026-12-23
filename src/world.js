import { collapse, groundAt } from './casualty.js'
import { Marks, strikeFace } from './impacts.js'
import { fires } from './fires.js'
import { combustion } from './combustion.js'
import * as T from 'three'
import { lighting } from './light.js'
import { height, random } from './ground.js'
import { landscape } from './landscape.js'
import { Army, kit, loadArmy, outfit } from './army.js'
import { drive, lie, newMotion, stand } from './skeleton.js'
import { weapons } from './arsenal.js'
import { flareAge, flareX, flareLight } from './conditions.js'
import { clamp, distance, wall, roles, sight, smokeRadius, cover, dustRadius, lowering } from './battle.js'

const rnd = Math.random,
  vec = new T.Vector3(),
  obj = new T.Object3D(),
  color = new T.Color()
const blue = 0x65d6ff,
  red = 0xff6345
const trackLimit = 64
const flagColor = (owner) => (owner === 0 ? blue : owner === 1 ? red : 0xffe6af)

function texture(stops) {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d'),
    g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  stops.forEach(([p, a]) => g.addColorStop(p, 'rgba(255,255,255,' + a + ')'))
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  return new T.CanvasTexture(c)
}
// Paint one reusable, softly feathered silhouette for the smoke billboards.
// Each layer rotates separately. No full-screen noise or depth pass.
function smokeTexture() {
  const c = document.createElement('canvas'),
    r = random(417)
  c.width = c.height = 128
  const g = c.getContext('2d')
  for (let i = 0; i < 104; i++) {
    const angle = r() * 2 * Math.PI
    const radius = 4 + Math.pow(r(), 1.4) * 43
    const x = 64 + Math.sin(angle) * radius,
      y = 64 + Math.cos(angle) * radius
    const size = (62 - radius) * (0.23 + 0.55 * r())
    const tint = Math.floor(156 + r() * 99)
    const gradient = g.createRadialGradient(x, y, 0, x, y, size)
    gradient.addColorStop(0, 'rgba(' + tint + ',' + tint + ',' + tint + ',.69)')
    gradient.addColorStop(0.46, 'rgba(' + tint + ',' + tint + ',' + tint + ',.34)')
    gradient.addColorStop(1, 'rgba(' + tint + ',' + tint + ',' + tint + ',0)')
    g.fillStyle = gradient
    g.fillRect(x - size, y - size, size * 2, size * 2)
  }
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  return map
}
// Keep the player's screen damage cue separate from world-space marks.
function stain() {
  const image = document.createElement('canvas'),
    r = random(237)
  image.width = image.height = 192
  const g = image.getContext('2d')
  g.translate(96, 96)
  g.fillStyle = '#640d09'
  for (let i = 0; i < 148; i++) {
    const a = r() * Math.PI * 2
    const radius = i < 25 ? r() * 24 : 26 + Math.sqrt(r()) * 60
    const size = i < 25 ? 11 + r() * 20 : 0.65 + r() ** 3 * 4.3
    g.globalAlpha = 0.54 + 0.46 * r()
    g.beginPath()
    g.ellipse(radius * Math.cos(a), radius * Math.sin(a), size * (1 + r() * 0.68), size, a, 0, Math.PI * 2)
    g.fill()
  }
  const map = new T.CanvasTexture(image)
  map.colorSpace = T.SRGBColorSpace
  return map
}
function pool(scene, geo, mat, n) {
  const mesh = new T.InstancedMesh(geo, mat, n)
  mesh.frustumCulled = false
  mesh.count = 0
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(mesh)
  return mesh
}
// Bind a wound to the coat in rest space, so turning, crouching or raising a
// rifle later cannot move the stain.
function boundWound(hit, tick) {
  if (!hit) return null
  const size = 0.52 + hit.power * 0.35 + clamp((tick - hit.tick) / 120, 0, 0.32)
  const cy = Math.cos(hit.yaw),
    sy = Math.sin(hit.yaw)
  const h = hit.head ? 0.7 : clamp(hit.y - (hit.low ? 0.6 : 0.892), -0.23, 0.56)
  return [
    (-cy * hit.dz + sy * hit.dx) / size,
    (sy * hit.dz + cy * hit.dx) / size,
    clamp(hit.offset, -0.165, 0.165) / size,
    h + 1,
  ]
}
function put(mesh, x, y, z, rx, ry, rz, w = 1, h = 1, d = 1, tint) {
  if (mesh.count >= mesh.instanceMatrix.count) return
  obj.position.set(x, y, z)
  obj.rotation.set(rx, ry, rz, 'YXZ')
  obj.scale.set(w, h, d)
  obj.updateMatrix()
  if (tint !== undefined) mesh.setColorAt(mesh.count, color.set(tint))
  mesh.setMatrixAt(mesh.count++, obj.matrix)
}
export class World {
  constructor(renderer) {
    // Menus and battle share one WebGL context. See stage.js.
    this.renderer = renderer
    this.scale = 1
    this.resize()
    this.cam = new T.PerspectiveCamera(54, innerWidth / innerHeight, 0.055, 76)
    const scene = (this.scene = new T.Scene())
    const { sky, solid, shared, time, weather, tile, scans } = lighting(scene, renderer)
    this.fire = combustion(scene, tile, time)
    this.weather = weather
    this.sky = sky
    this.time = time
    const firstTile = scene.children.length
    this.field = landscape(scene, solid)
    this.terrain = scene.children.slice(firstTile)
    scene.children.forEach((m) => {
      if (m.material === solid) m.receiveShadow = m.castShadow = true
    })
    // Men and weapons arrive as assets. The field is playable to look at
    // before they do, and the match waits for them.
    this.ready = Promise.all([loadArmy(), scans.ready]).then(([assets]) => {
      this.army = new Army(scene, assets, shared, { max: 144, shadows: true })
      return this
    })
    this.shadow = pool(
      scene,
      new T.PlaneGeometry(),
      new T.MeshBasicMaterial({
        color: 0x100c0b,
        transparent: true,
        opacity: 0.6,
        map: texture([
          [0, 1],
          [0.5, 0.67],
          [1, 0],
        ]),
        depthWrite: false,
      }),
      100 + trackLimit * 2,
    )
    this.tracks = Array.from({ length: trackLimit }, () => ({ heel: new T.Matrix4(), toe: new T.Matrix4() }))
    this.screenClouds = pool(
      scene,
      new T.PlaneGeometry(),
      new T.MeshBasicMaterial({ map: smokeTexture(), transparent: true, opacity: 0.83, depthWrite: false }),
      80,
    )
    this.cans = pool(
      scene,
      new T.CylinderGeometry(0.065, 0.065, 0.22, 6),
      new T.MeshLambertMaterial({ color: 0x5d613d }),
      100,
    )
    const cloth = new T.PlaneGeometry(1.65, 0.96, 12, 5).translate(0.825, 0, 0)
    // Frayed cloth, with longer torn strips below the tie.
    const edge = cloth.attributes.position
    for (let j = 0; j < 6; j++) {
      const tear = [0.07, 0.21, 0.033, 0.46, 0.11, 0.24][j]
      for (let i = 9; i <= 12; i++) {
        const k = j * 13 + i
        edge.setX(k, edge.getX(k) - tear * ((i - 9) / 3) ** 2)
      }
    }
    this.flagRest = cloth.attributes.position.array.slice()
    this.flags = pool(scene, cloth, new T.MeshLambertMaterial({ side: T.DoubleSide }), 3)
    this.plumes = pool(
      scene,
      new T.PlaneGeometry(),
      new T.MeshBasicMaterial({
        map: this.screenClouds.material.map,
        transparent: true,
        opacity: 0.43,
        depthWrite: false,
      }),
      128,
    )
    // Fade distant smoke to transparent instead of painting pale blobs of
    // fog against the sky. The mist below reuses the same texture.
    this.plumes.material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <fog_fragment>',
        `
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * .73, .75 * smoothstep(5.,40.,vFogDepth));
        gl_FragColor.a *= 1. - smoothstep(24.,53.,vFogDepth);
      `,
      )
    }
    this.mist = pool(
      scene,
      new T.PlaneGeometry(),
      new T.MeshBasicMaterial({
        map: this.screenClouds.material.map,
        transparent: true,
        depthWrite: false,
        opacity: 0.25,
      }),
      56,
    )
    this.plumes.renderOrder = 1
    this.screenClouds.renderOrder = 3
    this.sparks = pool(scene, new T.IcosahedronGeometry(), new T.MeshBasicMaterial(), 220)
    this.smoke = pool(
      scene,
      new T.DodecahedronGeometry(),
      new T.MeshLambertMaterial({ transparent: true, opacity: 0.43, depthWrite: false, side: T.FrontSide }),
      120,
    )
    this.glow = pool(
      scene,
      new T.PlaneGeometry(),
      new T.MeshBasicMaterial({
        transparent: true,
        fog: false,
        opacity: 0.68,
        blending: T.AdditiveBlending,
        depthWrite: false,
        map: texture([
          [0, 1],
          [0.24, 0.32],
          [0.56, 0.075],
          [1, 0],
        ]),
      }),
      80,
    )
    this.glow.renderOrder = 2
    this.trace = pool(
      scene,
      new T.BoxGeometry(),
      new T.MeshBasicMaterial({ color: 0xffdc9e, transparent: true, opacity: 0.6, depthWrite: false }),
      100,
    )
    this.damageStain = stain()
    this.marks = new Marks(scene, this.field)
    this.pools = [
      this.screenClouds,
      this.cans,
      this.shadow,
      this.flags,
      this.sparks,
      this.plumes,
      this.mist,
      this.smoke,
      this.trace,
      this.glow,
    ]
    this.light = new T.PointLight(0xff7320, 0, 13, 1.6)
    scene.add(this.light)
    this.reset()
  }
  reset() {
    this.field.reset()
    this.marks?.reset()
    this.wounds = []
    this.scars = []
    this.fallen = []
    this.outfits = []
    this.motions = null
    this.obstacles = cover
    this.renderTick = 0
    this.time.value = 0
    this.shake = 0
    this.fx = []
    this.contactCount = 0
    this.light.intensity = 0
    this.flashDecay = 24
    this.blasts = []
    this.breachCount = -1
    this.kick = 0
    this.follow = -1
    this.aim = 0
    this.rest = 1
  }
  resize() {
    this.renderer.setPixelRatio(
      Math.min(1.65, devicePixelRatio, 1450 / Math.max(innerWidth, innerHeight)) * this.scale,
    )
    this.renderer.setSize(innerWidth, innerHeight, false)
  }
  particle(x, y, z, size, type, life, speed, tint) {
    if (this.fx.length >= 380) this.fx.shift()
    const f = {
      x,
      y,
      z,
      size,
      type,
      life,
      max: life,
      vx: (rnd() - 0.5) * speed,
      vy: rnd() * speed,
      vz: (rnd() - 0.5) * speed,
      tint,
    }
    this.fx.push(f)
    return f
  }
  footstep(u, contact) {
    const a = Math.sin(u.moveYaw),
      b = Math.cos(u.moveYaw)
    // Even contacts are the left heel. Print where the boot actually is.
    const foot = this.motions?.[u.id]?.feet[contact & 1]
    const side = contact & 1 ? 0.11 : -0.11
    let x = u.x + a * 0.36 + b * side,
      z = u.z - b * 0.36 + a * side
    if (foot && Math.hypot(foot.x - u.x, foot.z - u.z) < 0.9) {
      x = foot.x
      z = foot.z
    }
    const surface = this.field.surface(x, z)
    if (surface === 0) this.imprint(x, z, u.moveYaw + side * 0.65)
    if (surface >= 0 && this.fx.length < 308) {
      const water = surface > 0
      const y = height(x, z) + surface * 0.01 + 0.024
      for (let j = 0; j < (water ? 8 : 3); j++) {
        const drop = this.particle(
          x,
          y,
          z,
          water ? 0.027 : 0.019,
          'debris',
          water ? 0.38 : 0.23,
          water ? 2.45 : 1.32,
          water ? 0xb7c9cd : 0x493733,
        )
        drop.vx -= a * 0.72
        drop.vz += b * 0.72
      }
    }
    return surface
  }
  // Bake heel and toe into the same instanced soft masks as foot shadows.
  // Sample the slope once at footfall, never per frame.
  imprint(x, z, yaw) {
    const mark = this.tracks[this.contactCount++ % this.tracks.length]
    mark.x = x
    mark.z = z
    const tiltX = Math.atan((height(x, z - 0.15) - height(x, z + 0.15)) / 0.3)
    const tiltZ = Math.atan((height(x + 0.15, z) - height(x - 0.15, z)) / 0.3)
    obj.rotation.set(-Math.PI * 0.5 + tiltX, 0, tiltZ, 'ZXY')
    obj.rotateZ(-yaw)
    const sn = Math.sin(yaw),
      cs = Math.cos(yaw)
    for (let i = 0; i < 2; i++) {
      const step = i ? 0.059 : -0.114,
        u = x + sn * step,
        v = z - cs * step
      obj.position.set(u, height(u, v) + 0.014, v)
      obj.scale.set(i ? 0.197 : 0.162, i ? 0.283 : 0.148, 1)
      obj.updateMatrix()
      const stamp = i ? mark.toe : mark.heel
      stamp.copy(obj.matrix)
    }
  }
  showTracks() {
    const camera = this.cam.position
    for (let i = 0; i < Math.min(this.tracks.length, this.contactCount); i++) {
      if (this.shadow.count + 2 > this.shadow.instanceMatrix.count) break
      const mark = this.tracks[i],
        dx = mark.x - camera.x,
        dz = mark.z - camera.z
      if (dx * dx + dz * dz > 144) continue
      this.shadow.setMatrixAt(this.shadow.count++, mark.heel)
      this.shadow.setMatrixAt(this.shadow.count++, mark.toe)
    }
  }
  burst(x, z, frag = false) {
    const surface = this.field.surface(x, z)
    const y = height(x, z) + Math.abs(surface) * 0.01
    const power = frag ? 81 : 338
    if (this.light.intensity < power) {
      this.light.position.set(x, y + (frag ? 0.74 : 1.75), z)
      this.light.intensity = power
      this.flashDecay = frag ? 9.2 : 3.85
    }
    const phase = rnd() * 6.28
    this.blasts.push({ x, y, z, age: 0, frag, phase })
    if (this.blasts.length > 3) this.blasts.shift()
    // Several jets of soil fan out between a faster shower of incandescent fragments.
    const d = distance(this.cam.position, { x, z })
    if (d > 50) return
    for (let i = 0; i < (d > 32 ? 16 : frag ? 32 : 62); i++) {
      const spray = surface > 0 && i % 4 !== 0
      const ember = !spray && i % 3 !== 0
      const a = i * 2.4 + phase,
        speed = (frag ? 0.72 : 1) * (ember ? 10 + rnd() * 14 : 4 + rnd() * 8)
      const f = this.particle(
        x,
        y + 0.25,
        z,
        ember ? 0.013 + rnd() * 0.023 : spray ? 0.009 + rnd() * 0.024 : 0.038 + rnd() * 0.135,
        ember ? 'ember' : spray ? 'spray' : 'debris',
        ember ? 0.35 + rnd() * 0.72 : 1.12 + rnd() * 0.83,
        0,
        ember
          ? i % 2
            ? 0xffdd94
            : 0xff781c
          : spray
            ? i % 2
              ? 0xb7c9cd
              : 0x667880
            : surface < 0
              ? 0x76513a
              : 0x35291f,
      )
      f.vx = Math.cos(a) * speed
      f.vz = Math.sin(a) * speed
      f.vy = (0.18 + rnd() * 0.86) * speed
      if (spray) {
        f.vy += frag ? 1.2 : 3.3
        f.vx *= 0.64
        f.vz *= 0.64
      }
      f.splinter = surface < 0 && !ember
      f.ejecta = true
    }
  }
  barrage(dt, yaw) {
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const blast = this.blasts[i]
      blast.age += dt
      const { x, y, z, age, frag, phase } = blast
      const t = frag ? age * 1.72 : age
      if (t > 6) {
        this.blasts.splice(i, 1)
        continue
      }
      const d = Math.hypot(x - this.cam.position.x, z - this.cam.position.z)
      if (d < 1.6 || d > 55) continue
      const scale = frag ? 0.52 : 1
      const lift = 1 - Math.exp(-t * 6.2),
        spread = scale * (1 - Math.exp(-t * 12))
      const heat = clamp(1.34 - t * (frag ? 2.45 : 1.16), 0, 1.3)
      const close = d < (frag ? 3.5 : 6.5)
      if (heat > 0) {
        const radius = spread * (5.6 + t)
        const h = y + scale * (0.47 + lift * 1.9 + t * 0.97)
        this.fire.add(x, h, z, radius * 1.17, radius, phase, heat, 1)
        if (!close) {
          for (let j = 0; j < 7; j++) {
            const a = j * 2.4 + phase,
              l = spread * (1.12 + (j % 4) * 0.43)
            const w = spread * (3.25 + (j % 3)) * clamp(1.32 - t, 0.12, 1)
            this.fire.add(
              x + l * Math.cos(a) - t * 0.64,
              h + scale * (1.57 * Math.sin(j * 3.86) - 0.25) * lift,
              z + l * Math.sin(a),
              w,
              w * 1.26,
              j * 1.77 + phase,
              heat - 0.09 * (j % 3),
              1,
            )
          }
          // Flash and reflected light at the foot of the smoke column.
          const size = scale * (6 + 12 * heat)
          put(
            this.glow,
            x - Math.sin(yaw) * spread * 2.35,
            h,
            z + Math.cos(yaw) * spread * 2.35,
            0,
            -yaw,
            0,
            size,
            size,
            1,
            t < 0.17 ? 0xffe6a3 : 0xff781c,
          )
        }
      }
      if (!close && t < 1.6) {
        const r = scale * (1 - Math.exp(-t * 4.8)) * 6.8
        // The dust front hugs the terrain even across trench lips.
        for (let j = 0; j < 10; j++) {
          const a = j * 0.628 + phase,
            l = r * (1 - 0.062 * (j % 3)),
            u = x + l * Math.cos(a),
            v = z + l * Math.sin(a)
          const b = height(u, v) + scale * (0.21 + t * 0.36)
          const w = scale * (2.88 + t * 2.4) * Math.min(1, 1.6 - t)
          put(
            this.plumes,
            u,
            b,
            v,
            this.cam.rotation.x,
            -yaw,
            0.14 * Math.cos(a),
            w * 1.38,
            w * 0.58,
            1,
            j % 2 ? 0x70564a : 0x897364,
          )
          if (t < 0.68) {
            const reach = scale * (1.26 + (j % 4) * 0.59) * lift
            const width = scale * 0.16 * (1 - t / 0.68)
            put(
              this.smoke,
              x + Math.cos(a) * reach,
              y + reach * 0.86,
              z + Math.sin(a) * reach,
              0,
              -a,
              -0.85,
              width,
              reach * 1.18,
              width,
              0x41332c,
            )
            const speed = reach * 1.44
            put(
              this.plumes,
              x + Math.cos(a) * speed,
              y + speed * 1.24,
              z + Math.sin(a) * speed,
              this.cam.rotation.x,
              -yaw,
              -0.64 * Math.cos(a - yaw),
              width * 9.2,
              reach * 3.35,
              1,
              0x503b2b,
            )
          }
        }
      }
      // The dense shell dust follows the visibility test; a frag only raises a short puff.
      for (let j = 0; j < (close ? 1 : 4) && t < (frag ? 1.8 : 3.6); j++) {
        const w = dustRadius(frag ? t * 2 : t) * (2.6 - j * 0.32) * scale
        put(
          this.plumes,
          x - 0.47 * t + 0.423 * Math.cos(j),
          y + scale * (0.51 + j * 0.78),
          z + Math.sin(j) * 0.57,
          this.cam.rotation.x,
          -yaw,
          j * 0.89 + t * 0.31,
          w,
          w,
          1,
          0x443832,
        )
      }
      if (close) continue
      for (let j = 0; j < 15; j++) {
        const a = j * 2.39 + phase
        const l = lift * (0.38 + ((j * 7) % 11) * 0.237)
        const u = x + scale * Math.sin(a) * l - 0.72 * t,
          v = z + scale * Math.cos(a) * l
        const b = y + scale * (0.39 + lift * (3.72 + 0.36 * (j % 7) - l * 0.99) + t * 1.07)
        const w = scale * (0.47 + 0.173 * (j % 5)) * (0.36 + 0.98 * lift)
        const r = w * clamp(1.39 - 0.57 * t - (j % 3) * 0.1, 0, 1)
        if (r > 0.025)
          put(
            this.smoke,
            u,
            b,
            v,
            a + t * 0.27,
            a,
            t * 0.54,
            r * 0.79,
            r * 0.93,
            r * 0.79,
            j % 2 ? 0x292627 : 0x493d35,
          )
        if (j % 2 === 0 || t < 2.1) {
          const size = (4.18 + t * 0.74) * w * clamp(6 - t, 0, 1)
          put(
            this.plumes,
            u,
            b + 0.2,
            v,
            this.cam.rotation.x,
            -yaw,
            a + 0.1 * t,
            size,
            size,
            1,
            t < 0.8 && j % 3 === 0 ? 0x8e4d32 : j % 2 ? 0x45413c : 0x292623,
          )
        }
      }
      if (!frag && t > 0.5) {
        for (let j = 0; j < 4; j++) {
          const a = phase + j * 2.4,
            w = clamp((5 - t) * 0.39, 0, 1) * (1.56 - 0.17 * j)
          const u = x + Math.sin(a) * 1.62,
            v = z + Math.cos(a) * 1.62
          if (w > 0.04) this.fire.add(u, height(u, v) + w * 0.29, v, w, w, a, 0.8)
        }
      }
    }
  }
  flame(x, y, z, t, yaw, d) {
    const r = 0.97 + 0.18 * Math.sin(t * 7.7) + 0.08 * Math.sin(t * 18.6)
    // Hot core, a ragged downwind edge and separate pockets on the timbers.
    this.fire.add(x, y + 0.86, z, 2.3, 3.78 * r, x, 0.94)
    if (d < 30)
      for (let j = 0; j < (d < 18 && d > 3 ? 5 : 2); j++) {
        const a = j * 2.4 + x
        const w = 1.13 + 0.25 * Math.sin(t * 9 + a)
        const h = w * (1.38 + 0.89 * Math.sin(t * 3.3 + j * 21))
        this.fire.add(x + Math.cos(a) * 0.68, y + h * 0.32, z + Math.sin(a) * 0.64, w, h, a, 0.87)
      }
    if (d < 3) return
    const size = r * 6.1
    put(
      this.glow,
      x - Math.sin(yaw) * 0.82,
      y + 0.93,
      z + Math.cos(yaw) * 0.82,
      0,
      -yaw,
      0,
      size,
      size,
      1,
      0xf15f15,
    )
    if (d < 21)
      for (let j = 0; j < 9; j++) {
        const f = (Math.abs(x * 1.38) + this.time.value * (0.57 + 0.025 * j) + j * 0.371) % 1
        const k = (1 - f) * 0.018
        put(
          this.sparks,
          x + Math.cos(j * 11 + f) * 0.84 - f * f * 1.3,
          y + 0.18 + f * 3.5,
          z + Math.sin(j * 3.4) * 0.56,
          0,
          -yaw,
          -f * 0.48,
          k,
          k * 3.36,
          k,
          j % 2 ? 0xffd779 : 0xff7812,
        )
      }
  }
  rememberHit(e) {
    const previous = this.wounds[e.id]
    if (previous && previous.tick !== e.tick) this.scars[e.id] = previous
    this.wounds[e.id] = e
    return previous
  }
  event(e, p, obstacles = this.obstacles) {
    if (e.kind === 'throw') return
    if (e.kind === 'shell') {
      this.marks.breach(e.breached)
      this.field.scorch(e.x, e.z, e.frag ? 1.8 : 4)
      for (const id of e.breached) {
        const c = cover[id]
        for (let i = 0; i < 16; i++)
          this.particle(c.x, height(c.x, c.z) + 0.6, c.z, 0.16 + rnd() * 0.27, 'debris', 1.25, 8, 0x645542)
      }
      this.burst(e.x, e.z, e.frag)
      this.shake = Math.max(this.shake, (e.frag ? 0.079 : 0.18) / (1 + distance(e, p) * 0.1))
    } else if (e.kind === 'hit') {
      const previous = this.rememberHit(e)
      if (e.id === p.id || distance(e, p) > 32) return
      // Coalesce pellets from one discharge, retaining the fatal strike.
      if (previous?.tick === e.tick && !e.dead) return
      const energy = Math.min(1.3, e.power + (e.dead ? 0.42 : 0))
      const count = distance(e, p) < 16 ? Math.ceil(5 + 11 * energy) : 5
      const offset = clamp(e.offset, -0.17, 0.17)
      const x = e.x - e.dz * offset,
        z = e.z + e.dx * offset,
        y = height(e.x, e.z) + e.y
      const range = this.marks.spatter(e, obstacles, x, z)
      for (let j = 0; j < count; j++) {
        const speed = (0.54 + energy) * (1.3 + rnd() * 2.9) * (j % 5 === 0 ? -0.44 : 1)
        const spread = (rnd() - 0.5) * (e.blast ? 4.7 : 1.55)
        const f = this.particle(
          x,
          y,
          z,
          0.005 + rnd() ** 2 * 0.016,
          'drop',
          0.27 + rnd() * 0.27,
          0,
          j % 3 ? 0x680807 : 0x9c100b,
        )
        f.vx = e.dx * speed - e.dz * spread
        f.vz = e.dz * speed + e.dx * spread
        f.vy = (rnd() - 0.44) * 2.92
        f.life = Math.min(f.life, range / Math.max(0.1, speed))
        f.max = f.life
      }
    } else if (e.kind === 'shot') {
      const length = Math.hypot(e.ex - e.x, e.ez - e.z)
      const reach = 0.3 + (this.army?.grips[e.gun]?.muzzle ?? 0.9)
      const barrel = Math.min(length, reach)
      const motion = this.motions?.[e.id]
      if (motion) motion.shot = this.renderTick
      const slope = (e.ey - e.y) / Math.max(0.01, length)
      const y = e.y + slope * barrel
      const x = e.x + e.dx * barrel - e.dz * 0.11,
        z = e.z + e.dz * barrel + e.dx * 0.11
      // The muzzle cone follows the actual shot. Clip to the point of impact
      // when a wall stops a round closer than the barrel's length.
      const flash = this.particle(x, y, z, 0.118, 'flash', 0.066, 0, 0xffe6a1)
      flash.near = distance(e, p) < 14
      if (flash.near) {
        const gas = this.particle(x, y, z, 0.19, 'ash', 0.32, 0, 0x92867d)
        gas.vx = e.dx * 3.1
        gas.vz = e.dz * 3.1
      }
      flash.pitch = -Math.atan(slope)
      flash.yaw = Math.atan2(e.dx, e.dz)
      this.particle(x, y, z, 0.29, 'ash', 0.62, 0.45, 0xa9a299)
      if (e.id === p.id) {
        // Ejection velocity is relative to the receiver, perpendicular to aim.
        const casing = this.particle(
          e.x + e.dx * 0.46 - e.dz * 0.27,
          e.y,
          e.z + e.dz * 0.46 + e.dx * 0.27,
          0.011,
          'brass',
          0.74,
          0,
          0xd3a768,
        )
        casing.vx = -e.dz * 2.7 - e.dx * 0.41
        casing.vz = e.dx * 2.7 - e.dz * 0.41
        casing.vy = 1.86 + rnd()
      }
      // Sparse, short exposures. Sweep only the part of the ray travelled
      // this frame, including at a low frame rate. Host hits stay instant.
      if (length > barrel && rnd() < (e.role === 2 ? 0.32 : 0.12)) {
        const velocity = weapons[e.gun]?.pellets ? 360 : e.role === 1 ? 415 : 735
        const time = (length - barrel) / velocity
        const f = this.particle(x, y, z, 0.009, 'line', time, 0, 0xffdca1)
        f.ex = e.ex
        f.ey = e.ey
        f.ez = e.ez
      }
      if (e.stopped && Math.hypot(p.x - e.ex, p.z - e.ez) < 28) {
        const material = this.marks.bullet(e)
        const stone = material === 'stone',
          water = material === 'water',
          wood = material === 'timber'
        const wall = cover[e.cover],
          normal = wall ? strikeFace(wall, e.ex, e.ey, e.ez) : { x: 0, y: 1, z: 0 }
        const level = height(e.ex, e.ez) + Math.abs(this.field.surface(e.ex, e.ez)) * 0.01
        const y = wall ? e.ey : level
        if (!water) {
          const dust = this.particle(
            e.ex,
            y,
            e.ez,
            stone ? 0.235 : 0.155,
            'ash',
            0.23 + rnd() * 0.21,
            0.48,
            stone ? 0xa99f8d : 0x75634d,
          )
          dust.vx += normal.x * 0.77
          dust.vz += normal.z * 0.77
        }
        for (let i = 0; i < (water ? 7 : 5); i++) {
          const spark = stone && !i
          const f = this.particle(
            e.ex,
            y + 0.012,
            e.ez,
            spark ? 0.009 : water ? 0.018 : 0.013 + rnd() * 0.029,
            spark ? 'ember' : water ? 'spray' : 'debris',
            spark ? 0.1 : 0.22 + rnd() * 0.22,
            2.4,
            spark ? 0xffba70 : water ? 0xaebbc1 : stone ? 0x9a8d7b : wood ? 0x967353 : 0x534135,
          )
          const bounce = 0.75 + rnd() * 1.8
          f.vx += normal.x * bounce
          f.vz += normal.z * bounce
          f.vy += normal.y * bounce
          f.splinter = wood
          f.ejecta = true
        }
      }
      if (e.id === p.id) {
        this.kick = Math.min(
          0.09,
          this.kick + [0.037, 0.018, 0.027, 0.063, 0.029][e.role] * (p.crouch ? 0.65 : 1),
        )
        this.shake = Math.max(this.shake, 0.019)
        if (this.light.intensity < 8) {
          this.light.position.set(x, y, z)
          this.light.intensity = 7
          this.flashDecay = 24
        }
      }
    }
  }
  screens(s) {
    for (const g of s.grenades) {
      put(this.cans, g.x, g.y, g.z, s.tick * 0.35, g.id, s.tick * 0.19, 1.5, 1.1, 1.5)
      if (this.glow.count < 80)
        put(
          this.glow,
          g.x,
          g.y + 0.06,
          g.z,
          this.cam.rotation.x,
          this.cam.rotation.y,
          0,
          0.37,
          0.37,
          1,
          0xffac41,
        )
    }
    for (const cloud of s.screens) {
      const age = s.tick - cloud.birth
      if (age < 0) {
        const f = 1 + age / 21,
          x = cloud.sx + (cloud.x - cloud.sx) * f,
          z = cloud.sz + (cloud.z - cloud.sz) * f
        put(this.cans, x, height(x, z) + 1.4 * (1 - f) + Math.sin(f * Math.PI) * 2.1, z, 7 * f, 0, 2 * f)
        continue
      }
      const radius = smokeRadius(s, cloud)
      const cameraDistance = Math.hypot(this.cam.position.x - cloud.x, this.cam.position.z - cloud.z)
      if (cameraDistance > 48) continue
      for (let j = 0; j < (cameraDistance < 5 ? 5 : 13) && this.screenClouds.count < 80; j++) {
        const a = j * 2.4 + age * 0.003,
          l = radius * Math.sqrt(j / 14) * 0.72
        const x = cloud.x + Math.cos(a) * l,
          z = cloud.z + Math.sin(a) * l
        const y = height(x, z) + radius * (0.21 + 0.047 * (j % 5))
        const size = radius * (0.51 + 0.067 * Math.sin(age * 0.04 + j))
        put(
          this.screenClouds,
          x,
          y,
          z,
          this.cam.rotation.x,
          this.cam.rotation.y,
          j + age * 0.003 * (j % 2 ? 1 : -1),
          size * 3.1,
          size * 3.1,
          1,
          [0xcad3cd, 0x939e9b, 0xb6c1bd][j % 3],
        )
      }
    }
  }
  atmosphere(s, yaw) {
    // Thin streamers follow the wind across low ground. Their positions use
    // the match clock so both players see the same clearing and approach.
    const time = s.tick / 30
    const a = Math.sin(yaw),
      b = Math.cos(yaw)
    const cam = this.cam
    for (let i = 0; i < 54; i++) {
      const x = ((i * 43.1 + 540 - time * (0.82 + 0.19 * (i % 5))) % 128) - 64
      const z = ((i * 17.73) % 47) - 23.5 + 0.91 * Math.sin(i + time * 0.43)
      const dx = x - cam.position.x,
        dz = z - cam.position.z
      const d = dx * a - dz * b
      if (d < 4 || d > 33 || Math.abs(dx * b + dz * a) > 8 + d * cam.aspect * 0.61) continue
      const f = clamp(Math.min(d - 4, 33 - d) / 5, 0, 1)
      const y = height(x, z) + 0.66 + 0.23 * Math.cos(i * 2.9 + time * 0.61)
      put(
        this.mist,
        x,
        y,
        z,
        cam.rotation.x,
        -yaw,
        0.076 * Math.sin(i),
        11 + (i % 6),
        f * (1.7 + 0.42 * (i % 4)),
        1,
        0xb6c4ca,
      )
    }

    // One airburst lights the haze, trailing a thread of windblown smoke
    // and sparks. The existing additive sprite pool handles the bloom.
    const age = flareAge(s.tick)
    if (age < 0 || age > 8) return
    const x = flareX(s.tick),
      z = -7 + 0.24 * age
    const lift = (t) => 1.2 + 6.85 * (1 - (1 - Math.min(1, t / 0.8)) ** 2) - Math.max(0, t - 0.8) * 0.57
    const y = lift(age)
    const burn = flareLight(s.tick)
    const strength = (burn + (age < 0.8 ? 0.15 : 0)) * (0.94 + 0.06 * Math.sin(time * 23))
    const glow = (size, tint) =>
      put(this.glow, x, y, z, cam.rotation.x, -yaw, 0, size * strength, size * strength, 1, tint)
    glow(20, 0xff842f)
    glow(5.4, 0xffda73)
    glow(1.7, 0xfff9d1)
    for (let j = 0; j < 14; j++) {
      const dt = j * 0.136
      if (age <= dt) break
      const size = (0.69 + dt) * Math.min(1, 8 - age)
      put(
        this.plumes,
        x - dt * 0.54 + Math.sin(j) * dt * 0.19,
        lift(age - dt) + dt * 0.53,
        z,
        cam.rotation.x,
        -yaw,
        j * 0.73 + age * 0.35,
        size,
        size,
        1,
        j < 3 ? 0xffdda0 : 0xa49982,
      )
      const t = (age * 1.6 + j * 0.17) % 1
      const r = 0.034 * burn * (1 - t)
      put(
        this.sparks,
        x + Math.cos(j * 2.39) * t * 0.89,
        y - t * t * 2.04,
        z + Math.sin(j) * t,
        0,
        -yaw,
        Math.sin(j) * 0.45,
        r,
        r * (1 + 7 * t),
        r,
        0xffc36e,
      )
    }
  }
  effects(s, dt, yaw) {
    this.light.intensity *= Math.exp(-dt * this.flashDecay)
    this.fire.begin()
    this.barrage(dt, yaw)
    this.atmosphere(s, yaw)
    const time = this.time.value
    let nearest = 12
    const flicker = this.light.intensity < 3.6
    const sn = Math.sin(yaw),
      cs = Math.cos(yaw)
    for (const [x, z] of fires) {
      const dx = x - this.cam.position.x,
        dz = z - this.cam.position.z
      const d = Math.hypot(dx, dz)
      if (d > 52) continue
      const y = height(x, z)
      const t = time + x
      if (flicker && d < nearest) {
        nearest = d
        this.light.position.set(x, y + 1, z)
        this.light.intensity = 2.63 + 0.56 * Math.sin(t * 14.1) + 0.32 * Math.sin(t * 23.4)
        this.flashDecay = 24
      }
      const forward = sn * dx - cs * dz
      if (forward < -5 || Math.abs(cs * dx + sn * dz) > Math.max(0, forward) * this.cam.aspect * 0.61 + 12)
        continue
      if (d < 48) this.flame(x, y, z, t, yaw, d)
      if (d < 3) continue
      // Keep drifting columns connected to their smouldering source.
      if (this.plumes.count < 128)
        put(this.plumes, x, y + 1.3, z, this.cam.rotation.x, -yaw, time * 0.19 + x, 3.2, 4.3, 1, 0x403633)
      for (let j = 0; j < 9 && this.plumes.count < 128; j++) {
        const h = (time * 1.6 + j * 1.58 + Math.abs(x * 3.73)) % 14
        const size = (3.52 + h * 0.59) * Math.min(1, (14 - h) * 0.5, 0.4 + h * 0.38)
        const dx = h * (0.21 + h * 0.021) - Math.sin(h + j + x) * 0.84
        put(
          this.plumes,
          x - dx,
          y + h + 0.94,
          z + Math.sin(j) * 0.82,
          this.cam.rotation.x,
          -yaw,
          h * 0.126 + j * 2.41,
          size,
          size,
          1,
          j % 2 ? 0x332f2c : 0x595451,
        )
      }
    }
    this.fire.finish()
    // Windborne cinders wrap around a camera-centred patch without spawning objects.
    for (let j = 0; j < 62; j++) {
      const x = Math.sin(j * 47.67) * 12 + 120 - ((time * 1.03) % 24) - this.cam.position.x
      const z = Math.sin(j * 7.7) * 12 + 72 - this.cam.position.z
      const y = (Math.cos(j * 16.313) * 31 + 34 + time * (0.3 + 0.04 * (j % 6))) % 8
      const size = 0.009 + 0.006 * Math.sin(j + time)
      put(
        this.sparks,
        this.cam.position.x + (x % 24) - 12,
        y,
        this.cam.position.z + (z % 24) - 12,
        0,
        -yaw,
        time + j,
        size * 0.68,
        size * 1.95,
        size,
        j % 4 ? 0x433e38 : 0xffb15a,
      )
    }
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i]
      const k = f.life / f.max
      // Ensure short-lived muzzle flashes and tracers survive at least one render.
      if (f.life <= 0) {
        this.fx[i] = this.fx[this.fx.length - 1]
        this.fx.pop()
        continue
      }
      f.life -= dt
      if (f.type === 'line') {
        if (this.trace.count >= 100) continue
        const dx = f.ex - f.x,
          dy = f.ey - f.y,
          dz = f.ez - f.z,
          length = Math.hypot(dx, dy, dz)
        const step = Math.min(k, dt / f.max)
        const half = Math.min(step * 0.5, 1.42 / length)
        const position = 1 - k + step * 0.5
        put(
          this.trace,
          f.x + dx * position,
          f.y + dy * position,
          f.z + dz * position,
          -Math.atan2(dy, Math.hypot(dx, dz)),
          Math.atan2(dx, dz),
          0,
          0.012,
          0.012,
          half * length * 2,
        )
        continue
      }
      if (f.type === 'drop') {
        // A tight fan follows the round, then gravity takes over.
        f.x += f.vx * dt
        f.z += f.vz * dt
        f.y += f.vy * dt - 4.905 * dt * dt
        f.vy -= 9.81 * dt
        if (f.y <= height(f.x, f.z) + Math.abs(this.field.surface(f.x, f.z)) * 0.01) {
          f.life = 0
          continue
        }
        const r = f.size * Math.sqrt(k),
          speed = Math.hypot(f.vx, f.vz)
        put(
          this.sparks,
          f.x,
          f.y,
          f.z,
          -Math.atan2(f.vy, speed),
          Math.atan2(f.vx, f.vz),
          0,
          r,
          r,
          r * (1 + speed * 0.65),
          f.tint,
        )
        continue
      }
      f.x += f.vx * dt
      f.y += f.vy * dt
      f.z += f.vz * dt
      if (f.ejecta) {
        if (f.vy < 0 && f.y <= height(f.x, f.z) + Math.abs(this.field.surface(f.x, f.z)) * 0.01) {
          f.life = 0
          continue
        }
        const drag = Math.exp(-dt * (f.type === 'ember' ? 1.7 : 0.6))
        f.vx *= drag
        f.vz *= drag
      }
      if (f.type === 'ash') {
        f.x += 0.7 * dt
        f.y += 1.2 * dt
        const r = f.size * Math.min(1.7, 4 * k, 2.1 - 1.6 * k)
        if (this.plumes.count < 128 && Math.hypot(f.x - this.cam.position.x, f.z - this.cam.position.z) > 1.7)
          put(this.plumes, f.x, f.y, f.z, this.cam.rotation.x, -yaw, f.x + k, r * 2.9, r * 2.9, 1, f.tint)
      } else {
        const r = f.size * k
        if (f.type === 'ember' || f.type === 'spray') {
          const spray = f.type === 'spray'
          f.vy -= dt * (spray ? 13 : 11)
          const v = Math.hypot(f.vx, f.vz)
          if (this.sparks.count < 220)
            put(
              this.sparks,
              f.x,
              f.y,
              f.z,
              -Math.atan2(f.vy, v),
              Math.atan2(f.vx, f.vz),
              0,
              r,
              r,
              r * (spray ? 3.7 : 6),
              f.tint,
            )
          if (!spray && this.glow.count < 80)
            put(this.glow, f.x, f.y, f.z, 0, -yaw, 0, r * 21, r * 21, 1, 0xe76419)
          continue
        }
        if (f.type === 'flash') {
          if (f.near)
            for (const side of [-1, 1]) {
              put(
                this.sparks,
                f.x,
                f.y,
                f.z,
                f.pitch + 0.18,
                f.yaw + side * 1.04,
                0,
                r * 0.34,
                r * 0.34,
                r * 1.76,
                0xff8616,
              )
            }
          if (this.glow.count < 80) put(this.glow, f.x, f.y, f.z, 0, -yaw, 0, r * 15, r * 15, 1, 0xff8216)
          if (this.sparks.count < 220)
            put(this.sparks, f.x, f.y, f.z, f.pitch, f.yaw, 0, r, r, r * 2.58, f.tint)
          continue
        }
        f.vy -= dt * 12
        if (f.splinter) {
          put(this.sparks, f.x, f.y, f.z, k * 14, k * 9, f.y, r * 0.34, r * 0.44, r * 2.9, f.tint)
          continue
        }
        if (f.type === 'brass') {
          if (this.sparks.count < 220)
            put(this.sparks, f.x, f.y, f.z, k * 14, k * 29, 0, f.size, f.size * 2.65, f.size, f.tint)
          continue
        }
        if (this.sparks.count < 220) put(this.sparks, f.x, f.y, f.z, k, 0, f.y, r, r * 1.22, r, f.tint)
      }
    }
  }
  slopePatch(mesh, tiltX, tiltZ) {
    obj.rotation.set(-Math.PI * 0.5 + tiltX, 0, tiltZ, 'ZXY')
    obj.updateMatrix()
    mesh.setMatrixAt(mesh.count - 1, obj.matrix)
  }
  render(s, p, input, dt) {
    this.obstacles = s.obstacles
    // Interpolate between host ticks without advancing the simulation.
    this.renderTick = clamp(this.renderTick + dt * 30, s.tick, s.tick + 1)
    // Smooth only visual poses between simulation ticks. Bullet tests stay authoritative.
    this.renderer.toneMapping = T.NoToneMapping
    if (this.follow !== p.id) {
      this.follow = p.id
      if (this.motions?.length !== s.units.length || !this.renderTick) this.motions = s.units.map(newMotion)
      this.kick = 0
    }
    for (const u of s.units) {
      const g = this.motions[u.id]
      g.dt = dt
      const own = u === p
      const aiming = own
        ? input.zoom || input.fire || p.recoil > 0.02
        : u.recoil > 0.02 || u.target >= 0 || (u.suppression > 0.12 && !u.walking)
      drive(g, u, dt, { player: own, wantAim: aiming && !u.sprinting ? 1 : 0, ready: own || u.alertUntil > s.tick || Math.abs(u.z) < 26 ? 1 : 0.35 })
    }
    const playerPose = this.motions[p.id]
    const { cam } = this,
      yaw = input.yaw
    const a = Math.sin(yaw),
      b = Math.cos(yaw),
      beat = playerPose.cycle + p.id * 2.39,
      runWeight = playerPose.sprint * (1 - this.aim),
      walk = Math.sin(beat) * playerPose.weight * (1 - this.aim * 0.93)
    // The second harmonic is the impact of each boot. Keep it independent
    // of render frequency and damp it quickly when bringing the gun up.
    const impact = Math.cos(beat * 2 - 0.55) * playerPose.weight * runWeight
    const sway = walk * (0.014 + runWeight * 0.04) - playerPose.bank * 0.089 * (1 - this.aim)
    const zoom = input.zoom,
      sh = this.shake
    if (this.breachCount !== s.destroyed.length) {
      this.breachCount = s.destroyed.length
      this.renderer.shadowMap.needsUpdate = true
    }
    this.aim += ((zoom ? 1 : 0) - this.aim) * (1 - Math.exp(-dt * 17))
    this.rest += ((input.fire || p.recoil > 0.02 ? 0 : 1) - this.rest) * (1 - Math.exp(-dt * 24))
    // Let the belt and working hand come into view during a reload.
    // Keep the normal sight line when the sights or trigger are engaged.
    const reloading = playerPose.load * (1 - this.aim) * this.rest
    const eye =
      height(playerPose.x, playerPose.z) +
      sight.eyeHeight(false) +
      sight.rise(false) +
      (sight.eyeHeight(true) + sight.rise(true) - sight.eyeHeight(false) - sight.rise(false)) *
        playerPose.crouch - 0.175 * reloading
    // Stop the lateral shoulder offset as well as the boom at masonry.
    const offset = Math.min(
      sight.offset(this.aim) + sway + 0.2 * reloading,
      Math.max(0, wall(playerPose.x, eye, playerPose.z, b, 0, a, 1, s.obstacles) - 0.09),
    )
    const slope = Math.tan(input.pitch)
    const back = Math.max(
      0,
      wall(
        playerPose.x + b * offset,
        eye,
        playerPose.z + a * offset,
        -a,
        -slope,
        b,
        sight.distance(this.aim, runWeight) + 0.09,
        s.obstacles,
      ) - 0.09,
    )
    cam.position.set(
      playerPose.x + b * offset - a * back,
      eye - slope * back + 0.026 * walk * walk - 0.037 * impact,
      playerPose.z + a * offset + b * back,
    )
    cam.position.y = Math.max(cam.position.y, height(cam.position.x, cam.position.z) + 0.45)
    cam.rotation.set(
      input.pitch + this.kick + 0.011 * impact + 0.002 * walk + (rnd() - 0.45) * sh,
      -yaw + 0.008 * walk * runWeight + (rnd() - 0.5) * sh,
      walk * (0.005 + 0.017 * runWeight) - playerPose.bank * 0.026 * (1 - this.aim),
      'YXZ',
    )
    this.shake *= Math.exp(-dt * 11)
    this.kick *= Math.exp(-dt * 14)
    this.sky.position.copy(cam.position)
    this.time.value += dt
    this.weather(s.tick, this.scale, p.x)
    cam.aspect = innerWidth / innerHeight
    const fov = zoom ? (weapons[p.weapon]?.scope ? 24 : 37) : 54 + 1.5 * runWeight
    cam.fov += (fov - cam.fov) * Math.min(1, dt * 15)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    for (const mesh of this.pools) mesh.count = 0
    this.screens(s)
    this.army?.begin()
    // The living first: if there is ever no room for all, a body is missing and
    // never the man who shoots at you.
    if (this.army) for (const alive of [true, false]) for (const u of s.units) if (u.hp > 0 === alive) this.soldier(s, u, p, input, { a, b, yaw, back, zoom })
    this.army?.finish()
    const fabric = this.flags.geometry.attributes.position
    for (let i = 0; i < fabric.count; i++) {
      const x = this.flagRest[i * 3],
        y = this.flagRest[i * 3 + 1]
      const phase = x * 5 - this.time.value * 6 + y + 0.8 * Math.sin(this.time.value * 2.62)
      fabric.setXYZ(i, x, y - x * 0.125 + Math.sin(phase) * x * 0.04, x * 0.147 * Math.sin(phase))
    }
    fabric.needsUpdate = true
    this.flags.geometry.computeVertexNormals()
    for (const f of s.flags) {
      const drop = s.teams ? 2.75 * Math.min(1, f.held[1 - f.side] / lowering(s)) : 0
      put(this.flags, f.x, height(f.x, f.z) + 4.42 - drop, f.z, 0, 0, 0, 1, 1, 1, flagColor(s.teams ? f.side : f.owner))
    }
    this.marks.draw(s.tick)
    this.showTracks()
    this.effects(s, dt, yaw)
    for (const mesh of this.pools) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
    this.field.cull(cam, this.renderer.shadowMap.needsUpdate, s.destroyed)
    this.renderer.render(this.scene, cam)
  }
  // Pose and draw one man. Everything here is presentation: the simulation
  // only knows where he stands, where he looks and what he is doing.
  // The men on their own, for the menus: no player, no shoulder camera.
  // props are guns laid out in the open: [{ gun, p, q }].
  tableau(s, { eye, look, fov }, dt, props = []) {
    const { cam } = this,
      yaw = Math.atan2(look.x - eye.x, eye.z - look.z)
    this.renderer.toneMapping = T.NoToneMapping
    this.obstacles = s.obstacles
    this.renderTick = s.tick
    this.follow = -1
    if (this.motions?.owner !== s.units) {
      this.motions = s.units.map(newMotion)
      this.motions.owner = s.units
      this.outfits = []
      // Let everyone find his feet before the shutter opens.
      for (const u of s.units) for (let i = 0; i < 40; i++) drive(Object.assign(this.motions[u.id], { dt: 0.05 }), u, 0.05, { ready: u.ready })
    }
    for (const u of s.units) {
      const g = this.motions[u.id]
      g.dt = dt
      drive(g, u, dt, { ready: u.ready })
    }
    cam.position.set(eye.x, Math.max(eye.y, height(eye.x, eye.z) + 0.3), eye.z)
    cam.rotation.set(Math.atan2(look.y - eye.y, Math.hypot(look.x - eye.x, look.z - eye.z)), -yaw, 0, 'YXZ')
    this.sky.position.copy(cam.position)
    this.time.value += dt
    this.weather(s.tick, 1, eye.x)
    cam.aspect = innerWidth / innerHeight
    cam.fov = fov
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    for (const mesh of this.pools) mesh.count = 0
    this.army.begin()
    const a = Math.sin(yaw),
      b = Math.cos(yaw)
    for (const u of s.units) this.soldier(s, u, null, {}, { a, b, yaw, back: 0, zoom: fov < 38 })
    for (const v of props) this.army.arm(v.gun, 0, v.p, v.q)
    this.army.finish()
    this.effects(s, dt, yaw)
    for (const mesh of this.pools) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
    this.field.cull(cam, this.renderer.shadowMap.needsUpdate, s.destroyed)
    this.renderer.render(this.scene, cam)
  }
  soldier(s, u, p, input, { a, b, yaw, back, zoom }) {
    const { army, cam } = this
    const g = this.motions[u.id],
      own = u === p
    const forward = (g.x - cam.position.x) * a - (g.z - cam.position.z) * b
    const lateral = (g.x - cam.position.x) * b + (g.z - cam.position.z) * a
    if (
      !own &&
      (forward < 0.1 ||
        forward > 57 ||
        Math.abs(lateral) > 2.2 + forward * cam.aspect * (zoom ? 0.41 : 0.606))
    )
      return
    if (!own && forward < back && Math.abs(lateral) < 1.1) return
    const rig = army.rigs[u.side],
      wound = this.wounds[u.id]
    const lod = own || forward < (zoom ? 15 : 7) ? 0 : forward < (zoom ? 42 : 20) ? 1 : 2
    const tone = (u.id * 0.618034) % 1,
      mask = u.kit ?? (this.outfits[u.id] ??= outfit({
        id: u.id + (u.name?.length ?? 0) * 31,
        role: u.role,
        // Soft caps are for campaign men nobody has bought a helmet for.
        helmet: u.side === 1 || !u.ref || u.helmet,
        officer: !!u.officer,
        frags: u.frag,
      }))
    const stain = own ? null : boundWound(wound, s.tick),
      scar = own ? null : boundWound(this.scars[u.id], s.tick)
    const floor = height(g.x, g.z)
    if (!u.hp) {
      const solve = (this.fallen[u.id] ??= collapse(u, wound, this.field, s.obstacles))
      const age = (this.renderTick - u.death) / 30
      const death = solve(age)
      this.marks.pool(u, solve.rest, wound)
      lie(rig, death, u, (x, z) => groundAt(this.field, x, z))
      // Leave the last living stance over the first moments of the fall.
      if (g.last && age < 0.24) rig.blend(g.last, clamp(age / 0.24, 0, 1))
      const x = (death.hip.x + death.neck.x) * 0.5,
        z = (death.hip.z + death.neck.z) * 0.5
      put(this.shadow, x, height(x, z) + 0.05, z, -Math.PI * 0.5, 0, 0, 1.35, 1.45)
      army.add(u.side, lod, mask, tone, height(x, z), stain, scar, false)
      if (lod < 2 || forward < 34) army.arm(u.weapon, lod ? 1 : 0, death.gun.position, death.gun.rotation)
      return
    }
    // Project the contact patch onto the local slope under the feet.
    const tiltX = Math.atan(height(g.x, g.z - 0.5) - height(g.x, g.z + 0.5)),
      tiltZ = Math.atan(height(g.x + 0.5, g.z) - height(g.x - 0.5, g.z))
    put(this.shadow, g.x, floor + 0.06, g.z, tiltX - 1.571, 0, 0, 1.05, 1.15)
    this.slopePatch(this.shadow, tiltX, tiltZ)
    if (own && back < 0.7) return
    const age = wound ? (this.renderTick - wound.tick) / 30 : Infinity
    const flinch =
      wound && !own && age >= 0 && age < 0.6
        ? Math.sin(Math.sqrt(age / 0.6) * Math.PI) * Math.exp(-age * 4) * Math.min(1.2, wound.power + 0.4)
        : 0
    const sn = Math.sin(g.yaw),
      cs = Math.cos(g.yaw)
    let pitch = 0,
      facing = g.yaw
    if (own) {
      pitch = input.pitch + this.kick
      facing = g.yaw + Math.atan2(Math.sin(yaw - g.yaw), Math.cos(yaw - g.yaw)) * g.aim
    } else if (u.target >= 0 && s.units[u.target]) {
      const t = s.units[u.target]
      pitch = clamp(
        Math.atan2(height(t.x, t.z) - floor + (t.crouch ? -0.5 : 0) + (u.crouch ? 0.5 : 0), distance(u, t)),
        -0.5,
        0.5,
      )
    }
    const w = weapons[u.weapon],
      grip = army.grips[u.weapon]
    grip.bolt = w.auto || w.pellets ? 0 : Math.min(0.85, w.delay * 1.05)
    const out = (g.out ??= { gunP: new T.Vector3(), gunQ: new T.Quaternion() })
    stand(rig, g, u, {
      ground: (x, z) => groundAt(this.field, x, z),
      gun: grip,
      pitch,
      facing,
      time: this.time.value,
      tick: this.renderTick,
      flinch,
      push: flinch ? flinch * (wound.dz * cs - wound.dx * sn) : 0,
      wring: flinch ? flinch * (wound.dx * cs + wound.dz * sn + wound.offset * 1.45) : 0,
      out,
    })
    g.last = rig.save(g.last)
    const held = out.pickup ? 1 << (w.reload === 'box' ? kit.magazine : kit.cartridge) : 0
    army.add(u.side, lod, mask | held, tone, floor, stain, scar, forward < 30)
    if (lod < 2 || forward < 40) army.arm(u.weapon, lod ? 1 : 0, out.gunP, out.gunQ)
  }
  project(x, y, z) {
    vec.set(x, y, z).project(this.cam)
    if (vec.z > 1 || vec.z < 0 || Math.abs(vec.x) > 1 || Math.abs(vec.y) > 1) return null
    return { x: ((vec.x + 1) * innerWidth) / 2, y: ((1 - vec.y) * innerHeight) / 2 }
  }
}
