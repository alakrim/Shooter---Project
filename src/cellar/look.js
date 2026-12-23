import * as T from 'three'

// How everything down there is lit. Three sources: the lamp in your hand, the
// light that was worked out beforehand (on walls as a map, in the air as a
// grid of points), and a flash. The dust in the beam is added to every
// surface, so nothing needs a second pass over the depth.
const nothing = new T.DataTexture(new Uint8Array([60, 0, 0, 0]), 1, 1)
nothing.needsUpdate = true
const still = new T.Data3DTexture(new Uint8Array([60, 0, 0, 0]), 1, 1, 1),
  nowhere = new T.Data3DTexture(new Uint8Array([128, 128, 128, 0]), 1, 1, 1)
still.needsUpdate = nowhere.needsUpdate = true

export const shared = {
  uLight: { value: nothing },
  uProbe: { value: still },
  // Where the light of the lamps and of the flames comes from.
  uFrom: { value: nowhere },
  uFire: { value: nowhere },
  uOrigin: { value: new T.Vector3() },
  uSpan: { value: new T.Vector3(1, 1, 1) },
  // Open sky, steady lamps, flames, failing lamps.
  uGlow: { value: new T.Vector4(0.41, 0, 1, 0) },
  // The guns behind the horizon, through the glass of a roof.
  uGuns: { value: 0 },
  uSky: { value: new T.Color(0.62, 0.78, 1) },
  uBulb: { value: new T.Color(1, 0.72, 0.42) },
  uFlame: { value: new T.Color(1, 0.55, 0.22) },
  // What a failing lamp gives. In the quarry the last layer is the morning.
  uLast: { value: new T.Color(1, 0.72, 0.42) },
  // How far that morning has come.
  uDay: { value: 0 },
  uNoise: { value: nothing },
  uTime: { value: 0 },
  uLamp: { value: new T.Vector3() },
  uBeam: { value: new T.Vector3(0, 0, -1) },
  uEye: { value: new T.Vector3() },
  // Strength of the beam in the dust, its colour already in it.
  uHaze: { value: new T.Color(0, 0, 0) },
  uCone: { value: new T.Vector2(0.8, 0.97) },
  uThick: { value: 0.02 },
  // The other one's lamp, and how far it reaches before it meets a wall.
  uLamp2: { value: new T.Vector3() },
  uBeam2: { value: new T.Vector3(0, 0, -1) },
  uHaze2: { value: new T.Color(0, 0, 0) },
  uReach2: { value: 0 },
}
// Whether there is another one. Asked when the paints are made.
export const company = { on: false }

// Light in the air, taken at the corners of a thing: how much, and from where.
const air = /* glsl */ `
uniform highp sampler3D uProbe, uFrom, uFire;
uniform vec3 uOrigin, uSpan;
uniform vec4 uGlow;
uniform float uGuns;
varying vec4 vLamps, vFlames;
varying float vDark, vLast;
void breathe(vec3 at, vec3 n) {
  vec3 q = (at + n * 0.2 - uOrigin) * uSpan;
  vec4 a = texture(uProbe, q);
  a.yzw *= a.yzw;
  a.x *= a.x;
  a.x *= a.x;
  vDark = a.x * uGlow.x + max(0.0, a.x - 0.04) * uGuns;
  vLamps = vec4(texture(uFrom, q).xyz * 2.0 - 1.0, a.y * uGlow.y + a.w * uGlow.w);
  vLast = a.w * uGlow.w;
  vFlames = vec4(texture(uFire, q).xyz * 2.0 - 1.0, a.z * uGlow.z);
}
`
const caught = /* glsl */ `
varying vec4 vLamps, vFlames;
varying float vDark, vLast;
// How much of the light at a point a surface that looks along n gets.
float side(vec3 d, vec3 n) {
  float l = clamp(length(d), 0.001, 0.98), a = (1.0 - l) / (1.0 + l), p = 1.0 + 2.0 * l;
  return a + (1.0 - a) * (p + 1.0) * pow(max(0.0, 0.5 + 0.5 * dot(d, n) / l), p);
}
`
const head = /* glsl */ `
uniform sampler2D uLight, uNoise;
uniform vec3 uSky, uBulb, uFlame, uLast, uLamp, uBeam, uEye, uHaze;
uniform vec4 uGlow;
uniform vec2 uCone;
uniform float uTime, uThick, uGuns;
varying vec3 vAt;
vec3 lit(vec4 q) {
  q *= q;
  q.x *= q.x;
  return uSky * (q.x * uGlow.x + max(0.0, q.x - 0.04) * uGuns) + uBulb * (q.y * uGlow.y) + uLast * (q.w * uGlow.w) + uFlame * (q.z * uGlow.z);
}
#ifdef TWO
uniform vec3 uLamp2, uBeam2, uHaze2;
uniform float uReach2;
// His beam from the side: how much of the way to a point lies in the cone.
float beside(vec3 ray, float len) {
  if (uHaze2.r <= 0.0) return 0.0;
  const float edge = 0.72;
  vec3 o = uEye - uLamp2;
  float dv = dot(ray, uBeam2), ov = dot(o, uBeam2), od = dot(o, ray), oo = dot(o, o);
  float a = dv * dv - edge, b = dv * ov - edge * od, h = b * b - a * (ov * ov - edge * oo);
  if (h <= 0.0) return 0.0;
  h = sqrt(h);
  float p = (-b - h) / a, q = (-b + h) / a, from = min(p, q), to = max(p, q);
  if (a > 0.0) {
    if (dv > 0.0) { from = to; to = 1e4; } else { to = from; from = -1e4; }
  } else if (ov + 0.5 * (from + to) * dv < 0.0) return 0.0;
  if (abs(dv) > 1e-4) {
    float end = (uReach2 - ov) / dv;
    if (dv > 0.0) to = min(to, end); else from = max(from, end);
  } else if (ov > uReach2) return 0.0;
  from = max(from, 0.0);
  to = min(to, len);
  if (to <= from) return 0.0;
  // Dense in the middle, nothing at the rim.
  float mid = clamp(-od + 0.0, from, to);
  vec3 m = normalize(o + ray * mix(mid, 0.5 * (from + to), 0.5));
  float soft = smoothstep(0.848, 0.985, dot(m, uBeam2));
  float s = inversesqrt(max(oo - od * od, 0.0) + 0.02);
  return soft * s * (atan((to + od) * s) - atan((from + od) * s));
}
#endif
// Light that the dust between the eye and a point throws back.
vec3 dusty(vec3 colour) {
  vec3 ray = vAt - uEye;
  float len = length(ray);
  ray /= len;
  vec3 q = uEye - uLamp;
  float b = dot(ray, q), s = inversesqrt(max(dot(q, q) - b * b, 0.0) + 0.07);
  float glow = s * (atan((len + b) * s) - atan(b * s));
  float cone = 0.0;
  for (int i = 0; i < 3; i++) {
    float t = min(len, 0.5 + 1.6 * float(i * i));
    vec3 d = normalize(uEye + ray * t - uLamp);
    cone += smoothstep(uCone.x, uCone.y, dot(d, uBeam));
  }
  float swirl = 0.6 + 0.8 * texture2D(uNoise, ray.xy * 1.3 + ray.zx * 0.7 + vec2(uTime * 0.013, uTime * 0.02)).r;
  vec3 out4 = colour * exp(-len * uThick) + uHaze * (glow * cone * 0.333 * swirl);
  #ifdef TWO
    out4 += uHaze2 * (beside(ray, len) * swirl);
  #endif
  return out4;
}
// What the eye gets. Kept in display values, so the dark does not band.
vec3 develop(vec3 c) {
  c = max(c, 0.0);
  c = c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14);
  return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
}
`
const at = `
varying vec3 vAt;
`
// Everything that is lit goes through here. `kind`: 'wall' has a light map,
// anything else asks the air around it.
export function treat(material, { wall = false, floor = false, packed = true, extra = null, key = '' } = {}) {
  if (company.on) (material.defines ??= {}).TWO = 1
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, extra?.uniforms)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>' + at + (wall ? 'attribute vec2 light;\nvarying vec2 vLight;\n' : air) + (extra?.vertexHead ?? ''))
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vec4 w = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            w = instanceMatrix * w;
          #endif
          vAt = (modelMatrix * w).xyz;
          ${wall ? 'vLight = light;' : 'breathe(vAt, inverseTransformDirection(normalize(transformedNormal), viewMatrix));'}
        }`,
      )
    if (extra?.vertex) s.vertexShader = extra.vertex(s.vertexShader)
    let f = s.fragmentShader.replace('#include <common>', '#include <common>' + head + (wall ? 'varying vec2 vLight;\n' : caught) + (extra?.head ?? ''))
    if (packed) {
      f = f
        .replace(
          '#include <roughnessmap_fragment>',
          `vec3 pack = texture2D(normalMap, vNormalMapUv).xyz;
          float roughnessFactor = roughness * pack.z;
          ${
            floor
              ? `float pool = texture2D(uNoise, vAt.xz * 0.083).r * 0.62 + texture2D(uNoise, vAt.zx * 0.31).g * 0.38;
          float wet = smoothstep(0.56, 0.68, pool);
          roughnessFactor = mix(roughnessFactor, 0.07, wet * 0.9);
          diffuseColor.rgb *= 1.0 - 0.45 * wet;`
              : ''
          }`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          // With your nose to the wall the relief would only be black holes.
          `vec3 mapN = vec3(pack.xy * 2.0 - 1.0, 0.0);
          mapN.xy *= normalScale${floor ? ' * (1.0 - 0.85 * wet)' : ''}${wall ? ' * (0.22 + 0.78 * smoothstep(0.2, 1.5, length(vViewPosition)))' : ''};
          mapN.z = sqrt(max(0.05, 1.0 - dot(mapN.xy, mapN.xy)));
          normal = normalize(tbn * mapN);`,
        )
    }
    f = f
      .replace(
        '#include <lights_fragment_maps>',
        `#include <lights_fragment_maps>
        {
          ${
            wall
              ? 'irradiance += lit(texture2D(uLight, vLight)) * PI;'
              : `vec3 out3 = inverseTransformDirection(geometryNormal, viewMatrix);
          irradiance += (uSky * vDark * (0.72 + 0.28 * out3.y) + (uBulb * (vLamps.w - vLast) + uLast * vLast) * side(vLamps.xyz, out3) + uFlame * vFlames.w * side(vFlames.xyz, out3)) * PI VERTEX_SHADE;`
          }
        }`,
      )
      .replace('VERTEX_SHADE', extra?.shade ?? '')
      .replace('#include <opaque_fragment>', `${extra?.finish ?? ''}\noutgoingLight = develop(dusty(outgoingLight));\n#include <opaque_fragment>`)
      .replace('#include <tonemapping_fragment>', '')
      .replace('#include <colorspace_fragment>', '')
      .replace('#include <fog_fragment>', '')
    if (extra?.fragment) f = extra.fragment(f)
    s.fragmentShader = f
  }
  const id = [wall, floor, packed, key].join()
  material.customProgramCacheKey = () => 'cellar' + id
  return material
}

// Soft blotches at four sizes that tile: pools, damp, moving dust.
export function blotches(size = 256, seed = 7) {
  let a = seed
  const rng = () => ((a = (a * 16807) % 2147483647) - 1) / 2147483646
  const layer = (cells) => {
    const g = Array.from({ length: cells * cells }, rng)
    const v = (x, y) => g[(((y % cells) + cells) % cells) * cells + (((x % cells) + cells) % cells)]
    const out = new Float32Array(size * size)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const u = (x / size) * cells,
          w = (y / size) * cells,
          i = Math.floor(u),
          j = Math.floor(w),
          s = (u - i) ** 2 * (3 - 2 * (u - i)),
          t = (w - j) ** 2 * (3 - 2 * (w - j))
        out[y * size + x] = (v(i, j) * (1 - s) + v(i + 1, j) * s) * (1 - t) + (v(i, j + 1) * (1 - s) + v(i + 1, j + 1) * s) * t
      }
    return out
  }
  const make = (n) => {
    const ls = [layer(n), layer(n * 2), layer(n * 4), layer(n * 8)]
    return ls[0].map((_, i) => ls[0][i] * 0.5 + ls[1][i] * 0.26 + ls[2][i] * 0.15 + ls[3][i] * 0.09)
  }
  const r = make(5),
    g = make(9),
    data = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) data.set([Math.min(255, Math.max(0, (r[i] - 0.5) * 330 + 128)), Math.min(255, Math.max(0, (g[i] - 0.5) * 330 + 128)), 0, 255], i * 4)
  const t = new T.DataTexture(data, size, size)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.minFilter = T.LinearMipmapLinearFilter
  t.magFilter = T.LinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

// The pattern a cheap reflector throws: a hot middle, a ring, a ragged edge.
export function cookie(size = 256) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const x = c.getContext('2d'),
    m = size / 2
  const g = x.createRadialGradient(m, m, 0, m, m, m)
  g.addColorStop(0, '#fff')
  g.addColorStop(0.16, '#f4efe6')
  g.addColorStop(0.3, '#b9b2a6')
  g.addColorStop(0.42, '#8f887c')
  g.addColorStop(0.5, '#a19a8e')
  g.addColorStop(0.58, '#6a645a')
  g.addColorStop(0.78, '#2c2925')
  g.addColorStop(0.95, '#060505')
  g.addColorStop(1, '#000')
  x.fillStyle = '#000'
  x.fillRect(0, 0, size, size)
  x.fillStyle = g
  x.beginPath()
  x.arc(m, m, m, 0, 7)
  x.fill()
  // Dents in the reflector.
  x.globalCompositeOperation = 'multiply'
  for (const [a, r, w, k] of [[0.7, 0.62, 0.5, 0.75], [2.4, 0.5, 0.7, 0.82], [4.1, 0.66, 0.4, 0.7], [5.3, 0.4, 0.5, 0.86]]) {
    const px = m + Math.cos(a) * r * m,
      py = m + Math.sin(a) * r * m,
      q = x.createRadialGradient(px, py, 0, px, py, w * m)
    const d = Math.round(k * 255)
    q.addColorStop(0, `rgb(${d},${d},${d})`)
    q.addColorStop(1, '#fff')
    x.fillStyle = q
    x.fillRect(0, 0, size, size)
  }
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  t.generateMipmaps = false
  t.minFilter = T.LinearFilter
  return t
}

// Gives back everything the card holds for these things: shapes, paints,
// pictures. Nothing of it can be drawn afterwards.
export function free(...roots) {
  const gone = new Set()
  const drop = (v) => {
    if (!v || typeof v !== 'object' || gone.has(v)) return
    gone.add(v)
    if (v.isMaterial) {
      Object.values(v).forEach((q) => q?.isTexture && drop(q))
      for (const u of Object.values(v.uniforms ?? {})) [u?.value].flat().forEach((q) => q?.isTexture && drop(q))
    }
    if (v.isTexture) v.image?.close?.()
    v.dispose?.()
  }
  for (const root of roots) {
    if (!root?.traverse) {
      drop(root)
      continue
    }
    root.traverse((o) => {
      ;[o.geometry, o.material, o.customDepthMaterial, o.skeleton?.boneTexture, o.map].flat().forEach(drop)
      if (o.isLight || o.isInstancedMesh) drop(o)
    })
  }
  for (const [k, v] of Object.entries(empty)) {
    if (shared[k].value !== v) drop(shared[k].value)
    shared[k].value = v
  }
}
const empty = { uLight: nothing, uNoise: nothing, uProbe: still, uFrom: nowhere, uFire: nowhere }
