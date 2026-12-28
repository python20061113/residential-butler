import * as T from './vendor/three.module.js';

// Round each edge inside its original envelope. Keep face UVs and box dimensions for picking.
export function mill(w,h,d,r=.012,steps=1){
  r=Math.min(r,w*.44,h*.44,d*.44);
  if(r<.001) return new T.BoxGeometry(w,h,d);
  const n=2*steps+1, geo=new T.BoxGeometry(w,h,d,n,n,n);
  const {position:p,normal,uv}=geo.attributes;
  const half=new T.Vector3(w,h,d).multiplyScalar(.5), v=new T.Vector3(), dir=v.clone();
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i);
    for(const a of ['x','y','z']){
      const t=Math.round((1-Math.abs(v[a])/half[a])*n/2)/steps;
      dir[a]=Math.sign(v[a])*(1-t);
      v[a]=Math.sign(v[a])*(half[a]-r);
    }
    dir.normalize();v.addScaledVector(dir,r);
    const face=Math.floor(i/((n+1)**2));
    const u=face<2?v.z/d:v.x/w, b=face===2||face===3?v.z/d:v.y/h;
    uv.setXY(i,.5+u*([0,5].includes(face)?-1:1),.5+b*(face===2?-1:1));
    p.setXYZ(i,v.x,v.y,v.z);normal.setXYZ(i,dir.x,dir.y,dir.z);
  }
  return geo;
}

export function finish(mat,kind,color){
  const c=document.createElement('canvas'), N=512;
  c.width=c.height=N;
  const g=c.getContext('2d');
  let s=321;
  const rand=()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296);
  g.fillStyle=color;g.fillRect(0,0,N,N);
  if(kind==='plank'||kind==='wood'){
    const rows=kind==='plank'?10:1, h=N/rows;
    for(let j=0;j<rows;j++){
      g.save();g.beginPath();g.rect(0,j*h,N,h);g.clip();
      if(rows>1){
        const x=rand()*N;
        g.fillStyle='#220d0244';g.fillRect(0,j*h,N,1.55);g.fillRect(x,j*h,1.4,h);
        g.fillStyle='#ffe0ae25';g.fillRect(0,j*h+1.5,N,1);
        g.fillStyle=rand()<.5?'#ffc69015':'#43180519';g.fillRect(0,j*h,x,h);
      }
      for(let i=0;i<h*2;i++){
        const y=(j+rand())*h;
        g.strokeStyle=rand()<.47?'#f9c78a1c':'#40160421';g.lineWidth=.2+rand()*1.25;
        g.beginPath();g.moveTo(0,y);
        for(let k=0;k<=N;k+=8)g.lineTo(k,y+Math.sin(k*.024+y*.012)*1.6+Math.sin(k*.051+y*.12)*.65+rand()*.45);
        g.stroke();
      }
      g.restore();
    }
  } else if(kind==='stone'){
    for(let i=0;i<13;i++){
      let x=rand()*700-80;g.beginPath();g.moveTo(x,0);
      for(let y=0;y<=N;y+=4)g.lineTo(x+=rand()*9-3,y);
      g.lineWidth=rand()*1.6;g.strokeStyle='#67584d28';g.stroke();
    }
    g.strokeStyle='#70655355';g.lineWidth=2;g.strokeRect(0,0,N,N);
  } else if(kind==='rug'){
    for(const inset of [7,12,26,30,50,54,70]){
      g.strokeStyle=inset%2?'#dfb06c':'#dcc8a0';g.lineWidth=inset===30?5:1.75;
      g.strokeRect(inset,inset,N-inset*2,N-inset*2);
    }
    for(let x=42;x<500;x+=24)for(let y=42;y<500;y+=24){
      g.save();g.translate(x,y);g.rotate(Math.PI/4);g.fillStyle=x===42||y===42||x===474||y===474?'#ebc796':'#ecd2a827';
      g.fillRect(-4,-4,8,8);g.restore();
    }
  }
  const pix=g.getImageData(0,0,N,N);
  for(let i=0;i<N*N;i++){
    const weave=kind==='cloth'||kind==='rug';
    const delta=(rand()-.5)*(weave?38:13)+(weave?((i%2)*2-1)*7:0);
    for(let k=0;k<3;k++)pix.data[i*4+k]+=delta;
  }
  g.putImageData(pix,0,0);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4;
  mat.map=map;mat.color.set(0xffffff);mat.userData.finish=kind;
  if(kind!=='wall'){mat.bumpMap=map;mat.bumpScale=kind==='cloth'?.003:.008}
  return mat;
}
export function lathe(parent,mat,x,y,z,profile){
  const mesh=new T.Mesh(new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),48),mat);
  mesh.position.set(x,y,z);mesh.castShadow=mesh.receiveShadow=true;parent.add(mesh);return mesh;
}

export function foliage(parent,x,z,ceramic,brass,soil){
  lathe(parent,ceramic,x,0,z,[[0,0],[.131,0],[.14,.017],[.143,.05],[.18,.12],[.207,.30],[.21,.39],[.218,.4],[.215,.416],[.19,.416],[.185,.38],[0,.38]]);
  lathe(parent,brass,x,.396,z,[[.216,0],[.218,.012]]);
  lathe(parent,soil,x,.39,z,[[.19,0],[0,.012]]);
  const pos=[],colors=[],index=[];
  const green=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.48});
  for(let i=0;i<25;i++){
    const a=i*2.39996, len=.46+.2*Math.cos(i*1.27), spread=.32+.29*Math.sin(i*1.79);
    const height=.33+.59*(1-spread)+.19*Math.cos(i*.63);
    const start=pos.length/3;
    for(let k=0;k<=16;k++){
      const t=k/16, arc=t*spread+.05, y=.39+t*height+len*.23*Math.sin(t*Math.PI)-spread*t**5*.39;
      const width=t<.35?.004:.095*Math.pow(Math.sin(Math.PI*(t-.35)/.65),.75);
      for(const f of [-1,-.08,0,.08,1]){
        pos.push(x+Math.cos(a)*arc-Math.sin(a)*f*width,y+Math.abs(f)*width*.32+f*width*Math.sin(a)*.57,z+Math.sin(a)*arc+Math.cos(a)*f*width);
        const tint=new T.Color(f===0?'#a9bb66':i%3===0?'#608744':i%3===1?'#275e43':'#447a4a').multiplyScalar(.48+t*.83);
        colors.push(tint.r,tint.g,tint.b);
      }
      if(k)for(let j=0;j<4;j++){const p=start+k*5+j;index.push(p-5,p,p+1,p-5,p+1,p-4)}
    }
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.setIndex(index);geo.computeVertexNormals();
  const leaves=new T.Mesh(geo,green);leaves.castShadow=leaves.receiveShadow=true;parent.add(leaves);
}
