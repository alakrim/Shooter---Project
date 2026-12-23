import * as T from 'three'
import { eye, kinds, lampAt, mains, rise } from './sim.js'
import { hit, ray } from './ground.js'
import { map, roomOf, ways } from './plan.js'
import { blotches, company, cookie, free, shared, treat } from './look.js'
import { nineOf } from './senses.js'
import { createMate } from './mate.js'
import { loadHouse, visible } from './house.js'
import { furnish } from './room.js'
import { createDead } from './dead.js'
import { createHands } from './hands.js'
import { createFx } from './fx.js'
import { createShafts } from './shafts.js'
import { createSky, guns } from './sky.js'

// What you see down there. The rules live in sim.js; this only looks at them.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

const finish = {
  uniforms: { tMap: { value: null }, uTime: { value: 0 }, uHurt: { value: 0 }, uDark: { value: 0 }, uSize: { value: new T.Vector2(1, 1) }, uGrain: { value: 0.055 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tMap; uniform float uTime, uHurt, uDark, uGrain; uniform vec2 uSize; varying vec2 vUv;
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main() {
      vec2 d = vUv - 0.5;
      float r = dot(d, d);
      // The edges of a wide glass: colours part, corners go.
      vec2 off = d * r * 0.012;
      vec3 c = vec3(texture2D(tMap, vUv + off).r, texture2D(tMap, vUv).g, texture2D(tMap, vUv - off).b);
      float grey = dot(c, vec3(0.3, 0.55, 0.15));
      // Shadows lean blue-green, lights keep their warmth.
      c = mix(c, vec3(grey) * vec3(0.92, 1.0, 1.03), 0.28 * (1.0 - smoothstep(0.1, 0.6, grey)));
      c *= 1.0 - smoothstep(0.12, 0.62, r) * 0.72;
      float edge = smoothstep(0.05, 0.42, r + uHurt * 0.12);
      c = mix(c, vec3(grey * 0.55 + 0.05, grey * 0.05, grey * 0.04), edge * uHurt);
      c *= 1.0 - uDark;
      float g = hash(floor(vUv * uSize) + fract(uTime * 7.13) * 511.0) - 0.5;
      c += g * uGrain * (0.35 + 0.65 * (1.0 - grey));
      gl_FragColor = vec4(c, 1.0);
    }`,
}

// `two`: somebody comes along, with a body and a lamp of his own.
export async function createView(renderer, progress, two = false) {
  company.on = two
  const scene = new T.Scene()
  scene.background = new T.Color(0, 0, 0)
  const camera = new T.PerspectiveCamera(60, 1, 0.02, 60)
  camera.rotation.order = 'YXZ'
  scene.add(camera)
  shared.uNoise.value = blotches()

  const part = [0, 0, 0],
    say = (i) => (k) => {
      part[i] = k
      progress?.(part[0] * 0.45 + part[1] * 0.2 + part[2] * 0.35)
    }
  const [[house, room], dead, hands] = await Promise.all([
    loadHouse(say(0)).then(async (h) => [h, await furnish(h.surfaces, say(1))]),
    createDead(renderer, say(2)),
    createHands(),
  ])
  const beam = cookie(),
    mate = two ? await createMate(renderer, hands, beam) : null
  room.arm(hands.lying())
  scene.add(house.group, room.group, dead.group)
  const sky = createSky(),
    shafts = createShafts()
  scene.add(shafts.group)
  shared.uLast.value.setRGB(...(map.fall ? [0.8, 0.88, 1] : [1, 0.72, 0.42]))
  if (sky) scene.add(sky)
  camera.add(hands.group)
  const fx = createFx()
  scene.add(fx.group)

  // --- the lamp
  const lamp = new T.SpotLight(0xffe6c2, 0, 32, 0.56, 0.35, 1.4)
  lamp.castShadow = true
  lamp.shadow.mapSize.set(1024, 1024)
  lamp.shadow.camera.near = 0.12
  lamp.shadow.camera.far = 24
  lamp.shadow.bias = -0.0012
  lamp.shadow.normalBias = 0.012
  lamp.map = beam
  if (mate) scene.add(mate.group, mate.lamp, mate.lamp.target, mate.bounce)
  scene.add(lamp, lamp.target)
  // What the lit wall gives back to the room, and the flash of a shot.
  const bounce = new T.PointLight(0xffd9b0, 0, 9, 1.6)
  scene.add(bounce)

  // --- the glass
  const target = new T.WebGLRenderTarget(4, 4, { samples: 4, colorSpace: T.NoColorSpace, stencilBuffer: false })
  target.texture.generateMipmaps = false
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ ...finish, depthTest: false, depthWrite: false, toneMapped: false }))
  quad.frustumCulled = false
  const flat = new T.Scene()
  flat.add(quad)
  const still = new T.OrthographicCamera()
  const post = quad.material.uniforms
  post.tMap.value = target.texture

  const held = { yaw: 0, pitch: 0, set: false }
  const p3 = new T.Vector3(),
    dir = new T.Vector3()
  let day = 0,
    dust = 0
  // The rooms his lamp reaches. `his` says which walls stand in its way.
  const near = {
    rooms: new Set(), touch: false, own: lamp,
    his: (id) => (id.startsWith('way:') ? ways.some((w) => 'way:' + w.id === id && (near.rooms.has(w.a) || near.rooms.has(w.b))) : near.rooms.has(id)),
  }
  const view = {
    scene, camera, house, room, dead, hands, fx, lamp, mate, bounce, post, held, rooms: new Set(), scale: 1, wide: 1, far: 5, near: 1, aim: 0, down: 0, low: 0, jolt: { x: 0, y: 0, vx: 0, vy: 0 },
    resize(w, h, ratio) {
      camera.aspect = w / h
      view.fov = clamp(62 - (w / h - 1.4) * 9, 50, 74)
      camera.fov = view.fov
      camera.updateProjectionMatrix()
      const k = Math.min(1, Math.sqrt(1.5e6 / (w * h * ratio * ratio))) * ratio * view.scale
      target.setSize(Math.round(w * k), Math.round(h * k))
      post.uSize.value.set(target.width, target.height)
    },
    // Where the player looks from, and where the lamp points: a little late.
    // `look` carries the smooth place between two steps of the rules.
    place(s, dt, look) {
      const p = s.p,
        bob = look.bob ?? p.bob
      const swing = Math.sin(bob * Math.PI),
        lift = Math.abs(Math.cos(bob * Math.PI))
      const k = Math.min(1, p.moving * 1.4) * (1 - view.aim * 0.7)
      // Knocks from recoil and claws come back by themselves.
      const j = view.jolt
      for (const a of ['x', 'y']) {
        j['v' + a] += (-j[a] * 190 - j['v' + a] * 19) * Math.min(dt, 0.03)
        j[a] += j['v' + a] * Math.min(dt, 0.03)
      }
      view.down += ((s.over === 'dead' ? 1 : 0) - view.down) * (1 - Math.exp(-dt * 4.5))
      view.low += ((p.down > 0 && !p.out ? 1 : 0) - view.low) * (1 - Math.exp(-dt * (p.down > 0 ? 7 : 3.4)))
      const f = view.fov * (1 - view.aim * 0.2)
      if (Math.abs(f - camera.fov) > 0.01) {
        camera.fov = f
        camera.updateProjectionMatrix()
      }
      camera.position.set((look.x ?? p.x) + Math.cos(look.yaw) * swing * 0.016 * k, eye - 0.035 * k + lift * 0.035 * k - view.down * (1 - view.low) * 1.32 - view.low * 1.08, (look.z ?? p.z) + Math.sin(look.yaw) * swing * 0.016 * k)
      camera.rotation.set(look.pitch + j.y + view.down * 0.35, -look.yaw - j.x, swing * 0.004 * k + view.down * 1.05 + view.low * 0.13 + j.x * 0.6)
      if (!held.set) Object.assign(held, { yaw: look.yaw, pitch: look.pitch, set: true })
      const lag = 1 - Math.exp(-dt * 13)
      held.yaw = wrap(held.yaw + wrap(look.yaw - held.yaw) * lag)
      held.pitch += (look.pitch - held.pitch) * lag
      const yaw = held.yaw + swing * 0.012 * k,
        pitch = held.pitch - 0.02 + (lift - 0.6) * 0.014 * k
      camera.updateMatrixWorld()
      hands.update(s, dt, look, view.aim, view.on ?? 1, view.far)
      // Just in front of the glass, but never inside a wall.
      lamp.position.copy(hands.lens)
      lamp.position.z = Math.max(-0.24, lamp.position.z)
      lamp.position.applyMatrix4(camera.matrixWorld)
      dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
      lamp.target.position.copy(lamp.position).add(p3.copy(dir).multiplyScalar(4))
      lamp.target.updateMatrixWorld()
      shared.uLamp.value.copy(lamp.position)
      shared.uBeam.value.copy(dir)
      shared.uEye.value.copy(camera.position)
    },
    light(s, dt) {
      const now = s.time
      // An old cell: steady most of the time, never quite.
      const on = lampAt(s) * (0.94 + 0.06 * Math.sin(now * 23) * Math.sin(now * 7.3)) * (s.p.cell < 0.2 && Math.sin(now * 31) + Math.sin(now * 13.7) > 1.55 ? 0.35 : 1)
      view.on = on
      // The eye settles on what is lit.
      let want = clamp(0.3 + view.far * 0.185, 0.42, 1.9)
      const mine = s.p.id
      for (const u of [...s.dead, nineOf(s), two && s.men[1 - mine]]) {
        if (!u) continue
        const dx = u.x - s.p.x,
          dz = u.z - s.p.z,
          d = Math.hypot(dx, dz)
        const ahead = (dx * dir.x + dz * dir.z) / Math.max(d, 0.1)
        if (d >= 7 || ahead <= 0.93) continue
        // The comrade is no reason to go blind: only as far as he stands in the middle of it.
        if (u.guns) want += (Math.min(want, (u.down || u.out ? 0.02 : 0.4) + d * 0.105) - want) * clamp((ahead - 0.95) / 0.045, 0, 1)
        else want = Math.min(want, (u.state === 'sleep' ? 0.16 : 0.09) + d * 0.105)
      }
      view.wide += (want - view.wide) * (1 - Math.exp(-dt * 3.4))
      lamp.intensity = 62 * on * view.wide
      const far = ray(lamp.position.x, lamp.position.y, lamp.position.z, dir.x, dir.y, dir.z, 14, s.doors, true)
      const box = hit.box
      view.far = far
      const back = Math.min(far * 0.86, Math.max(0.1, far - 0.45))
      bounce.position.copy(lamp.position).addScaledVector(dir, back)
      const spread = 1 / (0.7 + far * far * 0.12)
      bounce.intensity = 1.5 * on * spread * (box?.prop !== undefined ? 0.6 : 1)
      bounce.color.setHex(0xffd9b0)
      if (hands.flash > 0) {
        bounce.position.copy(hands.muzzle).applyMatrix4(camera.matrixWorld)
        // A jet burns out in the room, not at the end of the pipe.
        const jet = s.p.guns[s.p.slot].id === 'flame'
        if (jet) bounce.position.addScaledVector(dir, Math.min(1.7, far * 0.5))
        bounce.intensity = (jet ? 20 : 26) * hands.flash
        bounce.color.setHex(0xffb060)
      }
      dust = s.lift === 'dead' ? 0 : dust * Math.exp(-dt / 24)
      shared.uHaze.value.copy(lamp.color).multiplyScalar(0.0062 * on * (1 + 3.4 * dust))
      shared.uTime.value = now
      shared.uGuns.value = guns(now).bright * 1.5
      const lit = mains(s)
      const flicker = Math.sin(now * 17) + Math.sin(now * 5.3) > -0.6 ? 1.35 : 0.14
      // An engine that has run for two years without anybody seeing to it.
      const uneven = map.current ? 0.93 + 0.07 * Math.sin(now * 2.3) - (Math.sin(now * 0.71) + Math.sin(now * 0.43) > 1.8 ? 0.55 : 0) : 1
      // In the quarry no lamp fails. The last layer is the morning, once the road is open.
      day += ((map.fall && s.lift === 'here' ? 1 : 0) - day) * (1 - Math.exp(-dt * 0.5))
      shared.uGlow.value.set(0.41, lit ? 1.5 * uneven : 0, 0.5 + 0.07 * Math.sin(now * 9) + 0.05 * Math.sin(now * 23.7), map.fall ? 1.5 * day : lit ? flicker : 0)
      shared.uDay.value = day
    },
    cull(s, look) {
      // What his lamp can reach, and whether any of it is before your eyes.
      const o = mate && s.men.find((m) => m !== s.p)
      if (o) near.rooms = new Set(visible(o.x, o.z, o.yaw, Math.min(Math.PI, 0.68 / Math.max(0.2, Math.cos(o.pitch))), s.doors))
      const half = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) + 0.12
      // Looking steeply up or down widens what the corners see.
      const seen = visible(s.p.x, s.p.z, look.yaw, Math.min(Math.PI, half / Math.max(0.2, Math.cos(look.pitch))), s.doors)
      for (const id in house.byRoom) house.byRoom[id].visible = seen.has(id)
      for (const w of ways) house.byRoom['way:' + w.id].visible = seen.has(w.a) || seen.has(w.b)
      view.rooms = seen
      if (sky) sky.visible = [...seen].some((id) => roomOf[id].sky || roomOf[id].windows || roomOf[id].open || (map.fall && s.lift !== 'dead' && id === map.shaft.room))
      room.show(s, seen, camera, look.yaw)
      if (o) {
        near.touch = [...near.rooms].some((id) => seen.has(id))
      } else near.touch = false
      shafts.show(seen, day)
    },
    hear(events, s) {
      if (map.fall && events.some((e) => e.kind === 'lift' && e.how === 'called')) {
        dust = 1
        view.jolt.vy -= 1.5
        view.jolt.vx += 1.1
      }
      dead.hear(events, s)
      hands.hear(two ? events.filter((e) => e.man === undefined || e.man === s.p.id) : events)
      mate?.hear(events, s)
      fx.hear(events, s, view)
    },
    clear() {
      dead.clear()
      mate?.clear()
      hands.reset()
      fx.clear()
      Object.assign(view.jolt, { x: 0, y: 0, vx: 0, vy: 0 })
      held.set = false
      view.down = view.aim = view.low = 0
    },
    // Everything that moves by itself.
    update(s, dt) {
      dead.update(s, dt, camera.position, view.rooms)
      mate?.update(s, dt, camera, view.rooms)
      fx.update(s, dt, view)
    },
    draw(r, s) {
      post.uTime.value = s.time % 60
      mate?.shade(r, scene, s, house, near)
      r.shadowMap.needsUpdate = true
      r.setRenderTarget(target)
      r.render(scene, camera)
      r.setRenderTarget(null)
      r.render(flat, still)
    },
    // Everything and everybody once, very small, while the page still says what
    // is down there. Nothing has to be made when he stands in the doorway.
    async warm(r, s) {
      const p = s.p,
        look = { yaw: p.yaw, pitch: 0, x: p.x, z: p.z, bob: 0 }
      s.dead.length = 0
      Object.keys(kinds).forEach((k, i) => rise(s, k, p.x - 1.5 + i * 0.6, p.z - 3, 'hunt', { yaw: Math.PI }))
      s.nine = { ...s.dead[0], id: -9, kind: 'nine', state: 'stand', z: p.z - 4 }
      view.place(s, 0.016, look)
      view.light(s, 0.016)
      view.cull(s, look)
      view.update(s, 0.016)
      r.setRenderTarget(target)
      await r.compileAsync(scene, camera)
      r.setRenderTarget(null)
      const was = []
      scene.traverse((o) => {
        if (o.isLight || o === scene) return
        was.push([o, o.visible, o.frustumCulled, o.count])
        o.visible = true
        o.frustumCulled = false
        if (o.isInstancedMesh && !o.count) o.count = 1
      })
      target.setSize(64, 36)
      view.draw(r, s)
      for (const [o, v, f, n] of was) {
        o.visible = v
        o.frustumCulled = f
        if (o.isInstancedMesh) o.count = n
      }
      view.clear()
    },
    dispose() {
      free(scene, flat, target, ...dead.paints, ...(mate?.paints ?? []))
      scene.clear()
    },
  }
  return view
}
export { treat }
