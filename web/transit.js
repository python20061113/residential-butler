import * as T from './vendor/three.module.js';

// Retain the world pose across hierarchy changes. Re-evaluate the target
// every frame so a moving hand or a closing drawer carries its endpoint.
export function transit(){
  const active=new Map();
  function begin(entry){
    const g=entry.group;
    active.delete(g);
    if(!g.parent)return ()=>{};
    g.updateWorldMatrix(true,false);
    const from=g.matrixWorld.clone();
    return (seconds=.42)=>{
      if(!g.parent)return;
      g.updateMatrix();
      const end=g.matrix.clone(),parent=g.parent;
      const a=new T.Vector3(),b=new T.Vector3(),q=new T.Quaternion();
      from.decompose(a,q,b);
      let elapsed=0;
      function step(dt){
        if(g.parent!==parent||entry.physics)return true;
        elapsed+=dt;
        parent.updateWorldMatrix(true,false);
        const pos=new T.Vector3(),scale=new T.Vector3(),rot=new T.Quaternion();
        end.clone().premultiply(parent.matrixWorld).decompose(pos,rot,scale);
        const u=Math.min(1,elapsed/seconds),t=u*u*(3-2*u);
        pos.lerp(a,1-t);pos.y+=.065*Math.sin(Math.PI*t);
        rot.slerp(q,1-t);scale.lerp(b,1-t);
        g.matrix.compose(pos,rot,scale).premultiply(parent.matrixWorld.clone().invert());
        g.matrix.decompose(g.position,g.quaternion,g.scale);
        g.updateWorldMatrix(false,true);
        return u===1;
      }
      active.set(g,step);step(0);
    };
  }
  return {begin, moving: entry => active.has(entry.group),
    tick(dt){for(const [g,fn] of active)if(fn(Math.min(dt,.05)))active.delete(g)}
  };
}

export function bouncePanels(body,ext,panels,restitution){
  for(const m of panels){
    if(!m.parent || !m.visible)continue;
    m.updateWorldMatrix(true,false);
    const g=m.geometry;
    if(!g.boundingBox)g.computeBoundingBox();
    const local=m.worldToLocal(body.com.clone()),box=g.boundingBox;
    const axes=['x','y','z'];
    let depth=Infinity,normal;
    for(const k of axes){
      const dir=new T.Vector3();dir[k]=1;dir.transformDirection(m.matrixWorld);
      const r=.985*(Math.abs(dir.x)*ext.x+Math.abs(dir.y)*ext.y+Math.abs(dir.z)*ext.z);
      const delta=local[k]-(box.min[k]+box.max[k])/2;
      const overlap=(box.max[k]-box.min[k])*.49+r-Math.abs(delta);
      if(overlap<=0){normal=null;break}
      if(overlap<depth){depth=overlap;normal=dir.multiplyScalar(delta<0?-1:1)}
    }
    if(!normal)continue;
    body.com.addScaledVector(normal,depth);
    const speed=body.vel.dot(normal);
    if(speed<0)body.vel.addScaledVector(normal,-(1+Math.max(.24,restitution))*speed);
  }
}
