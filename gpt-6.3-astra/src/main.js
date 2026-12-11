import './style.css'
import {setup,updateMenu,modal} from './menu.js'
import {createView} from './view.js'
import {createStage} from './stage.js'
import {Game} from './game.js'
import {DT,defaultLoadout,weapons} from './config.js'
import {createHUD} from './hud.js'
import {initAudio,sound,soundtrack,toggle} from './sound.js'

const $=s=>document.querySelector(s)
const canvas=$('#display'),hud=$('#hud'),garage=$('#garage'),overlay=$('#overlay')
const query=new URLSearchParams(location.search).get('seed')
const seed=/^\d+$/.test(query)&&Number(query)<=0xffffffff?Number(query):20260908
const stage=createStage(),view=createView(canvas,stage),paint=createHUD(hud)
const load={...defaultLoadout}
const fresh=()=>new Game(stage,load,seed,innerWidth,innerHeight,sound)
let game=fresh(),requesting=false,previous=0,lag=0,drag=null,dirty=true
const down=new Set(),pressed=new Set()
const input={down:k=>down.has(k),press:k=>pressed.has(k),weapon:null}
function clear(){
 down.clear();pressed.clear();input.weapon=null;drag=null
}
const actions={
 select(group,k){
  if(game.state!=='garage'||requesting)return
  initAudio();sound('pick')
  load[group]=k
  if(group==='legs')view.yaw=k==='quadruped'?.22:.37
  game=fresh();updateMenu(load);if(group==='legs')dirty=true
 },
 mute:toggle,
 launch(){
  if(requesting||game.state==='playing')return
  clear()
  initAudio()
  requesting=true
  try{
   const request=canvas.requestPointerLock()
   request?.catch(rejected)
  }catch{rejected()}
 },
 back(){
  requesting=false;clear();game=fresh()
  overlay.hidden=hud.hidden=true;garage.hidden=false
  updateMenu(load);resize()
 }
}
function rejected(){
 if(!requesting)return
 requesting=false
 modal(game,actions,true)
}
function stop(){
 clear();requesting=false
 if(game.state==='playing')game.state='paused'
 if(game.state==='garage')return
 if(document.pointerLockElement)document.exitPointerLock()
 soundtrack(game);modal(game,actions);dirty=true
}
function pause(){
 if(game.state==='playing')stop()
}
document.addEventListener('pointerlockerror',rejected)
document.addEventListener('pointerlockchange',()=>{
 if(document.pointerLockElement!==canvas){pause();return}
 if(!requesting){document.exitPointerLock();return}
 requesting=false
 if(document.hidden||!document.hasFocus()){document.exitPointerLock();return}
 if(game.state!=='paused')game=fresh()
 clear();game.state='playing'
 garage.hidden=overlay.hidden=true;hud.hidden=false
 resize();view.prepare()
 game.aim()
 view.draw(game,0);paint(game)
 sound('start')
 lag=0;previous=performance.now()
})
addEventListener('blur',()=>{pause();drag=null})
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})
addEventListener('keydown',e=>{
 if(game.state!=='playing')return
 if(e.code==='Escape'){e.preventDefault();pause();return}
 if(e.code==='Tab')return
 if(['KeyW','KeyA','KeyS','KeyD','KeyQ','Space','ControlLeft','ShiftLeft','ShiftRight','Digit1','Digit2','Digit3'].includes(e.code))e.preventDefault()
 if(e.repeat||down.has(e.code))return
 down.add(e.code);pressed.add(e.code)
 if(/^Digit[123]$/.test(e.code))input.weapon=Object.keys(weapons)[Number(e.code.at(-1))-1]
})
addEventListener('keyup',e=>{down.delete(e.code)})
canvas.addEventListener('mousedown',e=>{
 if(e.button!==0)return
 if(game.state==='playing'&&document.pointerLockElement===canvas){
   down.add('Fire');pressed.add('Fire')
 }else if(game.state==='garage')drag=e.clientX
})
addEventListener('mouseup',e=>{if(!e.button){down.delete('Fire');drag=null}})
addEventListener('mousemove',e=>{
 if(game.state==='playing'&&document.pointerLockElement===canvas){
   game.yaw-=e.movementX*.00235
   game.pitch=Math.max(-1.28,Math.min(1.28,game.pitch-e.movementY*.00235))
 }else if(game.state==='garage'&&drag!==null){
   view.yaw+=(e.clientX-drag)*.009;drag=e.clientX;dirty=true
 }
})
function resize(){
 const w=innerWidth,h=innerHeight
 if(!w||!h)return
 view.resize(w,h,game.state!=='garage');game.resize(w,h);dirty=true
}
addEventListener('resize',resize)
setup(actions);updateMenu(load)
resize()
window.__AK2__=Object.freeze({getSnapshot:()=>game.snapshot()})
function frame(now){
 requestAnimationFrame(frame)
 const dt=Math.max(0,(now-previous)*.001)
 if(game.state==='playing'){
   previous=Math.max(previous,now)
   lag+=dt
   while(lag>=DT&&game.state==='playing'){
     game.tick(input)
     pressed.clear();input.weapon=null
     lag-=DT
   }
   soundtrack(game)
   if(game.state!=='playing'){sound(game.state);stop()}
 }else if(!dirty&&(game.state!=='garage'||view.software||dt<1/30))return
 else previous=now
 if(!view.ready()){dirty=true;return}
 dirty=false
 view.draw(game,now*.001)
 if(!hud.hidden)paint(game)
}
requestAnimationFrame(frame)
