import * as T from './vendor/three.module.js';
export function appliances({scene,upper,box,objects,storage,brass,dark,ivory,walnut,vinylSystem,notify,resume,rise}){
  const remotes=[];
  function group(parent,x,y,z){
    const g=new T.Group();parent.add(g);g.position.set(x,y,z);return g;
  }
  function disk(g,x,y,z,r,h,mat){
    const mesh=new T.Mesh(new T.CylinderGeometry(r,r,h,40),mat);
    g.add(mesh);mesh.position.set(x,y,z);return mesh;
  }
  function register(g,key){
    g.traverse(m=>{if(m.isMesh){m.userData={key,floor:1,name:key==='projector'?'卧室放映机':'书房音响'};objects.push(m)}});
  }
  for(const [tv,x,y,z] of [['living',-6.35,.532,4.48],['utility',9.44,.685,-4.34]]){
    const g=group(scene,x,y,z);
    const mesh=box(0,.016,0,.096,.032,.278,dark,false,g);
    box(0,.03,0,.087,.008,.266,walnut,false,g);
    disk(g,0,.037,-.043,.035,.009,brass);
    disk(g,0,.042,-.043,.024,.007,dark);
    disk(g,-.024,.038,-.102,.012,.007,new T.MeshStandardMaterial({color:0xcb4939}));
    for(let i=0;i<4;i++)for(const side of [-1,1])box(side*.022,.036,.02+i*.027,.029,.008,.014,i===0?brass:ivory,false,g);
    remotes.push(storage.prop({key:'remote-'+tv,kind:'remote',tv,name:(tv==='living'?'客厅':'家务间')+'遥控器'},g,mesh,{width:.096,height:.044,depth:.278}));
  }
  const speaker=group(upper,-5.79,.78,-4.55);
  box(0,.198,0,.61,.396,.265,walnut,false,speaker);
  box(0,.2,.135,.585,.365,.02,dark,false,speaker);
  for(const side of [-1,1]){
    for(const [r,z,mat] of [[.123,.15,brass],[.114,.156,dark],[.054,.162,walnut],[.039,.17,dark]])
      disk(speaker,side*.145,.184,z,r,.012,mat).rotation.x=Math.PI/2;
    disk(speaker,side*.234,.408,0,.032,.025,brass);
  }
  const player=group(upper,-6.7,2.49,6.68);
  box(0,.34,0,.075,.62,.075,brass,false,player);
  box(0,.05,0,.62,.24,.45,ivory,false,player);
  for(let i=0;i<9;i++)box(-.24+i*.024,.06,-.226,.012,.115,.012,dark,false,player);
  for(const [r,z,m] of [[.102,-.237,dark],[.089,-.26,brass],[.077,-.276,dark]])
    disk(player,.148,.046,z,r,.036,m).rotation.x=Math.PI/2;
  register(player,'projector');
  const slots={
    stereo:{x:-5.79,y:rise+1.18,z:-4.55,floor:1},
    projector:{x:-6.7,y:rise+2.665,z:6.68,floor:1},
    vinyl_player:{x:-8.92,y:-3.8+.902,z:.93,floor:-1}
  };
  const loaded=new Map();
  const video=document.createElement('video');
  video.playsInline=true;
  const texture=new T.VideoTexture(video);texture.colorSpace=T.SRGBColorSpace;
  const photoCanvas=document.createElement('canvas');
  photoCanvas.width=1920;photoCanvas.height=1080;
  const photoCtx=photoCanvas.getContext('2d');
  photoCtx.imageSmoothingEnabled=true;photoCtx.imageSmoothingQuality='high';
  const photoTex=new T.CanvasTexture(photoCanvas);
  photoTex.colorSpace=T.SRGBColorSpace;
  photoTex.minFilter=T.LinearMipmapLinearFilter;
  photoTex.magFilter=T.LinearFilter;
  photoTex.anisotropy=8;
  let activeMode='none',photoReady=false,photoPaused=false,photoToken=0,loadedName='';
  const mat=new T.MeshBasicMaterial({map:texture,toneMapped:false});
  const screen=new T.Mesh(new T.PlaneGeometry(3.72,2.0925),mat);
  screen.position.set(-6.7,1.63,.19);upper.add(screen);
  const wash=new T.Mesh(screen.geometry,new T.MeshBasicMaterial({color:0xfff0da,transparent:true,opacity:.36,depthWrite:false}));
  screen.add(wash);wash.position.z=.004;
  const beam=new T.Mesh(new T.ConeGeometry(1.52,6.26,40,1,true),new T.MeshBasicMaterial({color:0xb3dcff,transparent:true,opacity:.032,depthWrite:false,side:T.DoubleSide}));
  beam.rotation.x=Math.PI/2-.14;beam.position.set(-6.61,2.08,3.3);upper.add(beam);
  const glow=new T.PointLight(0xb0d8ff,3,5);glow.position.set(-6.7,1.65,1.22);upper.add(glow);
  const get=k=>JSON.parse(localStorage.getItem('studio.'+k)||'[]');
  const put=(k,v)=>localStorage.setItem('studio.'+k,JSON.stringify(v));
  let tracks=get('queue'),favs=get('favorites'),index=-1,loop=localStorage.getItem('studio.loop')==='1';
  const pos=()=>speaker.getWorldPosition(new T.Vector3());
  function play(i){
    if(!tracks.length)return;
    index=(i+tracks.length)%tracks.length;
    vinylSystem.playLocalAudio(tracks[index],pos,()=>{if(loop||index+1<tracks.length)play(index+1)});
    render();
  }
  const ui=document.createElement('dialog');
  ui.style.cssText='background:#24221f;color:#fff2df;padding:26px;border:1px solid #967756;border-radius:18px;width:min(660px,82vw);max-height:68vh;overflow:auto';
  document.body.append(ui);
  ui.onclose=()=>resume();
  function render(){
    ui.replaceChildren();
    function btn(label,fn,parent=ui,icon=false){
      const b=document.createElement('button');
      b.textContent=label;
      if(icon){
        b.style.cssText='width:38px;height:38px;border-radius:50%;border:1px solid #8a6b42;background:#2d2219;color:#f5e4c3;font-size:16px;margin:4px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;padding:0';
      }else{
        b.style.cssText='margin:4px;padding:6px 12px;border-radius:999px;border:1px solid #6b5336;background:#2b221a;color:#f5e4c3;cursor:pointer;font-size:13px';
      }
      parent.append(b);b.onclick=fn;return b;
    }
    const header=document.createElement('div');
    header.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px';
    const title=document.createElement('h2');
    title.style.cssText='margin:0;font-size:18px;color:#f8e6c2';
    title.textContent='书房音响 · '+(tracks[index]?.name||'本地唱片库');
    header.append(title);
    btn('✕',()=>ui.close(),header,true).title='关闭';
    ui.append(header);
    const bar=document.createElement('div');
    bar.style.cssText='display:flex;align-items:center;flex-wrap:wrap;gap:2px;margin-bottom:10px';
    ui.append(bar);
    btn('⏮',()=>play(index-1),bar,true).title='上一首';
    const playBtn=btn(index>=0?'⏸':'▶',()=>index<0?play(0):vinylSystem.toggle(),bar,true);
    playBtn.style.background='#c89a50';playBtn.style.color='#1d130b';playBtn.title='播放 / 暂停';
    btn('⏭',()=>play(index+1),bar,true).title='下一首';
    const loopBtn=btn('🔁',()=>{loop=!loop;localStorage.setItem('studio.loop',loop?'1':'0');render()},bar,true);
    loopBtn.style.borderColor=loop?'#e5b96b':'#554434';loopBtn.style.opacity=loop?'1':'0.55';loopBtn.title=loop?'列表循环':'顺序播放';
    const replace=list=>{
      if(index>=0)vinylSystem.eject(tracks[index]);
      tracks=list;index=-1;put('queue',tracks);render();
    };
    const library=async()=>{
      const r=await fetch('/api/studio');if(!r.ok)throw Error();
      return r.json();
    };
    btn('每日推荐',async()=>{
      try{
        const day=Math.floor((Date.now()-new Date().getTimezoneOffset()*60000)/86400000);
        const list=await library();
        replace(list.sort((a,b)=>Math.sin(a.id+day)-Math.sin(b.id+day)).slice(0,24));
      }catch{notify('无法加载本地音乐库')}
    });
    btn('喜爱推荐',async()=>{
      if(!favs.length)return notify('先用 ♡ 收藏喜欢的曲目');
      try{
        const words=name=>name.replace(/\.[^.]+$/,'').toLowerCase().split(/[\s_·—【】()（）-]+/).filter(w=>w.length>1);
        const liked=new Set(favs.flatMap(t=>words(t.name)));
        const score=t=>words(t.name).filter(w=>liked.has(w)).length;
        const matches=(await library()).filter(t=>score(t)&&!favs.some(f=>f.id===t.id));
        replace([...favs,...matches.sort((a,b)=>score(b)-score(a)).slice(0,16)]);
      }catch{notify('无法加载本地音乐库')}
    });
    btn('我的收藏',()=>replace([...favs].reverse()));
    btn('添加曲目',async()=>{
      try{
        const list=await library(),input=document.createElement('input'),results=document.createElement('div');
        input.placeholder='按名称筛选本地音频';ui.prepend(input,results);
        input.oninput=()=>{
          results.replaceChildren();
          for(const t of list.filter(t=>t.name.toLowerCase().includes(input.value.trim().toLowerCase())).slice(0,12)){
            btn('＋ '+t.name,()=>{
              if(!tracks.some(s=>s.id===t.id))tracks.push(t);
              put('queue',tracks);render();
            },results);
          }
        };
        input.oninput();input.focus();
      }catch{notify('无法加载本地音乐库')}
    });
    btn('清空列表',()=>replace([]));
    if(!tracks.length)ui.append(document.createElement('br'),'拿着唱片对准音响按 E 添加，或选择推荐列表。');
    tracks.forEach((t,i)=>{
      const row=document.createElement('div');ui.append(row);
      const loved=favs.some(f=>f.id===t.id);
      btn(loved?'♥':'♡',()=>{favs=loved?favs.filter(f=>f.id!==t.id):[...favs,t];put('favorites',favs);render()},row);
      btn('↑',()=>{if(i){
        const now=tracks[index];[tracks[i-1],tracks[i]]=[tracks[i],tracks[i-1]];
        index=tracks.indexOf(now);put('queue',tracks);render();
      }},row);
      btn('移除',()=>{
        const now=tracks[index];if(now===t)vinylSystem.eject(t);
        tracks.splice(i,1);index=tracks.indexOf(now);put('queue',tracks);render();
      },row);
      btn(t.name,()=>play(i),row);
    });
  }
  function drawProjectedPhoto(img,name){
    photoCtx.fillStyle='#0b0a09';
    photoCtx.fillRect(0,0,1920,1080);
    if(img){
      const ir=img.width/(img.height||1),br=1920/1080;
      let dw=1920,dh=1080;
      if(ir>br)dh=1920/ir;else dw=1080*ir;
      photoCtx.drawImage(img,(1920-dw)/2,(1080-dh)/2,dw,dh);
    }else{
      photoCtx.fillStyle='#f4e7ca';
      photoCtx.font='bold 46px system-ui';
      photoCtx.textAlign='center';
      photoCtx.fillText('正在读取照片「'+String(name||'')+'」…',960,540);
      photoCtx.textAlign='start';
    }
    photoTex.needsUpdate=true;
  }
  function load(key,e){
    const ok=key==='projector'?(e?.item.kind==='video'||e?.item.kind==='photo'||!!e?.item.preview):e?.item.kind==='audio';
    if(!ok)return false;
    const old=loaded.get(key);
    if(old?.state==='placed'&&old.loaded){notify('请先取下上一份介质');return false}
    const p=slots[key];
    loaded.set(key,e);storage.unload(e,p,p.floor);
    setTimeout(()=>{
      if(!e.loaded||e.state!=='placed')return;
      if(key==='vinyl_player')vinylSystem.playLocalAudio(e.item);
      else interact(key,e);
    },620);
    return true;
  }
  function interact(key,e){
    if(key==='stereo'){
      if(e?.item.kind==='audio'){
        if(!tracks.some(t=>t.id===e.item.id))tracks.push({id:e.item.id,name:e.item.name});
        put('queue',tracks);play(tracks.findIndex(t=>t.id===e.item.id));
      }else{document.exitPointerLock?.();render();ui.showModal()}
    }else{
      if(e?.item.kind==='photo'||e?.item.preview){
        video.pause();video.removeAttribute('src');video.load();
        activeMode='photo';photoPaused=false;photoReady=true;loadedName=e.item.name||'';
        mat.map=photoTex;mat.needsUpdate=true;
        const tok=++photoToken;
        drawProjectedPhoto(null,e.item.name);
        const img=new Image();
        img.decoding='async';
        img.onload=()=>{if(tok===photoToken){drawProjectedPhoto(img,e.item.name);photoReady=true;}};
        img.onerror=()=>{if(tok===photoToken){photoReady=false;notify('无法读取这张照片');}};
        img.src='/api/preview?id='+encodeURIComponent(e.item.id);
        notify('正在投影照片「'+e.item.name+'」 · 关掉卧室灯效果更清晰');
        return;
      }
      if(e?.item.kind==='video'){
        photoToken++;photoReady=false;photoPaused=false;activeMode='video';loadedName=e.item.name||'';
        mat.map=texture;mat.needsUpdate=true;
        video.src='/api/media?id='+encodeURIComponent(e.item.id);
      }
      if(activeMode==='photo'){
        photoPaused=!photoPaused;
        notify(photoPaused?'已暂停投影画面':'已恢复投影画面');
        return;
      }
      if(!video.src)return notify('拿着胶卷或从相册抽出的照片对准卧室放映机按 E');
      if(video.paused)video.play().catch(()=>notify('放映失败，请检查视频格式'));else video.pause();
    }
  }
  function butlerProjector(act={}){
    const op=String(act.op||'stop');
    if(op==='pause'){
      if(activeMode==='photo')photoPaused=true;
      else if(activeMode==='video')video.pause();
      notify('已暂停卧室放映机');
      return;
    }
    if(op==='resume'){
      if(activeMode==='photo')photoPaused=false;
      else if(activeMode==='video'&&video.src)void video.play().catch(()=>{});
      notify('已恢复卧室放映机');
      return;
    }
    if(op==='stop'||op==='eject'){
      photoToken++;activeMode='none';photoReady=false;photoPaused=false;loadedName='';
      video.pause();video.removeAttribute('src');video.load();
      const prev=loaded.get('projector');
      if(prev){prev.loaded=false;loaded.delete('projector');}
      notify('已关闭卧室放映机');
      return;
    }
    if((op==='play_video'||op==='play_photo')&&act.mediaItem?.id){
      const fakeEntry={item:{...act.mediaItem,kind:op==='play_photo'?'photo':'video'}};
      interact('projector',fakeEntry);
    }
  }
  function getProjectorState(){
    return {active:activeMode!=='none',mode:activeMode,paused:activeMode==='video'?video.paused:photoPaused,mediaName:loadedName};
  }
  return {remotes,interact,ui,slots,load,butlerProjector,getProjectorState,tick(on,screenVisible=true){
    for(const [key,e] of loaded){
      if(e.state==='placed'&&e.loaded)continue;
      loaded.delete(key);e.loaded=false;
      if(key==='projector'){
        photoToken++;activeMode='none';photoReady=false;photoPaused=false;loadedName='';
        video.pause();video.removeAttribute('src');video.load();
      } else vinylSystem.eject(e.item);
    }
    const vis=(activeMode==='photo'&&photoReady&&!photoPaused)||(activeMode==='video'&&video.readyState>=2&&!video.ended);
    screen.visible=screenVisible&&vis;
    if(!screenVisible){glow.visible=beam.visible=false;return;}
    mat.color.setScalar(on?.61:1);wash.visible=on;
    glow.visible=beam.visible=screen.visible&&!on;
  }};
}
