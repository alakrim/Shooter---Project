import './shadows.js'
import * as T from 'three'
import { random } from './ground.js'
import { rain } from './weather.js'
import { horizon } from './horizon.js'
import { reliefMap } from './army.js'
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
  function repeat(data) {
    const tile = new T.DataTexture(data, n, n)
    tile.wrapS = tile.wrapT = T.RepeatWrapping
    tile.magFilter = T.LinearFilter
    tile.minFilter = T.LinearMipmapLinearFilter
    tile.generateMipmaps = true
    tile.needsUpdate = true
    return tile
  }
  return repeat(pixels)
}

// Six scanned surfaces in one texture array: slime, stony soil, split timber,
// sacking, rock and bark. A neutral texel stands in until they load.
function scanned() {
  const blank = (r, g, b) => {
    const t = new T.DataArrayTexture(new Uint8Array(Array.from({ length: 6 }, () => [r, g, b, 255]).flat()), 1, 1, 6)
    t.needsUpdate = true
    return { value: t }
  }
  const colour = blank(76, 72, 68),
    normal = blank(128, 128, 128)
  const load = async (url, slot, srgb) => {
    const image = await new T.ImageLoader().loadAsync(url.href)
    const n = image.width,
      canvas = document.createElement('canvas')
    canvas.width = n
    canvas.height = image.height
    const c = canvas.getContext('2d', { willReadFrequently: true })
    c.drawImage(image, 0, 0)
    const t = new T.DataArrayTexture(new Uint8Array(c.getImageData(0, 0, n, image.height).data.buffer), n, n, image.height / n)
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.magFilter = T.LinearFilter
    t.minFilter = T.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.anisotropy = 2
    if (srgb) t.colorSpace = T.SRGBColorSpace
    t.needsUpdate = true
    slot.value = t
  }
  const ready = Promise.all([
    load(new URL('./assets/ground.webp', import.meta.url), colour, true),
    load(new URL('./assets/ground-n.webp', import.meta.url), normal, false),
  ])
  return { colour, normal, ready }
}

const scatter = `
        #include <fog_fragment>
        // Warm forward scattering only on the sun-facing horizon. Keep
        // contrast in the foreground and preserve the original sight ranges.
        float scatter=max(0.,dot(-viewDir,mat3(viewMatrix)*vec3(-.488,.166,-.855)));
        gl_FragColor.rgb+=vec3(.172,.092,.047)*fogFactor*pow(scatter,18.);
        `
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
  const scans = scanned(),
    relief = reliefMap()
  // Extend Three's lighting pass so instancing, the cached shadow and fog are shared.
  solid.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      tile: { value: tile },
      ground: scans.colour,
      groundN: scans.normal,
      relief: { value: relief },
      time,
      wet,
    })
    shader.vertexShader =
      `varying vec4 vField;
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
          '#include <begin_vertex>',
          `
      #include <begin_vertex>
        // Keep the side grain of beams and the weave of sacks vertical.
        vec2 face = abs(normal.y)>.68 || uv.x>.9 || uv.y>.9
          ? position.xz : vec2(position.x+position.z,position.y);
        vField=vec4(face,uv);
    `,
        )
    shader.fragmentShader =
      `varying vec4 vField; uniform sampler2D tile, relief; uniform float time, wet;
       uniform highp sampler2DArray ground, groundN;
       ` +
      shader.fragmentShader
        // Scanned surfaces multiply the baked tint, so craters, scorch marks
        // and damp hollows keep the colour they were given.
        .replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        vec3 grain=texture2D(tile,vField.xy*.305).rgb;
        vec3 broad=texture2D(tile,vField.xy*.041).rgb;
        float mud=step(.95,vField.z), water=vField.w;
        vec3 scanN=vec3(0.,0.,.5);
        float film=0.;
        vec2 along=(vField.zw*255.-vec2(25.,58.))/vec2(147.,88.);
        bool plank=false;
        if(mud>.9){
          vec2 a=vField.xy*.36, b=mat2(.8,-.6,.6,.8)*vField.xy*.53;
          vec3 c=texture(ground,vec3(a,0.)).rgb*vec3(10.8,13.4,19.);
          scanN=texture(groundN,vec3(a,0.)).rgb;
          // The stonier soil shows through where the slime is thin. The mist
          // has swallowed the difference by twenty-six metres.
          float k=0., near=1.-smoothstep(16.,26.,vFogDepth);
          if(near>0.){
            vec3 cb=texture(ground,vec3(b,1.)).rgb*vec3(10.,13.,19.8), nb=texture(groundN,vec3(b,1.)).rgb;
            k=near*smoothstep(-.16,.16,(nb.b-scanN.b)*.5+(broad.r-.47)*2.2+(grain.r-.5)*.35);
            c=mix(c,cb,k); scanN=mix(scanN,nb,k);
          }
          diffuseColor.rgb*=c*vec3(.86,.84,.80)*(.62+.9*broad.g);
          film=smoothstep(.62,.18,scanN.b+.55*(broad.r-.40)-.16*wet)*(1.-.5*k);
          diffuseColor.rgb*=1.-.42*film;
        } else if(water>.2&&water<.6){
          plank=vField.z>.05;
          vec2 st=plank?vec2(along.y*.17,along.x*.8)+floor(grain.g*3.)*.31+vField.xy*.02:vField.yx*vec2(.62,.33);
          vec3 c=texture(ground,vec3(st,2.)).rgb*vec3(6.4,7.7,9.6);
          scanN=texture(groundN,vec3(st,2.)).rgb;
          diffuseColor.rgb*=c*(.55+.55*broad.r+.35*grain.g);
        } else if(water>.6&&water<.85){
          vec2 st=vField.xy*2.7;
          scanN=texture(groundN,vec3(st,3.)).rgb;
          diffuseColor.rgb*=mix(vec3(1.),texture(ground,vec3(st,3.)).rgb*vec3(2.2,3.3,6.),.6)*(.45+.75*grain.r+.35*broad.g);
        } else if(water<.2){
          bool bark=water>.05;
          vec2 st=bark?vField.xy*vec2(1.1,.42):vField.xy*.43;
          vec3 c=texture(ground,vec3(st,bark?5.:4.)).rgb*(bark?9.5:2.9);
          scanN=texture(groundN,vec3(st,bark?5.:4.)).rgb;
          diffuseColor.rgb*=c*(.55+.5*grain.r+.4*broad.g);
        }
        `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
        // Smooth soil normals come from the height field, not from the mesh.
        vec3 flatN=inverseTransformDirection(normal,viewMatrix), bumped=flatN;
        if(mud>.9){
          vec2 at=(vField.xy+vec2(73.,49.))/vec2(146.,98.);
          vec3 land=texture2D(relief,at).rgb;
          vec2 inside=step(abs(at-.5),vec2(.495));
          bumped=normalize(mix(flatN,vec3(-land.g,1.,-land.b),inside.x*inside.y*.86));
          bumped=normalize(bumped+vec3(scanN.r*2.-1.,0.,1.-scanN.g*2.)*(1.25-.8*film));
        } else if(water<.9) {
          vec3 t=abs(flatN.y)>.68?vec3(1.,0.,0.):normalize(vec3(flatN.z,0.,-flatN.x)+1e-4);
          vec3 b=cross(flatN,t);
          bool turned=water>.2&&water<.6;
          vec2 d=scanN.rg*2.-1.;
          if(turned) d=d.yx;
          bumped=normalize(flatN+(t*d.x+b*d.y)*(water>.6?.55:.9));
        }
        normal=normalize((viewMatrix*vec4(bumped,0.)).xyz);
        `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
        vec3 viewDir=normalize(vViewPosition);
        vec3 worldN=bumped;
        float skyN=max(worldN.y,0.);
        float edge=1.-abs(dot(normal,viewDir));
        float rim=edge*edge*edge;
        float slick=0.;
        vec3 sheen=normal;
        outgoingLight*=mix(.52,1.16,scanN.b);
        if(mud>.9){
          // Rain stands in the low places. The scan's own height finds them.
          sheen=normalize(mix(normal,(viewMatrix*vec4(0.,1.,0.,0.)).xyz,film*.72));
          slick=film*(.35+.65*skyN);
          vec3 reflected=reflect(-viewDir,sheen);
          float glint=max(0.,dot(reflected,mat3(viewMatrix)*vec3(-.478,.26,-.839)));
          float skyLight=max(0.,dot(reflected,viewMatrix[1].xyz));
          float fresnel=pow(1.-max(0.,dot(sheen,viewDir)),4.);
          outgoingLight+=slick*(.012+.5*fresnel*(.35+skyLight))*vec3(.25,.32,.37);
          outgoingLight+=vec3(.72,.52,.36)*pow(glint,34.)*(slick*(.16+.42*wet)+.008);
        }
        outgoingLight+=rim*vec3(.017,.026,.038)*skyN;
        if(water>.2 && water<.6){
          if(plank){
            vec2 edgeDist=min(along,1.-along);
            float ends=smoothstep(.01,.17,edgeDist.x+scanN.b*.064);
            outgoingLight*=.5+.4*ends+.2*smoothstep(.0,.13,edgeDist.y);
            // Recessed nail heads, fading before they alias.
            vec2 pin=(edgeDist-vec2(.117,.243))*vec2(4.5,1.);
            float rust=1.-smoothstep(.043,.085,length(pin));
            outgoingLight*=1.-rust*.82*(1.-smoothstep(4.,12.,vFogDepth));
          }
          slick=(1.-scanN.b)*skyN*.5;
          outgoingLight+=slick*rim*vec3(.10,.14,.17);
        }
        if(water>.6 && water<.85){
          float row=vField.z*12.75+.16*(grain.r-.5);
          float seam=abs(fract(row)-.54);
          float thread=1.-smoothstep(.011,.064,seam);
          outgoingLight*=.72+.42*smoothstep(.0,.24,.5-seam);
          outgoingLight*=1.-thread*.45*(1.-smoothstep(3.,10.,vFogDepth));
          outgoingLight*=1.-smoothstep(.45,.8,broad.r*.4+grain.r*.6)*(.5-.25*skyN);
        }
        if(water>.9){
          vec2 ripple=vec2(.15,.83)*vField.xy+vec2(.0,time*.029);
          float wave=texture2D(tile,ripple).r;
          float fresnel=pow(1.-max(0.,viewDir.y*viewMatrix[1].y+dot(viewDir,viewMatrix[1].xyz)*.5),2.);
          vec3 reflection=mix(vec3(.022,.026,.024),vec3(.30,.35,.38),clamp(rim*.93+wave*.16+fresnel*.22,0.,1.));
          outgoingLight=mix(outgoingLight*.35,reflection,clamp(1.1*wave+.34*grain.r,.25,.95));
          // Each patch has a different drop time and a fading ring pair.
          vec2 cell = vField.xy*1.94;
          vec2 seed=texture2D(tile,(floor(cell)+.5)/256.).gb;
          float age=fract(time*1.73+seed.x*7.);
          float radius=length(fract(cell)-.5-(seed-.5)*.33);
          float ring=abs(abs(radius-.32*age)-.027);
          outgoingLight+=wet*(1.-age)*(1.-smoothstep(.0,.022,ring))*.32;
          slick=.74+wave*.51;
        }
        #if NUM_POINT_LIGHTS > 0
          // Approximate the fire reflected in wet ground using the existing
          // blast light. No reflection texture or second render required.
          vec3 toFire=pointLights[0].position+vViewPosition;
          float facing=max(0.,dot(reflect(-viewDir,sheen),normalize(toFire)));
          outgoingLight+=pointLights[0].color*slick*pow(facing,10.)*.24/(5.+dot(toFire,toFire));
        #endif
        #include <opaque_fragment>`,
        )
        .replace('#include <fog_fragment>', scatter)
  }
  // What the soldiers' own materials need to sit in the same light.
  const shared = { tile, wet, fog: scatter, receive: true, relief }
  return { sky, solid, shared, time, weather, tile, scans }
}
