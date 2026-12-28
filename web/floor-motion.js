import * as T from './vendor/three.module.js';
import {mill} from './craft.js';

export function makeBins(parent,drawers,targets){
  const shells=[], white=new T.MeshStandardMaterial({color:'#f7f2e7',roughness:.32});
  const trim=new T.MeshStandardMaterial({color:'#474f57',roughness:.5});
  const specs=[
    [-8.15,-2.46,.12,'#66b8c8'],[-6.74,-3.32,-.09,'#f2a981'],
    [-6.88,-2.04,-.23,'#98b9a1'],[-8.05,-1.23,.28,'#cf9195']
  ];
  specs.forEach(([x,z,yaw,color],i)=>{
    const shell=new T.Group(), lid=new T.Group(), tray=new T.Group();
    parent.add(shell,lid);shell.add(tray);
    const spec={key:'store',shelf:i+1,count:4,container:true,floor:-1};
    const plastic=new T.MeshStandardMaterial({color,roughness:.34});
    function part(g,mat,x,y,z,w,h,d,r=.014){
      const mesh=new T.Mesh(mill(w,h,d,r,2),mat);
      mesh.position.set(x,y,z);mesh.castShadow=mesh.receiveShadow=true;
      mesh.userData={...spec};targets.push(mesh);g.add(mesh);return mesh;
    }
    part(shell,plastic,0,.043,0,.86,.074,.66,.03);
    for(const s of [-1,1]){
      part(shell,plastic,0,.281,s*.319,.866,.48,.052,.024).rotation.x=s*.043;
      part(shell,plastic,s*.416,.281,0,.052,.48,.62,.024).rotation.z=-s*.043;
      part(shell,white,0,.405,s*.356,.255,.097,.023,.013);
      part(shell,trim,0,.405,s*.368,.211,.056,.015,.009);
      for(const edge of [-1,1]){
        part(shell,plastic,edge*.368,.242,s*.345,.025,.327,.019).rotation.x=s*.043;
        part(shell,trim,edge*.341,.018,s*.255,.095,.036,.063);
      }
      part(lid,trim,s*.468,-.032,0,.044,.102,.194);
      part(lid,white,s*.489,-.054,0,.022,.033,.16);
      part(lid,white,0,.043,s*.316,.827,.018,.031);
      part(lid,white,s*.394,.043,0,.032,.018,.61);
    }
    for(const s of [-1,1]){
      part(shell,plastic,0,.482,s*.334,.903,.026,.047,.012);
      part(shell,plastic,s*.428,.482,0,.047,.026,.621,.012);
    }
    const lidTop=part(lid,white,0,0,0,.94,.071,.752,.032);
    for(let j=-2;j<=2;j++)part(lid,white,j*.138,.038,0,.057,.011,.52);
    shell.position.set(x,0,z);shell.rotation.y=yaw;
    tray.position.y=.118;
    const innerFloor=part(shell,plastic,0,.103,0,.79,.031,.565);
    const bin={shell,lid,drawer:tray,key:'store',floor:-1,width:.81,contentsZ:0,contentsY:.01,count:4,
      tight:true,mode:'binders',layer:i+1,bin:true,innerFloor,lidTop};
    innerFloor.userData={...innerFloor.userData,binSurface:bin};
    lidTop.userData={...lidTop.userData,lidBin:bin};
    lid.position.copy(shell.position);lid.position.y+=.542;lid.rotation.y=yaw;
    shells.push(bin);drawers.set('store:'+(i+1),bin);
  });
  return shells;
}

// Horizontal rigid bodies use metres, seconds, kilograms and kinetic friction.
export function floorMotion({looseDecor,bins,obstacles,storage,opened,notify,rugHeightUnderBox}){
  const states=new WeakMap();
  function body(g,floor,w,d,mass,mu){
    if(!states.has(g)) states.set(g,{g,vx:0,vz:0,spin:0});
    const b=states.get(g),c=Math.abs(Math.cos(g.rotation.y)),s=Math.abs(Math.sin(g.rotation.y));
    return Object.assign(b,{floor,mass,mu,a:(w*c+d*s)/2,b:(w*s+d*c)/2});
  }
  const blocked=(x,z,b)=>obstacles.some(o=>o.active&&o.floor===b.floor&&
    Math.abs(x-o.x)<o.a-.21+b.a && Math.abs(z-o.z)<o.b-.21+b.b);
  function resolve(b){
    const p=b.g.position;
    for(const o of obstacles){
      if(!o.active||o.floor!==b.floor) continue;
      const dx=p.x-o.x,dz=p.z-o.z;
      const ax=o.a-.21+b.a-Math.abs(dx),az=o.b-.21+b.b-Math.abs(dz);
      if(ax<=0||az<=0)continue;
      if(ax<az){p.x+=Math.sign(dx||1)*ax;b.vx=0}
      else{p.z+=Math.sign(dz||1)*az;b.vz=0}
    }

  }
  const lastBot=new T.Vector3();
  function tick(dt,player,previous,floor,ground,jump,bot,botFloor){

    if(dt<=0)return;
    const bodies=looseDecor.map(({g,floor,mass})=>body(g,floor,.43,.43,mass,.46));
    for(const bin of bins){
      if(bin.body?.state==='placed'&&!storage.moving(bin.body)&&!bin.body.physics&&bin.shell.parent)
        bodies.push(body(bin.shell,bin.floor,.94,.755,storage.massOf(bin.body),.38));
      if(bin.detached&&bin.cap?.state==='placed'&&!storage.moving(bin.cap)&&!bin.cap.physics&&bin.lid.parent)
        bodies.push(body(bin.lid,bin.cap.floor,.94,.75,storage.massOf(bin.cap),.27));
    }
    for(const e of storage.floorItems()){
      const {width,height,depth}=e.dims;
      const m=e.group.matrix.elements;
      const paper=e.item.kind==='paper',crate=e.item.kind==='packet';
      const b=body(e.group,e.floor,width,depth,storage.massOf(e),paper?.55:crate?.4:.29);
      b.a=(Math.abs(m[0])*width+Math.abs(m[4])*height+Math.abs(m[8])*depth)*.49;
      b.b=(Math.abs(m[2])*width+Math.abs(m[6])*height+Math.abs(m[10])*depth)*.49;
      b.file=e;bodies.push(b);
    }
    if(bot){
      const dx=bot.x-lastBot.x,dz=bot.z-lastBot.z;
      const botDist=Math.hypot(dx,dz);
      if(botDist>.0005&&botDist<.75){
        const tx=dx/botDist,tz=dz/botDist,botSpd=botDist/dt;
        for(const b of bodies){
          if(b.floor!==botFloor||b.mass>2.4)continue;
          const x=b.g.position.x-bot.x,z=b.g.position.z-bot.z;
          const rx=b.a+.31,rz=b.b+.31;
          if(Math.abs(x)<rx&&Math.abs(z)<rz){
            const cross=x*tz-z*tx;
            const sideSign=cross>=0?-1:1;
            const rLen=Math.hypot(x,z)||1;
            const ox=x/rLen,oz=z/rLen;
            let nx=ox*.55+(-tz*sideSign)*.65+tx*.25;
            let nz=oz*.55+(tx*sideSign)*.65+tz*.25;
            const nLen=Math.hypot(nx,nz)||1;
            nx/=nLen;nz/=nLen;
            const targetV=Math.min(2.35,Math.max(.95,botSpd*.55))/(1+b.mass*.42);
            const curProj=b.vx*nx+b.vz*nz;
            const add=Math.max(0,targetV-curProj);
            if(add>0){b.vx+=nx*add;b.vz+=nz*add;}
            const totV=Math.hypot(b.vx,b.vz);
            if(totV>2.55){b.vx=b.vx/totV*2.55;b.vz=b.vz/totV*2.55;}
            b.spin=T.MathUtils.clamp(b.spin+sideSign*Math.min(1.6,add*1.1),-2.2,2.2);
            const pen=Math.min(rx-Math.abs(x),rz-Math.abs(z));
            const push=Math.min(.14,pen*.55);
            b.g.position.x+=nx*push;b.g.position.z+=nz*push;
            resolve(b);
            if(b.file)b.file.touched=performance.now();
          }
        }
      }
      lastBot.copy(bot);
    }
    const dx=player.x-previous.x,dz=player.z-previous.z;
    const n=Math.ceil(dt*90),h=dt/n;
    if(!dx && !dz && !bodies.some(b=>b.vx||b.vz||b.spin))return;
    for(let i=1;i<=n;i++){
      const px=previous.x+dx*i/n,pz=previous.z+dz*i/n;
      for(const b of bodies){
        const p=b.g.position;
        if(floor===b.floor && Math.abs(ground-(floor<0?-3.8:floor*3.3))<.16 && jump<.15 && (dx||dz)){
          const x=p.x-px,z=p.z-pz;
          const ax=b.a+.21-Math.abs(x),az=b.b+.21-Math.abs(z);
          if(ax>0&&az>0){
            const nx=ax<az?Math.sign(x||1):0,nz=ax<az?0:Math.sign(z||1);
            const speed=(dx*nx+dz*nz)/dt;
            if(speed>0){
              const impulse=Math.max(0,Math.min(3.8,speed)*(1.06/(1+b.mass*.075))-b.vx*nx-b.vz*nz);
              b.vx+=nx*impulse;b.vz+=nz*impulse;
              b.spin=T.MathUtils.clamp(b.spin+(x*nz-z*nx)*impulse*1.6,-1.8,1.8);
              if(b.file)b.file.touched=performance.now();
            }
          }
        }
        const v=Math.hypot(b.vx,b.vz);
        if(!v && !b.spin)continue;
        p.x+=b.vx*h;p.z+=b.vz*h;
        b.g.rotateOnWorldAxis(up,b.spin*h);
        const drag=v?Math.max(0,1-b.mu*9.81*h/v):0;
        b.vx*=drag;b.vz*=drag;b.spin*=drag;
        resolve(b);
        if(b.file?.onFloor && rugHeightUnderBox){
          const baseY=b.floor<0?-3.8:b.floor*3.3;
          const rugTop=rugHeightUnderBox(p.x,p.z,b.a,b.b,b.floor)||0;
          const minY=baseY+rugTop+.003;
          if(p.y<minY)p.y=minY;
        }
      }
      for(let a=0;a<bodies.length;a++){
        const A=bodies[a],p=A.g.position;
        for(let j=a+1;j<bodies.length;j++){
          const B=bodies[j],q=B.g.position;
          if(A.floor!==B.floor||!(A.vx||A.vz||B.vx||B.vz))continue;
          const x=q.x-p.x,z=q.z-p.z,ox=A.a+B.a-Math.abs(x),oz=A.b+B.b-Math.abs(z);
          if(ox<=0||oz<=0)continue;
          const k=ox<oz?'x':'z',v='v'+k,sign=Math.sign(q[k]-p[k]||1);
          const w=B.mass/(A.mass+B.mass),d=Math.min(ox,oz)*sign;
          p[k]-=d*w;q[k]+=d*(1-w);
          const impulse=Math.max(0,(A[v]-B[v])*sign)*1.13*sign;
          A[v]-=impulse*w;B[v]+=impulse*(1-w);
          resolve(A);resolve(B);
        }
      }
    }

  }
  const up=new T.Vector3(0,1,0);
  return tick;
}
