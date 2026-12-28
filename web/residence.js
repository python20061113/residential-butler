import * as T from './vendor/three.module.js';
import {
  buildUmbrellaStand, buildMicrowave, buildCoffeeMaker, buildFruitBowl,
  buildCuttingBoard, buildPrinter, buildDiningChair, buildGlobe,
  buildToilet, buildShowerFixture, buildShampooBottle, buildTowelBar,
  buildTpHolder, buildVanityDetails, makeMarbleTileMat, makeSubwayTileMat, makeBathMatMat,
  buildWasherDryerUnit, buildIroningBoard, buildCleaningToolRack,
  buildWorldMapArt, buildMinimalArtPrint, buildReadingArmchair,
  buildRoundSideTable, buildDeskDecorCluster, buildSmallPlant,
} from './models.js';
import {
  buildSealedVitrine, buildRotundaModel, buildHeritageVillaModel,
  buildArmillarySphere, buildClassicalBust, buildEastVitrineArtifacts,
  buildReceptionPodium, buildBrochureRack, buildInfoLectern, buildWallBanner,
  buildGalleryPoster, buildGalleryChandelier, makeGeometricRugMat,
  buildTuftedOttoman, buildWalkInWardrobeNorth, buildWardrobeEast,
  buildChevalMirror, buildClosetVanity, buildCoatHatTree,
} from './gallery-models.js';
import { buildFoldableGarment, buildInteractiveHangingGarment, makeFabricMat } from './closet-clothes.js';
import { createPlanarMirror } from './mirror.js';
const pi=Math.PI;
function group(p,x=0,y=0,z=0,a=0){
  const g=new T.Group();g.position.set(x,y,z);g.rotation.y=a;p.add(g);return g;
}
function cylinder(p,m,x,y,z,r,h,b=r,n=32){
  const o=new T.Mesh(new T.CylinderGeometry(r,b,h,n),m);
  o.position.set(x,y,z);p.add(o);return o;
}
export function manualBins({bins,basement,scene,storage,openDrawers,camera,files,loadSlot}){
  for(const [i,b] of bins.entries()){
    b.base=basement;
    const add=(g,m,name,heavy,height)=>storage.prop({name,key:'tote-'+i+name,kind:'prop',heavy,lid:!heavy},g,m,
      {width:.933,height,depth:.742},-1);
    const shell=add(b.shell,b.innerFloor,'双手搬箱',true,.516);
    const cap=add(b.lid,b.lidTop,'箱盖',false,.083);
    b.body=shell;b.cap=cap;shell.bin=b;cap.bin=b;
    b.shell.attach(b.lid);
    cap.state='attached';
    cap.use=shell.use=()=>{
      if(b.shell.getWorldPosition(new T.Vector3()).distanceTo(camera.position)>2.6)return files.notify('靠近箱子再操作');
      if(shell.state==='held'||shell.physics||cap.busy)return;
      if(!b.detached){
        if(storage.heldItem())return files.notify('请先腾出手');
        cap.state='placed';storage.relocate(cap);
        if(cap.state!=='held')return;
        b.detached=true;openDrawers.add(b);
        loadSlot(b,'store',b.layer,4,'binders');
      }else if(storage.heldItem()===cap){
        const finish=storage.begin(cap);
        if(!storage.offer(cap))return;
        b.shell.add(b.lid);b.lid.position.set(0,.542,0);b.lid.rotation.set(0,0,0);
        cap.state='attached';cap.floor=b.floor;cap.onFloor=false;b.detached=false;openDrawers.delete(b);finish(.46);
      }else files.notify('拿着对应的盖子靠近箱体，按 E 扣上');
    };
  }
  return {tick(){
    for(const b of bins){
      const e=b.body;
      if(e.state==='placed'&&!storage.moving(e)&&!e.physics&&!e.busy&&e.group.parent===scene&&e.floor===-1)basement.attach(e.group);
      if(e.floor!==b.floor){
        b.floor=e.floor;b.shell.traverse(o=>{o.userData.floor=e.floor;if(o.userData.storage)o.userData.storage.floor=e.floor});
      }
    }
  }};
}

export function dress({butler,head,arms,elbows,box,roundPart:round,dark,brass,teal,ivory,warmLed}){
  cylinder(head,dark,0,.053,0,.206,.018);
  cylinder(head,dark,0,.112,0,.133,.11,.161,16);
  cylinder(head,brass,0,.077,0,.162,.024,.166);
  round(head,dark,0,.162,0,.134,.032,.134);
  for(const s of [-1,1]){
    const arm=arms[+(s>0)];
    const fore=elbows?elbows[+(s>0)]:arm;
    const dy=elbows?.222:0;
    round(arm,brass,0,0,0,.072,.072,.072);
    cylinder(arm,teal,0,-.115,0,.068,.163,.058,12);
    round(arm,dark,0,-.222,0,.066,.064,.064);
    cylinder(arm,brass,s*.061,-.222,0,.048,.018).rotation.z=pi/2;
    cylinder(fore,teal,0,-.319+dy,0,.06,.151,.072,12);
    cylinder(fore,ivory,0,-.406+dy,0,.072,.032);
    for(let k=-1;k<=2;k++)round(fore,ivory,k*.023-.011,-.511+dy,.019,.012,.043,.016);
    round(fore,ivory,-s*.052,-.477+dy,.048,.023,.042,.019).rotation.z=-s*.45;
    box(s*.083,1.07,.158,.009,.231,.01,brass,false,butler).rotation.z=-s*.52;
    for(let i=0;i<2;i++)round(butler,brass,s*.054,.85+i*.067,.141,.012,.012,.009);
    box(s*.091,.718,-.123,.169,.235,.048,teal,false,butler).rotation.z=s*.1;
  }
  box(.127,1.069,.154,.069,.021,.016,ivory,false,butler);
  round(butler,brass,0,1.188,.183,.02,.022,.015);
}
export function decorate(ctx){
  const {scene,upper,box,wall,material,oak,walnut,brass,ivory,teal,dark,stone,cream,displayGlass:glass,warmLed,runner,upholstery,terracotta,roundPart:orb,surface,panelCollider,addObstacle,objects,storage,drawers,prints,chair,plant,floorLamp,airConditioner,artwork,files,level,registerMirror,registerRug}=ctx;
  let f=0,root=scene,index=0,opened;
  const at=(l)=>{level(f=l);root=f?upper:scene};
  const mint=material('#88ada4'),clay=material('#b06c48'),linen=material('#dac6a0'),grass=material('#729051'),leaf=material('#375d3e'),sky=material('#396784'),steel=material('#868e8b',.3,.52),mirror=material('#cfd8da',.06,.92),red=material('#bd4625');
  const marbleTile=makeMarbleTileMat(6,3),subwayTile=makeSubwayTileMat(3,3),bathMatMat=makeBathMatMat();
  const chrome=material('#d4dbdd',.14,.92),porcelain=material('#f6f4ef',.16,.04);
  const mats={oak,walnut,brass,ivory,teal,dark,stone,cream,steel,chrome,porcelain,upholstery};
  const B=(p,m,x,y,z,w,h,d)=>box(x,y,z,w,h,d,m,false,p);
  const base=(x,z,w,h,d,m,y=h/2)=>{const o=box(x,y,z,w,h,d,m,true);surface(o,f);return o};
  const rooms=[],clocks=[],cans=[],props=[];
  function prop(g,name,w,h,d){
    scene.attach(g);
    const e=storage.prop({key:'decor-'+(++index),name,kind:'prop'},g,g.children.find(o=>o.isMesh),{width:w,height:h,depth:d},f);
    e.onFloor=g.position.y-f*3.3<.08;props.push(e);return e;
  }
  function clock(x,z,a){
    const g=group(root,x,2.09,z,a);
    for(const [r,y,m] of [[.34,0,walnut],[.312,.043,brass],[.30,.052,ivory]])cylinder(g,m,0,0,y,r,.039, r,64).rotation.x=pi/2;
    for(let k=0;k<12;k++){const p=group(g);p.rotation.z=k*pi/6;B(p,dark,0,.261,.075,k%3?.007:.017,.039,.005)}
    const hands=[.146,.227,.25].map((len,i)=>{const p=group(g);p.userData.dynamic=true;B(p,i===2?red:dark,0,len*.43,.081+.007*i,i===2?.006:.014,len,.005);return p});
    orb(g,brass,0,0,.109,.021,.021,.012);clocks.push(hands);
  }
  function slot(g,name,w,h,y,door,source){
    const d={key:'extra'+rooms.length,layer:1,drawer:g,floor:f,width:w,contentsY:y,contentsZ:0,clearance:h,tight:true,manual:true,extra:true,door,source,name,customized:true};
    rooms.push(d);drawers.set(d.key+':1',d);
    if(door)door.traverse(o=>{if(o.isMesh){o.userData={key:d.key,shelf:1,name,floor:f};objects.push(o)}});
    return d;
  }
  function cabinet(x,z,a,name,n,w,h,source,m=oak,show=false){
    const g=group(root,x,0,z,a),d=.54;
    const side=Math.abs(Math.sin(a))>.5;
    addObstacle(x,z,(side?d:w)*.49,(side?w:d)*.49,f,h);
    surface(B(g,m,0,h-.034,0,w,.068,d),f);
    B(g,m,0,.1,0,w,.08,d);B(g,m,0,h/2,-.254,w,h-.07,.032);
    for(let i=0;i<=n;i++)B(g,m,i*w/n-w/2,h/2,0,.035,h,d);
    for(let i=0;i<n;i++){
      const r=group(g,(i+.5)*w/n-w/2,0,0),v=w/n-.036;
      const door=group(r,-v/2,0,.28);
      panelCollider(B(door,show?glass:m,v/2,h/2+.03,0,v-.008,h-.228,.034));
      for(const y of [.16,h-.102])B(door,show?brass:walnut,v/2,y,.019,v-.01,.016,.01);
      B(door,brass,v-.066,h*.57,.044,.022,.138,.042);
      slot(r,name,v,h-.23,.14,door,source);
    }
  }
  function basket(x,y,z,type,source,w=.51){
    const g=group(root,x,y,z),m=[linen,steel,oak,mint,terracotta][type],h=[.29,.237,.325,.31,.47][type];
    B(g,m,0,.016,0,w,.032,.4);
    for(const s of [-1,1]){
      B(g,m,s*(w/2-.013),h/2,0,.026,h,.39);
      B(g,m,0,h/2,s*.19,w,h,.021);
      B(g,type===2?linen:ivory,0,h,s*.194,w+.02,.028,.029);
      if(type===2||type===4)for(let j=1;j<9;j++)B(g,j%2?oak:linen,0,h*j/10,s*.202,w,.009,.008);
      if(type===3)for(let j=-3;j<=3;j++)B(g,teal,j*.057,h*.47,s*.203,.023,.119,.006);
      B(g,type===1?brass:walnut,0,h*.68,s*.209,.15,.05,.013);
      B(g,type===1?dark:ivory,0,h*.68,s*.218,.122,.027,.007);
    }
    const e=prop(g,['帆布档案盒','金属资料匣','藤编筐','镂空提篮','洗衣篓'][type],w,h,.42);
    e.slot=slot(g,e.item.name,w-.035,h-.038,.033,null,source);
  }
  function waste(x,z,square=false){
    const g=group(root,x,0,z);
    cylinder(g,dark,0,.034,0,.158,.053);
    for(let i=0;i<24;i++){const p=group(g,0,0,0,i*pi/12);B(p,square?ivory:steel,0,.217,.168,.045,.41,.012).rotation.x=.073}
    const lip=new T.Mesh(new T.TorusGeometry(.184,.012,8,36),brass);lip.rotation.x=pi/2;lip.position.y=.424;g.add(lip);
    if(square)B(g,dark,0,.035,-.19,.145,.029,.084);
    const e=prop(g,'回收筒',.36,.434,.36);e.slot=slot(g,'回收筒',.293,.33,.063,null,null);cans.push(e);
  }
  function book(x,y,z,m,name='精装书'){
    const g=group(root,x,y,z);B(g,ivory,0,.032,0,.202,.051,.272);
    for(const b of [.005,.06])B(g,m,0,b,0,.214,.01,.283);B(g,m,-.104,.033,0,.014,.062,.28);
    B(g,brass,0,.066,0,.111,.002,.011);prop(g,name,.21,.064,.28);
  }
  function bottle(x,y,z,m){
    const g=group(root,x,y,z);cylinder(g,m,0,.11,0,.071,.22,.079);cylinder(g,m,0,.236,0,.033,.032,.071);
    cylinder(g,ivory,0,.27,0,.036,.043);cylinder(g,linen,0,.115,0,.076,.076,.079);prop(g,'洗护瓶',.15,.29,.15);
  }
  function bath(cx,z,w,d,dir){
    const back=z+dir*d/2;
    const faceRot=dir>0?pi:0;
    surface(box(cx,-.061,z,w,.12,d,marbleTile),f);
    box(cx,3.22,z,w,.14,d,cream);
    wall(cx,back,w,.2);
    for(const s of [-1,1])wall(cx+s*w/2,z,.2,d);
    const edge=cx-w/2+.91,far=back-dir*.61;
    // Wet-zone subway tile backsplash panels & luxury rainfall shower enclosures
    for(const sign of [-1,1]){
      const sx=cx+sign*(w/2-.96);
      if(sign===1&&f)continue;
      // Wet-zone wall tiling
      box(sx,1.55,back-dir*.11,1.76,3.06,.024,subwayTile);
      box(cx+sign*(w/2-.11),1.55,back-dir*.98,.024,3.06,1.82,subwayTile);
      // Recessed stone shower tray curb (walkable surface, non-blocking curb)
      surface(box(sx,.0325,back-dir*.98,1.64,.065,1.76,stone,false),f);
      // Brushed-steel linear floor drain
      box(sx,.068,back-dir*.32,1.18,.006,.075,chrome);
      // Frameless clear glass fixed partition + brass/chrome clamps + top rail
      panelCollider(box(sx-sign*.82,1.08,back-dir*.78,.024,2.14,1.38,glass));
      box(sx-sign*.82,2.155,back-dir*.78,.044,.032,1.40,chrome);
      for(const cy of [.35,1.85])box(sx-sign*.82,cy,back-dir*.14,.05,.055,.065,chrome);
      // Sleek narrow fixed glass splash return panel tucked flush to the side partition (open ~1.30m walk-in entrance)
      const rx=sx-sign*.66;
      panelCollider(box(rx,1.08,back-dir*1.47,.32,2.14,.020,glass));
      box(rx,2.155,back-dir*1.47,.34,.032,.040,chrome);
      // Recessed wall shampoo niche + sculpted interactive pump bottles (洗发水 & 沐浴露)
      box(sx-sign*.42,1.26,back-dir*.14,.62,.38,.06,dark);
      box(sx-sign*.42,1.09,back-dir*.18,.62,.026,.12,stone);
      const sh1=buildShampooBottle('#7aa29a');sh1.position.set(sx-sign*.54,1.105,back-dir*.20);root.add(sh1);
      const eSh1=prop(sh1,'洗发水',.09,.24,.09);
      eSh1.state='stored';
      eSh1.home={parent:scene,position:eSh1.group.position.clone(),rotation:new T.Euler(),scale:new T.Vector3(1,1,1),floor:f,openShelf:true};
      const sh2=buildShampooBottle('#c47d58');sh2.position.set(sx-sign*.30,1.105,back-dir*.20);root.add(sh2);
      const eSh2=prop(sh2,'沐浴露',.09,.24,.09);
      eSh2.state='stored';
      eSh2.home={parent:scene,position:eSh2.group.position.clone(),rotation:new T.Euler(),scale:new T.Vector3(1,1,1),floor:f,openShelf:true};
      // Luxury rainfall + handheld shower fixture mounted flush to back wall
      const sf=buildShowerFixture(mats);
      sf.position.set(sx,0,back-dir*.13);
      sf.rotation.y=faceRot;
      root.add(sf);
    }
    // Sculpted porcelain toilet + wall-mounted chrome TP holder
    const tx=edge+1.68;
    const toilet=buildToilet(mats);
    toilet.position.set(tx,0,back-dir*.44);
    toilet.rotation.y=faceRot;
    root.add(toilet);
    addObstacle(tx,back-dir*.44,.25,.35,f,.84);
    const tp=buildTpHolder(mats);
    tp.position.set(tx+.36,.68,back-dir*.14);
    tp.rotation.y=faceRot;
    root.add(tp);
    // Fluted teal vanity cabinet + marble countertop + vessel basin + gooseneck faucet + backlit mirror
    const sink=f?cx+1.34:cx+1.05;
    cabinet(sink,back-dir*.425,faceRot,'盥洗柜',2,1.72,.80,'utility',teal);
    const topSlab=box(sink,.816,back-dir*.425,1.76,.038,.58,marbleTile);
    surface(topSlab,f);
    const vd=buildVanityDetails(mats);
    vd.position.set(sink,.835,back-dir*.425);
    vd.rotation.y=faceRot;
    root.add(vd);
    // Warm backlit halo behind framed REAL reflective mirror
    box(sink,1.76,back-dir*.125,1.54,1.06,.02,warmLed);
    box(sink,1.76,back-dir*.145,1.46,.98,.032,brass);
    if (registerMirror) {
      const bathMir = createPlanarMirror({ width: 1.40, height: 0.92, textureWidth: 512, textureHeight: 384, color: 0xeaf2f4 });
      bathMir.mesh.position.set(sink, 1.76, back - dir * 0.175);
      if (dir > 0) bathMir.mesh.rotation.y = pi;
      root.add(bathMir.mesh);
      registerMirror(bathMir);
    } else {
      box(sink,1.76,back-dir*.164,1.40,.92,.014,mirror);
    }
    box(sink,2.31,back-dir*.17,1.48,.042,.06,warmLed);
    // Wall-mounted brushed-brass towel bar with draped towels
    const tb=buildTowelBar(mats);
    tb.position.set(sink+1.22,1.22,back-dir*.14);
    tb.rotation.y=faceRot;
    root.add(tb);
    // Textured cotton bath mat in front of vanity
    surface(box(sink,.007,back-dir*1.12,1.18,.014,.64,bathMatMat),f);
    registerRug?.(sink,back-dir*1.12,1.18,.64,.014,f);
    // Warm recessed ceiling downlights
    for(let i=-1;i<=1;i++){
      cylinder(root,brass,cx+i*w*.272,3.135,z,.14,.025);
      cylinder(root,warmLed,cx+i*w*.272,3.122,z,.11,.025);
    }
  }

  bath(0,-11,19.98,5,-1);
  // Covered garden entrance and a short residential street.
  surface(box(0,-.086,15.25,20,.154,13.5,grass),0);
  surface(box(-1.2,-.015,13,2,.03,9,stone),0);
  surface(box(0,-.011,19.75,20,.021,4.5,dark),0);
  for(let i=-4;i<=4;i++)box(i*2,.002,19.75,1,.006,.043,cream);
  for(const s of [-1,1]){
    wall(s*10,15.25,.17,13.5,.7,oak);
    for(let k=0;k<4;k++){
      const x=-1.2+s*(2.5+k%2*3.6),z=13.5+Math.floor(k/2)*2.65;
      base(x,z,1.95,.26,1,clay);
      for(let j=-2;j<=2;j++){
        orb(scene,leaf,x+j*.34,.38,z,.36,.33,.4);
        orb(scene,j%2?ivory:red,x+j*.34,.67,z,.115,.117,.114);
      }
    }
    // Keep west front-yard trees strictly south of the 2F master bath overhang (z > 13.5)
    for(const z of s < 0 ? [15.8, 17.6] : [11, 15.4]){
      const x = s < 0 && z > 17 ? -6.3 : s * 8.45;
      cylinder(scene,walnut,x,1.34,z,.108,2.68,.218);addObstacle(x,z,.19,.19);
      for(let i=-1;i<=1;i++)orb(scene,i?leaf:grass,x+i*.64,3.034-Math.abs(i)*.64,z,1.08,1.39,1.07);
    }
    box(-1.2+s*1.19,1.56,8.784,.105,3.12,.139,walnut,true);
    cylinder(scene,brass,-1.2+s*.96,2.345,8.801,.095,.24);
    orb(scene,warmLed,-1.2+s*.96,2.205,8.801,.083,.11,.085);
  }
  for(const x of [1.35,5.8,8.2]){
    box(x,1.715,8.65,1.74,1.342,.061,teal);
    box(x,1.715,8.69,.053,1.342,.051,ivory);
    box(x,1.715,8.69,1.74,.052,.051,ivory);
  }
  box(-1.2,3.064,9.1,2.89,.144,1.32,walnut);
  for(const cx of [-9.4,-3.4]){
    base(cx,12.4,.32,3.26,.32,stone,1.63);
    box(cx,.12,12.4,.42,.24,.42,walnut);
    box(cx,3.16,12.4,.42,.18,.42,walnut);
  }
  box(-6.418,3.22,12.62,6.9,.18,.32,walnut);
  box(0,6.68,0,20.65,.22,17.7,walnut);
  surface(box(0,-.128,30,80,.22,16,grass));
  for(const [x,m,h] of [[-8,clay,4],[0,linen,5.2],[8,mint,4.5]]){
    box(x,h/2,27,6,h,6,m);
    cylinder(scene,walnut,x,h+.94,27,0,2,4.64,4).rotation.y=pi/4;
    box(x,1.2,23.96,1.14,2.4,.09,teal);
    for(const side of [-1,1])for(const y of [1.44,h-.83]){
      box(x+side*1.96,y,23.96,1.2,1.14,.12,sky);
      box(x+side*1.96,y,23.88,.068,1.14,.06,ivory);
    }
  }
  for(let i=-12;i<=12;i++)orb(scene,leaf,i*1.92,.489,22.57,.997,.71,.55);
  // Entry: FIXED hollow cage umbrella stand + 2 individual pickable umbrellas
  clock(-3.91,8.30,pi);
  const { stand: umbStand, umbrellas: umbList } = buildUmbrellaStand(mats);
  umbStand.position.set(-2.57,0,7.935);
  scene.add(umbStand);
  addObstacle(-2.57,7.935,.17,.17,0,.46);
  for (const umb of umbList) {
    umbStand.add(umb.group);
    umb.group.position.copy(umb.restPos);
    umb.group.rotation.copy(umb.restRot);
    const e = storage.prop({ key: 'umb-' + umb.name, name: umb.name, kind: 'prop' }, umb.group, umb.pickMesh, { ...umb.dims }, 0);
    e.pick = [umb.pickMesh];
    umb.pickMesh.userData.storage = e;
    umb.pickMesh.userData.floor = 0;
    e.state = 'stored';
    e.home = {
      parent: umbStand,
      position: umb.restPos.clone(),
      rotation: umb.restRot.clone(),
      scale: new T.Vector3(1, 1, 1),
      floor: 0,
      openShelf: true,
    };
    props.push(e);
  }
  base(-9.24,1.84,.55,.097,1.58,oak,.411);
  for(const z of [1.2,2.48])box(-9.24,.201,z,.448,.402,.065,walnut);
  const stand=group(scene,-9.26,0,2.99);
  cylinder(stand,walnut,0,.866,0,.034,1.731);
  cylinder(stand,dark,0,.046,0,.211,.092);
  for(let i=0;i<4;i++)B(group(stand,0,1.41,0,i*pi/2),walnut,.088,0,0,.23,.032,.032).rotation.z=.58;
  prop(stand,'衣帽架',.414,1.736,.414);
  // Kitchen, sightline towards the east window
  clock(8.097,.166,0);
  cabinet(5.65,.556,0,'餐边柜',3,3.012,.885,'pantry');
  const micro=buildMicrowave(mats);
  micro.position.set(4.816,.885,.55);
  scene.add(micro);
  prop(micro,'微波炉',.69,.386,.46);
  const brewer=buildCoffeeMaker(mats);
  brewer.position.set(5.71,.885,.52);
  scene.add(brewer);
  prop(brewer,'咖啡机',.28,.43,.30);
  basket(6.593,.885,.55,2,'pantry');
  waste(9.42,5.55,true);
  surface(box(5.96,.007,3.724,3.63,.014,3.24,linen),0);
  registerRug?.(5.96,3.724,3.63,3.24,.014,0);
  base(5.96,3.724,2.56,.093,1.287,oak,.802);
  for(const a of [-1,1])for(const b of [-1,1]){
    box(5.96+a*1.124,.392,3.724+b*.519,.093,.765,.093,walnut);
    const builtChair=buildDiningChair(mats);
    builtChair.group.position.set(5.96+a*.727,.021,3.724+b*.94);
    builtChair.group.rotation.y=b>0?pi:0;
    scene.add(builtChair.group);
    surface(builtChair.seat,0);
    prop(builtChair.group,'餐椅',.48,.94,.48);
    box(5.96+a*.727,.852,3.724+b*.372,.51,.006,.33,cream);
  }
  const bowl=buildFruitBowl(mats);
  bowl.position.set(5.96,.85,3.724);
  scene.add(bowl);
  prop(bowl,'果盘',.47,.25,.47);
  const board=buildCuttingBoard(mats);
  board.position.set(5.684,1.15,8.093);
  scene.add(board);
  prop(board,'砧板',.28,.50,.045);
  // Laundry: fine sculpted front-load washer & dryer + counter + accessories + ironing board + broom rack
  const wdUnit = buildWasherDryerUnit(mats);
  wdUnit.group.position.set(8.58, 0, -0.64);
  scene.add(wdUnit.group);
  surface(wdUnit.topSlab, 0);
  addObstacle(8.58, -0.64, 1.01, 0.48, 0, 1.06);
  basket(9.10, 1.06, -0.60, 2, 'utility', 0.68);
  // Wall shelf with oak brackets + soft fabric towel stacks + bottles
  panelCollider(box(8.57, 1.898, -0.353, 1.966, 0.052, 0.45, oak));
  for (const sx of [7.88, 9.26]) box(sx, 1.79, -0.22, 0.04, 0.16, 0.24, walnut);
  for (let i = 0; i < 4; i++) {
    const tMat = makeFabricMat('cotton', i % 2 ? '#e9e4d9' : '#7f9e95', { side: 'front' });
    const towel = new T.Mesh(new T.BoxGeometry(0.56, 0.072, 0.34, 4, 2, 4), tMat);
    towel.position.set(8.18, 1.96 + i * 0.074, -0.367);
    scene.add(towel);
  }
  bottle(9.086, 1.927, -0.338, mint);
  bottle(9.30, 1.927, -0.34, sky);
  // Folding ironing board + steam iron & wall cleaning rack (broom + stick vacuum)
  const ironBoard = buildIroningBoard(mats);
  ironBoard.position.set(9.45, 0, -2.18);
  ironBoard.rotation.y = pi / 2;
  scene.add(ironBoard);
  addObstacle(9.45, -2.18, 0.22, 0.56, 0, 0.88);
  const cleanRack = buildCleaningToolRack(mats);
  cleanRack.position.set(9.84, 0, -3.38);
  cleanRack.rotation.y = -pi / 2;
  scene.add(cleanRack);
  addObstacle(9.84, -3.38, 0.18, 0.35, 0, 1.45);
  for(let k=0;k<4;k++)basket(5.141+.687*k,2.106,-7.857,[2,0,1,3][k],'utility');
  basket(9.268,.007,-3.18,4,'utility',.594);
  basket(4.89,.038,-2.625,2,'utility');
  base(7.90,-4.198,.64,.092,1.474,walnut,.441);
  for(const s of [-1,1])box(7.90,.218,-4.198+s*.543,.52,.423,.063,walnut);
  book(7.92,.489,-3.796,clay,'杂志');
  // Utility garment rack with REAL sculpted interactive hanging clothes (replacing blocky colored towels!)
  const rack=group(scene,8.753,0,-7.732);
  for(const s of [-1,1])cylinder(rack,steel,s*.778,.83,0,.022,1.66);
  B(rack,steel,0,1.653,0,1.59,.041,.041);
  const utilGarmentSpecs = [
    { name: '白亚麻工作衬衫', kind: 'shirt', fabricType: 'linen', color: '#f0ece2', seed: 21 },
    { name: '燕麦针织外套', kind: 'cardigan', fabricType: 'knit', color: '#c8b496', seed: 22 },
    { name: '雾蓝棉质衬衫', kind: 'shirt', fabricType: 'cotton', color: '#4d7aa1', seed: 23 },
    { name: '卡其工装风衣', kind: 'coat', fabricType: 'linen', color: '#9c8364', seed: 24 },
    { name: '鼠尾草色长裤', kind: 'trousers', fabricType: 'wool', color: '#5c786e', seed: 25 },
  ];
  utilGarmentSpecs.forEach((sp, i) => {
    const built = buildInteractiveHangingGarment(sp, mats);
    const gx = (i - 2) * 0.27;
    if (built.rodHanger) {
      built.rodHanger.position.set(gx, 1.65, 0);
      rack.add(built.rodHanger);
    }
    rack.add(built.group);
    built.group.position.set(gx, 1.65, 0);
    const e = storage.prop(
      { key: 'util-cloth-' + i, name: sp.name, kind: 'prop', cloth: true, foldable: true },
      built.group, built.mesh, { ...built.dims }, 0,
    );
    e.pick = built.pickMeshes;
    built.pickMeshes.forEach(m => { m.userData.storage = e; m.userData.floor = 0; });
    e.state = 'stored';
    e.cloth = built.cloth;
    e.home = {
      parent: rack,
      position: new T.Vector3(gx, 1.65, 0),
      rotation: new T.Euler(0, 0, 0),
      scale: new T.Vector3(1, 1, 1),
      floor: 0,
      openShelf: true,
    };
    e.use = () => {
      if (e.cloth.isMessy()) {
        e.cloth.setFoldProgress(1);
        Object.assign(e.dims, e.cloth.foldedDims);
        files.notify(`已将「${sp.name}」叠整齐。`);
      } else {
        files.notify(`「${sp.name}」长按 Q 扔出后会飘散成衣服形状。`);
      }
    };
    props.push(e);
  });
  addObstacle(8.753,-7.732,.788,.34,0,1.66);
  at(1);
  bath(-6.418,10.65,6.833,4.3,1);
  // Study
  cabinet(-9.458,-4.399,pi/2,'打印柜',3,2.76,.831,'study',walnut);
  const printer=buildPrinter(mats);
  printer.position.set(-9.451,.831,-3.72);
  printer.rotation.y=pi/2;
  upper.add(printer);
  prop(printer,'打印机',.58,.44,.46);
  basket(-9.459,.831,-4.52,0,'study');basket(-9.455,.831,-5.26,1,'study');
  for(const x of [-7.6,-4.8]){
    for(const y of [.056,1.071,2.013])surface(box(x,y,-7.6,2.615,.045,.616,oak),1);
    for(let k=-1;k<=1;k++)basket(x+k*.718,.08,-7.551,x===-7.6?k+1:k+3,'study',.622);
    for(let i=0;i<12;i++){
      const g=group(upper,x-1.19+i*.109,2.038,-7.54);
      const h=.249+i%4*.032,m=[clay,teal,linen,sky,walnut][i%5];
      B(g,m,0,h/2,0,.101,h,.222);B(g,brass,0,.074,.114,.097,.018,.008);prop(g,'精装卷册',.101,h,.224);
    }
    for(let j=0;j<6;j++)book(x-.95+j*.368,1.095,-7.57,[teal,clay,sky][j%3]);
  }
  // Detailed world-map globe relocated to clear west corner of study desk
  const globe=buildGlobe(mats);
  globe.position.set(-7.22,.78,-4.55);
  upper.add(globe);
  prop(globe,'地球仪',.32,.46,.32);
  // FIXED brushed-aluminum study workstation monitor (NOT pickable prop — hosts NetEase console!)
  const mac=group(upper,-6.47,.78,-4.629);
  B(mac,steel,0,.012,0,.30,.024,.18);
  B(mac,steel,0,.185,-.04,.065,.34,.045);
  B(mac,steel,0,.385,0,.74,.465,.036);
  const studyScreen=new T.Mesh(new T.PlaneGeometry(.69,.405),new T.MeshBasicMaterial({color:'#14181e',toneMapped:false}));
  studyScreen.position.set(0,.388,.0205);
  studyScreen.userData={key:'study_monitor',name:'书房电脑（网易云音乐）',floor:1};
  mac.add(studyScreen);
  objects.push(studyScreen);
  // Desk mat, slim keyboard, wireless mouse & curated study desk accessories
  B(mac,dark,0,.004,.32,.66,.008,.28);
  B(mac,steel,-.05,.014,.33,.36,.014,.12);
  orb(mac,dark,.21,.018,.33,.03,.018,.05);
  const deskDecor = buildDeskDecorCluster(mats);
  deskDecor.position.set(-6.45, .78, -4.40);
  upper.add(deskDecor);
  waste(-5.106,-4.052);
  chair(-6.422,-5.372,0);
  // Wooden guest chair facing desk (placed clear of main walkway)
  const guestChair = buildDiningChair(mats);
  guestChair.group.position.set(-5.32, 0, -3.55);
  guestChair.group.rotation.y = pi * 0.85;
  upper.add(guestChair.group);
  addObstacle(-5.32, -3.55, 0.24, 0.24, 1, 0.90);
  // Cozy reading corner: teal armchair + olive pillow, walnut side table + book + mug, brass floor lamp
  const readChair = buildReadingArmchair(mats);
  readChair.position.set(-8.42, 0, -1.68);
  readChair.rotation.y = pi * 0.62;
  upper.add(readChair);
  addObstacle(-8.42, -1.68, 0.44, 0.42, 1, 0.90);
  const sideTbl = buildRoundSideTable(mats);
  sideTbl.position.set(-9.18, 0, -1.28);
  upper.add(sideTbl);
  addObstacle(-9.18, -1.28, 0.26, 0.26, 1, 0.56);
  // Potted greenery (beside bookcase, beside reading armchair, and on top of north bookcases!)
  plant(-9.092, -2.62);
  const tallPlant = buildSmallPlant('#e8e1d4', false);
  tallPlant.scale.setScalar(1.65);
  tallPlant.position.set(-9.12, 0, -6.68);
  upper.add(tallPlant);
  addObstacle(-9.12, -6.68, 0.22, 0.22, 1, 0.72);
  for (const [px, pz, leafy] of [[-8.25, -7.52, true], [-5.55, -7.52, false], [-3.85, -7.52, true]]) {
    const sp = buildSmallPlant('#efe8da', leafy);
    sp.position.set(px, 2.54, pz);
    upper.add(sp);
  }
  floorLamp(-9.35, -0.78);
  const studyRugMat = makeGeometricRugMat('#dfd5c3', '#a8977e');
  surface(box(-6.427,.0075,-4.407,3.60,.015,3.40,studyRugMat),1);
  registerRug?.(-6.427,-4.407,3.60,3.40,.015,1);
  // Framed antique world map under west AC + two minimalist framed mountain/sun prints above reading corner
  const worldMap = buildWorldMapArt(mats);
  worldMap.position.set(-9.80, 1.72, -4.30);
  worldMap.rotation.y = pi / 2;
  upper.add(worldMap);
  const p1 = buildMinimalArtPrint(0, 0.54, 0.66, mats);
  p1.position.set(-9.80, 1.76, -1.68); p1.rotation.y = pi / 2; upper.add(p1);
  const p2 = buildMinimalArtPrint(1, 0.48, 0.56, mats);
  p2.position.set(-9.80, 1.56, -2.42); p2.rotation.y = pi / 2; upper.add(p2);
  // Museum (二楼·展示厅): pure sealed immovable vitrines + ultra-detailed exhibits + curated gallery decor
  const geoRugMat = makeGeometricRugMat('#ded2bc', '#bda98c');
  // Central chandelier replaces harsh plain ceiling rectangle
  const galChandelier = buildGalleryChandelier(mats);
  galChandelier.position.set(6.35, 2.90, -3.95);
  upper.add(galChandelier);
  // West lounge rug + walnut coffee table + art magazines beside teal sofa
  surface(box(4.02, .0075, -6.24, 2.15, .015, 2.85, geoRugMat), 1);
  registerRug?.(4.02, -6.24, 2.15, 2.85, .015, 1);
  const galTable = base(4.52, -6.24, .56, .06, 1.05, walnut, .42);
  for (const sx of [-.20, .20]) for (const sz of [-.42, .42]) box(4.52 + sx, .20, -6.24 + sz, .045, .40, .045, walnut);
  book(4.52, .455, -6.08, clay, '画册');
  book(4.52, .455, -6.42, teal, '展讯');
  // Sculpted non-openable reception podium + brochure rack near entrance
  const podium = buildReceptionPodium(mats);
  podium.position.set(3.45, 0, -1.55); podium.rotation.y = pi / 2;
  upper.add(podium); addObstacle(3.45, -1.55, .28, .46, 1, 1.02);
  const brochures = buildBrochureRack(mats);
  brochures.position.set(3.48, 0, -2.55); brochures.rotation.y = pi / 2;
  upper.add(brochures); addObstacle(3.48, -2.55, .22, .22, 1, 1.28);
  // Hanging linen banner, curatorial posters, and 2 freestanding info lecterns
  const banner = buildWallBanner(mats);
  banner.position.set(9.12, 1.88, -8.32); upper.add(banner);
  for (const [z, v] of [[-5.55, 0], [-6.90, 1]]) {
    const p = buildGalleryPoster(v, mats);
    p.position.set(2.84, 1.92, z); p.rotation.y = pi / 2; upper.add(p);
  }
  for (const [z, v] of [[-2.95, 2], [-4.75, 0]]) {
    const p = buildGalleryPoster(v, mats);
    p.position.set(9.81, 1.92, z); p.rotation.y = -pi / 2; upper.add(p);
  }
  const lec1 = buildInfoLectern('馆藏导览', '古典建筑微缩模型\n与天文科学仪器', mats);
  lec1.position.set(9.05, 0, -6.85); lec1.rotation.y = -pi * 0.25; upper.add(lec1); addObstacle(9.05, -6.85, .18, .18, 1, 1.10);
  const lec2 = buildInfoLectern('器物陈列', '青花瓷 · 青铜鼎\n玉璧与书画卷轴', mats);
  lec2.position.set(8.55, 0, -1.85); lec2.rotation.y = -pi * 0.65; upper.add(lec2); addObstacle(8.55, -1.85, .18, .18, 1, 1.10);
  plant(4.25, -7.85);

  // 4 PURE SEALED MUSEUM PEDESTAL VITRINES (NO cabinets underneath, NOT openable, NOT movable!)
  const vitrineSpecs = [
    { x: 5.68, z: -2.95, title: '古典穹顶圆亭', subtitle: '建筑微缩模型', build: () => buildRotundaModel(mats) },
    { x: 7.35, z: -2.95, title: '民国洋楼宅邸', subtitle: '暖光建筑模型', build: () => buildHeritageVillaModel(mats) },
    { x: 5.68, z: -4.70, title: '黄铜浑天仪', subtitle: '五环黄道仪', build: () => buildArmillarySphere(mats) },
    { x: 7.35, z: -4.70, title: '古典半身像', subtitle: '卡拉拉大理石', build: () => buildClassicalBust(mats) },
  ];
  for (const spec of vitrineSpecs) {
    const v = buildSealedVitrine({ w: .84, d: .70, pedH: .78, glassH: .56, title: spec.title, subtitle: spec.subtitle, mats });
    v.group.position.set(spec.x, 0, spec.z);
    upper.add(v.group);
    v.exhibitMount.add(spec.build());
    surface(v.topGlass, 1);
    addObstacle(spec.x, spec.z, .44, .37, 1, 1.38);
  }

  // East wall PURE SEALED LONG MUSEUM ARTIFACT VITRINE (6 curated artifacts!)
  const eastVit = buildSealedVitrine({ w: 3.05, d: .72, pedH: .80, glassH: .52, title: '典藏器物长柜', subtitle: '瓷器 · 青铜 · 玉器 · 书画', mats });
  eastVit.group.position.set(9.38, 0, -3.82);
  eastVit.group.rotation.y = -pi / 2;
  upper.add(eastVit.group);
  eastVit.exhibitMount.add(buildEastVitrineArtifacts(mats));
  surface(eastVit.topGlass, 1);
  addObstacle(9.38, -3.82, .38, 1.54, 1, 1.36);

  // Matte-black ceiling track lighting rails & warm spotlights (3 rails)
  for (const x of [4.45, 8.35]) {
    box(x, 3.044, -4.10, .062, .058, 6.20, dark);
    for (let k = -3; k <= 3; k++) {
      cylinder(upper, dark, x, 2.932, -4.10 + k * .88, .066, .165);
      cylinder(upper, warmLed, x, 2.845, -4.10 + k * .88, .058, .009);
    }
  }
  box(6.40, 3.044, -7.25, 4.10, .058, .062, dark);
  for (let k = -2; k <= 2; k++) {
    cylinder(upper, dark, 6.40 + k * .82, 2.932, -7.25, .064, .16);
    cylinder(upper, warmLed, 6.40 + k * .82, 2.845, -7.25, .056, .009);
  }

  // Walk-in Closet (二楼·衣帽间) Luxury Renovation
  const closetRugMat = makeGeometricRugMat('#ded2ba', '#b8a688');
  surface(box(6.25, .0075, 4.15, 3.60, .015, 2.75, closetRugMat), 1);
  registerRug?.(6.25, 4.15, 3.60, 2.75, .015, 1);
  const otto = buildTuftedOttoman(mats);
  otto.group.position.set(6.25, 0, 4.15);
  upper.add(otto.group);
  surface(otto.seat, 1);
  addObstacle(6.25, 4.15, .76, .40, 1, .52);
  // Walk-in Closet north wardrobe (returns foldSlots + hangSlots)
  const { group: wn, shelfSurfaces: wnSurfaces, foldSlots: wnSlots, hangSlots: wnHang } = buildWalkInWardrobeNorth(mats);
  wn.position.set(6.10, 0, .40);
  upper.add(wn);
  for (const s of wnSurfaces) surface(s, 1);
  addObstacle(6.10, .40, 1.82, .30, 1, 2.40);
  // East wall sage glass-front & open wardrobe (returns foldSlots + hangSlots)
  const { group: we, shelfSurfaces: weSurfaces, foldSlots: weSlots, hangSlots: weHang } = buildWardrobeEast(mats);
  we.position.set(9.55, 0, 3.65); we.rotation.y = -pi / 2;
  upper.add(we);
  for (const s of weSurfaces) surface(s, 1);
  addObstacle(9.55, 3.65, .31, 1.22, 1, 2.40);
  // Spawn ALL 16 interactive hanging wardrobe garments (hanger stays on rod when picked!)
  const allHangSlots = [
    ...wnHang.map(h => ({ ...h, parent: wn })),
    ...weHang.map(h => ({ ...h, parent: we })),
  ];
  allHangSlots.forEach((hs, idx) => {
    const built = buildInteractiveHangingGarment(hs.spec, mats);
    if (built.rodHanger) {
      built.rodHanger.position.copy(hs.pos);
      hs.parent.add(built.rodHanger);
    }
    hs.parent.add(built.group);
    built.group.position.copy(hs.pos);
    built.group.rotation.copy(hs.rot);
    const e = storage.prop(
      { key: 'hang-cloth-' + idx, name: hs.spec.name, kind: 'prop', cloth: true, foldable: true },
      built.group, built.mesh, { ...built.dims }, 1,
    );
    e.pick = built.pickMeshes;
    built.pickMeshes.forEach(m => { m.userData.storage = e; m.userData.floor = 1; });
    e.state = 'stored';
    e.cloth = built.cloth;
    e.home = {
      parent: hs.parent,
      position: hs.pos.clone(),
      rotation: hs.rot.clone(),
      scale: new T.Vector3(1, 1, 1),
      floor: 1,
      openShelf: true,
    };
    e.use = () => {
      if (e.cloth.isMessy()) {
        e.cloth.setFoldProgress(1);
        Object.assign(e.dims, e.cloth.foldedDims);
        files.notify(`已将「${hs.spec.name}」叠整齐。`);
      } else {
        files.notify(`「${hs.spec.name}」长按 Q 扔出后会飘散成衣服形状。`);
      }
    };
    props.push(e);
  });
  // Spawn 9 interactive foldable garments with genuine garment shapes & true-to-name colors!
  const clothSpecs = [
    { name: '米白羊绒毛衣', fabricType: 'knit', color: '#efe6d4', kind: 'sweater', parent: wn, slot: wnSlots[0], seed: 1 },
    { name: '雾蓝牛津衬衫', fabricType: 'cotton', color: '#4c7ba3', kind: 'shirt', parent: wn, slot: wnSlots[1], seed: 2 },
    { name: '燕麦针织开衫', fabricType: 'knit', color: '#d6c4a8', kind: 'cardigan', parent: wn, slot: wnSlots[2], seed: 3 },
    { name: '深灰羊毛衫', fabricType: 'wool', color: '#495057', kind: 'sweater', parent: wn, slot: wnSlots[3], seed: 4 },
    { name: '豆绿亚麻上衣', fabricType: 'linen', color: '#6b9478', kind: 'shirt', parent: wn, slot: wnSlots[4], seed: 5 },
    { name: '砖红粗针毛衣', fabricType: 'knit', color: '#a85d4c', kind: 'sweater', parent: wn, slot: wnSlots[5], seed: 6 },
    { name: '藏青休闲长裤', fabricType: 'wool', color: '#2e445c', kind: 'trousers', parent: we, slot: weSlots[0], seed: 7 },
    { name: '暖棕棉质卫衣', fabricType: 'cotton', color: '#8d674d', kind: 'sweater', parent: we, slot: weSlots[1], seed: 8 },
    {
      name: '浅驼羊绒披毯', fabricType: 'knit', color: '#e4d5bc', kind: 'blanket',
      foldedSize: { w: 0.34, h: 0.056, d: 0.56 },
      parent: otto.group, slot: { pos: new T.Vector3(0.46, 0.482, 0), rot: new T.Euler(0, 0.02, 0) }, seed: 9,
    },
  ];
  clothSpecs.forEach((sp, idx) => {
    const built = buildFoldableGarment(sp);
    sp.parent.add(built.group);
    built.group.position.copy(sp.slot.pos);
    built.group.rotation.copy(sp.slot.rot);
    const e = storage.prop(
      { key: 'cloth-' + idx, name: sp.name, kind: 'prop', cloth: true, foldable: true },
      built.group, built.mesh, { ...built.dims }, 1,
    );
    e.state = 'stored';
    e.cloth = built.cloth;
    e.home = {
      parent: sp.parent,
      position: sp.slot.pos.clone(),
      rotation: sp.slot.rot.clone(),
      scale: new T.Vector3(1, 1, 1),
      floor: 1,
      openShelf: true,
    };
    e.use = () => {
      if (e.cloth.isMessy()) {
        e.cloth.setFoldProgress(1);
        Object.assign(e.dims, e.cloth.foldedDims);
        files.notify(`已将「${sp.name}」叠整齐。`);
      } else {
        files.notify(`「${sp.name}」已经叠得很整齐了，长按 Q 扔出去会飘散变乱。`);
      }
    };
    props.push(e);
  });
  // Arched freestanding cheval mirror angled toward center (REAL planar mirror!)
  const cheval = buildChevalMirror(mats, registerMirror);
  cheval.position.set(8.88, 0, 1.32); cheval.rotation.y = -pi * 0.25;
  upper.add(cheval);
  addObstacle(8.88, 1.32, .30, .28, 1, 1.82);
  // Corner walnut dressing vanity + REAL planar mirror + jewelry tree + stool
  const vanity = buildClosetVanity(mats, registerMirror);
  vanity.position.set(9.35, 0, 6.55); vanity.rotation.y = -pi / 2;
  upper.add(vanity);
  addObstacle(9.35, 6.55, .34, .50, 1, 1.38);
  // Sculpted coat & hat tree near entrance
  const hatTree = buildCoatHatTree(mats);
  hatTree.position.set(3.48, 0, 1.15);
  upper.add(hatTree);
  addObstacle(3.48, 1.15, .24, .24, 1, 1.78);
  // Closet ceiling track lights
  box(6.40, 3.044, 1.45, 3.80, .054, .056, dark);
  for (let k = -2; k <= 2; k++) {
    cylinder(upper, dark, 6.40 + k * .78, 2.94, 1.45, .058, .15);
    cylinder(upper, warmLed, 6.40 + k * .78, 2.86, 1.45, .050, .009);
  }
  box(8.55, 3.044, 4.10, .056, .054, 4.80, dark);
  for (let k = -2; k <= 2; k++) {
    cylinder(upper, dark, 8.55, 2.94, 4.10 + k * .95, .058, .15);
    cylinder(upper, warmLed, 8.55, 2.86, 4.10 + k * .95, .050, .009);
  }
  at(0);

  let lastSecond=-1;
  async function fill(){
    const pool=new Map();
    const seen=new Set();
    const loadPool=async(source)=>{
      const entries=[];
      for(const shelf of [1,2,3,4]){
        for(const page of [0,1,2,3]){
          try{
            const result=await files.load({room:source,shelf,slots:source==='pantry'?3:4,page,mode:'binders',limit:60});
            for(const e of result){
              if(!['folder','binder','album'].includes(e.kind))continue;
              const id=e.id||e.identity||e.key||e.name;
              if(seen.has(id))continue;
              seen.add(id);entries.push(e);
            }
          }catch{}
        }
        if(entries.length>=24)break;
      }
      return entries.reverse();
    };
    for(const d of rooms){
      if(!d.source)continue;
      if(!pool.has(d.source))pool.set(d.source,await loadPool(d.source));
      const candidates=pool.get(d.source);
      while(!d.stock?.length&&candidates.length)storage.stock(d,candidates.splice(0,Math.min(3,Math.max(1,Math.ceil(d.width*2)))));
    }
    const empty=rooms.filter(d=>d.source&&!d.stock?.length);
    if(empty.length){
      const fallback=[];
      for(const src of ['archive','store','sysvault','study','gallery','pantry','utility']){
        fallback.push(...await loadPool(src));
        if(fallback.length>=empty.length*3)break;
      }
      for(const d of empty){
        while(!d.stock?.length&&fallback.length)storage.stock(d,fallback.splice(0,Math.min(3,Math.max(1,Math.ceil(d.width*2)))));
      }
    }
  }
  return {rooms,props,cans,studyScreen,
    start(set){
      opened=set;
      for(const d of rooms)if(!d.door)set.add(d);
      for(const d of drawers.values())if(d.manual&&!d.extra&&['utilityMedia','livingMedia','overhead'].includes(d.key)){
        d.customized=true;d.tight=true;d.source=d.key==='overhead'?'pantry':'utility';rooms.push(d);
      }
      void fill();
    },
    catchAt(body){
      if(body.vel.y>=0||body.entry.item.heavy||body.entry.item.lid)return;
      for(const e of cans){
        if(e===body.entry||e.state!=='placed'||e.physics||e.floor!==body.floor||e.busy)continue;
        const p=e.group.worldToLocal(body.com.clone());
        if(p.y>.14&&p.y<.46&&Math.hypot(p.x,p.z)<.165)return e.slot;
      }
    },
    tick(dt){
      const now=new Date(),s=now.getSeconds();
      if(lastSecond!==s){
        lastSecond=s;
        const m=now.getMinutes()+s/60,h=now.getHours()+m/60;
        for(const [a,b,c] of clocks){a.rotation.z=-pi*h/6;b.rotation.z=-pi*m/30;c.rotation.z=-pi*s/30}
      }
      for(const d of rooms)if(d.door)d.door.rotation.y=T.MathUtils.damp(d.door.rotation.y,opened.has(d)?-1.51:0,10,dt);
      for(const e of props)if(e.slot)e.slot.floor=e.floor;
    }
  };
}

