import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3 as V,PerspectiveCamera,Box3} from 'three'
import {DT,defaultLoadout,stats} from '../src/config.js'
import {pilot} from '../src/motion.js'
import {advanceBullets,acquire,shoot,solve} from '../src/combat.js'
const cases=[...[20,60,100,120].map(z=>[0,0,z,0,0,0]),
 [0,0,100,8,0,0],[0,0,100,-8,0,0],[0,0,100,0,0,8],[0,0,100,0,0,-8],
 [0,16,100,6,0,0],[0,-16,100,-6,0,0],[0,0,100,6,3,0],[0,0,100,6,-3,0],[0,0,120,6,3,4]]
function setup(weapon,id,self=0){
 const data=cases[id-1],m=new V(0,20,0),p=m.clone().add(new V(...data))
 const camera=new PerspectiveCamera(60,16/9,.1,400)
 camera.position.set(0,22,-10);camera.lookAt(p);camera.updateMatrixWorld()
 const e={id:'T',hp:200,alive:true,position:p,prev:p.clone(),velocity:new V(...data.slice(3)),radius:.5}
 const player=pilot(stats(defaultLoadout))
 player.position.copy(m).sub(new V(1.25,2.1,-1.25))
 player.velocity.set(self,self===16?8:0,0)
 player.weapon=weapon
 const g={muzzle:m,player,camera,width:1280,height:720,radius:144,boxes:[],time:0,enemies:[e],notice:()=>{},fx:()=>{},bullets:[],next:{},history:[],serial:0}
 for(let i=0;i<=96;i++){g.time=i*DT;acquire(g)}
 assert.equal(g.lock.state,'locked')
 return g
}
function fly(g){
 const e=g.enemies[0]
 while(g.bullets.length){
   const v=g.bullets[0].velocity.clone()
   e.prev.copy(e.position);e.position.addScaledVector(e.velocity,DT)
   g.player.position.addScaledVector(g.player.velocity,DT)
   advanceBullets(g,DT)
   if(g.player.weapon==='missile'&&g.bullets.length){
     assert(v.angleTo(g.bullets[0].velocity)<=DT*2*Math.PI/3+1e-8)
     assert(Math.abs(g.bullets[0].velocity.length()-45)<1e-8)
   }
 }
 return e.hp<200
}
for(const weapon of ['machinegun','beam','missile']){
 test(weapon+' FCS',()=>{
  for(const id of (weapon==='missile'?[5,6,7]:cases.map((_,i)=>i+1))){
   for(const self of (id===5?[0,22,16,80]:[0])){
    let hit=0,max=0,time
    for(let i=0;i<20;i++){
     const g=setup(weapon,id,self)
     shoot(g)
     const c=g.control
     assert.equal(c.status,'solved');time=c.predictedFlightSeconds
     if(weapon!=='beam'){
       const v=g.bullets[0].velocity
       assert(Math.abs(v.length()-(weapon==='missile'?45:100))<.001)
       const impact=g.muzzle.clone().addScaledVector(v,time)
       if(weapon==='machinegun')impact.y-=9*time*time
       const e=g.enemies[0]
       max=Math.max(max,impact.distanceTo(e.position.clone().addScaledVector(e.velocity,time)))
     }
     if(fly(g))hit++
    }
    console.log(weapon,id,self,time,hit,max)
    assert(max<=.01);assert.equal(hit,20)
   }
  }
 })
}
test('course change, cover, lock invalidation, tangential root and lifetime',()=>{
 const g=setup('machinegun',5)
 shoot(g);g.enemies[0].velocity.x=-8
 assert(!fly(g))
 const h=setup('machinegun',3)
 h.boxes=[new Box3(new V(-1,21,48),new V(1,24,52))]
 shoot(h);assert(!fly(h))
 h.boxes[0].min.y=17
 h.player.weapon='missile'
 shoot(h);assert.equal(h.lock.state,'none');assert.equal(h.history.length,1)
 assert.equal(solve(new V(),new V(0,-36,200),new V(),'machinegun').t,2)
 assert.equal(solve(new V(),new V(0,0,45),new V(45,0,-45),'missile').t,1)
 assert.equal(solve(new V(),new V(0,0,45),new V(0,0,45),'missile').t,null)
})
