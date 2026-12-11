import test from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Vector3} from 'three'
import {DT,stats,defaultLoadout} from '../src/config.js'
import {pilot,beginMove,integrate,movement,spend} from '../src/motion.js'
const floor=[new Box3(new Vector3(-500,-1,-500),new Vector3(500,0,500))]
function run(legs,en=120,button='KeyQ',held=false){
 const p=pilot(stats({...defaultLoadout,legs}))
 p.en=en
 for(let j=0;j<600;j++){
   const i={press:k=>j===0&&button===k,down:k=>button===k&&(j===0||held)}
   beginMove(p,i,0,j*DT)
   integrate(p,i,j*DT,floor)
   if([17,89,90,599].includes(j)){
     console.log(legs,en,button,held,(j+1)*DT,p.position.z,p.velocity.z,p.en,p.count)
     if(en>=36){
       assert.equal(p.count,1);assert(p.glide)
       if(j===89){assert(Math.abs(p.position.z+(legs==='biped'?42.6:34.08))<1e-8);assert.equal(p.en,en-36)}
       if(j===90)assert(p.en>en-36)
     }
   }
 }
 return p
}
test('tap, hold, inertia, boundary, free glide',()=>{
 run('biped');run('quadruped');run('biped',120,'KeyQ',true);run('biped',36)
 assert.equal(run('biped',35).count,0)
 const g=run('biped',0,'ShiftLeft')
 assert(g.en>0&&g.glide&&g.position.z<-100)
})
test('priority QB > beam > flight',()=>{
 for(const en of [43,44,44.1]){
  const p=pilot(stats(defaultLoadout));p.en=en;p.hold=.2
  const i={press:k=>k==='KeyQ',down:k=>k==='Space'}
  beginMove(p,i,0,1)
  assert.equal(spend(p,8,1),en>=44)
  integrate(p,i,1,floor)
  assert(Math.abs(p.en-(en===43?7-20*DT:0))<1e-8)
 }
})
