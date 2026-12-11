import {Vector3 as V} from 'three'
import {movement} from './motion.js'
import {motion,weapons,ENEMY} from './config.js'
import {blocked} from './collision.js'
const ice='#83f4ff',white='#f4faff',orange='#ff973d',red='#ff524b',green='#68ffc3'
const tau=Math.PI*2
export function createHUD(canvas){
 const c=canvas.getContext('2d',{willReadFrequently:true})
 const label=(s,x,y,size=15,col=white,align='left',font=700)=>{
   c.fillStyle=col;c.textAlign=align;c.textBaseline='middle'
   c.font=font+' '+size+'px Rajdhani, "Noto Sans JP Variable", sans-serif'
   c.shadowColor='#02090e';c.shadowBlur=0;c.shadowOffsetY=1;c.fillText(s,x,y);c.shadowOffsetY=0
 }
 const rect=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h)}
 const line=(color,width,...pt)=>{
   c.beginPath();c.moveTo(pt[0],pt[1])
   for(let i=2;i<pt.length;i+=2)c.lineTo(pt[i],pt[i+1])
   c.strokeStyle=color;c.lineWidth=width;c.stroke()
 }
 const ring=(x,y,r,col,w=1,a=0,b=tau)=>{
   c.beginPath();c.arc(x,y,r,a,b);c.lineWidth=w;c.strokeStyle=col;c.stroke()
 }
 const plate=(x,y,w,h)=>{
   c.beginPath();c.moveTo(x,y);c.lineTo(x+w,y);c.lineTo(x+w,y+h-10)
   c.lineTo(x+w-10,y+h);c.lineTo(x,y+h);c.fillStyle='#04111bd9';c.fill()
   rect(x,y,w,1,'#beeaff80')
 }
 const bar=(x,y,w,h,f,color,n=18)=>{
   for(let j=0;j<n;j++){
     rect(x+j*w/n,y,w/n-1.5,h,'#b4ccd638')
     rect(x+j*w/n,y,(w/n-1.5)*Math.min(1,Math.max(0,n*f-j)),h,color)
   }
 }
 function draw(g){
  const {width,height,camera,player:p,time:t,lock,target,control}=g
  const d=Math.min(devicePixelRatio,1.5)
  if(canvas.width!==Math.round(width*d)||canvas.height!==Math.round(height*d)){
    canvas.width=Math.round(width*d);canvas.height=Math.round(height*d)
  }
  c.resetTransform();c.clearRect(0,0,canvas.width,canvas.height)
  const scale=Math.min(width/1280,height/720)
  const w=width/scale,h=height/scale,X=w/2,Y=h/2
  c.scale(d*scale,d*scale)
  const R=g.radius/scale,locked=lock.state==='locked',mode=movement(p,t)
  function point(v,margin=18){
    const a=v.clone().project(camera)
    let dx=a.x*X,dy=-a.y*Y
    if(a.z>1){
      dx=-dx;dy=-dy
      if(!dx&&!dy)dx=1
      const extent=w/Math.max(Math.abs(dx),Math.abs(dy))
      dx*=extent;dy*=extent
    }
    const edge=Math.max(Math.abs(dx)/(X-margin),Math.abs(dy)/(Y-margin),1)
    return {x:X+dx/edge,y:Y+dy/edge,arrow:edge>1||a.z>1,angle:Math.atan2(dy,dx)}
  }
  const qb=mode.horizontalMode==='quickboost'
  if(qb||t-g.hurtAt<.42){
    const glow=c.createRadialGradient(X,Y,Y*.52,X,Y,X*1.1)
    glow.addColorStop(0,'#0000');glow.addColorStop(1,t-g.hurtAt<.42?red:ice)
    c.globalAlpha=t-g.hurtAt<.42?.85-1.9*(t-g.hurtAt):.35
    c.fillStyle=glow;c.fillRect(0,0,w,h);c.globalAlpha=1
  }
  if(t-g.hurtAt<1.35){
    const d=g.from.clone().sub(p.position)
    c.save();c.translate(X,Y);c.rotate(Math.atan2(d.x,-d.z)+g.yaw)
    const a=-R-10
    line(red,6,-23,a,0,a-7,23,a);c.restore()
  }
  const glow=locked?red:ice
  ring(X,Y,R,'#05213173',3)
  ring(X,Y,R,locked?'#ff6c5ed4':'#a4f5ff96',1.35)
  for(let j=0;j<4;j++){
    const a=tau*j/4
    ring(X,Y,R,glow,3,a-.08,a+.08)
    const dx=Math.sin(a),dy=Math.cos(a)
    line('#041319a6',4,X+6*dx,Y+6*dy,X+15*dx,Y+15*dy)
    line(white,2,X+6*dx,Y+6*dy,X+15*dx,Y+15*dy)
    if(t-g.hitAt<.18){
     const u=j%2?1:-1,v=j<2?1:-1
     line(orange,3,X+9*u,Y+9*v,X+19*u,Y+19*v)
    }
  }
  ring(X,Y,1.4,white,2)
  const goal=g.stage.goal(p.position,g.open)
  const controlGoal=goal.label.includes('砲台')
  const dest=point(goal.position,76)
  const col=controlGoal?orange:ice
  const dist=Math.round(goal.position.distanceTo(p.position))
  const gx=dest.x,gy=dest.y-(controlGoal&&!dest.arrow?45:0)
  if(dest.arrow){
    c.save();c.translate(gx,gy);c.rotate(dest.angle)
    line(col,4,-6,-10,4,0,-6,10);c.restore()
  }else line(col,2,gx,gy-9,gx+9,gy,gx,gy+9,gx-9,gy,gx,gy-9)
  label(dist+' m',gx,gy-21,16,col,'center')
  for(const e of g.enemies){
    if(!e.alive||e.position.distanceTo(p.position)>135||blocked(camera.position,e.position,g.boxes))continue
    const a=point(e.position)
    if(a.arrow)continue
    const r=Math.min(88,Math.max(14,660*e.radius/camera.position.distanceTo(e.position)))
    const {x,y}=a
    const color=e.isGateControl?orange:red
    if(e!==target)line(color,2,x-6,y-r-10,x,y-r-6,x+6,y-r-10)
    if(e===target){
      const color=locked?red:orange
      for(let i of [-1,1])for(let j of [-1,1]){
       line(color,2.2,x+i*r,y+j*(r-9),x+i*r,y+j*r,x+i*(r-9),y+j*r)
      }
      if(!locked)ring(x,y,r+4,orange,2,-tau/4,tau*(lock.progress-.25))
      label(e.id+'  '+Math.round(e.position.distanceTo(g.muzzle))+'m',x,y+r+15,15,white,'center')
    }
    if(e.warning>0)label('!  FIRE',x,y-r-27,17,orange,'center')
    rect(x-21,y-r-5,42,3,'#141319')
    rect(x-21,y-r-5,42*e.hp/ENEMY[e.kind].hp,3,color)
  }
  if(locked){
    const {x,y}=point(new V(...control.aimPoint))
    const color=control.status==='solved'?green:orange
    line(color,2,x-8,y,x+8,y);line(color,2,x,y-8,x,y+8)
    ring(x,y,5,color,1.6)
  }
  const status=locked?'LOCKED   /   '+(control.status==='solved'?(p.weapon==='beam'?'直接照準':'補正中'):'補正解なし'):
     target?'LOCKING   '+Math.floor(lock.progress*100)+'%':'FCS   /   SEARCH'
  rect(X-75,Y+R+10,150,23,'#04101cc2')
  label(status,X,Y+R+22,14,locked?green:target?orange:ice,'center')
  if(g.messageUntil>t){
    plate(X-104,Y-R-55,208,32);label(g.message,X,Y-R-39,15,orange,'center')
  }
  plate(30,26,248,84)
  rect(30,26,4,38,orange)
  label('SECTOR  '+(g.room?.id.slice(1)??'--'),47,46,17,orange)
  label(g.room?.name??'',139,45,16)
  label(g.open.has('final')?'脱出可能  /  最終ゲート開放':'制御砲台   '+Math.min(6,g.open.size)+' / 6',47,72,14)
  label('›   '+goal.label+'    '+dist+' m',47,94,14,col)
  label('T+  '+String(Math.floor(t/60)).padStart(2,'0')+':'+String(Math.floor(t)%60).padStart(2,'0')+'   /   ESC  PAUSE',w-32,37,17,white,'right')
  // Heading-up radar uses sensed enemies only. The route beacon stays on
  // the rim at distances beyond its 120 metre scale.
  c.save()
  c.translate(w-98,126)
  ring(0,0,63,'#a1d1e995',1.5)
  c.fillStyle='#04111bcc';c.fill();c.clip()
  ring(0,0,32,'#b5e9fe57')
  line('#8cc9dd94',1,-43,-49,0,0,43,-49)
  c.save()
  c.rotate(g.yaw)
  c.scale(.52,.52)
  c.translate(-p.position.x,-p.position.z)
  for(const b of g.boxes){
    if(b.kind==='floor'||b.kind==='roof'||b.min.y>p.position.y+4||b.max.y<=p.position.y)continue
    if(b.max.x<p.position.x-122||b.min.x>p.position.x+122||b.max.z<p.position.z-122||b.min.z>p.position.z+122)continue
    rect(b.min.x,b.min.z,Math.max(2,b.max.x-b.min.x),Math.max(2,b.max.z-b.min.z),b.kind==='barrier'?orange:'#7992a36b')
  }
  for(const e of g.enemies){
    if(!e.alive||!e.hasLineOfSight)continue
    const {x,z}=e.position
    const color=e.isGateControl?orange:red
    if(e.warning)ring(x,z,10+9*e.warning,color,2)
    rect(x-5,z-5,10,10,color)
  }
  const dest2=goal.position.clone().sub(p.position).setY(0).clampLength(0,107).add(p.position)
  ring(dest2.x,dest2.z,8,col,3)
  c.restore()
  line(ice,2,-4,4,0,-6,4,4,0,2,-4,4)
  c.restore()
  const by=h-133
  plate(30,by,207,102)
  const k=p.weapon,i=Object.keys(weapons).indexOf(k)
  label('0'+(i+1)+'   /   '+weapons[k].name,46,by+21,16,orange)
  label(k==='beam'?'∞':String(p.ammo[k]).padStart(3,'0'),46,by+57,42)
  label(k==='beam'?'8 EN / 射':'/  '+weapons[k].ammo,120,by+62,18,white)
  for(let j=0;j<3;j++){
    const x=46+j*59
    if(j===i)rect(x,by+76,51,2,orange)
    label(['1  MG','2  BM','3  MS'][j],x,by+89,14,j===i?orange:'#c4d5dd')
  }
  plate(w-270,by,240,102)
  const color=p.en<motion.cost?orange:ice
  label('EN',w-253,by+24,20,color)
  label(Math.floor(p.en)+' / '+p.stats.maxEn,w-46,by+24,23,white,'right')
  bar(w-253,by+44,208,9,p.en/p.stats.maxEn,color)
  label('QB',w-253,by+77,18)
  label(mode.qbCooldownRemainingSeconds>0?mode.qbCooldownRemainingSeconds.toFixed(2)+' s':p.en<motion.cost?'EN 不足':g.braking?'BRAKE':'READY',w-45,by+77,18,color,'right')
  const speed=Math.hypot(p.velocity.x,p.velocity.z)
  c.save();c.translate(Math.min(116,w/2-440),0)
  plate(X-161,h-92,322,66)
  const state=mode.horizontalMode==='quickboost'?'QUICK BOOST':mode.horizontalMode.toUpperCase()
  label(state+(p.grounded?'':'   /   '+mode.verticalMode.toUpperCase()),X-146,h-73,16,ice)
  label(speed.toFixed(1)+' m/s',X+145,h-73,16,white,'right')
  label('HP',X-146,h-45,17)
  bar(X-113,h-51,167,11,p.hp/motion.hp,p.hp<250?red:white,20)
  label(p.hp+' / '+motion.hp,X+146,h-45,17,white,'right')
  c.restore()
 }
 return draw
}
