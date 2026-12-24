import { random } from './ground.js'

// Bake short mono samples once on first use. Low-passed noise gives each
// impact its body. The second transient is the toe, splash or board flex.
export function foley(ctx) {
  const rand = random(7401)
  const rate = 24000
  const tau = 2 * Math.PI
  function buffer(seconds, sample) {
    const b = ctx.createBuffer(1, Math.ceil(rate * seconds), rate)
    const data = b.getChannelData(0)
    let low = 0,
      mid = 0
    for (let i = 0; i < data.length; i++) {
      const t = i / rate,
        n = rand() * 2 - 1
      low += (n - low) * 0.051
      mid += (n - mid) * 0.36
      data[i] = sample(t, n, mid, low) * Math.min(1, t * 780, (seconds - t) * 55)
    }
    return b
  }
  const mud = buffer(
    0.35,
    (t, n, m, l) =>
      (l * 2.7 + m * 0.4) * Math.exp(-26 * t) +
      (0.17 * n + 0.64 * m) * Math.exp(-Math.abs(t - 0.084) * 31) * (0.5 + 0.5 * rand()),
  )
  const wood = buffer(0.29, (t, n, m, l) => {
    const r = t < 0.068 ? t : t - 0.068
    const tone =
      0.29 * Math.sin(tau * 138 * r) + 0.21 * Math.sin(tau * 341 * r) + 0.115 * Math.sin(tau * 602 * r)
    return (
      (t < 0.068 ? 1 : 0.45) * (tone * Math.exp(-32 * r) + (m * 0.56 + n * 0.29) * Math.exp(-115 * r)) +
      l * Math.exp(-19 * t)
    )
  })
  const water = buffer(0.45, (t, n, m, l) => {
    const spray = Math.exp(-Math.abs(t - 0.05) * 28) + 0.34 * Math.exp(-Math.abs(t - 0.148) * 21)
    return (
      l * 2.3 * Math.exp(-18 * t) +
      ((n - m) * 0.21 + m * 0.58) * spray +
      Math.sin(tau * t * (480 + t * 1970)) * 0.06 * Math.exp(-Math.abs(t - 0.135) * 65)
    )
  })
  const breath = buffer(
    1.13,
    (t, _n, m, l) =>
      ((m - l) * 0.32 + l * 0.61) *
      (Math.exp(-((t - 0.18) ** 2) * 76) + 0.89 * Math.exp(-((t - 0.69) ** 2) * 29)),
  )
  const bolt = buffer(0.19, (t, n, m) => {
    const r = t < 0.088 ? t : t - 0.088
    return (
      ((n - m) * 0.69 + 0.33 * Math.sin(r * tau * 2180) + 0.19 * Math.sin(r * tau * 3370)) *
        Math.exp(-r * 91) +
      m * 0.29 * Math.exp(-Math.abs(t - 0.062) * 38)
    )
  })
  // A falling, irregular glottal pulse drives three damped vocal resonances.
  // Keep the breath hiss at the end when the voiced component gives out.
  let phase = 0
  const bands = [730, 1140, 2650].map((hz, i) => {
    const pole = Math.exp((-Math.PI * [110, 155, 240][i]) / rate)
    return { a: 2 * pole * Math.cos((tau * hz) / rate), b: pole * pole, y: 0, z: 0 }
  })
  const cry = buffer(1.24, (t, n, m) => {
    const f = 138 + 111 * Math.exp(-((t - 0.214) ** 2) * 9) + Math.sin(t * 46) * 6 + n * 15
    phase += f / rate
    phase -= Math.floor(phase)
    const drive = Math.exp(-phase * 21) + n * (0.032 + t * t * 0.19)
    let sum = 0
    for (const b of bands) {
      const v = drive + b.a * b.y - b.b * b.z
      b.z = b.y
      b.y = v
      sum += v
    }
    return (0.65 * Math.tanh(sum * 0.097) + m * 0.1) * Math.min(1, t * 13) * Math.exp(-t * t * 3.4)
  })
  return { mud, wood, water, breath, bolt, cry }
}
