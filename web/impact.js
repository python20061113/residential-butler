import * as T from './vendor/three.module.js';

// The actor root stays on the navigation surface. Angles below are relative
// to the pelvis, so both ankles and palms can support the recovery.
export function impactController(root,arms,elbows,carry,blocked){
  const {body,legs}=root.userData.rig;
  const nodes=[body,...arms,...elbows,...legs.flatMap(l=>[l.hip,l.knee,l.foot])];
  const smooth=T.MathUtils.smoothstep;
  let event;
  function hit(impulse,normal,mass){
    if(event?.down || impulse<.8)return;
    const yaw=root.rotation.y;
    let turn=0;
    const hard=mass>=2 && impulse>=33;
    if(hard){
      const occupied=blocked();
      const direction=Math.atan2(-normal.x,-normal.z)-yaw;
      const candidates=[direction,0,Math.PI/2,-Math.PI/2,Math.PI];
      const free=candidates.find(a=>[.36,.7,1.03].every(r=>
        !occupied(root.position.x+r*Math.sin(a+yaw),root.position.z+r*Math.cos(a+yaw))));
      turn=Math.atan2(Math.sin(free??0),Math.cos(free??0));
      if(free===undefined)turn=null;
    }
    const down=hard&&turn!==null;
    const state=event?.state??nodes.map(o=>({p:o.position.clone(),q:o.quaternion.clone()}));
    const side=normal.x*Math.cos(yaw)-normal.z*Math.sin(yaw);
    event={state,down,turn,yaw,t:0,side:side>=0?1:-1,strength:Math.min(.32,.06+impulse*.015)};
  }
  function tick(dt){
    if(!event)return false;
    const e=event;
    const t=e.t+=dt;
    nodes.forEach((o,i)=>{o.position.copy(e.state[i].p);o.quaternion.copy(e.state[i].q)});
    if(!e.down){
      if(t>=.65){event=null;return true}
      const angle=Math.sin(t*19)*e.strength*(1-t/.65)**2;
      body.rotation.z+=angle*e.side;
      body.rotation.x-=angle*.64;
      return true;
    }
    const fall=smooth(t,0,.53),push=smooth(t,1.04,1.72),rise=smooth(t,1.68,2.54);
    const blend=smooth(t,0,.27)*(1-smooth(t,2.25,2.68));
    const lean=1.41*fall-.88*push-.53*rise;
    root.rotation.y=e.yaw+e.turn*smooth(t,0,.45)*(1-smooth(t,2,2.68));
    const height=.752-.578*fall+.183*push+.395*rise;
    body.position.set(0,height,.23*fall-.39*push+.16*rise);
    body.rotation.set(lean,0,.045*Math.sin(11*t)*fall*(1-push));
    for(const {hip,knee,foot,side} of legs){
      hip.position.y=height;
      hip.position.z=body.position.z;
      const reach=-body.position.z-.34*fall*(1-push)+side*.109*push*(1-rise);
      const h=height-.076;
      const flex=Math.acos(T.MathUtils.clamp((reach*reach+h*h-.355**2-.347**2)/(.71*.347),-1,1));
      hip.rotation.x=-Math.atan2(reach,h)-flex/2;
      knee.rotation.x=flex;
      foot.rotation.x=-hip.rotation.x-flex;
    }
    for(const [i,arm] of arms.entries()){
      const occupied=carry[i?'right':'left'];
      const shoulderY=height+arm.position.y*Math.cos(lean);
      const brace=smooth(t,.16,.5)*(1-smooth(t,1.58,2.24));
      const length=T.MathUtils.clamp(shoulderY-.048,.12,.469);
      const flex=Math.acos(T.MathUtils.clamp((length**2-.222**2-.248**2)/(.444*.248),-1,1));
      const upper=Math.asin(.248*Math.sin(flex)/length);
      arm.rotation.set(occupied?-lean-1.18:brace*(upper-lean),0,(i?1:-1)*(occupied?.56:.065)*fall);
      elbows[i].rotation.x=occupied?-.18:-flex*brace;
    }
    nodes.forEach((o,i)=>{
      o.position.lerp(e.state[i].p,1-blend);
      o.quaternion.slerp(e.state[i].q,1-blend);
    });
    root.userData.pose=t<.53?'fall':t<1.04?'down':t<1.72?'brace':'rise';
    if(t>=2.68){root.rotation.y=e.yaw;event=null}
    return true;
  }
  return {hit,tick,get active(){return !!event},get down(){return !!event?.down}};
}
