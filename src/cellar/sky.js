import * as T from 'three'
import { map } from './plan.js'
import { shared } from './look.js'

// What is over a broken roof: a cold night with a moon in it, and the guns
// behind the horizon. A flash is the same for everybody who looks at the clock,
// so the sound can follow it.
const { floor, max, sin } = Math
const chance = (n) => {
  const v = sin(n * 127.1 + 11.7) * 43758.5453
  return v - floor(v)
}
const every = 13
// Seconds since the last salvo began, and how bright it is now.
export function guns(time) {
  const k = floor(time / every),
    t = time - k * every - chance(k) * 8
  if (t < 0 || chance(k + 0.4) < 0.25) return { n: -1, bright: 0 }
  let bright = 0
  for (let i = 0; i < 2 + floor(chance(k + 0.7) * 3); i++) {
    const q = t - i * (0.13 + 0.3 * chance(k * 3 + i))
    if (q > 0) bright = max(bright, Math.exp(-q * 9) * (0.45 + 0.55 * chance(k * 5 + i)))
  }
  return { n: k, bright: bright < 0.01 ? 0 : bright }
}

export function createSky() {
  if (!map.moon) return null
  const mesh = new T.Mesh(
    new T.IcosahedronGeometry(50, 3),
    new T.ShaderMaterial({
      uniforms: { uNoise: shared.uNoise, uTime: shared.uTime, uGuns: shared.uGuns, uDay: shared.uDay, uMoon: { value: new T.Vector3(...map.moon).normalize() } },
      side: T.BackSide, depthWrite: false, toneMapped: false,
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
      fragmentShader: /* glsl */ `
        uniform sampler2D uNoise; uniform float uTime, uGuns, uDay; uniform vec3 uMoon; varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          vec2 q = d.xz / (0.25 + max(d.y, 0.0));
          float c = texture2D(uNoise, q * 0.21 + uTime * 0.0021).r * 0.62 + texture2D(uNoise, q * 0.57 - uTime * 0.0013).g * 0.38;
          float cloud = smoothstep(0.42, 0.72, c), m = dot(d, uMoon);
          float halo = pow(max(m, 0.0), 90.0) * 0.5 + pow(max(m, 0.0), 9.0) * 0.16;
          float disc = smoothstep(0.99925, 0.9995, m) * (0.8 + 0.2 * texture2D(uNoise, (d.xy - uMoon.xy) * 9.0).r);
          vec3 col = mix(vec3(0.035, 0.05, 0.075), vec3(0.065, 0.085, 0.115), 1.0 - max(d.y, 0.0));
          col += vec3(0.62, 0.75, 0.9) * halo * (0.35 + 0.9 * cloud) + vec3(0.9, 0.95, 1.0) * disc * (1.0 - 0.75 * cloud);
          col += vec3(0.05, 0.065, 0.085) * cloud;
          col += vec3(0.95, 0.7, 0.45) * uGuns * (0.12 + 0.5 * cloud) * pow(1.0 - max(d.y, 0.0), 1.5);
          // The first grey of a day, and a band of colour low down.
          float low = 1.0 - smoothstep(-0.05, 0.42, d.y);
          vec3 dawn = mix(vec3(0.42, 0.49, 0.57), vec3(0.9, 0.78, 0.66), low * low) * (0.84 + 0.26 * cloud);
          gl_FragColor = vec4(mix(col, dawn, uDay), 1.0);
        }`,
    }),
  )
  mesh.frustumCulled = false
  mesh.renderOrder = -1
  return mesh
}
