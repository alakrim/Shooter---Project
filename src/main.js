import './style.css'
import {roles,objectives,plan,opposing,route,clamp,distance} from './battle.js'
import {icon,symbols} from './icons.js'
import {start} from './play.js'
import {audio} from './sound.js'

const $=q=>document.querySelector(q)
const map=$('#map'), markers=$('#markers'), modal=$('#modal')
let orders=plan(), selected=-1, drag=null
document.querySelectorAll('[data-icon]').forEach(i=>i.innerHTML=icon(i.dataset.icon))
const soundButton=()=>$('#sound').innerHTML=icon(audio.enabled?'sound':'mute')
soundButton()
$('#sound').onclick=()=>{audio.toggle();soundButton()}
$('#help').onclick=()=>{
  modal.innerHTML='<label>FIELD MANUAL / 01</label><h2>TAKE BLACK RIDGE</h2><p><strong>Deploy.</strong> Drag a squad in the blue zone, or select a role and tap the map. Each squad heads for its nearest flag. Marksmen and support hang back. Medics heal within 5 m.</p><p><strong>Control.</strong> Stand within 7 m of a flag with more soldiers than the enemy. Each captured flag earns 1 point per second. Reach 100, eliminate the enemy, or lead after 3 minutes.</p><p><strong>Fight.</strong> Move on the left, drag right to look and hold fire to shoot. Crouch behind sandbags. Swap to a random ally or take over automatically on death.</p><button class="primary">RETURN TO MAP</button>'
  modal.querySelector('button').onclick=()=>modal.close()
  modal.showModal()
}
function place(el,p){
  el.style.left=50+p.x/1.2+'%'
  el.style.top=50+p.z/.8+'%'
}
for(const p of [...opposing(),...objectives]){
  const el=document.createElement('div')
  el.className=p.name?'point':'foe'
  el.innerHTML=p.name?'<b>'+p.name+'</b>':icon('enemy')
  markers.append(el)
  place(el,p)
}
const units=[],cards=[]
roles.forEach((role,i)=>{
  const card=document.createElement('button')
  card.className='role'
  card.innerHTML=icon(symbols[i])+'<div><strong>'+role.name+'</strong><small>'+role.task+'</small></div><span>'+icon('person')+'5</span>'
  $('#roles').append(card)
  const unit=document.createElement('button')
  unit.className='unit'
  unit.setAttribute('aria-label','Position '+role.name)
  unit.innerHTML='<b></b>'+icon(symbols[i])+'<span>'+'<i></i>'.repeat(5)+'</span>'
  markers.append(unit)
  card.onclick=()=>select(selected===i?-1:i)
  unit.onpointerdown=e=>{
    e.stopPropagation()
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false}
    unit.setPointerCapture(e.pointerId)
    select(i)
  }
  unit.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return
    if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>4)drag.moved=true
    if(drag.moved)relocate(e)
  }
  unit.onlostpointercapture=()=>{if(drag?.moved)select(-1);drag=null}
  cards.push(card)
  units.push(unit)
})
function select(i){
  selected=i
  draw()
}
function draw(){
  $('#paths').innerHTML=''
  units.forEach((unit,i)=>{
    const p=orders[i], f=route(p)
    place(unit,p)
    for(const el of [unit,cards[i]])el.classList.toggle('active',selected===i)
    if(i===selected){
      const x=50+p.x/1.2,y=50+p.z/.8
      $('#paths').innerHTML='<line x1="'+x+'%" y1="'+y+'%" x2="'+(50+f.x/1.2)+'%" y2="50%" stroke="#ffb448" stroke-width="2" stroke-dasharray="6 6"/>'
    }
  })
  $('#tip').innerHTML=icon('hand')+(selected<0?'Drag squads to position them':roles[selected].name+'  →  '+route(orders[selected]).name+'  ·  Tap blue zone to place')
}
function relocate(e){
  const r=map.getBoundingClientRect()
  const p={x:clamp(((e.clientX-r.left)/r.width-.5)*120,-51,51),z:clamp(((e.clientY-r.top)/r.height-.5)*80,16,27)}
  if(!orders.some((q,i)=>selected!==i && distance(q,p)<8)){
    orders[selected]=p
    draw()
  }
}
map.onpointerdown=e=>{
  if(e.target.closest('button')||selected<0||drag)return
  const r=map.getBoundingClientRect()
  if(e.clientY>r.top+r.height*.66)relocate(e)
  select(-1)
}
$('#reset').onclick=()=>{orders=plan();select(-1)}
draw()
$('#start').onclick=()=>{
  select(-1)
  audio.init()
  start(orders,soundButton)
}
