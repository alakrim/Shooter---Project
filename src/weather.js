import * as T from 'three'
import { random } from './ground.js'

// Match time drives both views of the squall. Sound and light follow the
// same front. The opening is wet and blustery, with short quieter spells.
export function rainfall(tick) {
  return 0.63 + 0.25 * Math.sin(tick * 0.012) + 0.12 * Math.cos(tick * 0.027)
}

export function rain(scene, time, wet) {
  const count = 1960
  const geo = new T.BufferGeometry()
  const drops = new Float32Array(count * 6),
    r = random(148)
  for (let i = 0; i < count; i++) {
    // Every pair of vertices shares the same spatial seed.
    const x = r() * 26,
      y = r() * 11,
      z = r() * 26
    drops.set([x, y, z, x, y, z], i * 6)
  }
  geo.setAttribute('position', new T.BufferAttribute(drops, 3))
  const lines = new T.LineSegments(
    geo,
    new T.ShaderMaterial({
      uniforms: { time, wet },
      depthWrite: false,
      transparent: true,
      vertexShader: `
      uniform float time;
      uniform float wet;
      varying float strength;
      void main(){
        float tail = float(gl_VertexID % 2);
        float speed = fract(position.x * 17.3);
        vec3 velocity = vec3(-2.2 - wet * 1.75, -10. - 4. * speed, .75);
        vec3 size = vec3(26.,11.,26.);
        vec3 offset = mod(position + velocity * time - cameraPosition, size) - .5 * size;
        float fade = 1. - smoothstep(7.,13.,length(offset.xz));
        fade *= smoothstep(.7,3.8,length(offset)) * smoothstep(-1.2,.15,offset.y+cameraPosition.y);
        vec3 drop = cameraPosition + offset - velocity * tail * (.009+.012*speed);
        strength = fade * (.06+speed*.21) * (1.-.91*tail) * wet;
        gl_Position = projectionMatrix * viewMatrix * vec4(drop,1.);
      }`,
      fragmentShader: `
      varying float strength;
      void main(){ gl_FragColor=vec4(.8,.895,.97,strength); }`,
    }),
  )
  lines.frustumCulled = false
  lines.renderOrder = 4
  scene.add(lines)
  return (tick, scale) => {
    wet.value = rainfall(tick)
    scene.fog.density = 0.034 + wet.value * 0.004
    geo.setDrawRange(0, Math.round(count * scale * scale) * 2)
  }
}
