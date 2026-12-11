// Slab intersection in segment time. The broad-phase and the slab pass use
// the same padding, including when one or more axis velocities are zero.
function trace(a,b,boxes,padding,any) {
  const x=a.x,y=a.y,z=a.z,dx=b.x-x,dy=b.y-y,dz=b.z-z
  const minX=Math.min(x,b.x)-padding,maxX=Math.max(x,b.x)+padding
  const minY=Math.min(y,b.y)-padding,maxY=Math.max(y,b.y)+padding
  const minZ=Math.min(z,b.z)-padding,maxZ=Math.max(z,b.z)+padding
  let best=1
  for(let i=0;i<boxes.length;i++){
    const {min,max}=boxes[i]
    if(max.x<minX||min.x>maxX||max.z<minZ||min.z>maxZ||max.y<minY||min.y>maxY)continue
    let lo=0,hi=best
    if(dx){
      lo=Math.max(lo,((dx>0?min.x-padding:max.x+padding)-x)/dx)
      hi=Math.min(hi,((dx>0?max.x+padding:min.x-padding)-x)/dx)
      if(hi<lo)continue
    }
    if(dz){
      lo=Math.max(lo,((dz>0?min.z-padding:max.z+padding)-z)/dz)
      hi=Math.min(hi,((dz>0?max.z+padding:min.z-padding)-z)/dz)
      if(hi<lo)continue
    }
    if(dy){
      lo=Math.max(lo,((dy>0?min.y-padding:max.y+padding)-y)/dy)
      hi=Math.min(hi,((dy>0?max.y+padding:min.y-padding)-y)/dy)
      if(hi<lo)continue
    }
    if(any)return true
    if(lo===0)return 0
    best=lo
  }
  return any?false:best
}

export function cast(a,b,boxes,padding=0){
  return trace(a,b,boxes,padding,false)
}

export function blocked(a,b,boxes) {
  return trace(a,b,boxes,0,true)
}
