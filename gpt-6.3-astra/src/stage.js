import {Box3,Vector3} from 'three'
import {motion} from './config.js'
import {blocked} from './collision.js'

// Survey grid uses (east, north) = (x, -z), Y above the original receiving dock.
// [name, west, east, south, north, deck Y, roof Y, exit edge, exit centre, width, optional shutter]
const plans = [
  ['搬入口',        -32, 32,-24,108, 0,32,'N', 12,24],
  ['鋼材ヤード',    -66, 54,108,248, 0,38,'N', -8,24,'B01'],
  ['圧延プレス棟',  -47, 35,248,355,10,42,'N',  5,24],
  ['第一搬送縦坑',  -42, 50,355,426,10,62,'E',390,24],
  ['主製造ホール',    50,188,326,454,24,64,'E',411,22,'B02'],
  ['連結ダクト',    188,285,389,433,24,44,'E',408,20],
  ['保守区画',      285,407,355,455, 0,44,'S',362,24],
  ['冷却設備',      302,400,249,355, 0,38,'S',333,22,'B03'],
  ['組立ライン',    290,376,132,249,12,43,'S',344,18],
  ['配電タワー',    312,388, 56,132,12,59,'E', 94,18],
  ['動力炉',        388,516, 42,154,24,72,'E',117,24,'B04'],
  ['蒸気分離棟',    516,624, 88,140,24,46,'E',114,20],
  ['廃液処理場',    624,756, 48,168, 4,45,'N',696,20],
  ['乾燥炉',        652,754,168,298, 4,44,'N',681,24,'B05'],
  ['第二搬送縦坑',  642,730,298,370,16,67,'N',666,18],
  ['集積倉庫',      601,731,370,502,28,58,'E',429,24],
  ['出荷検査棟',    731,861,366,492,28,63,'E',452,24,'B06'],
  ['搬出ゲート',    861,996,396,478,28,56,'E',439,24,'final']
]

// Enemy placements [east,north], T = emplacement, * = shutter controller.
// Equipment footprints [kind,x1,x2,n1,n2,height,offset=0]. Height 0 fills the bay.
const rooms=[
  {
    enemies:[[18,88]], path:[[1,58],[11,91]],
    props:[
      ['cargo',-30,-13,8,23,6],['press',-29,-17,49,66,15],
      ['cargo',9,26,38,53,9],['cargo',14,27,54,62,5],
      ['pillar',-9,-4,73,80,0],['deck',-29,-4,70,83,1.5,12],
      ['relay',-22,-11,92,100,5],['cargo',22,30,-7,9,4]
    ]
  },{
    enemies:[[-46,158],[31,155],[-29,211],[8,225,'*']],
    fork:[[-17,120],[-32,135],[-32,174],[-50,178],[-52,194],[-49,211],[-18,227]],
    path:[[12,186],[9,208],[-7,239]],
    props:[
      ['partition',-27,3,148,195,0],
      ['cargo',-46,-35,125,137,7],['cargo',-63,-54,168,183,5],
      ['cargo',-46,-36,188,206,6],['cargo',-63,-53,215,231,8],
      ['cargo',24,45,125,132,6],['press',33,50,182,208,15],
      ['cargo',-14,-2,198,206,4],['deck',27,53,178,215,1,16],
      ['pillar',22,29,223,231,0]
    ]
  },{
    enemies:[[-22,291],[14,327],[-12,339,'T']],
    path:[[-6,276],[8,307],[6,335]],
    props:[
      ['press',6,27,266,283,18],['press',-45,-31,278,296,16],
      ['press',-28,-5,301,315,17],['press',22,32,306,322,16],
      ['relay',-41,-29,331,347,6],
      ['deck',-46,33,282,288,1,21],['deck',-46,33,317,323,1,21]
    ]
  },{
    enemies:[[-18,389]],path:[[4,388],[32,390]],
    props:[
      ['tower',-36,-25,372,404,0],['tower',18,28,405,422,0],
      ['tower',18,28,358,374,0],['deck',-41,27,398,422,2,10],
      ['deck',-41,31,358,377,2,24],['deck',-41,27,401,422,2,34],
      ['relay',-8,1,402,412,7]
    ]
  },{
    enemies:[[101,356],[116,422],[91,437,'T'],[163,400,'*']],
    path:[[90,391],[125,398],[169,410]],
    props:[
      ['press',70,92,336,368,18],['press',63,79,412,433,18],
      ['press',117,135,341,380,21],['press',138,157,415,444,21],
      ['cargo',139,159,356,366,4],['cargo',94,104,402,408,5],
      ['pillar',100,107,378,385,0],['tower',173,184,338,367,0],
      ['deck',91,108,330,449,2,24],['deck',135,152,330,449,2,24]
    ]
  },{
    enemies:[[252,413]],path:[[228,407],[274,410]],
    props:[
      ['pipeline',189,246,390,400,9],['pipeline',207,267,425,432,14],
      ['relay',238,245,414,425,6],['pipeline',258,284,390,401,14]
    ]
  },{
    enemies:[[325,387],[377,418],[353,378,'T']],path:[[345,408],[366,390]],
    props:[
      ['deck',286,315,389,431,2,14],['tower',292,302,389,396,0],
      ['tower',292,302,425,434,0],['deck',302,341,426,453,2,14],
      ['cargo',312,331,362,376,5],['relay',337,347,417,426,8],
      ['press',376,400,373,399,16],['cargo',358,372,439,451,5]
    ]
  },{
    enemies:[[326,322],[378,299],[317,273],[364,268,'*']],
    fork:[[363,347],[392,345],[391,324],[378,320],[373,303],[371,278],[362,258]],
    path:[[333,340],[331,297],[333,268]],
    props:[
      ['partition',344,365,285,326,0],['tower',304,315,296,319,0],
      ['cargo',368,382,331,342,5],['relay',384,396,303,316,6],
      ['cargo',375,388,273,287,8],['relay',336,345,274,282,6],
      ['deck',368,399,260,323,1,13]
    ]
  },{
    enemies:[[347,182],[314,159,'T']],path:[[333,229],[316,204],[320,176],[344,164]],
    props:[
      ['press',328,354,191,216,18],['press',293,309,214,229,16],
      ['relay',358,373,160,185,6],['cargo',295,304,176,196,5],
      ['cargo',324,334,146,160,8],['deck',300,367,196,211,2,20],
      ['pillar',358,365,196,204,0],['pillar',304,311,196,204,0]
    ]
  },{
    enemies:[[353,77]],path:[[345,94],[371,94]],
    props:[
      ['tower',315,332,62,127,0],['tower',366,383,109,127,0],
      ['tower',366,383,59,79,0],['deck',332,365,60,70,2,10],
      ['deck',332,368,112,130,2,22],['deck',332,365,60,70,2,32]
    ]
  },{
    enemies:[[413,139],[464,76],[486,61,'T'],[492,128,'*']],
    fork:[[419,95],[425,70],[463,68],[503,77],[501,116]],
    path:[[419,95],[427,120],[468,123],[497,116]],
    props:[
      ['tower',439,465,86,111,0],['tower',402,419,51,76,0],
      ['relay',409,418,108,118,7],['cargo',469,483,136,149,6],
      ['pipeline',436,477,45,59,12],['relay',488,495,85,100,8],
      ['deck',421,438,64,134,1.5,14],['deck',437,483,112,134,1.5,14],
      ['deck',466,483,64,112,1.5,14]
    ]
  },{
    enemies:[[592,121]],path:[[554,120],[603,111]],
    props:[
      ['pipeline',537,575,89,109,11],['pipeline',575,623,128,139,14],
      ['tower',567,578,130,139,0],['relay',590,601,91,101,8]
    ]
  },{
    enemies:[[672,89],[721,139],[733,93,'T']],path:[[666,115],[693,116],[698,145]],
    props:[
      ['deck',625,647,98,133,2,12],['tower',635,645,60,104,0],
      ['deck',626,652,65,104,2,12],['pipeline',653,681,132,156,13],
      ['press',687,709,66,98,17],['cargo',708,719,119,130,6],
      ['relay',738,749,106,134,9],['tower',729,750,143,164,0],
      ['deck',707,747,52,81,1.5,20]
    ]
  },{
    enemies:[[732,212],[669,227],[743,263,'T'],[692,276,'*']],
    fork:[[723,182],[726,200],[726,244],[735,256],[732,278],[679,281]],
    path:[[677,193],[675,240],[676,269]],
    props:[
      ['partition',689,719,206,252,0],['tower',653,663,186,216,0],
      ['tower',653,663,233,263,0],['relay',729,740,181,195,5],
      ['cargo',736,751,225,241,5],['relay',714,727,258,269,9],
      ['cargo',679,688,252,262,5],['deck',719,753,205,247,2,15]
    ]
  },{
    enemies:[[707,333]],path:[[676,332],[666,348]],
    props:[
      ['tower',648,656,302,365,0],['tower',686,696,318,343,0],
      ['tower',716,728,303,368,0],['deck',686,728,310,326,2,10],
      ['deck',682,728,345,368,2,21],['deck',686,728,310,326,2,32]
    ]
  },{
    enemies:[[631,406],[649,463],[705,442,'T']],path:[[665,421],[686,426],[718,429]],
    props:[
      ['cargo',616,639,379,393,8],['cargo',616,636,425,450,13],
      ['cargo',641,653,410,425,6],['cargo',641,653,476,495,9],
      ['cargo',676,718,386,405,13],['cargo',665,686,437,462,11],
      ['cargo',689,721,474,497,6],['cargo',710,726,450,461,5],
      ['deck',604,726,464,472,2,15],['pillar',666,673,466,473,0]
    ]
  },{
    enemies:[[762,458],[853,404],[821,383,'T'],[836,430,'*']],
    path:[[775,429],[788,450],[825,451]],
    props:[
      ['press',744,760,385,412,17],['press',783,806,401,435,18],
      ['cargo',826,845,383,398,5],['cargo',743,759,466,477,6],
      ['relay',802,820,465,483,10],['tower',840,855,467,488,0],
      ['deck',776,810,367,491,2,21],['pillar',785,799,469,482,0],
      ['relay',765,774,438,444,5]
    ]
  },{
    enemies:[[933,421]],path:[[894,452],[922,439],[970,439]],
    props:[
      ['pipeline',864,895,400,433,12],['cargo',917,938,454,472,9],
      ['cargo',944,953,404,424,6],['pillar',970,980,401,420,0],
      ['pillar',970,980,459,475,0],['deck',969,982,400,474,2,19]
    ]
  }
]

const vec=(x,n,y)=>new Vector3(x,y,-n)
const code=(prefix,num)=>prefix+String(num).padStart(2,'0')
export function createStage(){
  const boxes=[], spawns=[]
  let guards=0,turrets=0
  const sectors=plans.map(([name,w,e,s,n,floor,roof,edge,at,width,barrierId],i)=>({
    id:code('S',i+1),name,w,e,s,n,floor,roof,center:vec((w+e)/2,(s+n)/2,floor),
    exit:{edge,at,width,barrierId},path:rooms[i].path.map(([x,d])=>vec(x,d,floor+2)),
    fork:rooms[i].fork?.map(([x,d])=>vec(x,d,floor+2)),boxes:[]
  }))
  for(const [i,room] of sectors.entries()){
    const {exit,floor,e,n,s}=room
    const next=sectors[i+1]
    exit.bottom=Math.max(floor,next?.floor??floor)
    exit.top=exit.bottom+13
    exit.x=exit.edge==='E'?e:exit.at
    exit.n=exit.edge==='E'?exit.at:exit.edge==='N'?n:s
    exit.position=vec(exit.x,exit.n,exit.bottom+2.5)
    if(next) next.entry={...exit,edge:({N:'S',S:'N',E:'W'})[exit.edge],barrierId:null}
  }
  for(const [i,room] of sectors.entries()){
    const {id,w,e,s,n,floor,roof,entry,exit}=room
    function solid(kind,x1,x2,d1,d2,base,top,barrierId){
      const b=new Box3(vec(x1,d2,base),vec(x2,d1,top))
      Object.assign(b,{kind,sectorId:id,barrierId})
      boxes.push(b)
      room.boxes.push(b)
    }
    solid('floor',w,e,s,n,-8,floor)
    solid('roof',w,e,s,n,roof,roof+1)
    for(const edge of ['W','E','S','N']){
      const vertical=edge==='E'||edge==='W'
      const [a,b]=vertical?[s,n]:[w,e]
      function panel(low,high,base,top,barrierId){
        const kind=barrierId?'barrier':'wall'
        if(vertical){
          const x=edge==='E'?e-1:w
          solid(kind,x,x+1,low,high,base,top,barrierId)
        }else{
          const d=edge==='N'?n-1:s
          solid(kind,low,high,d,d+1,base,top,barrierId)
        }
      }
      const door=edge===exit.edge?exit:edge===entry?.edge?entry:null
      if(!door)panel(a,b,floor,roof)
      else {
        const {at,width,bottom,top,barrierId}=door
        const lo=at-width/2,hi=at+width/2
        panel(a,lo,floor,roof)
        panel(hi,b,floor,roof)
        panel(lo,hi,top,roof)
        if(bottom>floor)panel(lo,hi,floor,bottom)
        if(barrierId)panel(lo,hi,bottom,top,barrierId)
      }
    }
    for(const [kind,x1,x2,n1,n2,h,offset=0] of rooms[i].props)
      solid(kind,x1,x2,n1,n2,floor+offset,h?floor+offset+h:roof)
    // Ground guidance uses clearance boxes. FCS, bullets and the actual hull
    // always collide against the unmodified solid volumes in boxes.
    room.machines=room.boxes.filter(b=>!['wall','roof','floor','barrier'].includes(b.kind))
    room.clearance=room.machines.map(b=>new Box3(
      b.min.clone().sub(new Vector3(motion.radius,motion.height-2,motion.radius)),
      b.max.clone().add(new Vector3(motion.radius,2,motion.radius))
    ))
    for(const [x,d,type] of rooms[i].enemies){
      const enemy={id:type?code('T',++turrets):code('G',++guards),kind:type?'turret':'guard',
        sectorId:id,position:vec(x,d,floor+2),barrierId:type==='*'?exit.barrierId:null}
      spawns.push(enemy)
      if(enemy.barrierId)room.control=enemy
    }
  }
  const last=sectors.at(-1)
  const pad=new Box3(vec(last.e,last.n,-8),vec(last.e+72,last.s,last.floor))
  Object.assign(pad,{kind:'floor',sectorId:last.id})
  boxes.push(pad)
  last.boxes.push(pad)
  const sectorAt=({x,z})=>sectors.find(r=>x>=r.w && x<=r.e && -z>=r.s && -z<=r.n) ??
    (x>=last.e&&x<=pad.max.x&&-z>=last.s&&-z<=last.n?last:null)
  const escaped=p=>p.x>=last.e+8&&p.x<pad.max.x&&-p.z>last.s&&-p.z<last.n&&p.y>=last.floor
  function goal(p,open){
    const room=sectorAt(p)??last
    const {control,exit,floor,path}=room
    const sealed=control&&!open.has(exit.barrierId)
    const target=sealed?control.position:exit.position
    const pos=p.clone()
    pos.y=Math.min(p.y+2,room.roof-1)
    // A visible controller can be attacked without advancing. For navigation,
    // check the wings and feet as well as the centre and include both routes.
    const goalOnFloor=p.y<=room.floor+.01
    const end=goalOnFloor&&!sealed?target.clone().setY(pos.y):target
    const terrain=sealed?room.machines:room.clearance
    if(blocked(pos,end,terrain)){
      let best=Infinity,position=null
      for(const lane of [path,room.fork]){
        if(!lane)continue
        let tail=0,prev=end
        for(let k=lane.length-1;k>=0;k--){
          const point=lane[k],approach=point.distanceTo(pos)
          tail+=point.distanceTo(prev);prev=point
          if(approach<4||tail+approach>=best||blocked(pos,point,room.clearance))continue
          best=tail+approach
          position=point
        }
      }
      if(position)return {position,label:'経路案内'}
    }
    if(sealed)return {position:target,label:'制御砲台 '+control.id}
    if(room===last&&open.has('final'))
      return {position:vec(last.e+9,exit.at,floor+3),label:'脱出地点'}
    const rise=exit.bottom-floor
    if(rise>0&&p.y<exit.bottom){
      const nearby=pos.distanceTo(target)<32
      return {position:target,label:nearby?'上昇 +'+rise+' m  /  SPACE':'上段入口 +'+rise+' m'}
    }
    return {position:target,label:'次の区画'}
  }
  return {boxes,sectors,spawns,sectorAt,goal,exit:escaped,waypoint:(p,open)=>goal(p,open).position}
}

export {renderStage} from './works.js'
