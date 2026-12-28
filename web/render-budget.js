import * as T from './vendor/three.module.js';

// Combine immobile construction pieces in small spatial cells. Keep the
// original meshes for surface tests, occlusion, physics and ray picking.
export function batchArchitecture(roots,interactive,panels,skipRoots=[]){
  const skip=new Set([...interactive,...panels.map(p=>p.mesh)]);
  const skipSubtree=new Set(skipRoots.filter(Boolean));
  const otherRoots=new Set(roots);
  for(const root of roots){
    root.updateMatrixWorld(true);
    const rootInv=new T.Matrix4().copy(root.matrixWorld).invert();
    const cells=new Map();
    const rel=new T.Matrix4();
    const pos=new T.Vector3();
    const walk=(node)=>{
      if(node!==root&&(otherRoots.has(node)||skipSubtree.has(node)))return;
      if(!node.visible||node.userData?.dynamic||node.userData?.storage||node.userData?.key)return;
      if(node.isMesh){
        const g=node.geometry,m=node.material;
        if(node.layers.mask===1&&!node.isInstancedMesh&&!node.isSkinnedMesh&&!skip.has(node)&&!Array.isArray(m)&&!m.transparent&&
          m.isMeshStandardMaterial&&!m.map?.isVideoTexture&&g.attributes.uv&&g.attributes.normal&&
          !g.attributes.color&&g.attributes.position.count<=1800){
          rel.multiplyMatrices(rootInv,node.matrixWorld);
          if(rel.determinant()>1e-6){
            pos.setFromMatrixPosition(rel);
            const key=[m.id,node.castShadow,node.receiveShadow,Math.floor(pos.x/6),Math.floor(pos.z/6)].join('/');
            if(!cells.has(key))cells.set(key,[]);
            cells.get(key).push(node);
          }
        }
      }
      for(let i=0;i<node.children.length;i++)walk(node.children[i]);
    };
    walk(root);
    for(const meshes of cells.values()){
      if(meshes.length<3)continue;
      let count=0;
      for(const m of meshes)count+=m.geometry.attributes.position.count;
      const g=new T.BufferGeometry(),indices=[];
      const positions=new T.BufferAttribute(new Float32Array(count*3),3);
      const normals=new T.BufferAttribute(new Float32Array(count*3),3);
      const uvs=new T.BufferAttribute(new Float32Array(count*2),2);
      let offset=0;
      const v=new T.Vector3(),normal=new T.Matrix3();
      for(const m of meshes){
        rel.multiplyMatrices(rootInv,m.matrixWorld);
        normal.getNormalMatrix(rel);
        const {position,normal:n,uv}=m.geometry.attributes;
        for(let j=0;j<position.count;j++){
          v.fromBufferAttribute(position,j).applyMatrix4(rel);
          positions.setXYZ(j+offset,v.x,v.y,v.z);
          v.fromBufferAttribute(n,j).applyNormalMatrix(normal).normalize();
          normals.setXYZ(j+offset,v.x,v.y,v.z);
          uvs.setXY(j+offset,uv.getX(j),uv.getY(j));
        }
        const idx=m.geometry.index;
        for(let j=0;j<(idx?.count??position.count);j++)indices.push(offset+(idx?idx.getX(j):j));
        offset+=position.count;
        m.visible=false;
        m.matrixAutoUpdate=false;
      }
      g.setAttribute('position',positions);g.setAttribute('normal',normals);g.setAttribute('uv',uvs);
      g.setIndex(indices);g.computeBoundingSphere();
      const batch=new T.Mesh(g,meshes[0].material);
      batch.castShadow=meshes[0].castShadow;
      batch.receiveShadow=meshes[0].receiveShadow;
      batch.matrixAutoUpdate=false;
      root.add(batch);
    }
  }
}

// Only cull geometry fully enclosed by a room whose door is shut.
// Keep original visibility and raycasts intact outside the render pass.
export function closedRooms(scene,doors){
  const zones=[
    ['厨房',2.85,9.88,.15,8.35,0], ['家务间',2.85,9.88,-8.35,-.15,0],
    ['储藏室',-9.88,-2.85,-8.35,-.15,0], ['淋浴间',-9.88,9.88,-13.45,-8.65,0],
    ['书房',-9.88,-2.85,-8.35,-.15,1], ['卧室',-9.88,-2.85,.15,8.35,1],
    ['展示厅',2.85,9.88,-8.35,-.15,1], ['衣帽间',2.85,9.88,.15,8.35,1],
    ['主卫',-9.8,-3,8.65,12.75,1]
  ].map(([name,x,right,z,end,f])=>({
    door:doors.find(d=>d.label===name),
    box:new T.Box3(new T.Vector3(x,f*3.3-.01,z),new T.Vector3(right,f*3.3+3.18,end)),
    meshes:[]
  })).filter(zone=>zone.door);
  const bounds=new T.Box3();
  scene.updateMatrixWorld(true);
  scene.traverse(o=>{
    if(!o.isMesh||o.isInstancedMesh||o.userData.storage||o.userData.key||!o.visible)return;
    for(let parent=o.parent;parent;parent=parent.parent){
      if(parent.isCamera||parent.userData.rig||parent.userData.storage)return;
    }
    if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
    bounds.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
    zones.find(zone=>zone.box.containsBox(bounds))?.meshes.push(o);
  });
  const hidden=[];
  return {
    hide(camera){
      for(const {box,door,meshes} of zones){
        if(door.open||Math.abs(door.angle)>.01||box.distanceToPoint(camera.position)<.4)continue;
        if(door.label==='储藏室'&&camera.position.y<.4)continue;
        for(const mesh of meshes)if(mesh.visible){mesh.visible=false;hidden.push(mesh)}
      }
    },
    restore(){for(const mesh of hidden)mesh.visible=true;hidden.length=0}
  };
}

export function adaptiveResolution(renderer){
  const limit=Math.min(window.devicePixelRatio||1,1.5);
  let elapsed=0,frames=0,slow=0;
  renderer.setPixelRatio(limit);
  return dt=>{
    if(document.hidden||dt<=0)return;
    elapsed+=dt;frames++;
    if(elapsed<1.35)return;
    const fps=frames/elapsed;
    elapsed=frames=0;
    slow=fps<44?slow+1:0;
    const old=renderer.getPixelRatio();
    const target=slow>=2?Math.max(.8,old-.15):fps>56?Math.min(limit,old+.08):old;
    if(Math.abs(target-old)>.01)renderer.setPixelRatio(target);
  };
}
