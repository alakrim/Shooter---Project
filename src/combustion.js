import * as T from 'three'

// All burning sites, shell lobes and residual flames share two texture
// lookups from the weather tile. No particle texture uploads or extra lights.
export function combustion(scene, tile, time) {
  const capacity = 64
  const geo = new T.InstancedBufferGeometry()
  const plane = new T.PlaneGeometry()
  geo.setIndex(plane.index)
  geo.setAttribute('position', plane.attributes.position)
  geo.setAttribute('uv', plane.attributes.uv)
  function stream(name) {
    const data = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
    data.setUsage(T.DynamicDrawUsage)
    geo.setAttribute(name, data)
    return data
  }
  const origin = stream('origin'),
    shape = stream('shape')
  const material = new T.ShaderMaterial({
    uniforms: { tile: { value: tile }, time },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 origin, shape;
      varying vec2 coord;
      varying vec4 params;
      void main(){
        vec4 center=viewMatrix*vec4(origin.xyz,1.);
        coord=uv;
        float fade=smoothstep(.35,1.9,-center.z)*(1.-smoothstep(24.,49.,-center.z));
        params=vec4(shape.yzw,fade);
        center.xy += position.xy * vec2(shape.x,origin.w);
        gl_Position=projectionMatrix*center;
      }`,
    fragmentShader: `
      varying vec2 coord;
      varying vec4 params;
      uniform sampler2D tile;
      uniform float time;
      void main(){
        float seed=params.x, heat=params.y, ball=params.z;
        vec2 p=coord*2.-1.;
        vec2 flow=vec2(p.x*.31+seed, p.y*.22-time*(.46+.08*ball)+seed*.7);
        vec2 w=texture2D(tile,flow).rg-.5;
        vec2 curl=texture2D(tile,flow*2.39+w*.16+vec2(time*.061,time*.21)).rg-.5;
        float y=coord.y;
        float edge=1.-smoothstep(.72,1.,max(abs(p.x),abs(p.y)));
        p.x += (1.-ball)*(.49*y*y+1.1*y*w.x);
        p.x *= mix(.82+y*1.21,1.,ball);
        p.y += .44*(1.-ball);
        float fuel=1.-length(p) + dot(w,vec2(.93,.26))+dot(curl,vec2(.69,.24));
        fuel += .45*(heat-1.);
        float alpha=edge*smoothstep(-.05,.17,fuel)*params.w*min(1.,heat*2.);
        vec3 col=mix(vec3(.55,.088,.028),vec3(1.,.393,.065),smoothstep(.01,.32,fuel));
        col=mix(col,vec3(1.,.76,.18),smoothstep(.25,.65,fuel));
        col=mix(col,vec3(1.,.993,.78),smoothstep(.48,.86,fuel));
        gl_FragColor=vec4(col,alpha);
      }`,
  })
  const mesh = new T.Mesh(geo, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  scene.add(mesh)
  return {
    begin() {
      geo.instanceCount = 0
    },
    add(x, y, z, width, h, seed, heat, ball = 0) {
      const i = geo.instanceCount
      if (i >= capacity || heat <= 0) return
      origin.setXYZW(i, x, y, z, h)
      shape.setXYZW(i, width, seed, heat, ball)
      geo.instanceCount++
    },
    finish() {
      mesh.visible = geo.instanceCount > 0
      if (mesh.visible) origin.needsUpdate = shape.needsUpdate = true
    },
  }
}
