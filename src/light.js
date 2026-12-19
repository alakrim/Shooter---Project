import * as T from 'three'
import { random } from './ground.js'

// One seamless 256 KiB tile feeds the skydome, puddles, cloth and churned soil.
// Store broad turbulence, fine grit and sparse chips on separate channels.
function weathering() {
  const n = 256,
    pixels = new Uint8Array(n * n * 4),
    r = random(51362)
  const grid = Float32Array.from({ length: n * n }, r)
  function noise(x, y, size) {
    const u = (x * size) / n,
      v = (y * size) / n,
      i = Math.floor(u),
      j = Math.floor(v)
    const a = u - i,
      b = v - j,
      s = (i + 1) % size,
      t = ((j + 1) % size) * n
    return (
      (grid[j * n + i] * (1 - a) + grid[j * n + s] * a) * (1 - b) +
      (grid[t + i] * (1 - a) + grid[t + s] * a) * b
    )
  }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = 4 * (y * n + x)
      pixels[i] =
        116 * noise(x, y, 4) +
        65 * noise(x, y, 8) +
        40 * noise(x, y, 16) +
        23 * noise(x, y, 32) +
        11 * noise(x, y, 64)
      pixels[i + 1] = 112 * noise(x, y, 32) + 75 * noise(x, y, 64) + 68 * r()
      pixels[i + 2] = r() ** 9 * 255
      pixels[i + 3] = 255
    }
  const tile = new T.DataTexture(pixels, n, n)
  tile.wrapS = tile.wrapT = T.RepeatWrapping
  tile.magFilter = T.LinearFilter
  tile.minFilter = T.LinearMipmapLinearFilter
  tile.generateMipmaps = true
  tile.needsUpdate = true
  return tile
}

export function lighting(scene, renderer) {
  const tile = weathering()
  scene.background = new T.Color(0x9caeb7)
  scene.fog = new T.FogExp2(0x9caeb7, 0.035)
  const sun = new T.DirectionalLight(0xffdfb8, 3.8)
  sun.position.set(-59, 51, -34)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -70, right: 70, bottom: -62, top: 62, near: 1, far: 210 })
  sun.shadow.normalBias = 0.044
  sun.shadow.bias = -0.00015
  scene.add(sun, new T.HemisphereLight(0xd2e5fc, 0x939097, 1.96))
  const time = { value: 0 }
  const sky = new T.Mesh(
    new T.SphereGeometry(66, 24, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { tile: { value: tile }, time },
      vertexShader: `varying vec3 v;
    void main(){v=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
    varying vec3 v;
    uniform sampler2D tile;
    uniform float time;
    void main(){
      vec3 n=normalize(v);
      vec2 uv=n.xz/(max(.0,n.y)+.42)*.51;
      vec3 haze=vec3(.612,.682,.718);
      float cloud=.74*texture2D(tile,uv+vec2(time*.001,0.)).r+.26*texture2D(tile,uv*2.7).r;
      float sun=pow(max(0.,dot(n,normalize(vec3(-.59,.377,-1.)))),12.);
      vec3 sky=mix(vec3(.25,.34,.411),vec3(.724,.799,.84),cloud);
      sky+=vec3(.52,.38,.225)*sun*(cloud+.15);
      sky=mix(haze,sky,smoothstep(-.055,.33,n.y));
      gl_FragColor=vec4(sky,1.);
    }`,
    }),
  )
  sky.renderOrder = 10
  scene.add(sky)
  const solid = new T.MeshLambertMaterial({ vertexColors: true })
  // Extend Three's lighting pass so instancing, the cached shadow and fog are shared.
  solid.onBeforeCompile = (shader) => {
    shader.uniforms.tile = { value: tile }
    shader.uniforms.time = time
    shader.vertexShader =
      'varying vec4 vField;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      // Project in object space so the grain follows the uniform as it moves.
      vField=vec4(position.xz+position.y*vec2(.52,1.11),uv);
    `,
      )
    shader.fragmentShader =
      'varying vec4 vField; uniform sampler2D tile;uniform float time;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        vec3 viewDir=normalize(vViewPosition);
        vec3 worldN=inverseTransformDirection(normal,viewMatrix);
        float skyN=max(worldN.y,0.);
        float edge=1.-abs(dot(normal,viewDir));
        float rim=edge*edge*edge;
        float sunward=max(dot(worldN,vec3(-.682,.619,-.39)),0.);
        #ifdef USE_INSTANCING
          vec3 grain=texture2D(tile,vField.xy*1.6).rgb;
          outgoingLight*=.79+.31*grain.g+.11*grain.r;
          outgoingLight+=rim*(vec3(.032,.048,.062)*(.28+skyN)+vec3(.235,.18,.11)*sunward);
          outgoingLight+=.04*pow(skyN,8.)*vec3(.73,.85,1.);
        #else
          vec3 grain=texture2D(tile,vField.xy*.305).rgb;
          float mud=vField.z;
          float water=vField.w;
          outgoingLight*=.49+.59*grain.r+.45*grain.g+.23*grain.b;
          outgoingLight+=rim*vec3(.023,.037,.058)*skyN*(.17+mud*grain.g);
          if(water>.5){
            vec2 ripple=vec2(.15,.83)*vField.xy+vec2(.0,time*.029);
            float wave=texture2D(tile,ripple).r;
            vec3 reflection=mix(vec3(.049,.084,.103),vec3(.36,.49,.59),rim*.93+wave*.18);
            outgoingLight=mix(outgoingLight*.3,reflection,clamp(1.3*wave+.34*grain.r,.13,.95));
            outgoingLight+=smoothstep(.72,.86,wave)*.27;
          }
        #endif
        #include <opaque_fragment>`,
      )
  }
  return { sky, solid, time }
}
