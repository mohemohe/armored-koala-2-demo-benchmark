import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3, Box3} from 'three'
import {ENEMY,createEnemies,enemyTick} from '../src/ai.js'
import {DT} from '../src/config.js'

const unit=(x,z,kind='guard')=>({id:[x,z].join(','),position:new Vector3(x,2,z),kind})
const wall=(x,z,X,Z)=>new Box3(new Vector3(x,0,z),new Vector3(X,6,Z))
const player=(x,z)=>({position:new Vector3(x,0,z),velocity:new Vector3()})

function world(spawns,p=player(0,0),boxes=[]){
  const enemies=createEnemies(spawns),shots=[],warnings=[]
  let frame=0
  function tick(){
    const t=frame++*DT
    enemyTick(enemies,p,boxes,t,DT,(e,m,v,damage,life)=>{
      shots.push({id:e.id,t,m,v,damage,life})
    })
    for(const e of enemies)if(e.warning>0)warnings.push({id:e.id,t})
  }
  return {enemies,p,shots,warnings,tick,upTo(t){while(frame*DT<=t+1e-9)tick()}}
}

test('Independent bursts, telegraphs and timing over multiple periods',()=>{
  const w=world([unit(40,0),unit(-40,0),unit(0,-40,'turret')])
  w.upTo(4.8)
  for(const e of w.enemies){
    const shots=w.shots.filter(s=>s.id===e.id)
    const spec=ENEMY[e.kind]
    const warnings=w.warnings.filter(s=>s.id===e.id)
    assert.equal(shots.length,e.kind==='guard'?12:6)
    assert.equal(shots.length,e.shotsFired)
    assert.equal(shots.at(-1).t,e.lastShotAtSeconds)
    shots.forEach(({v,m,t,damage,life},i)=>{
      const start=spec.first+Math.floor(i/spec.count)*spec.period
      const target=start+(i%spec.count)*spec.interval
      assert.ok(t+1e-9>=target&&t-target<DT)
      if(!(i%spec.count))assert.ok(warnings.some(w=>Math.abs(w.t-(start-spec.telegraph))<1e-8))
      assert.equal(life,spec.life)
      assert.equal(damage,spec.damage)
      assert.ok(Math.abs(v.length()-spec.speed)<1e-8)
      const r=new Vector3(0,2,0).sub(m)
      assert.ok(r.clone().normalize().dot(v.clone().normalize())>.999999)
    })
  }
})

test('Burst skips a covered shot. Late re-exposure pays the telegraph only',()=>{
  const w=world([unit(0,-40,'turret')],player(0,-10),[wall(-10,-3,10,3)])
  w.upTo(.9)
  w.p.position.z=10
  w.upTo(2.5)
  assert.equal(w.shots.length,1)
  w.p.position.z=-10
  w.upTo(3.5)
  assert.equal(w.shots.length,3)
  assert.ok(Math.abs(w.shots[1].t-(2.5+DT+.35))<1e-8)
  assert.ok(Math.abs(w.shots[2].t-w.shots[1].t-.25)<1e-8)
})

test('Enemy lead uses current 3D velocity and a 1.2 s horizon',()=>{
  for(const [kind,z] of [['guard',-35],['turret',-115]]){
    const w=world([unit(0,z,kind)])
    w.p.velocity.set(8,4,-1)
    w.upTo(.75)
    const {v,m}=w.shots[0]
    const goal=new Vector3(0,2,0)
    if(kind==='guard'){
      const intercept=-m.z/(v.z-w.p.velocity.z)
      assert.ok(intercept>0&&intercept<1.2)
      assert.ok(m.clone().addScaledVector(v,intercept).distanceTo(goal.addScaledVector(w.p.velocity,intercept))<1e-6)
    }else{
      const capped=goal.addScaledVector(w.p.velocity,1.2).sub(m).normalize()
      assert.ok(v.clone().normalize().distanceTo(capped)<1e-8)
    }
  }
})

test('Guard follows a sighting around cover without tracking the hidden player',()=>{
  const cover=wall(-6,-29,6,-22)
  const w=world([unit(0,-40)],player(0,0))
  w.tick()
  const [g]=w.enemies,boxes=[cover]
  w.p.position.x=2
  let cleared=false,reacquired=false
  for(let tick=1;tick<=8/DT+2;tick++){
    enemyTick(w.enemies,w.p,boxes,tick*DT,DT,()=>{})
    assert.ok(!cover.containsPoint(g.position))
    if(!reacquired&&g.hasLineOfSight)reacquired=true
    if(!reacquired)assert.equal(g.known.x,0)
    if(tick===60)assert.ok(g.position.z>-39)
    if(Math.abs(g.position.x)>6+g.radius)cleared=true
  }
  assert.equal(cleared,true)
  assert.equal(reacquired,true)
})

test('A connected guard receives a sighting. Sealed or distant guards do not. Memory expires at 8s',()=>{
  const w=world([unit(0,-40),unit(-15,-40),unit(23,-42),unit(0,-110)],player(0,0),
    [wall(-16,-26,-5,-18),wall(8,-95,10,2)])
  w.tick()
  const [spotter,ally,sealed,far]=w.enemies
  assert.ok(spotter.hasLineOfSight)
  assert.equal(ally.hasLineOfSight,false)
  assert.equal(ally.alert,true)
  assert.ok(Math.abs(ally.velocity.length()-8)<1e-9)
  assert.equal(ally.shotsFired,0)
  assert.equal(sealed.alert,false)
  assert.equal(far.alert,false)
  w.p.position.z=300
  w.upTo(7.99)
  assert.ok(spotter.alert&&ally.alert)
  w.upTo(8.1)
  assert.ok(!spotter.alert&&!ally.alert)
  assert.equal(ally.velocity.length(),0)
})

test('Guard approaches, sidesteps or retreats at the required speed',()=>{
  for(const [z,speed] of [[-65,8],[-40,6],[-12,8]]){
    const w=world([unit(0,z)])
    w.tick()
    const [g]=w.enemies
    assert.equal(g.velocity.length(),speed)
    assert.equal(Math.sign(g.velocity.z),z===-65?1:z===-12?-1:0)
  }
})

