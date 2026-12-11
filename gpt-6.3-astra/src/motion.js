import {Vector3 as V} from 'three'
import {motion as c,weapons,DT} from './config.js'
export function pilot(stats){
  return {position:new V(),prev:new V(),velocity:new V(),grounded:true,hp:c.hp,en:stats.maxEn,stats,
    ammo:{machinegun:weapons.machinegun.ammo,missile:weapons.missile.ammo},weapon:'machinegun',
    glide:false,dir:new V(),count:0,qb:null,spent:null,hold:0,flying:false}
}
export function spend(p,amount,time){
  if(p.en+1e-9<amount)return false
  if(amount>0){p.en=Math.max(0,p.en-amount);p.spent=time}
  return true
}
export function movement(p,t){
  let impulse=Math.max(0,(p.qb??-5)+c.impulse-t)
  if(impulse<1e-9)impulse=0
  return {horizontalMode:impulse?'quickboost':p.glide?'glide':'walk',
    verticalMode:p.grounded?'grounded':p.flying?'flying':p.velocity.y>0?'rising':'falling',
    glideEnabled:p.glide,desiredHorizontalDirection:[p.dir.x,p.dir.z],qbSuccessfulCount:p.count,
    qbLastStartedAtSeconds:p.qb,qbImpulseRemainingSeconds:impulse,
    qbCooldownRemainingSeconds:Math.max(0,(p.qb??-5)+c.cooldown-t),lastEnSpentAtSeconds:p.spent}
}
export function beginMove(p,i,yaw,t,notice=()=>{}){
  const axis=new V(+i.down('KeyD')-i.down('KeyA'),0,+i.down('KeyS')-i.down('KeyW'))
  const input=axis.lengthSq()>0,brake=i.down('ControlLeft')
  if(!input)axis.z=-1
  axis.normalize().applyAxisAngle(new V(0,1,0),yaw)
  if(i.press('Space')){
    p.hold=0
    if(p.grounded){p.velocity.y=c.jump;p.grounded=false}
  }
  if(i.press('KeyQ')&&!brake&&t+1e-9>=(p.qb??-5)+c.cooldown){
    if(spend(p,c.cost,t)){
      p.count++
      p.qb=t
      p.glide=false
      p.dir.copy(axis)
      const speed=c.qb*p.stats.horizontalSpeedMultiplier
      p.velocity.x=axis.x*speed;p.velocity.z=axis.z*speed
    }else notice('EN 不足  /  QB')
  }
  if(t+1e-9<(p.qb??-5)+c.impulse)return
  const toggle=i.press('ShiftLeft')||i.press('ShiftRight')
  if(toggle)p.glide=!p.glide
  if(brake)p.glide=false
  if(brake||(!p.glide&&!input))p.dir.set(0,0,0)
  else if(input||toggle)p.dir.copy(axis)
}
// Each step is shorter than the collision hull. Clip each axis to the first
// crossed face, preserving the tangential components at a wall.
function slide(p,boxes,axis,delta){
  if(!delta)return
  const a=p.position,r=c.radius,h=c.height
  a[axis]+=delta
  for(const {min,max} of boxes){
    if(a.x+r<=min.x+1e-8||a.x-r>=max.x-1e-8||
       a.z+r<=min.z+1e-8||a.z-r>=max.z-1e-8||
       a.y+h<=min.y+1e-8||a.y>=max.y-1e-8)continue
    const up=axis==='y'
    a[axis]=delta>0?min[axis]-(up?h:r):max[axis]+(up?0:r)
    p.velocity[axis]=0
    if(up&&delta<0)p.grounded=true
  }
}
export function integrate(p,i,t,boxes,dt=DT){
  p.prev.copy(p.position)
  const k=p.stats.horizontalSpeedMultiplier,v=p.velocity
  const thrust=t+1e-9<(p.qb??-5)+c.impulse
  const speed=p.grounded?p.glide?c.glide:c.walk:c.air
  const rate=k*(p.glide?(c.qb-speed)/c.coast:c.accel)
  const change=p.dir.clone().multiplyScalar(speed*k).sub(v).setY(0)
  const duration=thrust?0:Math.min(dt,change.length()/rate)
  change.clampLength(0,duration*rate)
  // Trapezoid until target velocity, constant afterwards.
  const displacement=v.clone().multiplyScalar(dt).addScaledVector(change,dt-duration/2)
  v.add(change)
  slide(p,boxes,'x',displacement.x);slide(p,boxes,'z',displacement.z)
  if(thrust&&t+dt+1e-9>=p.qb+c.impulse)p.glide=true
  if(!i.down('Space'))p.hold=0
  const fly=p.hold+1e-9>=c.hold?Math.min(dt,p.en/c.drain):0
  if(i.down('Space'))p.hold+=dt
  p.flying=fly>0
  const was=p.grounded
  p.grounded=false
  if(fly){
    spend(p,c.drain*fly,t+fly)
    v.y=c.lift
    slide(p,boxes,'y',v.y*fly)
    if(p.en<=1e-9){p.flying=false;p.en=0}
  }
  const fall=dt-fly
  const dy=fall*(v.y-c.gravity*fall/2)
  v.y-=c.gravity*fall
  slide(p,boxes,'y',dy)
  if(was&&p.grounded&&t+1e-9>=(p.spent??-5)+c.recharge)
    p.en=Math.min(p.stats.maxEn,p.en+p.stats.regenPerSecond*dt)
}
