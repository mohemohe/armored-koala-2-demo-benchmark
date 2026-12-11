import {Vector3 as V} from 'three'
import {blocked,cast} from './collision.js'
import {lockRange,weapons as W} from './config.js'
import {spend} from './motion.js'

// Roots of a polynomial (ascending powers) on a closed interval. Derivative
// roots split it into monotone pieces and are themselves tested for tangencies.
function roots(c,end){
  while(c.length>1&&c.at(-1)===0)c.pop()
  if(c.length===1)return []
  if(c.length===2){
    const t=-c[0]/c[1]
    return t>=0&&t<=end?[t]:[]
  }
  const evalAt=t=>c.reduceRight((y,n)=>y*t+n,0)
  const cuts=[0,...roots(c.slice(1).map((x,i)=>x*(i+1)),end),end]
  const out=[]
  let a=0,fa=c[0]
  for(const b of cuts){
    const fb=evalAt(b)
    if(fa*fb<0){
      let l=a,h=b
      for(let i=0;i<55;i++){
        const mid=(l+h)/2
        if(evalAt(mid)*fa>0)l=mid
        else h=mid
      }
      out.push((l+h)/2)
    }
    if(Math.abs(fb)<1e-9)out.push(b)
    a=b;fa=fb
  }
  return out
}
export function solve(m,p,v,weapon,end=W[weapon].life){
  const {speed,gravity=0}=W[weapon],r=p.clone().sub(m)
  const d=r.clone().normalize()
  if(d.lengthSq()===0)d.z=-1
  if(weapon==='beam')return {d,t:0,res:0,point:p.clone(),hit:p.clone()}
  const g=gravity/2
  const times=roots([r.lengthSq(),2*r.dot(v),v.lengthSq()+2*g*r.y-speed*speed,2*g*v.y,g*g],end)
  for(const t of times){
    if(!(t>0&&t<=end))continue
    const hit=p.clone().addScaledVector(v,t),point=hit.clone()
    point.y+=g*t*t
    const dir=point.clone().sub(m)
    const res=Math.abs(dir.length()-speed*t)
    if(res<1e-6&&dir.lengthSq()>0)return {d:dir.normalize(),t,hit,point,res}
  }
  return {d,t:null,point:p.clone(),hit:null,res:null}
}
const arr=v=>v?.toArray()??null
export function fireControl(g){
  const {target:e,time,muzzle:m,player:{weapon}}=g
  const active=g.lock.state==='locked'
  const sol=active?solve(m,e.position,e.velocity,weapon):null
  g.control={status:!active?'inactive':sol.t===null?'no_solution':'solved',weapon,
    targetId:active?e.id:null,evaluatedAtSeconds:active?time:null,muzzlePosition:active?arr(m):null,
    targetPosition:active?arr(e.position):null,targetVelocity:active?arr(e.velocity):null,
    launchDirection:arr(sol?.d),predictedFlightSeconds:sol?.t??null,predictedInterceptPosition:arr(sol?.hit),
    aimPoint:arr(sol?.point),residualMeters:sol?.res??null}
  g.direction=sol?.d??freeAim(g)
}
export function acquire(g){
  const {camera,boxes,enemies,muzzle,width,height,radius,time,player}=g
  let best=null,min=Infinity
  const ndc=new V()
  const clipped=blocked(player.position.clone().add(up),muzzle,boxes)
  if(!clipped)for(const e of enemies){
    if(!e.alive||e.position.distanceToSquared(muzzle)>lockRange**2+1e-9)continue
    ndc.copy(e.position).project(camera)
    if(ndc.z< -1||ndc.z>1)continue
    const r=(ndc.x*width/2)**2+(ndc.y*height/2)**2
    if(r>radius**2||blocked(camera.position,e.position,boxes)||blocked(muzzle,e.position,boxes))continue
    if(e===g.target){best=e;break}
    if(r<min||r===min&&e.id<best.id){min=r;best=e}
  }
  if(best!==g.target){g.target=best;g.since=time}
  const elapsed=time-g.since,require=player.stats.lockSeconds
  const progress=!best?0:elapsed+1e-9>=require?1:elapsed/require
  g.lock={state:!best?'none':progress===1?'locked':'acquiring',progress,targetId:best?.id??null,radiusCssPx:radius}
  fireControl(g)
}
// Solve |relative start + u * relative displacement| = hit radius.
function sphere(a,b,old,now,r,fraction){
  const x=a.x-old.x,y=a.y-old.y,z=a.z-old.z
  const c=x*x+y*y+z*z-r*r
  if(c<=0)return 0
  const dx=b.x-a.x-(now.x-old.x)*fraction
  const dy=b.y-a.y-(now.y-old.y)*fraction
  const dz=b.z-a.z-(now.z-old.z)*fraction
  const dot=x*dx+y*dy+z*dz
  if(dot>=0)return Infinity
  const disc=dot*dot-(dx*dx+dy*dy+dz*dz)*c
  return disc<0?Infinity:c/(-dot+Math.sqrt(disc))
}
function trace(g,a,b,enemy=false,f=0){
  let u=cast(a,b,g.boxes),victim=null
  if(u===1&&!blocked(a,b,g.boxes))u=Infinity
  if(enemy){
    const p=g.player
    const t=sphere(a,b,p.prev.clone().add(up),p.position.clone().add(up),1.65,f)
    if(t<=1&&t<u){victim=p;u=t}
  }else{
    for(const e of g.enemies){
      if(!e.alive)continue
      const t=sphere(a,b,f?e.prev:e.position,e.position,e.radius,f)
      if(t<=1&&t<u){victim=e;u=t}
    }
  }
  return {victim,contact:u<=1,end:a.clone().lerp(b,Math.min(1,u))}
}
const up=new V(0,2,0)
function freeAim(g){
  const a=g.camera.position
  const ray=g.camera.getWorldDirection(new V())
  const point=trace(g,a,a.clone().addScaledVector(ray,220)).end
  const delta=point.sub(g.muzzle)
  return delta.dot(ray)>0?delta.normalize():ray
}
function impact(g,h,damage,enemy,source){
  if(!h.contact)return
  const e=h.victim
  if(e){
    e.hp=Math.max(0,e.hp-damage)
    if(enemy)g.hurt(source)
    else {
      g.hitAt=g.time
      if(e.hp===0){
        e.alive=false;e.velocity.set(0,0,0);e.hasLineOfSight=e.alert=false
        g.fx('kill',e.position)
        if(e.barrierId)g.openGate(e.barrierId)
      }
    }
  }
  g.fx(e?'hit':'spark',h.end)
}
export function shoot(g){
  const {time,player:p,muzzle:m}=g,k=p.weapon,w=W[k]
  if(g.next[k]>time+1e-9)return
  acquire(g)
  const c=g.control,d=g.direction
  if(k==='missile'&&!c.targetId)return g.notice('ロックが必要です')
  if(k==='beam'){
    if(!spend(p,w.cost,time))return g.notice('EN 不足')
  }else{
    if(!p.ammo[k])return g.notice('弾切れ')
    p.ammo[k]--
  }
  g.next[k]=time+w.interval
  const velocity=w.speed?d.clone().multiplyScalar(w.speed):null
  g.history.push({id:++g.serial,firedAtSeconds:time,weapon:k,targetId:c.targetId,solutionStatus:c.status,
    muzzlePosition:arr(m),targetPositionAtFire:c.targetPosition,targetVelocityAtFire:c.targetVelocity,
    launchDirection:arr(d),initialVelocity:arr(velocity),accelerationAtFire:[0,w.gravity?-w.gravity:0,0],
    predictedFlightSeconds:c.predictedFlightSeconds,predictedInterceptPosition:c.predictedInterceptPosition})
  if(g.history.length>32)g.history.shift()
  const body=p.position.clone().add(up)
  if(blocked(body,m,g.boxes)){
    g.fx('spark',body.lerp(m,cast(body,m,g.boxes)))
    return
  }
  if(k==='beam'){
    const h=trace(g,m,m.clone().addScaledVector(d,w.range))
    g.fx('beam',m,h.end)
    impact(g,h,w.damage,false)
    if(h.victim&&!h.victim.alive)acquire(g)
  }else{
    const b={position:m.clone(),velocity,weapon:k,damage:w.damage,life:w.life}
    if(k==='missile')Object.assign(b,{target:g.target,seen:g.target.position.clone(),speed:g.target.velocity.clone()})
    g.bullets.push(b)
  }
}
function guide(b,boxes,dt){
  if(!b.target.alive)return
  const m=b.position,v=b.velocity
  if(!blocked(m,b.target.position,boxes)){
    b.seen.copy(b.target.position)
    b.speed.copy(b.target.velocity)
  }else b.seen.addScaledVector(b.speed,dt)
  const {d}=solve(m,b.seen,b.speed,'missile',b.life)
  const angle=v.angleTo(d),cap=W.missile.turn*dt
  if(angle<=cap)v.copy(d)
  else{
    const axis=v.clone().cross(d)
    if(axis.lengthSq()<1e-18)axis.set(1,0,0).cross(v)
    if(axis.lengthSq()<1e-18)axis.set(0,1,0)
    v.applyAxisAngle(axis.normalize(),cap)
  }
  v.setLength(W.missile.speed)
}
export function advanceBullets(g,dt){
  let active=0
  for(const b of g.bullets){
    const step=Math.min(dt,b.life),a=b.position,v=b.velocity
    const end=a.clone().addScaledVector(v,step)
    if(b.weapon==='machinegun'){
      end.y-=W.machinegun.gravity*step*step/2
      v.y-=W.machinegun.gravity*step
    }
    const h=trace(g,a,end,b.enemy,step/dt)
    b.life-=step
    if(h.contact){impact(g,h,b.damage,b.enemy,b.source??a);continue}
    if(b.life<1e-10)continue
    a.copy(end)
    if(b.target)guide(b,g.boxes,step)
    g.bullets[active++]=b
  }
  g.bullets.length=active
}
