import * as T from 'three'
import { random } from './ground.js'
import { rain } from './weather.js'
import { flareLight, flareX } from './conditions.js'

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
  const cold = new T.Color(0x81949d),
    amber = new T.Color(0xb9a391)
  scene.background = cold
  scene.fog = new T.FogExp2(cold, 0.035)
  const sun = new T.DirectionalLight(0xffe6c6, 3.35)
  sun.position.set(-42, 37, -71)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -98, right: 98, bottom: -60, top: 60, near: 1, far: 210 })
  sun.shadow.normalBias = 0.044
  sun.shadow.bias = -0.00015
  const fill = new T.HemisphereLight(0xbfdeff, 0x837067, 1.49)
  scene.add(sun, fill)
  const time = { value: 0 },
    wet = { value: 0 }
  const rainfall = rain(scene, time, wet)
  const haze = { value: new T.Color() }
  const coolSun = sun.color.clone(),
    hotSun = new T.Color(0xffcf8f)
  function weather(tick, scale, x) {
    rainfall(tick, scale)
    const power = flareLight(tick) * Math.max(0, 1 - Math.abs(x - flareX(tick)) / 54)
    const flicker = power * (0.95 + 0.05 * Math.sin(tick * 0.74))
    sun.color.copy(coolSun).lerp(hotSun, flicker)
    sun.intensity = 4.38 - wet.value * 0.94 + flicker * 2.8
    fill.intensity = 1.47 + power * 0.35
    scene.fog.color.copy(cold).lerp(amber, power * 0.81)
    haze.value.copy(scene.fog.color).convertLinearToSRGB()
  }
  const sky = new T.Mesh(
    new T.SphereGeometry(66, 24, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { tile: { value: tile }, time, wet, haze },
      vertexShader: `varying vec3 v;
    void main(){v=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
    varying vec3 v;
    uniform sampler2D tile;
    uniform float time;
    uniform float wet;
    uniform vec3 haze;
    void main(){
      vec3 n=normalize(v);
      vec2 uv=n.xz/(max(.0,n.y)+.42)*.51;
      float cloud=.69*texture2D(tile,uv+vec2(time*.004,0.)).r+.31*texture2D(tile,uv*3.7+vec2(time*.009,0.)).r;
      // A low break in the overcast. The disc and its halo use the
      // cloud field already sampled for the sky, including its rain darkening.
      float sun=max(0.,dot(n,normalize(vec3(-.57,.196,-1.))));
      float opening=smoothstep(.22,.7,cloud);
      float halo=pow(sun,18.);
      vec3 sky=mix(vec3(.108,.151,.208),vec3(.69,.736,.764),smoothstep(.24,.74,cloud));
      sky*=1.-wet*(.21+.18*(1.-cloud));
      sky+=vec3(.72,.457,.211)*halo*(.19+opening*.65);
      sky=mix(haze,sky,smoothstep(.012,.328,n.y));
      sky+=vec3(.172,.092,.047)*halo;
      sky+=vec3(.65,.48,.29)*(.21+.65*opening)*
           (smoothstep(.996,1.,sun)*.58+smoothstep(.99966,.99988,sun));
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
          '#include <fog_vertex>',
          `
          #include <fog_vertex>
          // Mist settles into the folds below the skyline. Let the tops of
          // trees and snapped telegraph poles break through the cloud layer.
          float altitude = cameraPosition.y + (vec4(mvPosition.xyz,0.) * viewMatrix).y;
          vFogDepth *= 1. - .68*smoothstep(1.7,7.2,altitude);
          `,
        )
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
      shader.fragmentShader
        .replace(
          '#include <opaque_fragment>',
          `
        vec3 viewDir=normalize(vViewPosition);
        vec3 worldN=inverseTransformDirection(normal,viewMatrix);
        float skyN=max(worldN.y,0.);
        float edge=1.-abs(dot(normal,viewDir));
        float rim=edge*edge*edge;
        float sunward=max(dot(worldN,vec3(-.471,.421,-.776)),0.);
        #ifdef INFANTRY
          vec3 grain=texture2D(tile,vField.xy*1.6).rgb;
          outgoingLight*=.59+.42*grain.g+.28*grain.r+.32*grain.b;
          float glint=max(0.,dot(normal,normalize(viewDir+mat3(viewMatrix)*vec3(-.471,.421,-.776))));
          outgoingLight+=pow(glint,32.)*vec3(.11,.099,.085)*(.62+grain.g);
          outgoingLight+=rim*(vec3(.042,.065,.09)*(.28+skyN)+vec3(.59,.362,.171)*sunward);
          outgoingLight+=.063*pow(skyN,8.)*vec3(.73,.85,1.);
          outgoingLight*=vec3(.86,.913,.983);
          outgoingLight+=smoothstep(.72,.93,grain.b)*skyN*.12*wet;
        #else
          vec3 grain=texture2D(tile,vField.xy*.305).rgb;
          float mud=vField.z;
          float water=vField.w;
          outgoingLight*=.28+.67*grain.r+.55*grain.g+.46*grain.b;
          // Low sun picks up the wet patches and leaves a cooler tone in shadow.
          float gloss=smoothstep(.53,.74,grain.r*.74+grain.g*.26);
          outgoingLight*=vec3(.72,.745,.79);
          float slick = gloss*skyN*mud;
          outgoingLight+=slick*(.077+rim)*vec3(.117,.18,.243);
          // Broken reflections across churned mud. Break the specular
          // stripe with wetness from the same soil sample.
          vec3 reflected=reflect(-viewDir,normal);
          float glint=max(0.,dot(reflected,mat3(viewMatrix)*vec3(-.478,.26,-.839)));
          outgoingLight+=vec3(.73,.501,.311)*pow(glint,18.)*slick*(wet+.11);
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
        .replace(
          '#include <fog_fragment>',
          `
        #include <fog_fragment>
        // Warm forward scattering only on the sun-facing horizon. Keep
        // contrast in the foreground and preserve the original sight ranges.
        float scatter=max(0.,dot(-viewDir,mat3(viewMatrix)*vec3(-.488,.166,-.855)));
        gl_FragColor.rgb+=vec3(.172,.092,.047)*fogFactor*pow(scatter,18.);
        `,
        )
  }
  const infantry = solid.clone()
  infantry.defines = { ...solid.defines, INFANTRY: 1 }
  infantry.onBeforeCompile = solid.onBeforeCompile
  return { sky, solid, infantry, time, weather, tile }
}
