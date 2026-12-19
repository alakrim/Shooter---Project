import * as T from 'three'
import {height} from './ground.js'
import {body,leg,landscape} from './models.js'
import {clamp,distance,wall,roles} from './battle.js'

const rnd=Math.random, vec=new T.Vector3(), obj=new T.Object3D(), color=new T.Color()
const blue=0x65d6ff, red=0xff6345
const flagColor=owner=>owner===0?blue:owner===1?red:0xffe6af

function texture(stops){
  const c=document.createElement('canvas')
  c.width=c.height=64
  const ctx=c.getContext('2d'),g=ctx.createRadialGradient(32,32,0,32,32,32)
  stops.forEach(([p,a])=>g.addColorStop(p,'rgba(255,255,255,'+a+')'))
  ctx.fillStyle=g
  ctx.fillRect(0,0,64,64)
  return new T.CanvasTexture(c)
}
function pool(scene,geo,mat,n){
  const mesh=new T.InstancedMesh(geo,mat,n)
  mesh.frustumCulled=false
  mesh.count=0
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(mesh)
  return mesh
}
function put(mesh,x,y,z,rx,ry,rz,w=1,h=1,d=1,tint){
  obj.position.set(x,y,z)
  obj.rotation.set(rx,ry,rz,'YXZ')
  obj.scale.set(w,h,d)
  obj.updateMatrix()
  if(tint!==undefined)mesh.setColorAt(mesh.count,color.set(tint))
  mesh.setMatrixAt(mesh.count++,obj.matrix)
}
export class World{
  constructor(canvas){
    const renderer=this.renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false})
    this.scale=1
    this.resize()
    this.cam=new T.PerspectiveCamera(54,innerWidth/innerHeight,.055,76)
    const scene=this.scene=new T.Scene()
    scene.background=new T.Color(0x9caeb3)
    scene.fog=new T.FogExp2(0x9caeb3,.031)
    const ambient=new T.HemisphereLight(0xdbeafb,0xbcb0a0,2.25)
    const sun=new T.DirectionalLight(0xffddb4,2.75)
    sun.position.set(-56,72,-55)
    // Static geometry is baked once. Moving troops use inexpensive contact shadows.
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=T.PCFShadowMap
    renderer.shadowMap.autoUpdate=false
    renderer.shadowMap.needsUpdate=true
    sun.castShadow=true
    sun.shadow.mapSize.set(2048,2048)
    Object.assign(sun.shadow.camera,{left:-70,right:70,bottom:-62,top:62,near:1,far:210})
    sun.shadow.normalBias=.055
    sun.shadow.bias=-.0002
    scene.add(sun,ambient)
    const sky=new T.Mesh(new T.SphereGeometry(66,32,20),new T.ShaderMaterial({
      side:T.BackSide,depthWrite:false,
      vertexShader:'varying vec3 v; void main(){v=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:`varying vec3 v;
      float rnd(vec2 p){return fract(sin(dot(p,vec2(21.3,36.75)))*4381.5);}
      float noise(vec2 p){vec2 a=floor(p),b=fract(p);b=b*b*(3.-2.*b);
      return mix(mix(rnd(a),rnd(a+vec2(1.,0.)),b.x),mix(rnd(a+vec2(0.,1.)),rnd(a+1.),b.x),b.y);}
      void main(){
        vec3 n=normalize(v);
        vec2 p=n.xz/max(.015,n.y+.12)*2.;
        float c=noise(p)*.5+noise(p*2.)*.3+noise(p*4.)*.2;
        vec3 sky=mix(vec3(.61,.68,.70),vec3(.18,.26,.34)+.32*c,smoothstep(.03,.61,n.y));
        sky+=vec3(.44,.33,.2)*pow(max(0.,dot(n,normalize(vec3(-.6,.33,-1.)))),12.)*(.22+c);
        gl_FragColor=vec4(sky,1.);
      }`
    }))
    this.sky=sky
    scene.add(sky)
    const solid=new T.MeshLambertMaterial({vertexColors:true})
    landscape(scene,solid)
    scene.children.forEach(m=>{if(m.material===solid)m.receiveShadow=m.castShadow=true})
    this.units=[0,1].map(s=>[pool(scene,body(s),solid,25),pool(scene,leg(s),solid,50)])
    this.units.flat().forEach(m=>m.receiveShadow=true)
    this.shadow=pool(scene,new T.PlaneGeometry(),new T.MeshBasicMaterial({color:0x100c0b,transparent:true,opacity:.73,map:texture([[0,1],[.5,.67],[1,0]]),depthWrite:false}),50)
    this.flags=pool(scene,new T.BoxGeometry(),new T.MeshLambertMaterial(),3)
    this.sparks=pool(scene,new T.IcosahedronGeometry(),new T.MeshBasicMaterial(),220)
    this.smoke=pool(scene,new T.DodecahedronGeometry(),new T.MeshLambertMaterial({transparent:true,opacity:.62,depthWrite:false}),120)
    this.glow=pool(scene,new T.PlaneGeometry(),new T.MeshBasicMaterial({transparent:true,blending:T.AdditiveBlending,depthWrite:false,map:texture([[0,1],[.24,.32],[.56,.075],[1,0]])}),80)
    this.trace=pool(scene,new T.BoxGeometry(),new T.MeshBasicMaterial({color:0xffdf96}),100)
    this.blood=pool(scene,new T.CircleGeometry(1,9),new T.MeshLambertMaterial({color:0x660d08}),100)
    this.pools=[...this.units.flat(),this.shadow,this.flags,this.sparks,this.smoke,this.trace,this.glow,this.blood]
    this.light=new T.PointLight(0xff7320,0,13,1.6)
    scene.add(this.light)
    this.reset()
  }
  reset(){
    this.shake=0
    this.fx=[]
    this.light.intensity=0
    this.lastFire=-1
  }
  resize(){
    this.renderer.setPixelRatio(Math.min(1.65,devicePixelRatio,1450/Math.max(innerWidth,innerHeight))*this.scale)
    this.renderer.setSize(innerWidth,innerHeight,false)
  }
  particle(x,y,z,size,type,life,speed,tint){
    if(this.fx.length>=380)this.fx.shift()
    this.fx.push({x,y,z,size,type,life,max:life,vx:(rnd()-.5)*speed,vy:rnd()*speed,vz:(rnd()-.5)*speed,tint})
  }
  burst(x,z){
    const y=height(x,z)
    this.light.position.set(x,y+1,z)
    this.light.intensity=150
    for(let i=0;i<33;i++)this.particle(x,y+.35,z,.5+rnd()*1.25,'fire',.45+rnd()*.7,6,[0xff5311,0xffac20,0xffe992][i%3])
    for(let i=0;i<23;i++)this.particle(x,y+.75,z,.95+rnd()*1.3,'ash',2+rnd()*3,4,i%2?0x393336:0x524944)
    for(let i=0;i<40;i++)this.particle(x,y+.42,z,.02+rnd()*.15,'debris',.65+rnd(),16,i%3?0x37291b:0xff7b23)
  }
  event(e,p){
    if(e.kind==='shell'){
      this.burst(e.x,e.z)
      this.shake=Math.max(this.shake,.16/(1+distance(e,p)*.1))
    }else if(e.kind==='hit'){
      for(let i=0;i<10;i++)this.particle(e.x,e.y+height(e.x,e.z),e.z,.025+rnd()*.08,'debris',.42,3,0x910e0b)
    }else{
      const y=e.y
      const x=e.x+e.dx*1.35-e.dz*.19,z=e.z+e.dz*1.35+e.dx*.19
      this.particle(x,y,z,.29,'fire',.085,0,0xffcc61)
      this.particle(x,y,z,.27,'ash',.65,.48,0xb3a99b)
      if(rnd()<.45||e.id===p.id){
        this.fx.push({...e,x,y,z,type:'line',life:.087,max:.087,ey:e.ey})
      }
      if(e.id===p.id)this.shake=.037
    }
  }
  effects(s,dt,yaw){
    this.light.intensity*=Math.exp(-dt*3)
    if(this.lastFire!==Math.floor(s.tick/4)){
      this.lastFire=Math.floor(s.tick/4)
      for(const [x,z] of [[-45,-11],[46,10],[-18,2],[22,-6],[8,-18],[-29,24]]){
        const y=height(x,z)
        this.particle(x,y+.36,z,.57,'fire',.72,1.4,0xff731a)
        this.particle(x,y+1.6,z,1.15,'ash',4,.94,0x4a4645)
      }
    }
    for(let i=this.fx.length-1;i>=0;i--){
      const f=this.fx[i]
      const k=f.life/f.max
      f.life-=dt
      if(f.life<=0){this.fx[i]=this.fx[this.fx.length-1];this.fx.pop();continue}
      if(f.type==='line'){
        if(this.trace.count>=100)continue
        const dx=f.ex-f.x,dz=f.ez-f.z,dy=f.ey-f.y,length=Math.hypot(dx,dz,dy)
        put(this.trace,f.x+dx*.5,f.y+dy*.5,f.z+dz*.5,-Math.atan2(dy,Math.hypot(dx,dz)),Math.atan2(dx,dz),0,.017*k,.017*k,length)
        continue
      }
      f.x+=f.vx*dt; f.y+=f.vy*dt; f.z+=f.vz*dt
      if(f.type==='ash'){
        f.x+=.7*dt;f.y+=1.2*dt
        const r=f.size*Math.min(1.4,3*k,1.75-k)
        if(this.smoke.count<120 && Math.hypot(f.x-this.cam.position.x,f.z-this.cam.position.z)>2.5)put(this.smoke,f.x,f.y,f.z,k,f.y,k,r,r,r,f.tint)
      }else{
        const r=f.size*k
        if(f.type==='fire' && this.glow.count<80)put(this.glow,f.x,f.y,f.z,0,-yaw,0,r*10,r*10,1,0xff7e28)
        else f.vy-=dt*12
        if(this.sparks.count<220)put(this.sparks,f.x,f.y,f.z,k,0,f.y,r,r*1.34,r,f.tint)
      }
    }
  }
  render(s,p,input,dt){
    const {cam}=this,yaw=input.yaw
    const a=Math.sin(yaw),b=Math.cos(yaw),walk=p.walking?Math.sin(p.cycle):0
    const zoom=input.zoom,sh=this.shake
    const back=wall(p.x,height(p.x,p.z)+1.85,p.z,-a,0,b,zoom?1.58:3.58)
    const offset=zoom?.57:1.04
    cam.position.set(p.x+b*offset-a*back,height(p.x,p.z)+(p.crouch?1.49:2.18)-Math.sin(input.pitch)*back+.033*walk,p.z+a*offset+b*back)
    cam.position.y=Math.max(cam.position.y,height(cam.position.x,cam.position.z)+.45)
    cam.rotation.set(input.pitch+(rnd()-.45)*sh,-yaw+(rnd()-.5)*sh,walk*.007,'YXZ')
    this.shake*=Math.exp(-dt*11)
    this.sky.position.copy(cam.position)
    cam.aspect=innerWidth/innerHeight
    const fov=zoom?(p.role===3?24:37):57
    cam.fov+=(fov-cam.fov)*Math.min(1,dt*15)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    for(const mesh of this.pools)mesh.count=0
    for(const u of s.units){
      const x=u.x,z=u.z
      const forward=(x-cam.position.x)*a-(z-cam.position.z)*b
      const lateral=(x-cam.position.x)*b+(z-cam.position.z)*a
      if(u!==p && (forward<.1 || forward>57 || Math.abs(lateral)>1.65+forward*cam.aspect*.65))continue
      if(u!==p && forward<back && Math.abs(lateral)<1.35)continue
      const floor=height(x,z)
      const fall=u.hp?0:clamp((s.tick-u.death)/14,0,1)
      const run=u.walking?Math.sin(u.cycle)*(u.crouch?.24:.56):0
      const y=floor+.855-.68*fall-(u.crouch?.34:0)*(1-fall)+.058*Math.abs(run)
      const [torso,legs]=this.units[u.side]
      const angle=u===p?yaw:u.yaw,cs=Math.cos(angle),sn=Math.sin(angle)
      put(this.shadow,x,floor+.075,z,-1.571,-angle,0,1.7,2.5)
      if(fall){
        put(this.blood,x,floor+.064,z,-1.571,angle,.1,.59*fall,.81*fall)
        put(this.blood,x+.21,floor+.068,z+.4,-1.571,angle,.2,.35*fall,.62*fall)
      }
      if(u===p && back<.9)continue
      put(torso,x,y,z,fall*1.51+(u===p?input.pitch:0)-(u.walking?.14:.03),-angle,fall*.13)
      for(const sign of [-1,1]){
        put(legs,x+sign*.129*cs,y,z+sign*.129*sn,run*sign+fall*1.56+(u.crouch&&!fall?.48:0),-angle,sign*.096,1,u.crouch&&!fall?.74:1,1)
      }
    }
    for(const f of s.flags)put(this.flags,f.x+.87,4.35,0,0,.12*Math.sin(s.tick*.13),0,1.71,1,.038,flagColor(f.owner))
    this.effects(s,dt,yaw)
    for(const mesh of this.pools){
      mesh.instanceMatrix.needsUpdate=true
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true
    }
    this.renderer.render(this.scene,cam)
  }
  project(x,y,z){
    vec.set(x,y,z).project(this.cam)
    if(vec.z>1||vec.z<0||Math.abs(vec.x)>1||Math.abs(vec.y)>1)return null
    return {x:(vec.x+1)*innerWidth/2,y:(1-vec.y)*innerHeight/2}
  }
}
