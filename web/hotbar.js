import * as T from './vendor/three.module.js';

// Draw a thumbnail only on acquisition. Reuse the existing GL context and geometry.
export function createHotbar(renderer,count){
  const belt=document.createElement('div');
  belt.id='carry-slots';
  belt.setAttribute('role','listbox');
  belt.setAttribute('aria-label','手持物品');
  const size=100;
  const slots=Array.from({length:count},(_,i)=>{
    const cell=document.createElement('span');
    cell.dataset.key=i+1;
    cell.setAttribute('role','option');
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=size;
    cell.append(canvas);
    belt.append(cell);
    return {cell,ctx:canvas.getContext('2d')};
  });
  document.body.append(belt);
  const icons=new WeakMap();
  const stage=new T.Scene();
  const sun=new T.DirectionalLight(0xfff6e0,2);
  sun.position.set(-2,4,3);
  const view=new T.OrthographicCamera(-1,1,1,-1,.01,60);
  stage.add(sun,new T.HemisphereLight(0xffffff,0xe0dbdb,2));
  const target=new T.WebGLRenderTarget(size,size,{colorSpace:T.SRGBColorSpace,samples:4});
  async function thumbnail(entry){
    const group=new T.Group();
    const root=entry.group;
    root.updateWorldMatrix(true,true);
    const inv=root.matrixWorld.clone().invert();
    root.traverseVisible(m=>{
      if(!m.isMesh||m.userData.storage&&m.userData.storage!==entry)return;
      const part=new T.Mesh(m.geometry,m.material);
      const mat=new T.Matrix4().multiplyMatrices(inv,m.matrixWorld);
      mat.decompose(part.position,part.quaternion,part.scale);
      group.add(part);
    });
    group.updateMatrixWorld(true);
    const bounds=new T.Box3().setFromObject(group);
    if(bounds.isEmpty())return;
    const center=bounds.getCenter(new T.Vector3());
    const dims=bounds.getSize(new T.Vector3());
    group.position.copy(center).negate();
    group.updateMatrixWorld(true);
    view.position.set(dims.z>dims.x*1.6?4:2,dims.y<.1?6:2.65,4);
    view.lookAt(0,0,0);
    view.zoom=1.85/Math.max(.01,dims.length());
    view.updateProjectionMatrix();
    const old=renderer.getRenderTarget(),alpha=renderer.getClearAlpha();
    const pixels=new Uint8Array(size*size*4);
    stage.add(group);
    let read;
    try{
      renderer.setRenderTarget(target);
      renderer.setClearAlpha(0);
      renderer.render(stage,view);
      if(renderer.readRenderTargetPixelsAsync)read=renderer.readRenderTargetPixelsAsync(target,0,0,size,size,pixels);
      else renderer.readRenderTargetPixels(target,0,0,size,size,pixels);
    }finally{
      renderer.setRenderTarget(old);
      renderer.setClearAlpha(alpha);
      stage.remove(group);
    }
    await read;
    // Flip WebGL bottom-up rows to Canvas2D top-down and re-center opaque pixels cleanly
    const flipped=new Uint8ClampedArray(size*size*4);
    let minX=size,minY=size,maxX=-1,maxY=-1;
    for(let y=0;y<size;y++){
      const srcY=size-1-y;
      for(let x=0;x<size;x++){
        const si=(srcY*size+x)*4;
        const di=(y*size+x)*4;
        const a=pixels[si+3];
        flipped[di]=pixels[si];
        flipped[di+1]=pixels[si+1];
        flipped[di+2]=pixels[si+2];
        flipped[di+3]=a;
        if(a>8){
          if(x<minX)minX=x;
          if(x>maxX)maxX=x;
          if(y<minY)minY=y;
          if(y>maxY)maxY=y;
        }
      }
    }
    if(maxX<minX||maxY<minY)return new ImageData(flipped,size,size);
    const out=new Uint8ClampedArray(size*size*4);
    const bw=maxX-minX+1,bh=maxY-minY+1;
    const dstX0=Math.round(size*0.5-bw*0.5);
    const dstY0=Math.round(size*0.52-bh*0.5);
    for(let y=0;y<bh;y++){
      const dy=dstY0+y;
      if(dy<0||dy>=size)continue;
      const sy=minY+y;
      for(let x=0;x<bw;x++){
        const dx=dstX0+x;
        if(dx<0||dx>=size)continue;
        const si=(sy*size+(minX+x))*4;
        const di=(dy*size+dx)*4;
        out[di]=flipped[si];
        out[di+1]=flipped[si+1];
        out[di+2]=flipped[si+2];
        out[di+3]=flipped[si+3];
      }
    }
    return new ImageData(out,size,size);
  }
  return (index,entry,selected)=>{
    const slot=slots[index];
    if(slot.selected!==selected){
      slot.selected=selected;
      slot.cell.classList.toggle('selected',selected);
      slot.cell.setAttribute('aria-selected',String(selected));
    }
    if(slot.entry===entry)return;
    slot.entry=entry;
    slot.cell.setAttribute('aria-label',(index+1)+' '+(entry?.item.name||'空'));
    slot.ctx.clearRect(0,0,size,size);
    if(!entry)return;
    if(!icons.has(entry))icons.set(entry,thumbnail(entry));
    icons.get(entry).then(img=>{
      if(slot.entry===entry&&img)slot.ctx.putImageData(img,0,0);
    }).catch(()=>icons.delete(entry));
  };
}
