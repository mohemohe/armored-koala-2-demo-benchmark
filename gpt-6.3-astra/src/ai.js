import {Box3, Vector3} from 'three'
import {blocked} from './collision.js'

import {ENEMY} from './config.js'
export {ENEMY}

export function createEnemies(spawns){
  return spawns.map(({id,kind,sectorId,position,barrierId},i)=>{
    const {hp,radius}=ENEMY[kind]
    return {
      id,kind,sectorId,barrierId,isGateControl:!!barrierId,hp,radius,alive:true,
      position:position.clone(),velocity:new Vector3(),yaw:Math.PI,muzzle:position.clone(),
      alert:false,hasLineOfSight:false,shotsFired:0,lastShotAtSeconds:null,warning:0,
      burstAt:null,round:0,known:null,lastVelocity:new Vector3(),search:null,until:0,side:i%2?1:-1,waypoint:null,planAt:0
    }
  })
}

// First positive constant-velocity intercept, limited to the enemy sensor horizon.
function projectileVelocity(muzzle,center,v,speed){
  const r=center.clone().sub(muzzle)
  const a=v.lengthSq()-speed*speed,b=r.dot(v),c=r.lengthSq(),disc=b*b-a*c
  if(c<1e-16)return new Vector3(0,0,-speed)
  const denom=disc>=0 ? -b+Math.sqrt(disc) : 0
  const time=Math.min(ENEMY.lead,denom>0 ? c/denom : Math.sqrt(c)/speed)
  const lead=r.clone().addScaledVector(v,time)
  if(lead.lengthSq()<1e-16)lead.copy(r.lengthSq()?r:new Vector3(0,0,1))
  return lead.normalize().multiplyScalar(speed)
}

function remember(e,center,velocity,time){
  if(!e.known)e.known=new Vector3()
  e.known.copy(center)
  e.lastVelocity.copy(velocity)
  e.search=null
  e.until=time+ENEMY.memory
  e.alert=true
}

function senseAndFire(e,center,velocity,boxes,time,shoot){
  const cfg=ENEMY[e.kind],p=e.position,previous=e.hasLineOfSight
  let visible=false
  e.warning=0
  if(p.distanceToSquared(center)<=cfg.range*cfg.range&&!blocked(p,center,boxes)){
    const dx=center.x-p.x,dz=center.z-p.z
    if(dx||dz)e.yaw=Math.atan2(-dx,-dz)
    e.muzzle.set(-Math.sin(e.yaw),0,-Math.cos(e.yaw)).multiplyScalar(cfg.muzzle).add(p)
    visible=!blocked(p,e.muzzle,boxes)&&!blocked(e.muzzle,center,boxes)
  }
  e.hasLineOfSight=visible
  if(visible){
    remember(e,center,velocity,time)
    if(!previous){e.waypoint=null;e.planAt=0}
    if(e.burstAt===null)e.burstAt=time+cfg.first
    else if(!previous&&e.round===0)e.burstAt=Math.max(e.burstAt,time+cfg.telegraph)
  }else{
    e.alert=time+1e-9<e.until
    if(!e.alert){e.known=null;e.search=null;e.lastVelocity.setScalar(0)}
    if(previous){e.waypoint=null;e.planAt=0}
  }

  // Preserve the schedule through cover. Individual rounds of a burst
  // already in progress expire at their own deadlines even in cover.
  if(e.round>0||visible){
    const due=e.burstAt+cfg.interval*e.round
    if(time+1e-9>=due){
      if(visible){
        const v=projectileVelocity(e.muzzle,center,velocity,cfg.speed)
        shoot(e,e.muzzle.clone(),v,cfg.damage,cfg.life)
        e.lastShotAtSeconds=time
        e.shotsFired++
      }
      if(++e.round===cfg.count){
        e.round=0
        e.burstAt+=cfg.period
      }
    }else if(e.round===0&&time+1e-9>=due-cfg.telegraph){
      e.warning=.25+.75*(1-(due-time)/cfg.telegraph)
    }
  }
  return visible&&!previous
}

// Walkable surfaces are unions of floor slabs. Navigation tests the guard's
// whole clearance against the equipment on its own level.
const surfaces=new WeakMap()
function floorMap(boxes,y){
  let levels=surfaces.get(boxes)
  if(!levels){levels=new Map();surfaces.set(boxes,levels)}
  if(levels.has(y))return levels.get(y)
  const floors=[],walls=[]
  for(const box of boxes){
    if(box.kind==='floor'&&box.max.y===y-2)floors.push(box)
    if(box.max.y<=y-2||box.min.y>=y+2)continue
    const r=ENEMY.guard.radius
    walls.push(box.clone().expandByVector(new Vector3(r,2,r)))
  }
  const level={floors,walls}
  levels.set(y,level)
  return level
}
const supports=(b,p)=>p.x>=b.min.x&&p.x<=b.max.x&&p.z>=b.min.z&&p.z<=b.max.z
function walkable(a,b,{floors,walls}){
  if(blocked(a,b,walls))return false
  if(floors.length===0)return true
  // Follow the segment from slab to slab, refusing to step off an upper level.
  const d=b.clone().sub(a),p=a.clone()
  let start=0
  for(let i=0;i<=floors.length;i++){
    let end=-1
    for(const slab of floors){
      if(!supports(slab,p))continue
      if(supports(slab,b))return true
      const tx=d.x ? ((d.x>0?slab.max.x:slab.min.x)-a.x)/d.x : Infinity
      const tz=d.z ? ((d.z>0?slab.max.z:slab.min.z)-a.z)/d.z : Infinity
      end=Math.max(end,Math.min(tx,tz))
    }
    if(end<start)return false
    start=end+1e-7
    p.copy(a).addScaledVector(d,start)
  }
  return false
}

// A* on the local visibility graph of inflated obstacle corners. Path lengths
// include bends around cover for both pursuit and radio communication.
function path(start,target,map,budget=Infinity){
  const goal=target.clone().setY(start.y)
  const direct=start.distanceTo(goal)
  if(direct>budget)return null
  if(walkable(start,goal,map))return goal
  const limit=Math.min(budget,direct+75)
  const nodes=[],first={p:start,g:0,f:direct,next:null}
  for(const {min,max} of map.walls){
    for(const x of [min.x-.05,max.x+.05])for(const z of [min.z-.05,max.z+.05]){
      const p=new Vector3(x,start.y,z)
      const h=p.distanceTo(goal)
      if(h+p.distanceTo(start)>limit||!walkable(p,p,map))continue
      nodes.push({p,h,g:Infinity,f:Infinity})
    }
  }
  nodes.push({p:goal,h:0,g:Infinity,f:Infinity})
  let node=first,best=first,closest=direct
  while(node){
    if(node.p===goal)return node.next
    node.closed=true
    let next=null,lowest=Infinity
    for(const n of nodes){
      if(n.closed)continue
      const g=node.g+node.p.distanceTo(n.p)
      if(g<n.g&&g+n.h<=limit&&walkable(node.p,n.p,map)){
        n.g=g;n.f=g+n.h;n.next=node.next||n.p
        if(n.h<closest){closest=n.h;best=n}
      }
      if(n.f<lowest){lowest=n.f;next=n}
    }
    node=next
  }
  // Pursue a player on an inaccessible platform up to a reachable vantage point.
  return Number.isFinite(budget)?null:best.next
}

function relay(sender,enemies,boxes,time){
  for(const e of enemies){
    if(e===sender||!e.alive||e.kind!=='guard'||e.hasLineOfSight)continue
    const a=sender.position,b=e.position
    if(a.distanceToSquared(b)>ENEMY.radio**2)continue
    const connected=a.y===b.y ? path(a,b,floorMap(boxes,a.y),ENEMY.radio) : !blocked(a,b,boxes)
    if(connected){
      remember(e,sender.known,sender.lastVelocity,time)
      e.waypoint=null;e.planAt=0
    }
  }
}

// Mobile neighbors affect navigation only, never vision or projectile traces.
function around(e,enemies,level){
  let walls=level.walls
  for(const other of enemies){
    if(!other.alive||other===e||Math.abs(other.position.y-e.position.y)>=4)continue
    const p=other.position,r=e.radius+other.radius
    if(Math.abs(p.x-e.position.x)>16||Math.abs(p.z-e.position.z)>16)continue
    if(walls===level.walls)walls=walls.slice()
    const b=new Box3().setFromCenterAndSize(p,new Vector3(2*r,8,2*r))
    if(!b.containsPoint(e.position))walls.push(b)
  }
  return {floors:level.floors,walls}
}

// Search past the last sighting instead of turning in place on arrival.
// Choose probes using only the remembered direction and the floor geometry.
function sweep(e,map){
  const p=e.position
  const direction=e.lastVelocity.clone().setY(0).normalize()
  if(!direction.lengthSq())direction.set(-Math.sin(e.yaw),0,-Math.cos(e.yaw))
  for(const turn of [0,1,-1,2,-2,3,-3,4]){
    const angle=e.side*turn*Math.PI/4
    const x=direction.x*Math.cos(angle)+direction.z*Math.sin(angle)
    const z=direction.z*Math.cos(angle)-direction.x*Math.sin(angle)
    for(const step of [9,4]){
      const point=new Vector3(p.x+step*x,p.y,p.z+step*z)
      if(walkable(p,point,map)&&Math.hypot(point.x-e.known.x,point.z-e.known.z)<18)return point
    }
  }
  return null
}

function move(e,enemies,boxes,time,dt){
  e.velocity.setScalar(0)
  if(!e.alert||e.kind!=='guard'||dt<=0)return
  const p=e.position,map=around(e,enemies,floorMap(boxes,p.y))
  const destination=e.search||e.known
  if(!e.hasLineOfSight&&Math.hypot(destination.x-p.x,destination.z-p.z)<1.5){
    e.search=sweep(e,map)
    e.waypoint=null
    e.planAt=0
  }
  const goal=e.search||e.known,distance=p.distanceTo(goal)
  const dir=goal.clone().sub(p).setY(0).normalize()
  if(!dir.lengthSq())dir.set(1,0,0)
  const tangent=new Vector3(dir.z*e.side,0,-dir.x*e.side)
  const attempt=(heading,speed)=>{
    const step=heading.clone().multiplyScalar(speed*dt)
    const end=p.clone().add(step)
    if(!walkable(p,end,map))return false
    e.velocity.copy(step).divideScalar(dt)
    if(!e.hasLineOfSight)e.yaw=Math.atan2(-heading.x,-heading.z)
    p.copy(end)
    return true
  }
  const strafe=()=>{
    if(attempt(tangent,ENEMY.strafe))return true
    e.side*=-1
    return attempt(tangent.negate(),ENEMY.strafe)
  }
  if(e.hasLineOfSight){
    if(distance<ENEMY.near&&attempt(dir.clone().negate(),ENEMY.approach))return
    if(distance<=ENEMY.far&&strafe())return
    if(distance<ENEMY.mid&&attempt(dir.clone().negate(),ENEMY.approach))return
    if(distance>ENEMY.far&&walkable(p,goal.clone().setY(p.y),map)&&attempt(dir,ENEMY.approach))return
  }
  if(distance>1){
    if(time>=e.planAt||e.waypoint&&p.distanceToSquared(e.waypoint)<.0045){
      e.waypoint=path(p,goal,map)
      e.planAt=time+.35
      // A player can hug cover more closely than the wider sentry. Search
      // laterally if the nearest reachable corner has already been reached.
      if(!e.hasLineOfSight&&(!e.waypoint||p.distanceToSquared(e.waypoint)<.0045)){
        e.waypoint=e.search=sweep(e,map)
      }
    }
    if(e.waypoint&&attempt(e.waypoint.clone().sub(p).normalize(),ENEMY.approach))return
    e.waypoint=null
    if(attempt(dir,ENEMY.approach))return
  }
  strafe()
}

export function enemyTick(enemies,player,boxes,time,dt,shoot){
  const center=player.position.clone()
  center.y+=2
  const acquired=[]
  for(const e of enemies){
    if(!e.alive)continue
    if(senseAndFire(e,center,player.velocity,boxes,time,shoot)&&e.kind==='guard')acquired.push(e)
  }
  for(const e of acquired)relay(e,enemies,boxes,time)
  for(const e of enemies)if(e.alive)move(e,enemies,boxes,time,dt)
}

