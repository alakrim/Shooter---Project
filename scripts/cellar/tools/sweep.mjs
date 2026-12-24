const R='../../../src/cellar/'
const m=await import(R+'sim.js'),pl=await import(R+'plan.js'),g=await import(R+'ground.js')
if (process.env.MAP) pl.use(process.env.MAP)
const kinds=(process.argv[2]??'walker,runner,dodger,crawler,stoker').split(','), n=+(process.argv[3]??60), shutDoors=process.argv[4]==='shut', from=+(process.argv[5]??0)
// Do the dead get stuck? node sweep.mjs <kinds> <n> [open|shut] [offset], MAP=quarry for the other place
let seed=1234+from*77; const rnd=()=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed/0x7fffffff}; for(let i=0;i<9;i++) rnd()
const free=[]; for(let i=0;i<g.cols*g.rows;i++) if(!g.kindOf[i]) free.push(g.centre(i))
for (const kind of kinds) { const times=[]; let bad=0
  for (let k=0;k<n;k++) {
    const s=m.create(k+1); s.until=1e9; s.dead.length=0; s.fear.next=s.fear.omen=1e9
    for (const q of s.doors) Object.assign(q,{barred:0,locked:false,open:!shutDoors||q.open,swing:1})
    const P=free[Math.floor(rnd()*free.length)], U=free[Math.floor(rnd()*free.length)]
    Object.assign(s.p,{x:P.x,z:P.z,yaw:rnd()*6}); for(let i=0;i<13;i++) m.advance(s,{})
    if (s.field[g.cellOf(U.x,U.z)]>=65000) continue
    const K=m.kinds[kind], u={id:900,kind,x:U.x,z:U.z,y:0,yaw:rnd()*6,hp:1e6,full:1e6,state:'hunt',t:0,gone:0,low:false,high:0,speed:K.speed[0],pace:0,seed:rnd(),look:0,cd:0,calm:0,wait:0,vx:0,vz:0,limb:{head:1e6,armL:1e6,armR:1e6,legL:1e6,legR:1e6}}
    s.dead.push(u); const far=s.field[g.cellOf(U.x,U.z)]/40, most=far/K.speed[0]*2.5+20+(shutDoors?80:0); let at=null,i=0,stuck=0,last={x:u.x,z:u.z}
    for(;i<most*60;i++){ m.advance(s,{}); s.p.hp=100; s.over=null; if(m.distance(u,s.p)<K.reach+.2&&(u.state==='attack'||g.sees(u.x,u.z,s.p.x,s.p.z,s.doors,.5))){at=i/60;break}
      if(i%60===0){ if(m.distance(u,last)<.12&&!['bang','attack'].includes(u.state)) stuck++; else stuck=0; last={x:u.x,z:u.z}; if(stuck>6) break } }
    if(at===null){bad++; const f=s.field[g.cellOf(u.x,u.z)]/40; console.log('  ',kind,k,stuck>6?'STUCK':'slow','from',U.x.toFixed(1),U.z.toFixed(1),'to',P.x.toFixed(1),P.z.toFixed(1),'way',far.toFixed(0),'ends',u.x.toFixed(2),u.z.toFixed(2),u.state,'left',f>1000?'off the grid':f.toFixed(1),'dist',m.distance(u,s.p).toFixed(2),'chairs near',s.chairs.filter(c=>m.distance(c,u)<1).map(c=>c.id).join())} else times.push(at/(far/K.speed[0]+1))
  }
  console.log(kind,'arrived',times.length,'failed',bad,'slowness',(times.reduce((a,b)=>a+b,0)/times.length).toFixed(2))
}
