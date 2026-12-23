// Live AAA menu backdrop engine.
// Renders two full-bleed animated scenes behind the front & zombie screens:
//   - classical: cratered no-man's-land with active artillery blasts, gunfire muzzle flashes,
//                tracers, falling flares, drifting smoke and rain (zero characters).
//   - zombie:    dark underground mill cellar with a failing overhead tungsten fixture,
//                erratic blackouts, swaying dust cone, wet-floor reflections and socket sparks.

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
const lerp = (a, b, t) => a + (b - a) * t
const rand = (lo, hi) => lo + Math.random() * (hi - lo)

// Normalized image-space coordinates matched to classical-front.webp (1344x756)
const BLAST_SITES = [
  { x: 0.34, y: 0.43, scale: 0.72 },
  { x: 0.46, y: 0.41, scale: 0.85 },
  { x: 0.56, y: 0.44, scale: 0.96 },
  { x: 0.64, y: 0.4, scale: 0.88 },
  { x: 0.78, y: 0.38, scale: 0.92 },
  { x: 0.87, y: 0.41, scale: 1.05 },
  { x: 0.93, y: 0.36, scale: 0.84 },
  { x: 0.51, y: 0.52, scale: 1.18 },
  { x: 0.72, y: 0.49, scale: 1.12 },
  { x: 0.83, y: 0.53, scale: 1.22 },
]

// Concealed trench / crater gunfire pits (left side vs right ridge — zero characters)
const GUN_PITS_LEFT = [
  { x: 0.25, y: 0.47 },
  { x: 0.33, y: 0.51 },
  { x: 0.41, y: 0.48 },
  { x: 0.38, y: 0.57 },
]
const GUN_PITS_RIGHT = [
  { x: 0.65, y: 0.41 },
  { x: 0.76, y: 0.4 },
  { x: 0.84, y: 0.44 },
  { x: 0.91, y: 0.38 },
  { x: 0.7, y: 0.47 },
]

// Normalized image-space anchor coordinates matched to zombie-room.webp (1344x756)
const ZOMBIE_LAMP = { x: 0.663, y: 0.244 }
const ZOMBIE_SOCKET = { x: 0.664, y: 0.168 }
const ZOMBIE_PUDDLES = [
  { x: 0.585, y: 0.76, rx: 0.13, ry: 0.042 },
  { x: 0.68, y: 0.84, rx: 0.11, ry: 0.036 },
]

function loadImage(src) {
  const img = new Image()
  img.decoding = 'async'
  img.src = src
  return img
}

// Soft irregular wispy smoke puff sprite (avoids flat dark circle artifacts on shell plumes)
function makeSmokeSprite(warm = false) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  let seed = warm ? 9137 : 4219
  const next = () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
  for (let i = 0; i < 36; i++) {
    const a = next() * Math.PI * 2
    const dist = Math.pow(next(), 1.35) * 32
    const x = 64 + Math.cos(a) * dist
    const y = 64 + Math.sin(a) * dist * 0.82
    const r = (36 - dist * 0.65) * (0.45 + next() * 0.6)
    const grad = g.createRadialGradient(x, y, 0, x, y, r)
    if (warm) {
      grad.addColorStop(0, 'rgba(215, 118, 52, 0.24)')
      grad.addColorStop(0.5, 'rgba(92, 54, 38, 0.12)')
      grad.addColorStop(1, 'rgba(40, 34, 32, 0)')
    } else {
      const shade = Math.round(54 + next() * 34)
      grad.addColorStop(0, `rgba(${shade}, ${shade + 4}, ${shade + 8}, 0.22)`)
      grad.addColorStop(0.55, `rgba(${shade - 10}, ${shade - 8}, ${shade - 4}, 0.1)`)
      grad.addColorStop(1, 'rgba(30, 34, 38, 0)')
    }
    g.fillStyle = grad
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
  }
  return c
}

export function createMenuBackdrop(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false })
  const classicalImg = loadImage('./classical-front.webp')
  const zombieImg = loadImage('./zombie-room.webp')
  const smokeCool = makeSmokeSprite(false)
  const smokeWarm = makeSmokeSprite(true)
  const reducedMotion = matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

  // Active target mode: 'classical' | 'zombie'
  let targetMode = 'classical'
  let blend = 0 // 0 = classical, 1 = zombie
  let lobbyZoom = 0 // subtle zoom-in when stepping inside the Zombie room screen
  let targetZoom = 0
  let running = false
  let raf = 0
  let lastTime = 0
  let clock = 0

  // Viewport sizing
  let vw = 1280
  let vh = 720

  // Classical battle simulation state
  const blasts = []
  const smoke = []
  const sparks = []
  const tracers = []
  const flashes = []
  const embers = Array.from({ length: 34 }, () => ({
    x: rand(0.2, 1.04),
    y: rand(0.15, 0.85),
    vx: rand(-0.022, -0.006),
    vy: rand(-0.024, -0.007),
    size: rand(0.9, 2.3),
    phase: rand(0, Math.PI * 2),
    life: rand(0.2, 1),
  }))
  const rain = Array.from({ length: 78 }, () => ({
    x: rand(0, 1),
    y: rand(0, 1),
    len: rand(0.022, 0.055),
    speed: rand(0.85, 1.45),
    alpha: rand(0.06, 0.18),
  }))
  const mist = Array.from({ length: 7 }, (_, i) => ({
    x: (i / 7) * 1.3 - 0.15,
    y: rand(0.36, 0.68),
    w: rand(0.26, 0.45),
    h: rand(0.07, 0.14),
    vx: rand(-0.011, -0.004),
    alpha: rand(0.08, 0.17),
  }))
  let nextBlast = 0.55
  let nextBurst = 0.35
  let nextFlare = 4.2
  let activeBurst = null
  let flare = null
  let shake = 0
  let skyFlash = 0
  let skyFlashX = 0.65

  // Zombie failing-light state machine
  const zDust = Array.from({ length: 42 }, () => ({
    x: rand(0.45, 0.85),
    y: rand(0.22, 0.88),
    vx: rand(-0.004, 0.004),
    vy: rand(-0.007, 0.003),
    r: rand(0.7, 2.0),
    phase: rand(0, Math.PI * 2),
  }))
  const zSparks = []
  let zState = 'dim' // 'dim' | 'sputter' | 'blackout' | 'surge'
  let zStateTimer = 1.6
  let zPower = 0.72
  let zFilament = 0.72
  let zSubFlicker = 0
  let zSwinging = 0

  function resize() {
    const dpr = Math.min(1.5, window.devicePixelRatio || 1)
    vw = Math.max(320, Math.round((canvas.clientWidth || window.innerWidth) * dpr))
    vh = Math.max(200, Math.round((canvas.clientHeight || window.innerHeight) * dpr))
    if (canvas.width !== vw || canvas.height !== vh) {
      canvas.width = vw
      canvas.height = vh
    }
  }

  // Computes object-fit: cover rectangle in canvas pixels for a 16:9 plate with subtle drift/zoom
  function coverRect(img, driftX, driftY, zoomExtra = 0) {
    const iw = img.naturalWidth || 1344
    const ih = img.naturalHeight || 756
    const scale = Math.max(vw / iw, vh / ih) * (1.035 + zoomExtra)
    const w = iw * scale
    const h = ih * scale
    const x = (vw - w) * 0.5 + driftX
    const y = (vh - h) * 0.5 + driftY
    return { x, y, w, h }
  }

  function spawnBlast(preferredSite) {
    const site = preferredSite ?? BLAST_SITES[Math.floor(Math.random() * BLAST_SITES.length)]
    const x = site.x + rand(-0.035, 0.035)
    const y = site.y + rand(-0.02, 0.02)
    const scale = site.scale * rand(0.84, 1.18)
    blasts.push({ x, y, scale, age: 0, duration: rand(0.72, 1.05) })
    skyFlash = Math.max(skyFlash, 0.55 * scale)
    skyFlashX = x
    if (!reducedMotion) shake = Math.max(shake, (scale > 0.98 ? 5.2 : 2.6) * scale)

    // Wispy earth & cordite smoke puffs rising from the blast
    const puffCount = Math.round(5 + scale * 3)
    for (let i = 0; i < puffCount; i++) {
      smoke.push({
        x: x + rand(-0.015, 0.015) * scale,
        y: y + rand(-0.01, 0.004) * scale,
        vx: rand(-0.018, 0.002),
        vy: rand(-0.044, -0.018) * scale,
        r: rand(0.014, 0.026) * scale,
        grow: rand(0.011, 0.02) * scale,
        rot: rand(0, Math.PI * 2),
        vrot: rand(-0.45, 0.45),
        age: 0,
        life: rand(2.2, 4.1),
        glow: 1,
      })
    }

    // Incandescent shrapnel & dirt sparks arching outward
    const sparkCount = Math.round(14 + scale * 14)
    for (let i = 0; i < sparkCount; i++) {
      const ang = rand(-Math.PI * 0.88, -Math.PI * 0.12)
      const spd = rand(0.06, 0.24) * scale
      sparks.push({
        x,
        y,
        vx: Math.cos(ang) * spd * 0.72,
        vy: Math.sin(ang) * spd,
        age: 0,
        life: rand(0.45, 1.25),
        size: rand(1.1, 2.7),
        hot: Math.random() > 0.25,
      })
    }
  }

  function spawnGunfireShot(fromLeft) {
    const origins = fromLeft ? GUN_PITS_LEFT : GUN_PITS_RIGHT
    const targets = fromLeft ? GUN_PITS_RIGHT : GUN_PITS_LEFT
    const src = origins[Math.floor(Math.random() * origins.length)]
    const dst = targets[Math.floor(Math.random() * targets.length)]
    const ox = src.x + rand(-0.022, 0.022)
    const oy = src.y + rand(-0.014, 0.014)
    const tx = dst.x + rand(-0.06, 0.06)
    const ty = dst.y + rand(-0.05, 0.035)

    flashes.push({
      x: ox,
      y: oy,
      age: 0,
      life: rand(0.06, 0.11),
      size: rand(0.018, 0.034),
      dir: fromLeft ? 1 : -1,
    })

    // Most rounds throw a visible tracer streak low across the valley
    if (Math.random() < 0.82) {
      tracers.push({
        x0: ox,
        y0: oy,
        x1: tx,
        y1: ty,
        age: 0,
        life: rand(0.16, 0.34),
        warm: fromLeft,
        ricochet: Math.random() < 0.24,
      })
    }
  }

  function spawnZombieSparks(count = 14) {
    for (let i = 0; i < count; i++) {
      const ang = rand(Math.PI * 0.15, Math.PI * 0.85)
      const spd = rand(0.03, 0.16)
      zSparks.push({
        x: ZOMBIE_SOCKET.x + rand(-0.008, 0.008),
        y: ZOMBIE_SOCKET.y + rand(0.0, 0.055),
        vx: Math.cos(ang) * spd * (Math.random() < 0.5 ? -1 : 1),
        vy: Math.sin(ang) * spd * 0.55 - rand(0.01, 0.05),
        age: 0,
        life: rand(0.35, 0.95),
        size: rand(1.0, 2.4),
      })
    }
  }

  function triggerZombieSurge() {
    zState = 'sputter'
    zStateTimer = rand(0.85, 1.35)
    zPower = 1.2
    spawnZombieSparks(22)
  }

  function updateClassical(dt) {
    // Artillery cadence
    nextBlast -= dt
    if (nextBlast <= 0) {
      spawnBlast()
      if (Math.random() < 0.28) {
        // Close second salvo
        setTimeout(() => {
          if (running && blend < 0.85) spawnBlast()
        }, rand(180, 420))
      }
      nextBlast = reducedMotion ? rand(2.8, 4.6) : rand(0.95, 2.25)
    }

    // Machine-gun & rifle crossfire bursts
    if (activeBurst) {
      activeBurst.cd -= dt
      if (activeBurst.cd <= 0) {
        spawnGunfireShot(activeBurst.left)
        activeBurst.shots--
        activeBurst.cd = rand(0.065, 0.13)
        if (activeBurst.shots <= 0) activeBurst = null
      }
    } else {
      nextBurst -= dt
      if (nextBurst <= 0) {
        activeBurst = {
          left: Math.random() < 0.45,
          shots: Math.floor(rand(3, 9)),
          cd: 0,
        }
        nextBurst = reducedMotion ? rand(1.6, 3.0) : rand(0.4, 1.25)
      }
    }

    // Illumination flare
    if (!flare) {
      nextFlare -= dt
      if (nextFlare <= 0) {
        flare = {
          x: rand(0.44, 0.8),
          y: rand(0.11, 0.18),
          vx: rand(-0.008, -0.002),
          vy: rand(0.013, 0.019),
          age: 0,
          life: rand(6.5, 9.2),
        }
        nextFlare = rand(11, 17)
      }
    } else {
      flare.age += dt
      flare.x += flare.vx * dt
      flare.y += flare.vy * dt
      if (flare.age >= flare.life) flare = null
    }

    skyFlash = Math.max(0, skyFlash - dt * 1.9)
    shake = Math.max(0, shake - dt * 16)

    for (let i = blasts.length - 1; i >= 0; i--) {
      blasts[i].age += dt
      if (blasts[i].age >= blasts[i].duration) blasts.splice(i, 1)
    }
    for (let i = smoke.length - 1; i >= 0; i--) {
      const s = smoke[i]
      s.age += dt
      s.x += s.vx * dt
      s.y += s.vy * dt
      s.vy *= Math.pow(0.55, dt)
      s.r += s.grow * dt
      s.rot += s.vrot * dt
      s.glow = Math.max(0, 1 - s.age / 0.85)
      if (s.age >= s.life) smoke.splice(i, 1)
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i]
      p.age += dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vy += 0.34 * dt
      p.vx *= Math.pow(0.5, dt)
      if (p.age >= p.life) sparks.splice(i, 1)
    }
    for (let i = flashes.length - 1; i >= 0; i--) {
      flashes[i].age += dt
      if (flashes[i].age >= flashes[i].life) flashes.splice(i, 1)
    }
    for (let i = tracers.length - 1; i >= 0; i--) {
      tracers[i].age += dt
      if (tracers[i].age >= tracers[i].life) tracers.splice(i, 1)
    }
    for (const e of embers) {
      e.x += e.vx * dt + Math.sin(clock * 1.4 + e.phase) * 0.004 * dt
      e.y += e.vy * dt
      if (e.x < -0.04 || e.y < -0.05) {
        e.x = rand(0.55, 1.06)
        e.y = rand(0.32, 0.86)
      }
    }
    for (const m of mist) {
      m.x += m.vx * dt
      if (m.x + m.w < -0.1) m.x = 1.12
    }
    for (const r of rain) {
      r.x -= r.speed * 0.14 * dt
      r.y += r.speed * dt
      if (r.y > 1.05) {
        r.y = -0.05
        r.x = rand(0, 1.15)
      }
    }
  }

  function updateZombie(dt) {
    zSwinging += dt * 1.15
    zStateTimer -= dt
    zSubFlicker -= dt

    if (zStateTimer <= 0) {
      const roll = Math.random()
      if (zState === 'blackout') {
        zState = 'surge'
        zStateTimer = rand(0.18, 0.34)
        zPower = 1.18
        if (!reducedMotion) spawnZombieSparks(Math.floor(rand(10, 19)))
      } else if (zState === 'surge') {
        zState = roll < 0.65 ? 'sputter' : 'dim'
        zStateTimer = zState === 'sputter' ? rand(0.65, 1.3) : rand(1.8, 3.2)
      } else if (zState === 'sputter') {
        if (roll < 0.72) {
          zState = 'blackout'
          zStateTimer = rand(0.95, 2.35)
        } else {
          zState = 'dim'
          zStateTimer = rand(1.3, 2.8)
        }
      } else {
        // from 'dim'
        if (roll < 0.68) {
          zState = 'sputter'
          zStateTimer = rand(0.65, 1.5)
          if (Math.random() < 0.65 && !reducedMotion) spawnZombieSparks(Math.floor(rand(6, 14)))
        } else {
          zState = 'blackout'
          zStateTimer = rand(0.8, 1.9)
        }
      }
    }

    if (zState === 'dim') {
      const buzz = Math.sin(clock * 43) * 0.025 + Math.sin(clock * 11.7) * 0.045
      const target = clamp(0.66 + buzz, 0.48, 0.78)
      zPower = lerp(zPower, target, Math.min(1, dt * 12))
    } else if (zState === 'sputter') {
      if (zSubFlicker <= 0) {
        zPower = reducedMotion ? rand(0.22, 0.76) : Math.random() < 0.52 ? rand(0.04, 0.19) : rand(0.62, 1.05)
        zSubFlicker = reducedMotion ? rand(0.18, 0.32) : rand(0.032, 0.115)
        if (zPower > 0.9 && Math.random() < 0.38 && !reducedMotion) spawnZombieSparks(5)
      }
    } else if (zState === 'blackout') {
      zPower = lerp(zPower, 0.03, Math.min(1, dt * 16))
    } else if (zState === 'surge') {
      zPower = lerp(zPower, 1.14, Math.min(1, dt * 18))
    }

    // Filament cools slower than electrical arc drops — authentic tungsten glow!
    zFilament = lerp(zFilament, zPower, Math.min(1, dt * (zPower > zFilament ? 24 : 4.2)))

    for (const d of zDust) {
      d.x += (d.vx + Math.sin(clock * 0.6 + d.phase) * 0.0025) * dt
      d.y += d.vy * dt
      if (d.y < 0.18) d.y = 0.88
      if (d.y > 0.9) d.y = 0.2
      if (d.x < 0.42) d.x = 0.86
      if (d.x > 0.88) d.x = 0.44
    }
    for (let i = zSparks.length - 1; i >= 0; i--) {
      const s = zSparks[i]
      s.age += dt
      s.x += s.vx * dt
      s.y += s.vy * dt
      s.vy += 0.42 * dt
      if (s.y > 0.82) {
        s.y = 0.82
        s.vy *= -0.32
        s.vx *= 0.7
      }
      if (s.age >= s.life) zSparks.splice(i, 1)
    }
  }

  function drawClassical(alpha) {
    if (alpha <= 0.005) return
    ctx.save()
    ctx.globalAlpha = alpha

    const sx = (Math.random() - 0.5) * shake
    const sy = (Math.random() - 0.5) * shake * 0.75
    const driftX = Math.sin(clock * 0.11) * vw * 0.008 + sx
    const driftY = Math.cos(clock * 0.08) * vh * 0.005 + sy
    const rect = coverRect(classicalImg, driftX, driftY, 0)
    const px = (nx) => rect.x + nx * rect.w
    const py = (ny) => rect.y + ny * rect.h

    if (classicalImg.complete && classicalImg.naturalWidth > 0) {
      ctx.drawImage(classicalImg, rect.x, rect.y, rect.w, rect.h)
    } else {
      const bg = ctx.createLinearGradient(0, 0, 0, vh)
      bg.addColorStop(0, '#13191e')
      bg.addColorStop(0.5, '#1d2226')
      bg.addColorStop(1, '#0c0f11')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, vw, vh)
    }

    // Subtle flicker over the distant burning ridge on the far right
    const emberPulse = 0.24 + 0.12 * Math.sin(clock * 6.3) + 0.07 * Math.sin(clock * 14.1)
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    const fx = px(0.9)
    const fy = py(0.35)
    const fireGlow = ctx.createRadialGradient(fx, fy, 0, fx, fy, rect.w * 0.2)
    fireGlow.addColorStop(0, `rgba(255, 138, 42, ${emberPulse * alpha})`)
    fireGlow.addColorStop(0.45, `rgba(220, 74, 22, ${emberPulse * 0.45 * alpha})`)
    fireGlow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = fireGlow
    ctx.fillRect(fx - rect.w * 0.22, fy - rect.w * 0.22, rect.w * 0.44, rect.w * 0.44)

    // Atmospheric blast bounce across storm clouds & flooded shell holes
    if (skyFlash > 0.01) {
      const gx = px(skyFlashX)
      const gy = py(0.32)
      const rad = rect.w * 0.46
      const sg = ctx.createRadialGradient(gx, gy, 0, gx, gy, rad)
      sg.addColorStop(0, `rgba(255, 178, 88, ${clamp(skyFlash * 0.46, 0, 0.54) * alpha})`)
      sg.addColorStop(0.42, `rgba(230, 108, 44, ${clamp(skyFlash * 0.2, 0, 0.26) * alpha})`)
      sg.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = sg
      ctx.fillRect(0, 0, vw, vh)
    }

    // Slow-descending illumination flare
    if (flare) {
      const t = flare.age / flare.life
      const flAlpha = Math.sin(Math.min(1, t * 7) * Math.PI * 0.5) * Math.max(0, 1 - Math.max(0, t - 0.72) / 0.28)
      const flicker = 0.88 + 0.12 * Math.sin(clock * 31)
      const flx = px(flare.x)
      const fly = py(flare.y)
      const fg = ctx.createRadialGradient(flx, fly, 0, flx, fly, rect.w * 0.24)
      fg.addColorStop(0, `rgba(255, 250, 232, ${0.88 * flAlpha * flicker * alpha})`)
      fg.addColorStop(0.08, `rgba(235, 225, 198, ${0.42 * flAlpha * flicker * alpha})`)
      fg.addColorStop(0.45, `rgba(175, 192, 206, ${0.14 * flAlpha * alpha})`)
      fg.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = fg
      ctx.fillRect(flx - rect.w * 0.25, fly - rect.w * 0.25, rect.w * 0.5, rect.w * 0.5)

      ctx.fillStyle = `rgba(255, 253, 240, ${flAlpha * alpha})`
      ctx.beginPath()
      ctx.arc(flx, fly, Math.max(2, rect.w * 0.0024), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()

    // Drifting low battlefield mist banks
    for (const m of mist) {
      const mx = px(m.x)
      const my = py(m.y)
      const rw = m.w * rect.w
      const rh = m.h * rect.h
      const mg = ctx.createRadialGradient(mx, my, 0, mx, my, rw * 0.5)
      const warmLift = skyFlash * 0.28
      mg.addColorStop(
        0,
        `rgba(${Math.round(145 + warmLift * 105)}, ${Math.round(154 + warmLift * 45)}, ${Math.round(162 - warmLift * 40)}, ${m.alpha * alpha})`,
      )
      mg.addColorStop(1, 'rgba(130,140,148,0)')
      ctx.save()
      ctx.translate(mx, my)
      ctx.scale(1, rh / Math.max(1, rw * 0.5))
      ctx.fillStyle = mg
      ctx.beginPath()
      ctx.arc(0, 0, rw * 0.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    // Rising wispy blast smoke plumes with warm lit core fading into misty cordite haze
    for (const s of smoke) {
      const t = s.age / s.life
      const fade = Math.sin(Math.min(1, t * 7) * Math.PI * 0.5) * Math.pow(1 - t, 1.35)
      const sxp = px(s.x)
      const syp = py(s.y)
      const sz = s.r * rect.w * 2.2
      ctx.save()
      ctx.translate(sxp, syp)
      ctx.rotate(s.rot)
      ctx.scale(1.22, 0.88)
      ctx.globalAlpha = fade * 0.55 * alpha
      ctx.drawImage(smokeCool, -sz * 0.5, -sz * 0.5, sz, sz)
      if (s.glow > 0.04) {
        ctx.globalAlpha = fade * s.glow * 0.72 * alpha
        ctx.drawImage(smokeWarm, -sz * 0.45, -sz * 0.45, sz * 0.9, sz * 0.9)
      }
      ctx.restore()
    }

    // Explosions, muzzle flashes & tracer fire (additive glow)
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'

    for (const b of blasts) {
      const t = b.age / b.duration
      const bx = px(b.x)
      const by = py(b.y)
      const flashInt = Math.max(0, 1 - t * 2.8)
      const bloomInt = Math.pow(Math.max(0, 1 - t), 1.55)
      const maxR = rect.w * (0.05 + t * 0.095) * b.scale

      // Outer shockwave warm orange glow
      const og = ctx.createRadialGradient(bx, by, 0, bx, by, maxR * 2.2)
      og.addColorStop(0, `rgba(255, 204, 114, ${bloomInt * 0.78 * alpha})`)
      og.addColorStop(0.28, `rgba(255, 118, 36, ${bloomInt * 0.52 * alpha})`)
      og.addColorStop(0.65, `rgba(190, 52, 16, ${bloomInt * 0.2 * alpha})`)
      og.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = og
      ctx.beginPath()
      ctx.arc(bx, by, maxR * 2.2, 0, Math.PI * 2)
      ctx.fill()

      // Incandescent core flash
      if (flashInt > 0.01) {
        const cg = ctx.createRadialGradient(bx, by - maxR * 0.14, 0, bx, by, maxR * 0.72)
        cg.addColorStop(0, `rgba(255, 252, 232, ${flashInt * 0.98 * alpha})`)
        cg.addColorStop(0.45, `rgba(255, 190, 88, ${flashInt * 0.66 * alpha})`)
        cg.addColorStop(1, 'rgba(255, 105, 24, 0)')
        ctx.fillStyle = cg
        ctx.beginPath()
        ctx.arc(bx, by, maxR * 0.72, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // Concealed muzzle flashes winking from earthworks & shell craters
    for (const f of flashes) {
      const t = 1 - f.age / f.life
      const fx2 = px(f.x)
      const fy2 = py(f.y)
      const r = f.size * rect.w * (0.7 + 0.5 * t)
      const fg = ctx.createRadialGradient(fx2, fy2, 0, fx2, fy2, r)
      fg.addColorStop(0, `rgba(255, 248, 214, ${0.92 * t * alpha})`)
      fg.addColorStop(0.32, `rgba(255, 174, 68, ${0.58 * t * alpha})`)
      fg.addColorStop(1, 'rgba(255, 100, 20, 0)')
      ctx.fillStyle = fg
      ctx.beginPath()
      ctx.arc(fx2, fy2, r, 0, Math.PI * 2)
      ctx.fill()

      // Directional horizontal muzzle tongue
      ctx.strokeStyle = `rgba(255, 232, 168, ${0.85 * t * alpha})`
      ctx.lineWidth = Math.max(1.5, rect.w * 0.002)
      ctx.beginPath()
      ctx.moveTo(fx2, fy2)
      ctx.lineTo(fx2 + f.dir * r * 0.95, fy2 - r * 0.14)
      ctx.stroke()
    }

    // Streaking tracers whipping low across no-man's-land
    for (const tr of tracers) {
      const t = tr.age / tr.life
      const head = Math.min(1, t * 1.15)
      const tail = Math.max(0, head - 0.24)
      const hx = px(lerp(tr.x0, tr.x1, head))
      const hy = py(lerp(tr.y0, tr.y1, head)) - Math.sin(head * Math.PI) * rect.h * 0.015
      const tx2 = px(lerp(tr.x0, tr.x1, tail))
      const ty2 = py(lerp(tr.y0, tr.y1, tail)) - Math.sin(tail * Math.PI) * rect.h * 0.015

      const grad = ctx.createLinearGradient(tx2, ty2, hx, hy)
      if (tr.warm) {
        grad.addColorStop(0, 'rgba(255, 165, 64, 0)')
        grad.addColorStop(0.65, `rgba(255, 198, 96, ${0.58 * alpha})`)
        grad.addColorStop(1, `rgba(255, 250, 224, ${0.95 * alpha})`)
      } else {
        grad.addColorStop(0, 'rgba(255, 104, 58, 0)')
        grad.addColorStop(0.65, `rgba(255, 138, 76, ${0.55 * alpha})`)
        grad.addColorStop(1, `rgba(255, 230, 190, ${0.92 * alpha})`)
      }
      ctx.strokeStyle = grad
      ctx.lineWidth = Math.max(1.2, rect.w * 0.0014)
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(tx2, ty2)
      ctx.lineTo(hx, hy)
      ctx.stroke()

      // Brief impact / ricochet spark at end of tracer path
      if (t > 0.84) {
        const st = 1 - (t - 0.84) / 0.16
        const ix = px(tr.x1)
        const iy = py(tr.y1)
        ctx.fillStyle = `rgba(255, 224, 150, ${st * 0.85 * alpha})`
        ctx.beginPath()
        ctx.arc(ix, iy, Math.max(1.5, rect.w * 0.0022 * st), 0, Math.PI * 2)
        ctx.fill()
        if (tr.ricochet) {
          ctx.strokeStyle = `rgba(255, 185, 92, ${st * 0.65 * alpha})`
          ctx.lineWidth = 1.1
          ctx.beginPath()
          ctx.moveTo(ix, iy)
          ctx.lineTo(ix + (tr.warm ? 16 : -16) * (1 - st), iy - 22 * (1 - st))
          ctx.stroke()
        }
      }
    }

    // Blast sparks & airborne burning embers
    for (const p of sparks) {
      const t = 1 - p.age / p.life
      ctx.fillStyle = p.hot
        ? `rgba(255, ${Math.round(145 + t * 95)}, ${Math.round(52 + t * 70)}, ${t * 0.92 * alpha})`
        : `rgba(220, 110, 48, ${t * 0.6 * alpha})`
      ctx.beginPath()
      ctx.arc(px(p.x), py(p.y), p.size * (0.45 + 0.55 * t), 0, Math.PI * 2)
      ctx.fill()
    }
    for (const e of embers) {
      const pulse = 0.45 + 0.55 * Math.sin(clock * 4.5 + e.phase)
      ctx.fillStyle = `rgba(255, 162, 68, ${pulse * 0.52 * alpha})`
      ctx.beginPath()
      ctx.arc(px(e.x), py(e.y), e.size, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()

    // Fine driving rain streaks
    if (!reducedMotion) {
      ctx.strokeStyle = `rgba(196, 212, 224, ${0.15 * alpha})`
      ctx.lineWidth = 1
      ctx.beginPath()
      for (const r of rain) {
        const rx = r.x * vw
        const ry = r.y * vh
        const rl = r.len * vh
        ctx.moveTo(rx, ry)
        ctx.lineTo(rx - rl * 0.14, ry + rl)
      }
      ctx.stroke()
    }

    ctx.restore()
  }

  function drawZombie(alpha) {
    if (alpha <= 0.005) return
    ctx.save()
    ctx.globalAlpha = alpha

    const driftX = Math.sin(clock * 0.09) * vw * 0.004
    const driftY = Math.cos(clock * 0.07) * vh * 0.003
    const rect = coverRect(zombieImg, driftX, driftY, lobbyZoom * 0.045)
    const px = (nx) => rect.x + nx * rect.w
    const py = (ny) => rect.y + ny * rect.h

    if (zombieImg.complete && zombieImg.naturalWidth > 0) {
      ctx.drawImage(zombieImg, rect.x, rect.y, rect.w, rect.h)
    } else {
      ctx.fillStyle = '#070808'
      ctx.fillRect(0, 0, vw, vh)
    }

    const lampX = px(ZOMBIE_LAMP.x)
    const lampY = py(ZOMBIE_LAMP.y)
    const sway = Math.sin(zSwinging) * rect.w * 0.012
    const power = clamp(zPower, 0, 1.25)

    // Dynamic failing-light darkness veil: when the bulb cuts out, the room falls to near-black
    const darkBase = clamp(0.95 - power * 0.86, 0.02, 0.945)
    const coneRadius = rect.w * (0.28 + power * 0.34)
    const darkGrad = ctx.createRadialGradient(
      lampX + sway * 0.5,
      lampY + rect.h * 0.12,
      rect.w * 0.03,
      lampX + sway,
      lampY + rect.h * 0.28,
      coneRadius * 1.45,
    )
    darkGrad.addColorStop(0, `rgba(4, 5, 6, ${darkBase * 0.72 * alpha})`)
    darkGrad.addColorStop(0.42, `rgba(4, 5, 6, ${clamp(darkBase + 0.08, 0, 0.955) * alpha})`)
    darkGrad.addColorStop(1, `rgba(2, 3, 4, ${clamp(darkBase + 0.24, 0.42, 0.98) * alpha})`)
    ctx.fillStyle = darkGrad
    ctx.fillRect(0, 0, vw, vh)

    // Soft feathered volumetric haze beneath the hanging cage lamp (zero hard triangle edges!)
    ctx.save()
    ctx.globalCompositeOperation = 'screen'

    if (power > 0.09) {
      const beamA = clamp((power - 0.08) * 0.24, 0, 0.3) * alpha
      const layers = [
        { dy: 0.04, r: 0.11, s: 0.85, mult: 1.0 },
        { dy: 0.16, r: 0.18, s: 1.5, mult: 0.58 },
        { dy: 0.34, r: 0.26, s: 2.3, mult: 0.34 },
        { dy: 0.54, r: 0.34, s: 3.1, mult: 0.18 },
      ]
      for (const l of layers) {
        const cx = lampX + sway * l.s
        const cy = lampY + rect.h * l.dy
        const rad = rect.w * l.r
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad)
        g.addColorStop(0, `rgba(255, 218, 146, ${beamA * l.mult})`)
        g.addColorStop(0.48, `rgba(222, 178, 108, ${beamA * l.mult * 0.42})`)
        g.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(cx, cy, rad, 0, Math.PI * 2)
        ctx.fill()
      }

      // Over-voltage harsh strobe glare on surge
      if (power > 0.92) {
        const surgeA = (power - 0.92) * 1.15 * alpha
        const sg = ctx.createRadialGradient(lampX, lampY, 0, lampX, lampY, rect.w * 0.48)
        sg.addColorStop(0, `rgba(255, 248, 225, ${clamp(surgeA * 0.95, 0, 0.72)})`)
        sg.addColorStop(0.25, `rgba(255, 206, 126, ${clamp(surgeA * 0.45, 0, 0.36)})`)
        sg.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = sg
        ctx.fillRect(0, 0, vw, vh)
      }

      // Wet cellar puddle reflections synced to the bulb's live flicker
      for (const pd of ZOMBIE_PUDDLES) {
        const pdx = px(pd.x) + sway * 0.7
        const pdy = py(pd.y)
        const prx = pd.rx * rect.w
        const pry = pd.ry * rect.h
        const pg = ctx.createRadialGradient(pdx, pdy, 0, pdx, pdy, prx)
        pg.addColorStop(0, `rgba(255, 210, 134, ${clamp(power * 0.24, 0, 0.32) * alpha})`)
        pg.addColorStop(0.55, `rgba(195, 148, 86, ${clamp(power * 0.1, 0, 0.14) * alpha})`)
        pg.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.save()
        ctx.translate(pdx, pdy)
        ctx.scale(1, pry / Math.max(1, prx))
        ctx.fillStyle = pg
        ctx.beginPath()
        ctx.arc(0, 0, prx, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }
    }

    // Dying orange tungsten filament afterglow inside the cage (lingers briefly even in blackout!)
    if (zFilament > 0.025) {
      const filR = rect.w * (0.018 + zFilament * 0.055)
      const fg = ctx.createRadialGradient(lampX, lampY, 0, lampX, lampY, filR)
      if (zFilament > 0.35) {
        fg.addColorStop(0, `rgba(255, 250, 226, ${clamp(zFilament * 0.92, 0, 0.98) * alpha})`)
        fg.addColorStop(0.35, `rgba(255, 190, 96, ${clamp(zFilament * 0.58, 0, 0.65) * alpha})`)
      } else {
        fg.addColorStop(0, `rgba(255, 118, 42, ${clamp(zFilament * 1.9, 0, 0.68) * alpha})`)
        fg.addColorStop(0.45, `rgba(180, 52, 16, ${clamp(zFilament * 0.9, 0, 0.35) * alpha})`)
      }
      fg.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = fg
      ctx.beginPath()
      ctx.arc(lampX, lampY, filR, 0, Math.PI * 2)
      ctx.fill()
    }

    // Dust motes floating inside the dying beam (vanish when the bulb cuts out)
    if (power > 0.16) {
      for (const d of zDust) {
        const dx = px(d.x)
        const dy = py(d.y)
        const coneDist = Math.abs(dx - (lampX + sway * 1.8)) / (rect.w * 0.24)
        if (coneDist > 1) continue
        const vis = (1 - coneDist) * clamp((power - 0.14) * 0.65, 0, 0.55) * (0.55 + 0.45 * Math.sin(clock * 2.2 + d.phase))
        ctx.fillStyle = `rgba(242, 224, 184, ${vis * alpha})`
        ctx.beginPath()
        ctx.arc(dx, dy, d.r, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // Electrical sparks raining down from the shorting ceiling socket
    for (const s of zSparks) {
      const t = 1 - s.age / s.life
      const sxp = px(s.x)
      const syp = py(s.y)
      ctx.strokeStyle = `rgba(255, ${Math.round(180 + t * 70)}, ${Math.round(90 + t * 130)}, ${t * 0.95 * alpha})`
      ctx.lineWidth = s.size * 0.85
      ctx.beginPath()
      ctx.moveTo(sxp, syp)
      ctx.lineTo(sxp - s.vx * rect.w * 0.03, syp - s.vy * rect.h * 0.03)
      ctx.stroke()
    }

    ctx.restore()
    ctx.restore()
  }

  function drawScrim() {
    // Architectural directional vignette so the left selector rail sits effortlessly on clean darkness
    // while leaving the right 65% wide open to showcase the explosions or failing lights.
    const leftScrim = ctx.createLinearGradient(0, 0, vw * 0.62, 0)
    leftScrim.addColorStop(0, 'rgba(7, 9, 11, 0.88)')
    leftScrim.addColorStop(0.45, 'rgba(7, 9, 11, 0.54)')
    leftScrim.addColorStop(0.78, 'rgba(7, 9, 11, 0.16)')
    leftScrim.addColorStop(1, 'rgba(7, 9, 11, 0)')
    ctx.fillStyle = leftScrim
    ctx.fillRect(0, 0, vw, vh)

    const vertScrim = ctx.createLinearGradient(0, 0, 0, vh)
    vertScrim.addColorStop(0, 'rgba(6, 8, 10, 0.52)')
    vertScrim.addColorStop(0.18, 'rgba(6, 8, 10, 0)')
    vertScrim.addColorStop(0.8, 'rgba(6, 8, 10, 0)')
    vertScrim.addColorStop(1, 'rgba(6, 8, 10, 0.72)')
    ctx.fillStyle = vertScrim
    ctx.fillRect(0, 0, vw, vh)
  }

  function frame(now) {
    if (!running) return
    const dt = Math.min(0.05, Math.max(0.001, (now - (lastTime || now)) / 1000))
    lastTime = now
    clock += dt

    const targetBlend = targetMode === 'zombie' ? 1 : 0
    blend = lerp(blend, targetBlend, Math.min(1, dt * 6.5))
    if (Math.abs(blend - targetBlend) < 0.002) blend = targetBlend
    lobbyZoom = lerp(lobbyZoom, targetZoom, Math.min(1, dt * 4.5))

    if (blend < 0.995) updateClassical(dt)
    if (blend > 0.005) updateZombie(dt)

    ctx.fillStyle = '#060809'
    ctx.fillRect(0, 0, vw, vh)

    if (blend < 0.995) drawClassical(1 - blend)
    if (blend > 0.005) drawZombie(blend)
    drawScrim()

    raf = requestAnimationFrame(frame)
  }

  function start() {
    if (running) return
    running = true
    lastTime = performance.now()
    resize()
    if (!blasts.length) {
      // Seed immediate action on entry so the classical scene is alive from frame 1
      spawnBlast(BLAST_SITES[5])
      spawnGunfireShot(true)
      spawnGunfireShot(false)
    }
    raf = requestAnimationFrame(frame)
  }

  function stop() {
    running = false
    cancelAnimationFrame(raf)
    raf = 0
  }

  window.addEventListener('resize', () => {
    if (running) resize()
  })

  return {
    start,
    stop,
    setMode(mode, insideLobby = false) {
      const prev = targetMode
      targetMode = mode === 'zombie' ? 'zombie' : 'classical'
      targetZoom = insideLobby ? 1 : 0
      if (targetMode === 'zombie' && prev !== 'zombie') {
        // Trigger an unsettling flicker-surge right as the player hovers onto Zombie
        zState = 'sputter'
        zStateTimer = 0.95
        zSubFlicker = 0.04
        if (!reducedMotion) spawnZombieSparks(12)
      }
      if (targetMode === 'classical' && prev !== 'classical') {
        spawnBlast(BLAST_SITES[6])
        activeBurst = { left: false, shots: 5, cd: 0.04 }
      }
    },
    surgeLights: triggerZombieSurge,
    get lightPower() {
      return zPower
    },
  }
}
