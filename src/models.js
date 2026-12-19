import * as T from 'three'
import {random,cover,objectives} from './battle.js'

const up=new T.Vector3(0,1,0)
const cube=new T.BoxGeometry().toNonIndexed(),stone=new T.DodecahedronGeometry(1),shard=new T.IcosahedronGeometry(1)
const shapes=new Map()
function tube(n,taper){
  const key=n+':'+taper
  if(!shapes.has(key))shapes.set(key,new T.CylinderGeometry(taper,1,1,n).toNonIndexed())
  return shapes.get(key)
}
// Bake repeated primitives into one flat-shaded buffer per model or terrain tile.
class Model{
  p=[]; c=[]; matrix=new T.Matrix4(); v=new T.Vector3(); color=new T.Color()
  add(shape,x,y,z,w,h,d,color,rx=0,ry=0,rz=0){
    const q=rx.isQuaternion?rx:new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz))
    this.matrix.compose(new T.Vector3(x,y,z),q,new T.Vector3(w,h,d))
    this.color.set(color)
    const a=shape.attributes.position
    for(let i=0;i<a.count;i++){
      const v=this.v.fromBufferAttribute(a,i).applyMatrix4(this.matrix)
      this.p.push(v.x,v.y,v.z)
      this.c.push(this.color.r,this.color.g,this.color.b)
    }
  }
  box(...args){this.add(cube,...args)}
  bar(x,y,z,x2,y2,z2,w,color,taper=1,n=5){
    const dir=new T.Vector3(x2-x,y2-y,z2-z),len=dir.length()
    this.add(tube(n,taper),(x+x2)/2,(y+y2)/2,(z+z2)/2,w,len,w,color,new T.Quaternion().setFromUnitVectors(up,dir.normalize()))
  }
  finish(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.p,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.c,3))
    g.computeVertexNormals()
    return g
  }
}
const leather=0x493324, steel=0x272d2e,hide=0x745133,canvas=0x817352
export function body(side,detail=true){
  const m=new Model(), coat=side?0x786146:0x425969, seam=side?0x514535:0x2d3e4a
  const helm=side?0x554634:0x344653, skin=0xae7753
  // Local origin is the hip.
  m.add(tube(8,.8),0,-.045,0,.32,.38,.24,coat,.07)
  m.add(tube(8,1.22),0,.29,-.045,.24,.55,.17,coat,-.15)
  m.add(tube(8,1),0,.09,-.016,.266,.093,.198,leather)
  m.add(tube(7,1),0,.55,-.11,.185,.15,.16,seam)
  m.add(tube(7,1.14),0,.7,-.128,.128,.245,.144,skin)
  m.add(tube(9,.93),0,.86,-.11,.19,.15,.208,helm)
  m.add(tube(9,.64),0,.955,-.11,.176,.062,.197,helm)
  m.add(tube(9,.84),0,.791,-.105,.223,.058,.245,helm,-.07)
  m.box(0,.633,-.235,.15,.092,.085,leather)
  m.box(0,.691,-.02,.205,.168,.115,0x382e27)
  for(const s of [-1,1]){
    m.box(s*.157,.185,-.211,.126,.138,.074,hide,0,-s*.38)
    m.box(s*.159,.327,-.216,.066,.45,.033,leather,-.12,0,-s*.15)
    m.box(s*.305,.12,.02,.104,.18,.18,canvas)
    if(detail){
      m.box(s*.127,.694,-.181,.026,.188,.035,leather,.25)
      m.box(s*.17,.357,-.243,.07,.045,.02,canvas)
      m.box(s*.066,.725,-.267,.083,.05,.024,seam)
      m.box(s*.244,-.073,.08,.019,.245,.02,seam,.07)
    }
  }
  m.box(0,.32,.203,.434,.47,.23,canvas,-.12)
  m.box(0,.4,.32,.455,.165,.075,0x958565,-.11)
  m.bar(-.268,.576,.197,.268,.576,.197,.097,0x948469,1,8)
  for(const s of [-1,1]){
    m.box(s*.14,.346,.349,.046,.452,.03,leather,-.1)
    if(detail){
      m.box(s*.14,.305,.377,.058,.061,.019,0xb0986c)
      m.bar(s*.14-.026,.576,.197,s*.14+.026,.576,.197,.103,leather,1,8)
    }
  }
  // Arms, stock, receiver, barrel and foresight.
  m.bar(.235,.46,-.105,.417,.235,-.18,.117,coat,.86)
  m.bar(.417,.235,-.18,.24,.465,-.427,.093,coat,.75)
  m.bar(-.235,.46,-.1,-.194,.229,-.397,.116,coat,.85)
  m.bar(-.194,.229,-.397,.169,.48,-.729,.09,coat,.7)
  m.bar(-.263,.396,-.19,-.252,.35,-.25,.121,side?0xb1422d:0x519dbd)
  m.box(.219,.491,-.439,.092,.115,.107,hide)
  m.box(.18,.485,-.738,.094,.1,.132,hide)
  m.box(.223,.532,-.332,.079,.13,.442,hide,.125,-.07)
  m.box(.199,.548,-.727,.069,.083,.626,0x704128,0,.035)
  m.bar(.206,.596,-.412,.176,.596,-1.34,.021,steel)
  m.box(.205,.592,-.492,.084,.085,.244,steel)
  m.box(.214,.468,-.565,.058,.125,.1,steel)
  if(detail){
    m.box(.176,.618,-1.276,.019,.066,.026,steel)
    m.bar(.254,.596,-.446,.307,.556,-.447,.014,steel)
    m.box(.188,.562,-.98,.079,.103,.059,steel)
    m.box(.205,.65,-.475,.045,.054,.04,steel)
  }
  return m.finish()
}
export function leg(side){
  const m=new Model()
  m.bar(0,-.02,0,0,-.48,-.035,.13,side?0x524738:0x364957,.84,7)
  m.bar(0,-.4,-.035,0,-.764,.01,.111,leather,.71,6)
  m.box(0,-.77,-.055,.173,.16,.306,0x302725)
  m.box(0,-.847,-.055,.18,.036,.316,0x211c1a)
  return m.finish()
}
const craters=[]
const rng=random(115)
for(let i=0;i<62;i++)craters.push({x:rng()*114-57,z:rng()*80-40,r:rng()*2.2+1.6})
export function height(x,z){
  const edge=Math.max(Math.abs(x)-52,Math.abs(z)-35,0)
  let y=.14*Math.sin(x*.48+z*.24)+.1*Math.sin(z*.77-x*.19)+.23*Math.sin(x*.14-z*.21)
  y+=Math.min(11,edge*.41)*(.86+.38*Math.cos(x*.5+z*.32)+.33*Math.sin(x*.19-z*.49))
  y-=Math.max(0,1-Math.abs(Math.abs(z)-19-Math.sin(x*.5))*.44)*.81
  for(const c of craters){
    if(Math.abs(x-c.x)>c.r||Math.abs(z-c.z)>c.r)continue
    const l=Math.hypot(x-c.x,z-c.z)/c.r
    if(l<1)y+=l>.69?(1-l)*.86:l*1.35-.68
  }
  return y
}
export function landscape(scene,material){
  const r=random(281),pick=a=>a[Math.floor(r()*a.length)]
  const wood=[0x554131,0x80634c,0x685340,0x766553],rock=[0x645e54,0x565450,0x3f3c39,0x736a5a]
  const tiles=new Map()
  function tile(x,z){
    const key=Math.floor(x/24)+','+Math.floor(z/24)
    if(!tiles.has(key))tiles.set(key,new Model())
    return tiles.get(key)
  }
  const tone=new T.Color()
  function vertex(x,z){
    const y=height(x,z)
    return [x,y,z]
  }
  for(let i=-76;i<76;i++)for(let j=-56;j<56;j++){
    const x=i*1.1,z=j*1.1,m=tile(x,z)
    const a=vertex(x,z),b=vertex(x+1.1,z),c=vertex(x,z+1.1),d=vertex(x+1.1,z+1.1)
    const road=Math.abs(Math.abs(z)-Math.abs(.61*x))<2.8
    for(const tri of [[a,c,b],[b,c,d]]){
      const shade=(.74+r()*.29+.08*Math.cos(x+z*.4))*(a[1]<-.28?.68:1)
      tone.set(road?0x796450:Math.sin(x*.31)*Math.sin(z*.47)>.38?0x575443:0x605347).multiplyScalar(shade)
      for(const v of tri){m.p.push(...v);m.c.push(tone.r,tone.g,tone.b)}
    }
  }
  for(const c of craters){
    tile(c.x,c.z).add(tube(10,1),c.x,height(c.x,c.z)+.37,c.z,c.r*.28,.018,c.r*.25,0x687a80)
  }
  for(let i=0;i<3200;i++){
    const x=r()*128-64,z=r()*94-47,y=height(x,z),m=tile(x,z)
    const size=.04+r()**4*.25
    if(i%11===0)m.box(x,y+.045,z,.115,.08,.5+r()*1.7,pick(wood),r()*.23,r()*6)
    else m.add(shard,x,y+.015,z,size,size*.71,size*1.28,pick(rock),r(),r())
  }
  // Timber trench revetments, duckboards, stakes and broken wire.
  for(const s of [-1,1]){
    for(let i=-49;i<=49;i++){
      const z=s*(19+Math.sin(i*.5)),m=tile(i,z)
      for(const j of [0,.5]){
        const x=i+j,zc=s*(19+Math.sin(x*.5))
        m.box(x,height(x,zc)+.111,zc,.45,.106,1.95,pick(wood),0,r()*.12-.06,r()*.14-.07)
      }
      if(i%9!==0){
        const zc=z+s*1.55,y=height(i,zc)
        for(let l=0;l<4;l++)m.box(i,y+l*.23-.29,zc,1.07,.22,.11,pick(wood),0,-s*Math.cos(i*.5)*.44)
        m.box(i,y+.06,zc-s*.16,.13,1.25,.15,pick(wood),0,0,r()*.12)
      }
    }
    for(const x0 of [-49,-27,8,38]){
      for(let j=0;j<90;j++){
        const x=x0+j*.09,z=s*(10+Math.sin(j*.68)*.38),y=height(x,z)
        const m=tile(x,z)
        if(j%30===0)m.box(x,y+.56,z,.108,1.4,.11,pick(wood),0,0,.18)
        const z2=s*(10+Math.sin((j+1)*.68)*.38)
        m.bar(x,y+.51+Math.cos(j*.68)*.42,z,x+.09,height(x+.09,z2)+.51+Math.cos((j+1)*.68)*.42,z2,.018,steel,1,3)
      }
    }
  }
  for(const c of cover){
    const m=tile(c.x,c.z),y=height(c.x,c.z)
    const bag=c.kind==='bags',n=bag?8:Math.ceil(c.w/1.35),rows=bag?4:Math.ceil(c.h/.48)
    for(let i=0;i<n;i++)for(let j=-2;j<rows;j++){
      const w=c.w/n,x=c.x-c.w*.5+(i+.5)*w+(j%2)*.1
      const color=bag?pick([0x8b7b5c,0x71664f,0x9a8b6a]):pick(rock)
      const mid=y+(j+.5)*c.h/rows
      if(bag)m.add(stone,x,mid,c.z,w*.66,.194,.555,color,0,r()*.18,0)
      else m.box(x,mid,c.z,w-.02,c.h/rows-.012,c.d,color,0,.06*r(),r()*.05)
    }
  }
  for(let i=0;i<285;i++){
    const x=r()*144-72,z=r()*104-52,y=height(x,z),m=tile(x,z)
    const edge=Math.abs(x)>51||Math.abs(z)>32
    if(!edge && i%5)continue
    const h=(edge?4:1.75)+r()*6, bark=pick([0x332e2b,0x453731,0x242427])
    m.bar(x,y-.5,z,x+.5,y+h,z,h*.045,bark,.16,6)
    if(edge && i%3===0){
      for(let l=0;l<4;l++)m.add(tube(7,0),x+.35,y+h*(.45+l*.17),z,h*(.235-.038*l),h*.55,h*(.235-.038*l),pick([0x243232,0x333e35,0x222e27]),.05,r())
    }else{
      for(let j=0;j<7;j++){
        const a=r()*6.28,l=h*(r()*.25+.35),xx=x+l*.39*Math.cos(a),zz=z+l*.39*Math.sin(a)
        m.bar(x+l*.5/h,y+l,z,xx,y+l*1.39,zz,h*.017,bark,.4)
        m.bar(xx,y+l*1.39,zz,xx-.19,y+l*1.71,zz+.16,h*.008,bark,.1)
      }
    }
    if(edge)m.add(stone,x,y,z,1+r()*2,r()*2,1+r()*2,pick(rock),.2,r())
  }
  for(const f of objectives)tile(f.x,0).bar(f.x,height(f.x,0)-.5,0,f.x,5,0,.069,steel)
  for(const m of tiles.values())scene.add(new T.Mesh(m.finish(),material))
}
