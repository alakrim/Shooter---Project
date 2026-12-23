// A scripted man in the cellar: node players.mjs <from> <n>. V=1 tells what happens, MAP=<id> picks the building.
const R='../../../src/cellar/'
const m=await import(R+'sim.js'),g=await import(R+'ground.js'),pl=await import(R+'plan.js'),{stats}=await import(R+'arms.js'),{ring}=await import(R+'trade.js')
pl.use(process.env.MAP??'mill')
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const [,,from=0,n=4]=process.argv,V=process.env.V,C=!!process.env.CLUMSY // CLUMSY=1: does not know the house, walks, shoots badly
// What he would spend his money on, in order.
const front=(v)=>({x:v.x+Math.sin(v.turn*Math.PI/180)*.5,z:v.z+Math.cos(v.turn*Math.PI/180)*.5})
function shop(s,list){const p=s.p,h=s.shop.hatch,q=s.shop.phone
  const gate=pl.ways.findIndex((w,i)=>s.doors[i].price&&(!w.lot||w.lot==='north')),dry=p.guns.every(g=>g.spare<stats(g).magazine)
  for(const v of pl.lockers){const own=p.guns.find(g=>g.id===v.gun);if(own?own.spare<stats(own).magazine&&p.money>=v.price*.4+50:p.guns.length<2&&p.money>=v.price)list.push({...front(v),w:.2})}
  if(p.guns.length>1||p.money>1600){if(gate>=0&&p.money>=s.doors[gate].price&&(s.fuses<3||p.money>3000)){const w=pl.ways[gate];list.push({x:w.x,z:w.z,w:0})}
    if(gate<0||p.money>2300){if(h.state==='still'&&p.money>=ring+(gate<0?300:0)&&(dry||s.round>4))list.push({...front(pl.hatches[h.at]),w:1})
      for(const v of pl.tonics)if(!p.tonics[v.kind]&&p.money>=v.price+400)list.push({...front(v),w:.6})
      if(p.money>4300){const i=pl.ways.findIndex((w,i)=>s.doors[i].price&&w.lot&&w.lot!=='north');if(i>=0)list.push({x:pl.ways[i].x,z:pl.ways[i].z,w:1});else if(pl.tuner&&!p.guns[p.slot].tuned&&s.power)list.push({...front(pl.tuner),w:0})}}}
  if(h.state==='comes'||h.state==='open')list.push({...front(pl.hatches[h.at]),w:-9})
  if(q.at>=0)list.push({...front(pl.phones[q.at]),w:-1})
  const j=s.shop.job;if(j?.kind==='file')list.push({...pl.spots[j.spot],w:-1})}
const res=[]
// Where to stand for every drawer: a free place from which the hand finds it.
const stand=new Map();{const s=m.create(5),f=new Uint16Array(g.cols*g.rows);s.doors.forEach(d=>{d.locked=false;d.barred=0;d.open=true});g.flow(f,s.p.x,s.p.z,s.doors)
  pl.spots.forEach((v,i)=>{let b=9;for(let a=-6;a<=6;a++)for(let c=-6;c<=6;c++){const x=v.x+a*.25,z=v.z+c*.25,d=Math.hypot(a,c)*.25;if(d>=b||f[g.cellOf(x,z)]>=65000)continue;Object.assign(s.p,{x,z,yaw:Math.atan2(v.x-x,z-v.z)});const it=m.reachable(s);if(it&&it.kind==='search'&&it.id===i){b=d;stand.set(v.x+','+v.z,{x,z})}}})}
for(let k=+from;k<+from+ +n;k++){
  const s=m.create((k*79190113+5)>>>0);let path=null,goal=null,react=0,last=-1,stuck=0,px=0,pz=0;const field=new Uint16Array(g.cols*g.rows);const seenK={},dmg={}
  const wantAt=(x,z)=>{g.flow(field,x,z,s.doors.map(d=>({...d,barred:0,locked:d.locked&&!d.barred})))}
  let refresh=0,held=false,maxLive=0,t0=performance.now()
  while(!s.over&&s.time<1500){
    const p=s.p,inp={x:0,z:0,yaw:p.yaw,pitch:p.pitch}
    // choose target
    let t=null,best=99
    for(const u of s.dead){if(u.hp<=0||['dig','sleep'].includes(u.state))continue;const d=m.distance(u,p);if(d<best&&d<(m.lit(s,u,1.2)||d<3?13:0)&&g.sees(p.x,p.z,u.x,u.z,s.doors)){best=d;t=u}}
    maxLive=Math.max(maxLive,s.dead.filter(u=>u.hp>0&&u.state!=='sleep').length)
    let aimYaw=p.yaw,walkTo=null
    if(t){if(t.id!==last){react=s.time+(C?.75:.35);last=t.id}
      const parts=m.anatomy(t);const c=parts.find(q=>q[0]===(best<6&&!t.low&&t.kind!=='stoker'?'head':'chest'))[1]
      aimYaw=Math.atan2(c[0]-p.x,p.z-c[2])+Math.sin(s.time*3.1)*(C?.075:.02);inp.pitch=Math.atan2(c[1]-1.62,Math.hypot(c[0]-p.x,c[2]-p.z))+Math.cos(s.time*2.7)*(C?.05:.015)
      const dy=Math.abs(wrap(aimYaw-p.yaw));if(s.time>react&&dy<(C?.11:.05)&&best<(p.slot&&stats(p.guns[1]).pellets?6:11))inp.fire=s.tick%8<2;inp.aim=best>4
      if(best<2.6){inp.z=-1}
    } else last=-1
    // errands
    if(!t||best>5||s.phase==='quiet'){
      if(s.tick>=refresh){refresh=s.tick+30
        const list=[]
        if(!s.power&&s.fuses>=3)list.push({...pl.engine,w:0})
        else if(s.power){if(process.env.TONE&&s.tone)list.push({...pl.machine,w:0});list.push({...(s.lift==='dead'?pl.call:pl.cage),w:s.lift==='coming'?2:0,wait:s.lift==='coming'})}
        pl.spots.forEach((v,i)=>{if(!s.spots[i].open)list.push({...v,w:1})})
        shop(s,list)
        g.flow(field,p.x,p.z,s.doors.map(d=>({...d,barred:0})))
        let b=1e9;goal=null;for(const v of list){let d=65000,to=stand.get(v.x+','+v.z)??null;if(to)d=field[g.cellOf(to.x,to.z)];else for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++){const c=field[g.cellOf(v.x+i*.25,v.z+j*.25)];if(c<d&&Math.hypot(i,j)<5.3){d=c;to={x:v.x+i*.25,z:v.z+j*.25}}}if(d>=65000)continue;d=C?((v.x*13.7+v.z*7.3+k*3.1)%1+1)%1*60+d/160+v.w*12:d/40+v.w*12;if(d<b){b=d;goal={...v,to}}}
        if(goal)wantAt(goal.to.x,goal.to.z)
      }
      if(goal&&!inp.fire){const to=g.ahead(field,p.x,p.z,3),d=Math.hypot(goal.x-p.x,goal.z-p.z)
        if(d<(goal.turn===undefined?1.05:.55)||field[g.cellOf(p.x,p.z)]<11){if(!t)aimYaw=Math.atan2(goal.x-p.x,p.z-goal.z);inp.act=!goal.wait&&(!held||s.offer?.need)}
        else if(to){const y=Math.atan2(to.x-p.x,p.z-to.z);if(!t){aimYaw=y;inp.pitch=-.05;inp.z=1;inp.run=!C&&s.phase==='wave'&&best<20}else{inp.z=Math.cos(wrap(y-p.yaw));inp.x=Math.sin(wrap(y-p.yaw))}
          if(s.offer&&['pry','open'].includes(s.offer.kind))inp.act=!held||s.offer.need>0,inp.z=s.offer.kind==='pry'?0:inp.z}
        if(s.offer?.kind==='nail'&&s.phase==='quiet'&&s.until>4&&!t)inp.act=true,inp.z=0
      }
    }
    if(!t&&p.guns[p.slot].ammo<stats(p.guns[p.slot]).magazine*.5)inp.reload=true
    if(p.guns[1]&&p.slot===0&&p.guns[1].ammo+p.guns[1].spare>0&&!t)inp.other=true
    if(p.guns[1]&&p.slot===1&&p.guns[1].ammo+p.guns[1].spare===0)inp.other=true
    if(p.hp<45&&p.dressings)inp.dress=true
    if(p.cell<.1&&!p.lamp)inp.lamp=true
    inp.yaw=p.yaw+Math.max(-.075,Math.min(.075,wrap(aimYaw-p.yaw)))
    held=!!inp.act
    m.advance(s,inp)
    for(const e of s.events){if(e.kind==='hurt'){dmg[e.kind2]=(dmg[e.kind2]??0)+Math.round(e.amount)}
      if(V&&['round','quiet','power','lift','silence','sister','vanish','over','loot','door','take','spend','phone','job','hatch','drop','drink','tune','again'].includes(e.kind))console.log(s.time.toFixed(0),e.kind,e.n??e.how??e.item??e.gun??'',e.kind==='door'?pl.ways[e.id].id:'',e.amount??e.what??e.say??'','hp',p.hp|0,'fr',p.money,'ammo',p.guns.map(q=>q.ammo+'/'+q.spare).join(' '))}
    if(!Number.isFinite(p.x+p.z)||s.dead.some(u=>!Number.isFinite(u.x+u.z+u.yaw+u.y))){console.log('NaN',s.dead.filter(u=>!Number.isFinite(u.x+u.z+u.yaw+u.y)));process.exit(1)}
  }
  const acc=s.shots?(s.hits/s.shots).toFixed(2):0
  res.push(s);console.log(k,'round',s.round,s.over,s.by??'',s.time.toFixed(0)+'s','killed',s.killed,'acc',acc,'fuses',s.fuses,'earned',s.p.earned,'jobs',(s.njobs??0),'power',s.power,'lift',s.lift,'most',maxLive,'hurt',JSON.stringify(dmg),((performance.now()-t0)/s.tick*1000).toFixed(0)+'us/step')
}
