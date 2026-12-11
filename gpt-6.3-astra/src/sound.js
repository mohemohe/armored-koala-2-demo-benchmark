// All sounds use short oscillators and filtered noise generated locally.
let ac,master,noise,mute=false,beat=-1,hum,volume
export function initAudio(){
 if(ac)return ac.resume()
 if(!window.AudioContext)return
 ac=new AudioContext()
 const compressor=ac.createDynamicsCompressor()
 compressor.connect(ac.destination)
 master=ac.createGain();master.gain.value=mute?0:.55;master.connect(compressor)
 noise=ac.createBuffer(1,ac.sampleRate,ac.sampleRate)
 const a=noise.getChannelData(0)
 for(let i=0;i<a.length;i++)a[i]=2*Math.random()-1
 hum=ac.createOscillator();hum.type='triangle'
 volume=ac.createGain();volume.gain.value=0
 hum.connect(volume).connect(master);hum.start()
}
function tone(f,to,d,v,shape='sine',delay=0){
 const t=ac.currentTime+delay
 const osc=ac.createOscillator(),amp=ac.createGain()
 osc.type=shape
 osc.frequency.setValueAtTime(f,t);osc.frequency.exponentialRampToValueAtTime(to,t+d)
 amp.gain.setValueAtTime(.0001,t);amp.gain.linearRampToValueAtTime(v,t+.006)
 amp.gain.exponentialRampToValueAtTime(.0001,t+d)
 osc.connect(amp).connect(master);osc.start(t);osc.stop(t+d)
}
function burst(f,to,d,v){
 const t=ac.currentTime
 const src=ac.createBufferSource(),amp=ac.createGain(),filter=ac.createBiquadFilter()
 src.buffer=noise
 filter.type='lowpass';filter.frequency.setValueAtTime(f,t);filter.frequency.exponentialRampToValueAtTime(to,t+d)
 amp.gain.setValueAtTime(v,t);amp.gain.exponentialRampToValueAtTime(.0001,t+d)
 src.connect(filter).connect(amp).connect(master);src.start();src.stop(t+d)
}
export function toggle(){
 initAudio();mute=!mute
 if(master)master.gain.value=mute?0:.55
 return mute
}
export function sound(id){
 if(!ac||mute)return
 switch(id){
  case 'pick':tone(620,940,.07,.08);burst(3300,220,.045,.12);break
  case 'qb':burst(300,4700,.75,.84);tone(184,33,.58,.39);tone(100,970,.43,.15,'triangle');break
  case 'machinegun':burst(9700,220,.17,.56);tone(220,43,.15,.4,'triangle');break
  case 'beam':tone(1580,77,.36,.15,'sawtooth');tone(2170,280,.28,.13);break
  case 'missile':tone(135,39,.53,.38);burst(650,5300,.72,.59);break
  case 'turret':burst(1140,200,.42,.55);tone(460,48,.37,.29);break
  case 'guard':tone(850,152,.21,.11,'triangle');burst(2790,200,.13,.2);break
  case 'hurt':burst(3300,450,.39,.63);tone(104,52,.27,.47,'square');break
  case 'hit':tone(2540,1420,.09,.09);burst(4400,800,.14,.23);break
  case 'kill':burst(3400,95,.98,1.1);tone(133,28,.93,.58);break
  case 'lock':tone(1030,1060,.09,.085);tone(1280,1310,.12,.1,'sine',.08);break
  case 'gate':case 'cleared':case 'start':
    ;[220,330,554,660].forEach((f,i)=>tone(f,f,.58,.18,'triangle',.09*i));break
  case 'failed':tone(320,42,1.6,.19,'sawtooth')
 }
}
export function soundtrack(g){
 if(!ac)return
 const t=ac.currentTime
 if(mute||g.state!=='playing'){
   volume.gain.setTargetAtTime(0,t,.03);beat=-1;return
 }
 const p=g.player,speed=p.velocity.length()
 volume.gain.setTargetAtTime(p.flying?.13:p.glide?.068:.02,t,.04)
 hum.frequency.setTargetAtTime(43+speed*1.1+(p.flying?41:0),t,.05)
 const n=Math.floor(g.time*8)
 if(n===beat)return
 beat=n
 const root=[55,55,41.203,48.999][(n>>5)%4]
 if(n%4===0)tone(119,33,.31,.24)
 if(n%8===4)burst(1800,490,.2,.15)
 if(n%2===0)burst(8800,4500,.057,.047)
 if(n%16===0)for(const m of [2,3,4.01])tone(root*m,root*m*.99,2.7,.055,'triangle')
 if([0,3,6,8,11,14].includes(n%16)){
   const f=root*(n%8===6?2:1)
   tone(f,f,.42,.15,'triangle')
   tone(f*2,f*2,.18,.03,'sawtooth')
 }
}
