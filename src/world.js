import * as T from 'three'
import { height, random } from './ground.js'
import { body, thigh, boot, landscape } from './models.js'
import { clamp, distance, wall, roles, smokeRadius, cover } from './battle.js'

const rnd = Math.random,
  vec = new T.Vector3(),
  obj = new T.Object3D(),
  color = new T.Color()
const blue = 0x65d6ff,
  red = 0xff6345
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
  for (let i = 0; i < 110; i++) {
    const angle = r() * 2 * Math.PI
    const radius = 4 + Math.pow(r(), 1.4) * 43
    const x = 64 + Math.sin(angle) * radius,
      y = 64 + Math.cos(angle) * radius
    const size = (62 - radius) * (0.5 + 0.5 * r())
    const tint = Math.floor(202 + r() * 53)
    const gradient = g.createRadialGradient(x, y, 0, x, y, size)
    gradient.addColorStop(0, 'rgba(' + tint + ',' + tint + ',' + tint + ',.69)')
    gradient.addColorStop(1, 'rgba(' + tint + ',' + tint + ',' + tint + ',0)')
    g.fillStyle = gradient
    g.fillRect(x - size, y - size, size * 2, size * 2)
  }
  const map = new T.CanvasTexture(c)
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
function put(mesh, x, y, z, rx, ry, rz, w = 1, h = 1, d = 1, tint) {
  obj.position.set(x, y, z)
  obj.rotation.set(rx, ry, rz, 'YXZ')
  obj.scale.set(w, h, d)
  obj.updateMatrix()
  if (tint !== undefined) mesh.setColorAt(mesh.count, color.set(tint))
  mesh.setMatrixAt(mesh.count++, obj.matrix)
}
export class World {
  constructor(canvas) {
    const renderer = (this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    }))
    this.scale = 1
    this.resize()
    this.cam = new T.PerspectiveCamera(54, innerWidth / innerHeight, 0.055, 76)
    const scene = (this.scene = new T.Scene())
    scene.background = new T.Color(0x9caeb3)
    scene.fog = new T.FogExp2(0x9caeb3, 0.031)
    const ambient = new T.HemisphereLight(0xdbeafb, 0xbcb0a0, 2.25)
    const sun = new T.DirectionalLight(0xffddb4, 2.75)
    sun.position.set(-56, 72, -55)
    // Static geometry is baked once. Moving troops use inexpensive contact shadows.
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFShadowMap
    renderer.shadowMap.autoUpdate = false
    renderer.shadowMap.needsUpdate = true
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, { left: -70, right: 70, bottom: -62, top: 62, near: 1, far: 210 })
    sun.shadow.normalBias = 0.055
    sun.shadow.bias = -0.0002
    scene.add(sun, ambient)
    const sky = new T.Mesh(
      new T.SphereGeometry(66, 32, 20),
      new T.ShaderMaterial({
        side: T.BackSide,
        depthWrite: false,
        vertexShader:
          'varying vec3 v; void main(){v=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: `varying vec3 v;
      float rnd(vec2 p){return fract(sin(dot(p,vec2(21.3,36.75)))*4381.5);}
      float noise(vec2 p){vec2 a=floor(p),b=fract(p);b=b*b*(3.-2.*b);
      return mix(mix(rnd(a),rnd(a+vec2(1.,0.)),b.x),mix(rnd(a+vec2(0.,1.)),rnd(a+1.),b.x),b.y);}
      void main(){
        vec3 n=normalize(v);
        vec2 p=n.xz/max(.015,n.y+.12)*2.;
        float c=noise(p)*.5+noise(p*2.)*.3+noise(p*4.)*.2;
        vec3 sky=mix(vec3(.61,.68,.70),vec3(.18,.26,.34)+.32*c,smoothstep(.03,.61,n.y));
        sky+=vec3(.44,.33,.2)*pow(max(0.,dot(n,normalize(vec3(-.6,.33,-1.)))),12.)*(.22+c);
        gl_FragColor=vec4(sky,1.);
      }`,
      }),
    )
    this.sky = sky
    scene.add(sky)
    const solid = new T.MeshLambertMaterial({ vertexColors: true })
    this.updateCover = landscape(scene, solid)
    scene.children.forEach((m) => {
      if (m.material === solid) m.receiveShadow = m.castShadow = true
    })
    this.units = [0, 1].map((s) => [
      pool(scene, body(s), solid, 25),
      pool(scene, thigh(s), solid, 50),
      ...roles.map((_, role) => pool(scene, body(s, role), solid, 5)),
    ])
    this.boots = pool(scene, boot(), solid, 100)
    this.units.flat().forEach((m) => (m.receiveShadow = true))
    this.shadow = pool(
      scene,
      new T.PlaneGeometry(),
      new T.MeshBasicMaterial({
        color: 0x100c0b,
        transparent: true,
        opacity: 0.73,
        map: texture([
          [0, 1],
          [0.5, 0.67],
          [1, 0],
        ]),
        depthWrite: false,
      }),
      50,
    )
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
      25,
    )
    this.flags = pool(scene, new T.BoxGeometry(), new T.MeshLambertMaterial(), 3)
    this.sparks = pool(scene, new T.IcosahedronGeometry(), new T.MeshBasicMaterial(), 220)
    this.smoke = pool(
      scene,
      new T.DodecahedronGeometry(),
      new T.MeshLambertMaterial({ transparent: true, opacity: 0.62, depthWrite: false }),
      120,
    )
    this.glow = pool(
      scene,
      new T.PlaneGeometry(),
      new T.MeshBasicMaterial({
        transparent: true,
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
    this.trace = pool(scene, new T.BoxGeometry(), new T.MeshBasicMaterial({ color: 0xffdf96 }), 100)
    this.blood = pool(scene, new T.CircleGeometry(1, 9), new T.MeshLambertMaterial({ color: 0x660d08 }), 100)
    this.pools = [
      ...this.units.flat(),
      this.boots,
      this.screenClouds,
      this.cans,
      this.shadow,
      this.flags,
      this.sparks,
      this.smoke,
      this.trace,
      this.glow,
      this.blood,
    ]
    this.light = new T.PointLight(0xff7320, 0, 13, 1.6)
    scene.add(this.light)
    this.reset()
  }
  reset() {
    this.shake = 0
    this.fx = []
    this.light.intensity = 0
    this.lastFire = -1
    this.breachCount = -1
    this.kick = 0
    this.follow = -1
    this.aim = 0
  }
  resize() {
    this.renderer.setPixelRatio(
      Math.min(1.65, devicePixelRatio, 1450 / Math.max(innerWidth, innerHeight)) * this.scale,
    )
    this.renderer.setSize(innerWidth, innerHeight, false)
  }
  particle(x, y, z, size, type, life, speed, tint) {
    if (this.fx.length >= 380) this.fx.shift()
    this.fx.push({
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
    })
  }
  burst(x, z) {
    const y = height(x, z)
    this.light.position.set(x, y + 1, z)
    this.light.intensity = 150
    for (let i = 0; i < 33; i++)
      this.particle(
        x,
        y + 0.35,
        z,
        0.5 + rnd() * 1.25,
        'fire',
        0.45 + rnd() * 0.7,
        6,
        [0xff5311, 0xffac20, 0xffe992][i % 3],
      )
    for (let i = 0; i < 23; i++)
      this.particle(x, y + 0.75, z, 0.95 + rnd() * 1.3, 'ash', 2 + rnd() * 3, 4, i % 2 ? 0x393336 : 0x524944)
    for (let i = 0; i < 40; i++)
      this.particle(
        x,
        y + 0.42,
        z,
        0.02 + rnd() * 0.15,
        'debris',
        0.65 + rnd(),
        16,
        i % 3 ? 0x37291b : 0xff7b23,
      )
  }
  event(e, p) {
    if (e.kind === 'throw') return
    if (e.kind === 'shell') {
      for (const id of e.breached) {
        const c = cover[id]
        for (let i = 0; i < 16; i++)
          this.particle(c.x, height(c.x, c.z) + 0.6, c.z, 0.16 + rnd() * 0.27, 'debris', 1.25, 8, 0x645542)
      }
      this.burst(e.x, e.z)
      this.shake = Math.max(this.shake, 0.16 / (1 + distance(e, p) * 0.1))
    } else if (e.kind === 'hit') {
      for (let i = 0; i < 10; i++)
        this.particle(e.x, e.y + height(e.x, e.z), e.z, 0.025 + rnd() * 0.08, 'debris', 0.42, 3, 0x910e0b)
    } else {
      const y = e.y
      const x = e.x + e.dx * 1.35 - e.dz * 0.19,
        z = e.z + e.dz * 1.35 + e.dx * 0.19
      this.particle(x, y, z, 0.29, 'fire', 0.085, 0, 0xffcc61)
      this.particle(x, y, z, 0.27, 'ash', 0.65, 0.48, 0xb3a99b)
      if (rnd() < 0.45 || e.id === p.id) {
        this.fx.push({ ...e, x, y, z, type: 'line', life: 0.087, max: 0.087, ey: e.ey })
      }
      if (e.stopped && Math.hypot(p.x - e.ex, p.z - e.ez) < 28) {
        this.particle(e.ex, e.ey, e.ez, 0.24, 'ash', 0.46, 0.65, 0x9e8d7c)
        for (let i = 0; i < 4; i++) this.particle(e.ex, e.ey, e.ez, 0.047, 'debris', 0.32, 3.8, 0x534737)
      }
      if (e.id === p.id) {
        this.kick = Math.min(
          0.09,
          this.kick + [0.037, 0.018, 0.027, 0.063, 0.029][e.role] * (p.crouch ? 0.65 : 1),
        )
        this.shake = 0.019
        if (this.light.intensity < 8) {
          this.light.position.set(x, y, z)
          this.light.intensity = 7
        }
      }
    }
  }
  screens(s) {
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
  effects(s, dt, yaw) {
    this.light.intensity *= Math.exp(-dt * (this.light.intensity < 8 ? 24 : 3))
    if (this.lastFire !== Math.floor(s.tick / 4)) {
      this.lastFire = Math.floor(s.tick / 4)
      for (const [x, z] of [
        [-45, -11],
        [46, 10],
        [-18, 2],
        [22, -6],
        [8, -18],
        [-29, 24],
      ]) {
        const y = height(x, z)
        this.particle(x, y + 0.28, z, 0.74, 'fire', 0.46, 1.4, 0xff5d14)
        this.particle(x + 0.24, y + 0.28, z, 0.45, 'fire', 0.57, 2.4, 0xffc749)
        this.particle(x - 0.29, y + 0.27, z, 0.35, 'fire', 0.78, 1.6, 0xff911c)
        this.particle(x, y + 1.6, z, 1.15, 'ash', 4, 0.94, 0x4a4645)
      }
    }
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i]
      const k = f.life / f.max
      f.life -= dt
      if (f.life <= 0) {
        this.fx[i] = this.fx[this.fx.length - 1]
        this.fx.pop()
        continue
      }
      if (f.type === 'line') {
        if (this.trace.count >= 100) continue
        const dx = f.ex - f.x,
          dz = f.ez - f.z,
          dy = f.ey - f.y,
          length = Math.hypot(dx, dz, dy)
        put(
          this.trace,
          f.x + dx * 0.5,
          f.y + dy * 0.5,
          f.z + dz * 0.5,
          -Math.atan2(dy, Math.hypot(dx, dz)),
          Math.atan2(dx, dz),
          0,
          0.017 * k,
          0.017 * k,
          length,
        )
        continue
      }
      f.x += f.vx * dt
      f.y += f.vy * dt
      f.z += f.vz * dt
      if (f.type === 'ash') {
        f.x += 0.7 * dt
        f.y += 1.2 * dt
        const r = f.size * Math.min(1.4, 3 * k, 1.75 - k)
        if (this.smoke.count < 120 && Math.hypot(f.x - this.cam.position.x, f.z - this.cam.position.z) > 2.5)
          put(this.smoke, f.x, f.y, f.z, k, f.y, k, r, r, r, f.tint)
      } else {
        const r = f.size * k
        if (f.type === 'fire' && this.glow.count < 80)
          put(this.glow, f.x, f.y, f.z, 0, -yaw, 0, r * 10, r * 10, 1, 0xff7e28)
        else f.vy -= dt * 12
        if (this.sparks.count < 220)
          put(this.sparks, f.x, f.y, f.z, k, 0, f.y, r, r * (f.type === 'fire' ? 1.65 : 1.22), r, f.tint)
      }
    }
  }
  render(s, p, input, dt) {
    // Smooth only visual poses between simulation ticks. Bullet tests stay authoritative.
    if (this.follow !== p.id) {
      this.follow = p.id
      this.poses = s.units.map((u) => ({ x: u.x, z: u.z, yaw: u.yaw, cycle: u.cycle }))
      this.kick = 0
    }
    const blend = 1 - Math.exp(-dt * 30)
    for (const u of s.units) {
      const pose = this.poses[u.id]
      const amount = u.hp ? blend : 1
      pose.x += (u.x - pose.x) * amount
      pose.z += (u.z - pose.z) * amount
      const diff = u.yaw - pose.yaw
      pose.yaw += Math.atan2(Math.sin(diff), Math.cos(diff)) * amount
      pose.cycle += (u.cycle - pose.cycle) * amount
    }
    const playerPose = this.poses[p.id]
    const { cam } = this,
      yaw = input.yaw
    const a = Math.sin(yaw),
      b = Math.cos(yaw),
      walk = p.walking ? Math.sin(p.cycle) : 0
    const zoom = input.zoom,
      sh = this.shake
    if (this.breachCount !== s.destroyed.length) {
      this.breachCount = s.destroyed.length
      this.updateCover(s.destroyed)
      this.renderer.shadowMap.needsUpdate = true
    }
    this.aim += ((zoom ? 1 : 0) - this.aim) * (1 - Math.exp(-dt * 17))
    const back = wall(p.x, height(p.x, p.z) + 1.85, p.z, -a, 0, b, 3.58 - 2 * this.aim, s.obstacles)
    const offset = 1.04 - 0.47 * this.aim
    cam.position.set(
      playerPose.x + b * offset - a * back,
      height(p.x, p.z) + (p.crouch ? 1.49 : 2.18) - Math.sin(input.pitch) * back + 0.033 * walk,
      playerPose.z + a * offset + b * back,
    )
    cam.position.y = Math.max(cam.position.y, height(cam.position.x, cam.position.z) + 0.45)
    cam.rotation.set(
      input.pitch + this.kick + (rnd() - 0.45) * sh,
      -yaw + (rnd() - 0.5) * sh,
      walk * 0.007,
      'YXZ',
    )
    this.shake *= Math.exp(-dt * 11)
    this.kick *= Math.exp(-dt * 14)
    this.sky.position.copy(cam.position)
    cam.aspect = innerWidth / innerHeight
    const fov = zoom ? (p.role === 3 ? 24 : 37) : 57
    cam.fov += (fov - cam.fov) * Math.min(1, dt * 15)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    for (const mesh of this.pools) mesh.count = 0
    this.screens(s)
    for (const u of s.units) {
      const { x, z, cycle, yaw: poseYaw } = this.poses[u.id]
      const forward = (x - cam.position.x) * a - (z - cam.position.z) * b
      const lateral = (x - cam.position.x) * b + (z - cam.position.z) * a
      if (
        u !== p &&
        (forward < 0.1 || forward > 57 || Math.abs(lateral) > 1.65 + forward * cam.aspect * 0.65)
      )
        continue
      if (u !== p && forward < back && Math.abs(lateral) < 1.35) continue
      const floor = height(x, z)
      const fall = u.hp ? 0 : clamp((s.tick - u.death) / 14, 0, 1)
      const run = u.walking ? Math.sin(cycle) * (u.crouch ? 0.24 : 0.56) : 0
      const y = floor + 0.855 - 0.68 * fall - (u.crouch ? 0.34 : 0) * (1 - fall) + 0.058 * Math.abs(run)
      const group = this.units[u.side]
      const torso = forward < 14 ? group[u.role + 2] : group[0],
        legs = group[1]
      const facing = u === p ? yaw : poseYaw
      const angle = u.walking && u.hp ? u.moveYaw : facing,
        cs = Math.cos(angle),
        sn = Math.sin(angle)
      put(this.shadow, x, floor + 0.075, z, -1.571, -angle, 0, 1.7, 2.5)
      if (fall) {
        put(this.blood, x, floor + 0.064, z, -1.571, angle, 0.1, 0.59 * fall, 0.81 * fall)
        put(this.blood, x + 0.21, floor + 0.068, z + 0.4, -1.571, angle, 0.2, 0.35 * fall, 0.62 * fall)
      }
      if (u === p && back < 0.9) continue
      const lean = (u.walking ? 0.14 : 0.03) + (u.crouch ? 0.17 : 0)
      const loading = u.load > 0 ? 0.36 * Math.sin(u.load * 1.57) : 0
      put(
        torso,
        x,
        y,
        z,
        fall * 1.51 +
          (u === p ? input.pitch + this.kick : 0) -
          (1 - fall) * (lean + loading) +
          u.recoil * 0.11,
        -facing + run * 0.12,
        fall * 0.13 + loading * 0.7,
      )
      for (const sign of [-1, 1]) {
        const bend = u.crouch ? 1.67 : u.walking ? 0.24 + 0.97 * Math.max(0, sign * Math.cos(cycle)) : 0.14
        const knee = (run * sign + bend * 0.5) * (1 - fall) + fall * 1.56
        const hx = x + sign * 0.129 * cs,
          hz = z + sign * 0.129 * sn
        put(legs, hx, y, hz, knee, -angle, sign * 0.074)
        const stride = 0.425 * Math.sin(knee)
        put(
          this.boots,
          hx + sn * stride + sign * 0.025 * cs,
          y - 0.425 * Math.cos(knee),
          hz - cs * stride + sign * 0.025 * sn,
          knee - bend * (1 - fall),
          -angle,
          0,
        )
      }
    }
    for (const f of s.flags)
      put(
        this.flags,
        f.x + 0.87,
        4.35,
        0,
        0,
        0.12 * Math.sin(s.tick * 0.13),
        0,
        1.71,
        1,
        0.038,
        flagColor(f.owner),
      )
    this.effects(s, dt, yaw)
    for (const mesh of this.pools) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
    this.renderer.render(this.scene, cam)
  }
  project(x, y, z) {
    vec.set(x, y, z).project(this.cam)
    if (vec.z > 1 || vec.z < 0 || Math.abs(vec.x) > 1 || Math.abs(vec.y) > 1) return null
    return { x: ((vec.x + 1) * innerWidth) / 2, y: ((1 - vec.y) * innerHeight) / 2 }
  }
}
