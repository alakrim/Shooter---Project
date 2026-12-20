import * as T from 'three'
import { random } from './ground.js'
import { rain } from './weather.js'
import { horizon } from './horizon.js'
import { flareLight, flareX } from './conditions.js'

// One seamless 256 KiB tile feeds the skydome, puddles, cloth and soil.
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
  // Bake slopes, cavities and raised gravel into a second tile. Wet clay
  // needs a single extra sample, with mipmaps smoothing distant highlights.
  const relief = new Uint8ClampedArray(pixels.length)
  const elevation = (x, y) => {
    const i = 4 * ((y & 255) * n + (x & 255))
    return pixels[i + 1] * 0.54 + pixels[i + 2] * 0.16 - Math.abs(pixels[i] - 116) * 0.86
  }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = 4 * (y * n + x),
        h = elevation(x, y)
      const l = elevation(x - 1, y),
        r = elevation(x + 1, y),
        a = elevation(x, y - 1),
        b = elevation(x, y + 1)
      relief[i] = 128 + (l - r) * 2.1
      relief[i + 1] = 128 + (a - b) * 2.1
      relief[i + 2] = 120 + (h * 4 - l - r - a - b) * 0.84
      relief[i + 3] = h * 2.7 + 6
    }
  function repeat(data) {
    const tile = new T.DataTexture(data, n, n)
    tile.wrapS = tile.wrapT = T.RepeatWrapping
    tile.magFilter = T.LinearFilter
    tile.minFilter = T.LinearMipmapLinearFilter
    tile.generateMipmaps = true
    tile.needsUpdate = true
    return tile
  }
  return { tile: repeat(pixels), mudTile: repeat(new Uint8Array(relief.buffer)) }
}

export function lighting(scene, renderer) {
  const { tile, mudTile } = weathering()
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
      uniforms: { tile: { value: tile }, skyline: { value: horizon() }, time, wet, haze },
      vertexShader: `varying vec3 v;
    void main(){v=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
    varying vec3 v;
    uniform sampler2D tile;
    uniform sampler2D skyline;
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
      if(n.y>.02 && n.y<.239){
        float u=atan(n.x,-n.z)*.15915494+.5;
        float depth=texture2D(skyline,vec2(u,1.-4.*n.y)).r;
        float veil=smoothstep(.029,.086,n.y)*(1.-smoothstep(.199,.237,n.y));
        vec3 ridge=haze*vec3(.34,.411,.51)+halo*vec3(.32,.192,.104);
        sky=mix(sky,ridge,depth*veil*(.65-.15*wet));
      }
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
    shader.uniforms.mudTile = { value: mudTile }
    shader.uniforms.time = time
    shader.uniforms.wet = wet
    shader.vertexShader =
      `varying vec4 vField;
      #ifdef INFANTRY
        attribute vec4 pose, motion, wound, scar;
        attribute vec3 panel;
        varying vec4 vUniform;
        varying vec4 vHit;
        vec2 woundDistance(vec3 p,vec4 hit){
          if(hit.w==0.)return vec2(3.);
          return vec2(dot(p.xz,hit.xy)-hit.z,(p.y-hit.w+1.)*length(hit.xy));
        }
        mat2 spin(float angle){
          float s=sin(angle),c=cos(angle);
          return mat2(c,s,-s,c);
        }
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
          if(pose.w<0.)shoulder=spin(pose.w*(position.x<0.?1.06:.83))*shoulder;
          objectNormal.yz=mix(objectNormal.yz,shoulder*objectNormal.yz,uv.x);
          mat2 neck=spin(motion.x*panel.x);
          mat2 nod=spin(motion.y*panel.x);
          objectNormal.yz=nod*objectNormal.yz;
          objectNormal.xz=neck*objectNormal.xz;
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
        transformed.yz=mix(position.yz,raised+vec2(max(0.,pose.w),0.),uv.x);
        transformed.x-=position.x*min(0.,pose.w)*uv.x*.31;
        transformed.z+=uv.y*(abs(pose.z)*.11-position.x*pose.z*.71);
        transformed.y+=uv.y*abs(pose.z)*.081;
        vec3 head=transformed-vec3(0.,.61,-.108);
        head.yz=nod*head.yz;
        head.xz=neck*head.xz;
        transformed=head+vec3(0.,.61,-.108);
        transformed.y+=panel.y*motion.z;
        transformed.x+=panel.y*pose.z*.018;
        // Height, canvas, metal and a persistent variation for each soldier.
        vUniform=vec4(position.y,panel.yz,motion.w);
        // A wound is bound to the wool in rest space. The transverse axis
        // follows the bullet path on both sides of the body.
        vHit=vec4(woundDistance(position,wound),woundDistance(position,scar));
      // Use each panel's dominant plane, in rest pose. This keeps the weave
      // on a turning shoulder from stretching into long diagonal streaks.
      vec3 axis=abs(normal);
      vec2 clothUV=axis.x>axis.z?position.zy:position.xy;
      if(axis.y>max(axis.x,axis.z)) clothUV=position.xz;
      vField=vec4(clothUV,uv);
      #else
        // Keep the side grain of beams and the weave of sacks vertical.
        vec2 face = abs(normal.y)>.68 || uv.x>.9 || uv.y>.9
          ? position.xz : vec2(position.x+position.z,position.y);
        vField=vec4(face,uv);
      #endif
    `,
        )
    shader.fragmentShader =
      `varying vec4 vField; uniform sampler2D tile,mudTile;uniform float time,wet;
       #ifdef INFANTRY
         varying vec4 vUniform;
         varying vec4 vHit;
       #endif
       ` +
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
          float metal=vUniform.z, canvas=vUniform.y;
          // Oilcloth and worn steel catch the sky. Mud darkens the lower
          // hem and satchel, with different spatter for each uniform.
          vec2 cloth=vField.xy+vUniform.w*vec2(.481,.216);
          vec3 grain=texture2D(tile,cloth*1.34).rgb;
          vec3 fleck=texture2D(tile,cloth*.49).rgb;
          float dirt=(1.-smoothstep(-.28,.39,vUniform.x-.20*canvas))*(.36+fleck.g);
          float stains=smoothstep(.57,.87,grain.r*.36+fleck.g*.64+grain.b*.38+.27*dirt);
          float wear=clamp(.17*dirt+stains*.74+fleck.b*.25,0.,.95);
          vec3 wool=outgoingLight*(.42+.51*grain.g+.33*grain.r+.52*grain.b);
          wool*=mix(vec3(.86,.95,1.05),vec3(1.09,1.,.87),vUniform.w);
          wool*=1.-.24*(1.-skyN)*canvas;
          outgoingLight=mix(wool,vec3(.066,.044,.027)*(.31+skyN+.46*grain.g),wear);
          float glint=max(0.,dot(normal,normalize(viewDir+mat3(viewMatrix)*vec3(-.471,.421,-.776))));
          float polish=(.048+.34*metal)*(.36+grain.g)*(1.-wear);
          outgoingLight+=pow(glint,26.)*vec3(1.,.85,.64)*polish;
          outgoingLight+=rim*(vec3(.048,.073,.114)*(.32+skyN)+vec3(.72,.464,.206)*sunward);
          outgoingLight+=(.022+.077*metal)*pow(skyN,6.)*vec3(.63,.78,1.);
          outgoingLight+=smoothstep(.72,.95,grain.b)*skyN*(.08+metal*.21)*wet;
          if(abs(vHit.y)<.61||abs(vHit.w)<.61){
            vec2 woundUV=dot(vHit.xy,vHit.xy)<dot(vHit.zw,vHit.zw)?vHit.xy:vHit.zw;
            float trail=clamp(-woundUV.y,0.,.39);
            woundUV.x+=.028*(grain.r-.5)+.011*sin(vUniform.x*43.);
            woundUV.y+=trail*.56;
            float radius=length(woundUV*vec2(1.13,1.))+.065*(grain.g-.47)+.061*(fleck.r-.48);
            float soak=1.-smoothstep(.039,.162,radius);
            float spatter=smoothstep(.57,.93,grain.b+.27*fleck.g)*(1.-smoothstep(.13,.41,radius));
            float stain=clamp(soak+spatter,0.,1.)*(1.-.47*vField.z)*(1.-.39*metal);
            vec3 dried=vec3(.046,.0014,.001)*(.35+skyN+.46*grain.g);
            vec3 fresh=vec3(.125,.003,.0019)*(.38+skyN+.53*grain.g);
            vec3 blood=mix(fresh,dried,smoothstep(.0,.122,radius));
            blood+=vec3(.34,.17,.13)*pow(glint,25.)*grain.g;
            outgoingLight=mix(outgoingLight,blood,stain);
            // Broken fibres surrounding the puncture, with a much darker core.
            float rip=radius+.028*(grain.r-.48);
            outgoingLight+=vec3(.079,.034,.017)*grain.g*(1.-smoothstep(.0,.012,abs(rip-.031)));
            outgoingLight*=.12+.88*smoothstep(.01,.033,rip);
          }
        #else
          vec3 grain=texture2D(tile,vField.xy*.305).rgb;
          float mud=step(.95,vField.z);
          float water=vField.w;
          outgoingLight*=.28+.67*grain.r+.55*grain.g+.46*grain.b;
          outgoingLight*=vec3(.72,.745,.79);
          float slick=0.;
          vec3 sheen=normal;
          if(mud>.9){
            vec4 clod=texture2D(mudTile,vField.xy*vec2(.717,.923));
            // Rain collects in the creases and leaves the high spots rough.
            float film=smoothstep(.38,.72,grain.r*.69+grain.g*.27+.19*(1.-clod.a)+.11*wet);
            vec2 slope=(clod.rg-.5)*(.91-film*.58);
            sheen=normalize(normal+mat3(viewMatrix)*vec3(slope.x,0.,slope.y));
            outgoingLight*=(.34+.85*clod.b+.45*clod.a)*(1.13-film*.48);
            outgoingLight*=clamp(1.+slope.x*.95+slope.y*1.35,.32,1.85);
            slick=film*skyN*skyN;
            vec3 reflected=reflect(-viewDir,sheen);
            float glint=max(0.,dot(reflected,mat3(viewMatrix)*vec3(-.478,.26,-.839)));
            float skyLight=max(0.,dot(reflected,viewMatrix[1].xyz));
            outgoingLight+=slick*(.045+rim*skyLight)*vec3(.17,.254,.33);
            outgoingLight+=vec3(.73,.501,.311)*pow(glint,32.)*slick*(wet+.29);
          }
          outgoingLight+=rim*vec3(.023,.037,.058)*skyN*(.17+mud*grain.g);
          if(water>.2 && water<.6){
            // Streaks across timber end grain, damp knots and split ends.
            bool plank=vField.z>.05;
            vec2 along=(vField.zw*255.-vec2(25.,58.))/vec2(147.,88.);
            vec2 grainUV=plank ? along*vec2(.21,.98)+vField.xy*.056 : vField.xy*vec2(.14,2.9);
            vec3 wood=texture2D(tile,grainUV+grain.r*.06).rgb;
            outgoingLight*=.18+1.09*wood.g+.51*wood.r;
            outgoingLight+=vec3(.092,.13,.16)*rim*wood.r*skyN;
            if(plank){
              vec2 edgeDist=min(along,1.-along);
              float ends=smoothstep(.01,.17,edgeDist.x+wood.r*.064);
              outgoingLight*=.48+.38*ends+.21*smoothstep(.0,.13,edgeDist.y);
              // Recessed nail heads, fading before they alias.
              vec2 pin=(edgeDist-vec2(.117,.243))*vec2(4.5,1.);
              float rust=1.-smoothstep(.043,.085,length(pin));
              outgoingLight*=1.-rust*.82*(1.-smoothstep(4.,12.,vFogDepth));
            }
            slick=wood.r*skyN*.7;
          }
          if(water>.6 && water<.85){
            vec3 sack=texture2D(tile,vField.xy*vec2(1.63,.67)+grain.r*.073).rgb;
            float stains=smoothstep(.48,.75,grain.r*.52+sack.r*.48);
            float row=vField.z*12.75+.16*(sack.r-.5);
            float seam=abs(fract(row)-.54);
            float thread=1.-smoothstep(.011,.064,seam);
            outgoingLight*=.45+.85*sack.g+.45*sack.b+.27*sack.r;
            outgoingLight*=.69+.45*smoothstep(.0,.24,.5-seam);
            outgoingLight*=1.-thread*.51*(1.-smoothstep(3.,10.,vFogDepth));
            outgoingLight*=1.-stains*(.61-.31*skyN);
            outgoingLight+=vec3(.089,.074,.051)*rim*(.28+sack.b);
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
            float facing=max(0.,dot(reflect(-viewDir,sheen),normalize(toFire)));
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
