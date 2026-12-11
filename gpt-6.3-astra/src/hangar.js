import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

export function texture(w,h,draw){
 const el=document.createElement('canvas')
 el.width=w;el.height=h
 draw(el.getContext('2d'),w,h)
 const map=new T.CanvasTexture(el)
 map.colorSpace=T.SRGBColorSpace
 map.anisotropy=4
 return map
}
export function halo(){
 return texture(128,128,c=>{
  const grad=c.createRadialGradient(64,64,0,64,64,64)
  for(const [t,v] of [[0,1],[.12,.56],[.33,.19],[.65,.05],[1,0]])grad.addColorStop(t,'rgba(255,255,255,'+v+')')
  c.fillStyle=grad;c.fillRect(0,0,128,128)
 })
}
export function garage(scene,lightMap){
 const camera=new T.PerspectiveCamera(29,1,.1,80)
 camera.position.set(0,3.34,-10.4)
 camera.lookAt(0,2.08,0)
 scene.fog=new T.FogExp2(0x395068,.029)
 scene.background=new T.Color(0x35485b)
 const warm=0xff6924, cool=0xaff2ff
 const key=new T.DirectionalLight(0xffeddd,2.45)
 key.position.set(4,7,-4)
 key.castShadow=true
 Object.assign(key.shadow.camera,{left:-4,right:4,top:4,bottom:-4,near:.1,far:18})
 key.shadow.mapSize.set(1024,1024)
 key.shadow.bias=-.0004;key.shadow.normalBias=.018
 const rim=new T.DirectionalLight(0x63ccff,4.2)
 rim.position.set(-2,3,3)
 const kicker=new T.PointLight(0xff712e,16,7)
 kicker.position.set(3,2.2,2)
 scene.add(new T.HemisphereLight(0xd9ebff,0x64758e,.85),key,rim,kicker)
 let seed=781
 const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
 const hangar=new T.Group()
 scene.add(hangar)
 hangar.rotation.y=.13
 const batches=[[],[]]
 const metal=0x1b232e,dark=0x090f17,panel=0x303d49
 const place=(geo,color,x,y,z,rx=0,ry=0,rz=0,glow=false)=>{
   geo.rotateX(rx);geo.rotateZ(rz);geo.rotateY(ry)
   geo.translate(x,y,z)
   const n=geo.attributes.position.count,arr=new Float32Array(n*3)
   const tint=new T.Color(color)
   if(glow)tint.multiplyScalar(3)
   for(let i=0;i<n;i++)tint.toArray(arr,3*i)
   geo.setAttribute('color',new T.BufferAttribute(arr,3))
   batches[glow?1:0].push(geo)
 }
 const box=(x,y,z,w,h,d,col=metal,yaw=0,tilt=0,lit=false)=>place(new T.BoxGeometry(w,h,d),col,x,y,z,0,yaw,tilt,lit)
 const disk=(y,r,h,col)=>place(new T.CylinderGeometry(r,r,h,96),col,0,y,0)
 const ring=(y,r,w,c,lit=false,a=0,b=Math.PI*2)=>place(new T.RingGeometry(r,r+w,128,1,a,b),c,0,y,0,-Math.PI/2,0,0,lit)
 const light=(x,y,z,w,h,c,intensity=1)=>{
   box(x,y,z,w,h,.09,c,0,0,true)
   const flare=new T.Sprite(new T.SpriteMaterial({map:lightMap,color:c,blending:T.AdditiveBlending,transparent:true,opacity:.65*intensity,depthWrite:false,fog:false}))
   flare.position.set(x,y,z-.12)
   flare.scale.set(w*2+h*3+.6,h*3+w+.5,1)
   hangar.add(flare)
 }
 box(0,-.65,4,56,.6,55,dark)
 for(const z of [7,14,21]){
   for(const s of [-1,1]){
     const x=s*(z===7?6:9)
     box(x,5,z,1.45,15,1,dark)
     for(const dx of [-.65,.65])box(x+dx,4,z-.56,.14,14,.42,panel)
     for(let i=0;i<8;i++)box(x,.75+i*1.56,z-.61,1.23,1.32,.16,metal,0,.14)
     for(let i=0;i<4;i++)light(x+s*.47,1+2.25*i,z-.85,.06,1.76,i===0?warm:cool)
     box(x*.78,7.8,z,1,5.3,1,dark,0,s*.85)
     for(let i=0;i<6;i++){
       const x2=x+s*(1+.28*i)
       place(new T.CylinderGeometry(.113,.113,12,10),i===2?0x974320:metal,x2,5,z)
       for(const y of [1,2,5,8])box(x2,y,z,.29,.12,.29,panel)
     }
     for(let i=0;i<5;i++)box(x+s*(2.5+i*2.42),4,z+1,2.28,11,.35,metal)
   }
   for(let i=-6;i<=6;i++){
     box(i*2,7.24,z,.23,2.84,.25,metal,0,i%2?.78:-.78)
     if(i%2)light(i*2,6.11,z-.31,1.7,.12,cool)
   }
   for(const y of [6,8.4])box(0,y,z,32,.43,.6,dark)
 }
 for(const s of [-1,1]){
    for(let i=0;i<8;i++)box(s*(4.8+i*1.6),2,15,1.52,9,2,panel)
    box(5.4*s,3,12,1.6,9,.55,dark)
    for(let j=0;j<4;j++){
       box(5.5*s,2.5+j,11.65,1.7,.24,.26,panel)
       light(4.44*s,.72+j*1.48,11.6,.11,1.3,cool)
    }
    for(let i=0;i<4;i++)light(s*(5.6+i*2.7),3.86,5.6,1.8,.08,cool,.7)
    for(let i=0;i<9;i++)box(s*(4+i*1.25),3.33,5.6,.037,.98,.04,0xe57321)
    for(let y of [3.79,3.26,2.9])box(9*s,y,5.6,10,.045,.05,0xe57822)
    box(9*s,2.74,6.55,10,.32,2.15,dark)
    for(let i=0;i<12;i++){
      const x=s*(4+rand()*8),z=2+rand()*3
      box(x,.5,z,.7+rand(),1.5+rand(),1,dark)
      for(let j=0;j<4;j++)box(x,.26+j*.29,z-.54,.9,.12,.1,metal)
      if(i%3===0)light(x,1.54,z-.57,.21,.084,warm)
    }
    for(let j=0;j<4;j++){
      const path=new T.CatmullRomCurve3([new T.Vector3(s*11,9+j,6),new T.Vector3(s*6,5+j*.24,5),new T.Vector3(s*3,6.8+j*.1,9),new T.Vector3(s*1,9,14)])
      place(new T.TubeGeometry(path,24,.027+j*.008,6,false),dark,0,0,0)
    }
 }
 box(0,4,20,19,12,.45,dark)
 for(let j=0;j<22;j++)box(0,j*.44,19.65,13,.38,.23,metal)
 for(let j=0;j<8;j++){
   box(0,8.4,2*j,9,.12,.8,dark)
   light(0,8.27,j*2,3.2,.07,cool)
 }
 for(const x of [-3.65,3.65]){
    light(x,5.46,8,.98,.12,cool)
    light(x,5.25,8,.98,.074,cool)
    const shafts=new T.Mesh(new T.PlaneGeometry(5,6),new T.ShaderMaterial({
     transparent:true,depthWrite:false,blending:T.AdditiveBlending,
     vertexShader:'varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
     fragmentShader:`varying vec2 v;
       void main(){float f=abs(v.x-.5)/(.55-v.y*.39);
       float s=pow(max(0.,1.-f),2.)*(.8+.2*sin(f*23.))*v.y*v.y;
       gl_FragColor=vec4(.36,.76,1.,.58*s);}`}))
    shafts.position.set(x,2.36,7.5);hangar.add(shafts)
 }
 // Machined turntable and concentric warning lamps.
 disk(-.216,4.35,.37,dark);disk(-.13,3.24,.254,metal)
 for(const [r,w,c,l] of [[1.94,.018,panel],[2.09,.024,0xd88545],[2.19,.17,dark],[2.46,.008,0xbacee1],[2.93,.115,dark],[3.11,.08,panel],[3.32,.031,warm,true],[3.54,.14,metal],[3.89,.056,dark],[4.28,.04,warm,true]]){
   ring(r<3.24?0:-.026,r,w,c,l)
 }
 for(let j=0;j<80;j++){
   const a=j*Math.PI/40
   ring(.002,2.215,.113,j%10<4?warm:panel,j%10<4,a,.061)
   ring(-.023,3.69,.33,j%2===0?0xaf5826:metal,false,a,.062)
   if(j%4===0)ring(.004,2.938,.077,cool,true,a,.177)
   const x=Math.sin(a),z=Math.cos(a)
   box(2.64*x,0,2.64*z,.018,.009,.43,dark,a)
   if(!(j%5))box(1.09*x,0,1.09*z,.014,.006,2.16,dark,a)
 }
 for(const [i,b] of batches.entries()){
   const mat=i?new T.MeshBasicMaterial({vertexColors:true}):new T.MeshStandardMaterial({vertexColors:true,metalness:.35,roughness:.82,envMapIntensity:.15})
   const mesh=new T.Mesh(mergeGeometries(b),mat)
   mesh.receiveShadow=true;hangar.add(mesh)
   b.forEach(g=>g.dispose())
 }
 const ao=texture(256,256,c=>{
   const grad=c.createRadialGradient(128,128,0,128,128,128)
   grad.addColorStop(0,'rgba(0,0,0,.94)');grad.addColorStop(.52,'rgba(0,0,0,.73)');grad.addColorStop(1,'rgba(0,0,0,0)')
   c.fillStyle=grad;c.fillRect(0,0,256,256)
 })
 const shadow=new T.Mesh(new T.PlaneGeometry(4.5,2.8),new T.MeshBasicMaterial({map:ao,transparent:true,depthWrite:false}))
 shadow.position.y=.012;shadow.rotation.x=-Math.PI/2;scene.add(shadow)
 const dust=new T.BufferGeometry()
 const a=[]
 for(let i=0;i<700;i++)a.push(rand()*20-10,rand()*9-1,rand()*14-5)
 dust.setAttribute('position',new T.Float32BufferAttribute(a,3))
 const motes=new T.Points(dust,new T.PointsMaterial({map:lightMap,color:0xffac69,size:.047,transparent:true,opacity:.92,depthWrite:false,blending:T.AdditiveBlending}))
 scene.add(motes)
 return {camera,resize(w,h){
   camera.fov=Math.max(29,47*h/w)
   camera.setViewOffset(w,h,-w*.085,-h*.012,w,h)
 },update(t){motes.position.y=Math.sin(t*.15)*.56;motes.rotation.y=t*.022}}
}
