import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3, Box3} from 'three'
import {ENEMY,createEnemies,enemyTick} from '../src/ai.js'
import {advanceBullets} from '../src/combat.js'
import {createStage} from '../src/stage.js'
import {blocked, cast} from '../src/collision.js'
import {DT, motion} from '../src/config.js'

function simulation(spawns,boxes,position=new Vector3()){
  const player={hp:motion.hp,position,prev:position.clone(),velocity:new Vector3()}
  const game={boxes,enemies:createEnemies(spawns),player,bullets:[],hits:0,time:0,
    fx(){},hurt(){game.hits++}}
  function spawn(enemy,position,velocity,damage,life){
    game.bullets.push({enemy:true,position,velocity,damage,life})
  }
  game.step=()=>{
    enemyTick(game.enemies,player,game.boxes,game.time,DT,spawn)
    player.prev.copy(player.position)
    player.position.addScaledVector(player.velocity,DT)
    advanceBullets(game,DT)
    game.time+=DT
  }
  return game
}

const squad=[
  {id:'G1',kind:'guard',position:new Vector3(40,2,0)},
  {id:'G2',kind:'guard',position:new Vector3(-40,2,0)},
  {id:'T1',kind:'turret',position:new Vector3(0,2,40)}
]
test('Stationary player under fire from three independent enemies at 40 m',t=>{
  const g=simulation(squad,[])
  while(g.time<15&&g.player.hp>0)g.step()
  const shots=g.enemies.map(e=>e.shotsFired)
  t.diagnostic(`${g.time.toFixed(6)} s, ${shots.join('/')} shots, ${g.hits} impacts, ${g.player.hp} HP`)
  assert.ok(shots.every(n=>n>0))
  assert.equal(g.player.hp,0)
  assert.ok(g.time<=15)
})

test('Enemy shot hits the shutter if it closes during flight',()=>{
  const g=simulation([squad[2]],[])
  while(g.time<.8)g.step()
  assert.equal(g.bullets.length,1)
  g.boxes=[new Box3(new Vector3(-10,0,20),new Vector3(10,5,20.001))]
  while(g.time<4)g.step()
  assert.equal(g.bullets.length,0)
  assert.equal(g.enemies[0].shotsFired,1)
  assert.equal(g.player.hp,motion.hp)
})

test('Enemy shot can be dodged by changing direction after firing',()=>{
  for(const dodge of [false,true]){
    const g=simulation([squad[2]],[])
    g.player.velocity.x=16
    while(g.time<.75)g.step()
    assert.equal(g.bullets.length,1)
    if(dodge)g.player.velocity.x=-16
    while(g.time<1.5)g.step()
    assert.equal(g.player.hp,motion.hp-(dodge?0:ENEMY.turret.damage))
  }
})

test('Stage has 45 clear spawns, no initial line of fire and six sectors with four live shooters',()=>{
  const {boxes,spawns}=createStage()
  const start=simulation(spawns,boxes)
  start.step()
  assert.equal(start.enemies.length,45)
  assert.equal(new Set(spawns.map(e=>e.id)).size,45)
  assert.equal(start.enemies.filter(e=>e.hasLineOfSight).length,0)
  for(const e of start.enemies){
    const extents=new Vector3(e.radius,2,e.radius)
    const body=new Box3(e.position.clone().sub(extents),e.position.clone().add(extents))
    assert.ok(boxes.every(b=>b.max.y<=body.min.y||b.min.y>=body.max.y||!b.intersectsBox(body)),e.id)
  }
  for(const [sector,x,y,z] of [
    ['S02',-13,0,-224],['S05',117,24,-399],['S08',337,0,-254],
    ['S11',479,24,-118],['S14',711,16,-280],['S17',810,28,-435]
  ]){
    const g=simulation(spawns,boxes,new Vector3(x,y,z))
    const local=g.enemies.filter(e=>e.sectorId===sector)
    g.step()
    assert.equal(local.filter(e=>e.hasLineOfSight).length,4,sector)
    while(g.time<1)g.step()
    assert.equal(local.filter(e=>e.shotsFired>0).length,4,sector)
  }
})

test('Segment collision handles endpoints, padding, zero lengths, reverse and nearest hit',()=>{
  const a=new Vector3(1,2,0),b=new Vector3(1,2,10)
  const near=new Box3(new Vector3(-3,0,2),new Vector3(3,3,2.001))
  const far=new Box3(new Vector3(-3,0,5),new Vector3(3,3,6))
  assert.equal(cast(a,b,[far,near]),.2)
  assert.equal(cast(b,a,[near,far]),.4)
  assert.equal(cast(a,b,[near],1),.1)
  assert.equal(cast(a,a,[near]),1)
  assert.ok(blocked(a,near.min,[near]))
  assert.ok(blocked(far.max,far.max,[far]))
  assert.ok(!blocked(a,a,[near]))
})
