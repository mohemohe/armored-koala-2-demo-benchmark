import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {createStage} from '../src/stage.js'
import {blocked} from '../src/collision.js'
import {DT,fcs,generator,legs,stats} from '../src/config.js'
import {pilot,beginMove,integrate} from '../src/motion.js'

const stage=createStage(),{sectors,spawns,boxes}=stage
const open=boxes.filter(b=>!b.barrierId)

test('Consecutive physical thresholds bound every route, doors are sealed at spawn',t=>{
  const controls=spawns.filter(e=>e.barrierId)
  assert.deepEqual(controls.map(e=>e.barrierId),['B01','B02','B03','B04','B05','B06'])
  assert.equal(sectors.length,18)
  assert.equal(spawns.filter(e=>e.kind==='turret').length,15)
  assert.equal(spawns.filter(e=>e.kind==='guard').length,30)
  let lower=0,rises=0
  let prev={x:0,n:0,width:0,edge:'N'}
  for(const [i,room] of sectors.entries()){
    const {exit,entry,w,e,s,n}=room
    if(i)assert.ok(entry.position.equals(prev.position))
    for(let k=0;k<i;k++){
      const other=sectors[k]
      assert.ok(other.e<=w||other.w>=e||other.n<=s||other.s>=n)
    }
    const offset=(gate,axis)=>((gate.edge==='E')===(axis==='n'))?gate.width/2:0
    const gap=axis=>Math.max(0,Math.abs(prev[axis]-exit[axis])-offset(prev,axis)-offset(exit,axis))
    lower+=Math.hypot(gap('x'),gap('n'))
    const from=exit.position.clone(),to=exit.position.clone()
    const axis=exit.edge==='E'?'x':'z'
    from[axis]-=3;to[axis]+=3
    assert.equal(blocked(from,to,boxes),!!exit.barrierId)
    assert.ok(!blocked(from,to,open))
    if(exit.bottom>room.floor){
      rises++
      assert.ok(exit.bottom-room.floor>=6&&exit.bottom-room.floor<=16)
      assert.ok(blocked(from.setY(room.floor+3),to.setY(room.floor+3),open))
    }
    prev=exit
  }
  assert.equal(rises,6)
  assert.ok(lower>1500)
  assert.ok(!stage.exit(new Vector3(prev.x+7.99,prev.bottom,-prev.n)))
  assert.ok(stage.exit(new Vector3(prev.x+8,prev.bottom,-prev.n)))
  t.diagnostic('Whole-aperture lower bound including extraction pad: '+(lower+8).toFixed(4)+' m')
})

// Exercise the actual controls and swept hull with all shutters in their
// open configuration. This isolates route clearance and EN, not combat.
function drive(loadout,alternate=false){
  const p=pilot(stats(loadout)),visits=new Set()
  let frame=0,length=0,consumed=0,peak=0,flights=0
  const step=(yaw=0,move=false,space=false)=>{
    const i={press:k=>k==='Space'&&space&&p.hold===0,
      down:k=>k==='Space'?space:k==='KeyW'&&move}
    const en=p.en
    beginMove(p,i,yaw,frame*DT)
    integrate(p,i,frame*DT,open)
    frame++
    consumed+=Math.max(0,en-p.en)
    length+=p.position.distanceTo(p.prev)
    visits.add(stage.sectorAt(p.position)?.id)
    assert.ok(p.en>=0)
  }
  function approach(target,rise=false){
    const limit=frame+1800
    for(;;){
      const dx=target.x-p.position.x,dz=target.z-p.position.z
      if(Math.hypot(dx,dz)<.68)break
      if(frame>limit)throw Error('Blocked at '+p.position.toArray()+' approaching '+target.toArray())
      step(Math.atan2(-dx,-dz),true,rise&&p.position.y<target.y)
    }
    for(let k=0;k<40;k++)step()
  }
  for(const r of sectors){
    for(const q of alternate&&r.fork?r.fork:r.path)approach(q)
    const {exit}=r
    const normal={E:new Vector3(1,0,0),N:new Vector3(0,0,-1),S:new Vector3(0,0,1)}[exit.edge]
    const rise=r.floor<exit.bottom
    if(rise){
      approach(exit.position.clone().addScaledVector(normal,-6))
      assert.equal(p.position.y,r.floor)
      assert.ok(p.grounded)
      flights++
    }
    consumed=0
    approach(exit.position.clone().addScaledVector(normal,r===sectors.at(-1)?10:6).setY(exit.bottom+.45),rise)
    peak=Math.max(peak,consumed)
    if(rise){
      while(!p.grounded&&frame<60000)step()
      assert.equal(p.position.y,exit.bottom)
      assert.ok(consumed>0&&consumed<90)
    }
  }
  assert.ok(stage.exit(p.position))
  assert.equal(visits.size,18)
  assert.equal(flights,6)
  return {length,peak}
}

test('All 18 loadouts traverse all 18 sectors with 6 powered ascents and landings',t=>{
  let max=0
  for(const f of Object.keys(fcs))for(const g of Object.keys(generator))for(const l of Object.keys(legs)){
    const {peak}=drive({fcs:f,generator:g,legs:l})
    max=Math.max(peak,max)
  }
  t.diagnostic('Most EN spent on one lift: '+max.toFixed(6))
})
test('Four alternative branches rejoin and reach the exit',t=>{
  assert.equal(sectors.filter(s=>s.fork).length,4)
  const load={fcs:'medium',generator:'recovery',legs:'quadruped'}
  const a=drive(load),b=drive(load,true)
  t.diagnostic('Selected routes (not minimum): '+a.length.toFixed(2)+' and '+b.length.toFixed(2)+' m')
  assert.ok(b.length>a.length)
})

test('Specified Space holds from 8 m short of each lift land in all 108 cases',t=>{
  const cost={}
  let count=0,min=Infinity
  for(const room of sectors){
    const {floor,exit}=room
    const rise=exit.bottom-floor
    if(!rise)continue
    const norm={N:new Vector3(0,0,-1),S:new Vector3(0,0,1),E:new Vector3(1,0,0)}[exit.edge]
    const yaw=Math.atan2(-norm.x,-norm.z)
    const frames=Math.round(({10:1.45,12:1.7,14:1.95})[rise]/DT)
    for(const f of Object.keys(fcs))for(const g of Object.keys(generator))for(const l of Object.keys(legs)){
      const p=pilot(stats({fcs:f,generator:g,legs:l}))
      p.position.copy(exit.position).addScaledVector(norm,-8).setY(floor)
      let spent=0
      for(let k=0;k<frames+132;k++){
        const i={down:key=>key==='KeyW'||key==='Space'&&k<frames,press:key=>key==='Space'&&!k}
        beginMove(p,i,yaw,k*DT)
        integrate(p,i,k*DT,open)
        spent=Math.max(spent,p.stats.maxEn-p.en)
      }
      assert.ok(p.grounded&&p.position.y===exit.bottom,room.id)
      assert.ok(p.position.clone().sub(exit.position).dot(norm)>2)
      assert.ok(Math.abs((frames*DT-.2)*20-spent)<1e-7)
      min=Math.min(min,p.stats.maxEn-spent)
      cost[room.id]=Math.round(spent)
      count++
    }
  }
  t.diagnostic(count+' landings, costs '+JSON.stringify(cost)+', minimum reserve '+min.toFixed(5))
})

test('Bifurcations are complete loops on the same floor even with the shutters closed',t=>{
  const load={fcs:'medium',generator:'balanced',legs:'biped'}
  const report=[]
  for(const room of sectors.filter(r=>r.fork)){
    const p=pilot(stats(load))
    let frame=0,length=0
    const inside=({position,edge})=>{
      const q=position.clone().setY(room.floor)
      if(edge==='W')q.x+=4
      if(edge==='E')q.x-=4
      if(edge==='S')q.z-=4
      if(edge==='N')q.z+=4
      return q
    }
    const origin=inside(room.entry)
    p.position.copy(origin)
    for(const q of [...room.path,inside(room.exit),...room.fork.slice().reverse(),origin]){
      const start=frame
      let move=true,settle=0
      while(settle<28){
        const dx=q.x-p.position.x,dz=q.z-p.position.z
        if(Math.hypot(dx,dz)<.48)move=false
        const input={down:k=>k==='KeyW'&&move,press:()=>false}
        beginMove(p,input,Math.atan2(-dx,-dz),frame*DT)
        integrate(p,input,frame*DT,boxes)
        length+=p.position.distanceTo(p.prev)
        if(!move)settle++
        assert.ok(++frame-start<1700,room.id+' cannot reach '+q.toArray())
        assert.equal(stage.sectorAt(p.position),room)
      }
    }
    assert.ok(p.position.distanceTo(origin)<.2)
    report.push(room.id+' '+length.toFixed(2)+' m')
  }
  t.diagnostic(report.join(', '))
})

test('Every spawn has a walkable ground route to the main lane',()=>{
  let reached=0
  for(const room of sectors){
    // All lateral machine limits are integers. Grid edges are one metre,
    // and every edge must have continuous hull clearance along its length.
    const queue=[room.path[0].clone()]
    const key=p=>p.x+','+p.z
    const visited=new Set([key(queue[0])])
    for(let j=0;j<queue.length;j++){
      const p=queue[j]
      for(const [dx,dz] of [[0,1],[0,-1],[1,0],[-1,0]]){
        const q=new Vector3(p.x+dx,p.y,p.z+dz)
        if(q.x<room.w+3||q.x>room.e-3||-q.z<room.s+3||-q.z>room.n-3||
           visited.has(key(q))||blocked(p,q,room.clearance))continue
        visited.add(key(q));queue.push(q)
      }
    }
    for(const enemy of spawns.filter(e=>e.sectorId===room.id)){
      assert.ok(visited.has(key(enemy.position)),enemy.id)
      reached++
    }
  }
  assert.equal(reached,45)
})
