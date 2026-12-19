import * as T from 'three'
import { random } from './ground.js'
import { rain } from './weather.js'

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
  const sun = new T.DirectionalLight(0xffdfbc, 4.65)
  sun.position.set(-62, 41, -38)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -70, right: 70, bottom: -62, top: 62, near: 1, far: 210 })
  sun.shadow.normalBias = 0.044
  sun.shadow.bias = -0.00015
  scene.add(sun, new T.HemisphereLight(0xd3e7ff, 0x82818b, 1.73))
  const time = { value: 0 },
    wet = { value: 0 }
  const weather = rain(scene, time, wet)
  const sky = new T.Mesh(
    new T.SphereGeometry(66, 24, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { tile: { value: tile }, time, wet },
      vertexShader: `varying vec3 v;
    void main(){v=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
    varying vec3 v;
    uniform sampler2D tile;
    uniform float time;
    uniform float wet;
    void main(){
      vec3 n=normalize(v);
      vec2 uv=n.xz/(max(.0,n.y)+.42)*.51;
      vec3 haze=vec3(.612,.682,.718);
      float cloud=.74*texture2D(tile,uv+vec2(time*.001,0.)).r+.26*texture2D(tile,uv*2.7).r;
      float sun=pow(max(0.,dot(n,normalize(vec3(-.59,.377,-1.)))),12.);
      vec3 sky=mix(vec3(.25,.34,.411),vec3(.724,.799,.84),cloud);
      sky+=vec3(.52,.38,.225)*sun*(cloud+.15);
      sky*=1.-wet*(.21+.34*(1.-cloud));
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
    shader.uniforms.wet = wet
    shader.vertexShader =
      `varying vec4 vField;
      #ifdef INFANTRY
        attribute vec4 pose;
      #endif
      ` +
      shader.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          `
        #include <beginnormal_vertex>
        #ifdef INFANTRY
          mat2 shoulder=mat2(pose.x,pose.y,-pose.y,pose.x);
          objectNormal.yz=mix(objectNormal.yz,shoulder*objectNormal.yz,uv.x);
        #endif
      `,
        )
        .replace(
          '#include <begin_vertex>',
          `
      #include <begin_vertex>
      #ifdef INFANTRY
        vec2 pivot=vec2(.452,-.09);
        vec2 raised=shoulder*(position.yz-pivot)+pivot;
        transformed.yz=mix(position.yz,raised+vec2(pose.w,0.),uv.x);
        transformed.z+=uv.y*(abs(pose.z)*.11-position.x*pose.z*.71);
        transformed.y+=uv.y*abs(pose.z)*.081;
      #endif
      // Project in object space so the grain follows the uniform as it moves.
      vField=vec4(position.xz+position.y*vec2(.52,1.11),uv);
    `,
        )
    shader.fragmentShader =
      'varying vec4 vField; uniform sampler2D tile;uniform float time,wet;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        vec3 viewDir=normalize(vViewPosition);
        vec3 worldN=inverseTransformDirection(normal,viewMatrix);
        float skyN=max(worldN.y,0.);
        float edge=1.-abs(dot(normal,viewDir));
        float rim=edge*edge*edge;
        float sunward=max(dot(worldN,vec3(-.682,.619,-.39)),0.);
        #ifdef INFANTRY
          vec3 grain=texture2D(tile,vField.xy*1.6).rgb;
          outgoingLight*=.59+.42*grain.g+.28*grain.r+.32*grain.b;
          float glint=max(0.,dot(normal,normalize(viewDir+mat3(viewMatrix)*vec3(-.742,.49,-.455))));
          outgoingLight+=pow(glint,32.)*vec3(.11,.099,.085)*(.62+grain.g);
          outgoingLight+=rim*(vec3(.042,.065,.09)*(.28+skyN)+vec3(.39,.258,.141)*sunward);
          outgoingLight+=.063*pow(skyN,8.)*vec3(.73,.85,1.);
          outgoingLight*=vec3(.91,.94,.98);
          outgoingLight+=smoothstep(.72,.93,grain.b)*skyN*.12*wet;
        #else
          vec3 grain=texture2D(tile,vField.xy*.305).rgb;
          float mud=vField.z;
          float water=vField.w;
          outgoingLight*=.28+.67*grain.r+.55*grain.g+.46*grain.b;
          // Low sun picks up the wet patches and leaves a cooler tone in shadow.
          float gloss=smoothstep(.53,.74,grain.r*.74+grain.g*.26);
          outgoingLight*=vec3(.75,.806,.88);
          float slick = gloss*skyN*mud;
          outgoingLight+=slick*(.15+rim)*vec3(.11,.155,.20);
          outgoingLight+=rim*vec3(.023,.037,.058)*skyN*(.17+mud*grain.g);
          if(water>.2 && water<.6){
            // Streaks across timber end grain, damp knots and split ends.
            vec3 wood=texture2D(tile,vField.xy*vec2(.19,2.38)).rgb;
            outgoingLight*=.45+.85*wood.g+.33*wood.r;
            outgoingLight+=vec3(.092,.13,.16)*rim*wood.r*skyN;
            slick=wood.r*skyN*.7;
          }
          if(water>.9){
            vec2 ripple=vec2(.15,.83)*vField.xy+vec2(.0,time*.029);
            float wave=texture2D(tile,ripple).r;
            vec3 reflection=mix(vec3(.049,.084,.103),vec3(.36,.49,.59),rim*.93+wave*.18);
            outgoingLight=mix(outgoingLight*.3,reflection,clamp(1.3*wave+.34*grain.r,.13,.95));
            // Each patch has a different drop time and a fading ring pair.
            vec2 cell = vField.xy*1.94;
            vec2 seed=texture2D(tile,(floor(cell)+.5)/256.).gb;
            float age=fract(time*1.73+seed.x*7.);
            float radius=length(fract(cell)-.5-(seed-.5)*.33);
            float ring=abs(abs(radius-.32*age)-.027);
            outgoingLight+=wet*(1.-age)*(1.-smoothstep(.0,.022,ring))*.46;
            outgoingLight+=smoothstep(.72,.86,wave)*.21;
            slick=.74+wave*.51;
          }
          #if NUM_POINT_LIGHTS > 0
            // Approximate the fire reflected in wet ground using the existing
            // blast light. No reflection texture or second render required.
            vec3 toFire=pointLights[0].position+vViewPosition;
            float facing=max(0.,dot(reflect(-viewDir,normal),normalize(toFire)));
            outgoingLight+=pointLights[0].color*slick*pow(facing,10.)*.24/(5.+dot(toFire,toFire));
          #endif
        #endif
        #include <opaque_fragment>`,
      )
  }
  const infantry = solid.clone()
  infantry.defines = { ...solid.defines, INFANTRY: 1 }
  infantry.onBeforeCompile = solid.onBeforeCompile
  return { sky, solid, infantry, time, weather }
}
