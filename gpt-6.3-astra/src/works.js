// All geometry, stencils and tile textures are authored here. Measurements in metres.
import * as T from 'three'
const V=T.Vector3, X=new V(1,0,0),Y=new V(0,1,0),Z=new V(0,0,1),N=new V(0,0,-1)
const out={W:new V(-1,0,0),E:X,N,S:Z}
const ink=0x182331, graphite=0x354554, nickel=0x9eabb2, oxide=0xaf5932, safety=0xf3a039
const cyan=0x60f6ff, amber=0xff8831
const tint=(c,s)=>new T.Color(c).multiplyScalar(s)
function random(seed){
  return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
}

function canvas(w,h,fn){
  const el=document.createElement('canvas')
  el.width=w;el.height=h;fn(el.getContext('2d'))
  const map=new T.CanvasTexture(el)
  map.colorSpace=T.SRGBColorSpace
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.anisotropy=4
  return map
}
function paintTile(deck=false){
  return canvas(512,512,c=>{
    const rng=random(deck?714:37)
    const rect=(color,...args)=>{c.fillStyle=color;c.fillRect(...args)}
    const plate=(x,y,w,h)=>{
      rect('#404044',x,y,w,h)
      rect('#ffffff',x+2,y+2,w-3,h-4)
      const v=Math.floor(rng()*24+204)
      rect('rgb('+v+','+v+','+v+')',x+4,y+4,w-6,h-6)
      for(const dx of [11,w-11])for(const dy of [11,h-11]){
        rect('#303336b0',x+dx-2,y+dy-2,4,4)
        rect('#ffffff',x+dx-2,y+dy+2,4,1)
      }
    }
    if(deck){
      plate(0,0,256,256);plate(0,256,256,256);plate(256,0,256,512)
      for(const y of [22,454]){
        rect('#3d4448',274,y,216,32)
        for(let j=0;j<35;j++)rect('#acb1b3',276+j*6,y+2,3,28)
      }
      for(let j=0;j<6;j++)rect('#28282870',28+9*j,214,5,18)
    }else{
      plate(0,0,192,512);plate(192,0,320,128);plate(192,128,320,384)
      for(let j=0;j<7;j++)rect('#38383890',216,22+j*12,166,6)
      rect('#26262645',22,21,13,461)
      for(let j=0;j<5;j++)rect('#6c6b68',422+j*10,164,5,14)
    }
    for(let j=0;j<90;j++){
      const x=rng()*512,y=rng()*512,r=6+rng()*100
      const g=c.createRadialGradient(x,y,0,x,y,r)
      g.addColorStop(0,j%2?'#413e3742':'#ffffff2a');g.addColorStop(1,'#766c6300')
      rect(g,x-r,y-r,r*2,r*2)
    }
    for(let i=0;i<650;i++){
      rect(i%6?'#3e2d2320':'#ffe6bc39',rng()*512,rng()*512,rng()**2*5,1+rng()**2*90)
    }
    for(let i=0;i<850;i++){
      const x=rng()*512,y=rng()*512
      c.strokeStyle='#ffffff5d';c.beginPath();c.moveTo(x,y)
      c.lineTo(x+rng()*22,y+rng()*10-6);c.stroke()
    }
    const im=c.getImageData(0,0,512,512)
    for(let j=0;j<im.data.length;j+=4){
      const v=rng()*39-20
      for(let k=0;k<3;k++)im.data[j+k]+=v
    }
    c.putImageData(im,0,0)
  })
}
function signage(){
  const names=['RECEIVING','STEEL YARD','PRESS LINE','LIFT 01','FABRICATION',
    'CONDUIT','SERVICE BAY','COOLING','ASSEMBLY','SWITCHGEAR','REACTOR','SEPARATOR',
    'WATER PLANT','KILN','LIFT 02','STORAGE','INSPECTION','EXTRACTION','EXIT']
  // 4 columns of 512 × 128 decals. Each UV sits a few texels inside the bounds.
  return canvas(2048,2048,c=>{
    for(let i=0;i<64;i++){
      c.save(); c.translate(i%4*512,Math.floor(i/4)*128)
      c.fillStyle='#f5f6fa'; c.font='900 120px sans-serif';c.textBaseline='middle'
      if(i<19){
        c.fillStyle='#172530'; c.fillRect(2,2,508,124)
        c.fillStyle='#ff9b3d'; c.fillRect(8,8,112,112)
        c.fillStyle='#202229'; c.font='900 75px sans-serif'
        c.fillText(i===18?'↑':String(i+1).padStart(2,'0'),i===18?34:13,70,102)
        c.fillStyle='#9eadb6';c.font='700 20px sans-serif'
        c.fillText(i===18?'OUTBOUND    /    06':'FREIGHT    /    SECTOR',138,36)
        c.fillStyle='#effcff';c.font='900 52px sans-serif'
        c.fillText(names[i],136,81,358)
      }else if(i<38){
        c.fillText('S-'+String(i-18).padStart(2,'0'),6,70)
        c.fillRect(322,13,172,5);c.fillRect(322,109,172,5)
        c.font='800 26px sans-serif'
        c.fillText('RESTRICTED',322,46,172)
        c.fillText('ZONE  ///',322,81)
      }else if(i===38){
        c.fillStyle='#151d26';c.fillRect(0,0,512,128);c.fillStyle='#ffad46'
        c.transform(1,0,-.6,1,0,0)
        for(let x=0;x<600;x+=92)c.fillRect(x,0,46,128)
      }else if(i===39){
        c.fillStyle='#17212c';c.fillRect(0,0,512,128)
        c.fillStyle='#b6faff';c.font='900 76px sans-serif'
        c.fillText('FLY UP',16,70,300);c.font='800 47px sans-serif'
        c.fillText('SPACE',330,69,160)
      }else if(i===40){
        c.fillStyle='#ff863a';c.font='900 82px sans-serif';c.fillText('LOCKED',42,69)
      }
      c.restore()
    }
  })
}

class Batch {
  constructor(){
    this.pos=[];this.nor=[];this.col=[];this.uv=[];this.idx=[]
  }
  // u and v are local unit axes, right and up
  quad(o,u,v,w,h,color,id=-1,uvScale=0){
    const n=new V().crossVectors(u,v).normalize()
    let a=0,b=0,tw=w*uvScale||1,th=h*uvScale||1
    if(id>=0){a=id%4/4+.002;b=1-(1+(id>>2))/16+.002;tw=.246;th=.0585}
    const j=this.pos.length/3
    const c=new T.Color(color)
    for(let k=0;k<4;k++){
      const r=k===1||k===2,t=k>1
      const dx=r?w*.5:-w*.5,dy=t?h*.5:-h*.5
      this.pos.push(o.x+u.x*dx+v.x*dy,o.y+u.y*dx+v.y*dy,o.z+u.z*dx+v.z*dy)
      this.nor.push(n.x,n.y,n.z);this.col.push(c.r,c.g,c.b);this.uv.push(a+(r?tw:0),b+(t?th:0))
    }
    this.idx.push(j,j+1,j+2,j,j+2,j+3)
  }
  box(o,w,h,d,color,f=0){
    for(const sign of [-1,1]){
      const x=X.clone().multiplyScalar(sign),z=Z.clone().multiplyScalar(sign)
      this.quad(o.clone().addScaledVector(Z,d*sign*.5),x,Y,w,h,color,-1,f)
      this.quad(o.clone().addScaledVector(X,-w*sign*.5),z,Y,d,h,color,-1,f)
      this.quad(o.clone().addScaledVector(Y,-h*sign*.5),x,Z,w,d,color,-1,f)
    }
  }
  tube(a,b,r,color,segments=8){
    const axis=b.clone().sub(a).normalize()
    const u=axis.clone().cross(Math.abs(axis.y)>.95?X:Y).normalize()
    const v=axis.clone().cross(u)
    const c=new T.Color(color)
    for(let i=0;i<=segments;i++){
      const t=i*Math.PI*2/segments,n=u.clone().multiplyScalar(Math.cos(t)).addScaledVector(v,Math.sin(t))
      const j=this.pos.length/3
      for(const p of [a,b]){
        this.pos.push(p.x+r*n.x,p.y+r*n.y,p.z+r*n.z);this.nor.push(n.x,n.y,n.z);this.col.push(c.r,c.g,c.b)
        this.uv.push(i/segments,p===a?0:a.distanceTo(b)*.13)
      }
      if(i)this.idx.push(j-2,j,j+1,j-2,j+1,j-1)
    }
  }
  finish(parent,mat,receive=false){
    if(!this.idx.length)return
    const g=new T.BufferGeometry()
    for(const [name,data] of [['position',this.pos],['normal',this.nor],['color',this.col],['uv',this.uv]])
      g.setAttribute(name,new T.Float32BufferAttribute(data,name==='uv'?2:3))
    g.setIndex(this.idx)
    const obj=new T.Mesh(g,mat)
    obj.receiveShadow=receive;obj.matrixAutoUpdate=false
    parent.add(obj)
  }
}

function chevron(batch,o,u,v,w,h,color){
  const n=u.clone().cross(v)
  for(const d of [-1,1]){
    const axis=v.clone().multiplyScalar(h).addScaledVector(u,-d*w/2)
    const right=axis.clone().cross(n).normalize()
    batch.quad(o.clone().addScaledVector(u,d*w*.25),right,axis.clone().normalize(),w*.17,axis.length(),color)
  }
}
// Raised louvres around the damaged exhaust fan. The rotor texture is drawn
// once in its own frame, then spun about the actual wall normal.
function rotor(){
  return canvas(512,512,c=>{
    c.translate(256,256)
    const disk=(r,color)=>{
      c.fillStyle=color;c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.fill()
    }
    for(let i=0;i<10;i++){
      c.rotate(Math.PI*.2)
      const g=c.createLinearGradient(0,0,0,120)
      g.addColorStop(0,'#151d25');g.addColorStop(.45,'#4e6170');g.addColorStop(1,'#131d23')
      c.beginPath();c.moveTo(35,-12);c.lineTo(212,-9)
      c.quadraticCurveTo(269,24,205,115);c.lineTo(33,25)
      c.closePath();c.fillStyle=g;c.fill()
      c.strokeStyle='#7f8b93';c.lineWidth=2;c.stroke()
      c.strokeStyle='#ba6c34';c.lineWidth=8;c.beginPath()
      c.moveTo(187,-5);c.lineTo(176,95);c.stroke()
    }
    disk(61,'#25323e');disk(52,'#50646e');disk(44,'#151b1d');disk(28,'#cb7442')
    for(let i=0;i<8;i++){c.rotate(Math.PI*.25);c.fillStyle='#bdc8ca';c.fillRect(34,-3,6,6)}
  })
}

function exhaust(pos,u,t,H,r,normal,steel,lit,halo,parent,mat,blink){
  const y=Math.min(H*.33,13),c=pos(t,y,.25)
  steel.quad(c,u,Y,r*2.24,r*2.24,0x101921)
  for(let j=-9;j<=9;j++){
    const f=j/10
    const width=Math.sqrt(1-f*f)*1.88*r
    lit.quad(pos(t,y+f*r,.29),u,Y,width,.08*r,blink?0x9d4121:0x324556)
  }
  const blades=new T.Mesh(new T.PlaneGeometry(2*r,2*r),mat)
  blades.position.copy(pos(t,y,.43))
  blades.rotation.order='YXZ'
  blades.rotation.y=Math.atan2(normal.x,normal.z)
  parent.add(blades)
  for(let k=0;k<24;k++){
    const a=Math.PI*k/12,radial=u.clone().multiplyScalar(Math.cos(a)).addScaledVector(Y,Math.sin(a))
    const line=radial.clone().cross(normal)
    const f=pos(t,y,.5).addScaledVector(radial,r)
    steel.quad(f,line,radial,.315*r,.24*r,k%3===0?graphite:nickel)
    if(k%4===0)lit.quad(f.addScaledVector(normal,.01),line,radial,.18*r,.038*r,blink?amber:cyan)
    if(k%3===0)steel.quad(f.addScaledVector(normal,.02).addScaledVector(radial,-.47*r),line,radial,.045*r,1.06*r,ink)
  }
  halo.quad(pos(t,y,.55),u,Y,r*3.1,r*3.1,blink?0x8b4629:0x395668)
  return blades
}

// One static point buffer per sector. Local deterministic particle attributes
// and the simulation clock make an interrupted discharge freeze on pause.
function motes(){
  return new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{elapsed:{value:0}},
    vertexShader:`
      uniform float elapsed;
      attribute vec4 variant;
      varying vec4 tint;
      void main(){
        vec3 p=position;
        float size;
        vec3 rnd=variant.xyz;
        if(variant.w<0.){
          float phase=rnd.x*6.283+elapsed*(.5+rnd.z);
          p+=vec3(sin(phase),cos(.63*phase),sin(phase*.73))*.85;
          tint=vec4(.87,.94,1.,.12+.28*rnd.z*rnd.z);
          size=.09+.04*rnd.y;
        }else{
          float age=mod(elapsed+variant.w-rnd.x*.18,4.6);
          p+=vec3((rnd.x-.5)*5.,rnd.y*5.,(rnd.z-.5)*5.)*age;
          p.y-=8.*age*age;
          size=.13+rnd.y*.16;
          tint=vec4(4.,1.37+.8*rnd.z,.38,.96*(1.-smoothstep(.15,1.3,age)));
        }
        vec4 camera=modelViewMatrix*vec4(p,1.);
        float depth=-camera.z;
        tint.a*=smoothstep(2.,8.,depth)*(1.-smoothstep(41.,100.,depth));
        gl_PointSize=clamp(size*410./max(.1,depth),1.,8.);
        gl_Position=projectionMatrix*camera;
      }
    `,
    fragmentShader:`
      varying vec4 tint;
      void main(){
        vec2 p=2.*gl_PointCoord-1.;
        float a=clamp(1.-dot(p,p),0.,1.);
        gl_FragColor=vec4(tint.rgb,tint.a*a*a);
      }
    `
  })
}
function dust(parent,material,s,broken,index){
  const locations=[],variant=[],rnd=random(2137+index*68)
  const count=Math.ceil((s.n-s.s)*(s.e-s.w)/12)
  for(let k=0;k<count;k++){
    locations.push(s.w+(s.e-s.w)*rnd(),s.floor+(s.roof-s.floor)*rnd(),-s.s-(s.n-s.s)*rnd())
    variant.push(rnd(),rnd(),rnd(),-1)
  }
  for(const p of broken){
    const offset=rnd()*4.6
    for(let k=0;k<24;k++){
      locations.push(p.x,p.y,p.z)
      variant.push(rnd(),rnd(),rnd(),offset)
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(locations,3))
  geometry.setAttribute('variant',new T.Float32BufferAttribute(variant,4))
  parent.add(new T.Points(geometry,material))
}

function materials(){
  const tile=paintTile(),plate=paintTile(true)
  const grime=canvas(512,512,c=>{
    c.fillStyle='#b9b9b9';c.fillRect(0,0,512,512)
    const rng=random(9383)
    for(let i=0;i<37;i++){
      const x=rng()*512,y=rng()*512
      c.fillStyle=i%2?'#35363860':'#f7f5ee37'
      c.save()
      c.translate(x,y)
      c.rotate(rng()*6.283)
      c.scale(.4+rng(),.4+rng())
      c.beginPath()
      let size=10+rng()*51
      for(let k=0;k<28;k++){
        const a=k*Math.PI/14,r=size*(.67+.33*rng())
        c.lineTo(Math.cos(a)*r,Math.sin(a)*r*.53)
      }
      c.fill();c.restore()
    }
  })
  grime.repeat.set(.29,.29)
  const halo=canvas(128,128,c=>{
    const g=c.createRadialGradient(64,64,0,64,64,64)
    g.addColorStop(0,'#ffffffb8');g.addColorStop(.46,'#ffffff40');g.addColorStop(1,'#ffffff00')
    c.fillStyle=g;c.fillRect(0,0,128,128)
  })
  const additive=new T.MeshBasicMaterial({map:halo,vertexColors:true,transparent:true,opacity:.52,
    side:T.DoubleSide,blending:T.AdditiveBlending,depthWrite:false})
  additive.forceSinglePass=true
  return {
    deck:new T.MeshStandardMaterial({vertexColors:true,map:plate,roughnessMap:grime,roughness:.78,metalness:.37,bumpMap:plate,bumpScale:.23}),
    steel:new T.MeshStandardMaterial({map:tile,vertexColors:true,roughness:.68,metalness:.34}),
    lit:new T.MeshBasicMaterial({vertexColors:true,color:new T.Color(2.15,2.15,2.15),toneMapped:false}),
    paint:new T.MeshBasicMaterial({map:tile,vertexColors:true}),
    mark:new T.MeshBasicMaterial({map:signage(),vertexColors:true,alphaTest:.41}),
    rotor:new T.MeshBasicMaterial({map:rotor(),alphaTest:.5}),
    dust:motes(),halo:additive
  }
}

// Bake local pool lighting, water-darkened patches and contact occlusion onto
// a 1.6 metre surface grid. This keeps the light count independent of bay size.
function drawDeck(s,parent,mat,lights){
  const batch=new Batch()
  const solids=s.boxes.filter(b=>b.kind!=='floor'&&b.kind!=='roof'&&b.min.y<=s.floor)
  for(const slab of s.boxes.filter(b=>b.kind==='floor')){
    const {min,max}=slab
    const nx=Math.ceil((max.x-min.x)/mat.spacing),nz=Math.ceil((max.z-min.z)/mat.spacing)
    for(let k=0;k<=nz;k++)for(let j=0;j<=nx;j++){
      const x=min.x+(max.x-min.x)*j/nx,z=min.z+(max.z-min.z)*k/nz,y=max.y
      let dist=40
      for(const b of solids){
        const dx=Math.max(0,b.min.x-x,x-b.max.x),dz=Math.max(0,b.min.z-z,z-b.max.z)
        dist=Math.min(dist,dx*dx+dz*dz)
      }
      const shadow=(.31+.69*Math.min(1,Math.sqrt(dist)*.2))
      const stain=1+.14*Math.sin(.52*x+.18*z)+.17*Math.cos(x*.16-z*.33)
      const c=tint(0x516478,stain)
      for(const l of lights){
        const dx=x-l.x,dz=z-l.z
        const a=1-(dx*dx+dz*dz*1.64)/248
        if(a>0)c.add(tint(l.warm?l.hot?0xff884c:0xffb276:l.cold?0x68dce8:0xbddfff,.57*a*a))
      }
      c.multiplyScalar(shadow)
      const p=batch.pos.length/3
      batch.pos.push(x,y,z);batch.nor.push(0,1,0);batch.col.push(c.r,c.g,c.b);batch.uv.push(x*.122,z*.122)
      if(j&&k)batch.idx.push(p-nx-2,p-1,p,p-nx-2,p,p-nx-1)
    }
  }
  batch.finish(parent,mat.deck,true)
}
// Only the distant, unreachable ridgeline and clouds are painted. The stacks,
// signal lamps, cranes and decking in front of it are built in world space.
function skyline(parent,e,y,z,steel,lit,halo){
  const rng=random(1144)
  const map=canvas(2048,1024,c=>{
    const grad=c.createLinearGradient(0,0,0,900)
    for(const [at,col] of [[0,'#557799'],[.47,'#88b8d1'],[.66,'#ffc39d'],[.85,'#ffd391'],[1,'#d66042']])
      grad.addColorStop(at,col)
    c.fillStyle=grad;c.fillRect(0,0,2048,1024)
    for(let i=0;i<280;i++){
      c.fillStyle=rng()>.5?'#73567112':'#fff4db27'
      c.beginPath();c.ellipse(rng()*2048,rng()*630+150,30+rng()*192,rng()*19,.025,0,Math.PI*2);c.fill()
    }
    const sun=c.createRadialGradient(1095,690,10,1095,690,298)
    sun.addColorStop(0,'#fffeea');sun.addColorStop(.35,'#ffec9966');sun.addColorStop(1,'#ff973a00')
    c.fillStyle=sun;c.fillRect(640,250,1024,690)
    for(let i=0;i<4;i++){
      c.fillStyle=['#ad7a77','#957078','#63596a','#37475a'][i]
      c.beginPath();c.moveTo(0,1024)
      let n=0
      for(let x=0;x<=2048;x+=4){
        n=.89*n+8*rng()-4
        c.lineTo(x,737+i*23+22*Math.sin(x/66+i)+32*Math.cos(x/177+2*i)+n)
      }
      c.lineTo(2048,1024);c.fill()
      if(i>1)for(let k=0;k<115;k++){
        const x=rng()*2048,t=805+i*18-rng()*105
        c.fillRect(x,t,6+rng()*59,1024-t)
        if(rng()<.2)c.fillRect(x,t-rng()*109,3,121)
      }
    }
  })
  const horizon=new T.Mesh(new T.PlaneGeometry(225,112.5),
    new T.MeshBasicMaterial({map,fog:false,color:new T.Color(1.65,1.65,1.65)}))
  horizon.position.set(e+100,y+33,z)
  horizon.rotation.y=-Math.PI/2
  parent.add(horizon)
  const sun=new T.Mesh(new T.CircleGeometry(2,32),
    new T.MeshBasicMaterial({color:tint(0xffffcf,7),fog:false}))
  sun.rotation.y=-Math.PI/2
  sun.position.set(e+99,y+13,z+7.7)
  parent.add(sun)
  halo.quad(new V(e+98,y+13,z+7.7),Z,Y,36,36,0xffb558)
  for(const d of [-34,-27,18,32,36]){
    const x=e+59+rng()*18,h=18+rng()*20
    const base=new V(x,y,z+d),top=new V(x,y+h,z+d)
    steel.tube(base,top,1.54,0x3a485c,12)
    for(let j=0;j<4;j++){
      const p=top.clone().addScaledVector(Y,-5*j)
      steel.tube(p,p.clone().addScaledVector(Y,-1.88),1.57,oxide,12)
    }
    lit.box(top,.54,.31,.48,0xff360a)
    halo.quad(top.addScaledVector(X,-1.6),Z,Y,5,5,amber)
  }
  for(const d of [-18,36]){
    const x=e+58,t=y+18,dir=Math.sign(d)
    steel.box(new V(x,y+9,z+d),1.86,18,1.86,graphite,.32)
    steel.box(new V(x,t,z+d),3.26,2.6,4.32,oxide,.31)
    steel.box(new V(x,t+1,z+d),1.83,1.47,29,graphite,.19)
    for(const f of [-1,1])
      steel.tube(new V(x,t+4,z+d),new V(x,t+1,z+d+f*14),.19,ink)
    steel.box(new V(x,t+3,z+d),.63,4,.65,ink)
    steel.tube(new V(x,t,z+d-dir*11),new V(x,t-9,z+d-dir*11),.13,ink)
  }
  for(const side of [-8,8]){
    lit.box(new V(e+13,y+.02,z+side),27,.04,.32,cyan)
    for(let k=0;k<6;k++){
      const p=new V(e+6+k*6,y+.3,z+side*1.42)
      steel.box(p,2,.6,.86,ink);p.y+=.36
      lit.box(p,1.5,.19,.55,amber)
    }
  }
}

function decorate(s,index,materials,parent,shutter){
  const steel=new Batch(),paint=new Batch(),lit=new Batch(),label=new Batch(),halo=new Batch(),lights=[]
  const rng=random(1369+index),{w,e,floor,roof,entry,exit}=s
  const xSpan=e-w,dSpan=s.n-s.s,H=roof-floor
  const box=(x,y,z,width,height,depth,col,f)=>steel.box(new V(x,y,z),width,height,depth,col,f)
  function light(p,a,b,d,c,glow=true){
    lit.box(p,a,b,d,c)
    if(!glow)return
    if(a>=d){
      for(const sign of [1,-1])halo.quad(p.clone().addScaledVector(Z,sign*(d*.5+.02)),X,Y,a+3,b+2,c)
    }else{
      for(const sign of [1,-1])halo.quad(p.clone().addScaledVector(X,sign*(a*.5+.02)),N,Y,d+3,b+2,c)
    }
  }
  const rotors=[],broken=[]
  const hot=[2,4,8,10,13].includes(index)
  const cold=[5,7,11,12].includes(index)
  const tones=[0xcf6f32,0x598590,0x92483a,0x738b98,0xe59638,0x587376]
  for(const b of s.boxes){
    const {kind,min,max}=b,p=b.getCenter(new V()),{x,y,z}=p,size=b.getSize(new V())
    const a=size.x,h=size.y,d=size.z
    if(kind==='floor'||kind==='barrier')continue
    if(kind==='wall'||kind==='roof'){
      steel.box(p,a,h,d,kind==='roof'?0x354655:hot?0xa89181:cold?0x6896a6:0x8095a5,.125)
      continue
    }
    if(kind==='deck'){
      steel.box(p,a,h,d,0x657781,.18)
      box(x,min.y+.11,z,a+.16,.22,d+.16,ink)
      box(x,max.y-.37,z,a+.13,.36,d+.13,safety)
      for(let j=0;j<a-2;j+=8)for(const f of [min.z,max.z])
        light(new V(min.x+j+1,y,f),1,.19,.16,amber,false)
      continue
    }
    const accent=tones[Math.floor(rng()*tones.length)]
    if(kind==='cargo'){
      steel.box(p,a,h,d,accent,.19)
      const rows=Math.ceil(h/5),cols=Math.ceil(a/9),depth=Math.ceil(d/12)
      for(let i=0;i<=cols;i++)for(let j=0;j<=depth;j++)
        box(min.x+i*a/cols,y,min.z+j*d/depth,.37,h+.18,.38,ink)
      for(let i=0;i<=rows;i++)for(const sign of [-1,1]){
        box(x,min.y+i*h/rows,z+d*sign*.5,a+.38,.25,.38,graphite)
        box(x+a*sign*.5,min.y+i*h/rows,z,.38,.25,d+.38,graphite)
      }
      for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
        const u=min.x+(i+.5)*a/cols,v=min.y+(j+.5)*h/rows
        const main=tint(rng()>.7?tones[index%6]:accent,1.53)
        box(u,v,max.z,a/cols-.37,h/rows-.3,.24,main,.22)
        for(const sign of [-1,1])box(u+sign*a*.25/cols,v,max.z+.2,.16,h/rows-.33,.13,nickel)
        if((j+i+index)%3===0)label.quad(new V(u,v+.3,max.z+.24),X,Y,Math.min(3.1,a/cols*.44),.82,0xe8dacb,index+19)
        else {
          const sgn=i%2?1:-1
          label.quad(new V(u+sgn*.54,v-.25,max.z+.24),X,Y,1.43,.57,0xefa952,38)
          box(u,v+.29,max.z+.1,a/cols*.39,.19,.24,graphite)
        }
        box(u,v,min.z-.12,a/cols-.33,h/rows-.27,.29,main,.24)
        if(j===rows-1){
          lit.box(new V(u,max.y-.38,max.z+.14),1.08,.16,.13,amber)
          halo.quad(new V(u,max.y-.33,max.z+.25),X,Y,3.37,1.53,amber)
        }
      }
      for(const sign of [-1,1]){
        const side=x+(a/2+.12)*sign
        for(let k=1;k<d;k+=1.8)box(side,y,min.z+k,.23,h-.15,.35,accent)
        label.quad(new V(side+.12*sign,max.y-1.1,z),N.clone().multiplyScalar(sign),Y,Math.min(6,d*.7),1.52,0xddaa75,38)
      }
      continue
    }
    const tank=kind==='pipeline'||kind==='tower'
    steel.box(p,a,h,d,graphite,.18)
    box(x,min.y+.76,z,a+.53,1.52,d+.5,ink)
    box(x,max.y-.86,z,a+.42,1.72,d+.42,accent)
    // Cast housings around roller presses, power cabinets and riser pipes.
    for(const sign of [-1,1]){
      const front=z+d*sign*.5,side=x+a*sign*.5
      const u=X.clone().multiplyScalar(sign),v=N.clone().multiplyScalar(sign)
      for(const px of [min.x+.76,max.x-.76]){
        box(px,y,front,1.53,h,.56,0x829499)
        box(px,y,front+.33*sign,.71,h,.19,graphite)
        box(px,min.y+h*.71,front+.42*sign,1.08,h*.27,.18,accent)
        light(new V(px,min.y+2.7,front+.56*sign),.19,1.69,.16,amber,false)
      }
      if(tank&&a>6){
        const pipes=Math.max(2,Math.floor(a/3.8))
        for(let i=0;i<pipes;i++){
          const px=min.x+1.4+(a-2.8)*(i+.5)/pipes
          steel.tube(new V(px,min.y,front-sign*.26),new V(px,max.y,front-sign*.26),.87,i%2?accent:nickel,12)
          for(const t of [.12,.63,.81])box(px,min.y+h*t,front+.31*sign,1.79,.22,.84,ink)
        }
      }else if(a>5){
        for(let j=2;j<h*.46;j+=1.3)box(x,min.y+j,front+.12*sign,a-3.1,.58,.29,0x72899a)
        box(x,min.y+h*.69,front+.23*sign,a-3,h*.34,.3,accent,.17)
        const width=Math.min(a-3.5,h*.98)
        label.quad(new V(x,min.y+h*.69,front+.41*sign),u,Y,width,width*.25,0xffedd8,19+index)
        light(new V(x,min.y+h*.51,front+.42*sign),a-3.2,.17,.18,0xffd69d)
      }
      for(let j=1.1;j<d;j+=5){
        box(side,y,min.z+j,.52,h,.72,0x869ba5)
        if(j<4||kind==='press')light(new V(side+.32*sign,min.y+2,min.z+j),.11,1.4,.29,amber,false)
      }
      for(const t of [.21,.31,.51])steel.tube(new V(side+.09*sign,min.y+h*t,min.z),new V(side+.09*sign,min.y+h*t,max.z),.24,t===.31?oxide:nickel)
      if(d>5){
        const width=Math.min(d*.8,12)
        label.quad(new V(side+.38*sign,min.y+h*.66,z),v,Y,width,width*.23,0xf2c080,38)
      }
    }
  }

  // Walls have independent local tangent axes. Keep wells for actual openings.
  for(const edge of ['N','E','S','W']){
    const normal=out[edge].clone().negate(),u=Y.clone().cross(normal)
    const length=normal.z?xSpan:dSpan
    const origin=new V((w+e)/2,floor,-(s.n+s.s)/2)
      .addScaledVector(normal,1-(normal.z?dSpan:xSpan)*.5)
    const pos=(t,v,q=0)=>origin.clone().addScaledVector(u,t).addScaledVector(Y,v).addScaledVector(normal,q)
    const door=exit.edge===edge?exit:entry?.edge===edge?entry:null
    const dt=door?door.position.clone().sub(origin).dot(u):0
    const dims=(a,h,d)=>normal.z?[a,h,d]:[d,h,a]
    const trim=(t,v,q,a,h,d,c)=>steel.box(pos(t,v,q),...dims(a,h,d),c)
    const spans=door?[[-length/2,dt-door.width/2],[dt+door.width/2,length/2]]:[[-length/2,length/2]]
    for(const [start,end] of spans){
      const n=Math.ceil((end-start)/15),stride=(end-start)/n
      if(stride<1)continue
      trim((start+end)/2,1.3,0,end-start,2.6,.38,graphite)
      trim((start+end)/2,2.6,.04,end-start,.34,.4,oxide)
      for(let k=0;k<n;k++){
        const t=start+k*stride+1.16
        trim(t,H*.5,.09,1.94,H,.43,ink)
        trim(t,H*.5,.28,1.39,H,.4,nickel)
        trim(t,3.1,.34,1.76,6.2,.39,graphite)
        trim(t,2.9,.41,1.79,1.63,.42,oxide)
        light(pos(t,5.41,.59),...dims(1.59,.46,.19),k%3?amber:cyan)
        if(k===Math.floor(n/2)&&stride>=12&&H>=26&&rotors.length<2){
          const turbine=exhaust(pos,u,t+stride*.49,H,stride*.374,normal,steel,lit,halo,parent,materials.rotor,hot)
          rotors.push(turbine)
        }else if(k%3===0&&stride>9)
          label.quad(pos(t+stride*.44,H*.31,.24),u,Y,stride*.65,stride*.16,0xe7ebed,19+index)
        if(k%3===1&&stride>9){
          trim(t+stride*.45,H*.36,.05,stride*.69,4,.35,ink)
          for(let j=0;j<5;j++)trim(t+stride*.45,H*.36+j*.68-1.36,.23,stride*.69,.29,.39,nickel)
        }
      }
      for(let j=0;j<4;j++){
        const r=j===3?.61:.39,y=H*.56+(j===3?4.2:1.07*j)
        steel.tube(pos(start,y),pos(end,y),r,j===0?oxide:j===2?graphite:nickel)
        for(let k=start+3;k<end;k+=13)
          steel.tube(pos(k-.13,y),pos(k+.13,y),r+.11,ink)
      }
      // Broken trunk, a hanging end and bent conduit.
      if(end-start>30){
        const t=(start+end)*.5
        steel.tube(pos(start,H*.85),pos(t,H*.85),.32,oxide)
        steel.tube(pos(t,H*.85),pos(t+4,H*.71,.33),.32,oxide)
        for(const q of [-1,1]){
          steel.tube(pos(t+4,H*.71,.33),pos(t+4+q,H*.63,.42),.06,ink)
          steel.tube(pos(t+4+q,H*.63,.42),pos(t+4,H*.53,.41),.05,oxide)
        }
        broken.push(pos(t+4,H*.53,.41))
        steel.tube(pos(t+8,H*.85),pos(end,H*.85),.32,oxide)
      }
    }
    if(!door)continue
    const a=door.width,h=door.top-door.bottom,mid=door.bottom-floor+h*.5
    for(const sign of [1,-1]){
      const t=dt+(a*.5+.78)*sign
      trim(t,mid,.22,1.51,h,.87,ink)
      light(pos(t,mid,.7),...dims(.33,h*.93,.12),door.barrierId?amber:cyan)
      for(const f of [-.36,0,.36])label.quad(pos(t,mid+h*f,.84),u,Y,1.39,.84,0xffffff,38)
    }
    const wt=Math.min(17,a)
    label.quad(pos(dt,mid+h/2+2.29,.43),u,Y,wt,wt*.25,0xffffff,door===exit?index+1:index-1)
    light(pos(dt,mid+h*.5,.41),...dims(a,.21,.12),cyan)
    const rise=door.bottom-floor
    if(rise>0){
      label.quad(pos(dt,rise*.35,.13),u,Y,11.6,2.86,0xffffff,39)
      for(const q of [-1,0,1])chevron(lit,pos(dt+q*5.2,rise*.73,.16),u,Y,3.89,1.7,cyan)
      label.quad(pos(dt,rise-.53,.12),u,Y,a,.92,0xffffff,38)
    }
    if(door.barrierId){
      const body=new Batch(),strips=new Batch(),signage=new Batch()
      body.box(pos(dt,mid,-.5),...dims(a,h,1),0x93432a,.16)
      for(const sign of [-1,1]){
        const t=dt+a*.25*sign
        body.box(pos(t,mid,.04),...dims(a*.46,h*.94,.12),ink)
        for(let k=0;k<6;k++)body.box(pos(t,mid+(k-2.5)*h/6.4,.12),...dims(a*.43,h*.13,.12),oxide)
        strips.box(pos(t,mid+h*.13,.19),...dims(a*.39,.23,.09),0xff3314)
        signage.quad(pos(t,mid-h*.28,.23),u,Y,a*.43,1.3,0xffffff,38)
      }
      signage.quad(pos(dt,mid,.25),u,Y,11.2,2.8,0xffffff,40)
      body.finish(shutter,materials.steel)
      strips.finish(shutter,materials.lit)
      signage.finish(shutter,materials.mark)
    }
  }

  // Gantries, overhead diffuse strip lights and pockets of suspended dust.
  const nx=Math.ceil(xSpan/30),nz=Math.ceil(dSpan/22),dx=xSpan/nx,dz=dSpan/nz
  for(let i=0;i<nz;i++){
    const z=-s.s-(i+.5)*dz
    box(w+xSpan*.5,roof-.37,z,xSpan,.69,1.32,ink)
    box(w+xSpan*.5,roof-.71,z,xSpan,.18,1.82,graphite)
    for(let j=0;j<nx;j++){
      const x=w+(j+.5)*dx,wide=dx*.57
      box(x,roof-.51,z,wide+1.31,.92,4.36,0x8396a2)
      box(x,roof-.92,z,wide+1,.46,3.6,ink)
      if(rng()<.11)continue
      const warm=hot?(i+j)%4!==0:cold?false:(i*3+j+index)%5===3,c=warm?0xffb066:cold?0x72e5ee:0xb9edff
      for(let k=0;k<4;k++)lit.box(new V(x,roof-1.18,z+(k-1.5)*.77),wide,.12,.57,c)
      halo.quad(new V(x,roof-1.31,z),X,Z,wide+9,11,c)
      halo.quad(new V(x,roof-1.33,z),X,Y,wide+10,7,c)
      halo.quad(new V(x,roof-1.33,z),N,Y,14,7,c)
      if((i+j+index)%2===0){
        const axis=new V(.18,1,-.12).normalize()
        for(const dir of [X,Z])halo.quad(new V(x-H*.086,floor+H*.52,z+H*.06),dir,axis,wide+9,H,warm?0x7d4318:0x425e70)
      }
      lights.push({x,z,warm,hot,cold})
    }
  }
  for(let j=0;j<nx;j++){
    const x=w+(j+.9)*dx
    steel.tube(new V(x,roof-.18,-s.s),new V(x,roof-.18,-s.n),.68,j%2?oxide:nickel)
    steel.tube(new V(x+1.62,roof-.2,-s.s),new V(x+1.62,roof-.2,-s.n),.48,graphite)
  }
  const path=(points,secondary=false)=>{
    let a=(entry?entry.position.clone():new V(0,0,14)).setY(floor+(secondary?.019:.025))
    for(const p of [...points,exit.position]){
      const b=p.clone().setY(a.y),v=b.clone().sub(a),n=v.length()
      if(n<.01)continue
      v.normalize()
      const center=a.clone().lerp(b,.5),u=v.clone().cross(Y)
      const margin=secondary?2.39:3.72
      for(const side of [1,-1]){
        const lane=center.clone().addScaledVector(u,side*margin)
        paint.quad(lane,u,v,.2,n,secondary?0xec8733:0xfab53c)
        paint.quad(lane.clone().addScaledVector(u,side*.28),u,v,.06,n,0xffedcb)
        for(let j=1;j<n-1;j+=5)
          paint.quad(a.clone().addScaledVector(v,j).addScaledVector(u,side*(margin-.4)),u,v,.27,.93,0xd5e0dc)
      }
      for(let j=6;j<n-3;j+=14){
        const tip=a.clone().addScaledVector(v,j)
        chevron(paint,tip,u,v,3.3,1.26,secondary?0xe2a265:0xc6ebf8)
        chevron(lit,tip.addScaledVector(v,1.5),u,v,3.3,1.26,secondary?amber:cyan)
      }
      a=b
    }
  }
  path(s.path)
  if(s.fork)path(s.fork,true)
  if(exit.barrierId==='final')skyline(parent,e,floor,-exit.at,steel,lit,halo)
  dust(parent,materials.dust,s,broken,index)
  drawDeck(s,parent,materials,lights)
  steel.finish(parent,materials.steel,true)
  label.finish(parent,materials.mark)
  lit.finish(parent,materials.lit)
  halo.finish(parent,materials.halo)
  paint.finish(parent,materials.paint)
  return rotors
}

let factory
export function renderStage(scene,stage,lightweight=false){
  if(!factory){
    const mat=materials(),root=new T.Group()
    mat.spacing=lightweight?3:1.6
    const groups=stage.sectors.map((s,i)=>{
      const parent=new T.Group(),gate=new T.Group()
      parent.add(gate);root.add(parent)
      const rotors=decorate(s,i,mat,parent,gate)
      return {parent,gate,rotors}
    })
    factory={root,groups,dust:mat.dust}
  }
  scene.add(factory.root)
  return function display(p,open,time=0){
    factory.dust.uniforms.elapsed.value=time
    const sector=stage.sectorAt(p),index=stage.sectors.indexOf(sector)
    // No geometry can be seen through a solid shutter.
    const stop=stage.sectors.findIndex((s,i)=>i>=index&&s.exit.barrierId&&!open.has(s.exit.barrierId))
    for(const [i,s] of stage.sectors.entries()){
      const {parent,gate,rotors}=factory.groups[i]
      const dx=Math.max(s.w-p.x,p.x-s.e,0),dz=Math.max(s.s+p.z,-s.n-p.z,0)
      parent.visible=(stop<0||i<=stop)&&Math.abs(index-i)<=3&&dx*dx+dz*dz<=218*218
      gate.visible=!open.has(s.exit.barrierId)
      if(parent.visible)for(const [k,fan] of rotors.entries())
        fan.rotation.z=time*(k===0?.413:-.269)
    }
  }
}
