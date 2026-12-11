export const DT=1/120
export const defaultLoadout={fcs:'medium',generator:'balanced',legs:'biped'}
export const fcs={
  wide:['広範囲',.30,1.20],medium:['中範囲',.20,.80],narrow:['狭範囲',.10,.40]
}
export const generator={
  capacity:['大容量',180,10],balanced:['均衡',120,15],recovery:['高回復',90,20]
}
export const legs={biped:['2脚',1,1,1],quadruped:['4脚',.8,.75,1.5]}
export function stats(load){
  const [,speed,regen,lock]=legs[load.legs], [,maxEn,rate]=generator[load.generator]
  return {maxEn,regenPerSecond:rate*regen,lockSeconds:fcs[load.fcs][2]/lock,horizontalSpeedMultiplier:speed}
}
export const motion={walk:10,glide:22,air:16,qb:80,impulse:.15,coast:.6,cooldown:1,cost:36,accel:120,
  gravity:18,jump:10,hold:.2,lift:8,drain:20,recharge:.75,radius:1.25,height:4.35,hp:1000}
export const weapons={
  machinegun:{name:'マシンガン',damage:12,interval:.1,ammo:300,speed:100,gravity:18,life:2},
  beam:{name:'ビーム',damage:40,interval:.25,cost:8,range:120},
  missile:{name:'ハンドミサイル',damage:180,interval:1,ammo:12,speed:45,life:4,turn:2*Math.PI/3}
}
export const lockRange=120

export const ENEMY={
  guard:{hp:120,radius:1.65,muzzle:1.25,range:90,first:.5,damage:18,speed:70,count:3,
    interval:.12,period:1.2,telegraph:.15,life:2},
  turret:{hp:240,radius:2,muzzle:1.85,range:120,first:.7,damage:40,speed:60,count:2,
    interval:.25,period:1.6,telegraph:.35,life:3},
  lead:1.2,memory:8,radio:60,approach:8,strafe:6,near:15,mid:25,far:55
}

