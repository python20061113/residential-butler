import * as T from './vendor/three.module.js';

// Build a post-order list. Each child finishes before its own parent is carried away.
// Standalone non-box items on the same floor are paired into right (+1) and left (-1) hands.
export function tidyJob(items,{scene,butler,storage,leftArm,rightArm,leftElbow,rightElbow,opened,drawers,bookcases=[],basementShelves=[],route,stop,level,carry,onBinLid}) {
  const pos=g=>{g.updateWorldMatrix?.(true,false);return g.getWorldPosition(new T.Vector3())};
  const local=(g,x,y,z)=>g.localToWorld(new T.Vector3(x,y,z));
  const openShelves=new Set([...bookcases,...basementShelves]);
  const getOwner=e=>e?.owner||e?.home?.owner||null;
  const todo=new Set(items), steps=[], carrying=new Set();
  const allowed=e=>e&&!e.busy&&!e.physics&&e.group?.parent&&(['placed','open'].includes(e.state)||(e.state==='stored'&&todo.has(e)));
  const isBox=e=>carry?.isBox ? carry.isBox(e) : e?.item?.kind==='packet';

  function deriveFloorFromObj(d){
    if(Number.isFinite(d?.floor))return d.floor;
    if(!d?.drawer)return 0;
    const y=pos(d.drawer).y;
    return y<-.5?-1:y>1.8?1:0;
  }

  function findShelf(furniture,shelfNum,kind){
    const key=furniture||'';
    const num=Number(shelfNum)||1;
    if(key){
      const exact=drawers.get(key+':'+num);
      if(exact?.drawer?.parent)return exact;
      const bc=bookcases.find(b=>b.key===key && (b.layer===num||b.shelf===num) && b.drawer?.parent);
      if(bc)return bc;
      const bs=basementShelves.find(b=>b.key===key && (b.layer===num||b.shelf===num) && b.drawer?.parent);
      if(bs)return bs;
      for(const d of drawers.values())if(d.key===key && d.drawer?.parent)return d;
      const bcAny=bookcases.find(b=>b.key===key && b.drawer?.parent);
      if(bcAny)return bcAny;
      const bsAny=basementShelves.find(b=>b.key===key && b.drawer?.parent);
      if(bsAny)return bsAny;
    }
    if(kind==='album'){
      const gal=drawers.get('gallery:1');
      if(gal?.drawer?.parent)return gal;
    }
    const store=drawers.get('store:1');
    if(store?.drawer?.parent)return store;
    for(const d of drawers.values())if(d.drawer?.parent)return d;
    for(const b of bookcases)if(b.drawer?.parent)return b;
    for(const b of basementShelves)if(b.drawer?.parent)return b;
    return null;
  }

  function extractShelfHint(e){
    const seen=new Set();
    let cur=e;
    while(cur && !seen.has(cur)){
      seen.add(cur);
      const furn=cur.origin?.furniture || cur.home?.drawer?.key || cur.drawer?.key || cur.item?.furniture;
      const sh=cur.origin?.shelf || cur.home?.drawer?.layer || cur.home?.drawer?.shelf || cur.drawer?.layer || cur.drawer?.shelf || cur.item?.shelf;
      if(furn)return {furniture:furn,shelf:sh||1};
      cur=getOwner(cur);
    }
    return {furniture:'',shelf:1};
  }

  function ensureShelveHome(e){
    const home=e.home;
    if(home?.parent && (home.parent===scene || home.parent.parent) && !home.owner){
      if(!Number.isFinite(home.floor)&&home.drawer)home.floor=deriveFloorFromObj(home.drawer);
      return home;
    }
    const hint=extractShelfHint(e);
    const d=findShelf(hint.furniture,hint.shelf,e.item?.kind);
    if(!d)return null;
    e.home={
      parent:d.drawer,
      position:new T.Vector3(0,d.contentsY||0,d.contentsZ??(d.tight?-.02:-.2)),
      rotation:new T.Euler(),
      floor:deriveFloorFromObj(d),
      drawer:d,
      scale:new T.Vector3(.72,.72,.72),
      openShelf:openShelves.has(d)||!!d.openShelf,
    };
    return e.home;
  }

  // Synthesize ancestor chains for butler-fetched deep files carrying item.ancestors
  for(const leaf of [...todo]){
    if(getOwner(leaf) || !Array.isArray(leaf.item?.ancestors) || !leaf.item.ancestors.length)continue;
    const hint=extractShelfHint(leaf);
    const d=findShelf(hint.furniture,hint.shelf,leaf.item?.kind);
    if(!d?.drawer?.parent || !storage.createNestedAncestor)continue;
    const dFloor=deriveFloorFromObj(d);
    const homePos=new T.Vector3(0,d.contentsY||0,d.contentsZ??(d.tight?-.02:-.2));
    let parent=null;
    for(const [idx,meta] of leaf.item.ancestors.entries()){
      if(idx===0){
        parent=storage.createNestedAncestor(meta,d.drawer,homePos,dFloor,d);
      }else{
        const anc={
          uid:(meta.key||('anc:'+meta.id))+'#v'+idx,
          item:{...meta},
          group:null,mesh:null,dims:{width:.32,height:.05,depth:.24},
          state:'stored',floor:dFloor,drawer:d,children:[],owner:parent,
          home:{owner:parent,parent:parent?.group||null,floor:dFloor,position:new T.Vector3(0,.015,0),rotation:new T.Euler(),scale:new T.Vector3(1,1,1)},
        };
        parent=anc;
      }
    }
    if(parent){
      leaf.owner=parent;
      leaf.home={owner:parent,parent:parent.group||null,floor:dFloor,position:new T.Vector3(0,.015,0),rotation:new T.Euler(),scale:new T.Vector3(1,1,1)};
    }
  }

  // Walk FULL ancestor chains (A -> B -> C -> D) so every closed folder along the path is unpacked & repacked
  const isLooseLive=e=>!!(e?.group?.parent && ['placed','open'].includes(e.state));
  const chainOf=e=>{
    const chain=[];
    const seen=new Set();
    let cur=e;
    while(cur && !seen.has(cur)){
      seen.add(cur);
      chain.unshift(cur);
      cur=getOwner(cur);
    }
    return chain;
  };
  const familyMap=new Map();
  const heldAncestors=new Set();
  for(const e of [...todo]){
    const chain=chainOf(e);
    if(chain.slice(0,-1).some(anc=>anc.state==='held')){heldAncestors.add(e);continue;}
    const root=chain[0];
    if(!familyMap.has(root))familyMap.set(root,{leaves:new Set(),ancestors:new Set(),depths:new Map()});
    const fam=familyMap.get(root);
    fam.leaves.add(e);
    chain.forEach((node,idx)=>{
      fam.depths.set(node,idx);
      todo.add(node);
      if(idx<chain.length-1)fam.ancestors.add(node);
    });
  }
  const pick=(e,side)=>steps.push({e,side,kind:'pick'});
  const rootSlotMap=new Map();
  const slotOf=node=>{
    if(!rootSlotMap.has(node))rootSlotMap.set(node,rootSlotMap.size%8);
    return rootSlotMap.get(node);
  };
  const hasRealAncestorParent=node=>!!getOwner(node);

  for(const [root,fam] of familyMap){
    const allNodes=[...new Set([...fam.ancestors,...fam.leaves])].filter(n=>!heldAncestors.has(n));
    const sortedTopDown=[...allNodes].sort((a,b)=>(fam.depths.get(a)||0)-(fam.depths.get(b)||0));
    const closedAncestors=[...fam.ancestors]
      .filter(anc=>!isLooseLive(anc))
      .sort((a,b)=>(fam.depths.get(a)||0)-(fam.depths.get(b)||0));
    const looseLeaves=[...fam.leaves].filter(isLooseLive);
    const rootHome=ensureShelveHome(root);
    const rootFloor=rootHome?.floor ?? root.floor ?? 0;
    const rootWorldPos=rootHome?.parent
      ? (rootHome.parent.updateWorldMatrix?.(true,false),rootHome.parent.localToWorld(rootHome.position.clone()))
      : (root.group?.parent?pos(root.group):new T.Vector3());

    // 1. If deep file(s) need closed ancestor folders opened, carry far loose leaves to the cabinet first
    if(closedAncestors.length>0){
      for(const leaf of looseLeaves){
        const lp=pos(leaf.group);
        if(leaf.floor!==rootFloor || Math.hypot(lp.x-rootWorldPos.x,lp.z-rootWorldPos.z)>1.8){
          pick(leaf,1);
          steps.push({kind:'stage',e:leaf,target:root,side:1,slotIdx:slotOf(leaf)});
        }
      }
      // 2. Unpack closed ancestor folders TOP-DOWN (A -> B -> C)
      for(const anc of closedAncestors){
        const par=getOwner(anc);
        if(!par){
          // Top-level root sitting inside a cabinet drawer/shelf
          const s=isBox(anc)?0:-1;
          pick(anc,s);
          steps.push({kind:'rest',e:anc,side:s,slotIdx:slotOf(anc),openLid:isBox(anc)});
        }else{
          // Pull nested subfolder out of its live parent folder/box
          const pBox=isBox(par);
          if(!pBox)pick(par,-1);
          steps.push({kind:'unpack',e:anc,p:par,side:1});
          if(!pBox)steps.push({kind:'rest',e:par,side:-1,slotIdx:slotOf(par)});
          steps.push({kind:'rest',e:anc,side:1,slotIdx:slotOf(anc),openLid:isBox(anc)});
        }
      }
    }

    // 3. Pack BOTTOM-UP (D -> C, C -> B, B -> A, A -> Cabinet)
    // Hold parent in left hand while collecting all children in right hand (no redundant put-down!)
    // Batch standalone non-box items up to 4 per trip so butler carries multiple items efficiently!
    const groups=new Map();
    const sortedBottomUp=[...sortedTopDown].reverse();
    for(const node of sortedBottomUp){
      const p=getOwner(node);
      if(!groups.has(p))groups.set(p,[]);
      groups.get(p).push(node);
    }
    const orderedParents=[...groups.keys()].sort((a,b)=>(b?fam.depths.get(b)??-1:-1)-(a?fam.depths.get(a)??-1:-1));
    const heldParentSet=new Set();
    for(const p of orderedParents){
      const list=groups.get(p);
      if(!p){
        const boxes=list.filter(isBox);
        const loose=list.filter(x=>!isBox(x));
        for(const e of boxes){
          pick(e,0);
          steps.push({kind:'shelve',e,p:null,side:0});
        }
        // Batch standalone non-box items up to 4 at once (visibly stacked in hands!)
        for(let i=0;i<loose.length;i+=4){
          const batch=loose.slice(i,i+4);
          for(let j=0;j<batch.length;j++){
            const e=batch[j];
            if(!heldParentSet.has(e))pick(e,j%2===0?1:-1);
          }
          for(let j=0;j<batch.length;j++){
            const e=batch[j];
            if(e.item?.cloth && e.cloth?.isMessy?.()){
              steps.push({kind:'fold',e,p:null,side:0});
            }
            steps.push({kind:'shelve',e,p:null,side:j%2===0?1:-1});
          }
        }
        continue;
      }
      const pBox=isBox(p);
      if(!pBox && p.state!=='held' && !heldParentSet.has(p)){
        pick(p,-1);
        heldParentSet.add(p);
      }
      for(const c of list){
        const cSide=isBox(c)?0:1;
        if(!heldParentSet.has(c))pick(c,cSide);
        steps.push({kind:'insert',e:c,p,side:cSide});
      }
      // Keep p in left hand if p itself is going to be shelved or inserted into its parent next!
      const pWillContinue=orderedParents.some(other=>other!==p && (groups.get(other)||[]).includes(p));
      if(!pBox && p.state!=='held' && !pWillContinue){
        steps.push({kind:'rest',e:p,side:-1,slotIdx:slotOf(p)});
        heldParentSet.delete(p);
      }
    }
  }
  const restSlotPos=(idx=0,refPos=null)=>{
    const col=((idx%4)-1.5)*.26;
    const row=Math.floor(idx/4)*.24;
    if(refPos){
      const dx=butler.position.x-refPos.x,dz=butler.position.z-refPos.z;
      const len=Math.hypot(dx,dz);
      if(len>.05){
        const ax=dx/len,az=dz/len;
        const tx=-az,tz=ax;
        return new T.Vector3(
          butler.position.x+ax*(.30+row)+tx*col,
          butler.position.y+.016,
          butler.position.z+az*(.30+row)+tz*col,
        );
      }
    }
    return local(butler,col,.016,.44+row);
  };
  let pending,skipped=0,activeArm=null,bend=0;
  function drop(e){
    carry?.remove?.(e);
    const point=pos(e.group);
    point.y=butler.position.y+.016;
    storage.placeAtByButler(e,point,level());
    carrying.delete(e);
  }
  function cancel(){
    activeArm=null;
    for(const e of [...carrying])drop(e);
    if(pending?.close)opened.delete(pending.close);
    if(pending?.closeBin&&pending.closeBin.detached&&!pending.closeBin.cap?.physics&&pending.closeBin.cap?.state!=='held'){
      onBinLid?.(pending.closeBin,false);
    }
  }
  function tick(dt,walk,face,idle){
    let s=pending;
    if(!s){
      activeArm=null;
      s=pending=steps.shift();
      if(!s)return {skipped};
      const {e,p}=s;
      if(s.kind==='pick'){
        if(!allowed(e)){
          skipped++;pending=null;return;
        }
      }else if(s.kind==='unpack'){
        if(!p?.group?.parent || p.state==='held'){
          skipped++;pending=null;return;
        }
      }else if(!carrying.has(e)){pending=null;return}
      if(s.kind==='insert'){
        if(!p?.group?.parent){
          if(ensureShelveHome(e)){
            s.kind='shelve';
            s.p=null;
          }else{
            drop(e);skipped++;pending=null;return;
          }
        }else if(p.state==='held' || p.busy || p.physics){
          drop(e);skipped++;pending=null;return;
        }
      }
      if(s.kind==='shelve' && !ensureShelveHome(e)){
        drop(e);skipped++;pending=null;return;
      }
      if(s.kind==='stage' && !ensureShelveHome(s.target)){
        drop(e);skipped++;pending=null;return;
      }
      const kind=s.kind,targetP=s.p,targetRoot=s.target,slotIdx=s.slotIdx??0;
      const refForRest=(()=>{
        let anc=targetRoot||e;
        const seen=new Set();
        while(getOwner(anc)&&!seen.has(anc)){seen.add(anc);anc=getOwner(anc);}
        const h=anc?.home?.parent?anc.home:ensureShelveHome(anc);
        if(h?.parent){h.parent.updateWorldMatrix?.(true,false);return h.parent.localToWorld(h.position.clone());}
        return null;
      })();
      s.dest=()=>{
        if(kind==='pick')return pos(e.group);
        if(kind==='insert'||kind==='unpack')return pos(targetP.group);
        if(kind==='rest')return restSlotPos(slotIdx,refForRest);
        if(kind==='stage'){
          targetRoot.home.parent.updateWorldMatrix?.(true,false);
          return targetRoot.home.parent.localToWorld(targetRoot.home.position.clone());
        }
        e.home.parent.updateWorldMatrix?.(true,false);
        return e.home.parent.localToWorld(e.home.position.clone());
      };
      s.floor=kind==='shelve'?e.home.floor:kind==='stage'?targetRoot.home.floor:(kind==='insert'||kind==='unpack')?targetP.floor:(kind==='rest'?level():e.floor);
      if(kind!=='rest' && kind!=='fold' && kind!=='unpack' && (!targetP || !carrying.has(targetP))){
        const dest=s.dest();
        const isOpenProp=kind==='shelve' && !!e.home?.openShelf && !e.home?.drawer;
        const reachDist=isOpenProp ? 1.35 : (((e.item?.cloth && kind==='shelve') || kind==='stage') ? 1.15 : .95);
        if(level()!==s.floor || Math.hypot(dest.x-butler.position.x,dest.z-butler.position.z)>reachDist){
          route(dest,s.floor);
          s.walk=true;
        }
      }
    }
    const {e,p,kind,side}=s;
    if(s.walk){
      activeArm=null;
      const v=s.dest();
      const isOpenProp=kind==='shelve' && !!e.home?.openShelf && !e.home?.drawer;
      const stopDist=isOpenProp ? 1.25 : (((e.item?.cloth && kind==='shelve') || kind==='stage') ? 1.05 : .82);
      const failDist=isOpenProp ? 2.45 : 2.15;
      if(level()!==s.floor || Math.hypot(v.x-butler.position.x,v.z-butler.position.z)>stopDist){
        if(!walk())return;
        if(level()!==s.floor||Math.hypot(v.x-butler.position.x,v.z-butler.position.z)>failDist){
          if(carrying.has(e))drop(e);
          skipped++;pending=null;return;
        }
      }
      stop();s.walk=false;
    }
    idle();
    if(kind==='stage'){
      if(!s.from){
        carry?.remove?.(e);
        scene.attach(e.group);
        s.from=pos(e.group);
        s.spot=restSlotPos(s.slotIdx??0,s.dest());
        s.t=0;
        s.q=e.group.quaternion.clone();
        s.scale=e.group.scale.clone();
      }
      activeArm='right';
      s.t=Math.min(1,s.t+dt/.55);
      const t=s.t*s.t*(3-2*s.t);
      rightArm.rotation.x=-.95+.45*Math.sin(Math.PI*t);
      rightArm.rotation.z=.08;
      if(rightElbow)rightElbow.rotation.x=-.58-.38*Math.sin(Math.PI*t);
      e.group.position.lerpVectors(s.from,s.spot,t);
      e.group.scale.lerpVectors(s.scale,new T.Vector3(1,1,1),t);
      e.group.quaternion.slerpQuaternions(s.q,butler.quaternion,t);
      if(s.t<1)return;
      activeArm=null;
      storage.placeAtByButler(e,s.spot,level());
      carrying.delete(e);
      pending=null;
      return;
    }
    if(kind==='unpack'){
      if(!s.from){
        if(!e.group?.parent && storage.respawnChild){
          storage.respawnChild(p,e);
        }
        if(!e.group?.parent){skipped++;pending=null;return;}
        if(isBox(p)&&p.lidHinge)p.lidHinge.rotation.x=-1.72;
        s.from=pos(e.group);
        s.focus=pos(p.group);
        s.t=0;
        scene.attach(e.group);
        s.scale=e.group.scale.clone();
        s.q=e.group.quaternion.clone();
        carrying.add(e);
        e.state='butler';
        e.side=1;
      }
      activeArm='right';
      s.t=Math.min(1,s.t+dt/.72);
      const t=s.t*s.t*(3-2*s.t);
      rightArm.rotation.x=-1.15+.65*Math.sin(Math.PI*t);
      rightArm.rotation.z=-.38*(1-t);
      if(rightElbow)rightElbow.rotation.x=-.58-.38*Math.sin(Math.PI*t);
      const handPos=carry?.handWorldPos?carry.handWorldPos('right'):local(butler,.24,.88,.28);
      e.group.position.lerpVectors(s.from,handPos,t);
      e.group.position.y+=Math.sin(Math.PI*t)*.20;
      e.group.scale.lerpVectors(s.scale,new T.Vector3(.82,.82,.82),t);
      e.group.quaternion.slerpQuaternions(s.q,butler.quaternion,t);
      if(s.t<1)return;
      activeArm=null;
      if(carry?.mountInHand)carry.mountInHand(e,'right');
      else butler.attach(e.group);
      pending=null;
      return;
    }
    if(kind==='fold'){
      if(!s.from){
        carry?.remove?.(e);
        scene.attach(e.group);
        s.from=pos(e.group);
        s.t=0;
        s.q=e.group.quaternion.clone();
        s.scale=e.group.scale.clone();
        carrying.add(e);
        e.state='butler';
      }
      activeArm='both';
      s.t=Math.min(1,s.t+dt/1.15);
      const foldSpot=local(butler,0,1.02,.36);
      e.group.position.lerpVectors(s.from,foldSpot,Math.min(1,s.t*3));
      e.group.quaternion.slerpQuaternions(s.q,butler.quaternion,Math.min(1,s.t*2.5));
      e.group.scale.lerpVectors(s.scale,new T.Vector3(1,1,1),Math.min(1,s.t*3));
      if(s.t<0.5){
        const w=Math.sin(s.t*Math.PI*2);
        leftArm.rotation.x=-1.15;
        rightArm.rotation.x=-1.15;
        leftArm.rotation.z=0.52*w;
        rightArm.rotation.z=-0.52*w;
        if(leftElbow)leftElbow.rotation.x=-.95;
        if(rightElbow)rightElbow.rotation.x=-.95;
      }else{
        const w=Math.sin((s.t-0.5)*Math.PI*2);
        leftArm.rotation.x=-1.24+0.34*w;
        rightArm.rotation.x=-1.24+0.34*w;
        leftArm.rotation.z=0.14;
        rightArm.rotation.z=-0.14;
        if(leftElbow)leftElbow.rotation.x=-.95;
        if(rightElbow)rightElbow.rotation.x=-.95;
      }
      e.cloth?.setFoldProgress(s.t);
      if(s.t<1)return;
      e.cloth?.setFoldProgress(1);
      if(e.cloth?.foldedDims)Object.assign(e.dims,e.cloth.foldedDims);
      activeArm=null;
      if(carry?.mountInHand)carry.mountInHand(e,'right');
      else butler.attach(e.group);
      pending=null;
      return;
    }
    if(kind==='pick' && !s.from && !allowed(e)){skipped++;pending=null;activeArm=null;return}
    if(s.lidCloseAnim){
      const a=s.lidCloseAnim;
      activeArm='both';
      face(a.end.x,a.end.z);
      a.t=Math.min(1,a.t+dt/.58);
      const u=a.t*a.t*(3-2*a.t);
      rightArm.rotation.x=-1.1+.55*Math.sin(Math.PI*u);
      leftArm.rotation.x=-1.05+.50*Math.sin(Math.PI*u);
      if(rightElbow)rightElbow.rotation.x=-.58-.38*Math.sin(Math.PI*u);
      if(leftElbow)leftElbow.rotation.x=-.58-.38*Math.sin(Math.PI*u);
      a.d.lid.position.lerpVectors(a.start,a.end,u);
      a.d.lid.position.y+=Math.sin(Math.PI*u)*.32;
      a.d.lid.quaternion.slerpQuaternions(a.startQ,a.endQ,u);
      if(a.t<1)return;
      const tgtParent=a.d.shell.parent||scene;
      tgtParent.add(a.d.lid);
      a.d.lid.position.copy(a.d.shell.position);
      a.d.lid.position.y+=.542;
      a.d.lid.rotation.set(0,a.d.shell.rotation.y,0);
      a.d.detached=false;
      if(a.d.cap){a.d.cap.state='stored';a.d.cap.onFloor=false;}
      opened.delete(a.d);
      onBinLid?.(a.d,false,'done');
      activeArm=null;
      s.lidCloseAnim=null;
      pending=null;
      return;
    }
    if(kind==='shelve'||kind==='pick'&&e.state==='stored'||(kind==='insert'&&!carrying.has(p))){
      const d=kind==='shelve'?e.home.drawer:kind==='pick'?e.drawer:p.drawer;
      if(d?.bin && !d.detached){
        if(!s.lidOpenAnim){
          const sp=pos(d.shell);
          s.lidOpenAnim={
            d,
            start:pos(d.lid),
            end:new T.Vector3(Math.min(6.1,Math.max(-8.7,sp.x+.95)),(d.floor<0?-3.8:d.floor*3.3)+.036,Math.min(3.0,sp.z)),
            t:0,
          };
          scene.attach(d.lid);
          if(d.cap){d.cap.state='butler';d.cap.floor=d.floor;}
          onBinLid?.(d,true,'start');
        }
        const a=s.lidOpenAnim;
        if(a.t<1){
          face(a.start.x,a.start.z);
          a.t=Math.min(1,a.t+dt/.58);
          const u=a.t*a.t*(3-2*a.t);
          rightArm.rotation.x=-1.1+.55*Math.sin(Math.PI*u);
          leftArm.rotation.x=-1.05+.50*Math.sin(Math.PI*u);
          if(rightElbow)rightElbow.rotation.x=-.58-.38*Math.sin(Math.PI*u);
          if(leftElbow)leftElbow.rotation.x=-.58-.38*Math.sin(Math.PI*u);
          activeArm='both';
          a.d.lid.position.lerpVectors(a.start,a.end,u);
          a.d.lid.position.y+=Math.sin(Math.PI*u)*.32;
          if(a.t<1)return;
          a.d.detached=true;
          if(a.d.cap){a.d.cap.state='placed';a.d.cap.floor=a.d.floor;a.d.cap.onFloor=true;}
          opened.add(a.d);
          s.closeBin=a.d;
          activeArm=null;
          onBinLid?.(a.d,true,'done');
        }
      }else if(d?.bin && d.detached && !s.closeBin){
        s.closeBin=d;
      }else if(d&&!d.openShelf&&!openShelves.has(d)&&!opened.has(d)){
        opened.add(d);s.close=d;s.wait=.65;
      }
      if(s.wait>0 || d?.motion){s.wait-=dt;activeArm=null;return}
    }
    const box=isBox(e);
    const slot=box?'crate':(side<0?'left':'right');
    if(!s.from){
      if(kind!=='pick')carry?.remove?.(e);
      s.from=pos(e.group);s.focus=s.dest();s.t=0;
      scene.attach(e.group);
      s.scale=e.group.scale.clone();s.q=e.group.quaternion.clone();
      carrying.add(e);e.state='butler';e.side=side;
    }
    activeArm=box?'both':slot;
    if((!p||!carrying.has(p))&&kind!=='rest')face(s.focus.x,s.focus.z);
    if(kind==='pick'&&s.from.y<butler.position.y+.57){
      s.reach=(s.reach||0)+dt;
      bend=Math.min(1,s.reach/.32);
      if(s.reach<.32)return;
    }
    s.t=Math.min(1,s.t+dt/(kind==='pick'?.68:.78));
    bend*=1-s.t*s.t;
    const t=s.t*s.t*(3-2*s.t);
    if(box){
      const rx=-1.05+.55*Math.sin(Math.PI*t);
      leftArm.rotation.x=rx;
      rightArm.rotation.x=rx;
      leftArm.rotation.z=.16;
      rightArm.rotation.z=-.16;
      if(leftElbow)leftElbow.rotation.x=-.72+.22*Math.sin(Math.PI*t);
      if(rightElbow)rightElbow.rotation.x=-.72+.22*Math.sin(Math.PI*t);
    }else{
      const arm=side<0?leftArm:rightArm;
      const elb=side<0?leftElbow:rightElbow;
      arm.rotation.x=-1.1+.70*Math.sin(Math.PI*t);
      arm.rotation.z=kind==='insert'?-side*t*.65:side*.08;
      if(elb)elb.rotation.x=-.58-.38*Math.sin(Math.PI*t);
    }
    const dest=kind==='pick'
      ?(carry?.handWorldPos ? carry.handWorldPos(slot) : local(butler,box?0:side*.24,.78,.28))
      :s.dest();
    e.group.position.lerpVectors(s.from,dest,t);
    e.group.position.y+=Math.sin(Math.PI*t)*(kind==='insert'?.26:.12);
    const endScale=kind==='insert'?.075:kind==='shelve'?e.home.scale.x:kind==='rest'?1:.78;
    e.group.scale.lerpVectors(s.scale,new T.Vector3().setScalar(endScale),t);
    const endRot=kind==='shelve'?e.home.parent.getWorldQuaternion(new T.Quaternion()).multiply(new T.Quaternion().setFromEuler(e.home.rotation)):butler.quaternion;
    e.group.quaternion.slerpQuaternions(s.q,endRot,t);
    if(s.t<1)return;
    activeArm=null;bend=0;
    if(kind==='pick'){
      if(carry?.mountInHand)carry.mountInHand(e,slot);
      else butler.attach(e.group);
      if(s.close)opened.delete(s.close);
    }else if(kind==='rest'){
      const spot=s.dest();
      carry?.remove?.(e);
      storage.placeAtByButler(e,spot,level());
      if(s.openLid&&e.lidHinge){e.lidHinge.rotation.x=-1.72;e.state='open';}
      carrying.delete(e);
    }else{
      carry?.remove?.(e);
      carrying.delete(e);
      if(kind==='insert'){
        storage.disposeEntry(e);
        if(Array.isArray(p.children))p.children=p.children.filter(child=>child!==e);
        if(!p.children?.length)p.unpacked=false;
      }else{
        if(e.lidHinge)e.lidHinge.rotation.x=0;
        storage.forceReturn(e);
      }
      if(s.close)opened.delete(s.close);
    }
    const nextStep=steps[0];
    const nextBin=nextStep?((nextStep.kind==='shelve'?nextStep.e?.home?.drawer:nextStep.kind==='pick'?nextStep.e?.drawer:nextStep.p?.drawer)||null):null;
    if(s.closeBin && s.closeBin!==nextBin && s.closeBin.detached && s.closeBin.cap?.state==='placed' && !s.closeBin.cap?.physics && s.closeBin.body?.state==='placed' && !s.closeBin.body?.physics){
      const d=s.closeBin;
      const sp=pos(d.shell);
      const endPos=sp.clone();
      endPos.y+=.542;
      scene.attach(d.lid);
      if(d.cap)d.cap.state='butler';
      s.lidCloseAnim={
        d,
        start:pos(d.lid),
        end:endPos,
        startQ:d.lid.quaternion.clone(),
        endQ:d.shell.getWorldQuaternion(new T.Quaternion()),
        t:0,
      };
      s.closeBin=null;
      return;
    }
    pending=null;
  }
  return {tick,cancel,activeArm:()=>activeArm,bend:()=>bend,currentTarget:()=>pending?.e||null,currentKind:()=>pending?.kind||null,currentStep:()=>pending?{kind:pending.kind,item:pending.e?.item?.name,parent:pending.p?.item?.name||null}:null};
}
