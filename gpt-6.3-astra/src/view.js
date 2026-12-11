import * as T from 'three'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {garage,halo,texture} from './hangar.js'
import {renderStage} from './stage.js'
import {createEnemy,createMech} from './koala.js'
import {movement} from './motion.js'

const V=T.Vector3,up=new V(0,1,0),axis=new V(0,0,1)
function effects(scene,map){
  const pool=[],geo=new T.SphereGeometry(1,8,6)
  let n
  function dot(a,r,color,b=null,glow=false){
    if(!pool[n]){
      const mesh=new T.Mesh(geo,new T.MeshBasicMaterial())
      const light=new T.Sprite(new T.SpriteMaterial({map,depthWrite:false,blending:T.AdditiveBlending}))
      scene.add(mesh,light)
      pool.push({mesh,light})
    }
    const {mesh,light}=pool[n++]
    mesh.visible=true
    mesh.position.copy(a)
    mesh.scale.setScalar(r)
    mesh.material.color.set(color).multiplyScalar(4)
    if(b){
      mesh.position.lerp(b,.5)
      mesh.scale.z=Math.max(r,b.distanceTo(a)/2)
      mesh.quaternion.setFromUnitVectors(axis,b.clone().sub(a).normalize())
    }
    light.visible=!!glow
    if(glow){
      light.position.copy(a)
      light.material.color.set(color).multiplyScalar(2)
      light.scale.setScalar(r*13)
    }
  }
  return g=>{
    n=0
    for(const b of g.bullets){
      const missile=b.weapon==='missile',a=b.position
      const end=a.clone().addScaledVector(b.velocity,missile?-.08:-.036)
      dot(a,missile?.18:b.enemy?.13:.082,b.enemy?0xff3515:missile?0x56ebff:0xffbc42,end,true)
      if(missile)dot(a,.29,0xff9e29,end.clone().lerp(a,.69),true)
    }
    for(const e of g.events){
      const age=g.time-e.time
      if(e.type==='beam'){
        if(age<.14){
          dot(e.point,.16*(1-age/.14),0x27ffff,e.to,true)
          dot(e.to,.44*(1-age/.14),0x67ffff,null,true)
        }
        continue
      }
      const kill=e.type==='kill',k=kill?4:1
      const f=1-age/(kill?.8:.22)
      if(f<=0)continue
      dot(e.point,k*.48*f,kill?0xff7011:0xffab44,null,true)
      for(let j=0;j<(kill?30:7);j++){
        const ray=new V(Math.sin(j*139),Math.cos(j*43)+.35,Math.sin(j*78))
        const a=e.point.clone().addScaledVector(ray,k*(1-f)*(1+.41*Math.sin(j)))
        a.y-=age*age*6
        dot(a,k*.07*f,j%3?0xff8722:0xffea92,a.clone().addScaledVector(ray,k*.36*f))
      }
    }
    for(;n<pool.length;n++)pool[n].mesh.visible=pool[n].light.visible=false
  }
}
// HDR highlights are separated at quarter resolution before the final film curve.
function post(renderer){
 const hdr=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,samples:4})
 const bloom=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false})
 const cam=new T.OrthographicCamera(-1,1,1,-1,0,1)
 const plane=new T.Mesh(new T.PlaneGeometry(2,2))
 const uniforms={source:{value:hdr.texture},shine:{value:bloom.texture},px:{value:new T.Vector2()}}
 function pass(fragmentShader){
  return new T.ShaderMaterial({uniforms,depthTest:false,depthWrite:false,
    vertexShader:'varying vec2 p;void main(){p=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:'varying vec2 p; uniform sampler2D source,shine; uniform vec2 px;'+fragmentShader})
 }
 const extract=pass(`void main(){
  vec3 col=vec3(0.);
  for(int i=0;i<12;i++){
    float a=float(i)*2.39996;
    vec2 d=vec2(cos(a),sin(a))*sqrt(float(i))*px*2.;
    col+=max(texture2D(source,p+d).rgb-1.1,vec3(0.));
  }
  gl_FragColor=vec4(col/12.,1.);
 }`)
 const blend=pass(`void main(){
  vec3 col=texture2D(source,p).rgb;
  vec3 light=texture2D(shine,p).rgb*.4;
  for(int i=0;i<8;i++){
    float a=float(i)*.785398;
    light+=texture2D(shine,p+vec2(cos(a),sin(a))*px*7.).rgb*.075;
  }
  col=(col+light*.34)*(1.-.47*dot(p-.5,p-.5));
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.54)-.5)*.018;
 }`)
 return {
   resize(w,h){
     hdr.setSize(w,h);bloom.setSize(Math.ceil(w/4),Math.ceil(h/4));uniforms.px.value.set(1/w,1/h)
   },
   draw(scene,camera){
     renderer.setRenderTarget(hdr);renderer.render(scene,camera)
     plane.material=extract;renderer.setRenderTarget(bloom);renderer.render(plane,cam)
     plane.material=blend;renderer.setRenderTarget(null);renderer.render(plane,cam)
   }
 }
}
// Raster-only implementation for software WebGL. Keep the baked local lights,
// mipmapped plate textures and fog, move directional shading to the vertices.
function lowCostArmor(){
 return new T.ShaderMaterial({
  vertexColors:true,
  vertexShader:`
   attribute vec3 surface;
   varying vec3 tint;
   void main(){
     vec4 v=modelViewMatrix*vec4(position,1.);
     vec3 n=normalMatrix*normal;
     float base=max(0.,dot(n,vec3(.34,.91,.23)));
     float rim=pow(1.-max(0.,dot(n,normalize(-v.xyz))),3.);
     float spec=pow(max(0.,dot(n,normalize(vec3(.32,.53,.77)))),9.);
     vec3 c=color*(vec3(.54,.68,.85)+vec3(.75,.68,.62)*base+surface.z*1.45)+.15*spec+rim*.15;
     tint=mix(sqrt(c),vec3(.357,.463,.526),smoothstep(42.,195.,-v.z));
     gl_Position=projectionMatrix*v;
   }`,
   fragmentShader:'varying vec3 tint; void main(){ gl_FragColor=vec4(tint,1.); }'
 })
}
function lowCostSurface(map){
 map.anisotropy=1
 return new T.ShaderMaterial({
   uniforms:{plate:{value:map}},vertexColors:true,
   vertexShader:`
   varying vec3 tint;
   varying vec2 st;
   varying float haze;
   void main(){
     st=uv;
     float key=max(0.,dot(normal,normalize(vec3(14.,38.,9.))));
     tint=color*(vec3(.46,.52,.60)+vec3(.67,.62,.55)*key);
     vec4 v=modelViewMatrix*vec4(position,1.);
     haze=smoothstep(42.,195.,-v.z);
     gl_Position=projectionMatrix*v;
   }`,
   fragmentShader:`
   uniform sampler2D plate;
   varying vec3 tint;
   varying vec2 st;
   varying float haze;
   void main(){
     vec3 albedo=tint*texture2D(plate,st).rgb;
     gl_FragColor=vec4(mix(sqrt(albedo),vec3(.357,.463,.526),haze),1.);
   }`
 })
}
export function createView(canvas,stage){
 const renderer=new T.WebGLRenderer({canvas,powerPreference:'high-performance'})
 const gl=renderer.getContext()
 const info=gl.getExtension('WEBGL_debug_renderer_info')
 const software=!!(info&&/swiftshader|llvmpipe|software/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)))
 let fence=null
 renderer.toneMapping=T.ACESFilmicToneMapping
 renderer.toneMappingExposure=1.13
 renderer.shadowMap.enabled=true
 renderer.shadowMap.type=T.PCFShadowMap
 const pmrem=new T.PMREMGenerator(renderer),room=new RoomEnvironment()
 const env=pmrem.fromScene(room).texture
 pmrem.dispose();room.dispose()
 const bay=new T.Scene(),world=new T.Scene()
 bay.environment=world.environment=env
 bay.environmentIntensity=.51;world.environmentIntensity=.4
 const fast=software?lowCostArmor():null
 const map=halo(),hangar=garage(bay,map),pipeline=post(renderer)
 const shade=texture(128,128,c=>{
   const grad=c.createRadialGradient(64,64,0,64,64,64)
   for(const [r,a] of [[0,.87],[.4,.72],[.72,.32],[1,0]])grad.addColorStop(r,'rgba(0,0,0,'+a+')')
   c.fillStyle=grad;c.fillRect(0,0,128,128)
 })
 const shadow=new T.Mesh(new T.PlaneGeometry(4.8,3.6),new T.MeshBasicMaterial({
   map:shade,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1
 }))
 shadow.rotation.x=-Math.PI/2
 world.add(shadow)
 world.background=new T.Color(0x5b7686)
 world.fog=new T.Fog(0x5b7686,42,195)
 const sun=new T.DirectionalLight(0xffecd7,2)
 sun.castShadow=true
 sun.shadow.mapSize.set(1024,1024)
 Object.assign(sun.shadow.camera,{left:-21,right:21,top:21,bottom:-21,near:.2,far:95})
 sun.shadow.bias=-.0005;sun.shadow.normalBias=.04
 world.add(new T.HemisphereLight(0xbde4ff,0x846958,1.3),sun,sun.target)
 const heroes={},fx=effects(world,map)
 let refresh,robots,hero
 const view={
  yaw:.37,software,
  ready(){
    if(!fence)return true
    if(gl.clientWaitSync(fence,0,0)===gl.TIMEOUT_EXPIRED)return false
    gl.deleteSync(fence);fence=null
    return true
  },
  resize(w,h,gameplay=false){
    const d=software&&gameplay?Math.min(640/w,400/h):Math.min(devicePixelRatio,1.5,1920/w,1200/h)
    renderer.setSize(Math.round(w*d),Math.round(h*d),false)
    pipeline.resize(canvas.width,canvas.height)
    hangar.resize(w,h)
  },
  prepare(){
    if(refresh)return
    refresh=renderStage(world,stage,software)
    if(software){
      const mats=new Map()
      world.traverse(child=>{
        const mat=child.material
        if(mat?.map)mat.map.anisotropy=1
        if(!mat?.isMeshStandardMaterial||!mat.map)return
        if(!mats.has(mat))mats.set(mat,lowCostSurface(mat.map))
        child.material=mats.get(mat)
      })
    }
    robots=stage.spawns.map(e=>{
      const robot=createEnemy(e.kind,!!e.barrierId)
      if(fast)robot.root.traverse(o=>{if(o.geometry?.attributes.surface){o.geometry=o.userData.simplified();o.material=fast}})
      world.add(robot.root)
      return robot
    })
  },
  draw(g,t){
   const bayMode=g.state==='garage',legs=g.loadout.legs
   const model=heroes[legs]??=createMech(legs==='quadruped')
   if(hero!==model){hero?.root.removeFromParent();hero=model}
   const m=hero.root
   if(bayMode){
     if(m.parent!==bay){
       if(fast)m.traverse(o=>{if(o.userData.original){o.material=o.userData.original;o.geometry=o.userData.geometry}})
       bay.add(m)
     }
     m.visible=true;m.position.setScalar(0)
     hangar.camera.zoom=legs==='quadruped'?.94:1
     hangar.camera.updateProjectionMatrix()
     m.rotation.y=view.yaw
     hero.update(t,{aim:new V(0,.01,-1).normalize()})
     hangar.update(t)
     pipeline.draw(bay,hangar.camera)
   }else{
     view.prepare()
     const p=g.player,mode=movement(p,g.time)
     if(m.parent!==world){
       if(fast)m.traverse(o=>{if(o.geometry?.attributes.surface){o.userData.original=o.material;o.userData.geometry=o.geometry;o.material=fast;o.geometry=o.userData.simplified()}})
       world.add(m)
     }
     const foot=p.position
     m.position.copy(foot);m.rotation.y=g.yaw
     let ground=-Infinity
     for(const {min,max} of g.boxes){
       if(max.y<=foot.y+.001&&foot.x>=min.x&&foot.x<=max.x&&foot.z>=min.z&&foot.z<=max.z)
         ground=Math.max(ground,max.y)
     }
     shadow.visible=foot.y-ground<6
     if(shadow.visible){
       shadow.position.set(foot.x,ground+.025,foot.z)
       shadow.rotation.set(-Math.PI/2,g.yaw,0,'YXZ')
       shadow.material.opacity=.77*(1-(foot.y-ground)/6)
       shadow.scale.setScalar(legs==='quadruped'?1.25:1)
     }
     m.visible=g.camera.position.distanceTo(p.position.clone().add(new V(0,3.45,0)))>2
     const last=g.history.at(-1)
     hero.update(g.time,{speed:Math.hypot(p.velocity.x,p.velocity.z),grounded:p.grounded,
       flying:p.flying,glide:p.glide,qb:mode.horizontalMode==='quickboost',weapon:p.weapon,
       aim:g.direction.clone().applyAxisAngle(up,-g.yaw),fire:Math.max(0,1-15*(g.time-(last?.firedAtSeconds??-1)))})
     refresh(p.position,g.open,g.time)
     sun.position.set(14,38,9).add(p.position)
     sun.target.position.copy(p.position)
     g.enemies.forEach((e,j)=>{
       const robot=robots[j],r=robot.root
       r.visible=e.alive&&p.position.distanceToSquared(e.position)<(software?138:195)**2
       if(!r.visible)return
       r.position.copy(e.position);r.rotation.y=e.yaw
       robot.update(g.time,e.warning,e.velocity.length())
     })
     fx(g)
     if(software){
       renderer.shadowMap.enabled=false
       renderer.render(world,g.camera)
       renderer.shadowMap.enabled=true
     }else pipeline.draw(world,g.camera)
   }
   if(fence)gl.deleteSync(fence)
   fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0)
   gl.flush()

  }
 }
 return view
}
