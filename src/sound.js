import {distance} from './battle.js'

// Procedural battlefield mix. Reuse noise; limit simultaneous voices during volleys.
export const audio={
  enabled:true, active:false, next:0, cryAt:0,
  toggle(){
    this.enabled=!this.enabled
    this.mix(this.active)
  },
  init(){
    if(!window.AudioContext)return
    if(!this.ctx){
      const ctx=this.ctx=new AudioContext()
      this.master=ctx.createGain()
      this.master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination)
      this.noise=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate)
      const a=this.noise.getChannelData(0)
      for(let i=0;i<a.length;i++)a[i]=Math.random()*2-1
      const wind=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain()
      wind.buffer=this.noise
      wind.loop=true
      filter.frequency.value=290
      gain.gain.value=.43
      wind.connect(filter).connect(gain).connect(this.master)
      wind.start()
    }
    this.ctx.resume().catch(()=>{})
    this.mix(true)
  },
  mix(active){
    this.active=active
    if(this.ctx)this.master.gain.setTargetAtTime(active&&this.enabled?.69:0,this.ctx.currentTime,.018)
  },
  voice(freq,end,duration,volume,pan=0,mode='noise',delay=0){
    const c=this.ctx
    if(!c||!this.enabled||!this.active)return
    const t=c.currentTime+delay, gain=c.createGain(),lr=c.createStereoPanner()
    const src=mode==='noise'?c.createBufferSource():c.createOscillator()
    const filter=c.createBiquadFilter()
    if(mode==='noise'){
      src.buffer=this.noise
      filter.frequency.setValueAtTime(freq,t)
      filter.frequency.exponentialRampToValueAtTime(end,t+duration)
    }else{
      src.type=mode
      src.frequency.setValueAtTime(freq,t)
      if(mode==='sawtooth'){
        filter.type='bandpass'
        filter.frequency.value=1020
        filter.Q.value=2
        for(let i=1;i<=9;i++)src.frequency.linearRampToValueAtTime(freq*(1+.6*Math.sin(i*.32)+Math.random()*.16),t+duration*i/12)
      }else filter.frequency.value=4500
      src.frequency.exponentialRampToValueAtTime(end,t+duration)
    }
    lr.pan.value=Math.max(-1,Math.min(1,pan))
    gain.gain.setValueAtTime(.0001,t)
    gain.gain.exponentialRampToValueAtTime(volume,t+(mode==='sawtooth'?.12:.004))
    gain.gain.exponentialRampToValueAtTime(.0001,t+duration)
    src.connect(filter).connect(gain).connect(lr).connect(this.master)
    src.start(t,mode==='noise'?Math.random():0)
    src.stop(t+duration)
  },
  event(e,p){
    if(!this.ctx||!this.enabled)return
    const d=distance(e,p),me=p.id===e.id,t=this.ctx.currentTime
    const pan=((e.x-p.x)*Math.cos(p.yaw)+(e.z-p.z)*Math.sin(p.yaw))/(d+1)
    if(e.kind==='shell'){
      const v=1.6/(1+d*.06)
      this.voice(2000,56,1.96,v,pan)
      this.voice(116,28,1.35,v,0,'sine')
      this.voice(560,98,1.8,v*.7,-pan,'noise',.19)
      if(d<9)this.voice(3200,2700,1.8,.042,0,'sine',.04)
    }else if(e.kind==='shot'){
      if(!me && t<this.next)return
      this.next=t+.044
      const v=me?.97:.5/(1+d*.17)
      this.voice(me?9000:3700,320,.255,v,pan)
      this.voice(175,46,.31,v*.64,pan,'triangle')
      this.voice(1380,86,.74,v*.54,-pan,'noise',.075)
    }else if(e.dead && t>this.cryAt){
      this.cryAt=t+.73
      const pitch=174+Math.random()*91
      this.voice(pitch,98,.93,.75/(1+d*.08),pan,'sawtooth')
      this.voice(pitch*.92,87,.82,.39/(1+d*.08),pan,'sawtooth',.044)
    }else if(me || e.by===p.id)this.voice(930,134,.23,.68)
  }
}
