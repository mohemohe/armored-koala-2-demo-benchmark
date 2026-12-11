import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {Game} from '../src/game.js'
import {createStage} from '../src/stage.js'
import {blocked} from '../src/collision.js'
import {defaultLoadout,weapons} from '../src/config.js'

// Waypoints (east, north), optional target height for a step, optional
// controller ID for a section where the pilot looks at the turret.
const route=[
 [1,60],[12,108],[12,156,0,'B01'],[12,205,0,'B01'],[-8,227,0,'B01'],[-8,255,10,'B01'],
 [-5,278],[8,307],[5,356],[5,389],[56,390,24],
 [87,392,0,'B02'],[123,398,0,'B02'],[164,404,0,'B02'],[190,411,0,'B02'],
 [237,407],[287,408],[348,408],[362,380],[362,350],
 [333,340],[331,301],[329,262,0,'B03'],[349,260,0,'B03'],[333,243,12,'B03'],
 [318,222],[318,176],[344,164],[344,129],[345,94],[394,94,24],
 [426,94],[427,120,0,'B04'],[472,124,0,'B04'],[520,117,0,'B04'],
 [553,119],[602,114],[628,114],[696,114],[696,171],
 [675,194],[675,238],[673,270,0,'B05'],[681,303,16,'B05'],
 [667,331],[666,377,28],[665,425],[734,429],
 [776,429],[779,449,0,'B06'],[819,450,0,'B06'],[866,452,0,'B06'],
 [903,447],[954,439],[1015,439]
]
const movement=['W','WA','A','AS','S','SD','D','DW']
const newSortie=(stage,loadout)=>new Game(stage,loadout,20260908,1280,720)
function run(loadout,amplitude,stopAtGate=false){
  const g=newSortie(createStage(),loadout)
  g.state='playing'
  const p=g.player
  let prior=new Set(),distance=0
  const shots={machinegun:0,beam:0,missile:0}
  const unlocks=[]
  // The death/escape race stops just past the gate and leaves the last
  // guard alive to fire from behind as the pilot approaches extraction.
  const waypoints=stopAtGate?[...route.slice(0,-1),[1001,439]]:route
  for(const [x,n,h=0,barrier] of waypoints){
    if(g.state!=='playing')break
    const control=g.enemies.find(e=>e.barrierId===barrier)
    const t0=g.time
    const point=new Vector3(x,0,-n)
    while(g.state==='playing'&&g.time-t0<12){
      const delta=point.clone().sub(p.position).setY(0)
      const dist=delta.length()
      if(dist<4)break
      const keys=new Set()
      // Alternate left and right, moving straight when reaching a waypoint.
      const weave=amplitude*Math.sign(Math.sin(g.time*7))
      const heading=Math.atan2(-delta.x,-delta.z)+weave*Math.min(1,dist/10)
      g.yaw=heading
      g.pitch=-.06
      let weapon='beam'
      const view=p.position.clone().add(new Vector3(0,2,0))
      const targets=g.enemies.filter(e=>e.alive&&!(stopAtGate&&e.id==='G30')&&e.position.distanceTo(view)<108&&
        (e===control||(!e.isGateControl&&e.position.clone().sub(view).dot(delta)>0))&&
        !blocked(view,e.position,g.boxes)).sort((a,b)=>a.position.distanceTo(view)-b.position.distanceTo(view))
      const target=targets.includes(control)?control:targets[0]
      if(target){
        const {x:dx,y:dy,z:dz}=target.position.clone().sub(p.position)
        const d=Math.hypot(dx,dz)
        if(d>3&&d<114){
          // Aim at the current target from the right shoulder. Only the
          // actual FCS can apply lead and compensate for projectile drop.
          g.yaw=Math.atan2(-dx,-dz)+Math.asin(2.25/d)
          g.pitch=Math.atan2(dy-3.45,d)-Math.asin(1.25/d)
          if(p.en<42&&!target.isGateControl)weapon='machinegun'
          if(p.en<39&&target.isGateControl)weapon='missile'
          if(weapon!=='missile'||g.bullets.filter(b=>b.target===target).length*weapons.missile.damage<target.hp)keys.add('Fire')
        }
      }
      const strafe=movement[(Math.round((heading-g.yaw)*4/Math.PI)+16)%8]
      for(const k of strafe)keys.add('Key'+k)
      if(!target&&dist>37&&p.en>=85&&!h){
        g.yaw=Math.atan2(-delta.x,-delta.z)
        keys.add('KeyQ')
      }
      if(!p.glide)keys.add('ShiftLeft')
      if(h>0&&p.position.y<h+1&&dist<39)keys.add('Space')
      const priorShots=g.serial
      g.tick({weapon,down:k=>keys.has(k),press:k=>keys.has(k)&&!prior.has(k)})
      if(priorShots!==g.serial)shots[weapon]++
      if(g.open.size!==unlocks.length){
        assert.deepEqual([...g.open].filter(id=>id!=='final'),
          g.enemies.filter(e=>e.isGateControl&&!e.alive).map(e=>e.barrierId))
        assert.ok(g.boxes.every(b=>!g.open.has(b.barrierId)))
        const final=g.open.has('final')
        assert.equal(final,g.open.size===7)
        assert.equal(g.boxes.some(b=>b.barrierId==='final'),!final)
        while(unlocks.length<g.open.size)unlocks.push(g.time.toFixed(3))
      }
      distance+=p.position.distanceTo(p.prev)
      prior=keys
    }
    if(g.time-t0>=12)break
  }
  return {g,distance,shots,unlocks}
}

const idle={down:()=>false,press:()=>false}
function verifyEnd(g){
  const result=g.snapshot()
  for(let i=0;i<120;i++)g.tick(idle)
  assert.deepEqual(g.snapshot(),result)
  // Repeat with the same stage object. The old actors, bullets, timers,
  // sighting memory and open doors must not contaminate a new sortie.
  const retry=newSortie(g.stage,g.loadout)
  assert.deepEqual(retry.snapshot(),newSortie(createStage(),g.loadout).snapshot())
  assert.equal(retry.bullets.length,0)
  assert.equal(retry.events.length,0)
  assert.equal(retry.enemies.filter(e=>e.known||e.burstAt!==null).length,0)
}

for(const [loadout,amplitude] of [
  [defaultLoadout,.66],
  [{...defaultLoadout,fcs:'narrow',generator:'recovery'},.77]
]){
  test('Live combat from spawn through extraction, '+loadout.fcs+' FCS',t=>{
    const {g,distance,shots,unlocks}=run(loadout,amplitude)
    const result=g.snapshot()
    t.diagnostic([distance.toFixed(2)+' m',g.time.toFixed(3)+' s',g.player.hp+' HP',
      g.player.count+' QB',JSON.stringify(shots),g.enemies.filter(e=>!e.alive).length+' kills',
      'unlock times '+unlocks.join('/'),result.state].join(', '))
    assert.equal(result.state,'cleared')
    assert.ok(g.player.hp>0)
    assert.equal(result.stage.visitedSectorIds.length,18)
    assert.equal(result.objective.controlsDestroyed,6)
    assert.equal(result.objective.gateOpen,true)
    assert.deepEqual(result.objective.openBarrierIds,['B01','B02','B03','B04','B05','B06'])
    assert.ok(result.enemies.some(e=>e.alive))
    assert.ok(Object.values(shots).every(n=>n>0))
    assert.equal(result.recentPlayerShots.length,32)
    assert.equal(result.recentPlayerShots.at(-1).id,g.serial)
    verifyEnd(g)
  })
}

test('A stopped pilot dies to live fire and can start fresh',()=>{
  const g=newSortie(createStage(),defaultLoadout)
  g.state='playing'
  g.tick({press:k=>k==='KeyQ',down:k=>k==='KeyQ'})
  while(g.time<.75)g.tick(idle)
  while(g.time<1.5)g.tick({press:()=>false,down:k=>k==='ControlLeft'})
  while(g.time<45&&g.state==='playing')g.tick(idle)
  assert.equal(g.state,'failed')
  assert.equal(g.player.hp,0)
  assert.ok(g.enemies.some(e=>e.shotsFired>0))
  verifyEnd(g)
})

test('All loadouts lock a live guard, preserve the lock during weapon switches, then lose it on turning away',()=>{
  const stage=createStage()
  for(const fcs of ['wide','medium','narrow'])for(const generator of ['capacity','balanced','recovery'])for(const legs of ['biped','quadruped']){
    const g=newSortie(stage,{fcs,generator,legs})
    const p=g.player,e=g.enemies[0]
    g.state='playing'
    for(let j=0;j<300;j++){
      if(j>90){
        const dx=e.position.x-p.position.x,dz=e.position.z-p.position.z
        g.yaw=Math.atan2(-dx,-dz)+Math.asin(2.25/Math.hypot(dx,dz))
        g.pitch=-.06
      }
      g.tick({down:k=>k==='ControlLeft'&&j>=90,press:k=>k==='KeyQ'&&j===0})
      if(j>=119&&g.lock.state==='locked')break
    }
    assert.equal(g.lock.state,'locked')
    assert.equal(g.lock.targetId,e.id)
    g.resize(1920,1080)
    assert.equal(g.lock.radiusCssPx,{wide:324,medium:216,narrow:108}[fcs])
    for(const weapon of ['machinegun','beam','missile']){
      g.tick({weapon,down:k=>k==='KeyA'||k==='Fire',press:k=>k==='KeyQ'&&weapon==='machinegun'})
      assert.equal(g.history.at(-1).solutionStatus,'solved')
      assert.equal(g.history.at(-1).weapon,weapon)
      assert.equal(g.history.at(-1).targetId,e.id)
    }
    assert.equal(e.hp,80)
    assert.equal(p.count,2)
    assert.equal(g.bullets.find(b=>b.weapon==='missile').target,e)
    assert.ok(g.history[0].muzzlePosition[0]!==g.history[1].muzzlePosition[0])
    g.state='paused'
    const paused=g.snapshot(),bullets=structuredClone(g.bullets)
    for(let i=0;i<120;i++)g.tick(idle)
    assert.deepEqual(g.snapshot(),paused)
    assert.deepEqual(structuredClone(g.bullets),bullets)
    paused.player.hp=-1
    paused.enemies[0].hp=-1
    paused.recentPlayerShots.length=0
    assert.ok(g.player.hp>0&&e.hp>0)
    assert.equal(g.history.length,3)
    g.state='playing'
    g.yaw+=Math.PI
    g.tick(idle)
    assert.equal(g.lock.state,'none')
    assert.equal(g.control.status,'inactive')
    const hp=new Set()
    for(let i=0;i<210;i++){g.tick(idle);hp.add(e.hp)}
    assert.ok(hp.has(68))
    assert.equal(e.alive,false)
  }
})

test('A lethal hit on the exact tick of extraction takes priority over escape',t=>{
  const {g}=run(defaultLoadout,.66,true)
  const p=g.player
  assert.equal(g.state,'playing')
  assert.ok(g.open.has('final'))
  g.yaw=-Math.PI/2
  for(let i=0;i<207;i++)g.tick({press:()=>false,down:k=>k==='ControlLeft'})
  let before
  const walk={press:()=>false,down:k=>k==='KeyW'}
  for(let i=0;i<120&&g.state==='playing';i++){
    before={x:p.position.x,hp:p.hp}
    g.tick(walk)
  }
  assert.ok(!g.stage.exit(p.prev)&&g.stage.exit(p.position))
  assert.ok(before.hp>0&&p.hp===0)
  assert.equal(g.state,'failed')
  t.diagnostic(`${g.time.toFixed(3)} s, x ${before.x.toFixed(4)} → ${p.position.x.toFixed(4)}, HP ${before.hp} → ${p.hp}, ${g.state}`)
})
