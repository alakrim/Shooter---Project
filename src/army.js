import * as T from 'three'
import { boneCount, Rig } from './skeleton.js'
import { weapons } from './arsenal.js'
import { height } from './ground.js'

// Both armies in a handful of draw calls. Every soldier is one instance of a
// shared skinned mesh: his bones live in a row of a float texture and a bit
// mask decides which kit he wears.
export const kit = {
  core: 0, pack: 1, tin: 2, moustache: 3, grenades: 4, medic: 5,
  scarf: 6, helmet: 7, cap: 8, glasses: 9, bayonet: 10, mask: 11,
}
const bit = (...names) => names.reduce((m, n) => m | (1 << kit[n]), 1)

// Which kit a soldier wears. Stable for a given man, so he can be recognised.
export function outfit({ id = 0, role = 0, helmet = true, officer = false, frags = 0, mask = true }) {
  const h = Math.abs(Math.imul((id | 0) + 17, 2654435761)) >>> 0
  let m = officer || !helmet ? bit('cap') : bit('helmet')
  if (h % 7 < 3) m |= bit('scarf')
  // An officer has to be heard, so his mask stays in its tin.
  if (mask && !officer) m |= bit('mask')
  else if (h % 5 < 3) m |= bit('moustache')
  if (officer) return m | bit('glasses')
  if (role === 4) m |= bit('medic', 'pack')
  else if (role !== 1) m |= bit('pack') | (h % 3 ? bit('tin') : 0)
  if (role === 1 || frags > 1) m |= bit('grenades')
  if (role === 3) m |= bit('glasses')
  return m
}

async function binary(url) {
  const response = await fetch(url)
  // A WebView serving local assets reports status 0.
  if (!response.ok && response.status !== 0) throw Error('asset ' + response.status)
  const data = await response.arrayBuffer()
  return parse(data)
}
export function parse(data) {
  const n = new DataView(data).getUint32(0, true)
  return { header: JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, n))), data, base: 4 + n }
}
// Interleaved records become one GPU buffer each, viewed by several attributes.
function records({ data, base }, { at, index, vertices, indices }, stride) {
  const g = new T.InstancedBufferGeometry()
  const bytes = data.slice(base + at, base + at + vertices * stride)
  g.setIndex(new T.BufferAttribute(new Uint16Array(data.slice(base + index, base + index + indices * 2)), 1))
  g.boundingSphere = new T.Sphere(new T.Vector3(), 1e4)
  return { g, view: new DataView(bytes), bytes }
}
function pick(bytes, Type, stride, offset, size, normalized) {
  const n = bytes.byteLength / stride,
    out = new Type(n * size),
    src = new Type(bytes),
    s = stride / Type.BYTES_PER_ELEMENT,
    o = offset / Type.BYTES_PER_ELEMENT
  for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) out[i * size + k] = src[i * s + o + k]
  return new T.BufferAttribute(out, size, normalized)
}
export function soldierGeometry(file, lod) {
  const { g, bytes } = records(file, file.header.lods[lod], 24)
  g.setAttribute('position', pick(bytes, Int16Array, 24, 0, 4, false))
  g.setAttribute('normal', pick(bytes, Int8Array, 24, 8, 4, true))
  g.setAttribute('uv', pick(bytes, Uint16Array, 24, 12, 2, true))
  g.setAttribute('bones', pick(bytes, Uint8Array, 24, 16, 4, false))
  g.setAttribute('weights', pick(bytes, Uint8Array, 24, 20, 4, true))
  return g
}
export function gunGeometry(file, id, lod) {
  const { g, bytes } = records(file, file.header[id].lods[lod], 16)
  g.setAttribute('position', pick(bytes, Int16Array, 16, 0, 4, false))
  g.setAttribute('normal', pick(bytes, Int8Array, 16, 8, 4, true))
  g.setAttribute('tint', pick(bytes, Uint8Array, 16, 12, 4, true))
  return g
}

let loading
export function loadArmy() {
  loading ??= (async () => {
    const images = new T.TextureLoader()
    const picture = async (url, srgb) => {
      const t = await images.loadAsync(url.href)
      t.flipY = false
      t.anisotropy = 2
      if (srgb) t.colorSpace = T.SRGBColorSpace
      return t
    }
    const [a, b, guns, ca, cb, na, nb] = await Promise.all([
      binary(new URL('./assets/soldier0.bin', import.meta.url)),
      binary(new URL('./assets/soldier1.bin', import.meta.url)),
      binary(new URL('./assets/guns.bin', import.meta.url)),
      picture(new URL('./assets/soldier0.webp', import.meta.url), true),
      picture(new URL('./assets/soldier1.webp', import.meta.url), true),
      picture(new URL('./assets/soldier0-normal.webp', import.meta.url)),
      picture(new URL('./assets/soldier1-normal.webp', import.meta.url)),
    ])
    return { sides: [a, b], guns, colour: [ca, cb], normal: [na, nb] }
  })()
  loading.catch(() => (loading = null))
  return loading
}

const skin = /* glsl */ `
  uniform sampler2D skeleton;
  attribute vec4 bones, weights;
  attribute vec4 man;   // row, kit mask, tone, height of the ground
  attribute vec4 wound, scar;
  varying vec4 vHit;
  varying vec4 vMan;
  vec2 woundDistance(vec3 p, vec4 hit){
    if(hit.w==0.) return vec2(3.);
    return vec2(dot(p.xz,hit.xy)-hit.z,(p.y-hit.w+1.)*length(hit.xy));
  }
  vec3 rotate(vec4 q, vec3 v){ return v + 2.*cross(q.xyz, cross(q.xyz, v) + q.w*v); }
  void skinned(inout vec3 p, inout vec3 n){
    vec3 a=vec3(0.), b=vec3(0.);
    float total=0.;
    int row=int(man.x+.5);
    for(int i=0;i<INFLUENCES;i++){
      float w=weights[i];
      if(w<.002) continue;
      int c=int(bones[i]+.5)*2;
      vec4 q=texelFetch(skeleton, ivec2(c,row), 0);
      vec3 t=texelFetch(skeleton, ivec2(c+1,row), 0).xyz;
      a+=w*(rotate(q,p)+t);
      b+=w*rotate(q,n);
      total+=w;
    }
    // Distant men use two bones a vertex. Share out what the rest carried.
    p=a/max(total,.01); n=b;
  }
  bool worn(){ return ((int(man.y+.5) >> int(position4.w+.5)) & 1)==1; }
`

export function cloth(shared, colour, normal, skeleton, detail) {
  const material = new T.MeshLambertMaterial({ map: colour, side: T.DoubleSide })
  if (detail) {
    material.normalMap = normal
    material.normalScale.set(1, 1)
  }
  material.defines = { INFLUENCES: detail ? 4 : 2, ...(detail ? { DETAIL: 1 } : {}) }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { skeleton: { value: skeleton }, tile: { value: shared.tile }, wet: shared.wet })
    shader.vertexShader =
      skin.replace('position4', 'part') +
      shader.vertexShader
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normal; vec3 posed=position*' + (2 / 32767) + ';')
        .replace(
          '#include <defaultnormal_vertex>',
          `
        vHit=vec4(woundDistance(posed-vec3(0.,.905,0.),wound),woundDistance(posed-vec3(0.,.905,0.),scar));
        vMan=vec4(man.z,posed.y,man.w,0.);
        skinned(posed,objectNormal);
        #include <defaultnormal_vertex>`,
        )
        .replace('#include <begin_vertex>', 'vec3 transformed=worn()?posed:vec3(0.,-99.,0.);')
    shader.vertexShader = shader.vertexShader.replace('attribute vec4 bones', 'attribute float part;\n  attribute vec4 bones').replace('part.w', 'part')
    shader.fragmentShader =
      `varying vec4 vHit; varying vec4 vMan; uniform sampler2D tile; uniform float wet;\n` +
      shader.fragmentShader
        // Coat tails and cuffs show their lining. Light it as the outside.
        .replace('#include <normal_fragment_begin>', T.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
        .replace(
          '#include <normal_fragment_maps>',
          `
        float rough=.82;
        #ifdef DETAIL
          vec3 texel=texture2D(normalMap,vNormalMapUv).xyz;
          rough=texel.z;
          vec3 mapN=vec3(texel.xy*2.-1.,0.);
          mapN.z=sqrt(max(.05,1.-dot(mapN.xy,mapN.xy)));
          normal=normalize(tbn*mapN);
        #endif`,
        )
        .replace(
          '#include <opaque_fragment>',
          `
        vec3 viewDir=normalize(vViewPosition);
        vec3 worldN=inverseTransformDirection(normal,viewMatrix);
        float skyN=max(worldN.y,0.);
        float edge=1.-abs(dot(normal,viewDir));
        // No two coats left the dye works or the last trench alike.
        outgoingLight*=mix(vec3(.80,.86,.92),vec3(1.12,1.05,.96),vMan.x);
        #ifdef DETAIL
          vec3 grain=texture2D(tile,vMapUv*7.+vMan.x*3.1).rgb;
          float splash=smoothstep(.62,.9,grain.r*.5+grain.b*.6+.55*(1.-smoothstep(.1,1.05,vMan.y)));
          outgoingLight=mix(outgoingLight,outgoingLight*vec3(.62,.52,.42),splash*.55);
        #endif
        // Contact shade: less sky reaches the boots than the shoulders.
        outgoingLight*=.62+.38*smoothstep(.0,.75,vMan.y);
        float gloss=1.-rough;
        vec3 h=normalize(viewDir+mat3(viewMatrix)*vec3(-.471,.421,-.776));
        float glint=max(0.,dot(normal,h));
        outgoingLight+=pow(glint,mix(12.,64.,gloss))*(gloss*gloss*.6+wet*.05)*vec3(1.,.88,.7);
        // Wool has a nap that catches the low sun along its edge. Leather has none.
        float nap=mix(.22,.8,smoothstep(.02,.085,dot(diffuseColor.rgb,vec3(.333))));
        outgoingLight+=edge*edge*edge*(vec3(.030,.040,.054)*(.35+skyN)+vec3(.46,.31,.16)*max(dot(worldN,vec3(-.471,.421,-.776)),0.)*nap);
        outgoingLight+=pow(skyN,5.)*(.018+.09*gloss+.05*wet)*vec3(.63,.78,1.);
        if(abs(vHit.y)<.61||abs(vHit.w)<.61){
          vec2 at=dot(vHit.xy,vHit.xy)<dot(vHit.zw,vHit.zw)?vHit.xy:vHit.zw;
          vec3 g=texture2D(tile,at*1.7).rgb;
          float trail=clamp(-at.y,0.,.39);
          at.y+=trail*.56;
          float radius=length(at*vec2(1.13,1.))+.09*(g.g-.47)+.07*(g.r-.48);
          float stain=1.-smoothstep(.045,.19,radius);
          vec3 blood=mix(vec3(.105,.004,.003),vec3(.040,.002,.0015),smoothstep(0.,.13,radius))*(.45+skyN);
          outgoingLight=mix(outgoingLight,blood+vec3(.2,.1,.08)*pow(glint,25.),stain*.94);
          outgoingLight*=.15+.85*smoothstep(.008,.03,radius);
        }
        #include <opaque_fragment>`,
        )
        .replace('#include <fog_fragment>', shared.fog ?? '#include <fog_fragment>')
  }
  material.customProgramCacheKey = () => 'cloth' + +detail + (shared.fog ? 'f' : '')
  return material
}

export function metal(shared) {
  const material = new T.MeshLambertMaterial()
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { tile: { value: shared.tile }, wet: shared.wet })
    shader.vertexShader =
      'attribute vec4 tint; varying vec4 vTint; varying vec3 vRest;\n' +
      shader.vertexShader
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normal; vec3 rest=position*' + (2 / 32767) + ';')
        .replace('#include <begin_vertex>', 'vec3 transformed=rest; vTint=tint; vRest=rest;')
    shader.fragmentShader =
      'varying vec4 vTint; varying vec3 vRest; uniform sampler2D tile; uniform float wet;\n' +
      shader.fragmentShader
        .replace('#include <color_fragment>', 'diffuseColor.rgb*=vTint.rgb*vTint.rgb*(.4+.6*vTint.rgb);')
        .replace(
          '#include <opaque_fragment>',
          `
        vec3 viewDir=normalize(vViewPosition);
        vec3 worldN=inverseTransformDirection(normal,viewMatrix);
        float skyN=max(worldN.y,0.);
        bool wood=vTint.a<.3, cloth=vTint.a>.8;
        vec3 grain=texture2D(tile,wood?vec2(vRest.z*.55,(vRest.y+vRest.x)*7.):vRest.zy*3.+vRest.x).rgb;
        outgoingLight*=wood?.62+.72*grain.r:.72+.55*grain.g;
        float dirt=smoothstep(.5,.85,texture2D(tile,vRest.zy*1.3).r);
        outgoingLight=mix(outgoingLight,outgoingLight*vec3(.75,.62,.5),dirt*.4);
        vec3 h=normalize(viewDir+mat3(viewMatrix)*vec3(-.471,.421,-.776));
        float glint=max(0.,dot(normal,h)), edge=1.-abs(dot(normal,viewDir));
        float shine=cloth?.02:wood?.10:.34;
        outgoingLight+=pow(glint,wood?18.:38.)*shine*(.5+grain.g)*vec3(1.,.9,.75);
        outgoingLight+=pow(skyN,4.)*shine*.26*vec3(.63,.78,1.);
        outgoingLight+=edge*edge*edge*shine*.5*vec3(.42,.5,.6)*(.3+skyN);
        #include <opaque_fragment>`,
        )
        .replace('#include <fog_fragment>', shared.fog ?? '#include <fog_fragment>')
  }
  material.customProgramCacheKey = () => 'metal' + (shared.fog ? 'f' : '')
  return material
}

// Sun shadows without a second shadow map: the light body mesh is flattened
// along the sun's rays onto the terrain. Stencil keeps overlaps even.
function silhouette(shared, skeleton) {
  const material = new T.ShaderMaterial({
    uniforms: { skeleton: { value: skeleton }, sun: { value: new T.Vector3(-42, 37, -71).normalize() }, relief: { value: shared.relief }, strength: { value: 0.46 } },
    defines: { INFLUENCES: 2 },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -6,
    stencilWrite: true,
    stencilFunc: T.EqualStencilFunc,
    stencilRef: 0,
    stencilZPass: T.IncrementStencilOp,
    vertexShader:
      'attribute float part;' +
      skin.replace('position4.w', 'part') +
      /* glsl */ `
      uniform vec3 sun; uniform sampler2D relief; varying float vFade; varying float vDepth;
      float ground(vec2 p){ return texture2D(relief,(p+vec2(73.,49.))/vec2(146.,98.)).r; }
      void main(){
        vec3 p=position*${2 / 32767}, n=normal;
        skinned(p,n);
        // Walk down the ray to the soil. Two refinements follow a slope.
        float d=max(0.,p.y-man.w);
        vec3 q=p-sun*(d/sun.y);
        for(int i=0;i<3;i++){ d+=(q.y-ground(q.xz))*.9; q=p-sun*(max(0.,d)/sun.y); }
        q.y=ground(q.xz)+.012;
        vFade=max(0.,d);
        vec4 mv=viewMatrix*vec4(q,1.);
        vDepth=-mv.z;
        gl_Position=worn()?projectionMatrix*mv:vec4(0.,0.,-9.,1.);
      }`,
    fragmentShader: /* glsl */ `
      uniform float strength; varying float vFade; varying float vDepth;
      void main(){
        float a=strength*(1.-.55*smoothstep(.2,1.8,vFade))*(1.-smoothstep(14.,30.,vDepth));
        if(a<.01) discard;
        gl_FragColor=vec4(.035,.036,.045,a);
      }`,
  })
  return material
}

// The soil as a texture: height for the shadows, slope for the shading.
export function reliefMap() {
  const w = 292,
    h = 196,
    half = new Uint16Array(w * h * 4),
    put = T.DataUtils.toHalfFloat
  for (let j = 0, o = 0; j < h; j++)
    for (let i = 0; i < w; i++, o += 4) {
      const x = ((i + 0.5) / w) * 146 - 73,
        z = ((j + 0.5) / h) * 98 - 49
      half[o] = put(height(x, z))
      half[o + 1] = put((height(x + 0.8, z) - height(x - 0.8, z)) / 1.6)
      half[o + 2] = put((height(x, z + 0.8) - height(x, z - 0.8)) / 1.6)
      half[o + 3] = put(1)
    }
  const t = new T.DataTexture(half, w, h, T.RGBAFormat, T.HalfFloatType)
  t.magFilter = t.minFilter = T.LinearFilter
  t.needsUpdate = true
  return t
}

const matrix = new T.Matrix4(),
  one = new T.Vector3(1, 1, 1)
export class Army {
  constructor(scene, assets, shared, { max = 100, shadows = false } = {}) {
    this.max = max
    this.assets = assets
    this.rigs = assets.sides.map((s) => new Rig(s.header.joints, s.header.parents))
    this.data = new Float32Array(boneCount * 8 * max)
    this.skeleton = new T.DataTexture(this.data, boneCount * 2, max, T.RGBAFormat, T.FloatType)
    this.skeleton.needsUpdate = true
    const instance = (g, name, size, n) => {
      const a = new T.InstancedBufferAttribute(new Float32Array(size * n), size)
      a.setUsage(T.DynamicDrawUsage)
      g.setAttribute(name, a)
      return a
    }
    const body = (side, lod, material, share) => {
      const g = share ? new T.InstancedBufferGeometry() : soldierGeometry(assets.sides[side], lod)
      if (share) {
        g.index = share.g.index
        g.boundingSphere = share.g.boundingSphere
        for (const k of ['position', 'normal', 'uv', 'bones', 'weights', 'part']) g.setAttribute(k, share.g.attributes[k])
      } else {
        const p = g.attributes.position,
          part = new Float32Array(p.count),
          xyz = new Int16Array(p.count * 3)
        for (let i = 0; i < p.count; i++) {
          part[i] = p.array[i * 4 + 3]
          xyz.set(p.array.subarray(i * 4, i * 4 + 3), i * 3)
        }
        g.setAttribute('part', new T.BufferAttribute(part, 1))
        g.setAttribute('position', new T.BufferAttribute(xyz, 3))
      }
      const mesh = new T.Mesh(g, material)
      const draw = { g, mesh, man: instance(g, 'man', 4, max), wound: instance(g, 'wound', 4, max), scar: instance(g, 'scar', 4, max), n: 0 }
      mesh.frustumCulled = false
      mesh.receiveShadow = !!shared.receive
      mesh.matrixAutoUpdate = false
      // Men stand in front of the ground: draw them first, then only shade
      // the ground that still shows.
      mesh.renderOrder = -6 + lod
      scene.add(mesh)
      return draw
    }
    this.bodies = [0, 1].map((side) => {
      const near = cloth(shared, assets.colour[side], assets.normal[side], this.skeleton, true),
        far = cloth(shared, assets.colour[side], null, this.skeleton, false)
      return [body(side, 0, near), body(side, 1, near), body(side, 2, far)]
    })
    this.shadows = shadows
      ? [0, 1].map((side) => {
          const s = body(side, 2, (this.shade ??= silhouette(shared, this.skeleton)), this.bodies[side][2])
          s.mesh.renderOrder = -1
          return s
        })
      : null
    const steel = metal(shared)
    this.guns = weapons.map((w) =>
      [0, 1].map((lod) => {
        const g = gunGeometry(assets.guns, w.id, lod),
          p = g.attributes.position,
          xyz = new Int16Array(p.count * 3)
        for (let i = 0; i < p.count; i++) xyz.set(p.array.subarray(i * 4, i * 4 + 3), i * 3)
        g.setAttribute('position', new T.BufferAttribute(xyz, 3))
        const mesh = new T.InstancedMesh(g, steel, max)
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
        mesh.frustumCulled = false
        mesh.receiveShadow = !!shared.receive
        mesh.count = 0
        mesh.renderOrder = -6
        scene.add(mesh)
        return mesh
      }),
    )
    this.grips = weapons.map((w) => assets.guns.header[w.id])
    this.begin()
  }
  begin() {
    this.row = 0
    for (const d of this.draws()) d.n = 0
    for (const pair of this.guns) for (const g of pair) g.count = 0
  }
  *draws() {
    for (const side of this.bodies) yield* side
    if (this.shadows) yield* this.shadows
  }
  // The caller has just posed this side's rig. Returns false when full.
  add(side, lod, mask, tone, ground, wound, scar, shadow = true) {
    if (this.row >= this.max) return false
    const row = this.row++
    this.rigs[side].write(this.data, row)
    const put = (d) => {
      d.man.setXYZW(d.n, row, mask, tone, ground)
      if (wound) d.wound.setXYZW(d.n, ...wound)
      else d.wound.setXYZW(d.n, 0, 0, 0, 0)
      if (scar) d.scar.setXYZW(d.n, ...scar)
      else d.scar.setXYZW(d.n, 0, 0, 0, 0)
      d.n++
    }
    put(this.bodies[side][lod])
    if (shadow && this.shadows) put(this.shadows[side])
    return true
  }
  arm(weapon, lod, position, rotation) {
    const mesh = this.guns[weapon][lod]
    if (mesh.count < this.max) mesh.setMatrixAt(mesh.count++, matrix.compose(position, rotation, one))
  }
  finish() {
    this.skeleton.needsUpdate = true
    for (const d of this.draws()) {
      d.mesh.visible = d.n > 0
      d.g.instanceCount = d.n
      for (const a of [d.man, d.wound, d.scar]) {
        a.clearUpdateRanges()
        a.addUpdateRange(0, d.n * 4)
        a.needsUpdate = d.n > 0
      }
    }
    for (const pair of this.guns)
      for (const g of pair) {
        g.visible = g.count > 0
        if (g.visible) {
          g.instanceMatrix.clearUpdateRanges()
          g.instanceMatrix.addUpdateRange(0, g.count * 16)
          g.instanceMatrix.needsUpdate = true
        }
      }
  }
}
