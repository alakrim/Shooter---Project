import * as T from 'three'
import { binary, gunGeometry } from '../army.js'
import { arms, club } from './arms.js'
import { fetched, parse, picture } from './house.js'
import { shared, treat } from './look.js'

// Your own two hands and what is in them. They hang on the camera at a third
// of their size, so they never reach into a wall.
const { PI, abs, exp, max, min, sin } = Math
const clamp = (v, a, b) => max(a, min(b, v))
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
// Up and down again within a stretch of something.
const bump = (a, b, c, d, v) => smooth(a, b, v) * (1 - smooth(c, d, v))
const SMALL = 0.32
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

// Where each thing is held: hip and eye, x y z and a turn about x, y, z.
// `fore` is where the other hand lies, below the bore.
const holds = {
  revolver: { hip: [0.112, -0.142, -0.36, 0.045, 0.13, 0.07], eye: [0, -0.0992, -0.45, 0, 0, 0] },
  trenchgun: { hip: [0.125, -0.165, -0.27, 0.03, 0.075, 0.03], eye: [0, -0.0815, -0.23, 0, 0, 0], fore: [0, -0.012, -0.40], long: 1 },
  berthier: { hip: [0.12, -0.165, -0.27, 0.03, 0.07, 0.03], eye: [0, -0.0885, -0.22, 0, 0, 0], fore: [0, 0.004, -0.33], long: 1 },
  mp18: { hip: [0.12, -0.17, -0.29, 0.03, 0.08, 0.03], eye: [0, -0.0885, -0.25, 0, 0, 0], fore: [0, 0.002, -0.24], long: 1 },
  chauchat: { hip: [0.12, -0.18, -0.29, 0.03, 0.08, 0.03], eye: [0.004, -0.092, -0.25, 0, 0, 0], fore: [0, -0.075, -0.20], long: 1 },
  lewis: { hip: [0.125, -0.19, -0.29, 0.03, 0.08, 0.03], eye: [0.004, -0.115, -0.25, 0, 0, 0], fore: [0, -0.03, -0.30], long: 1 },
}

function flare() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const x = c.getContext('2d')
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 62)
  g.addColorStop(0, '#fff')
  g.addColorStop(0.16, '#ffe9b8')
  g.addColorStop(0.4, '#ff9a3c66')
  g.addColorStop(1, '#ff6a0000')
  x.fillStyle = g
  x.fillRect(0, 0, 128, 128)
  x.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * PI * 2 + ((i * 7919) % 13) * 0.04,
      l = 34 + ((i * 6151) % 29)
    x.beginPath()
    x.moveTo(64 + Math.cos(a - 0.16) * 11, 64 + sin(a - 0.16) * 11)
    x.lineTo(64 + Math.cos(a) * l, 64 + sin(a) * l)
    x.lineTo(64 + Math.cos(a + 0.16) * 11, 64 + sin(a + 0.16) * 11)
    x.fillStyle = '#ffce7a99'
    x.fill()
  }
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  return t
}

export async function createHands() {
  const [file, map, normalMap, guns] = await Promise.all([
    fetched('hands.bin').then(parse),
    picture('hands.webp', { colour: true, repeat: false, half: false }),
    picture('hands-n.jpg', { repeat: false, half: false }),
    binary(new URL('../assets/guns.bin', import.meta.url)),
  ])
  const { head, at, data } = file
  const cut = (Type, [o, n]) => new Type(data.slice(at + o, at + o + n * Type.BYTES_PER_ELEMENT))
  const position = new T.BufferAttribute(cut(Int16Array, head.position), 4),
    normal = new T.BufferAttribute(cut(Int8Array, head.normal), 4, true),
    uv = new T.BufferAttribute(cut(Uint16Array, head.uv), 2, true),
    index = new T.BufferAttribute(cut(Uint16Array, head.index), 1)
  const skin = treat(new T.MeshStandardMaterial({ map, normalMap, normalScale: new T.Vector2(1.1, -1.1), roughness: 1 }), {
    key: 'hands',
    extra: { head: 'uniform vec3 uSpill, uLens;\n', finish: spill },
  })
  const steel = treat(new T.MeshStandardMaterial({ roughness: 0.5 }), {
    packed: false,
    key: 'guns',
    extra: {
      vertexHead: 'attribute vec4 tint; varying vec4 vTint; varying vec3 vRest;\n',
      vertex: (v) => v.replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint = tint; vRest = position * ' + 2 / 32767 + ';'),
      head: 'varying vec4 vTint; varying vec3 vRest; uniform vec3 uSpill, uLens; float worn3;\n',
      fragment: (f) =>
        f
          .replace(
            '#include <color_fragment>',
            `bool wood = vTint.a < 0.3;
            vec3 tone = vTint.rgb * vTint.rgb * (0.4 + 0.6 * vTint.rgb);
            vec4 n1 = texture2D(uNoise, wood ? vec2(vRest.z * 1.1, (vRest.y + vRest.x * 1.3) * 9.0) : vRest.zy * 5.0 + vRest.x * 3.0);
            vec4 n2 = texture2D(uNoise, wood ? vec2(vRest.z * 5.0, (vRest.y - vRest.x) * 38.0) : vec2(vRest.z * 3.0, (vRest.y + vRest.x) * 47.0));
            worn3 = smoothstep(0.56, 0.8, n1.g * 0.6 + n2.r * 0.4);
            tone *= wood ? 0.45 + 0.75 * n1.r * n2.g + 0.35 * n2.r : 0.7 + 0.5 * n1.r;
            tone = mix(tone, wood ? tone * vec3(1.7, 1.45, 1.2) : vec3(0.23, 0.235, 0.24), worn3 * 0.55);
            tone = mix(tone, tone * vec3(0.55, 0.42, 0.3), smoothstep(0.52, 0.75, n1.g) * 0.6);
            diffuseColor.rgb *= tone;`,
          )
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = (vTint.a < 0.3 ? 0.5 : vTint.a > 0.8 ? 0.95 : 0.36) + 0.16 * (n2.g - 0.5) + (vTint.a < 0.3 ? -0.1 : -0.08) * worn3;'),
      finish: spill,
    },
  })

  const group = new T.Group()
  group.scale.setScalar(SMALL)
  const piece = (...names) => {
    const g = new T.Group()
    for (const n of names) {
      const b = new T.BufferGeometry()
      b.setAttribute('position', position)
      b.setAttribute('normal', normal)
      b.setAttribute('uv', uv)
      b.setIndex(index)
      b.setDrawRange(...head.parts[n])
      b.boundingSphere = new T.Sphere(new T.Vector3(), 1e6)
      const m = new T.Mesh(b, skin)
      m.scale.setScalar(head.unit)
      m.frustumCulled = false
      g.add(m)
    }
    g.rotation.order = 'YXZ'
    return g
  }
  const right = piece('right', 'right-sleeve'),
    left = piece('left', 'left-sleeve', 'lamp'),
    under = piece('under', 'under-sleeve')
  // The revolver opens to its side, so the drum hangs on a hinge of its own.
  const pistol = piece('revolver', 'grip', 'ring'),
    hinge = new T.Group(),
    drum = piece('cylinder'),
    rounds = piece('rounds'),
    crane = piece('crane'),
    hammer = piece('hammer')
  const low = 0.0425,
    axis = 0.0685
  hinge.position.set(0, low, 0)
  const turn = new T.Group()
  turn.position.set(0, axis - low, 0)
  drum.position.set(0, -axis, 0)
  rounds.position.set(0, -axis, 0)
  turn.add(drum, rounds)
  crane.position.set(0, -low, 0)
  hinge.add(turn, crane)
  const pin = new T.Group()
  pin.position.set(0, 0.066, 0.008)
  hammer.position.set(0, -0.066, -0.008)
  pin.add(hammer)
  pistol.add(hinge, pin)

  const long = {}
  for (const id in holds) {
    if (id === 'revolver') continue
    const g = gunGeometry(guns, id, 0)
    const whole = new T.Group()
    const add = (geometry) => {
      geometry.boundingSphere = new T.Sphere(new T.Vector3(), 1e6)
      const m = new T.Mesh(geometry, steel)
      m.scale.setScalar(2 / 32767)
      m.frustumCulled = false
      whole.add(m)
      return m
    }
    const plain = new T.BufferGeometry()
    for (const k of ['position', 'normal', 'tint']) plain.setAttribute(k, g.attributes[k])
    plain.setIndex(g.index)
    if (id === 'trenchgun') {
      // The slide is the wood in front of the frame.
      const p = g.attributes.position,
        t = g.attributes.tint,
        rest = [],
        slide = []
      for (let i = 0; i < g.index.count; i += 3) {
        const q = [0, 1, 2].map((k) => g.index.getX(i + k))
        const z = q.reduce((a, k) => a + p.getZ(k), 0) * (2 / 32767 / 3)
        ;(t.getW(q[0]) < 0.3 && z < -0.2 ? slide : rest).push(...q)
      }
      const other = plain.clone()
      plain.setIndex(rest)
      other.setIndex(slide)
      add(plain)
      whole.slide = add(other)
    } else add(plain)
    whole.muzzle = guns.header[id].muzzle
    long[id] = whole
  }
  const gun = new T.Group()
  gun.rotation.order = 'YXZ'
  gun.add(pistol, right, ...Object.values(long))
  const other = new T.Group()
  other.rotation.order = 'YXZ'
  other.add(left)
  gun.add(under)
  group.add(gun, other)

  const fire = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: flare(), transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }))
  fire.frustumCulled = false
  fire.visible = false
  fire.renderOrder = 5
  gun.add(fire)

  const at6 = [0, 0, 0, 0, 0, 0],
    drift = { x: 0, y: 0 },
    was = { yaw: 0, pitch: 0, id: '', slot: 0 },
    v = new T.Vector3()
  let kick = 0,
    kickV = 0,
    since = 9,
    flash = 0,
    drumTurn = 0,
    drumGoal = 0,
    low2 = 0,
    runs = 0,
    work = 0,
    dip = 1,
    time = 0
  const hands = {
    group, gun, other, flash: 0, long: false,
    // In front of the camera, in metres: where the muzzle and the lens are.
    muzzle: new T.Vector3(0.1, -0.08, -0.8),
    lens: new T.Vector3(-0.2, -0.19, -0.42),
    hear(events) {
      for (const e of events) {
        if (e.kind === 'shot') {
          kickV += { revolver: 5.2, trenchgun: 8, berthier: 7, mp18: 2.2, chauchat: 4, lewis: 2.6 }[e.gun]
          since = 0
          flash = 1
          drumGoal++
          fire.rotation.z = Math.random() * 7
        }
        if (e.kind === 'click') drumGoal++
      }
    },
    reset() {
      dip = 1
      since = 9
      was.id = ''
    },
    update(s, dt, look, aim, on, far) {
      const p = s.p,
        item = p.guns[p.slot],
        a = arms[item.id],
        h = holds[item.id]
      time += dt
      since += dt
      // Another weapon: down with this one first, then up with the next.
      if (was.id !== item.id && (dip > 0.94 || !was.id)) {
        was.id = item.id
        for (const id in long) long[id].visible = id === item.id
        const short = item.id === 'revolver'
        pistol.visible = short
        left.visible = short
        under.visible = !short
        hands.long = !short
      }
      const shown = holds[was.id] ?? h,
        self = arms[was.id] ?? a
      const hide = was.id !== item.id || s.over ? 1 : 0
      dip += (hide - dip) * (1 - exp(-dt * (hide ? 17 : 8)))

      // The hands follow the eyes a little late.
      const k = 1 / max(dt, 0.004)
      const dy = clamp(Math.atan2(sin(look.yaw - was.yaw), Math.cos(look.yaw - was.yaw)) * k, -6, 6),
        dp = clamp((look.pitch - was.pitch) * k, -5, 5)
      was.yaw = look.yaw
      was.pitch = look.pitch
      const soft = 1 - exp(-dt * 9)
      drift.x += (dy * 0.011 - drift.x) * soft
      drift.y += (dp * 0.01 - drift.y) * soft
      kickV += (-kick * 260 - kickV * 21) * min(dt, 0.03)
      kick += kickV * min(dt, 0.03)
      runs += ((p.running ? 1 : 0) - runs) * (1 - exp(-dt * 8))
      work += ((p.act ? 1 : 0) - work) * (1 - exp(-dt * 9))
      const swap = p.swap > 0 && p.swap > 0.6 ? 1 : 0
      low2 += (swap - low2) * (1 - exp(-dt * 10))

      const bob = (look.bob ?? p.bob) * PI,
        step = min(1, p.moving * 1.5) * (1 - aim * 0.85)
      for (let i = 0; i < 6; i++) at6[i] = shown.hip[i] + (shown.eye[i] - shown.hip[i]) * aim
      const calm = 1 - aim * 0.8
      at6[0] += sin(bob) * 0.011 * step - drift.x * calm + sin(time * 0.9) * 0.0012
      at6[1] += -abs(Math.cos(bob)) * 0.011 * step + 0.006 * step + drift.y * calm + sin(time * 1.5) * 0.0016 * calm
      at6[4] -= drift.x * 1.6 * calm
      at6[3] += drift.y * 1.4 * calm
      at6[5] += sin(bob) * 0.02 * step
      // Recoil: back, up, and a twist of the wrist.
      at6[2] += kick * 0.22
      at6[3] += kick * (shown.long ? 0.5 : 1.5) * (1 - aim * 0.45)
      at6[1] += kick * 0.03
      // Running: across the body.
      at6[0] += runs * -0.02
      at6[1] -= runs * 0.05
      at6[4] += runs * (shown.long ? 0.75 : 0.35)
      at6[3] -= runs * (shown.long ? 0.25 : 0.4)
      at6[1] -= (work * 0.16 + dip * 0.34 + low2 * 0.2) * 1
      at6[3] -= work * 0.5 + dip * 0.8
      // A blow with whatever is in the hand.
      if (p.swing > 0) {
        const q = 1 - p.swing / club.every
        const back = bump(0, 0.14, 0.15, 0.24, q),
          hit = bump(0.15, 0.27, 0.36, 0.85, q)
        at6[0] += back * 0.06 - hit * 0.13
        at6[1] += back * 0.09 - hit * 0.02
        at6[2] += back * 0.08 - hit * 0.2
        at6[3] += back * 0.7 - hit * 0.55
        at6[4] += hit * 0.75
        at6[5] += hit * 0.5
      }
      // Loading.
      const q = p.load > 0 && was.id === item.id ? 1 - p.load / self.reload : -1
      let open = 0,
        reach = 0,
        slide = 0,
        bolt = 0
      if (q >= 0) {
        if (was.id === 'revolver') {
          const w = bump(0, 0.13, 0.84, 1, q)
          open = bump(0.1, 0.2, 0.76, 0.84, q)
          at6[0] -= w * 0.055
          at6[1] += w * 0.035
          at6[2] += w * 0.05
          at6[3] += w * (0.42 + bump(0.2, 0.28, 0.32, 0.42, q) * 0.75)
          at6[4] += w * 0.2
          at6[5] += w * 0.75
          reach = w
          at6[1] += (sin(q * 60) * 0.0035 + sin(q * 38) * 0.002) * bump(0.42, 0.48, 0.7, 0.76, q)
        } else {
          const w = self.shells ? 1 : bump(0, 0.12, 0.87, 1, q)
          at6[0] -= w * 0.035
          at6[1] += w * 0.02
          at6[3] += w * 0.24
          at6[4] += w * 0.22
          at6[5] += w * (self.shells ? 0.55 : 0.4)
          reach = self.shells ? bump(0.05, 0.4, 0.62, 0.98, q) : bump(0.1, 0.24, 0.62, 0.8, q)
          at6[1] -= (bump(0.55, 0.62, 0.63, 0.72, q) + bump(0.78, 0.83, 0.84, 0.92, q)) * 0.014
          if (was.id === 'berthier') bolt = bump(0.03, 0.1, 0.12, 0.2, q) + bump(0.78, 0.86, 0.88, 0.96, q)
        }
      }
      // Working the action after a shot.
      if (since < a.every && was.id === item.id) {
        if (was.id === 'trenchgun') slide = bump(0.22, 0.4, 0.42, 0.66, since)
        if (was.id === 'berthier') {
          bolt = bump(0.28, 0.5, 0.62, 0.95, since)
          at6[5] -= bolt * 0.16
          at6[3] += bolt * 0.05
          at6[2] += bump(0.42, 0.56, 0.6, 0.8, since) * 0.03
        }
      }
      gun.position.set(at6[0], at6[1], at6[2])
      gun.rotation.set(at6[3], at6[4], at6[5])
      right.position.set(bolt * 0.022, bolt * 0.055, bolt * -0.075 + bump(0.4, 0.55, 0.62, 0.8, since) * (was.id === 'berthier' ? 0.07 : 0))
      right.rotation.z = -bolt * 0.35
      if (long.trenchgun.slide) long.trenchgun.slide.position.z = slide * 0.085
      if (shown.long) {
        const f = shown.fore
        under.position.set(f[0] - reach * 0.05, f[1] - reach * 0.17, f[2] + slide * 0.085 + reach * 0.16)
        under.rotation.set(-reach * 0.5, 0, reach * 0.3)
      } else {
        hinge.rotation.z = -open * 1.45
        // The old ones slide out of their own weight, the new ones go in.
        const fell = max(0, q - 0.25) * self.reload
        rounds.position.z = q < 0 ? 0 : q < 0.5 ? min(0.4, 4.2 * fell * fell) : 0.07 * (1 - smooth(0.55, 0.68, q))
        rounds.visible = q < 0.45 || q > 0.55
        drumTurn += (drumGoal - drumTurn) * (1 - exp(-dt * 26))
        turn.rotation.z = drumTurn * (PI / 3)
        const cocked = since < 0.3 ? bump(0.05, 0.14, 0.2, 0.26, since) : 0
        pin.rotation.x = 0.55 * max(cocked, 0)
      }

      // The other hand and its lamp.
      const l = [-0.158, -0.152, -0.35, 0.02, -0.1, 0.03]
      l[0] += aim * 0.03 - drift.x * 0.8 + sin(bob + 0.5) * 0.009 * step
      l[1] += -abs(Math.cos(bob + 0.4)) * 0.012 * step + 0.006 * step + drift.y * 0.8 + sin(time * 1.3 + 1) * 0.002 - runs * 0.03
      l[4] -= drift.x * 1.3
      l[3] += drift.y * 1.2
      l[0] += reach * 0.07
      l[2] += reach * 0.05
      l[4] -= reach * 0.35
      l[1] -= dip * 0.3 + low2 * 0.24 + work * 0.03 + (p.lamp ? 0 : 0.03)
      l[3] -= dip * 0.5
      other.position.set(l[0], l[1], l[2])
      other.rotation.set(l[3], l[4], l[5])
      // With a long gun the lamp hangs on the chest.
      if (hands.long) hands.lens.lerp(v.set(-0.05, -0.27, -0.12), 1 - exp(-dt * 6))
      else hands.lens.lerp(v.set(l[0], l[1] - 0.045, l[2] - 0.05), 1 - exp(-dt * 20))

      shared.uLens.value.copy(hands.lens).multiplyScalar(SMALL)

      const len = was.id === 'revolver' ? 0.205 : long[was.id]?.muzzle ?? 0.7,
        up = was.id === 'revolver' ? 0.0785 : 0.052
      hands.muzzle.set(0, up, -len).applyEuler(gun.rotation).add(gun.position)
      flash = max(0, flash - dt / 0.055)
      hands.flash = flash
      fire.visible = flash > 0.05
      fire.position.set(0, up, -len - 0.05)
      fire.scale.setScalar((was.id === 'revolver' ? 0.26 : was.id === 'trenchgun' ? 0.42 : 0.3) * (0.6 + 0.5 * flash))
      fire.material.opacity = min(1, flash * 1.6)
      // How much of the light finds its way back.
      const back = on * (0.16 + 0.5 / (0.8 + far * 0.55))
      shared.uSpill.value.setRGB(1, 0.86, 0.68).multiplyScalar(back * 2.6 + 0.012)
      if (flash > 0) {
        shared.uSpill.value.r += flash * 2.6
        shared.uSpill.value.g += flash * 1.7
        shared.uSpill.value.b += flash * 0.9
      }
    },
  }
  return hands
}
