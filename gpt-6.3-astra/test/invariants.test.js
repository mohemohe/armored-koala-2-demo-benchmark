import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Vector3 as V} from 'three'
import {beginMove,integrate,movement} from '../src/motion.js'
import {advanceBullets,shoot} from '../src/combat.js'
import {Game} from '../src/game.js'
import {DT,defaultLoadout,weapons} from '../src/config.js'
const input=(keys=[],edges=[])=>({down:k=>keys.includes(k),press:k=>edges.includes(k)})
const floor=y=>new Box3(new V(-500,y-1,-500),new V(500,y,500))
const near=(actual,expected,tol=1e-8)=>assert(Math.abs(actual-expected)<tol,actual+' vs '+expected)
function arena(y=0){
 const stage={sectors:[],spawns:[],boxes:[floor(y)],sectorAt:()=>null,exit:()=>false}
 const g=new Game(stage,defaultLoadout,20260908,1280,720)
 g.state='playing';g.player.position.y=y
 return g
}

test('wall strips normal velocity even during boost, no repeated impulse',()=>{
 const g=arena()
 g.boxes.push(new Box3(new V(-9,0,-4.01),new V(9,6,-4)))
 g.tick(input([],['KeyQ']))
 for(let i=0;i<10;i++)g.tick(input())
 near(g.player.position.z,-2.75);near(g.player.velocity.z,0)
 g.boxes.pop()
 g.tick(input())
 near(g.player.position.z,-2.75)
})
test('Glide direction survives yaw, reverse input decelerates, braking and QB cooldown',()=>{
 const g=arena()
 g.tick(input([],['ShiftLeft']))
 g.yaw=Math.PI
 for(let i=0;i<45;i++)g.tick(input())
 near(g.player.velocity.z,-22)
 g.tick(input(['KeyW']))
 near(g.player.velocity.z,-22+58*DT/.6)
 g.tick(input(['ControlLeft'],['KeyQ']))
 assert.equal(g.player.count,0)
 assert.equal(g.player.glide,false)
 assert(g.player.velocity.z<0)
 g.tick(input([],['KeyQ']))
 for(let i=0;i<17;i++)g.tick(input(['ControlLeft'],['ShiftLeft']))
 near(g.player.velocity.z,80)
 assert(g.player.glide)
 g.tick(input([],['KeyQ']))
 for(let i=0;i<140;i++)g.tick(input())
 assert.equal(g.player.count,1)
})
test('Shared budget and real shot rejection, paused flight, no midair regen',()=>{
 for(const en of [36,43,44,44.1,45]){
  const g=arena(),p=g.player
  for(let i=0;i<24;i++)g.tick(input(['Space'],i?[]:['Space']))
  p.en=en
  g.tick({...input(['Space','Fire'],['KeyQ']),weapon:'beam'})
  const remainder=en-36-(en>=44?8:0),lift=Math.min(remainder/20,DT)
  assert.equal(p.count,1);assert.equal(g.serial,en>=44?1:0)
  near(p.en,remainder-20*lift)
  const dy=lift>0?8*DT-9*(DT-lift)**2:6.4*DT-9*DT*DT
  near(p.position.y,1.64+dy)
  const old=p.en
  g.state='paused';g.tick(input(['Space']));near(p.en,old)
  g.state='playing'
  for(let j=0;j<96;j++)g.tick(input())
  assert(!p.grounded);near(p.en,old)
 }
})
test('No-solution MG and missile retain lock and use direct aim. Blocked muzzle rejects lock',()=>{
 const g=arena()
 const e={id:'test',position:new V(1.25,2.1,-101.25),radius:.5,velocity:new V(0,0,-111),alive:true,hp:200}
 g.enemies.push(e);g.aim();g.time=1;g.aim()
 for(const key of ['machinegun','missile']){
   g.player.weapon=key
   shoot(g)
   assert.equal(g.lock.state,'locked')
   assert.equal(g.control.status,'no_solution')
   assert.deepEqual(g.control.launchDirection,[0,0,-1])
   assert.equal(g.control.predictedFlightSeconds,null)
   assert.equal(g.player.ammo[key],weapons[key].ammo-1)
 }
 g.time+=1
 g.boxes.push(new Box3(new V(.9,0,-3),new V(1.7,2.5,-2.99)))
 shoot(g)
 assert.equal(g.lock.state,'none');assert.equal(g.serial,2)
})
test('Relative continuous collision and lifetime end, not endpoint sampling',()=>{
 const g=arena()
 const e={id:'crossing',prev:new V(0,2,-2),position:new V(0,2,2),alive:true,hp:120,radius:.03}
 g.enemies.push(e)
 g.bullets=[{position:new V(-.375,2,0),velocity:new V(90,0,0),life:DT*.55,damage:12}]
 advanceBullets(g,DT)
 assert.equal(e.hp,108)
 assert(!g.bullets.length)
})
test('A05 with muzzle at (0,20,0) placed by glide, flight and boost physics',t=>{
 const cases=['glide','flying','quickboost']
 for(const type of cases){
  for(const weapon of Object.keys(weapons)){
   let hits=0,max=0
   for(let i=0;i<20;i++){
     const y=17.9-(type==='flying'?1.64+8*.3:0)
     const g=arena(y),p=g.player
     p.weapon=weapon;g.yaw=-Math.PI
     const n=type==='quickboost'?6:60
     const speed=type==='quickboost'?80:type==='glide'?22:16
     // Glide ramps at 58/.60, air movement at 120. Start on the
     // corresponding side of the origin so the real muzzle crosses m.
     const ramp=type==='quickboost'?0:type==='glide'?22*.6/58:16/120
     p.position.set(1.25-speed*(n*DT-ramp/2),y,-1.25)
     const e={id:'A05',alive:true,position:new V(0,20,100),velocity:new V(8,0,0),radius:.5,hp:200}
     g.enemies.push(e)
     const key={quickboost:'KeyQ',glide:'ShiftLeft',flying:'Space'}[type]
     for(let j=-100;j<n;j++){
       g.time=(j+100)*DT
       g.aim()
       if(j<0)continue
       const keys=input(['KeyA',key],j===0?[key]:[])
       beginMove(p,keys,g.yaw,g.time);integrate(p,keys,g.time,g.boxes)
     }
     g.time+=DT;g.aim()
     assert(g.muzzle.distanceTo(new V(0,20,0))<1e-8)
     near(p.velocity.x,speed)
     assert.equal(type==='flying'?movement(p,g.time).verticalMode:movement(p,g.time).horizontalMode,type)
     shoot(g)
     assert.equal(g.control.status,'solved')
     max=Math.max(max,g.control.residualMeters)
     while(g.bullets.length){
       e.prev=e.position.clone();e.position.addScaledVector(e.velocity,DT)
       advanceBullets(g,DT)
     }
     if(e.hp===200-weapons[weapon].damage)hits++
   }
   t.diagnostic(type+' '+weapon+' '+hits+'/20 max residual '+max)
   assert.equal(hits,20)
  }
 }
})

test('Identical 120 Hz state at 30, 60 and 120 Hz presentation boundaries',()=>{
 function simulate(fps){
  const g=arena()
  for(let frame=0;frame<fps*3;frame++){
   for(let j=0;j<120/fps;j++){
    const t=g.time,edges=g.frames===0?['KeyQ']:g.frames===120?['Space']:[]
    const keys=t<1?[]:t<2?['Space','Fire']:['ControlLeft']
    g.tick({...input(keys,edges),weapon:'beam'})
   }
  }
  return g.snapshot()
 }
 const at30=simulate(30)
 assert.deepEqual(at30,simulate(60))
 assert.deepEqual(at30,simulate(120))
 assert.equal(at30.recentPlayerShots.length,4)
 near(at30.player.en,120-36+15*.25-4*8-20*.8)
})

test('Missile keeps dead reckoning behind cover, limited turn on reacquisition, then coasts on target death',()=>{
 const g=arena()
 const e={id:'A',position:new V(1.25,2.1,-91.25),radius:.5,velocity:new V(6,0,0),alive:true,hp:200}
 e.prev=e.position.clone()
 g.enemies.push(e);g.aim();g.time=1
 g.player.weapon='missile'
 shoot(g)
 const b=g.bullets[0]
 const first=b.velocity.clone()
 g.boxes.push(new Box3(new V(-40,0,-35),new V(40,10,-34)))
 e.velocity.set(-9,4,0)
 function tick(){
  e.prev.copy(e.position);e.position.addScaledVector(e.velocity,DT)
  advanceBullets(g,DT)
 }
 for(let i=0;i<30;i++)tick()
 near(b.seen.x,1.25+6*.25)
 near(b.speed.x,6)
 assert(first.distanceTo(b.velocity)<1e-8)
 g.boxes.pop();tick()
 assert(b.seen.equals(e.position))
 near(b.velocity.angleTo(first),weapons.missile.turn*DT)
 e.alive=false
 const last=b.velocity.clone()
 for(let i=0;i<20;i++)tick()
 assert(b.velocity.equals(last))
 near(b.velocity.length(),45)
})
