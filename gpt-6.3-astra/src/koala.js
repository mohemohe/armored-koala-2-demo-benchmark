import * as T from 'three'

const TAU=2*Math.PI, HALF_PI=Math.PI/2
const xAxis=[0,0,HALF_PI],yAxis=[0,0,0],zAxis=[HALF_PI,0,0]
const paint={
  // Albedo, perceptual roughness, metalness, emission
  black:  [0x10151b,.54,.32],
  rubber: [0x232833,.77,.07],
  dark:   [0x344253,.52,.45],
  alloy:  [0x738291,.37,.54],
  steel:  [0x485461,.34,.48],
  chrome: [0xb0c1c7,.2,.69],
  copper: [0xc47a3a,.35,.51],
  grey:   [0x9babb4,.52,.31],
  shell:  [0xe2e6e5,.41,.18],
  snow:   [0xfff9e5,.49,.07],
  orange: [0xff6212,.41,.16],
  aqua:   [0x15d4fc,.27,.18,1.6],
  ice:    [0xbdffff,.18,.15,2.72],
  signal: [0xff4d14,.22,.19,2.56],
  scarlet:[0xbf2422,.43,.22],
  hazard: [0xf9ad30,.47,.24],
  red:    [0xff0a19,.23,.18,2.5],
  fur:    [0xa6b0bc,.65,.11],
  ear:    [0xfca089,.52,.15],
  obsidian:[0x090f18,.27,.16],
  glass:  [0x122539,.18,.23],
}
for(const a of Object.values(paint))a[0]=new T.Color(a[0])

// A tile of paint patina and thin streaks. Filtering in the distance also
// smooths out the specular response of the rougher patches.
function surfaceTile(){
  let s=9271543
  function rand(){s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}
  const n=256,buf=new Uint8Array(n*n*4)
  for(let i=0;i<n*n;i++){
    const x=(i%n)*TAU/n,y=Math.floor(i/n)*TAU/n
    const q=.87+.08*rand()+.032*Math.sin(30*x+8*y)*Math.cos(9*x+6*y)+.022*Math.cos(y*11)
    buf[i*4]=Math.round(q*255)
    buf[i*4+1]=rand()*255
    buf[i*4+2]=0
    buf[i*4+3]=255
  }
  for(let i=0;i<240;i++){
    const x=rand()*n,y=rand()*n,a=rand()*TAU,u=Math.cos(a),v=Math.sin(a)
    const len=rand()**4*20+1
    for(let j=0;j<len;j++){
      const at=4*((((x+u*j)|0)&255)+n*(((y+v*j)|0)&255))
      buf[at+2]=rand()*148
    }
  }
  const tex=new T.DataTexture(buf,n,n)
  tex.generateMipmaps=true
  tex.minFilter=T.LinearMipMapLinearFilter
  tex.magFilter=T.LinearFilter
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.needsUpdate=true
  return tex
}
const patina=surfaceTile()
const material=new T.MeshStandardMaterial({vertexColors:true})
material.onBeforeCompile=shader=>{
  shader.uniforms.patinaMap={value:patina}
  shader.vertexShader='attribute vec3 surface; varying vec3 finish; varying vec2 pixels;\n'+shader.vertexShader.replace(
    '#include <begin_vertex>',
    '#include <begin_vertex>\nfinish=surface; pixels=uv;'
  )
  shader.fragmentShader='uniform sampler2D patinaMap; varying vec3 finish; varying vec2 pixels;\n'+shader.fragmentShader
    .replace('#include <color_fragment>',`#include <color_fragment>
      vec3 wear=texture2D(patinaMap,pixels).rgb;
      totalEmissiveRadiance=finish.z*diffuseColor.rgb;
      diffuseColor.rgb=mix(diffuseColor.rgb*wear.r,vec3(0.45),wear.b*.49);`)
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=finish.y;')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(finish.x+wear.g*.138-.069,.15,1.);')
}

const vec=(...args)=>new T.Vector3(...args)
// Build a beveled, tapered panel from three-intersection corners.
// Each vertex on a beveled corner belongs to exactly one major face.
function panel(w,h,d,c,dz,k){
  if(!c&&!dz&&k===1)return new T.BoxGeometry(w,h,d)
  c=Math.min(c,.455*w,.455*h,.455*d)
  const coords=[], half=[w/2,h/2,d/2],corners=[],axes=[0,1,2]
  for(let i=0;i<8;i++){
    const sign=axes.map(a=>i>>a&1?1:-1)
    const pts=axes.map(a=>axes.map(b=>sign[b]*(a===b?half[b]:half[b]-c)))
    for(const p of pts){
      const t=p[1]/h+.5
      p[0]*=1+(k-1)*t;p[2]+=t*dz
    }
    corners.push(pts.map(p=>vec(...p)))
  }
  function face(...points){
    const [a,b,d]=points
    const rev=vec().subVectors(b,a).cross(vec().subVectors(d,a)).dot(a)<0
    for(let i=1;i<points.length-1;i++){
      coords.push(...a.toArray(),...points[rev?i+1:i].toArray(),...points[rev?i:i+1].toArray())
    }
  }
  for(const a of axes){
    const b=(a+1)%3,t=(a+2)%3, j=1<<b,l=1<<t
    for(const i of [0,1<<a])
      face(...[i,i+j,i+j+l,i+l].map(index=>corners[index][a]))
    if(c)for(const i of [0,j,l,j+l]){
      const A=corners[i],B=corners[i+(1<<a)]
      face(A[b],B[b],B[t],A[t])
    }
  }
  if(c)for(const corner of corners)face(...corner)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(coords,3))
  g.computeVertexNormals()
  return g
}

// Batch each independently moving part into a single mesh, including
// trim, markings and lit surfaces. Use the largest parts as coarse
// occluders to bake small contact shadows between layered plates.
function assembly(build,low=false){
  const layers=[],pos=[],normal=[],color=[],finish=[],uv=[],index=[]
  let local=new T.Matrix4()
  function matrix(x,y,z,rot){
    const q=rot?.isQuaternion ? rot : new T.Quaternion().setFromEuler(new T.Euler(...(rot||yAxis)))
    return new T.Matrix4().compose(vec(x,y,z),q,vec(1,1,1)).premultiply(local)
  }
  function insert(name,x,y,z,g,rot,occluder=0){
    const mat=matrix(x,y,z,rot)
    g.applyMatrix4(mat)
    layers.push({name,g,p:vec().setFromMatrixPosition(mat),size:occluder})
  }
  function frame(x,y,z,rot,fn){
    const back=local
    local=matrix(x,y,z,rot)
    fn()
    local=back
  }
  function box(name,x,y,z,w,h,d,rot=null,c=0,offset=0,k=1){
    if(low&&w*h*d<.0003&&name!=='aqua'&&name!=='shell')return
    insert(name,x,y,z,low&&w*h*d<.04?new T.BoxGeometry(w,h,d):panel(w,h,d,c,offset,k),rot,.47*Math.cbrt(w*h*d))
  }
  function cyl(name,x,y,z,r,h,rot=zAxis,n=12,r2=r){
    if(low&&r<.066)return
    if(low)n=Math.min(n,8)
    insert(name,x,y,z,new T.CylinderGeometry(r,r2,h,n),rot,.69*Math.cbrt(r*r*h))
  }
  function bar(name,x,y,z,x1,y1,z1,r,n=10){
    const v=vec(x1-x,y1-y,z1-z)
    cyl(name,(x+x1)/2,(y+y1)/2,(z+z1)/2,r,v.length(),new T.Quaternion().setFromUnitVectors(up,v.normalize()),n)
  }
  function ring(name,x,y,z,r,r2,n=20,rot=null){
    insert(name,x,y,z,new T.TorusGeometry(r,r2,low?4:6,low?12:n),rot)
  }
  function ball(name,x,y,z,rx,ry,rz,rot=null,n=24,deform){
    if(low)n=rx>.32?16:8
    const g=new T.SphereGeometry(1,n,Math.ceil(n*.66))
    if(deform){
      const a=g.attributes.position,v=vec()
      for(let i=0;i<a.count;i++){
        v.fromBufferAttribute(a,i);deform(v)
        a.setXYZ(i,v.x,v.y,v.z)
      }
      g.computeVertexNormals()
    }
    insert(name,x,y,z,g.scale(rx,ry,rz),rot,.93*Math.cbrt(rx*ry*rz))
  }
  function id(name,x,y,z,h){
    const rows=['1110111','1010001','1010111','1010100','1110111']
    for(let i=0;i<5;i++)for(let j=0;j<7;j++)if(rows[i][j]==='1')
      box(name,x+(3-j)*h/5,y+(2-i)*h/5,z,.204*h,.204*h,.008)
  }
  build({frame,box,cyl,bar,ring,ball,id})
  const occluders=layers.filter(a=>a.size>.125)
  const p=vec(),n=vec(),v=vec()
  for(const l of layers){
    const {g,name}=l,[rgb,rough,metal,emit=0]=paint[name]
    const a=g.attributes.position,b=g.attributes.normal,off=pos.length/3
    for(let i=0;i<a.count;i++){
      p.fromBufferAttribute(a,i);n.fromBufferAttribute(b,i)
      let ao=0
      if(!emit)for(const o of occluders){
        if(o===l)continue
        v.subVectors(o.p,p)
        const d2=v.lengthSq()+.0025
        const weight=Math.min(.82,o.size*o.size/d2)
        if(weight>.038)ao+=Math.max(0,n.dot(v)/Math.sqrt(d2)+.19)*weight
      }
      const tint=1/(1+.75*ao)
      color.push(rgb.r*tint,rgb.g*tint,rgb.b*tint)
      finish.push(rough,metal,emit)
      pos.push(p.x,p.y,p.z)
      normal.push(n.x,n.y,n.z)
      uv.push(p.x+.41*p.y-.62*p.z,p.y+.56*p.z+.21*p.x)
    }
    if(g.index)for(const val of g.index.array)index.push(val+off)
    else for(let i=0;i<a.count;i++)index.push(i+off)
    g.dispose()
  }
  const geo=new T.BufferGeometry()
  for(const [name,data] of Object.entries({position:pos,normal,color,surface:finish,uv}))
    geo.setAttribute(name,new T.Float32BufferAttribute(data,name==='uv'?2:3))
  geo.setIndex(index)
  const mesh=new T.Mesh(geo,material)
  mesh.castShadow=mesh.receiveShadow=true
  return mesh
}
function body({box,cyl,bar,ring,id,frame}){
  // Central load-bearing frame and vented cuirass.
  box('rubber',0,2.138,.02,1.113,1.074,.897,null,.12)
  box('steel',0,2.57,0,1.684,.65,1.097,null,.141,0,.925)
  box('dark',0,2.625,0,1.75,.499,1.185,null,.102)
  for(let i=0;i<3;i++){
    box('alloy',0,1.915+i*.165,-.386,.766,.128,.293,[.22,0,0],.023)
    box('dark',0,1.911+i*.165,-.454,.64,.086,.199,[.22,0,0],.02)
  }
  box('dark',0,1.658,0,1.277,.39,.919,null,.075)
  box('grey',0,1.699,-.426,.58,.384,.334,null,.061,0,1.115)
  box('orange',0,1.724,-.555,.355,.199,.139,null,.045)
  box('shell',0,2.537,-.523,.583,.527,.47,[.24,0,0],.093,0,1.326)
  box('dark',0,2.537,-.639,.465,.414,.33,[.24,0,0],.06)
  cyl('black',0,2.561,-.808,.185,.079,zAxis,10)
  ring('orange',0,2.561,-.853,.151,.021,10)
  cyl('aqua',0,2.561,-.856,.102,.019,zAxis,10)
  cyl('ice',0,2.561,-.868,.056,.022,zAxis,10)
  for(const a of [-1,1]){
    cyl('rubber',.88*a,2.549,0,.308,.556,xAxis)
    cyl('chrome',.995*a,2.549,0,.249,.388,xAxis)
    frame(.577*a,2.523,-.47,[.12,-.35*a,.184*a],()=>{
      box('shell',0,0,0,.637,.555,.456,null,.082,0,1.168)
      box('dark',0,.043,-.18,.511,.31,.192,null,.047)
      for(let j=-1;j<=1;j++)box('alloy',0,.043+j*.073,-.281,.381,.033,.075,[.3,0,0])
      box('orange',0,-.179,-.207,.444,.057,.067)
      box('aqua',a*.06,.199,-.233,.245,.027,.019)
    })
    bar('copper',a*.456,1.753,-.242,a*.63,2.34,-.288,.095)
    bar('chrome',a*.456,1.753,-.253,a*.55,2.073,-.28,.098)
    box('steel',a*.65,2.161,-.012,.281,.452,.706,null,.063)
    frame(.557*a,1.671,-.395,[.2,-a*.31,.115*a],()=>{
      box('alloy',0,0,0,.502,.466,.289,null,.048)
      box('shell',0,.015,-.068,.468,.368,.234,null,.041)
      box('dark',0,.053,-.186,.367,.037,.012)
      box('orange',-.125*a,-.042,-.186,.109,.071,.014)
    })
    box('orange',.793*a,1.667,.048,.298,.419,.677,[0,0,-.17*a],.051)
    // Twin aft vector nozzles, cheek radiators and safety rails.
    frame(.636*a,2.449,.66,[.08,.105*a,-.062*a],()=>{
      box('rubber',0,0,-.15,.625,1.098,.753,null,.093)
      box('grey',0,.147,.009,.671,.922,.664,null,.07)
      box('orange',0,.315,.091,.698,.571,.618,null,.067)
      box('rubber',0,.38,.323,.483,.338,.194,null,.047)
      for(let i=0;i<4;i++)box('alloy',0,.253+.074*i,.428,.378,.034,.078,[-.31,0,0])
      box('aqua',0,.127,.405,.341,.051,.026)
      cyl('dark',0,-.252,.15,.372,.51,zAxis,12)
      cyl('alloy',0,-.252,.407,.33,.205,zAxis,12,.304)
      cyl('rubber',0,-.252,.515,.277,.072,zAxis,18)
      ring('aqua',0,-.252,.56,.215,.025,18)
      cyl('aqua',0,-.252,.557,.135,.051,zAxis,16)
      cyl('ice',0,-.252,.59,.081,.021,zAxis,12)
      for (const s of [-1,1])bar('chrome',.295*s,-.029,.29,.295*s,.253,.29,.026)
    })
  }
  box('steel',0,2.202,.621,.539,.968,.495,null,.054)
  for (let i=0;i<7;i++)box('rubber',0,1.913+i*.097,.876,.395,.044,.048)
  box('orange',0,1.694,.51,.793,.254,.208,null,.052)
}
function head({box,cyl,ball,ring,frame,id}) {
  // Padded graphite gasket and the helmet's segmented ceramic shell.
  cyl('rubber',0,-.53,0,.34,.29,yAxis,14)
  ring('alloy',0,-.55,0,.34,.035,24,zAxis)
  const dome=v=>{v.x*=1-.11*v.y;v.z*=1-.035*v.y}
  ball('dark',0,-.016,.007,.815,.614,.668,null,34,dome)
  ball('grey',0,.036,-.013,.851,.622,.686,null,38,dome)
  ball('shell',0,.014,-.135,.84,.613,.654,null,48,dome)
  box('dark',0,-.512,-.288,.631,.196,.474,[.13,0,0],.063)
  box('grey',0,-.51,-.459,.48,.184,.338,[.2,0,0],.045)
  for(let i=-2;i<=2;i++)box('black',.068*i,-.504,-.626,.035,.092,.026,[.2,0,0])
  for(const a of [-1,1]){
    // An annular gimbal, padded sensor dish and replaceable hinge pad.
    frame(a*.876,.208,.027,[0,-a*.275,-a*.09],()=>{
      cyl('black',0,0,.037,.466,.361,zAxis,36)
      cyl('alloy',0,0,.158,.478,.156,zAxis,32,.414)
      cyl('dark',0,0,.248,.395,.07,zAxis,32)
      cyl('rubber',0,0,.291,.265,.04,zAxis,24)
      cyl('steel',0,0,.315,.185,.031,zAxis,12)
      cyl('grey',0,0,.334,.129,.025,zAxis,8)
      cyl('black',0,0,.351,.071,.025,zAxis,8)
      cyl('aqua',0,0,.366,.041,.009,zAxis,12)
      ring('orange',0,0,.289,.319,.026,32)
      ring('grey',0,0,.016,.458,.081,36)
      ring('shell',0,0,-.115,.438,.093,36)
      ring('dark',0,0,-.16,.354,.049,36)
      cyl('copper',0,0,-.135,.336,.039,zAxis,32)
      ball('ear',.006*a,-.008,-.143,.313,.311,.066,null,32)
      ring('orange',0,0,-.199,.344,.015,32)
      for(let i=0;i<3;i++)box('steel',a*.197,-.14+.054*i,-.199,.115,.026,.016,[0,0,.19*a])
      for(let i=0;i<8;i++){
        const t=i*TAU/8
        cyl('dark',.437*Math.cos(t),.437*Math.sin(t),-.207,.019,.016,zAxis,6)
        cyl('black',.376*Math.cos(t),.376*Math.sin(t),.289,.017,.019,zAxis,6)
      }
      box('dark',.442*a,-.117,.067,.146,.24,.337,[0,0,-.29*a],.031)
      box('orange',.448*a,-.121,-.084,.163,.194,.107,[0,0,-.29*a],.031)
      box('black',.443*a,-.117,-.141,.093,.143,.02,[0,0,-.29*a],.019)
      box('aqua',.446*a,-.121,-.156,.036,.104,.012,[0,0,-.29*a])
    })
    frame(.382*a,.024,-.702,[0,-.417*a,.163*a],()=>{
      ball('dark',0,0,.008,.187,.18,.087)
      ball('obsidian',0,0,-.023,.169,.162,.097)
      cyl('glass',0,0,-.106,.108,.033,zAxis,28)
      ring('aqua',0,0,-.124,.083,.014,24)
      cyl('black',0,0,-.114,.071,.025,zAxis,20)
      cyl('aqua',0,0,-.129,.048,.014,zAxis,20)
      cyl('ice',0,0,-.136,.027,.009,zAxis,18)
      ball('snow',.054,.059,-.141,.023,.023,.009,null,12)
      box('alloy',.003,.143,-.009,.366,.057,.136,[.08,0,.169*a],.022)
      box('shell',.003,.163,-.012,.371,.052,.135,[.08,0,.169*a],.02)
      box('dark',a*.177,.024,.047,.051,.1,.041,null,.01)
      box('black',a*.199,-.014,.046,.025,.064,.022)
      box('orange',a*.087,-.219,.019,.199,.044,.048,[0,0,-.31*a])
      for(let i=0;i<2;i++)box('dark',a*(.019+.048*i),-.205,-.007,.02,.043,.015,[0,0,.26*a])
    })
    ball('snow',.145*a,-.265,-.661,.266,.181,.181,[0,0,.12*a])
    frame(.649*a,-.224,-.342,[.08,-a*.987,-.106*a],()=>{
      box('dark',0,0,0,.36,.344,.202,null,.045)
      box('grey',0,0,-.046,.385,.297,.16,null,.04)
      for(let i=-1;i<2;i++) box('rubber',0,i*.059,-.13,.216,.032,.019)
    })
    frame(.427*a,-.105,.518,[0,.57*a,0],()=>{
      box('dark',0,0,0,.328,.256,.191,null,.04)
      box('grey',0,0,.055,.277,.231,.127,null,.038)
      for(let i=0;i<3;i++) box('rubber',0,.052*(i-1),.124,.147,.026,.016)
    })
  }
  ball('obsidian',0,-.105,-.833,.213,.281,.162,null,36,v=>v.x*=1-.15*v.y)
  for(const a of [-1,1])ball('black',a*.126,-.276,-.931,.043,.026,.021,[0,0,.35*a],16)
  box('dark',0,.409,.408,.37,.21,.209,[.61,0,0],.034)
  box('aqua',0,.411,.521,.192,.038,.024,[.61,0,0])
  box('alloy',0,.025,.606,.695,.379,.156,null,.04)
  box('dark',0,.021,.664,.593,.331,.115,null,.04)
  frame(0,.015,.732,[0,Math.PI,0],()=>{
    id('shell',0,.036,0,.113)
    for(const a of [-1,1])box('aqua',a*.213,.021,0,.042,.146,.015)
    box('rubber',0,-.069,0,.257,.036,.018)
  })
}

function shoulder({box,cyl,frame,id},a) {
  // Shoulder joint and floating shoulder guard.
  cyl('black',0,-.045,0,.282,.531,xAxis,14)
  cyl('alloy',.235*a,-.045,0,.203,.139,xAxis,12)
  box('alloy',0,-.218,.084,.443,.447,.49,null,.072)
  box('rubber',0,-.303,.025,.46,.178,.524,null,.054)
  box('dark',a*.054,.014,0,.755,.574,.939,null,.094,.038,.913)
  box('orange',a*.09,.086,0,.813,.562,1.057,[0,0,-.138*a],.072,0,.903)
  box('shell',a*.102,.311,.02,.739,.243,.961,[0,0,-.138*a],.05,.026,.927)
  frame(.111*a,.458,-.072,[0,0,-.138*a],()=>{
    box('grey',0,-.009,.086,.473,.025,.546,null,.008)
    box('dark',0,.006,.086,.397,.015,.481)
    for(let i=0;i<5;i++)box('alloy',0,.015,.235-i*.079,.352,.022,.044,[.28,0,0])
  })
  box('grey',a*.435,-.076,0,.198,.331,.825,[0,0,-.138*a],.057)
  frame(a*.091,.046,-.52,[0,0,-.138*a],()=>{
    if(a>0){
      id('snow',.041,.044,-.012,.153)
      box('dark',.02,-.117,-.014,.236,.029,.008)
    }else{
      box('dark',0,.031,-.004,.417,.205,.035,null,.014)
      for(let i=0;i<4;i++)box('orange',.115-.079*i,.032,-.025,.052,.153,.012,[0,0,.39])
      box('shell',0,-.106,-.014,.227,.017,.009)
    }
    for(const s of [-1,1])cyl('dark',.244*s,-.107,-.011,.028,.014,zAxis,6)
  })
  frame(.07*a,.066,.53,[0,Math.PI,-a*.138],()=>{
    box('black',0,0,0,.462,.216,.032,null,.018)
    for(let i=-1;i<=1;i++)box('steel',0,i*.054,-.021,.391,.021,.036,[.19,0,0])
    box('shell',0,-.154,0,.374,.035,.019)
  })
  frame(.526*a,-.064,.047,[0,-HALF_PI*a,0],()=>{
    box('dark',0,0,0,.498,.227,.05,null,.018)
    box('aqua',0,.038,-.028,.331,.044,.02)
    box('alloy',0,-.039,-.028,.331,.043,.02)
  })
}
function shieldArm({box,cyl,frame,id,bar}) {
  cyl('black',0,-.118,0,.219,.513,xAxis)
  cyl('chrome',0,-.118,0,.149,.556,xAxis)
  box('rubber',0,-.455,-.114,.429,.61,.465,[.26,0,0],.088)
  box('shell',0,-.432,-.069,.567,.562,.573,[.32,0,0],.063)
  box('alloy',0,-.615,-.201,.559,.185,.533,[.32,0,0],.035)
  box('black',0,-.839,-.285,.472,.292,.404,[.25,0,0],.043)
  for(let i=0;i<4;i++){
    box('steel',-.167+i*.113,-.866,-.39,.097,.223,.316,[.23,0,0],.021)
    box('dark',-.167+i*.113,-.979,-.383,.102,.117,.221,[.23,0,0],.016)
  }
  box('dark',.212,-.81,-.468,.178,.245,.187,[.25,0,0],.04)
  bar('chrome',.132,.079,.076,.149,-.51,.174,.045)
  frame(-.277,-.411,-.189,[.235,HALF_PI,0],()=>{
    box('dark',0,0,0,.875,1.04,.238,null,.051,0,.844)
    box('orange',0,.152,-.078,.841,.701,.279,null,.051,0,.883)
    box('grey',0,-.267,-.071,.868,.371,.271,null,.046,0,.849)
    box('dark',0,-.357,-.202,.553,.079,.021)
    id('shell',0,.179,-.221,.173)
    for(let i=-2;i<=2;i++)box('dark',.1*i,-.076,-.219,.051,.049,.013)
  })
}

function gun({box,cyl,ring,frame,bar},kind) {
  // Local origin is the bore's exit. Articulation about that point keeps
  // animation, the FCS and the emitted projectiles in the same frame.
  box('dark',0,0,1.027,.542,.532,.907,null,.066)
  box('steel',0,.242,.912,.463,.158,.758,null,.042)
  box('alloy',0,-.236,1.045,.448,.136,.753,null,.035)
  box('rubber',0,0,1.509,.463,.42,.288,null,.048)
  for(const a of [-1,1]){
    cyl('rubber',.226*a,0,1.06,.216,.141,xAxis)
    cyl('chrome',.305*a,0,1.06,.18,.059,xAxis)
    cyl('dark',.336*a,0,1.06,.111,.041,xAxis,8)
    box('orange',a*.242,.049,.717,.131,.34,.256,null,.032)
  }
  box('black',0,.368,.842,.229,.124,.333,null,.027)
  box('aqua',0,.37,.673,.153,.064,.018)
  if(kind==='beam'){
    cyl('chrome',0,0,.32,.113,.618,zAxis,8)
    cyl('aqua',0,0,.031,.178,.062)
    for(let j=0;j<6;j++)ring('aqua',0,0,.125+j*.075,.174,.022,12)
    for(const a of [-1,1]){
      box('shell',.235*a,0,.32,.162,.365,.63,null,.036)
      box('dark',.245*a,0,.139,.179,.309,.237,null,.038)
      box('aqua',.328*a,0,.347,.013,.062,.428)
    }
  }else if(kind==='missile'){
    box('alloy',0,0,.416,.671,.616,.683,null,.069)
    box('orange',0,0,.155,.712,.658,.257,null,.06)
    cyl('rubber',0,0,.049,.264,.085)
    cyl('dark',0,0,.025,.19,.05)
    cyl('signal',0,0,.005,.111,.011)
    for(const a of [-1,1])for(let i=0;i<3;i++)box('dark',a*.341,0,.334+.108*i,.027,.38,.057,[.24,0,0])
  }else{
    cyl('black',0,0,.594,.26,.252,zAxis,10)
    cyl('alloy',0,0,.489,.237,.082)
    cyl('rubber',0,0,.259,.13,.472,zAxis,14)
    cyl('steel',0,0,.101,.203,.202,zAxis,10)
    cyl('black',0,0,.006,.137,.018)
    ring('copper',0,0,.002,.079,.014,12)
    for(let i=0;i<8;i++){
      const t=i*TAU/8
      bar('chrome',.16*Math.cos(t),.16*Math.sin(t),.19,.16*Math.cos(t),.16*Math.sin(t),.453,.024,6)
    }
    cyl('dark',.337,-.178,.958,.337,.342,xAxis,16)
    cyl('orange',.509,-.178,.958,.281,.04,xAxis,16)
    cyl('alloy',.541,-.178,.958,.221,.046,xAxis,12)
    cyl('black',.568,-.178,.958,.147,.029,xAxis,10)
    for(let j=0;j<8;j++){
      const t=j*TAU/8
      cyl('alloy',.588,-.178+.103*Math.sin(t),.958+.103*Math.cos(t),.02,.021,xAxis,6)
    }
    cyl('grey',.59,-.178,.958,.051,.032,xAxis,6)
    for(let i=0;i<7;i++)cyl('copper',.383,-.18+.338*Math.sin(i*.326),.958+.338*Math.cos(i*.326),.042,.176,xAxis,8)
  }
}

function createLeg(quad,a,b) {
  const hip=new T.Group(), knee=new T.Group()
  hip.position.set(a*(quad?.66+b*.343:.44),1.512,b*.5)
  const reach=quad?.39:.102
  hip.add(instance('hip:'+a+':'+b,({box,cyl,bar})=>{
    const k=quad?.82:1
    cyl('dark',0,-.092,0,.245*k,.547*k,xAxis)
    bar('alloy',0,-.088,0,a*reach,-.706,b*.201-.137,.186*k)
    box('grey',a*reach*.54,-.399,b*.111-.062,.524*k,.438,.518*k,[.17-b*.29,0,a*reach],.065)
    box('dark',a*reach*.624,-.468,b*.125-.077,.547*k,.108,.555*k,[.17-b*.29,0,a*reach],.032)
    bar('chrome',a*.222*k,-.052,.126,a*(reach+.21*k),-.691,b*.2,.058*k)
    bar('copper',a*.224*k,-.052,.126,a*(reach*.48+.21*k),-.368,b*.1+.061,.072*k)
  }))
  knee.position.set(a*reach,-.692,b*.201-.137)
  hip.add(knee)
  const shin=instance('shin:'+a,({box,cyl,bar,frame})=>{
    cyl('rubber',0,0,0,.242,.629,xAxis)
    cyl('steel',0,0,0,.181,.675,xAxis)
    cyl('alloy',0,0,0,.121,.697,xAxis,8)
    box('dark',0,-.378,.156,.475,.728,.451,[-.307,0,0],.05)
    box('shell',0,-.301,.126,.626,.615,.633,[-.183,0,0],.062,.022,.964)
    box('alloy',0,-.538,.155,.615,.188,.648,[-.163,0,0],.031)
    box('grey',0,-.033,-.096,.501,.515,.413,[-.233,0,0],.086,0,.871)
    box('orange',0,-.011,-.147,.454,.382,.396,[-.233,0,0],.073,.002,.895)
    frame(0,.018,-.352,[-.233,0,0],()=>{
      box('dark',0,0,0,.264,.087,.029)
      for(let j=-1;j<=1;j++)box('shell',j*.064,0,-.018,.032,.055,.011,[0,0,1.04])
    })
    box('shell',0,-.263,-.245,.416,.238,.127,[-.16,0,0],.032)
    for(let j=0;j<2;j++)box('dark',0,-.265-j*.052,-.313+j*.008,.271,.027,.014,[-.16,0,0])
    for(let s of [-1,1]){
      bar('chrome',s*.191,-.083,.444,s*.191,-.558,.493,.035)
      bar('dark',s*.191,-.162,.457,s*.191,-.364,.481,.051)
    }
    cyl('dark',0,-.301,.476,.191,.127,zAxis,10)
    cyl('aqua',0,-.301,.544,.126,.037,zAxis,10)
    cyl('ice',0,-.301,.568,.061,.026,zAxis,10)
    frame(a*.318,-.354,.14,[0,-HALF_PI*a,0],()=>{
      box('alloy',0,0,0,.413,.262,.051,null,.023)
      for(let j=-1;j<=1;j++)box('rubber',0,j*.054,-.03,.307,.03,.008)
    })
  })
  if(quad)shin.scale.set(.813,1,.81)
  knee.add(shin)
  const foot=instance('foot',({box,cyl})=>{
    box('rubber',0,-.16,-.056,.717,.119,1.019,null,.053)
    box('dark',0,-.06,-.04,.687,.172,1.006,null,.055,.038,.937)
    box('grey',0,.018,-.088,.658,.159,.871,null,.051,.116,.875)
    box('shell',0,.072,-.208,.603,.16,.441,[-.221,0,0],.042,.068,.913)
    box('dark',0,-.045,-.476,.601,.103,.169,null,.024)
    for(let i=-2;i<=2;i++)box('alloy',.104*i,-.137,-.56,.081,.096,.044)
    cyl('alloy',0,.042,.11,.123,.697,xAxis,10)
    cyl('rubber',0,.042,.11,.077,.721,xAxis,10)
    box('orange',0,-.041,.399,.566,.157,.142,null,.023)
  })
  foot.position.set(0,-.6,.14)
  foot.rotation.y=-a*.095
  if(quad)foot.scale.set(.872,1,.882)
  knee.add(foot)
  return {hip,knee,foot}
}
const forward=new T.Vector3(0,0,-1), up=new T.Vector3(0,1,0)
// Thin-walled hot gas volume. Fade at grazing angles to keep the plume
// soft against both bright floors and dark factory walls.
const exhaust=new T.CylinderGeometry(.032,1,1,18,12,true).translate(0,.5,0)
const flameMaterial=new T.ShaderMaterial({
  blending:T.AdditiveBlending,depthWrite:false,transparent:true,toneMapped:false,
  vertexShader:`
    varying float height;
    varying float glow;
    void main() {
      height=position.y;
      vec3 at=position;
      at.xz*=1.+.38*sin(3.14159*height);
      vec4 view=modelViewMatrix*vec4(at,1.);
      vec3 n=normalize(normalMatrix*normal);
      glow=max(0.,dot(n,normalize(-view.xyz)));
      gl_Position=projectionMatrix*view;
    }`,
  fragmentShader:`
    varying float height;
    varying float glow;
    void main() {
      float energy=pow(1.-height,1.45)*glow;
      float shock=.74+.12*cos(28.*height);
      vec3 color=mix(vec3(.003,.24,.97),vec3(.39,1.,1.),energy);
      color+=pow(energy,3.)*vec3(1.,1.,.76);
      gl_FragColor=vec4(color,clamp(energy*shock*2.,0.,1.));
      #include <colorspace_fragment>
    }`
})
function jet(x,y,z,r){
  const mesh=new T.Mesh(exhaust,flameMaterial)
  mesh.position.set(x,y,z)
  mesh.scale.set(r,1,r)
  return mesh
}
export function createMech(quad=false) {
  const root=new T.Group(), torso=instance('body',body), face=instance('face',head)
  face.position.set(0,3.424,-.115)
  root.add(torso,face)
  if(quad)root.add(instance('cradle',({box,cyl,bar})=>{
    // Transverse support for the outboard pair of legs.
    box('dark',0,1.498,.412,1.736,.393,.578,null,.069)
    cyl('chrome',0,1.479,.5,.163,2.098,xAxis)
    box('steel',0,1.541,.708,1.461,.326,.171,null,.047)
    for(const side of [-1,1]){
      bar('alloy',side*.451,1.619,-.137,side*.962,1.515,.493,.106)
      box('orange',side*.773,1.52,.489,.157,.407,.595,null,.045)
      box('black',side*.532,1.527,.81,.192,.109,.039,null,.009)
      box('aqua',side*.532,1.527,.839,.132,.043,.017)
    }
  }))
  const shoulders=[],jets=[],legs=[]
  for(const a of [-1,1]){
    const arm=instance('shoulder:'+a,o=>shoulder(o,a))
    arm.position.set(a*1.141,2.558,.012)
    root.add(arm)
    shoulders.push(arm)
    if(a<0){
      const wrist=instance('shield',shieldArm)
      wrist.position.set(0,-.356,.085)
      arm.add(wrist)
    }
    for(const b of quad?[-1,1]:[0]){
      const leg=createLeg(quad,a,b)
      leg.phase=(quad?a*b:a)===1?0:Math.PI
      leg.a=a
      leg.b=b
      root.add(leg.hip)
      legs.push(leg)
      const exhaust=jet(0,-.306,.537,.132)
      leg.knee.add(exhaust)
      jets.push(exhaust)
    }
    const boost=jet(a*.701,2.145,1.213,.236)
    root.add(boost)
    jets.push(boost)
  }
  const holder=new T.Group(), weapons={}
  holder.position.set(1.25,2.1,-1.25)
  for(const kind of ['machinegun','beam','missile']){
    const w=instance(kind,o=>gun(o,kind))
    holder.add(w)
    weapons[kind]=w
  }
  const arm=instance('aim-link',({cyl})=>{
    cyl('rubber',0,.5,0,.187,.93,[0,0,0],10)
    cyl('alloy',0,.584,0,.221,.349,[0,0,0],10)
    cyl('orange',0,.815,0,.173,.128,[0,0,0],10)
  })
  const flash=jet(0,0,0,.263)
  flash.rotation.x=-HALF_PI
  holder.add(flash)
  root.add(holder,arm)
  const attach=new T.Vector3(1.141,2.407,.046),wrist=new T.Vector3()
  let phase=0,last=0
  function update(time,{speed=0,grounded=true,flying=false,glide=false,qb=false,weapon='machinegun',aim=null,fire=0}={}){
    const walking=grounded&&!glide&&!qb
    const walk=walking?Math.min(1,speed*.173):0
    phase+=Math.min(.1,Math.max(0,time-last))*Math.max(2.95,speed*1.35)
    last=time
    const bounce=Math.sin(time*2.215)*.012-Math.pow(Math.cos(phase),2)*walk*.045
    torso.position.y=bounce
    face.position.y=3.424+bounce
    face.rotation.x=(aim?Math.asin(T.MathUtils.clamp(aim.y,-1,1))*.42:0)-(qb?.132:0)
    face.rotation.y=aim?Math.atan2(-aim.x,-aim.z)*.493:0
    shoulders[0].rotation.x=Math.cos(phase)*walk*.32+(qb?-.23:0)
    for(const shoulder of shoulders)shoulder.position.y=2.558+bounce
    for(const {a,b,phase:p,hip,knee,foot} of legs) {
      const swing=walk*Math.sin(phase+p),step=walk*Math.max(0,Math.cos(phase+p))
      const bend=step*.463+(grounded?0:.34),stride=quad?.134:.405
      hip.rotation.x=swing*stride+bend*.446+(qb?-.325:0)
      hip.rotation.z=a*(grounded?0:.184)
      knee.rotation.x=-bend
      const h=hip.rotation.x,k=h-bend
      if(grounded){
        hip.position.y=.22 + .692*Math.cos(h)+knee.position.z*Math.sin(h)+
          .6*Math.cos(k)+.14*Math.sin(k)+step*.157
      }else hip.position.y=1.512
      foot.rotation.x=-k*(grounded?1:.48)
      knee.rotation.z=-a*(grounded?0:.107)
    }
    for(const j of jets){
      j.visible=!!(flying||qb||glide)
      j.rotation.x=flying&&!qb?Math.PI-.464:HALF_PI+.123
      j.scale.y=(qb?2.68:flying?1.365:.887)*(.856+Math.sin(time*47+j.position.x)*.143)
    }
    for(const kind in weapons)weapons[kind].visible=weapon===kind
    holder.quaternion.setFromUnitVectors(forward,aim||forward)
    wrist.set(0,0,1.167).applyQuaternion(holder.quaternion).add(holder.position).sub(attach)
    arm.position.copy(attach)
    arm.scale.y=wrist.length()
    arm.quaternion.setFromUnitVectors(up,wrist.normalize())
    flash.visible=fire>0
    flash.scale.set(.281*Math.sqrt(fire),fire*1.141,.281*Math.sqrt(fire))
  }
  update(0)
  return {root,update}
}
function guardBody({box,cyl,bar,ring}) {
  box('rubber',0,.084,.144,1.57,1.478,1.214,null,.141,0,1.243)
  box('steel',0,.413,.045,1.892,.868,1.559,null,.152)
  box('scarlet',0,.801,.124,1.948,.72,1.604,[-.069,0,0],.087,0,.729)
  box('rubber',0,.723,-.629,1.406,.458,.391,[.164,0,0],.101)
  box('red',0,.731,-.839,1.203,.114,.061)
  cyl('dark',0,.723,-.815,.251,.106)
  cyl('red',0,.723,-.888,.157,.049)
  cyl('signal',0,.723,-.92,.09,.021)
  box('dark',0,-.532,0,1.622,.536,.965,null,.102)
  for(const s of [-1,1]){
    box('alloy',s*.564,.948,-.606,.614,.079,.126,[0,0,.163*s],.023)
    cyl('dark',s*1.386,.309,.047,.319,.174,xAxis,10)
    cyl('alloy',s*1.478,.309,.047,.249,.031,xAxis,10)
    cyl('red',s*1.5,.309,.047,.154,.028,xAxis,10)
    box('dark',s*1.028,.23,-.548,.511,.155,.112,[0,0,-s*.125],.026)
    for(let i=-1;i<=1;i++)box('grey',s*1.028+.131*i,.216,-.613,.046,.107,.019,[0,0,.42])
    bar('red',s*.613,1.456,.585,s*.637,1.583,.618,.052)
    box('black',s*.408,.582,.762,.713,.525,.465,null,.067)
    box('red',s*.408,.578,1.007,.333,.092,.041)

    box('steel',s*.97,.316,.047,.796,1.058,1.113,[0,0,-s*.125],.11)
    box('scarlet',s*1.042,.577,.018,.756,.568,1.165,[0,0,-s*.125],.094)
    box('red',s*1.072,.541,-.566,.426,.074,.032)
    box('rubber',s*1.141,-.231,.043,.484,.589,.719,[0,0,-s*.163],.089)
    bar('alloy',s*1.137,-.184,-.053,s*.489,-.413,-.521,.164)
    box('dark',s*.751,.465,.79,.43,1.23,.532,null,.073)
    box('scarlet',s*.744,.465,1.032,.136,.852,.088)
    for(let j=0;j<3;j++)box('alloy',s*.503,-.483+.107*j,-.694,.283,.064,.108)
    bar('steel',s*.564,1,.429,s*.612,1.483,.586,.048)
  }
  cyl('dark',0,0,-.669,.456,.612)
  cyl('alloy',0,0,-.974,.372,.358,zAxis,8)
  cyl('rubber',0,0,-1.17,.326,.156,zAxis,8)
  ring('red',0,0,-1.241,.228,.041,12)
}
function guardLeg({box,cyl,bar}){
  cyl('black',0,-.149,0,.38,.649,xAxis,8)
  box('alloy',0,-.576,-.018,.498,.799,.523,[.381,0,0],.071)
  box('steel',0,-.887,.033,.701,.697,.695,[-.175,0,0],.106)
  box('scarlet',0,-.84,-.227,.494,.565,.413,[-.237,0,0],.073)
  box('rubber',0,-1.257,-.037,.82,.345,1.03,null,.095,.086,.825)
  cyl('dark',0,-.782,-.034,.195,.756,xAxis)
  cyl('alloy',0,-.782,-.034,.131,.778,xAxis)
  box('black',0,-.837,-.434,.36,.077,.054)
  for(let i=-1;i<=1;i++)box('alloy',.173*i,-1.241,-.514,.116,.075,.039)
  bar('chrome',0,-.506,.263,0,-1.16,.494,.073)
}
function turretBase({box,cyl,ring,bar,frame},control){
  const color=control?'hazard':'scarlet'
  cyl('rubber',0,-1.817,0,1.672,.366,[0,0,0],12)
  cyl('steel',0,-1.542,0,1.588,.228,[0,0,0],12,1.419)
  cyl('dark',0,-1.218,0,1.269,.562,[0,0,0],12,1.129)
  cyl(color,0,-1.088,0,1.318,.181,[0,0,0],12)
  cyl('alloy',0,-.897,0,.984,.413,[0,0,0],12)
  for(let j=0;j<8;j++)frame(0,-1.766,0,[0,j*TAU/8,0],()=>{
    box('alloy',0,0,-1.375,.606,.458,.771,null,.073)
    box('black',0,.013,-1.763,.475,.212,.044)
    for(let i=-1;i<=1;i++)box(color,.138*i,.013,-1.792,.068,.211,.019,[0,0,.37])
  })
}
function turretBody({box,cyl,ring,bar,frame},control){
  const color=control?'hazard':'scarlet'
  box('steel',0,.041,.065,2.218,1.709,2.011,null,.128)
  box('dark',0,.866,.086,1.58,.362,1.507,null,.127)
  box('rubber',0,.697,-.81,1.831,.314,.469,null,.088)
  box('red',0,.702,-1.058,1.511,.114,.035)
  for(const a of [-1,1]){
    box('rubber',a*1.187,.024,1.119,.57,1.503,.264,null,.074)
    for(let j=-2;j<=2;j++)box('alloy',a*1.187,.065+j*.238,1.267,.413,.102,.117,[.295,0,0])
    for(const s of [-1,1]){
      box('steel',a*1.418,.719*s,.156,.236,.288,1.446,[0,0,.124*a],.066)
      box('rubber',a*1.577,.692*s,.156,.122,.242,.828,[0,0,.124*a],.061)
      for(let j=-1;j<=1;j++)box(color,a*1.639,.692*s,.146+.214*j,.056,.229,.107,[.365,0,.124*a])
    }
    box(color,a*1.104,.086,.11,.972,1.846,2.186,[0,0,.164*a],.126)
    box('dark',a*1.157,.167,-.88,.589,1.34,.428,[0,0,.175*a],.072)
    for(let i=-2;i<=2;i++)box('alloy',a*(1.149-i*.03),.155+i*.191,-1.107,.377,.082,.104,[0,0,.175*a])
    cyl('dark',a*1.587,.148,.088,.495,.271,xAxis)
    cyl('steel',a*1.73,.148,.088,.348,.121,xAxis)
    cyl('red',a*1.805,.148,.088,.21,.051,xAxis)
    box('rubber',a*.513,.178,1.086,.738,1.195,.427,null,.071)
    box('red',a*.52,.154,1.321,.124,.992,.046)
    if(control){
      bar('dark',a*1.119,.692,.414,a*1.353,1.566,.415,.078)
      bar('signal',a*1.353,1.535,.415,a*1.419,1.816,.418,.09)
    }
  }
  cyl('rubber',0,0,-.884,.683,.828,zAxis,10)
  cyl('steel',0,0,-1.361,.533,.791,zAxis,10)
  cyl(color,0,0,-1.475,.563,.264,zAxis,10)
  cyl('rubber',0,0,-1.717,.48,.262,zAxis,10)
  ring('red',0,0,-1.837,.36,.046,12)
  cyl('red',0,0,-1.852,.174,.012,zAxis,10)
  if(control) {
    box('rubber',0,1.102,.235,1.074,.411,.729,null,.057)
    box('signal',0,1.157,.248,1.077,.123,.754)
  }
}

// Muzzle tell with a luminous point, a halo and a horizontal diffraction flare.
function flareMap(){
  const n=128,buf=new Uint8Array(4*n*n)
  for(let i=0;i<n*n;i++){
    const x=(i%n+.5)*2/n-1,y=(Math.floor(i/n)+.5)*2/n-1
    const r=Math.hypot(x,y)
    const core=Math.exp(-r*21),halo=Math.exp(-r*5.4)
    const streak=Math.exp(-Math.abs(y)*44)*(1-Math.abs(x))**2.3
    buf[4*i]=255
    buf[4*i+1]=Math.min(255,43+core*641+streak*82)
    buf[4*i+2]=Math.min(255,9+core*537)
    buf[4*i+3]=Math.min(255,255*(core*2.5+halo+streak))
  }
  const tex=new T.DataTexture(buf,n,n)
  tex.generateMipmaps=true
  tex.minFilter=T.LinearMipMapLinearFilter
  tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  return tex
}

const warningLens=new T.SpriteMaterial({
  map:flareMap(),depthWrite:false,transparent:true,toneMapped:false,
  blending:T.AdditiveBlending,fog:false
})
const prototypes={}
function instance(key,build){
  const obj=(prototypes[key]??=assembly(build)).clone()
  obj.userData.simplified=()=>(prototypes['lod:'+key]??=assembly(build,true)).geometry
  return obj
}
export function createEnemy(kind,control=false){
  const root=new T.Group(),guard=kind==='guard'
  const key=guard?'guard':control?'gate':'turret'
  const chassis=instance(key,guard?guardBody:o=>turretBody(o,control))
  root.add(chassis)
  let left,right,base
  if(guard){
    left=instance('leg',guardLeg)
    right=instance('leg',guardLeg)
    left.position.set(-.58,-.571,0)
    right.position.set(.58,-.571,0)
    root.add(left,right)
  } else {
    base=instance(key+'base',o=>turretBase(o,control))
    root.add(base)
  }
  const light=new T.Sprite(warningLens)
  light.position.z=guard?-1.39:-2.05
  root.add(light)
  function update(time,warning=0,speed=0){
    if(typeof warning==='object')({speed=0,warning=0}=warning)
    light.visible=warning>0
    if(light.visible){
      const diameter=2.65+warning*6+Math.sin(time*88)*.81
      light.scale.set(diameter,diameter*.71,1)
    }
    if(guard){
      const cycle=Math.sin(time*10)*Math.min(1,speed*.179)
      left.rotation.x=cycle*.39
      right.rotation.x=-left.rotation.x
      left.position.y=-.571+Math.max(0,cycle)*.168
      right.position.y=-.571+Math.max(0,-cycle)*.168
    }else base.rotation.y=-root.rotation.y
  }
  update(0)
  return {root,update}
}
