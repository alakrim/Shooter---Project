// A scripted man in the cellar: node cel.mjs <from> <n> [V]
const R='../../../src/cellar/'
const m=await import(R+'sim.js'),g=await import(R+'ground.js'),pl=await import(R+'plan.js'),{arms}=await import(R+'arms.js')
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const [,,from=0,n=4]=process.argv,V=process.env.V
const res=[]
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
    if(t){if(t.id!==last){react=s.time+.35;last=t.id}
      const parts=m.anatomy(t);const c=parts.find(q=>q[0]===(best<6&&!t.low&&t.kind!=='stoker'?'head':'chest'))[1]
      aimYaw=Math.atan2(c[0]-p.x,p.z-c[2])+Math.sin(s.time*3.1)*.02;inp.pitch=Math.atan2(c[1]-1.62,Math.hypot(c[0]-p.x,c[2]-p.z))+Math.cos(s.time*2.7)*.015
      const dy=Math.abs(wrap(aimYaw-p.yaw));if(s.time>react&&dy<.05&&best<(p.slot&&arms[p.guns[1].id].pellets?6:11))inp.fire=s.tick%8<2;inp.aim=best>4
      if(best<2.6){inp.z=-1}
    } else last=-1
    // errands
    if(!t||best>5||s.phase==='quiet'){
      if(s.tick>=refresh){refresh=s.tick+30
        const list=[]
        if(!s.power&&s.fuses>=3)list.push({...pl.engine,w:0})
        else if(s.power){if(process.env.TONE&&s.tone)list.push({...pl.machine,w:0});list.push({...pl.cage,w:s.lift==='coming'?2:0,wait:s.lift==='coming'})}
        pl.spots.forEach((v,i)=>{if(!s.spots[i].open)list.push({...v,w:1})})
        pl.racks.forEach((v,i)=>{if(s.racks[i].gun&&!p.guns[1])list.push({...v,w:.5})})
        g.flow(field,p.x,p.z,s.doors.map(d=>({...d,barred:0})))
        let b=1e9;goal=null;for(const v of list){let d=65000;for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++)d=Math.min(d,field[g.cellOf(v.x+i*.25,v.z+j*.25)]);if(d>=65000)continue;d=d/40+v.w*12;if(d<b){b=d;goal=v}}
        if(goal)wantAt(goal.x,goal.z)
      }
      if(goal&&!inp.fire){const to=g.ahead(field,p.x,p.z,3),d=Math.hypot(goal.x-p.x,goal.z-p.z)
        if(d<1.25||field[g.cellOf(p.x,p.z)]<60){if(!t)aimYaw=Math.atan2(goal.x-p.x,p.z-goal.z);inp.act=!goal.wait&&(!held||s.offer?.need)}
        else if(to){const y=Math.atan2(to.x-p.x,p.z-to.z);if(!t){aimYaw=y;inp.pitch=-.05;inp.z=1;inp.run=s.phase==='wave'&&best<20}else{inp.z=Math.cos(wrap(y-p.yaw));inp.x=Math.sin(wrap(y-p.yaw))}
          if(s.offer&&['pry','open'].includes(s.offer.kind))inp.act=!held||s.offer.need>0,inp.z=s.offer.kind==='pry'?0:inp.z}
        if(s.offer?.kind==='nail'&&s.phase==='quiet'&&s.until>4&&!t)inp.act=true,inp.z=0
      }
    }
    if(!t&&p.guns[p.slot].ammo<arms[p.guns[p.slot].id].magazine*.5)inp.reload=true
    if(p.guns[1]&&p.slot===0&&p.guns[1].ammo+p.guns[1].spare>0&&!t)inp.other=true
    if(p.guns[1]&&p.slot===1&&p.guns[1].ammo+p.guns[1].spare===0)inp.other=true
    if(p.hp<45&&p.dressings)inp.dress=true
    if(p.cell<.1&&!p.lamp)inp.lamp=true
    inp.yaw=p.yaw+Math.max(-.075,Math.min(.075,wrap(aimYaw-p.yaw)))
    held=!!inp.act
    m.advance(s,inp)
    for(const e of s.events){if(e.kind==='hurt'){dmg[e.kind2]=(dmg[e.kind2]??0)+Math.round(e.amount)}
      if(V&&['round','quiet','power','lift','silence','sister','vanish','over','loot','door','take'].includes(e.kind))console.log(s.time.toFixed(0),e.kind,e.n??e.how??e.item??e.gun??'',e.kind==='door'?pl.ways[e.id].id:'','hp',p.hp|0,'ammo',p.guns.map(q=>q.ammo+'/'+q.spare).join(' '))}
    if(!Number.isFinite(p.x+p.z)||s.dead.some(u=>!Number.isFinite(u.x+u.z+u.yaw+u.y))){console.log('NaN',s.dead.filter(u=>!Number.isFinite(u.x+u.z+u.yaw+u.y)));process.exit(1)}
  }
  const acc=s.shots?(s.hits/s.shots).toFixed(2):0
  res.push(s);console.log(k,'round',s.round,s.over,s.by??'',s.time.toFixed(0)+'s','killed',s.killed,'acc',acc,'fuses',s.fuses,'power',s.power,'lift',s.lift,'most',maxLive,'hurt',JSON.stringify(dmg),((performance.now()-t0)/s.tick*1000).toFixed(0)+'us/step')
}
