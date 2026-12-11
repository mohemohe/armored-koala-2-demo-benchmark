import {PerspectiveCamera,Vector3 as V} from 'three'
import {DT,stats,fcs} from './config.js'
import {pilot,movement,beginMove,integrate} from './motion.js'
import {cast} from './collision.js'
import {createEnemies,enemyTick} from './ai.js'
import {acquire,shoot,advanceBullets} from './combat.js'
const up=new V(0,1,0)
export class Game{
 constructor(stage,loadout,seed,width,height,sound=()=>{}){
  this.stage=stage
  this.seed=seed
  this.loadout={...loadout}
  this.state='garage'
  this.player=pilot(stats(loadout))
  this.time=this.frames=this.serial=this.yaw=0
  this.pitch=-.075
  this.next={}
  this.history=[]
  this.sound=sound
  this.events=[]
  this.bullets=[]
  this.hitAt=this.hurtAt=this.messageUntil=-10
  this.camera=new PerspectiveCamera(60,width/height,.06,260)
  this.muzzle=new V()
  this.enemies=createEnemies(stage.spawns)
  for(const e of this.enemies)e.prev=e.position.clone()
  this.boxes=stage.boxes
  this.open=new Set()
  this.visited=new Set()
  this.sector()
  this.resize(width,height)
 }
 sector(){
  this.room=this.stage.sectorAt(this.player.position)
  if(this.room)this.visited.add(this.room.id)
 }
 resize(w,h){
  this.width=w;this.height=h
  this.camera.aspect=w/h;this.camera.updateProjectionMatrix()
  this.radius=Math.min(w,h)*fcs[this.loadout.fcs][1]
  if(this.state!=='paused')this.aim()
  else this.lock.radiusCssPx=this.radius
 }
 aim(){
  const {camera:c,yaw,pitch,player:p}=this
  this.muzzle.set(1.25,2.1,-1.25).applyAxisAngle(up,yaw).add(p.position)
  c.rotation.set(pitch,yaw,0,'YXZ')
  const pivot=p.position.clone().add(new V(0,3.45,0))
  const offset=new V(2.25,1.25,8.9).applyQuaternion(c.quaternion)
  const distance=cast(pivot,pivot.clone().add(offset),this.boxes,.22)
  c.position.copy(pivot).addScaledVector(offset,Math.max(0,distance-.012))
  c.updateMatrixWorld()
  acquire(this)
 }
 fx(type,point,to){
  this.events.push({type,point:point.clone(),to,time:this.time})
  if(type==='kill'||type==='hit')this.sound(type)
 }
 hurt(point){
  this.hurtAt=this.time
  this.from=point.clone()
  this.sound('hurt')
 }
 notice(text,duration=1){
  this.message=text
  this.messageUntil=this.time+duration
 }
 openGate(id){
  this.open.add(id)
  if(this.open.size===6)this.open.add('final')
  this.boxes=this.stage.boxes.filter(b=>!this.open.has(b.barrierId))
  this.notice(this.open.has('final')?'全隔壁開放  /  搬出ゲートへ':'隔壁 '+id+' 開放',3)
  this.sound('gate')
 }
 tick(i){
  if(this.state!=='playing')return
  const p=this.player,t=this.time
  this.braking=i.down('ControlLeft')
  if(i.weapon)p.weapon=i.weapon
  const qb=p.count,shot=this.serial,locked=this.lock.state
  beginMove(p,i,this.yaw,t,msg=>this.notice(msg))
  if(qb!==p.count)this.sound('qb')
  this.aim()
  if(i.down('Fire')||i.press('Fire'))shoot(this)
  if(shot!==this.serial)this.sound(p.weapon)
  for(const e of this.enemies)if(e.alive)e.prev.copy(e.position)
  enemyTick(this.enemies,p,this.boxes,t,DT,(e,position,velocity,damage,life)=>{
    this.bullets.push({enemy:true,position,source:position.clone(),velocity,damage,life})
    this.sound(e.kind)
  })
  integrate(p,i,t,this.boxes)
  advanceBullets(this,DT)
  this.time=++this.frames*DT
  while(this.events.length&&this.events[0].time<this.time-1)this.events.shift()
  this.sector()
  this.aim()
  if(locked!=='locked'&&this.lock.state==='locked')this.sound('lock')
  if(p.hp<=0||p.position.y< -30)this.state='failed'
  else if(this.open.has('final')&&this.stage.exit(p.position))this.state='cleared'
 }
 snapshot(){
  const {player:p,time,stage,open}=this
  return structuredClone({
    version:'AK2-1.2-candidate',seed:this.seed,state:this.state,elapsedSeconds:time,
    loadout:this.loadout,player:{position:p.position.toArray(),velocity:p.velocity.toArray(),
      grounded:p.grounded,hp:p.hp,en:p.en,weapon:p.weapon,ammo:p.ammo,movement:movement(p,time)},
    effectiveStats:p.stats,lock:this.lock,fireControl:this.control,recentPlayerShots:this.history,
    enemies:this.enemies.map(({id,kind,isGateControl,sectorId,position,velocity,hp,alive,alert,hasLineOfSight,shotsFired,lastShotAtSeconds})=>({
      id,kind,isGateControl,sectorId,position:position.toArray(),velocity:velocity.toArray(),
      hp,alive,alert,hasLineOfSight,shotsFired,lastShotAtSeconds})),
    objective:{controlsDestroyed:Math.min(6,open.size),controlsRequired:6,openBarrierIds:[...open].filter(k=>k!=='final'),gateOpen:open.has('final')},
    stage:{sectorCount:stage.sectors.length,currentSectorId:this.room?.id??null,visitedSectorIds:[...this.visited],totalEnemies:this.enemies.length}
  })
 }
}
