import {impactController} from './impact.js';
import {batchArchitecture,adaptiveResolution,closedRooms} from './render-budget.js';
import {decorate,manualBins,dress} from './residence.js';
import * as THREE from './vendor/three.module.js';
import {skeleton,detour,clearLine,findNearestClear} from './stride.js';
import {buildVase,buildStudyChair} from './models.js';
import {createStudyConsole} from './study-console.js';
import {appliances} from './devices.js';
import {makeBins,floorMotion} from './floor-motion.js';
import {tidyJob} from './tidy.js';
import {mill,finish,lathe,foliage} from './craft.js';
import { furnishings } from './furnishings.js';
import { createStorage } from './physical-storage.js';
import { createTvSystem, createVinylSystem } from './tv-vinyl.js';
import { createSoundEngine } from './sound-engine.js';
import { createVinylConsole } from './vinyl-console.js';
import { createMirrorManager } from './mirror.js';
import { createPlayerAvatar } from './player-avatar.js';
import { createButlerFace } from './butler-face.js';

export function startHouse(canvas, onInteract, onRoom, files) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  const adaptResolution=adaptiveResolution(renderer);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.24;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#a6cee2');
  const mirrorManager = createMirrorManager();
  const playerAvatar = createPlayerAvatar(scene);
  const _prevAvatarPos = new THREE.Vector3();
  let mirrorFrame = 0;
  const camera = new THREE.PerspectiveCamera(70, 1, .05, 65);
  scene.add(camera);
  camera.rotation.order = 'YXZ';
  camera.position.set(-1.1, 1.68, 6.2);

  const obstacles = [];
  const solids = [];
  const panels = [], details = new Map();
  function panelCollider(mesh) {
    if(!solids.includes(mesh))solids.push(mesh);
    panels.push({mesh, level: buildFloor, bounds:new THREE.Box3()});
  }
  function trim(parent, mat, x,y,z,w,h,d) {
    if (!details.has(mat)) details.set(mat, []);
    details.get(mat).push({parent,x,y,z,w,h,d});
  }
  const objects = [];
  const surfaces = [];
  const drawers = new Map();
  const galleryDoors = [];
  const bookcases = [];
  const roomDoors = [];
  const rise = 3.3;
  const bmDepth = 3.8;
  const upper = new THREE.Group();
  upper.position.y = rise;
  const basement = new THREE.Group();
  basement.position.y = -bmDepth;
  scene.add(upper, basement);

  let buildFloor = 0;
  let floor = 0;
  const butlerCam = new THREE.PerspectiveCamera(72, window.innerWidth / (window.innerHeight || 1), 0.08, 120);
  butlerCam.rotation.order = 'YXZ';
  let butlerPov = false, povYawOff = 0, povPitchOff = 0;
  const _bEye = new THREE.Vector3();
  function setButlerPov(on) {
    const next = !!on;
    if (butlerPov === next) return butlerPov;
    butlerPov = next;
    povYawOff = 0;
    povPitchOff = 0;
    const reticle = document.getElementById('reticle');
    if (reticle) reticle.hidden = butlerPov;
    files.notify(butlerPov ? '已切换至管家第一视角（按 V 或 Esc 退出，按 T 可继续吩咐管家）' : '已切回主人视角');
    return butlerPov;
  }

  function getRoomAt(x, z, lvl) {
    if (lvl < 0) return '地下室';
    if(lvl===0&&z>8.5)return '前庭';
    if(lvl===0&&z< -8.5)return '淋浴间';
    if(lvl===1&&z>8.5)return '主卫';
    if (lvl === 0) {
      if (z > 0 && x < 2.68) return x > -5.3 && z > 6.5 ? '玄关' : '客厅';
      if (Math.abs(x) < 2.68) return '中央走廊';
      if (x < 0) return '储藏室';
      return z > 0 ? '厨房' : '家务间';
    }
    if (Math.abs(x) < 2.68) return '中央走廊';
    if (x < 0) return z > 0 ? '卧室' : '书房';
    return z > 0 ? '衣帽间' : '展示厅';
  }

  const acousticWalls = [];
  const trapdoorAcoustic = { isOpen: () => trapOpen, panels: [], portal: new THREE.Vector3(-6.2, -.2, -7.25) };
  const soundEngine = createSoundEngine({ camera, walls: acousticWalls, doors: roomDoors, trapdoor: trapdoorAcoustic });
  for (const evt of ['pointerdown', 'keydown', 'click']) {
    window.addEventListener(evt, () => soundEngine.unlock(), { passive: true });
  }
  const turntableWorldPos = new THREE.Vector3(-8.92, -bmDepth + .90, .93);
  const tvSystem = createTvSystem({
    notify: files.notify,
    sound: soundEngine,
    anisotropy: renderer.capabilities.getMaxAnisotropy?.() || 4,
  });
  const speakerWorldPos = new THREE.Vector3(-5.79, rise + 1.0, -4.55);
  const vinylSystem = createVinylSystem({ notify: files.notify, sound: soundEngine, turntablePos: turntableWorldPos, speakerPos: speakerWorldPos });
  let studyFocused = false;
  let preStudyPos = null;
  let studyConsole = null;
  let seatedSeat = null;
  let preSeatPos = null;
  let seatTargetFov = 70;
  let vinylFocused = false;
  let preVinylPos = null;
  let vinylConsole = null;
  let turntablePlatter = null;
  let tonearmPivot = null;
  let turntableLedMat = null;
  let playerStepTimer = 0;
  let lastButlerStepIdx = -1;
  let lastJumpVel = 0;
  let bins = [];
  const rugs = [];
  function registerRug(x, z, w, d, topY, lvl) {
    rugs.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, topY, floor: lvl });
  }
  function rugHeightUnderBox(x, z, hx, hz, lvl) {
    const pad = 0.015;
    let maxTop = 0;
    for (const r of rugs) {
      if (r.floor !== lvl) continue;
      if (x + hx + pad >= r.minX && x - hx - pad <= r.maxX && z + hz + pad >= r.minZ && z - hz - pad <= r.maxZ) {
        if (r.topY > maxTop) maxTop = r.topY;
      }
    }
    return maxTop;
  }

  const storage = createStorage({
    renderer, scene, camera, surfaces, level: () => floor, getRoomAt, ...files,
    onSound: (type, pos, intensity) => soundEngine.playEffect(type, pos, { intensity }),
    onAudio:()=>files.notify('请对准书房电脑屏幕或地下室黑胶唱片机按 E'),
    onVideo:()=>files.notify('请拿着胶卷或从相册抽出的照片对准卧室放映机按 E'),
    physicsEnv: {
      obstacles, solids, walls: acousticWalls,
      butlerPosition:()=>butler.position,
      onImpact:(impulse,normal,mass)=>reaction.hit(impulse,normal,mass),
      butlerHeight:()=>reaction.down?Math.max(.32,butler.userData.rig.body.position.y+.61*Math.cos(butler.userData.rig.body.rotation.x)):1.36,
      getStairways: () => stairways,
      getRugs: () => rugs,
      rugHeightUnderBox,
      getBins: () => bins.filter(b => b.body?.state === 'placed' && !b.body?.physics),
      catchAt:body=>extension.catchAt(body),
      isTrapOpen: () => trapOpen,
      rise,
      bmDepth,
    },
  });

  const material = (color, roughness = .65, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const wallMat = material('#cbbba3');
  const oak = material('#866046', .72);
  const walnut = material('#39261f');
  const espresso = material('#221c18', .62);
  const brass = material('#bd9450', .31, .66);
  const stone = material('#c4beb6', .42);
  const marbleLight = material('#cac8c2', .32, .05);
  const charcoal = material('#2d3135', .78);
  const fridgeMetal = material('#dce3e8', .28, .45);
  const fridgeInner = material('#eef5f8', .5, .05);
  const fridgeGlass = new THREE.MeshPhysicalMaterial({ color: '#d8eef2', roughness: .15, transparent: true, opacity: .48, depthWrite: false });
  const railGlass = new THREE.MeshPhysicalMaterial({ color: '#cfe0df', roughness: .14, transparent: true, opacity: .28, depthWrite: false });
  const displayGlass = new THREE.MeshPhysicalMaterial({ color: '#dceef0', roughness: .07, metalness: .06, transparent: true, opacity: .16, depthWrite: false });
  const glass = material('#75a29d', .24);
  const ivory = material('#ddc5a1');
  const whiteGloss = material('#eceae4', .38);
  const dark = material('#242a2b');
  const olive = material('#4d5a42');
  const blue = material('#365359');
  const terracotta = material('#754134');
  const rug = material('#685347');
  const cream = material('#e8d8ba');
  const ink = material('#293539');
  const sage = material('#566447');
  const ceramic = material('#d6cfc4', .36);
  const warmLed = new THREE.MeshStandardMaterial({ color: '#fff4d6', emissive: '#ffcf86', emissiveIntensity: 1.9 });
  const roomLights = new Map();
  const roomLightState = new Map([
    ['客厅', true], ['储藏室', true], ['家务间', true], ['厨房', true],
    ['卧室', true], ['书房', true], ['衣帽间', true], ['展示厅', true],
    ['地下室', true], ['淋浴间', true], ['主卫', true],
  ]);
  const allRoomPointLights = [];
  let lastLightFloorSig = '';
  function syncRoomLightVisibility(force = false) {
    const f1Vis = floor >= 0 || trapOpen;
    const f2Vis = upper.visible;
    const bmVis = basement.visible;
    const sig = `${f1Vis ? 1 : 0}${f2Vis ? 1 : 0}${bmVis ? 1 : 0}${lightsOn ? 1 : 0}`;
    if (!force && sig === lastLightFloorSig) return;
    lastLightFloorSig = sig;
    for (const item of allRoomPointLights) {
      const roomOn = roomLightState.get(item.room) !== false;
      const floorVis = item.floor === 1 ? f2Vis : item.floor === -1 ? bmVis : f1Vis;
      item.light.visible = roomOn && floorVis;
    }
  }
  function registerRoomLight(roomName, light, mat) {
    if (!roomLights.has(roomName)) roomLights.set(roomName, { lights: [], mats: [] });
    const entry = roomLights.get(roomName);
    if (light) {
      entry.lights.push(light);
      const lFloor = light.parent === upper ? 1 : light.parent === basement ? -1 : 0;
      allRoomPointLights.push({ room: roomName, light, floor: lFloor });
    }
    if (mat && !entry.mats.includes(mat)) entry.mats.push(mat);
  }
  function setRoomLights(roomName, open) {
    const target = !roomName || roomName === 'all' ? 'all' : roomName;
    if (target === 'all') {
      lightsOn = open;
      for (const k of roomLightState.keys()) roomLightState.set(k, open);
      for (const entry of roomLights.values()) {
        for (const l of entry.lights) l.visible = open;
        for (const m of entry.mats) m.emissiveIntensity = open ? 1.9 : 0;
      }
      scene.traverse(n => { if (n.isPointLight && !n.userData.tvGlow) n.visible = open; });
      warmLed.emissiveIntensity = open ? 1.9 : 0;
    } else {
      roomLightState.set(target, open);
      const entry = roomLights.get(target);
      if (entry) {
        for (const l of entry.lights) l.visible = open;
        for (const m of entry.mats) m.emissiveIntensity = open ? 1.9 : 0;
      }
      lightsOn = [...roomLightState.values()].some(v => v !== false);
    }
    syncRoomLightVisibility(true);
    const curRoom = floor < 0 ? '地下室' : getRoomAt(camera.position.x, camera.position.z, floor);
    renderer.toneMappingExposure = !lightsOn ? .78 : (roomLightState.get(curRoom) === false ? .86 : 1.24);
  }

  const floorBoards=finish(material('#fff'),'plank','#976849');
  const ash=finish(material('#fff'),'plank','#b99270');
  const upholstery=finish(material('#fff',.93),'cloth','#c8b699');
  const teal=finish(material('#fff',.94),'cloth','#315e63');
  const runner=finish(material('#fff'),'rug','#974e38');
  finish(wallMat,'wall','#d1c8b8');
  finish(oak,'wood','#94603b');
  finish(walnut,'wood','#513224');
  finish(stone,'stone','#c8c1b3');
  finish(marbleLight,'stone','#bcbab2');
  finish(rug,'rug','#315459');
  const profiles=new Map();
  const lining=material('#e9e1d2');
  const underside=[ash,ash,ash,lining,ash,ash];

  scene.add(new THREE.HemisphereLight('#fff2d2', '#776e63', 1.75));
  const daylight = new THREE.DirectionalLight('#ffdeb3', 2.6);
  daylight.position.set(-10, 13, 9);
  daylight.castShadow = true;
  daylight.shadow.mapSize.set(1536, 1536);
  daylight.shadow.camera.left = daylight.shadow.camera.bottom = -15;
  daylight.shadow.camera.right = daylight.shadow.camera.top = 15;
  daylight.shadow.bias = -.0005;
  scene.add(daylight);

  function addObstacle(x, z, halfW, halfD, lvl = buildFloor, yMax = 3.2) {
    const ob = { floor: lvl, x, z, a: halfW + .20, b: halfD + .20, yMax, active: true };
    obstacles.push(ob);
    return ob;
  }

  function currentParent() {
    return buildFloor < 0 ? basement : buildFloor > 0 ? upper : scene;
  }

  function box(x, y, z, width, height, depth, surface, collision = false, parent = currentParent()) {
    const kind=surface.userData.finish;
    const soft=kind==='cloth'||(surface===charcoal && height>.16 && depth>.15);
    const radius=soft?.092:surface===fridgeMetal?.035:.012;
    const key=[width,height,depth,kind,radius].join('/');
    if(!profiles.has(key)){
      const geo=height<.013||kind==='wall'||kind==='plank'||Math.max(width,depth)>5
        ?new THREE.BoxGeometry(width,height,depth):mill(width,height,depth,radius,soft?3:1);
      if(['plank','stone','wood','cloth','wall'].includes(kind)){
        const uv=geo.attributes.uv;
        const unit={plank:2.6,stone:1.3,wood:1.4,cloth:.58,wall:1.2}[kind];
        for(let i=0;i<uv.count;i++){
          const face=Math.floor(i*6/uv.count);
          uv.setXY(i,uv.getX(i)*(face<2?depth:width)/unit,uv.getY(i)*([2,3].includes(face)?depth:height)/unit);
        }
      }
      profiles.set(key,geo);
    }
    const mesh = new THREE.Mesh(profiles.get(key),surface===ash?underside:surface);
    mesh.position.set(x, y, z);
    mesh.castShadow = height > .2;
    mesh.receiveShadow = true;
    parent.add(mesh);
    if(surface===railGlass||surface===displayGlass)solids.push(mesh);
    if(width>=.21&&depth>=.19&&height<1.6&&y+height/2>.004&&y+height/2<2.45&&parent===currentParent()){
      mesh.userData.floor=buildFloor;surfaces.push(mesh);
    }
    if (collision) addObstacle(x, z, width / 2, depth / 2, buildFloor, y + height / 2);
    return mesh;
  }

  function wall(x, z, w, d, h = 3.22, mat = wallMat) {
    const main = box(x, h / 2, z, w, h, d, mat, true);
    main.userData.acousticKind = 'wall';
    main.userData.floor = buildFloor;
    acousticWalls.push(main);
    box(x, .12, z, w + .025, .23, d + .025, walnut);
    box(x, h - .08, z, w + .05, .14, d + .05, ivory);
    trim(currentParent(),brass,x,.245,z,w+.041,.013,d+.041);
    trim(currentParent(),walnut,x,h-.165,z,w+.082,.031,d+.082);
  }

  function surface(mesh, level = buildFloor) {
    mesh.userData.floor = level;
    if(!surfaces.includes(mesh))surfaces.push(mesh);
  }

  function plaque(text, x, y, z, rotY = 0, parent = currentParent()) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 72;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#332418';
    ctx.fillRect(0, 0, 256, 72);
    ctx.strokeStyle = '#c8a258';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 248, 64);
    ctx.fillStyle = '#f8e9ca';
    ctx.font = 'bold 34px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 38);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(.76, .22), new THREE.MeshBasicMaterial({ map: tex }));
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    parent.add(mesh);
    return mesh;
  }

  function addRoomDoor({ x, z, alongZ, width = 1.5, openDir = 1, label, floorLevel = buildFloor }) {
    const parent = floorLevel < 0 ? basement : floorLevel > 0 ? upper : scene;
    const frameH = 2.35;
    // Match the partition section and crown without blocking the opening.
    const wallH = 3.22;
    const across = (y, height, length, depth, mat) =>
      box(x, y, z, alongZ ? depth : length, height, alongZ ? length : depth, mat, false, parent);
    panelCollider(across((frameH + wallH) / 2, wallH - frameH, width, .22, wallMat));
    across(wallH - .08, .14, width, .22, ivory);
    across(wallH - .165, .031, width, .252, walnut);
    across(frameH + .04, .16, width + .16, .23, walnut);
    const hinge = new THREE.Group();
    const doorW = Math.min(width - .08, 1.24), doorH = frameH - .04;
    const hx = alongZ ? x : x - width / 2 + .04;
    const hz = alongZ ? z - width / 2 + .04 : z;
    hinge.position.set(hx, 0, hz);
    box(alongZ ? x : hx - .02, doorH / 2, alongZ ? hz - .02 : z,
      alongZ ? .14 : .04, doorH, alongZ ? .04 : .14, walnut, false, parent);
    parent.add(hinge);
    // Matching jamb trim on non-hinge side if frame is wider than leaf
    const gap = width - .08 - doorW;
    if (gap > .04) {
      if (alongZ) box(x, doorH / 2, z + width / 2 - gap / 2 - .02, .14, doorH, gap + .04, walnut, false, parent);
      else box(x + width / 2 - gap / 2 - .02, doorH / 2, z, gap + .04, doorH, .14, walnut, false, parent);
    }

    const doorPanel = alongZ
      ? box(0, doorH / 2, doorW / 2, .06, doorH, doorW, oak, false, hinge)
      : box(doorW / 2, doorH / 2, 0, doorW, doorH, .06, oak, false, hinge);
    for (const side of [-1, 1]) {
      const angle = alongZ ? side * Math.PI / 2 : side > 0 ? 0 : Math.PI;
      const plate = box(alongZ ? side * .036 : 0, 1.58 - doorH / 2, alongZ ? 0 : side * .036,
        .774, .234, .012, brass, false, doorPanel);
      plate.rotation.y = angle;
      plaque(label, 0, 0, .0065, 0, plate);
    }
    if (alongZ) {
      box(.045, 1.02, doorW - .14, .035, .06, .12, brass, false, hinge);
      box(-.045, 1.02, doorW - .14, .035, .06, .12, brass, false, hinge);
    } else {
      box(doorW - .14, 1.02, .045, .12, .06, .035, brass, false, hinge);
      box(doorW - .14, 1.02, -.045, .12, .06, .035, brass, false, hinge);
    }
    const obstacle = addObstacle(x, z, alongZ ? .08 : width / 2, alongZ ? width / 2 : .08, floorLevel);
    const doorObj = { hinge, doorPanel, obstacle, x, z, hx, hz, doorW, width, alongZ, open: false, openDir, angle: 0, autoCloseAt: 0, floor: floorLevel, label };
    obstacle.isDoor = true;
    obstacle.doorObj = doorObj;
    doorPanel.userData = { key: 'door', door: doorObj, name: '打开' + label + '门', floor: floorLevel, acousticKind: 'door' };
    objects.push(doorPanel);
    roomDoors.push(doorObj);
    return doorObj;
  }

  function airConditioner(x, y, z, rotY = 0, parent = currentParent()) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    parent.add(g);
    box(0, 0, 0, 1.08, .30, .22, whiteGloss, false, g);
    box(0, -.12, .09, .96, .035, .06, dark, false, g);
    for(let i=0;i<3;i++)trim(g,ceramic,0,-.13+i*.012,.123,.92,.003,.017);
    trim(g,fridgeMetal,0,-.054,.111,1.023,.004,.005);
    box(.42, .04, .115, .08, .025, .01, material('#4ec57e', .3, 0), false, g);
  }

  function vase(x, y, z, color = ceramic, parent = currentParent()) {
    const v = buildVase({ ceramic, brass }, color);
    v.position.set(x, y, z);
    parent.add(v);
  }

  const looseDecor=[];
  function looseBase(parent,x,z,mass) {
    const g=new THREE.Group();
    parent.add(g);g.position.set(x,0,z);
    looseDecor.push({g,floor:buildFloor,mass});
    return g;
  }
  const movableDecorProps = [];
  function registerMovableDecor(g, name, w, h, d, mass) {
    const lvl = buildFloor;
    g.parent?.updateMatrixWorld?.(true);
    g.updateMatrixWorld?.(true);
    const mesh = g.children.find(o => o.isMesh) || null;
    if (!mesh) return;
    const savedParent = g.parent || scene;
    const savedPos = g.position.clone();
    const savedRot = g.rotation.clone();
    scene.attach(g);
    const e = storage.prop({ key: 'decor-mv-' + (movableDecorProps.length + 1), name, kind: 'prop', mass }, g, mesh, { width: w, height: h, depth: d }, lvl);
    g.userData.storage = e;
    const picks = [];
    g.traverse(o => { if (o.isMesh) { o.userData.storage = e; o.userData.floor = lvl; picks.push(o); } });
    e.pick = picks;
    e.state = 'stored';
    e.onFloor = true;
    e.home = { parent: savedParent, position: savedPos, rotation: savedRot, scale: new THREE.Vector3(1, 1, 1), floor: lvl, openShelf: true };
    movableDecorProps.push(e);
  }
  function floorLamp(x, z, parent = currentParent()) {
    parent=looseBase(parent,x,z,4);
    x=z=0;
    lathe(parent,brass,x,0,z,[[0,0],[.195,.002],[.2,.028],[.18,.05],[.08,.065],[.03,.12],[.016,.14],[.016,1.6]]);
    const shade=lathe(parent,upholstery,x,1.45,z,[[.254,0],[.26,.01],[.178,.335],[.176,.34]]);
    for(const [r,y] of [[.26,1.45],[.18,1.78]])lathe(parent,brass,x,y,z,[[r,0],[r,.012]]);
    roundPart(parent,warmLed,x,1.52,z,.085,.11,.085);
    registerMovableDecor(parent, '落地灯', .48, 1.78, .48, 3.2);
  }

  function contact(parent,x,z,width,depth,y=.005) {
    const patch=new THREE.Mesh(new THREE.PlaneGeometry(width,depth),shadowInk);
    patch.rotation.x=-Math.PI/2;patch.position.set(x,y,z);parent.add(patch);
  }
  const shadowCanvas=document.createElement('canvas');
  shadowCanvas.width=shadowCanvas.height=128;
  const brush=shadowCanvas.getContext('2d');
  const haze=brush.createRadialGradient(64,64,0,64,64,64);
  haze.addColorStop(0,'#1609059a');haze.addColorStop(.56,'#16090559');haze.addColorStop(1,'#16090500');
  brush.fillStyle=haze;brush.fillRect(0,0,128,128);
  const shadowInk=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(shadowCanvas),transparent:true,depthWrite:false});
  function plant(x, z, parent = currentParent()) {
    const pot=looseBase(parent,x,z,6);
    contact(pot,0,0,.86,.82);
    foliage(pot,0,0,ceramic,brass,espresso);
    registerMovableDecor(pot, '绿植盆栽', .52, 1.05, .52, 4.0);
  }

  function sofa(x, z, surfaceMat, rotY = 0, parent = currentParent(), seatInfo = null) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    parent.add(g);
    contact(g,0,0,3.58,1.64,.041);
    const fabric=surfaceMat===ivory?upholstery:teal;
    box(0,.18,0,2.09,.12,.86,walnut,false,g);
    box(0,.285,0,2.24,.20,.95,fabric,false,g);
    for(const side of [-1,1]){
      for(const dz of [-.35,.35]) lathe(g,brass,side*.95,0,dz,[[.031,0],[.045,.15]]);
      box(side*1.01,.565,0,.24,.53,.95,fabric,false,g);
      const seatMesh = box(side*.445,.465,.092,.877,.187,.74,fabric,false,g);
      if (seatInfo) {
        seatMesh.userData = { key: 'seat', ...seatInfo, name: '坐下看电视', floor: buildFloor };
        objects.push(seatMesh);
      }
      box(side*.447,.782,-.32,.91,.71,.274,fabric,false,g).rotation.x=-.14;
      const cushion=box(side*.617,.748,-.075,.401,.402,.19,side===1?upholstery:teal,false,g);
      cushion.rotation.set(-.18,side*-.25,side*.17);
      roundPart(g,brass,side*.594,.76,.022,.024,.024,.011);
    }
    const rotated = Math.abs(Math.sin(rotY)) > .5;
    function part(dx,dz,w,d,h){
      addObstacle(x+dx*Math.cos(rotY)+dz*Math.sin(rotY),z-dx*Math.sin(rotY)+dz*Math.cos(rotY),
        rotated?d:w,rotated?w:d,buildFloor,h);
    }
    part(0,0,1.12,.475,.56);
    part(0,-.32,.91,.14,1.14);
    for(const s of [-1,1])part(s*1.01,0,.12,.475,.83);
  }

  function chair(x, z, rotY = 0, parent = currentParent()) {
    const built = buildStudyChair({ walnut, brass, teal, upholstery });
    built.group.position.set(x, 0, z);
    built.group.rotation.y = rotY;
    parent.add(built.group);
    surface(built.seat, buildFloor);
    addObstacle(x, z, .24, .24, buildFloor, .95);
  }

  function artwork(x, z, rotation = 0, parent = currentParent(), printIdx = null) {
    const frame = new THREE.Group();
    parent.add(frame);
    frame.position.set(x, 1.87, z);
    frame.rotation.y = rotation;
    box(0, 0, 0, 1.85, 1.04, .07, walnut, false, frame);
    box(0, 0, .045, 1.73, .92, .034, cream, false, frame);
    const idx = printIdx ?? (x === 0 ? 1 : 2);
    box(0,0,.068,1.58,.83,.009,prints[idx],false,frame);
  }
  const prints=[0,1,2].map(i=>{
    const map=new THREE.TextureLoader().load('./view'+i+'.jpg');
    map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=8;
    return i?new THREE.MeshStandardMaterial({map}):new THREE.MeshBasicMaterial({map});
  });
  const panorama=prints[0];
  function framedWindow(x, z, facing, parent = currentParent()) {
    const group = new THREE.Group();
    parent.add(group);
    group.position.set(x, 1.77, z);
    group.rotation.y = facing;
    box(0, 0, 0, 2.8, 1.45, .093, walnut, false, group);
    box(0, 0, .055, 2.55, 1.20, .04, panorama, false, group);
    box(0, 0, .083, .065, 1.22, .035, brass, false, group);
    box(0, 0, .083, 2.56, .055, .034, brass, false, group);
    box(0,-.76,.062,2.98,.072,.32,oak,false,group);
    box(0,.935,.136,3.18,.035,.044,brass,false,group);
    for(const side of [-1,1]) for(let i=0;i<7;i++){
      const fold=box(side*(1.17+i*.057),-.103,.135+.027*Math.cos(i*3),.081,2.04,.109,upholstery,false,group);
      fold.rotation.z=.019*side;
    }
  }

  // --- Free-walking linear stairways ---
  const stairways = [
    // Ground (0) <-> Upper (1) along east side of central corridor
    {
      axis: 'z', minX: 1.0, maxX: 2.6, minZ: -3.25, maxZ: 2.65,
      startPos: 2.6, endPos: -3.2, startY: 0, endY: rise, fromFloor: 0, toFloor: 1,
    },
    // Ground (0, 储藏室) <-> Basement (-1) descending west from rectangular doorway
    {
      axis: 'x', minX: -8.65, maxX: -4.20, minZ: -8.30, maxZ: -6.45,
      startPos: -4.25, endPos: -8.6, startY: 0, endY: -bmDepth, fromFloor: 0, toFloor: -1,
    },
  ];

  // --- GROUND FLOOR (floor = 0) ---
  // Floor slabs carved cleanly around the basement rectangular stair opening: x ∈ [-8.65, -4.20], z ∈ [-8.05, -6.45]
  const bmCut = { l: -8.65, r: -4.20, b: -8.05, f: -6.45 };
  for (const [l, r, b, f] of [
    [-10.2, bmCut.l, -8.6, 8.6],
    [bmCut.r, 10.2, -8.6, 8.6],
    [bmCut.l, bmCut.r, -8.6, bmCut.b],
    [bmCut.l, bmCut.r, bmCut.f, 8.6],
  ]) {
    const slab = box((l + r) / 2, -.12, (b + f) / 2, r - l, .24, f - b, floorBoards);
    slab.userData.acousticKind = 'slab';
    acousticWalls.push(slab);
    surface(slab, 0);
  }
  surface(box(0, -.002, 0, 2.32, .04, 17.1, stone), 0);
  function hall(parent){
    const base=parent===scene?.024:.008;
    for(const sign of [-1,1]){
      if(parent===scene){
        trim(parent,brass,sign*1.12,base,0,.018,.009,16.9);
        trim(parent,walnut,sign*1.08,base,0,.039,.009,16.9);
      }
      trim(parent,walnut,-.63+sign*.995,3.078,0,.082,.135,16.9);
      trim(parent,warmLed,-.63+sign*.94,3.06,0,.016,.023,16.9);
    }
    for(const z of [-6,-2,2,6]){
      lathe(parent,brass,-.63,2.94,z,[[0,0],[.141,0],[.144,.023],[.104,.045],[.091,.124],[.086,.218]]);
      roundPart(parent,warmLed,-.63,2.925,z,.116,.052,.116);
    }
    if(parent===scene)return;
    for(let i=-12;i<=12;i++) trim(parent,oak,i*.105,1.57,-8.318,.078,2.86,.061);
    artwork(0,-8.23,0,parent);
    trim(parent,walnut,0,1.15,-8.245,2.08,.042,.1);
    trim(parent,warmLed,0,1.123,-8.251,1.88,.018,.07);
  }
  hall(scene);hall(upper);

  // Outer walls
  function portal(x,z,label,openDir){
    const w=1.42;
    wall((x-w/2-10.15)/2,z,x-w/2+10.15,.24);
    wall((x+w/2+10.15)/2,z,10.15-x-w/2,.24);
    addRoomDoor({x,z,label,width:w,alongZ:false,openDir});
  }
  portal(0,-8.5,'淋浴间',-1);
  portal(-1.2,8.5,'入户玄关',-1);
  wall(-10, 0, .24, 17.2);
  wall(10, 0, .24, 17.2);
  surface(box(-1.2,.007,7.65,1.5,.014,.9,charcoal), 0);
  registerRug(-1.2, 7.65, 1.5, .9, .014, 0);

  // Ground floor walls: East side (x=2.70) encloses 家务间 and 厨房 with doors;
  // West side (x=-2.70) only encloses 储藏室 (z<0). Living room (z>0, x<2.70) is completely open with stairs & entry!
  wall(2.70, -6.8, .17, 3.4);
  wall(2.70, 0, .17, 7.0);
  wall(2.70, 6.8, .17, 3.4);
  wall(-2.70, -6.8, .17, 3.4);
  wall(-2.70, -1.75, .17, 3.5);
  wall(-6.35, 0, 7.3, .18);
  wall(6.35, 0, 7.3, .18);

  // Hinged doors & room plaques on Ground Floor (only enclosed rooms have walls/doors)
  addRoomDoor({ x: -2.70, z: -4.3, alongZ: true, width: 1.6, openDir: 1, label: '储藏室' });
  addRoomDoor({ x: 2.70, z: 4.3, alongZ: true, width: 1.6, openDir: -1, label: '厨房' });
  addRoomDoor({ x: 2.70, z: -4.3, alongZ: true, width: 1.6, openDir: -1, label: '家务间' });

  for (const z of [-5.6, 4.7]) {
    framedWindow(-9.84, z, Math.PI / 2);
    if(z>0) framedWindow(9.84, z, -Math.PI / 2);
  }

  // Ground -> Upper linear staircase along east corridor wall (no stray pillars!)
  const st1Count = 18;
  for (let i = 0; i < st1Count; i++) {
    const t = (i + .5) / st1Count;
    const z = 2.6 + (-3.2 - 2.6) * t;
    const h = rise * (i + 1) / st1Count;
    const tread=box(1.80, h / 2, z, 1.50, h, 5.8 / st1Count + .02, i % 2 ? oak : walnut);
    tread.userData.tread=true;surface(tread);
    trim(scene, brass, 1.8,h+.003,z+.15,1.46,.008,.023);
    if (i%3===0) trim(scene,warmLed,1.8,h-.055,z+.173,.88,.018,.012);
  }
  // Glass balustrade + sloped handrail along west edge of stair (x = 1.05)
  const handrail1 = new THREE.Mesh(new THREE.BoxGeometry(.07, .07, 6.65), walnut);
  handrail1.position.set(1.05, rise / 2 + .88, -.30);
  handrail1.rotation.x = Math.atan2(rise, 5.8);
  scene.add(handrail1);
  const glass1 = new THREE.Mesh(new THREE.BoxGeometry(.03, .95, 5.8), railGlass);
  glass1.position.set(1.05, rise / 2 + .42, -.30);
  glass1.rotation.x = Math.atan2(rise, 5.8);
  scene.add(glass1); solids.push(glass1);
  addObstacle(1.05, -.30, .06, 2.95, 0);
  // Solid north back face behind 1F->2F staircase (floor: 0 only so 2F landing remains completely open)
  addObstacle(1.80, -3.12, .78, .18, 0, rise);

  // Basement architectural walk-on glass skylight + compact waist-high twin-leaf cellar hatch
  const st2Count = 18;
  for (let i = 0; i < st2Count; i++) {
    const t = (i + .5) / st2Count;
    const x = -4.25 + (-8.6 - (-4.25)) * t;
    const y = -bmDepth * (i + 1) / st2Count;
    const tread=box(x, y - .07, -7.25, 4.35 / st2Count + .03, .14, 1.48, i % 2 ? oak : walnut);
    tread.userData.tread=true;surface(tread);
    // Brushed-brass front stair nosing accent strip
    box(x + 4.35 / (st2Count * 2), y - .005, -7.25, .025, .016, 1.48, brass);
  }
  // Sloped walnut & warm-LED handrail along north stairwell wall
  // Stop the inclined rail below the closed hatch, leaving room for the glazing.
  const bmStairAng = Math.atan2(bmDepth, 4.35);
  const railRise = bmDepth - .86 - .12;
  const railRun = railRise * 4.35 / bmDepth;
  const railLength = Math.hypot(railRun,railRise);
  for (const [offset,thickness,mat] of [[0,.055,walnut],[-.035,.018,warmLed]]) {
    const rail = box(-8.6 + railRun/2, -bmDepth + .86 + railRise/2 + offset, -7.98,
      railLength, thickness, thickness, mat);
    rail.rotation.z = bmStairAng;
  }

  // Flush dark-espresso steel & brushed-brass perimeter curb (x ∈ [-8.65, -4.20], z ∈ [-8.05, -6.45])
  box(-6.425, .004, -8.09, 4.62, .022, .09, espresso);
  box(-6.425, .004, -6.41, 4.62, .022, .09, espresso);
  box(-8.69, .004, -7.25, .09, .022, 1.58, espresso);
  box(-4.16, .004, -7.25, .09, .022, 1.58, espresso);
  box(-6.425, .015, -8.055, 4.50, .008, .028, brass);
  box(-6.425, .015, -6.445, 4.50, .008, .028, brass);
  box(-8.655, .015, -7.25, .028, .008, 1.58, brass);
  box(-4.195, .015, -7.25, .028, .008, 1.58, brass);

  // West fixed walk-on tempered glass floor skylight (x ∈ [-8.65, -6.85], full standing headroom underneath)
  const skyX = -7.75, skyW = 1.80, skyD = 1.60;
  box(-6.85, .004, -7.25, .065, .026, skyD, espresso);
  box(-6.85, .016, -7.25, .025, .008, skyD, brass);
  box(skyX, .0025, -7.25, skyW - .08, .016, .026, brass);
  box(skyX - .30, .0005, -7.25, .026, .016, skyD - .08, brass);
  box(skyX + .30, .0005, -7.25, .026, .016, skyD - .08, brass);
  const skyGlass = box(skyX, -.004, -7.25, skyW - .06, .018, skyD - .06, displayGlass);
  skyGlass.renderOrder = 2;

  // North wall entrance signage & flanking warm architectural wall sconces
  for (const sx of [-6.75, -4.30]) {
    box(sx, 2.15, -8.34, .10, .28, .05, walnut);
    box(sx, 2.15, -8.30, .035, .18, .04, brass);
    const sconceGlobe = new THREE.Mesh(new THREE.SphereGeometry(.075, 14, 10), warmLed);
    sconceGlobe.position.set(sx, 2.21, -8.24);
    scene.add(sconceGlobe);
  }

  // East compact twin-leaf espresso/brass/glass cellar hatch (x ∈ [-6.85, -4.20], two slim 0.77m waist-high leaves)
  let trapOpen = false;
  let trapAngle = 0;
  let trapAutoClose = false;
  const trapRoot = new THREE.Group();
  scene.add(trapRoot);
  const trapHingeN = new THREE.Group();
  trapHingeN.position.set(-5.525, .006, -8.05);
  const hatchSign = plaque('地下室', 0, .027, .4, 0, trapHingeN);
  hatchSign.rotation.x = -Math.PI / 2;
  trapRoot.add(trapHingeN);
  const trapHingeS = new THREE.Group();
  trapHingeS.position.set(-5.525, .006, -6.45);
  trapRoot.add(trapHingeS);

  function buildHatchLeaf(hinge, dir) {
    const leafW = 2.62, leafD = .77, cz = dir * (leafD / 2 + .015), rim = .075, thick = .038;
    // Espresso steel outer perimeter rails
    box(0, -.006, dir * (rim / 2 + .015), leafW, thick, rim, espresso, false, hinge);
    box(0, -.006, dir * (leafD - rim / 2 + .015), leafW, thick, rim, espresso, false, hinge);
    box(-leafW / 2 + rim / 2, -.006, cz, rim, thick, leafD - rim * 2, espresso, false, hinge);
    box(leafW / 2 - rim / 2, -.006, cz, rim, thick, leafD - rim * 2, espresso, false, hinge);
    // Warm walnut inner mitered trim + slim brass center meeting strip
    box(0, .012, dir * (rim + .012), leafW - rim * 2, .012, .026, walnut, false, hinge);
    box(0, .012, dir * (leafD - rim + .018), leafW - rim * 2, .012, .026, walnut, false, hinge);
    box(0, .014, dir * (leafD + .005), leafW - .02, .008, .022, brass, false, hinge);
    // 2 slim brass cross mullions dividing each leaf into 3 clear-glass viewing panels
    for (const mx of [-leafW / 6, leafW / 6]) {
      box(mx, -.004, cz, .026, thick - .008, leafD - rim * 1.4, brass, false, hinge);
    }
    // 3 exposed brushed-brass barrel hinges along the hinged edge
    for (const hx of [-1.0, 0, 1.0]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, .12, 10), brass);
      barrel.rotation.z = Math.PI / 2;
      barrel.position.set(hx, .018, .012 * dir);
      hinge.add(barrel);
    }
    // Recessed flush brass lift-ring handle near east entrance
    box(1.05, .016, cz + dir * .14, .18, .012, .065, espresso, false, hinge);
    box(1.05, .020, cz + dir * .14, .13, .008, .042, brass, false, hinge);
    // Clear tempered glass viewing pane (also serves as click/aim hit target)
    const pane = box(0, -.006, cz, leafW - rim * 1.8, .016, leafD - rim * 1.8, displayGlass, false, hinge);
    pane.renderOrder = 2;
    pane.userData = { key: 'trapdoor', name: '打开地下室入口', floor: 0 };
    objects.push(pane);
    return pane;
  }
  const trapPanelN = buildHatchLeaf(trapHingeN, 1);
  const trapPanelS = buildHatchLeaf(trapHingeS, -1);
  trapPanelN.userData.acousticKind = 'hatch';
  trapPanelS.userData.acousticKind = 'hatch';
  trapdoorAcoustic.panels.push(trapPanelN, trapPanelS);
  function setTrapOpen(open) {
    if (!open && ((floor === 0 && camera.position.x < -4.2 && camera.position.x > -8.65 && camera.position.z < -6.45) ||
      (groundY < -.01 && groundY > -bmDepth+.01) || butlerPath[0]?.type === 'stairs2')) return;
    if (trapOpen !== open) soundEngine.playEffect(open ? 'hatch_open' : 'hatch_close', new THREE.Vector3(-6.2, 0.05, -7.25), { intensity: 1.0, ignoreOccluders: trapdoorAcoustic.panels });
    trapOpen = open;
    const label = (open ? '关上' : '打开') + '地下室入口';
    trapPanelN.userData.name = label;
    trapPanelS.userData.name = label;
  }

  // Generic cabinet builder
  function cabinet(key, name, x, z, width, surfaceMat, depth = .55, height = 2.04, count = 4, front = oak, rotY = 0, tight = false) {
    const parent = currentParent();
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    parent.add(g);
    box(0, height / 2, -depth / 2, width, height, .07, surfaceMat, false, g);
    for (const side of [-1, 1]) box(side * width / 2, height / 2, 0, .075, height, depth, surfaceMat, false, g);
    box(0, height + .04, 0, width + .10, .08, depth + .1, brass, false, g);
    const rotated = Math.abs(Math.sin(rotY)) > .5;
    addObstacle(x, z, (rotated ? depth : width)/2+.05, (rotated ? width : depth)/2+.05, buildFloor,height+.08);

    trim(g, walnut,0,.055,0,width,.11,depth+.04);
    for (const side of [-1,1]) {
      trim(g, brass,side*(width/2-.014),height/2,depth/2+.008,.022,height,.018);
      trim(g, walnut,side*width*.42,.04,0,.1,.08,depth);
    }
    trim(g, surfaceMat,0,height+.092,0,width+.13,.028,depth+.13);
    contact(g,0,0,width*1.47,depth*2.05,key==='coffee'?.042:.006);
    const step = (height - .10) / count;
    if (key === 'gallery') {
      // 4-bay museum glass display cabinet (slim 0.84m hinged glass doors + teal plinth base)
      const bays = 4;
      const bayW = (width - .12) / bays;
      const plinthH = .48;
      // Lower solid teal cabinet plinth + brass toe-kick + decorative recessed doors
      box(0, plinthH / 2, 0, width - .06, plinthH, depth - .02, surfaceMat, false, g);
      box(0, plinthH + .018, .01, width + .02, .036, depth + .02, brass, false, g);
      for (let b = 0; b < bays; b++) {
        const bx = -width / 2 + .06 + (b + .5) * bayW;
        box(bx, plinthH * .52, depth / 2 + .004, bayW - .08, plinthH - .14, .022, espresso, false, g);
        box(bx + (b < 2 ? bayW * .26 : -bayW * .26), plinthH * .58, depth / 2 + .026, .022, .09, .022, brass, false, g);
      }
      // Vertical bay mullions dividing the 4 independent glass compartments
      for (let b = 1; b < bays; b++) {
        const mx = -width / 2 + .06 + b * bayW;
        box(mx, plinthH + (height - plinthH) / 2, 0, .048, height - plinthH, depth - .02, surfaceMat, false, g);
        box(mx, plinthH + (height - plinthH) / 2, depth / 2 + .008, .024, height - plinthH, .018, brass, false, g);
      }
      // 4 slim individually hinged glass doors (open cleanly without blocking vitrines!)
      const glassDoorH = height - plinthH - .06;
      const glassCenterY = plinthH + .03 + glassDoorH / 2;
      for (let b = 0; b < bays; b++) {
        const leftEdge = -width / 2 + .06 + b * bayW;
        const side = b % 2 === 0 ? -1 : 1; // pairs swing outward away from each other
        const hingeX = side < 0 ? leftEdge : leftEdge + bayW;
        const centerX = -side * bayW / 2;
        const hinge = new THREE.Group();
        hinge.position.set(hingeX, 0, depth / 2 + .032);
        g.add(hinge);
        const doorW = bayW - .036;
        const door = box(centerX, glassCenterY, 0, doorW, glassDoorH, .028, front, false, hinge);
        door.renderOrder = 2;
        panelCollider(door);
        door.userData = { key, shelf: b + 1, count: bays, name: `玻璃相册柜·${b + 1}号`, floor: buildFloor };
        objects.push(door);
        // Slim brushed-brass door perimeter frame & vertical bar handle
        for (const edge of [-1, 1]) {
          box(centerX + edge * (doorW / 2 - .018), glassCenterY, 0, .036, glassDoorH, .040, brass, false, hinge);
          box(centerX, glassCenterY + edge * (glassDoorH / 2 - .018), 0, doorW, .036, .040, brass, false, hinge);
        }
        box(-side * (doorW - .085), glassCenterY - .12, .038, .024, .20, .030, brass, false, hinge);
        galleryDoors.push({ hinge, side, bay: b + 1, key: 'gallery' });
        // Shelf group inside bay b (4 slots mapped cleanly across the 4 independent bays)
        const drawer = new THREE.Group();
        drawer.position.set(leftEdge + bayW / 2, plinthH + .06, depth / 2 - .10);
        g.add(drawer);
        // 3 interior display shelves + warm top LED bar inside each bay
        for (let r = 0; r < 3; r++) {
          const sy = r * .52;
          box(0, sy - .02, -.12, bayW - .06, .036, .42, walnut, false, drawer);
          if (r === 2) box(0, sy + .46, -.12, bayW - .14, .016, .032, warmLed, false, drawer);
        }
        drawers.set(key + ':' + (b + 1), {
          drawer, key, width: bayW - .08, contentsY: .01, tight: true, mode: 'binders',
          floor: buildFloor, count: bays, bay: b + 1,
        });
      }
      return;
    }

    for (let shelf = 1; shelf <= count; shelf++) {
      const drawer = new THREE.Group();
      drawer.position.set(0, height - .05 - (shelf - .5) * step, depth / 2);
      g.add(drawer);
      drawers.set(key + ':' + shelf, { drawer, z: drawer.position.z, direction: 1, key, width, contentsY: -step * .38 + .03, tight, count, floor:buildFloor, clearance:step*.76 });
      const panel = box(0, 0, .013, width - .13, step - .045, .055, front, false, drawer);
      panel.userData = { key, shelf, count, name, floor: buildFloor };
      panelCollider(panel);
      for (const side of [-1,1]) {
        box(side*.093,0,.052,.03,.055,.046,brass,false,drawer);
        box(0,side*(step/2-.055),.042,width-.20,.009,.006,walnut,false,drawer);
      }
      objects.push(panel);
      box(0, 0, .05, .16, .026, .031, brass, false, drawer);
      box(0, -step * .38, -.24, width - .16, .035, .48, surfaceMat, false, drawer);
      for (const side of [-1, 1]) box(side * (width / 2 - .105), -step * .2, -.24, .045, step * .42, .48, surfaceMat, false, drawer);
    }
  }

  function furniture(key, width, surfaceMat, depth, tall, count, front, rotY, tight = false) {
    const { name, x, z } = furnishings[key];
    cabinet(key, name, x, z, width, surfaceMat, depth, tall, count, front, rotY, tight);
  }

  // Ground floor furnishings (rotY = 0 faces +Z south, Math.PI faces -Z north, -Math.PI/2 faces -X west)
  furniture('lounge', 2.2, walnut, .55, .95, 2, oak, Math.PI);
  vase(furnishings.lounge.x - .7, .99, furnishings.lounge.z);
  furniture('coffee', 1.52, walnut, .82, .45, 1, oak, Math.PI);
  surface(box(furnishings.coffee.x, .49, furnishings.coffee.z, 1.64, .08, .90, stone), 0);
  box(furnishings.coffee.x - .3, .54, furnishings.coffee.z, .32, .04, .22, ink);
  vase(furnishings.coffee.x + .45, .53, furnishings.coffee.z);

  function buildTvSet(tvId, x, y, z, rotY, screenW = 2.02, screenH = 1.136) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    scene.add(g);
    const bezel = box(0, 0, 0, screenW + .09, screenH + .08, .08, dark, false, g);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(screenW, screenH), new THREE.MeshBasicMaterial({ color: '#0c1015' }));
    screen.position.set(0,0,.061);screen.material.toneMapped=false;
    g.add(screen);
    const ledMat = new THREE.MeshStandardMaterial({ color: '#c04438', emissive: '#581912', emissiveIntensity: .7 });
    const led = new THREE.Mesh(new THREE.BoxGeometry(.05, .012, .01), ledMat);
    led.position.set(screenW * .42, -screenH / 2 - .02, .044);
    g.add(led);
    const glowLight = new THREE.PointLight('#d8ebff', 1.15, 6.5);
    glowLight.position.set(0, 0, 1.05);
    glowLight.userData.tvGlow = true;
    glowLight.visible = false;
    g.add(glowLight);
    const meta = { key: 'tv', tvId, name: '电视机', floor: 0 };
    bezel.userData = meta;
    screen.userData = meta;
    objects.push(bezel, screen);
    tvSystem.attachScreen(tvId, screen, glowLight, ledMat);
    addObstacle(x, z, Math.abs(Math.sin(rotY)) > .5 ? .05 : (screenW + .1) / 2, Math.abs(Math.sin(rotY)) > .5 ? (screenW + .1) / 2 : .05, 0, y + screenH / 2);
  }

  // Living room (SW): sofa facing north toward TV mounted on divider wall z=0
  surface(box(-6.4, .008, 3.8, 5.4, .016, 5.2, rug), 0);
  registerRug(-6.4, 3.8, 5.4, 5.2, .016, 0);
  sofa(-6.4, 5.7, ivory, Math.PI, currentParent(), {
    tvId: 'living', seatPos: [-6.4, 1.50, 2.95], lookAt: [-6.4, 1.52, .30], standPos: [-6.4, 3.65],
  });
  buildTvSet('living', -6.4, 1.52, .30, 0, 2.02, 1.136);
  function mediaWall(x,z,angle){
    const g=new THREE.Group();currentParent().add(g);g.position.set(x,0,z);g.rotation.y=angle;
    for(let i=-19;i<=19;i++) trim(g,i%2?oak:walnut,i*.089,1.57,0,.069,2.83,.053);
    for(const side of [-1,1]) trim(g,warmLed,side*1.787,1.56,.012,.019,2.68,.033);
    const key=angle?'utilityMedia':'livingMedia';
    addObstacle(x+Math.sin(angle)*.35,z+Math.cos(angle)*.35,angle?.28:1.21,angle?1.21:.28,0,.71);
    surface(box(0,.671,.345,2.43,.031,.544,walnut,false,g));
    box(0,.108,.345,2.43,.053,.544,walnut,false,g);
    box(0,.39,.086,2.43,.52,.036,walnut,false,g);
    for(const k of [-1.5,-.5,.5,1.5])box(k*.786,.39,.35,.045,.55,.51,walnut,false,g);
    for(let i=-1;i<=1;i++){
      const tray=new THREE.Group();
      tray.position.set(i*.786,.39,.611);g.add(tray);
      const front=box(0,0,0,.734,.504,.035,oak,false,tray);
      const handle=box(0,.13,.039,.197,.022,.043,brass,false,tray);
      for(const m of [front,handle]){
        m.userData={key,shelf:i+2,name:'电视柜',floor:0};objects.push(m);
      }
      panelCollider(front);
      box(0,-.22,-.247,.706,.03,.46,walnut,false,tray);
      for(const side of [-1,1])box(side*.34,-.11,-.247,.026,.215,.46,walnut,false,tray);
      drawers.set(key+':'+(i+2),{key,drawer:tray,z:.611,width:.67,contentsY:-.20,contentsZ:-.24,
        floor:0,manual:true,clearance:.425});
    }
    box(0,.79,.34,1.48,.097,.119,espresso,false,g);
    for(const dx of [-.58,.58])roundPart(g,dark,dx,.79,.403,.04,.04,.009);
  }
  mediaWall(-6.4,.131,0);
  mediaWall(9.799,-4.2,-Math.PI/2);
  vase(-7.35, .68, .48);
  floorLamp(-8.9, 5.6);
  airConditioner(-6.4, 2.55, .24, 0);
  artwork(-6.36,8.29,Math.PI,currentParent(),1);

  // Utility room (NE): unobstructed cabinet on north wall; TV on east wall; sofa on west side
  surface(box(6.4, .008, -4.3, 5.2, .016, 4.6, runner), 0);
  registerRug(6.4, -4.3, 5.2, 4.6, .016, 0);
  furniture('utility', 3.0, olive, .55, 2.04, 4, oak, 0);
  buildTvSet('utility', 9.72, 1.58, -4.2, -Math.PI / 2, 1.98, 1.114);
  sofa(5.5, -4.2, blue, Math.PI / 2, currentParent(), {
    tvId: 'utility', seatPos: [7.15, 1.56, -4.2], lookAt: [9.72, 1.58, -4.2], standPos: [6.75, -4.2],
  });
  vase(9.52, .68, -5.05);
  const devices=appliances({scene,upper,box,objects,storage,brass,dark,ivory,walnut,vinylSystem,notify:files.notify,resume:resumeWalk,rise});
  const holdingRemote = () => storage.heldItem()?.item?.kind === 'remote';
  function hitTvScreen(clientX, clientY) {
    const candidates = seatedSeat ? [seatedSeat.tvId] : (holdingRemote() ? ['living', 'utility'] : []);
    if (!candidates.length) return null;
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2((clientX - rect.left) / rect.width * 2 - 1, 1 - (clientY - rect.top) / rect.height * 2);
    look.setFromCamera(document.pointerLockElement === canvas ? center : ndc, camera);
    let best = null;
    for (const tid of candidates) {
      const screen = tvSystem.getScreenMesh(tid);
      if (!screen) continue;
      const hits = look.intersectObject(screen, false);
      if (hits[0]?.uv && hits[0].distance <= 9.5 && (!best || hits[0].distance < best.dist)) {
        best = { tvId: tid, uv: hits[0].uv, dist: hits[0].distance };
      }
    }
    return best ? { tvId: best.tvId, uv: best.uv } : null;
  }
  function activeTvForRemote() {
    if (seatedSeat) return seatedSeat.tvId;
    const locked = document.pointerLockElement === canvas;
    look.setFromCamera(locked ? center : cursor, camera);
    let aimed = null;
    for (const tid of ['living', 'utility']) {
      const scr = tvSystem.getScreenMesh(tid);
      if (!scr) continue;
      const h = look.intersectObject(scr, false)[0];
      if (h?.uv && h.distance <= 9.5 && (!aimed || h.distance < aimed.dist)) aimed = { tvId: tid, dist: h.distance };
    }
    if (aimed) return aimed.tvId;
    const distTo = tid => {
      const scr = tvSystem.getScreenMesh(tid);
      if (!scr) return Infinity;
      const p = scr.getWorldPosition(new THREE.Vector3());
      return camera.position.distanceTo(p);
    };
    const pLiv = tvSystem.isPowered('living'), pUtil = tvSystem.isPowered('utility');
    if (pLiv && !pUtil) return 'living';
    if (pUtil && !pLiv) return 'utility';
    return distTo('utility') < distTo('living') ? 'utility' : 'living';
  }
  const tvHistory=document.getElementById('tv-history');
  let historyTarget=null;
  function canNavigateTv(){
    return holdingRemote()&&!studyFocused&&!vinylFocused&&!talking&&!storage.isReading()
      && !devices.ui.open && tvUrlIme.hidden && document.getElementById('panel').hidden;
  }
  function isWebTv(id){
    return id && tvSystem.isPowered(id) && tvSystem.getMode(id)==='browser';
  }
  function updateHistoryBar(aimed){
    let target=null;
    if(canNavigateTv()){
      // Keep the last screen selected as the pointer leaves it for the buttons.
      const id=seatedSeat?.tvId || aimed || (isWebTv(historyTarget)?historyTarget:activeTvForRemote());
      if(isWebTv(id))target=id;
    }
    if(target===historyTarget)return;
    historyTarget=target;
    tvHistory.hidden=!target;
    if(target)tvHistory.querySelector('span').textContent=target==='living'?'客厅电视':'家务间电视';
  }
  tvHistory.addEventListener('click',event=>{
    const button=event.target.closest('[data-nav]');
    if(!button||!canNavigateTv()||!isWebTv(historyTarget))return;
    tvSystem.sendNav(historyTarget,button.dataset.nav);
    canvas.focus({preventScroll:true});
  });
  const tvUrlIme=document.getElementById('tv-url-ime');
  const tvUrlImeInput=document.getElementById('tv-url-ime-input');
  let tvImeTarget=null;
  function openTvIme(tvId){
    if(!tvUrlIme||!tvUrlImeInput||!tvId)return;
    tvImeTarget=tvId;active.clear();document.exitPointerLock?.();
    tvUrlIme.hidden=false;tvUrlImeInput.focus();
  }
  function closeTvIme(){
    if(!tvUrlIme||tvUrlIme.hidden)return false;
    tvUrlIme.hidden=true;tvUrlImeInput?.blur();tvImeTarget=null;if(!seatedSeat)resumeWalk();return true;
  }
  if(tvUrlIme&&tvUrlImeInput){
    tvUrlIme.addEventListener('submit',e=>{
      e.preventDefault();
      const val=tvUrlImeInput.value.trim(),tid=tvImeTarget;
      closeTvIme();
      if(val&&tid)void tvSystem.navigate(tid,val);
    });
  }
  airConditioner(6.4, 2.55, -.24, Math.PI);
  plant(3.45, -7.85);

  // Kitchen (SE): pantry on south wall, stainless double-door fridge on east wall facing WEST (-X)
  furniture('pantry', 2.8, ivory, .86, .98, 3, oak, Math.PI);
  surface(box(furnishings.pantry.x, 1.09, furnishings.pantry.z, 2.88, .12, .94, stone), 0);
  box(6.6, 1.16, 7.75, .92, .02, .52, dark);
  for(const x of [6.39,6.81]) {
    for(const r of [.13,.145,.157]) lathe(scene,fridgeMetal,x,1.172,7.75,[[r,.001],[r-.005,.001]]);
    lathe(scene,brass,x,1.17,7.545,[[.026,0],[.025,.024],[0,.025]]);
  }
  lathe(scene,espresso,6.81,1.174,7.75,[[0,0],[.109,0],[.12,.012],[.131,.133],[.127,.137],[.12,.129],[.102,.01],[0,.01]]);
  lathe(scene,fridgeMetal,6.81,1.31,7.75,[[.134,0],[.13,.009],[.06,.033],[0,.033]]);
  roundPart(scene,walnut,6.81,1.355,7.75,.038,.022,.038);
  for(const dx of [-.15,.15])box(6.81+dx,1.28,7.75,.075,.024,.054,walnut);
  vase(5.15, 1.15, 7.75);
  for(let row=0;row<5;row++)for(let col=0;col<12;col++)
    trim(scene,(row+col)%4===0?ivory:ceramic,4.88+col*.24,1.23+row*.158,8.34,.236,.154,.035);
  for(let i=0;i<4;i++){
    const x=5.12+i*.72;
    const unit=new THREE.Group();
    unit.position.set(x,1.97,8.14);unit.rotation.y=Math.PI;scene.add(unit);
    box(0,.36,-.19,.71,.72,.03,blue,false,unit);
    for(const s of [-1,1]){
      box(s*.338,.36,0,.032,.72,.39,blue,false,unit);
      box(0,.36+s*.344,0,.649,.032,.39,blue,false,unit);
    }
    const lid=new THREE.Group();lid.position.set(0,.714,.207);unit.add(lid);
    const front=box(0,-.354,0,.703,.702,.032,blue,false,lid);
    const inset=box(0,-.354,.023,.62,.609,.021,teal,false,lid);
    const pull=box(0,-.582,.054,.21,.022,.05,brass,false,lid);
    for(const m of [front,inset,pull]){
      m.userData={key:'overhead',shelf:i+1,name:'厨房吊柜',floor:0};objects.push(m);
    }
    panelCollider(front);
    drawers.set('overhead:'+(i+1),{drawer:unit,key:'overhead',lid,width:.64,contentsY:.035,
      contentsZ:0,floor:0,manual:true,clearance:.63});
  }
  box(6.2,1.948,8.11,2.88,.039,.452,oak);
  box(6.2,1.921,8.05,2.7,.009,.044,warmLed);
  airConditioner(6.4, 2.55, .24, 0);

  function buildFridge() {
    const { name, x, z } = furnishings.fridge;
    const width = 1.28, height = 2.36, depth = .86, t = .055;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = -Math.PI / 2; // faces -X west into kitchen center
    scene.add(g);
    addObstacle(x, z, depth / 2, width / 2);

    box(0, height / 2, -depth / 2 + t / 2, width, height, t, fridgeMetal, false, g);
    box(-width / 2 + t / 2, height / 2, 0, t, height, depth, fridgeMetal, false, g);
    box(width / 2 - t / 2, height / 2, 0, t, height, depth, fridgeMetal, false, g);
    box(0, .04, 0, width, .08, depth, fridgeMetal, false, g);
    box(0, height - .03, 0, width, .06, depth, fridgeMetal, false, g);
    box(0, .92, -.02, width - t * 2, .05, depth - .06, fridgeInner, false, g);
    box(0, height / 2, -depth / 2 + t + .01, width - t * 2, height - .14, .02, fridgeInner, false, g);
    box(-width / 2 + t + .008, height / 2, -.01, .016, height - .14, depth - .08, fridgeInner, false, g);
    box(width / 2 - t - .008, height / 2, -.01, .016, height - .14, depth - .08, fridgeInner, false, g);
    box(0, 1.62, -.04, width - t * 2 - .04, .025, depth - .14, fridgeGlass, false, g);
    const led = new THREE.MeshStandardMaterial({ color: '#eefaff', emissive: '#cdeeff', emissiveIntensity: 1.8 });
    box(0, height - .075, .16, width * .55, .022, .07, led, false, g);

    const chillerTray = new THREE.Group();
    chillerTray.position.set(0, .945, -.04);
    g.add(chillerTray);
    const freezerTray = new THREE.Group();
    freezerTray.position.set(0, .08, -.04);
    g.add(freezerTray);

    for (const d of [
      { shelf: 1, yCenter: 1.63, h: 1.38, tray: chillerTray },
      { shelf: 2, yCenter: .47, h: .84, tray: freezerTray },
    ]) {
      const hinge = new THREE.Group();
      hinge.position.set(-width / 2 + .03, d.yCenter, depth / 2);
      g.add(hinge);
      const panel = box(width / 2 - .03, 0, .028, width - .02, d.h, .055, fridgeMetal, false, hinge);
      panelCollider(panel);
      panel.userData = { key: 'fridge', shelf: d.shelf, count: 2, name, floor: 0 };
      objects.push(panel);
      box(width - .18, 0, .075, .042, Math.min(.52, d.h * .6), .045, dark, false, hinge);
      drawers.set('fridge:' + d.shelf, {
        drawer: d.tray, key: 'fridge', width: width - .18, contentsY: .01,
        lid: hinge, fridgeDoor: true, count: 2,
      });
    }
  }
  buildFridge();

  // Storage room (NW): clear path to basement rectangular door; small work table in SW corner
  box(-7.8, .72, -1.6, 1.4, .10, .86, walnut, true);
  for (const lx of [-8.3, -7.3]) box(lx, .35, -1.6, .08, .70, .70, brass);
  chair(-7.8, -2.5, 0);
  plant(-9.0, -3.5);
  plant(0.15, 7.85);

  // Warm chandeliers on Ground Floor
  for (const [x, z, rName] of [[-6, 4.3, '客厅'], [-6, -4.3, '储藏室'], [6, -4.3, '家务间'], [6, 4.3, '厨房']]) {
    const ledMat = warmLed.clone();
    box(x, 2.83, z, .05, .63, .05, brass);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.43, .024, 8, 36), brass);
    ring.position.set(x, 2.54, z);
    ring.rotation.x = -Math.PI / 2;
    scene.add(ring);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      const px=x+Math.cos(a)*.42,pz=z+Math.sin(a)*.42;
      roundPart(scene,ledMat,px,2.581,pz,.062,.086,.062);
      lathe(scene,brass,px,2.49,pz,[[.02,0],[.049,.03],[.047,.053]]);
    }
    const light = new THREE.PointLight('#ffdd9e', 9, 7);
    light.position.set(x, 2.44, z);
    scene.add(light);
    registerRoomLight(rName, light, ledMat);
  }

  // --- UPPER FLOOR (floor = 1) ---
  buildFloor = 1;
  // Floor carved accurately around east corridor stair opening: x ∈ [1.0, 2.6], z ∈ [-3.25, 2.65]
  // Placed directly in `scene` so the 1F ceiling is always solid and hides 2F from below
  for (const [l, r, b, f] of [
    [-10.2, 1.0, -8.6, 8.6],
    [2.6, 10.2, -8.6, 8.6],
    [1.0, 2.6, -8.6, -3.25],
    [1.0, 2.6, 2.65, 8.6],
  ]) {
    const slab = box((l + r) / 2, rise - .07, (b + f) / 2, r - l, .14, f - b, ash, false, scene);
    slab.userData.acousticKind = 'slab';
    acousticWalls.push(slab);
    surface(slab, 1);
  }

  wall(0, -8.5, 20.3, .24);
  portal(-4.1,8.5,'主卫',1);
  wall(-10, 0, .24, 17.2);
  wall(10, 0, .24, 17.2);
  for (const x of [-2.70, 2.70]) {
    wall(x, -6.8, .17, 3.4);
    wall(x, 0, .17, 7.0);
    wall(x, 6.8, .17, 3.4);
  }
  wall(-6.35, 0, 7.3, .18);
  wall(6.35, 0, 7.3, .18);

  // Upper stair guardrails (open on north edge z = -3.25)
  box(1.0, .48, -.3, .06, .96, 5.9, railGlass);
  box(1.0, .98, -.3, .10, .06, 5.95, walnut);
  addObstacle(1.0, -.3, .06, 2.95, 1, .94);
  box(1.8, .48, 2.65, 1.6, .96, .06, railGlass);
  box(1.8, .98, 2.65, 1.65, .06, .10, walnut);
  addObstacle(1.8, 2.65, .80, .06, 1, .94);
  box(0, 3.21, 0, 20.1, .14, 17.1, cream);

  // Hinged doors & plaques for all 4 upper rooms
  addRoomDoor({ x: -2.70, z: 4.3, alongZ: true, width: 1.6, openDir: 1, label: '卧室' });
  addRoomDoor({ x: -2.70, z: -4.3, alongZ: true, width: 1.6, openDir: 1, label: '书房' });
  addRoomDoor({ x: 2.70, z: -4.3, alongZ: true, width: 1.6, openDir: -1, label: '展示厅' });
  addRoomDoor({ x: 2.70, z: 4.3, alongZ: true, width: 1.6, openDir: -1, label: '衣帽间' });

  // Study (NW): dense floor-to-top multi-bay open bookcase (tight upright spines!)
  for (const [x, first] of [[-7.6, 1], [-4.8, 3]]) {
    const z = -7.6;
    box(x, 1.24, z - .32, 2.68, 2.48, .07, walnut, true);
    for (const side of [-1, 1]) box(x + side * 1.32, 1.24, z, .075, 2.48, .66, walnut, true);
    box(x, 2.50, z, 2.72, .08, .70, brass);
    addObstacle(x, z, 2.72 / 2, .70 / 2);
    for (let n = 0; n < 2; n++) {
      const shelf = new THREE.Group();
      shelf.position.set(x, .58 + n * .92, z + .12);
      upper.add(shelf);
      box(0, -.04, -.12, 2.60, .08, .64, oak, false, shelf);
      bookcases.push({ drawer: shelf, key: 'study', layer: first + n, width: 2.54, contentsY: .005, tight: true });
    }
  }
  surface(box(-6.4, .72, -4.4, 2.2, .12, .96, walnut, true), 1);
  for (const lx of [-7.2, -5.6]) box(lx, .35, -4.4, .10, .70, .74, brass);
  chair(-6.4, -3.45, Math.PI);
  vase(-9.45, .831, -3.12);
  airConditioner(-9.82, 2.55, -4.3, Math.PI / 2);

  // Gallery (NE): 4-bay glass album & display cabinet flush to north wall
  furniture('gallery', 3.6, teal, .56, 2.36, 4, displayGlass, 0, true);
  sofa(3.54, -6.24, teal, Math.PI/2);
  floorLamp(3.42, -7.75);
  airConditioner(6.4, 2.55, -.24, Math.PI);

  // Bedroom (SW): bed positioned for clear doorway AND nightstand clearance
  furniture('night', 1.1, walnut, .53, .65, 2, oak, Math.PI);
  vase(furnishings.night.x, .69, furnishings.night.z);
  contact(upper,-6.7,5.6,4.28,4.55);
  box(-6.7,.081,5.58,2.31,.162,2.78,espresso);
  box(-6.7,.276,5.58,2.49,.26,2.96,walnut);
  box(-6.7,.417,5.58,2.54,.05,3.0,oak);
  for(const side of [-1,1]){
    box(-6.7+side*1.244,.283,5.58,.016,.17,2.82,oak);
    box(-6.7+side*1.252,.385,5.58,.012,.012,2.91,brass);
    for(const z of [4.23,6.94])box(-6.7+side*1.166,.082,z,.122,.164,.12,walnut);
  }
  box(-6.7,.385,4.095,2.494,.014,.016,brass);
  box(-6.7,.126,7.076,2.65,.252,.174,walnut);
  surface(box(-6.7,.53,5.6,2.5,.21,2.97,upholstery));
  addObstacle(-6.7,5.6,1.265,1.49,1,.635);
  addObstacle(-6.7,5.15,1.265,.995,1,.757);
  addObstacle(-6.7,7.075,1.33,.09,1,1.49);
  surface(box(-6.7,.683,5.15,2.53,.148,1.99,teal));
  box(-6.7,.757,5.98,2.54,.072,.325,upholstery);
  for(let i=0;i<9;i++){
    box(-7.884+i*.296,.87,7.075,.287,1.23,.18,upholstery);
    roundPart(upper,brass,-7.884+i*.296,1.123,6.98,.018,.018,.012);
  }
  for (const x of [-7.31,-6.10]) box(x,.752,6.58,.91,.225,.51,upholstery).rotation.x=.1;
  box(-6.7,.765,4.59,2.56,.066,.51,runner);
  for (const x of [-7.31, -6.10]) box(x, .72, 6.58, .8, .17, .50, cream);
  floorLamp(-9.35, 1.35);
  airConditioner(-9.82, 2.58, 3.8, Math.PI / 2);

  // Closet (SE)
  furniture('linen', 3.1, olive, .65, 1.94, 4, oak, Math.PI);
  plant(8.15, 0.95);

  for (const [x, z, rName] of [[-6, 4, '卧室'], [-6, -4, '书房'], [6, 4, '衣帽间'], [6, -4, '展示厅']]) {
    const ledMat = warmLed.clone();
    if (!(x === 6 && z === -4)) box(x, 2.74, z, .65, .091, .29, ledMat);
    const light = new THREE.PointLight('#ffe0aa', 8, 7.5);
    light.position.set(x, 2.6, z);
    upper.add(light);
    registerRoomLight(rName, light, ledMat);
  }

  // --- EXPANDED BASEMENT (floor = -1): Luxury Dark-Wood Library Lounge ---
  buildFloor = -1;
  // 16.5m x 12.3m: x ∈ [-9.5, 7.0], z ∈ [-8.5, 3.8], height = 3.6m (north wall aligned with 1F)
  surface(box(-1.25, -.12, -2.35, 16.5, .24, 12.3, marbleLight), -1);
  // Basement ceiling carved cleanly around the trapdoor opening: x ∈ [-8.65, -4.20], z ∈ [-8.05, -6.45]
  for (const [l, r, b, f] of [
    [-9.5, -8.65, -8.5, 3.8],
    [-4.20, 7.0, -8.5, 3.8],
    [-8.65, -4.20, -8.5, -8.05],
    [-8.65, -4.20, -6.45, 3.8],
  ]) box((l + r) / 2, 3.52, (b + f) / 2, r - l, .08, f - b, charcoal);
  wall(-1.25, -8.5, 16.5, .24, 3.6, espresso);
  wall(-1.25, 3.8, 16.5, .22, 3.6, espresso);
  wall(-9.5, -2.35, .22, 12.3, 3.6, espresso);
  wall(7.0, -2.35, .22, 12.3, 3.6, espresso);

  // Luxury LED-lit open interactive bookcases (NO doors, real folders & storage boxes sized by weight)
  const basementShelves = [];
  const cognac = material('#7c4a2b', .52);
  const bankerGreen = new THREE.MeshStandardMaterial({ color: '#1e6b43', emissive: '#0e3c24', emissiveIntensity: .65, roughness: .22 });
  const warmGlobe = new THREE.MeshStandardMaterial({ color: '#fff3cf', emissive: '#ffca7a', emissiveIntensity: 1.55, roughness: .25 });
  const amberCore = new THREE.MeshStandardMaterial({ color: '#ffdf9e', emissive: '#ffa940', emissiveIntensity: 1.25, roughness: .35 });

  // 7 distinct handcrafted library shelf ornaments (replaces repetitive white vases)
  function shelfDecor(variant, cx, sy, parent, cz = 0) {
    const v = ((variant % 7) + 7) % 7;
    if (v === 0) {
      // Brass armillary desk globe
      const base = new THREE.Mesh(new THREE.CylinderGeometry(.065, .085, .04, 16), walnut);
      base.position.set(cx, sy + .02, cz);
      parent.add(base);
      box(cx, sy + .09, cz, .02, .12, .02, brass, false, parent);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(.115, .01, 10, 24), brass);
      ring.position.set(cx, sy + .22, cz);
      ring.rotation.z = .38;
      parent.add(ring);
      const globe = new THREE.Mesh(new THREE.SphereGeometry(.092, 16, 12), blue);
      globe.position.set(cx, sy + .22, cz);
      parent.add(globe);
    } else if (v === 1) {
      // Vintage brass tabletop clock
      box(cx, sy + .025, 0, .18, .05, .10, walnut, false, parent);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(.095, .095, .07, 20), brass);
      body.rotation.x = Math.PI / 2;
      body.position.set(cx, sy + .14, 0);
      parent.add(body);
      const face = new THREE.Mesh(new THREE.CylinderGeometry(.076, .076, .074, 20), cream);
      face.rotation.x = Math.PI / 2;
      face.position.set(cx, sy + .14, 0);
      parent.add(face);
      box(cx, sy + .165, .04, .01, .048, .008, dark, false, parent);
      box(cx + .02, sy + .14, .04, .042, .01, .008, dark, false, parent);
    } else if (v === 2) {
      // Horizontal art book stack + brass sphere sculpture
      box(cx, sy + .022, 0, .30, .044, .22, charcoal, false, parent);
      box(cx - .015, sy + .064, .01, .26, .038, .20, terracotta, false, parent);
      box(cx + .01, sy + .100, -.005, .22, .034, .18, ivory, false, parent);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(.055, 16, 12), brass);
      orb.position.set(cx + .02, sy + .172, 0);
      parent.add(orb);
    } else if (v === 3) {
      // Leaning framed miniature artwork
      const frame = new THREE.Group();
      frame.position.set(cx, sy + .16, -.03);
      frame.rotation.x = -.16;
      parent.add(frame);
      box(0, 0, 0, .28, .32, .028, walnut, false, frame);
      box(0, 0, .016, .22, .26, .008, cream, false, frame);
      box(-.035, .03, .023, .075, .14, .005, terracotta, false, frame).rotation.z = -.18;
      box(.045, -.04, .024, .085, .085, .005, brass, false, frame);
    } else if (v === 4) {
      // Warm glowing amber lantern cube
      box(cx, sy + .015, 0, .16, .03, .16, espresso, false, parent);
      box(cx, sy + .11, 0, .11, .16, .11, amberCore, false, parent);
      for (const sx of [-.07, .07]) for (const sz of [-.07, .07]) {
        box(cx + sx, sy + .11, sz, .016, .19, .016, espresso, false, parent);
      }
      box(cx, sy + .21, 0, .17, .025, .17, espresso, false, parent);
    } else if (v === 5) {
      // Sculptural stoneware arch + brass ring centerpiece
      box(cx, sy + .018, 0, .28, .036, .12, espresso, false, parent);
      const arch = new THREE.Mesh(new THREE.TorusGeometry(.095, .026, 12, 24, Math.PI), ceramic);
      arch.position.set(cx, sy + .036, 0);
      parent.add(arch);
      const innerRing = new THREE.Mesh(new THREE.TorusGeometry(.048, .009, 10, 20), brass);
      innerRing.position.set(cx, sy + .095, .018);
      parent.add(innerRing);
    } else {
      // Collectible brass telescope on walnut plinth
      box(cx, sy + .02, 0, .24, .04, .12, walnut, false, parent);
      box(cx, sy + .11, 0, .022, .16, .022, brass, false, parent);
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(.022, .036, .28, 16), brass);
      tube.rotation.z = Math.PI / 2 - .28;
      tube.position.set(cx, sy + .20, 0);
      parent.add(tube);
    }
  }

  function luxBookcase(x, z, bays, rotY = 0, furnKey = 'archive', wallLabel = '') {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    basement.add(g);
    const bayW = 1.65, totalW = bays * bayW, h = 3.3, d = .44;
    let localSeq = 0;
    box(0, h / 2, -d / 2, totalW, h, .06, espresso, false, g);
    for (let i = 0; i <= bays; i++) box(-totalW / 2 + i * bayW, h / 2, 0, .06, h, d, espresso, false, g);
    if (wallLabel) plaque(wallLabel, 0, h + .14, .16, 0, g);
    for (let r = 0; r <= 5; r++) {
      const sy = .12 + r * .62;
      box(0, sy, 0, totalW, .05, d, espresso, false, g);
      if (r < 5) {
        box(0, sy + .57, -.12, totalW - .1, .025, .06, warmLed, false, g);
        for (let b = 0; b < bays; b++) {
          const cx = -totalW / 2 + (b + .5) * bayW;
          const pattern = (b * 3 + r * 2) % 8;
          if (pattern === 3) {
            // Varied handcrafted accent bays (~12.5% breathing space, ~87.5% real interactive files!)
            shelfDecor(b + r * 3, cx, sy + .025, g);
            continue;
          }
          const shelfGroup = new THREE.Group();
          shelfGroup.position.set(cx, sy + .025, .04);
          g.add(shelfGroup);
          const isCrateBay = (pattern === 2 || (r <= 1 && pattern === 5));
          const seq = localSeq++;
          const layer = (seq % 4) + 1;
          const slotIdx = Math.floor(seq / 4);
          const step = isCrateBay ? 3 : 6;
          const rawOffset = slotIdx * step;
          basementShelves.push({
            drawer: shelfGroup,
            key: furnKey,
            layer,
            page: Math.floor(rawOffset / 60),
            offset: rawOffset % 60,
            width: bayW - .12,
            contentsY: 0,
            contentsZ: .02,
            tight: !isCrateBay,
            mode: isCrateBay ? 'crates' : 'binders',
            palette: 'mono',
            floor: -1,
            openShelf: true,
            limit: isCrateBay ? 3 : 16,
          });
        }
      }
    }
    const rotated = Math.abs(Math.sin(rotY)) > .5;
    addObstacle(x, z, rotated ? d / 2 : totalW / 2, rotated ? totalW / 2 : d / 2);
  }
  // Each library wall maps to its own dedicated basement archive key (strictly east of stairwell on north wall)
  luxBookcase(-.4, -8.15, 4, 0, 'store', '北墙 · 冷备与游戏库');
  luxBookcase(6.65, -2.2, 6, -Math.PI / 2, 'sysvault', '东墙 · 系统与程序库');
  luxBookcase(-1.2, 3.45, 7, Math.PI, 'archive', '南墙 · 综合档案库');

  // Coffered walnut ceiling beams (avoid stairwell cutout at z < -6.45) + linear brass chandelier
  for (const bz of [-5.8, -2.8, .2, 2.6]) {
    box(-1.25, 3.46, bz, 16.2, .18, .22, walnut);
    box(-1.25, 3.36, bz, 12.0, .02, .04, warmLed);
  }
  const chand = new THREE.Group();
  chand.position.set(-1.2, 2.95, -2.2);
  basement.add(chand);
  for (const rx of [-.9, .9]) box(rx, .30, 0, .025, .60, .025, brass, false, chand);
  box(0, 0, 0, 2.5, .04, .06, brass, false, chand);
  for (const gx of [-1.0, -.35, .35, 1.0]) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(.095, 14, 10), warmGlobe);
    bulb.position.set(gx, -.09, 0);
    chand.add(bulb);
  }

  // West wall architectural slats, walnut vinyl credenza sideboard & large triptych art
  for (let sz = -5.3; sz <= -3.3; sz += .22) box(-9.36, 1.75, sz, .05, 3.4, .09, walnut);
  for (let sz = .15; sz <= 2.15; sz += .22) box(-9.36, 1.75, sz, .05, 3.4, .09, walnut);
  const sideboard = new THREE.Group();
  sideboard.position.set(-8.92, 0, 1.15);
  basement.add(sideboard);
  sideboard.rotation.y=Math.PI/2;
  surface(box(0,.775,0,2.1,.05,.58,walnut,false,sideboard));
  box(0,.11,0,2.1,.06,.58,walnut,false,sideboard);
  box(0,.445,-.267,2.1,.61,.036,walnut,false,sideboard);
  for(const x of [-1.025,0,1.025])box(x,.445,0,.045,.61,.575,walnut,false,sideboard);
  for(const shelf of [1,2]){
    const drawer=new THREE.Group();
    drawer.position.set(shelf===1?-.51:.51,.445,.29);
    sideboard.add(drawer);
    const face=box(0,0,0,.985,.60,.04,espresso,false,drawer);
    const pull=box(0,0,.043,.22,.036,.053,brass,false,drawer);
    for(const m of [face,pull]){
      m.userData={key:'sideboard',shelf,count:4,name:'唱片柜',floor:-1};
      objects.push(m);
    }
    panelCollider(face);
    box(0,-.265,-.24,.95,.038,.46,walnut,false,drawer);
    for(const x of [-.46,.46]) box(x,-.14,-.24,.03,.23,.45,walnut,false,drawer);
    drawers.set('sideboard:'+shelf,{drawer,key:'sideboard',floor:-1,z:.29,count:4,
      tight:true,mode:'binders',width:.90,contentsY:-.243,contentsZ:-.22});
  }
  for (const lx of [-.22, .22]) for (const lz of [-.92, .92]) box(lz, .04, lx, .04, .08, .04, brass, false, sideboard);
  addObstacle(-8.92, 1.15, .30, 1.05,-1,.80);
  // Interactive vintage vinyl record player + 3D Hi-Fi mini touchscreen + wooden record crate
  const ttBase = box(-8.92, .84, .96, .42, .07, .50, espresso);
  const ttDeck = box(-8.92, .878, .96, .38, .012, .46, walnut);
  turntablePlatter = new THREE.Group();
  turntablePlatter.position.set(-8.92, .886, .93);
  basement.add(turntablePlatter);
  const platterMetal = new THREE.Mesh(new THREE.CylinderGeometry(.178, .182, .008, 32), brass);
  const vinyl = new THREE.Mesh(new THREE.CylinderGeometry(.17, .17, .010, 32),
    new THREE.MeshStandardMaterial({ color: '#141518', roughness: .22, metalness: .35 }));
  vinyl.position.y = .005;
  const grooveRing = new THREE.Mesh(new THREE.TorusGeometry(.125, .002, 6, 36),
    new THREE.MeshStandardMaterial({ color: '#2b2e33', roughness: .3, metalness: .5 }));
  grooveRing.rotation.x = Math.PI / 2;
  grooveRing.position.y = .0105;
  const turntableLabelMat = terracotta.clone();
  const vinylLbl = new THREE.Mesh(new THREE.CylinderGeometry(.052, .052, .012, 20), turntableLabelMat);
  vinylLbl.position.y = .0055;
  const lblStripe = box(.024, .013, 0, .022, .003, .010, cream, false, turntablePlatter);
  const spindle = new THREE.Mesh(new THREE.CylinderGeometry(.007, .007, .024, 12), brass);
  spindle.position.y = .014;
  turntablePlatter.add(platterMetal, vinyl, grooveRing, vinylLbl, spindle);
  tonearmPivot = new THREE.Group();
  tonearmPivot.position.set(-8.79, .902, 1.14);
  basement.add(tonearmPivot);
  const armBase = new THREE.Mesh(new THREE.CylinderGeometry(.024, .028, .026, 16), brass);
  const armTube = box(0, .012, -.105, .012, .010, .22, brass, false, tonearmPivot);
  const headshell = box(0, .008, -.21, .026, .016, .036, dark, false, tonearmPivot);
  tonearmPivot.add(armBase, armTube, headshell);
  turntableLedMat = new THREE.MeshStandardMaterial({ color: '#c04438', emissive: '#601812', emissiveIntensity: .7 });
  const ttLed = new THREE.Mesh(new THREE.BoxGeometry(.016, .010, .024), turntableLedMat);
  ttLed.position.set(-8.74, .882, .76);
  basement.add(ttLed);
  vinylConsole = createVinylConsole({
    parent: basement,
    materials: { walnut, espresso, brass, cream, dark },
    anisotropy: renderer.capabilities.getMaxAnisotropy?.() || 4,
    turntableLocalPos: new THREE.Vector3(-8.92, .90, .93),
    turntableLabelMat,
    onCommand: cmd => {
      if (cmd === 'qr_login') void vinylSystem.startQrLogin('vinyl');
      else if (cmd === 'qr_refresh') void vinylSystem.startQrLogin('vinyl', true);
      else if (cmd === 'qr_sync') void vinylSystem.syncBrowserLogin();
      else if (cmd === 'qr_close') vinylSystem.closeQrLogin();
      else vinylSystem.sendControl(cmd, 'vinyl');
    },
    onOpenSearch: () => vinylSystem.openIme('vinyl'),
    onPickSong: idx => vinylSystem.pickSongAt(idx, 'vinyl'),
    onExit: () => leaveVinylStation(),
    onFlipSound: () => soundEngine.playEffect('impact_paper', turntableWorldPos, { intensity: 0.75 }),
  });
  vinylSystem.attachConsole(vinylConsole, 'vinyl');
  const vinylMeta = { key: 'vinyl_player', name: '黑胶唱机与点歌台', floor: -1 };
  for (const m of [ttBase, ttDeck, platterMetal, vinyl, vinylLbl, armBase, armTube, headshell, ...vinylConsole.interactiveMeshes]) {
    m.userData = { ...m.userData, ...vinylMeta };
    objects.push(m);
  }
  // Warm shaded table lamp on sideboard (south end clear of mini screen)
  const sbLampBase = new THREE.Mesh(new THREE.CylinderGeometry(.08, .10, .24, 16), brass);
  sbLampBase.position.set(-8.92, .92, 2.02);
  basement.add(sbLampBase);
  const sbShade = new THREE.Mesh(new THREE.CylinderGeometry(.13, .19, .24, 18), cream);
  sbShade.position.set(-8.92, 1.14, 2.02);
  basement.add(sbShade);
  // Modern triptych gallery art above west sideboard
  for (const [oz, ac] of [[-.68, terracotta], [0, brass], [.68, blue]]) {
    box(-9.34, 1.92, 1.15 + oz, .05, .86, .58, walnut);
    box(-9.31, 1.92, 1.15 + oz, .02, .76, .48, cream);
    box(-9.29, 1.92 + (oz ? -.06 : .04), 1.15 + oz, .015, .42, .24, ac);
  }

  // Bordered lounge rug + L-shaped dark charcoal sofa with walnut plinth & throw blanket
  surface(box(-1.2, .006, -2.2, 6.4, .012, 5.0, brass), -1);
  surface(box(-1.2, .009, -2.2, 6.08, .014, 4.68, charcoal), -1);
  registerRug(-1.2, -2.2, 6.4, 5.0, .016, -1);
  // L-shaped sofa
  box(-1.4, .06, -1.2, 3.44, .12, 1.09, walnut);
  box(-1.4, .32, -1.2, 3.4, .44, 1.05, charcoal, true);
  box(-1.4, .72, -.78, 3.4, .48, .22, charcoal,true);
  box(-2.6, .06, -2.6, 1.09, .12, 2.04, walnut);
  box(-2.6, .32, -2.6, 1.05, .44, 2.0, charcoal, true);
  box(-3.0, .72, -2.6, .22, .48, 2.0, charcoal,true);
  // Accent pillows & folded terracotta throw blanket
  box(-2.2, .68, -1.0, .48, .38, .18, brass);
  box(-1.2, .68, -1.0, .48, .38, .18, ceramic);
  box(-.3, .68, -1.0, .48, .38, .18, terracotta);
  box(-2.6, .58, -3.32, 1.02, .08, .42, terracotta);
  // Nested round black/gold coffee tables
  const ct1 = new THREE.Mesh(new THREE.CylinderGeometry(.68, .68, .05, 28), dark);
  ct1.position.set(-.6, .42, -2.8);
  basement.add(ct1);
  const ct1Base = new THREE.Mesh(new THREE.CylinderGeometry(.32, .38, .40, 20), brass);
  ct1Base.position.set(-.6, .20, -2.8);
  basement.add(ct1Base);
  addObstacle(-.6,-2.8,.68,.68,-1,.445).radius=.68;
  surface(ct1);
  // Coffee table tray, 2 espresso cups, open hardcover art book, and warm mini candle lantern (NO vase!)
  const tray1 = new THREE.Mesh(new THREE.CylinderGeometry(.26, .24, .025, 24), brass);
  tray1.position.set(-.52, .457, -2.72);
  basement.add(tray1);
  for (const [cx, cz] of [[-.60, -2.66], [-.44, -2.78]]) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(.04, .032, .07, 14), ceramic);
    cup.position.set(cx, .50, cz);
    basement.add(cup);
  }
  box(-.84, .465, -2.92, .30, .04, .22, ivory);
  box(-.84, .49, -2.92, .26, .016, .18, terracotta);
  box(-.48, .51, -2.96, .07, .10, .07, amberCore);

  const ct2 = new THREE.Mesh(new THREE.CylinderGeometry(.42, .42, .04, 24), marbleLight);
  ct2.position.set(-1.55, .52, -2.95);
  basement.add(ct2);
  addObstacle(-1.55,-2.95,.42,.42,-1,.545).radius=.42;
  surface(ct2);

  // Sculpted walnut & cognac-leather lounge armchair angled toward coffee table
  const armChair = new THREE.Group();
  armChair.position.set(1.05, 0, -2.85);
  armChair.rotation.y = -2.15;
  basement.add(armChair);
  box(0, .28, 0, .78, .12, .74, cognac, false, armChair);
  box(0, .56, -.30, .78, .48, .14, cognac, false, armChair);
  for (const ax of [-.38, .38]) {
    box(ax, .44, 0, .08, .08, .72, walnut, false, armChair);
    box(ax, .22, -.28, .06, .44, .06, walnut, false, armChair);
    box(ax, .22, .28, .06, .44, .06, walnut, false, armChair);
  }
  addObstacle(1.05,-2.85,.42,.42,-1,.54);

  // Tall arched brass floor lamp beside sofa
  const flBase = new THREE.Mesh(new THREE.CylinderGeometry(.18, .21, .06, 18), marbleLight);
  flBase.position.set(-3.45, .03, -.85);
  basement.add(flBase);
  box(-3.45, 1.05, -.85, .035, 2.02, .035, brass);
  const flArm = box(-3.08, 2.04, -1.05, .03, .03, .88, brass);
  flArm.rotation.y = -.78;
  const flGlobe = new THREE.Mesh(new THREE.SphereGeometry(.14, 18, 12), warmGlobe);
  flGlobe.position.set(-2.78, 1.90, -1.32);
  basement.add(flGlobe);
  addObstacle(-3.45, -.85, .22, .22);

  // East-center Archive Reading & Inspection Table Island (placeable surface!)
  surface(box(3.65, .74, -1.6, .88, .08, 1.96, walnut, true), -1);
  for (const lx of [3.30, 4.00]) for (const lz of [-2.42, -.78]) {
    box(lx, .36, lz, .07, .72, .07, espresso);
    box(lx, .06, lz, .078, .12, .078, brass);
  }
  // Two upholstered library chairs facing east toward reading table
  for (const cz of [-2.05, -1.15]) {
    const ch = new THREE.Group();
    ch.position.set(2.85, 0, cz);
    ch.rotation.y = Math.PI / 2;
    basement.add(ch);
    box(0, .44, 0, .48, .08, .48, cognac, false, ch);
    box(0, .74, -.21, .48, .54, .06, cognac, false, ch);
    for (const lx of [-.20, .20]) for (const lz of [-.20, .20]) box(lx, .21, lz, .05, .42, .05, espresso, false, ch);
    addObstacle(2.85, cz, .28, .28);
  }
  // Reading table props: green-glass banker's lamp, desk globe, leather ledgers, brass pen tray
  box(3.65, .80, -2.15, .18, .04, .14, brass);
  box(3.65, .96, -2.15, .024, .30, .024, brass);
  const bShade = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, .24, 14, 1, false, 0, Math.PI), bankerGreen);
  bShade.rotation.z = Math.PI / 2;
  bShade.rotation.x = Math.PI / 2;
  bShade.position.set(3.65, 1.09, -2.10);
  basement.add(bShade);
  shelfDecor(0, 3.72, .78, basement, -.84);
  // Leather-bound ledgers & pen tray
  box(3.65, .805, -1.25, .28, .05, .36, espresso);
  box(3.63, .85, -1.27, .25, .04, .32, terracotta);
  box(3.55, .79, -1.68, .10, .02, .24, brass);
  box(3.55, .805, -1.68, .014, .014, .18, dark).rotation.y = .15;

  // Two corner indoor plants in square espresso & brass planters (no vases)
  for (const [px, pz] of [[-8.75, 3.05], [5.75, 2.75]]) {
    plant(px,pz,basement);
  }

  // Balanced warm layered basement lighting
  for (const [lx, ly, lz, intensity, dist] of [
    [-1.2, 2.65, -2.2, 13, 12],
    [3.65, 2.35, -1.6, 10, 9.5],
    [-7.6, 2.30, 1.0,  8,  8.5],
    [1.2,  3.10, -6.2, 9,  9.5],
  ]) {
    const l = new THREE.PointLight('#ffe0b0', intensity, dist);
    l.position.set(lx, ly, lz);
    basement.add(l);
    registerRoomLight('地下室', l, null);
  }

  // Tightly grouped storage bins ('store') on southwest side of basement
  bins = makeBins(basement, drawers, objects);
  for (const bin of bins) {
    surface(bin.innerFloor, -1);
    surface(bin.lidTop, -1);
  }

  // Complete armored basement safe box with heavy base, feet, interior shelf, lighting, bolts & vault wheel
  const safeX = furnishings.safe.x, safeZ = furnishings.safe.z;
  // 4 steel corner feet + solid thick bottom plate + brass base trim + terracotta interior floor liner
  for (const fx of [-.56, .56]) for (const fz of [-.30, .30]) {
    box(safeX + fx, .04, safeZ + fz, .16, .08, .16, dark);
  }
  box(safeX, .095, safeZ, 1.42, .03, .90, brass);
  box(safeX, .15, safeZ, 1.38, .14, .86, dark, true);
  box(safeX, .235, safeZ, 1.16, .03, .68, terracotta);
  // Armored back, side walls, top slab & brass front/top trim rails
  box(safeX, .84, safeZ - .37, 1.38, 1.24, .12, dark, true);
  for (const sign of [-1, 1]) {
    box(safeX + sign * .635, .84, safeZ, .11, 1.24, .86, dark, true);
    box(safeX + sign * .635, .82, safeZ + .435, .04, 1.32, .02, brass);
  }
  box(safeX, 1.44, safeZ, 1.40, .12, .88, dark);
  box(safeX, 1.50, safeZ, 1.44, .035, .92, brass);
  box(safeX, 1.43, safeZ + .435, 1.36, .04, .02, brass);
  box(safeX, .19, safeZ + .435, 1.36, .04, .02, brass);
  // Seal full footprint from north wall past front vault door & wheel so zero items clip into safe
  addObstacle(safeX, -7.80, .78, .54, -1, 1.60);
  plaque('保险箱', safeX, 1.76, safeZ - .36, 0);
  // Interior walnut shelf + brass lip + warm LED strip + bottom vault props
  box(safeX, .78, safeZ + .02, 1.16, .045, .64, walnut);
  box(safeX, .78, safeZ + .345, 1.16, .035, .02, brass);
  box(safeX, 1.365, safeZ + .12, .90, .02, .04, warmLed);
  box(safeX - .26, .32, safeZ - .04, .42, .14, .30, walnut);
  box(safeX - .26, .32, safeZ + .115, .06, .03, .015, brass);
  box(safeX + .22, .28, safeZ - .02, .16, .06, .08, brass);
  box(safeX + .40, .28, safeZ + .06, .16, .06, .08, brass);
  // Heavy hinged vault door with brass border, barrel hinges, locking bolts, 3-spoke wheel & keypad
  const safeHinge = new THREE.Group();
  safeHinge.position.set(safeX - .58, .80, safeZ + .43);
  basement.add(safeHinge);
  const safeDoor = box(.58, 0, 0, 1.16, 1.16, .11, dark, false, safeHinge);
  safeDoor.userData = { key: 'safe', shelf: 1, count: 1, floor: -1, container: true };
  panelCollider(safeDoor);
  objects.push(safeDoor);
  box(.58, .50, .06, 1.06, .03, .015, brass, false, safeHinge);
  box(.58, -.50, .06, 1.06, .03, .015, brass, false, safeHinge);
  box(.065, 0, .06, .03, 1.03, .015, brass, false, safeHinge);
  box(1.095, 0, .06, .03, 1.03, .015, brass, false, safeHinge);
  for (const hy of [-.36, .36]) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(.028, .028, .16, 12), brass);
    barrel.position.set(0, hy, .055);
    safeHinge.add(barrel);
  }
  for (const by of [-.34, 0, .34]) {
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(.024, .024, .11, 12), brass);
    bolt.rotation.z = Math.PI / 2;
    bolt.position.set(1.18, by, 0);
    safeHinge.add(bolt);
  }
  // 3-spoke brass vault wheel handle
  const wheelGroup = new THREE.Group();
  wheelGroup.position.set(.64, -.06, .095);
  safeHinge.add(wheelGroup);
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(.14, .018, 10, 24), brass);
  wheelGroup.add(wheelRim);
  const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(.036, .036, .06, 14), brass);
  wheelHub.rotation.x = Math.PI / 2;
  wheelHub.position.z = -.015;
  wheelGroup.add(wheelHub);
  for (let i = 0; i < 3; i++) {
    const spoke = box(0, 0, 0, .022, .27, .018, brass, false, wheelGroup);
    spoke.rotation.z = i * (Math.PI / 3);
  }
  // Dark keypad + 3x3 ivory button matrix
  box(.82, .28, .07, .34, .20, .05, espresso, false, safeHinge);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    box(.74 + c * .08, .22 + r * .06, .10, .038, .034, .014, ivory, false, safeHinge);
  }
  const safeTray = new THREE.Group();
  safeTray.position.set(safeX, .805, safeZ - .08);
  basement.add(safeTray);
  drawers.set('safe:1', { drawer: safeTray, key: 'safe', width: 1.06, contentsY: 0, contentsZ: -.04, tight: true, lid: safeHinge, count: 1 });
  for (const [mat, parts] of details) {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(),mat,parts.length);
    parts.forEach(({parent,x,y,z,w,h,d},i)=>{
      parent.updateWorldMatrix(true,false);
      mesh.setMatrixAt(i,new THREE.Matrix4().makeScale(w,h,d).setPosition(x,y,z).premultiply(parent.matrixWorld));
    });
    scene.add(mesh);
  }
  details.clear();
  scene.updateMatrixWorld(true);
  buildFloor = 0;
  const extension=decorate({scene,upper,box,wall,material,oak,walnut,brass,ivory,teal,dark,stone,cream,displayGlass,warmLed,runner,upholstery,terracotta,roundPart,surface,panelCollider,addObstacle,objects,storage,drawers,prints,chair,plant,floorLamp,airConditioner,artwork,files,loadSlot,level:l=>buildFloor=l,registerMirror:m=>mirrorManager.add(m),registerRug});
  if(extension.studyScreen){
    studyConsole=createStudyConsole({
      screenMesh:extension.studyScreen,
      vinylSystem,
      anisotropy:renderer.capabilities.getMaxAnisotropy?.()||4,
      onOpenSearch:()=>vinylSystem.openIme('study'),
      onExit:()=>leaveStudyStation(),
    });
    vinylSystem.attachConsole(studyConsole, 'study');
  }

  // --- BUTLER NPC ---
  const butler = new THREE.Group();
  scene.add(butler);
  contact(butler,0,0,.81,.59,.042);
  const torso = box(0, .99, 0, .36, .53, .26, teal, false, butler);
  torso.userData = { key: 'butler', name: '问管家', floor: 0 };
  objects.push(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.153, 36, 24), ivory);
  head.position.y = 1.36;
  head.userData = torso.userData;
  butler.add(head);
  objects.push(head);
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-.24, 1.21, 0);
  butler.add(leftArmPivot);
  const leftElbowPivot = new THREE.Group();
  leftElbowPivot.position.set(0, -.222, 0);
  leftArmPivot.add(leftElbowPivot);
  const leftHandSocket = new THREE.Group();
  leftHandSocket.position.set(-.02, -.248, .03);
  leftElbowPivot.add(leftHandSocket);
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(.24, 1.21, 0);
  butler.add(rightArmPivot);
  const rightElbowPivot = new THREE.Group();
  rightElbowPivot.position.set(0, -.222, 0);
  rightArmPivot.add(rightElbowPivot);
  const rightHandSocket = new THREE.Group();
  rightHandSocket.position.set(.02, -.248, .03);
  rightElbowPivot.add(rightHandSocket);
  const butlerCrateMount = new THREE.Group();
  butlerCrateMount.position.set(0, .95, .36);
  butler.add(butlerCrateMount);
  box(0, 1.10, .141, .018, .22, .022, brass, false, butler);
  const enamel=material('#163b40',.24,.35);
  function roundPart(parent,mat,x,y,z,a,b,c) {
    const part=new THREE.Mesh(new THREE.SphereGeometry(1,24,16),mat);
    part.scale.set(a,b,c); part.position.set(x,y,z);parent.add(part);return part;
  }
  roundPart(head,enamel,0,.068,-.013,.163,.108,.163);
  roundPart(head,brass,0,.04,.015,.164,.014,.173);
  roundPart(head,dark,0,-.009,.104,.137,.079,.063);
  for(const s of [-1,1]) {
    roundPart(head,brass,s*.153,0,0,.022,.052,.051);
    const arm=s<0?leftArmPivot:rightArmPivot;
    const elbow=s<0?leftElbowPivot:rightElbowPivot;
    roundPart(arm,enamel,0,0,0,.072,.074,.078);
    box(0,-.176,0,.118,.037,.128,brass,false,elbow);
    roundPart(elbow,ivory,0,-.228,0,.06,.073,.064);
    box(s*.078,1.15,.14,.062,.212,.025,enamel,false,butler).rotation.z=-s*.42;
    roundPart(butler,brass,s*.04,1.19,.17,.046,.029,.018);
  }
  for(const h of [.8,.86,.92]) roundPart(butler,brass,0,h,.136,.014,.014,.009);
  box(0,.754,0,.372,.034,.268,enamel,false,butler);
  for(const elbow of [leftElbowPivot,rightElbowPivot]){
    lathe(elbow,brass,0,-.138,0,[[.071,0],[.071,.02]]);
  }
  lathe(butler,brass,0,1.232,0,[[.128,0],[.128,.025],[.106,.04]]);
  dress({butler,head,arms:[leftArmPivot,rightArmPivot],elbows:[leftElbowPivot,rightElbowPivot],box,roundPart,dark,brass,teal,ivory,warmLed});
  const butlerFace = createButlerFace(head);
  const pose=skeleton(butler,box,roundPart,dark,brass);
  butler.position.set(-1.1, 0, 4.3);
  butler.traverse(object => { object.castShadow = false; });

  // 3D Cloud Speech Bubble above butler's head
  const bubbleCanvas = document.createElement('canvas');
  bubbleCanvas.width = 768;
  bubbleCanvas.height = 320;
  const bubbleCtx = bubbleCanvas.getContext('2d');
  const bubbleTex = new THREE.CanvasTexture(bubbleCanvas);
  bubbleTex.colorSpace = THREE.SRGBColorSpace;
  const bubbleMat = new THREE.SpriteMaterial({ map: bubbleTex, transparent: true, depthTest: false });
  const speechBubble = new THREE.Sprite(bubbleMat);
  speechBubble.position.set(0, 1.94, 0);
  speechBubble.scale.set(2.05, .86, 1);
  speechBubble.renderOrder = 60;
  speechBubble.visible = false;
  butler.add(speechBubble);

  let bubbleUntil = 0;
  let bubbleStart = 0;
  let thinkingTimer = null;
  let thinkingDots = 0;
  let butlerThinking = false;
  let butlerGesture = null; // { type, startAt, endAt }

  function stopThinkingAnim() {
    if (thinkingTimer) {
      clearInterval(thinkingTimer);
      thinkingTimer = null;
    }
  }

  function setThinking(active) {
    butlerThinking = !!active;
    if (!butlerThinking) {
      stopThinkingAnim();
      if (butlerGesture?.type === 'think') butlerGesture = null;
    }
  }

  function hideButlerBubble() {
    setThinking(false);
    speechBubble.visible = false;
    bubbleUntil = 0;
  }

  function drawCloudBubble(text) {
    const ctx = bubbleCtx, W = 768, H = 320;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.shadowColor = 'rgba(20, 14, 8, 0.35)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#fffbf0';
    ctx.strokeStyle = '#b6925c';
    ctx.lineWidth = 6;

    // Fluffy cloud body
    ctx.beginPath();
    ctx.arc(170, 152, 74, Math.PI * .5, Math.PI * 1.5);
    ctx.arc(255, 92, 66, Math.PI * .95, Math.PI * 1.9);
    ctx.arc(384, 72, 76, Math.PI * 1.05, Math.PI * 1.95);
    ctx.arc(515, 92, 66, Math.PI * 1.1, Math.PI * .05);
    ctx.arc(598, 152, 74, Math.PI * 1.5, Math.PI * .5);
    ctx.quadraticCurveTo(598, 232, 510, 232);
    ctx.lineTo(255, 232);
    ctx.quadraticCurveTo(170, 232, 170, 226);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Two little cloud tail puffs pointing to butler
    ctx.beginPath(); ctx.arc(364, 262, 16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(384, 294, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();

    // Wrap text cleanly inside the cloud
    const raw = String(text || '').trim();
    const lines = [];
    let line = '';
    ctx.font = 'bold 30px system-ui';
    for (const ch of raw) {
      if (ch === '\n') { lines.push(line); line = ''; continue; }
      const test = line + ch;
      if (ctx.measureText(test).width > 470 && line) {
        lines.push(line);
        line = ch;
        if (lines.length >= 4) break;
      } else line = test;
    }
    if (line && lines.length < 4) lines.push(line);
    if (lines.length === 4 && raw.length > lines.join('').length) lines[3] = lines[3].slice(0, -1) + '…';

    ctx.fillStyle = '#332418';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lineH = 40;
    const startY = 148 - ((lines.length - 1) * lineH) / 2;
    lines.forEach((l, i) => ctx.fillText(l, 384, startY + i * lineH));
    bubbleTex.needsUpdate = true;
  }

  function butlerSay(text, { duration = 5600, gesture = '', thinking = false } = {}) {
    stopThinkingAnim();
    const now = performance.now();
    if (thinking) {
      butlerThinking = true;
      thinkingDots = 1;
      drawCloudBubble('思考中.');
      thinkingTimer = setInterval(() => {
        thinkingDots = (thinkingDots % 3) + 1;
        drawCloudBubble('思考中' + '.'.repeat(thinkingDots));
      }, 420);
    } else {
      butlerThinking = false;
      drawCloudBubble(text);
    }
    speechBubble.visible = true;
    bubbleMat.opacity = 1;
    bubbleStart = now;
    bubbleUntil = now + duration;
    if (gesture) butlerGesture = { type: gesture, startAt: now, endAt: now + Math.min(duration, thinking ? duration : 2600) };
  }

  const look = new THREE.Raycaster();
  const center = new THREE.Vector2();
  const cursor = new THREE.Vector2();
  let highlightedRoot = null;
  let highlightedMeshes = [];

  function clearHighlight() {
    for (const mesh of highlightedMeshes) {
      if (mesh.userData._origMat) {
        mesh.material = mesh.userData._origMat;
      }
    }
    highlightedMeshes = [];
    highlightedRoot = null;
  }

  function resolveHighlightRoot(hit) {
    if (!hit) return null;
    if (hit.storage) return hit.storage.group;
    if (hit.key === 'butler') return butler;
    if (hit.key === 'door' && hit.door) return hit.door.hinge;
    if (hit.key === 'trapdoor') return trapRoot;
    if (hit.key === 'seat') return hit.mesh || null;
    if (hit.key === 'vinyl_player') return hit.mesh === vinylConsole?.screenMesh ? vinylConsole.screenMesh : (turntablePlatter || hit.mesh || null);
    const p = hit.mesh?.parent;
    if (p && p !== scene && p !== upper && p !== basement) return p;
    return hit.mesh || null;
  }

  function setHighlight(hit) {
    const root = resolveHighlightRoot(hit);
    if (root === highlightedRoot) return;
    clearHighlight();
    if (!root) return;
    highlightedRoot = root;
    root.traverse(child => {
      if (!child.isMesh || !child.material || Array.isArray(child.material) || !child.material.emissive) return;
      if (!child.userData._origMat) child.userData._origMat = child.material;
      if (!child.userData._hlMat) {
        const clone = child.userData._origMat.clone();
        clone.emissive.set('#d89f48');
        clone.emissiveIntensity = .42;
        child.userData._hlMat = clone;
      }
      child.material = child.userData._hlMat;
      highlightedMeshes.push(child);
    });
  }

  let cursorOverHouse = false;
  const active = new Set();
  let hovered;
  let room = '';
  let positionLabel = '';
  let target;
  const openDrawers = new Set();
  extension.start(openDrawers);
  const carry=manualBins({bins,basement,scene,storage,openDrawers,camera,files,loadSlot});
  const simulateFloor=floorMotion({looseDecor,bins,obstacles,storage,opened:openDrawers,notify:files.notify,rugHeightUnderBox});
  const beforeWalk=new THREE.Vector3();
  const pendingLoads = [];
  const isGalleryOpen = () => [...openDrawers].some(d => d.key === 'gallery');
  function closeFurnitureDrawers(key) {
    for (const d of [...openDrawers]) if (!key || d.key === key) openDrawers.delete(d);
    for (let i = pendingLoads.length - 1; i >= 0; i--) if (!key || pendingLoads[i].key === key) pendingLoads.splice(i, 1);
  }
  let talking = false;
  let last = performance.now();
  let groundY = 0;
  let jumpOffset = 0;
  let jumpVel = 0;
  let crouchBlend = 0;
  window.addEventListener('blur', () => active.clear());

  function setDoorOpen(doorObj, open, autoCloseDelay = 0) {
    const previous = {...doorObj.obstacle};
    const wasOpen = doorObj.open;
    doorObj.open = open;
    doorObj.obstacle.active = true;
    if (open) {
      if (doorObj.alongZ) {
        doorObj.obstacle.x = doorObj.hx + doorObj.openDir * (doorObj.doorW / 2);
        doorObj.obstacle.z = doorObj.hz;
        doorObj.obstacle.a = doorObj.doorW / 2 + .08;
        doorObj.obstacle.b = .06 + .08;
      } else {
        doorObj.obstacle.x = doorObj.hx;
        doorObj.obstacle.z = doorObj.hz - doorObj.openDir * (doorObj.doorW / 2);
        doorObj.obstacle.a = .06 + .08;
        doorObj.obstacle.b = doorObj.doorW / 2 + .08;
      }
    } else {
      doorObj.obstacle.x = doorObj.x;
      doorObj.obstacle.z = doorObj.z;
      doorObj.obstacle.a = (doorObj.alongZ ? .08 : doorObj.width / 2) + .21;
      doorObj.obstacle.b = (doorObj.alongZ ? doorObj.width / 2 : .08) + .21;
    }
    const ob = doorObj.obstacle;
    if (floor === doorObj.floor) {
      const dx = camera.position.x - ob.x;
      const dz = camera.position.z - ob.z;
      if (Math.abs(dx) < ob.a && Math.abs(dz) < ob.b) {
        Object.assign(ob, previous);
        doorObj.open = wasOpen;
        if (wasOpen) doorObj.autoCloseAt = performance.now()+900;
        return;
      }
    }
    if (!open && butlerFloor === doorObj.floor && Math.hypot(butler.position.x - doorObj.x, butler.position.z - doorObj.z) < 1.65) {
      Object.assign(ob, previous);
      doorObj.open = wasOpen;
      if (wasOpen) doorObj.autoCloseAt = performance.now() + 1400;
      return;
    }
    if (wasOpen !== open) {
      const dBaseY = doorObj.floor < 0 ? -bmDepth : (doorObj.floor || 0) * rise;
      soundEngine.playEffect(open ? 'door_open' : 'door_close', new THREE.Vector3(doorObj.x, dBaseY + 1.1, doorObj.z), { intensity: 1.0, ignoreOccluders: [doorObj.doorPanel] });
    }
    doorObj.doorPanel.userData.name = (open ? '关上' : '打开') + doorObj.label + '门';
    doorObj.autoCloseAt = open && autoCloseDelay > 0 ? performance.now() + autoCloseDelay : 0;
  }

  function drawerSfxKind(key, drawer, opening) {
    if (key === 'fridge') return opening ? 'fridge_open' : 'fridge_close';
    if (key === 'safe') return opening ? 'safe_open' : 'safe_close';
    if (key === 'gallery') return opening ? 'gallery_open' : 'gallery_close';
    if (key === 'overhead' || drawer.lid) return opening ? 'bin_open' : 'bin_close';
    return opening ? 'drawer_open' : 'drawer_close';
  }

  function openDrawer(key, shelf, forceOpen = false) {
    const drawer = drawers.get(key + ':' + shelf);
    if (!drawer || drawer.motion) return;
    if(drawer.bin){
      if(!drawer.detached){
        if(forceOpen){
          drawer.shell.parent?.updateWorldMatrix?.(true,false);
          drawer.shell.updateWorldMatrix?.(true,false);
          const p=drawer.shell.getWorldPosition(new THREE.Vector3());
          const targetParent=drawer.floor<0?basement:scene;
          targetParent.add(drawer.lid);
          const baseY=drawer.floor<0?-bmDepth:drawer.floor*rise;
          drawer.lid.position.set(Math.min(6.1,Math.max(-8.7,p.x+.95)),baseY+.036,Math.min(3.0,p.z));
          drawer.lid.rotation.set(0,drawer.shell.rotation.y,0);
          if(drawer.cap){drawer.cap.state='placed';drawer.cap.floor=drawer.floor;drawer.cap.onFloor=true;}
          drawer.detached=true;
          openDrawers.add(drawer);
          soundEngine.playEffect('bin_open',p,{intensity:.9});
          loadSlot(drawer,'store',drawer.layer,4,'binders');
        }else drawer.body.use();
      }
      return;
    }
    const alreadyOpen = openDrawers.has(drawer);
    if (alreadyOpen && !forceOpen) {
      openDrawers.delete(drawer);
      for (let i = pendingLoads.length - 1; i >= 0; i--) if (pendingLoads[i].drawer === drawer) pendingLoads.splice(i, 1);
      drawer.drawer.updateWorldMatrix(true, false);
      const dwPos = drawer.drawer.getWorldPosition(new THREE.Vector3());
      soundEngine.playEffect(drawerSfxKind(key, drawer, false), dwPos, { intensity: 0.95 });
      return;
    }
    openDrawers.add(drawer);
    if (!alreadyOpen) {
      drawer.drawer.updateWorldMatrix(true, false);
      const dwPos = drawer.drawer.getWorldPosition(new THREE.Vector3());
      soundEngine.playEffect(drawerSfxKind(key, drawer, true), dwPos, { intensity: 0.95 });
    }
    if(drawer.manual)return;
    if (!pendingLoads.some(p => p.drawer === drawer)) {
      pendingLoads.push({ drawer, key, shelf, count: drawer.count ?? 4, time: performance.now() + 260 });
    }
  }

  function receivingSlot(point){
    const activeItem=storage.heldItem();
    if(activeItem?.item?.heavy||activeItem?.item?.lid||activeItem?.item?.cloth)return;
    const ray=new THREE.Raycaster();
    ray.setFromCamera(point,camera);
    const slots=new Set([...openDrawers,...bookcases,...basementShelves]);
    if(isGalleryOpen())for(const d of drawers.values())if(d.key==='gallery')slots.add(d);
    let best, distance=3.7;
    for(const d of slots){
      if(d===storage.heldItem()?.slot||d.body===storage.heldItem())continue;
      if((d.floor??(d.key==='study'?1:0))!==floor || d.motion)continue;
      const z=d.contentsZ??(d.tight?-.02:-.22), y=d.contentsY??0;
      const h=d.clearance??(d.key==='fridge'?.65:.44);
      const bounds=new THREE.Box3(new THREE.Vector3(-d.width/2,y-.045,z-.19),
        new THREE.Vector3(d.width/2,y+h,z+.205));
      d.drawer.updateWorldMatrix(true,false);
      const localRay=ray.ray.clone().applyMatrix4(d.drawer.matrixWorld.clone().invert());
      const hit=localRay.intersectBox(bounds,new THREE.Vector3());
      if(!hit)continue;
      const dist=d.drawer.localToWorld(hit).distanceTo(camera.position);
      if(dist<distance){distance=dist;best=d}
    }
    return best;
  }

  let camGlide = null;
  function startCamGlide(toPos, toRotX, toRotY, dur = 0.32, onDone = null) {
    const fromRotY = camera.rotation.y;
    const dyaw = ((toRotY - fromRotY + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    camGlide = {
      fromPos: camera.position.clone(),
      toPos: toPos.clone(),
      fromRotX: camera.rotation.x,
      toRotX,
      fromRotY,
      toRotY: fromRotY + dyaw,
      t: 0,
      dur: Math.max(0.08, dur),
      onDone,
    };
  }

  function sitAtTv(seat) {
    if (!seat?.tvId) return;
    document.exitPointerLock?.();
    resetLook();
    preSeatPos = { x: camera.position.x, z: camera.position.z, rotX: camera.rotation.x, rotY: camera.rotation.y, floor, groundY };
    seatedSeat = seat;
    const dx = seat.lookAt[0] - seat.seatPos[0];
    const dy = seat.lookAt[1] - seat.seatPos[1];
    const dz = seat.lookAt[2] - seat.seatPos[2];
    const toRotY = Math.atan2(-dx, -dz);
    const toRotX = Math.atan2(dy, Math.hypot(dx, dz));
    seatTargetFov = 31;
    const reticle = document.getElementById('reticle');
    if (reticle) reticle.hidden = true;
    startCamGlide(new THREE.Vector3(seat.seatPos[0], seat.seatPos[1], seat.seatPos[2]), toRotX, toRotY, 0.35, () => {
      floor = 0;
      groundY = 0;
      jumpOffset = 0;
      jumpVel = 0;
    });
    files.notify('Esc / 空格起身 · 持任意遥控器可操作电视');
  }

  function standUpFromTv() {
    if (!seatedSeat) return;
    const seat = seatedSeat;
    seatedSeat = null;
    seatTargetFov = 70;
    const reticle = document.getElementById('reticle');
    if (reticle) reticle.hidden = false;
    const sx = seat.standPos?.[0] ?? preSeatPos?.x ?? camera.position.x;
    const sz = seat.standPos?.[1] ?? preSeatPos?.z ?? camera.position.z;
    const toRotX = preSeatPos?.rotX ?? 0;
    const toRotY = preSeatPos?.rotY ?? camera.rotation.y;
    preSeatPos = null;
    startCamGlide(new THREE.Vector3(sx, 1.68, sz), toRotX, toRotY, 0.28, () => {
      floor = 0;
      groundY = 0;
      jumpOffset = 0;
      jumpVel = 0;
    });
  }

  function tvScreenUv(clientX, clientY) {
    return hitTvScreen(clientX, clientY)?.uv || null;
  }

  function focusStudyStation() {
    if (!studyConsole) return;
    document.exitPointerLock?.();
    resetLook();
    preStudyPos = { x: camera.position.x, z: camera.position.z, y: camera.position.y, rotX: camera.rotation.x, rotY: camera.rotation.y };
    studyFocused = true;
    seatTargetFov = 42;
    const reticle = document.getElementById('reticle');
    if (reticle) reticle.hidden = true;
    startCamGlide(new THREE.Vector3(-6.47, rise + 1.16, -3.45), -.01, 0, 0.30, () => {
      floor = 1; groundY = rise; jumpOffset = 0; jumpVel = 0;
    });
    files.notify('已切近书房电脑：可搜索、每日推荐、我喜欢或扫码登录网易云 VIP，按 Esc 离开。');
  }

  function leaveStudyStation() {
    if (!studyFocused) return;
    vinylSystem.closeIme();
    studyConsole?.clearHover?.();
    studyFocused = false;
    seatTargetFov = 70;
    const reticle = document.getElementById('reticle');
    if (reticle) reticle.hidden = false;
    const tgt = new THREE.Vector3(preStudyPos?.x ?? -6.47, rise + 1.68, preStudyPos?.z ?? -3.2);
    const rx = preStudyPos?.rotX ?? 0, ry = preStudyPos?.rotY ?? 0;
    preStudyPos = null;
    startCamGlide(tgt, rx, ry, 0.26, () => {
      floor = 1; groundY = rise; jumpOffset = 0; jumpVel = 0;
    });
  }

  function focusVinylStation() {
    document.exitPointerLock?.();
    resetLook();
    preVinylPos = { x: camera.position.x, z: camera.position.z, y: camera.position.y, rotX: camera.rotation.x, rotY: camera.rotation.y };
    vinylFocused = true;
    seatTargetFov = 44;
    const reticle = document.getElementById('reticle');
    if (reticle) reticle.hidden = true;
    startCamGlide(new THREE.Vector3(-7.68, -bmDepth + 1.42, 1.02), -.31, Math.PI / 2, 0.32, () => {
      floor = -1;
      groundY = -bmDepth;
      jumpOffset = 0;
      jumpVel = 0;
    });
    files.notify('已切近唱片台：直接点击 3D 小屏幕或木箱里的唱片选歌，按 Esc 离开。');
  }

  function leaveVinylStation() {
    if (!vinylFocused) return;
    vinylSystem.closeIme();
    vinylConsole?.clearHover?.();
    vinylFocused = false;
    seatTargetFov = 70;
    const reticle = document.getElementById('reticle');
    if (reticle) reticle.hidden = false;
    const target = new THREE.Vector3(preVinylPos?.x ?? -7.5, -bmDepth + 1.68, preVinylPos?.z ?? 1.02);
    const toRotX = preVinylPos?.rotX ?? camera.rotation.x;
    const toRotY = preVinylPos?.rotY ?? camera.rotation.y;
    preVinylPos = null;
    startCamGlide(target, toRotX, toRotY, 0.28, () => {
      floor = -1;
      groundY = -bmDepth;
      jumpOffset = 0;
      jumpVel = 0;
    });
  }

  function interact(hit) {
    if (hit?.key === 'butler' && butlerTask?.phase === 'fetch_confirm_offer') {
      resolveButlerOffer(true);
      return;
    }
    if(hit?.storage?.bin){hit.storage.use();return}
    if(devices.slots[hit.key]&&['audio','video','photo'].includes(storage.heldItem()?.item.kind)){
      if(!devices.load(hit.key,storage.heldItem()))files.notify('请检查设备与介质是否匹配，或先取下旧介质');
      return;
    }
    if (hit.storage) void storage.openItem(hit.storage);
    else if (hit.key === 'seat') sitAtTv(hit);
    else if (hit.key === 'projector') devices.interact('projector', storage.heldItem());
    else if (hit.key === 'study_monitor') {
      const held = storage.heldItem();
      if (held?.item?.kind === 'audio') devices.interact('stereo', held);
      else focusStudyStation();
    }
    else if(hit.key==='tv'){
      if(!holdingRemote())return files.notify('请先拿起任意一个遥控器');
      void tvSystem.power(hit.tvId,!tvSystem.isPowered(hit.tvId));
    } else if (hit.key === 'vinyl_player') {
      const held = storage.heldItem();
      if (held?.item?.kind === 'audio') vinylSystem.playLocalAudio(held.item);
      else focusVinylStation();
    } else if (hit.key === 'trapdoor') setTrapOpen(!trapOpen);
    else if (hit.key === 'door' && hit.door) setDoorOpen(hit.door, !hit.door.open);
    else if (hit.shelf) openDrawer(hit.key, hit.shelf);
    else onInteract(hit.key);
  }

  function hitsPanel(x,z,lvl,from) {
    return panels.some(({level,bounds:b})=>{
      const feet=from ? groundY+jumpOffset : lvl<0?-bmDepth:lvl*rise;
      if (lvl!==level || b.min.y > feet+1.8 || b.max.y<=feet+.012) return false;
      const overlap=(a,c)=>Math.min(a-b.min.x,b.max.x-a,c-b.min.z,b.max.z-c);
      return overlap(x,z)>-.2 && (!from || overlap(x,z)>overlap(from.x,from.z));
    });
  }
  function overlapsFoot(o,x,z,r=.20){
    const dx=Math.abs(x-o.x), dz=Math.abs(z-o.z);
    return o.radius ? Math.hypot(dx,dz)<o.radius+r :
      Math.hypot(Math.max(0,dx-o.a+.21),Math.max(0,dz-o.b+.21))<r;
  }
  function landingHeight(){
    const {x,z}=camera.position, base=floor<0?-bmDepth:floor*rise;
    const feet=groundY+jumpOffset;
    let top=groundY;
    for(const o of obstacles){
      const h=base+o.yMax;
      if(o.active && o.floor===floor && h>top && h<=feet+.015 && overlapsFoot(o,x,z,.15))top=h;
    }
    for(const {bounds:b,level} of panels)if(level===floor && b.max.y<=feet+.015 &&
      x>=b.min.x-.13&&x<=b.max.x+.13&&z>=b.min.z-.13&&z<=b.max.z+.13) top=Math.max(top,b.max.y);
    const _tmpBinPos = new THREE.Vector3();
    for(const bin of bins){
      if(bin.floor===floor&&bin.body?.state==='placed'&&!bin.body?.physics){
        bin.shell.updateWorldMatrix?.(true,false);
        const p=bin.shell.getWorldPosition(_tmpBinPos),a=bin.shell.rotation.y,dx=x-p.x,dz=z-p.z;
        const h=p.y+(bin.detached?.54:.597);
        if(h<=feet+.015 && Math.abs(dx*Math.cos(a)-dz*Math.sin(a))<.53 &&
          Math.abs(dz*Math.cos(a)+dx*Math.sin(a))<.44)top=Math.max(top,h);
      }
      if(bin.detached&&bin.cap?.state==='placed'&&!bin.cap?.physics&&bin.cap.floor===floor){
        bin.lid.updateWorldMatrix?.(true,false);
        const lp=bin.lid.getWorldPosition(_tmpBinPos),la=bin.lid.rotation.y,ldx=x-lp.x,ldz=z-lp.z;
        const lh=lp.y+.04;
        if(lh<=feet+.015 && Math.abs(ldx*Math.cos(la)-ldz*Math.sin(la))<.48 &&
          Math.abs(ldz*Math.cos(la)+ldx*Math.sin(la))<.39)top=Math.max(top,lh);
      }
    }
    return top-groundY;
  }
  function move(x,z) {
    const dx=x-camera.position.x, dz=z-camera.position.z;
    const n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.045));
    for(let i=0;i<n;i++) advance(camera.position.x+dx/n,camera.position.z+dz/n);
  }
  const st1 = stairways[0];
  const bmPit = stairways[1];
  const st1Y = pz => {
    const t = THREE.MathUtils.clamp((pz - st1.startPos) / (st1.endPos - st1.startPos), 0, 1);
    return THREE.MathUtils.lerp(st1.startY, st1.endY, t);
  };
  const pitStairY = px => {
    const t = THREE.MathUtils.clamp((px - bmPit.startPos) / (bmPit.endPos - bmPit.startPos), 0, 1);
    return THREE.MathUtils.lerp(bmPit.startY, bmPit.endY, t);
  };
  function deriveFloor(feetY) {
    if (feetY >= rise * 0.52) return 1;
    if (feetY < -bmDepth * 0.5) return -1;
    return 0;
  }
  function floorSurfaceY(x, z, feetY, stepUp = 0.25) {
    const limit = feetY + stepUp;
    let best = -Infinity;
    const inSt1 = x >= st1.minX && x <= st1.maxX && z >= st1.minZ && z <= st1.maxZ;
    const inBmHole = x > -6.85 && x <= -4.20 && z >= -8.05 && z <= -6.45;
    const inBmPit = x >= bmPit.minX && x <= bmPit.maxX && z >= bmPit.minZ && z <= bmPit.maxZ;
    if (x >= -9.25 && x <= 6.75 && z >= -8.18 && z <= 3.55 && -bmDepth <= limit) best = Math.max(best, -bmDepth);
    if (!(inBmHole && trapOpen) && 0 <= limit) best = Math.max(best, 0);
    if (!inSt1 && rise <= limit) best = Math.max(best, rise);
    if (inSt1) {
      const sy = st1Y(z);
      if (sy <= limit) best = Math.max(best, sy);
    }
    if (inBmPit && (feetY < -0.05 || trapOpen)) {
      const py = pitStairY(x);
      if (py <= limit) best = Math.max(best, py);
    }
    if (!Number.isFinite(best)) return feetY < -0.5 ? -bmDepth : 0;
    return best;
  }

  function advance(x, z) {
    const prevFeetY = groundY + jumpOffset;
    const curFootY = prevFeetY;
    const inSt1Now = camera.position.x >= st1.minX && camera.position.x <= st1.maxX &&
      camera.position.z >= st1.minZ && camera.position.z <= st1.maxZ;
    const inPitNow = camera.position.x >= bmPit.minX && camera.position.x <= bmPit.maxX &&
      camera.position.z >= bmPit.minZ && camera.position.z <= bmPit.maxZ;
    const onPitStairNow = inPitNow && (floor < 0 || trapOpen) &&
      Math.abs(groundY - pitStairY(camera.position.x)) < .85;
    const valid = (a, b) => {
      if (floor < 0 ? a < -9.25 || a > 6.75 || b < -8.18 || b > 3.55
                    : Math.abs(a)>9.7 || (floor===1 ? b< -8.2 || b>12.3 || b>8.5&&(a< -9.5||a> -3.15) : b>21.6 || b< -13.15)) return false;
      if (hitsPanel(a,b,floor,camera.position)) return false;
      const inSt1Next = a >= st1.minX && a <= st1.maxX && b >= st1.minZ && b <= st1.maxZ;
      const inPitNext = a >= bmPit.minX && a <= bmPit.maxX && b >= bmPit.minZ && b <= bmPit.maxZ;
      const inBmHoleNow = camera.position.x > -6.85 && camera.position.x <= -4.20 && camera.position.z >= -8.05 && camera.position.z <= -6.45;
      const inBmHoleNext = a > -6.85 && a <= -4.20 && b >= -8.05 && b <= -6.45;
      // 2F floor-slab rim guard: keep falling/stair-walking body inside stairwell shaft while straddling slab
      if (prevFeetY < rise - 0.18 && prevFeetY + 1.80 > rise - 0.14 && inSt1Now && !inSt1Next) return false;
      // 1F floor-slab rim guard: keep descending body inside open east hatch while straddling 1F slab
      if (prevFeetY < -0.18 && prevFeetY + 1.80 > -0.24 && inBmHoleNow && !inBmHoleNext) return false;
      // Directional height-continuity entry guard on 1F<->2F staircase (blocks walking into stair underside from below, allows jumping down from 2F)
      if (floor >= 0) {
        if (!inSt1Now && inSt1Next && st1Y(b) - prevFeetY > .70) return false;
      }
      // Open basement hatch: physical 0.77m upright glass leaves (vaultable with Space!), open west skylight edge (no invisible wall!)
      if (trapOpen && prevFeetY >= -0.18) {
        const crossingSouthLeaf = ((camera.position.z > -6.45 && b <= -6.45) || (camera.position.z <= -6.45 && b > -6.45)) && a > -6.85 && a <= -4.20;
        if (crossingSouthLeaf && prevFeetY < 0.75) return false;
        if (onPitStairNow && b < -7.95 && b < camera.position.z && prevFeetY < 0.75) return false;
      }
      // Basement underside guard (blocks walking up through solid stair underside from basement floor)
      if (prevFeetY < -0.18) {
        const below = prevFeetY <= -bmDepth + 0.25;
        const clearance = pitStairY(Math.max(-8.6, a - .20)) + bmDepth - .34;
        const underFlight = below && clearance >= 1.82;
        const delta = pitStairY(a) - prevFeetY;
        if (!underFlight && inPitNext && (!inPitNow || below) && delta > 0.30) return false;
        if (onPitStairNow && b < -7.95 && b < camera.position.z) return false;
      }
      {
        const _tmpBinPos = new THREE.Vector3();
        for (const bin of bins) {
          if(bin.floor!==floor||bin.body?.state!=='placed'||bin.body?.physics)continue;
          bin.shell.updateWorldMatrix?.(true,false);
          const p = bin.shell.getWorldPosition(_tmpBinPos), yaw = bin.shell.rotation.y;
          const cos = Math.cos(yaw), sin = Math.sin(yaw);
          const binH = bin.detached ? 0.50 : 0.58;
          if (curFootY >= p.y + binH - 0.02) continue;
          const hx = 0.44, hz = 0.34, r = 0.19;
          const dx = a - p.x, dz = b - p.z;
          const lx = dx * cos - dz * sin, lz = dx * sin + dz * cos;
          const distNext = Math.hypot(Math.max(0, Math.abs(lx) - hx), Math.max(0, Math.abs(lz) - hz));
          if (distNext < r) {
            const cdx = camera.position.x - p.x, cdz = camera.position.z - p.z;
            const clx = cdx * cos - cdz * sin, clz = cdx * sin + cdz * cos;
            const distCur = Math.hypot(Math.max(0, Math.abs(clx) - hx), Math.max(0, Math.abs(clz) - hz));
            if (distCur < r && distNext > distCur) continue;
            return false;
          }
        }
      }
      return obstacles.every(ob => {
        if (!ob.active || ob.floor !== floor) return true;
        if (!overlapsFoot(ob,a,b) || (floor<0?-bmDepth:floor*rise)+ob.yMax<=curFootY+.015) return true;
        // Allow escaping outward if player is already inside an obstacle (e.g. swept by a door)
        const px = camera.position.x, pz = camera.position.z;
        if (Math.abs(px - ob.x) <= ob.a && Math.abs(pz - ob.z) <= ob.b) {
          const curDist = Math.max(Math.abs(px - ob.x) / ob.a, Math.abs(pz - ob.z) / ob.b);
          const nextDist = Math.max(Math.abs(a - ob.x) / ob.a, Math.abs(b - ob.z) / ob.b);
          return nextDist >= curDist;
        }
        return false;
      });
    };
    if (valid(x, camera.position.z)) camera.position.x = x;
    if (valid(camera.position.x, z)) camera.position.z = z;

    // Continuous height-based elevation (never snaps vertically or flips floor mid-air!)
    const px = camera.position.x, pz = camera.position.z;
    const inBmPitAfter = px >= bmPit.minX && px <= bmPit.maxX && pz >= bmPit.minZ && pz <= bmPit.maxZ;
    if (inBmPitAfter && prevFeetY < -0.05 && !trapOpen) {
      const tBm = THREE.MathUtils.clamp((px - bmPit.startPos) / (bmPit.endPos - bmPit.startPos), 0, 1);
      if (tBm < .75) setTrapOpen(true);
    }
    const stepUp = jumpOffset > 0.05 ? 0.04 : 0.25;
    const newGroundY = floorSurfaceY(px, pz, prevFeetY, stepUp);
    if (jumpOffset > 0.001 || prevFeetY - newGroundY > 0.06) {
      jumpOffset = Math.max(0, prevFeetY - newGroundY);
    }
    groundY = newGroundY;
    floor = deriveFloor(groundY + jumpOffset);
    camera.position.y = 1.68 + groundY + jumpOffset;
  }

  const aimRay=new THREE.Raycaster(undefined,undefined,0,5);
  let cachedObjCount = -1;
  const objectsByFloor = { [-1]: [], 0: [], 1: [] };
  function getFloorObjects(lvl) {
    if (objects.length !== cachedObjCount) {
      cachedObjCount = objects.length;
      objectsByFloor[-1].length = 0;
      objectsByFloor[0].length = 0;
      objectsByFloor[1].length = 0;
      for (let i = 0; i < objects.length; i++) {
        const obj = objects[i];
        const key = obj.userData.key;
        if (key === 'trapdoor') {
          objectsByFloor[0].push(obj);
          objectsByFloor[-1].push(obj);
        } else if (obj.userData.floor === undefined) {
          objectsByFloor[-1].push(obj);
          objectsByFloor[0].push(obj);
          objectsByFloor[1].push(obj);
        } else {
          const bucket = objectsByFloor[obj.userData.floor];
          if (bucket) bucket.push(obj);
        }
      }
    }
    return objectsByFloor[lvl] || objects;
  }
  function aim(nearest) {
    aimRay.setFromCamera(nearest || center, camera);
    const shelves = new Set(openDrawers);
    if (isGalleryOpen()) for (const item of drawers.values()) if (item.key === 'gallery') shelves.add(item);
    const storageHit = aimRay.intersectObjects(storage.targets(shelves), false)
      .find(hit => hit.distance < 5 && (hit.object.userData.floor ?? floor) === floor);
    if (storageHit) return { ...storageHit.object.userData, mesh: storageHit.object };
    const hit = aimRay.intersectObjects(getFloorObjects(floor), false)
      .find(hit => hit.distance < 5 && (hit.object.userData.key === 'trapdoor' ? floor <= 0 : (hit.object.userData.floor ?? floor) === floor));
    if (hit) return { ...hit.object.userData, mesh: hit.object };
  }

  function focusButler() {
    if (document.pointerLockElement === canvas || storage.isReading()) return;
    resetLook();
    if (butlerFloor !== floor) return;
    const dx = camera.position.x - butler.position.x;
    const dz = camera.position.z - butler.position.z;
    camera.rotation.y = Math.atan2(dx, dz);
    const dist = Math.max(.8, Math.hypot(dx, dz));
    const bubbleY = butler.position.y + 1.88;
    camera.rotation.x = THREE.MathUtils.clamp(Math.atan2(bubbleY - camera.position.y, dist), -.25, .45);
  }

  let dragActive = false;
  let lookX=0, lookY=0, lockedAt=0;
  function resetLook(){
    cancelCharge();
    lookX=lookY=0;
    dragActive=false;
    active.clear();
  }
  function queueLook(x,y){
    if (!Number.isFinite(x+y) || Math.max(Math.abs(x),Math.abs(y))>260) return;
    lookX+=x; lookY+=y;
  }
  function updateLook(dt){
    const limit=Math.min(.24,Math.max(.035,dt*5));
    const scale=Math.min(.00135,limit/Math.max(1,Math.hypot(lookX,lookY)));
    camera.rotation.y-=lookX*scale;
    camera.rotation.x=THREE.MathUtils.clamp(camera.rotation.x-lookY*scale,-1.36,1.36);
    lookX=lookY=0;
  }
  window.addEventListener('blur',resetLook);
  window.addEventListener('pointercancel',resetLook);
  document.addEventListener('visibilitychange',resetLook);
  let dragMoved = 0;
  let dragLastX = 0;
  let dragLastY = 0;
  canvas.addEventListener('contextmenu', event => {
    const hit = hitTvScreen(event.clientX, event.clientY);
    if (hit && canNavigateTv() && isWebTv(hit.tvId)) {
      event.preventDefault();
      tvSystem.sendNav(hit.tvId, 'back');
    }
  });
  canvas.addEventListener('pointerdown', event => {
    const hit = hitTvScreen(event.clientX, event.clientY);
    if (hit) {
      if(event.button!==0)return;
      if (!tvSystem.isPowered(hit.tvId)) void tvSystem.power(hit.tvId, true);
      tvSystem.handleScreenPointer(hit.tvId, hit.uv, 'down', { button: event.button });
      return;
    }
    if (seatedSeat) return;
    if (vinylFocused || studyFocused) return;
    if (document.pointerLockElement === canvas) return;
    dragActive = true;
    dragMoved = 0;
    dragLastX = event.clientX;
    dragLastY = event.clientY;
  });
  window.addEventListener('pointerup', event => {
    if(event.button!==0||event.target?.closest?.('#tv-history'))return;
    const hit = hitTvScreen(event.clientX, event.clientY);
    if (hit) tvSystem.handleScreenPointer(hit.tvId, hit.uv, 'up', { button: event.button });
    dragActive = false;
  });
  canvas.addEventListener('wheel', event => {
    if (studyFocused && studyConsole) {
      const rect = canvas.getBoundingClientRect();
      const at = new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
      look.setFromCamera(at, camera);
      const hit = look.intersectObject(studyConsole.screenMesh, false)[0];
      if (hit?.uv) { event.preventDefault(); studyConsole.handlePointer(hit.uv, 'wheel', event.deltaY); }
      return;
    }
    if (vinylFocused && vinylConsole) {
      const rect = canvas.getBoundingClientRect();
      const at = new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
      look.setFromCamera(at, camera);
      if (vinylConsole.handlePointer(look, 'wheel', event.deltaY)) event.preventDefault();
      return;
    }
    const hit = hitTvScreen(event.clientX, event.clientY);
    if (hit) {
      event.preventDefault();
      tvSystem.handleScreenPointer(hit.tvId, hit.uv, 'wheel', { deltaX: event.deltaX, deltaY: event.deltaY });
    }
  }, { passive: false });
  canvas.addEventListener('pointermove', event => {
    const rect = canvas.getBoundingClientRect();
    cursor.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    cursorOverHouse = true;
    const tvHit = hitTvScreen(event.clientX, event.clientY);
    if (tvHit) {
      tvSystem.handleScreenPointer(tvHit.tvId, tvHit.uv, 'move');
      tvSystem.setCursorVisible(tvHit.tvId === 'living' ? 'utility' : 'living', false);
      if (seatedSeat) return;
    } else if (holdingRemote()) {
      tvSystem.setCursorVisible('living', false);
      tvSystem.setCursorVisible('utility', false);
    }
    if (seatedSeat) return;
    if (studyFocused && studyConsole) {
      look.setFromCamera(cursor, camera);
      const hit = look.intersectObject(studyConsole.screenMesh, false)[0];
      studyConsole.handlePointer(hit?.uv || null, 'move');
      return;
    }
    if (vinylFocused && vinylConsole) {
      look.setFromCamera(cursor, camera);
      vinylConsole.handlePointer(look, 'move');
      return;
    }
    if (dragActive && document.pointerLockElement !== canvas) {
      const mx = event.clientX - dragLastX;
      const my = event.clientY - dragLastY;
      dragLastX = event.clientX;
      dragLastY = event.clientY;
      dragMoved += Math.hypot(mx, my);
      if (dragMoved>5) queueLook(mx,my);
    }
    if (storage.isAlbumOpen()) storage.handleAlbumPointer(cursor, false);
  });
  canvas.addEventListener('pointerleave', () => {
    cursorOverHouse = false;
    tvSystem.setCursorVisible('living', false);
    tvSystem.setCursorVisible('utility', false);
  });
  canvas.addEventListener('click', event => {
    if (seatedSeat || hitTvScreen(event.clientX, event.clientY)) return;
    if (studyFocused && studyConsole) {
      const rect = canvas.getBoundingClientRect();
      const at = new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
      look.setFromCamera(at, camera);
      const hit = look.intersectObject(studyConsole.screenMesh, false)[0];
      if (hit?.uv) studyConsole.handlePointer(hit.uv, 'click');
      return;
    }
    if (vinylFocused && vinylConsole) {
      const rect = canvas.getBoundingClientRect();
      const at = new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
      look.setFromCamera(at, camera);
      vinylConsole.handlePointer(look, 'click');
      return;
    }
    if (dragMoved > 5) { dragMoved = 0; return; }
    const rect = canvas.getBoundingClientRect();
    const at = new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    if (storage.isAlbumOpen()) { storage.handleAlbumPointer(at, true); return; }
    if (storage.closePaper()) return;
    if(talking || event.button!==0)return;
    const hit=aim(document.pointerLockElement===canvas ? center : at);
    if(hit?.storage?.bin&&storage.heldItem()?.item.lid)storage.heldItem().use();
    else if(hit?.storage?.item.lid&&hit.storage.state==='attached')hit.storage.use();
    else if(hit?.storage) storage.relocate(hit.storage);
    else if(hit) interact(hit);
    else resumeWalk();
  });
  document.addEventListener('pointerlockchange',()=>{
    if(document.pointerLockElement!==canvas)resetLook();
    dragMoved=0; lockedAt=performance.now();
  });
  document.addEventListener('mousemove', event => {
    if(document.pointerLockElement!==canvas || performance.now()-lockedAt<60 ||
       document.hidden || talking) return;
    if (butlerPov) {
      if (Number.isFinite(event.movementX) && Math.max(Math.abs(event.movementX), Math.abs(event.movementY)) <= 260) {
        povYawOff = THREE.MathUtils.clamp(povYawOff - event.movementX * 0.0022, -1.1, 1.1);
        povPitchOff = THREE.MathUtils.clamp(povPitchOff - event.movementY * 0.0022, -0.55, 0.45);
      }
      return;
    }
    queueLook(event.movementX,event.movementY);
  });
  const charge = document.getElementById('charge'), power = document.getElementById('power');
  const holdDelay = 280, rampTime = 1050;
  let press;
  function cancelCharge(){
    press=undefined;
    charge.hidden=true;
  }
  function chargePower(ms){ return THREE.MathUtils.clamp((ms-holdDelay)/rampTime,0,1); }
  function updateCharge(){
    if(!press) return;
    if(press.item!==storage.heldItem() || storage.isReading() || talking) return cancelCharge();
    const ms=performance.now()-press.start;
    if(ms<holdDelay) return;
    charge.hidden=false;
    power.value=Math.round(chargePower(ms)*100);
    charge.querySelector('span').textContent=power.value+'%';
  }
  function resumeWalk(){
    if(talking || !document.getElementById('panel').hidden)return;
    canvas.focus({preventScroll:true});
    if(document.pointerLockElement!==canvas){
      try{canvas.requestPointerLock?.()?.catch(()=>{});}catch{}
    }
  }
  document.addEventListener('keydown', event => {
    if (event.code === 'Escape' && closeTvIme()) {
      event.preventDefault();
      return;
    }
    if (event.code === 'Escape' && vinylSystem.isImeOpen()) {
      event.preventDefault();
      vinylSystem.closeIme();
      return;
    }
    if(event.code==='KeyE' && talking && event.repeat){event.preventDefault();return;}
    if(devices.ui.open)return;
    if(event.target?.closest?.('input,textarea,select,[contenteditable]') || event.isComposing || talking) return;
    if (event.code === 'KeyV' && !event.repeat && !studyFocused && !vinylFocused && !seatedSeat && !storage.isReading()) {
      event.preventDefault();
      setButlerPov(!butlerPov);
      return;
    }
    if (event.code === 'Escape' && butlerPov) {
      event.preventDefault();
      setButlerPov(false);
      return;
    }
    if (studyFocused) {
      if (event.code === 'Escape') { event.preventDefault(); leaveStudyStation(); }
      else if (event.code === 'Slash' || event.code === 'Enter') { event.preventDefault(); vinylSystem.openIme('study'); }
      return;
    }
    if(canNavigateTv()){
      const target=seatedSeat?.tvId||historyTarget||activeTvForRemote();
      if(event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey &&
         (event.code==='ArrowLeft'||event.code==='ArrowRight') && isWebTv(target)){
        event.preventDefault();
        if(!event.repeat)tvSystem.sendNav(target,event.code==='ArrowLeft'?'back':'forward');
        return;
      }
      if(event.code==='Slash'){
        event.preventDefault();
        if(!event.repeat)openTvIme(target);
        return;
      }
    }
    if (seatedSeat) {
      if (event.code === 'Escape' || event.code === 'Space') {
        event.preventDefault();
        standUpFromTv();
        return;
      }
      if (holdingRemote()) tvSystem.handleKey(seatedSeat.tvId, event);
      return;
    }
    if (vinylFocused) {
      if (event.code === 'Escape') {
        event.preventDefault();
        leaveVinylStation();
      } else if (event.code === 'Slash' || event.code === 'Enter') {
        event.preventDefault();
        vinylSystem.openIme('vinyl');
      }
      return;
    }
    if (document.pointerLockElement === canvas && (event.code === 'ControlLeft' || event.code === 'ControlRight')) {
      event.preventDefault();
    }
    if(!document.getElementById('panel').hidden || document.querySelector('dialog[open]'))return;
    if(event.code==='Escape') cancelCharge();
    if (storage.key(event)) { event.preventDefault(); return; }
    if(/^(Digit|Numpad)[1-3]$/.test(event.code)&&!event.ctrlKey&&!event.metaKey&&!event.altKey){
      event.preventDefault();
      if(!event.repeat){cancelCharge();storage.switchSlot(Number(event.code.at(-1)))}
      return;
    }
    if(event.code==='KeyQ' && !event.ctrlKey && !event.altKey && !event.metaKey){
      event.preventDefault();
      if(event.repeat || press) return;
      const item=storage.heldItem();
      if(item) press={item,start:performance.now()};
      return;
    }
    if(event.code==='KeyE'){
      event.preventDefault();
      if(event.repeat)return;
      if(butlerTask?.phase==='fetch_confirm_offer' && (hovered?.key==='butler' || butlerFloor===floor && butler.position.distanceTo(camera.position)<2.8)){
        resolveButlerOffer(true);
        return;
      }
      if(hovered?.storage?.bin||storage.heldItem()?.item.lid){
        const lid=storage.heldItem();
        if(lid?.item.lid)lid.use();else hovered.storage.use();
        return;
      }
      if(holdingRemote()&&hovered?.key==='tv'){void tvSystem.power(hovered.tvId,!tvSystem.isPowered(hovered.tvId));return}
      if(['projector','vinyl_player','seat','study_monitor'].includes(hovered?.key)){interact(hovered);return}
      if(hovered?.shelf&&!hovered.storage){
        const slot=drawers.get(hovered.key+':'+hovered.shelf);
        if(!storage.heldItem() || !openDrawers.has(slot)){
          interact(hovered);return;
        }
      }
    }
    if(event.code==='KeyE' && (storage.rightItem?.() || (!hovered && storage.heldItem()))){
      cancelCharge();
      const inHand = storage.rightItem?.() || storage.heldItem();
      void storage.openItem(inHand.unpacked && hovered?.storage ? hovered.storage : inHand);
      return;
    }
    if(document.pointerLockElement!==canvas && /^(Key[WASD]|Arrow|Space)/.test(event.code))resumeWalk();
    active.add(event.code);
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat && !talking && jumpOffset <= landingHeight()+.005 && jumpVel <= 0) {
        jumpVel = 5.8;
        soundEngine.playEffect('jump', camera.position, { self: true, intensity: 0.9 });
      }
    }
    if (event.code === 'KeyE' && hovered && !event.repeat) interact(hovered);
    if (event.code.startsWith('Arrow')) event.preventDefault();
  });
  document.addEventListener('keyup', event => {
    active.delete(event.code);
    if(event.code!=='KeyQ' || !press) return;
    const {item,start}=press;
    cancelCharge();
    if(storage.heldItem()!==item || talking || storage.isReading() || document.hidden) return;
    const elapsed=performance.now()-start;
    if(elapsed>=holdDelay) storage.throwHeld(chargePower(elapsed));
    else {
      const point=document.pointerLockElement===canvas || !cursorOverHouse ? center : cursor;
      const slot=item.item.heavy||item.item.lid?null:receivingSlot(point);
      if(slot)storage.putIn(slot);
      else storage.place(point);
    }
  });

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / (h || 1);
    camera.updateProjectionMatrix();
    butlerCam.aspect = w / (h || 1);
    butlerCam.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  function loadSlot(drawer, key, layer, count, mode) {
    if (!drawer || drawer.loading || (drawer.stock && !drawer.dirty)) return;
    drawer.loading = true;
    drawer.dirty = false;
    files.load({
      room: key==='sideboard'?'store':key,
      sideboard:key==='sideboard',
      shelf: layer,
      slots: count,
      mode: mode || drawer.mode,
      bin: !!drawer.bin,
      palette: drawer.palette,
      page: drawer.page ?? 0,
      offset: drawer.offset ?? 0,
      limit: drawer.limit ?? (drawer.tight ? 28 : Math.max(2, Math.floor((drawer.width - .08) / .30))),
    })
      .then(entries => {
        storage.stock(drawer, entries);
        for (const entry of drawer.stock) if (drawer.openShelf) entry.drawer = undefined;
        if (!entries.length && openDrawers.has(drawer)) files.notify(key === 'safe' ? '保险箱是空的。读文档时可将它放进来。' : '这里没有文件。');
      }).catch(() => { if (openDrawers.has(drawer)) files.notify('暂时无法读取收纳内容。'); })
      .finally(() => { drawer.loading = false; });
  }

  // --- 3-floor Navigation Graph (matches new linear staircases & doorways) ---
  const navNodes = {
    // Ground floor (y=0)
    f0_entry:    { x: -1.1, y: 0, z: 6.4, floor: 0 },
    f0_front_door: { x: -1.2, y: 0, z: 8.5, floor: 0 },
    f0_garden:{x:-1.2,y:0,z:11,floor:0},
    f0_bath_pre: { x: 0, y: 0, z: -6.8, floor: 0 },
    f0_bath_door:{ x: 0, y: 0, z: -8.5, floor: 0 },
    f0_bath:{x:0,y:0,z:-10,floor:0},
    f1_bath_pre: { x: -4.1, y: rise, z: 7.0, floor: 1 },
    f1_bath_door:{ x: -4.1, y: rise, z: 8.5, floor: 1 },
    f1_bath:{x:-4.1,y:rise,z:10,floor:1},
    f0_hall_s:   { x: -.8,  y: 0, z: 4.3, floor: 0 },
    f0_hall_m:   { x: -.8,  y: 0, z: 0.0, floor: 0 },
    f0_hall_n:   { x: -.8,  y: 0, z: -4.3, floor: 0 },
    f0_st_bot:   { x: 1.8,  y: 0, z: 2.9, floor: 0 },
    f0_hall_se:  { x: 1.8,  y: 0, z: 4.3, floor: 0 },
    f0_hall_ne:  { x: 1.8,  y: 0, z: -4.3, floor: 0 },
    f0_lounge:   { x: -4.2, y: 0, z: 6.7, floor: 0 },
    f0_liv_in:   { x: -4.2, y: 0, z: 4.3, floor: 0 },
    f0_liv_n:    { x: -4.2, y: 0, z: 2.5, floor: 0 },
    f0_coffee:   { x: -6.4, y: 0, z: 3.1, floor: 0 },
    f0_tv:       { x: -6.4, y: 0, z: 1.95, floor: 0 },
    f0_kit_door: { x: 2.7,  y: 0, z: 4.3, floor: 0 },
    f0_kit_mid:  { x: 3.75, y: 0, z: 5.55, floor: 0 },
    f0_kit_w:    { x: 3.75, y: 0, z: 1.55, floor: 0 },
    f0_kit_north:{ x: 5.7,  y: 0, z: 1.55, floor: 0 },
    f0_kit_south:{ x: 6.0,  y: 0, z: 5.85, floor: 0 },
    f0_util_wash:{ x: 8.5,  y: 0, z: -2.0, floor: 0 },
    f0_bath_w:   { x: -4.5, y: 0, z: -10.5, floor: 0 },
    f0_bath_sw:  { x: -9.15, y: 0, z: -10.8, floor: 0 },
    f0_bath_e:   { x: 4.5,  y: 0, z: -10.5, floor: 0 },
    f0_bath_se:  { x: 9.15, y: 0, z: -10.8, floor: 0 },
    f1_stu_s:    { x: -4.4, y: rise, z: -2.35, floor: 1 },
    f1_stu_desk: { x: -6.4, y: rise, z: -2.35, floor: 1 },
    f1_gal_east: { x: 8.35, y: rise, z: -3.8, floor: 1 },
    f1_bath_in:  { x: -6.2, y: rise, z: 10.6, floor: 1 },
    f1_bath_sw:  { x: -9.05, y: rise, z: 10.6, floor: 1 },
    f0_pantry:   { x: 6.2,  y: 0, z: 6.5, floor: 0 },
    f0_fridge:   { x: 7.7,  y: 0, z: 6.6, floor: 0 },
    f0_util_door:{ x: 2.7,  y: 0, z: -4.3, floor: 0 },
    f0_util_in: { x: 4.45, y: 0, z: -4.3, floor: 0 },
    f0_util_turn: { x: 4.45, y: 0, z: -5.85, floor: 0 },
    f0_util_mid: { x: 6.2,  y: 0, z: -5.8, floor: 0 },
    f0_util_ne:  { x: 8.65, y: 0, z: -5.8, floor: 0 },
    f0_util_tv:  { x: 8.65, y: 0, z: -4.2, floor: 0 },
    f0_utility:  { x: 6.2,  y: 0, z: -6.7, floor: 0 },
    f0_sto_door: { x: -2.7, y: 0, z: -4.3, floor: 0 },
    f0_sto_mid:  { x: -4.2, y: 0, z: -4.3, floor: 0 },
    f0_bm_top:   { x: -3.2, y: 0, z: -7.25, floor: 0 },
    // Upper floor (y=rise)
    f1_st_top:   { x: 1.8,  y: rise, z: -3.8, floor: 1 },
    f1_hall_n:   { x: -.8,  y: rise, z: -4.3, floor: 1 },
    f1_hall_m:   { x: -.8,  y: rise, z: 0.0, floor: 1 },
    f1_hall_s:   { x: -.8,  y: rise, z: 4.3, floor: 1 },
    f1_hall_se:  { x: 1.8,  y: rise, z: 4.3, floor: 1 },
    f1_bed_door: { x: -2.7, y: rise, z: 4.3, floor: 1 },
    f1_bed_mid:  { x: -5.0, y: rise, z: 3.4, floor: 1 },
    f1_bed_nw:   { x: -8.7, y: rise, z: 3.2, floor: 1 },
    f1_night:    { x: -8.7, y: rise, z: 5.5, floor: 1 },
    f1_stu_door: { x: -2.7, y: rise, z: -4.3, floor: 1 },
    f1_stu_in: { x: -4.4, y: rise, z: -4.3, floor: 1 },
    f1_gal_in: { x: 4.35, y: rise, z: -3.8, floor: 1 },
    f1_gal_w:  { x: 4.55, y: rise, z: -5.32, floor: 1 },
    f1_gal_mid0:{ x: 5.35, y: rise, z: -5.45, floor: 1 },
    f1_stu_mid:  { x: -4.8, y: rise, z: -5.8, floor: 1 },
    f1_study:    { x: -6.2, y: rise, z: -6.2, floor: 1 },
    f1_gal_door: { x: 2.7,  y: rise, z: -4.3, floor: 1 },
    f1_gal_mid:  { x: 6.3,  y: rise, z: -6.3, floor: 1 },
    f1_gallery:  { x: 6.8,  y: rise, z: -6.5, floor: 1 },
    f1_clo_door: { x: 2.7,  y: rise, z: 4.3, floor: 1 },
    f1_clo_mid:  { x: 4.5,  y: rise, z: 5.8, floor: 1 },
    f1_linen:    { x: 7.0,  y: rise, z: 6.1, floor: 1 },
    // Basement (y=-bmDepth)
    bm_bot:      { x: -8.6, y: -bmDepth, z: -7.25, floor: -1 },
    bm_land:     { x: -8.6, y: -bmDepth, z: -5.6, floor: -1 },
    bm_west:     { x: -7.2, y: -bmDepth, z: -4.5, floor: -1 },
    bm_aisle:    { x: -5.45, y: -bmDepth, z: -4.5, floor: -1 },
    bm_aisle_s:  { x: -5.45, y: -bmDepth, z: -1.6, floor: -1 },
    bm_store:    { x: -6.1, y: -bmDepth, z: -1.6, floor: -1 },
    bm_vinyl:    { x: -7.9, y: -bmDepth, z: .95, floor: -1 },
    bm_north:    { x: -3.5, y: -bmDepth, z: -5.4, floor: -1 },
    bm_ne:       { x: 4.5,  y: -bmDepth, z: -5.4, floor: -1 },
    bm_safe:     { x: 4.5,  y: -bmDepth, z: -6.2, floor: -1 },
    bm_south:    { x: -1.2, y: -bmDepth, z: 1.5,  floor: -1 },
    bm_archive:  { x: -1.2, y: -bmDepth, z: 2.0,  floor: -1 },
    bm_sysvault: { x: 5.3,  y: -bmDepth, z: -2.2, floor: -1 },
    bm_se:       { x: 5.3,  y: -bmDepth, z: 1.5,  floor: -1 },
  };
  const navEdges = [
    ['f0_entry','f0_hall_s'], ['f0_hall_s','f0_hall_m'], ['f0_hall_m','f0_hall_n'],
    ['f0_entry','f0_front_door'], ['f0_front_door','f0_garden'],
    ['f0_hall_n','f0_bath_pre'], ['f0_bath_pre','f0_bath_door'], ['f0_bath_door','f0_bath'],
    ['f1_bed_mid','f1_bath_pre'], ['f1_bath_pre','f1_bath_door'], ['f1_bath_door','f1_bath'],
    ['f0_hall_s','f0_hall_se'], ['f0_hall_se','f0_st_bot'], ['f0_st_bot','f1_st_top','stairs1'],
    ['f0_hall_s','f0_liv_in'], ['f0_liv_in','f0_lounge'], ['f0_liv_in','f0_liv_n'], ['f0_liv_n','f0_coffee'],
    ['f0_hall_se','f0_kit_door'], ['f0_kit_door','f0_kit_mid'], ['f0_kit_mid','f0_kit_south'], ['f0_kit_south','f0_pantry'], ['f0_kit_south','f0_fridge'], ['f0_kit_mid','f0_kit_w'], ['f0_kit_w','f0_kit_north'],
    ['f0_bath','f0_bath_w'], ['f0_bath_w','f0_bath_sw'], ['f0_bath','f0_bath_e'], ['f0_bath_e','f0_bath_se'], ['f0_util_tv','f0_util_wash'], ['f1_stu_in','f1_stu_s'], ['f1_stu_s','f1_stu_desk'], ['f1_gal_in','f1_gal_east'], ['f1_bath','f1_bath_in'], ['f1_bath_in','f1_bath_sw'],
    ['f0_hall_n','f0_hall_ne'], ['f0_hall_ne','f0_util_door'], ['f0_util_door','f0_util_in'], ['f0_util_in','f0_util_turn'], ['f0_util_turn','f0_util_mid'], ['f0_util_mid','f0_utility'],
    ['f0_hall_n','f0_sto_door'], ['f0_sto_door','f0_sto_mid'], ['f0_sto_mid','f0_bm_top'],
    ['f0_bm_top','bm_bot','stairs2'],
    // Upper floor
    ['f1_st_top','f1_hall_n'], ['f1_hall_n','f1_hall_m'], ['f1_hall_m','f1_hall_s'], ['f1_hall_s','f1_hall_se'],
    ['f1_hall_s','f1_bed_door'], ['f1_bed_door','f1_bed_mid'], ['f1_bed_mid','f1_bed_nw'], ['f1_bed_nw','f1_night'],
    ['f1_hall_n','f1_stu_door'], ['f1_stu_door','f1_stu_in'], ['f1_stu_in','f1_stu_mid'], ['f1_stu_mid','f1_study'],
    ['f1_st_top','f1_gal_door'], ['f1_gal_door','f1_gal_in'], ['f1_gal_in','f1_gal_w'], ['f1_gal_w','f1_gal_mid0'], ['f1_gal_mid0','f1_gal_mid'], ['f1_gal_mid','f1_gallery'],
    ['f1_hall_se','f1_clo_door'], ['f1_clo_door','f1_clo_mid'], ['f1_clo_mid','f1_linen'],
    // Basement
    ['bm_bot','bm_land'], ['bm_land','bm_west'], ['bm_west','bm_aisle'], ['bm_aisle','bm_aisle_s'], ['bm_aisle_s','bm_store'], ['bm_west','bm_north'], ['bm_north','bm_ne'], ['bm_ne','bm_safe'], ['bm_store','bm_south'],
    ['bm_south','bm_archive'], ['bm_south','bm_se'], ['bm_se','bm_sysvault'], ['bm_sysvault','bm_ne'],
    ['f0_coffee','f0_tv'], ['f0_util_mid','f0_util_ne'], ['f0_util_ne','f0_util_tv'], ['bm_store','bm_vinyl'], ['bm_south','bm_vinyl'],
  ];
  const adj = {};
  for (const id of Object.keys(navNodes)) adj[id] = [];
  for (const [a, b, type] of navEdges) {
    adj[a].push({ to: b, type: type || 'walk' });
    adj[b].push({ to: a, type: type || 'walk' });
  }
  const cabinetNav = {
    lounge:  { node: 'f0_lounge',  look: [-4.2, 7.95], open: true },
    coffee:  { node: 'f0_coffee',  look: [-6.4, 4.3],  open: true },
    pantry:  { node: 'f0_pantry',  look: [6.2, 7.75],  open: true },
    fridge:  { node: 'f0_fridge',  look: [9.15, 6.6],  open: true },
    utility: { node: 'f0_utility', look: [6.2, -7.85], open: true },
    store:    { node: 'bm_store',    look: [-7.8, -1.6], open: true },
    archive:  { node: 'bm_archive',  look: [-1.2, 3.45], open: false },
    sysvault: { node: 'bm_sysvault', look: [6.65, -2.2], open: false },
    safe:     { node: 'bm_safe',     look: [4.5, -7.4],  open: true },
    night:   { node: 'f1_night',   look: [-8.7, 6.8],  open: true },
    study:   { node: 'f1_study',   look: [-6.2, -7.6], open: false },
    gallery: { node: 'f1_gallery', look: [6.8, -7.6],  open: true },
    linen:   { node: 'f1_linen',   look: [7.0, 7.5],   open: true },
  };
  const roomNav = {
    '玄关': 'f0_entry',
    '中央走廊': 'f0_hall_m',
    '前庭':'f0_garden','淋浴间':'f0_bath','主卫':'f1_bath',
    '客厅': 'f0_liv_in',
    '厨房': 'f0_kit_mid',
    '家务间': 'f0_util_mid',
    '储藏室': 'f0_sto_mid',
    '地下室': 'bm_west',
    '卧室': 'f1_bed_mid',
    '书房': 'f1_stu_mid',
    '展示厅': 'f1_gal_mid',
    '衣帽间': 'f1_clo_mid',
  };
  const dropSpots = {
    '中央走廊': { x: -.8, y: .02,          z: 0.0,  floor: 0,  node: 'f0_hall_m',   axis: 'z', label: '中央走廊' },
    '前庭':    { x: -1.2, y: .02,          z: 11.0, floor: 0,  node: 'f0_garden',   axis: 'x', label: '前庭' },
    '淋浴间':  { x: 0,    y: .02,          z: -10,  floor: 0,  node: 'f0_bath',     axis: 'x', label: '淋浴间' },
    '主卫':    { x: -4.1, y: rise + .02,   z: 10.0, floor: 1,  node: 'f1_bath',     axis: 'x', label: '主卫' },
    '客厅':    { x: -6.4, y: .54,          z: 4.3,  floor: 0,  node: 'f0_coffee',   axis: 'x', label: '客厅茶几' },
    coffee:    { x: -6.4, y: .54,          z: 4.3,  floor: 0,  node: 'f0_coffee',   axis: 'x', label: '客厅茶几' },
    '玄关':    { x: -4.2, y: .02,          z: 7.0,  floor: 0,  node: 'f0_lounge',   axis: 'x', label: '玄关' },
    lounge:    { x: -4.2, y: .02,          z: 7.0,  floor: 0,  node: 'f0_lounge',   axis: 'x', label: '玄关' },
    '厨房':    { x: 6.2,  y: 1.06,         z: 7.75, floor: 0,  node: 'f0_pantry',   axis: 'x', label: '厨房台面' },
    pantry:    { x: 6.2,  y: 1.06,         z: 7.75, floor: 0,  node: 'f0_pantry',   axis: 'x', label: '厨房台面' },
    fridge:    { x: 6.2,  y: 1.06,         z: 7.75, floor: 0,  node: 'f0_pantry',   axis: 'x', label: '厨房台面' },
    '家务间':  { x: 6.2,  y: .02,          z: -6.7, floor: 0,  node: 'f0_utility',  axis: 'x', label: '家务间' },
    utility:   { x: 6.2,  y: .02,          z: -6.7, floor: 0,  node: 'f0_utility',  axis: 'x', label: '家务间' },
    '储藏室':  { x: -7.8, y: .77,          z: -1.6, floor: 0,  node: 'f0_sto_mid',  axis: 'x', label: '储藏室桌面' },
    '书房':    { x: -6.4, y: rise + .78,   z: -4.4, floor: 1,  node: 'f1_stu_mid',  axis: 'x', label: '书房书桌' },
    study:     { x: -6.4, y: rise + .78,   z: -4.4, floor: 1,  node: 'f1_stu_mid',  axis: 'x', label: '书房书桌' },
    '卧室':    { x: -8.1, y: rise + .02,   z: 5.5,  floor: 1,  node: 'f1_night',    axis: 'z', label: '卧室' },
    night:     { x: -8.1, y: rise + .02,   z: 5.5,  floor: 1,  node: 'f1_night',    axis: 'z', label: '卧室' },
    '展示厅':  { x: 6.4,  y: rise + .02,   z: -5.6, floor: 1,  node: 'f1_gal_mid',  axis: 'x', label: '展示厅' },
    gallery:   { x: 6.4,  y: rise + .02,   z: -5.6, floor: 1,  node: 'f1_gal_mid',  axis: 'x', label: '展示厅' },
    '衣帽间':  { x: 6.8,  y: rise + .02,   z: 6.2,  floor: 1,  node: 'f1_linen',    axis: 'x', label: '衣帽间' },
    linen:     { x: 6.8,  y: rise + .02,   z: 6.2,  floor: 1,  node: 'f1_linen',    axis: 'x', label: '衣帽间' },
    '地下室':  { x: 3.65, y: -bmDepth + .79, z: -1.6, floor: -1, node: 'bm_sysvault', axis: 'z', label: '地下室阅览桌' },
    archive:   { x: 3.65, y: -bmDepth + .79, z: -1.6, floor: -1, node: 'bm_sysvault', axis: 'z', label: '地下室阅览桌' },
    sysvault:  { x: 3.65, y: -bmDepth + .79, z: -1.6, floor: -1, node: 'bm_sysvault', axis: 'z', label: '地下室阅览桌' },
    safe:      { x: 3.65, y: -bmDepth + .79, z: -1.6, floor: -1, node: 'bm_sysvault', axis: 'z', label: '地下室阅览桌' },
    store:     { x: -6.2, y: -bmDepth + .02, z: -1.6, floor: -1, node: 'bm_store',    axis: 'z', label: '地下室收纳区' },
  };
  const patrolStops = [
    'f0_entry','f0_lounge','f0_coffee','f0_pantry','f0_fridge','f0_utility','f0_sto_mid',
    'f1_hall_m','f1_night','f1_study','f1_gallery','f1_linen','bm_store','bm_safe','bm_south',
  ];

  function nearestNode(pos, lvl, preferClear = false) {
    const wantRoom = lvl < 0 ? '地下室' : getRoomAt(pos.x, pos.z, lvl);
    let bestSameClear = null, bestSameClearD = Infinity;
    let bestSameAny = null, bestSameAnyD = Infinity;
    let best = null, bestD = Infinity;
    let bestAny = null, bestAnyD = Infinity;
    const planBlocked = preferClear ? blockers({ floor: lvl, ignoreDoors: true, ignorePlayer: true }) : null;
    for (const [id, n] of Object.entries(navNodes)) {
      if (n.floor !== lvl) continue;
      const d = Math.hypot(pos.x - n.x, pos.z - n.z);
      const sameRoom = (lvl < 0 ? '地下室' : getRoomAt(n.x, n.z, lvl)) === wantRoom;
      const clear = preferClear && clearLine(pos, n, planBlocked, .12);
      if (sameRoom) {
        if (d < bestSameAnyD) { bestSameAnyD = d; bestSameAny = id; }
        if (clear && d < bestSameClearD) { bestSameClearD = d; bestSameClear = id; }
      }
      if (d < bestAnyD) { bestAnyD = d; bestAny = id; }
      if (clear && d < bestD) { bestD = d; best = id; }
    }
    return bestSameClear || bestSameAny || best || bestAny;
  }

  function smoothWalkSegment(startPos, endPos, lvl, yVal) {
    const planBlocked = blockers({ floor: lvl, ignoreDoors: true, ignorePlayer: true });
    if (clearLine(startPos, endPos, planBlocked, .10)) {
      return [{ x: endPos.x, y: yVal, z: endPos.z, floor: lvl, type: 'walk' }];
    }
    const astar = detour(startPos, endPos, planBlocked, { step: .20, maxIter: 8000 });
    if (astar && astar.length) {
      return astar.map(p => ({ x: p.x, y: yVal, z: p.z, floor: lvl, type: 'walk' }));
    }
    return null;
  }

  function stringPullSteps(startPos, steps, lvl) {
    if (steps.length <= 1) return steps;
    const planBlocked = blockers({ floor: lvl, ignoreDoors: true, ignorePlayer: true });
    const out = [];
    let anchor = { x: startPos.x, z: startPos.z };
    let idx = 0;
    while (idx < steps.length) {
      let farthest = idx;
      for (let j = steps.length - 1; j > idx; j--) {
        if (clearLine(anchor, steps[j], planBlocked, .10)) { farthest = j; break; }
      }
      out.push(steps[farthest]);
      anchor = steps[farthest];
      idx = farthest + 1;
    }
    return out;
  }

  function dijkstraNodes(startId, toNodeId) {
    const dist = new Map([[startId, 0]]);
    const prev = new Map();
    const visited = new Set();
    while (true) {
      let cur = null, best = Infinity;
      for (const [id, d] of dist) {
        if (!visited.has(id) && d < best) { best = d; cur = id; }
      }
      if (!cur) return [];
      if (cur === toNodeId) break;
      visited.add(cur);
      const cn = navNodes[cur];
      for (const e of adj[cur] || []) {
        if (visited.has(e.to)) continue;
        const tn = navNodes[e.to];
        const w = Math.hypot(cn.x - tn.x, cn.z - tn.z) + (e.type?.startsWith('stairs') ? 2.0 : 0);
        const nd = best + w;
        if (nd < (dist.get(e.to) ?? Infinity)) {
          dist.set(e.to, nd);
          prev.set(e.to, cur);
        }
      }
    }
    const ids = [toNodeId];
    while (ids[0] !== startId) {
      const p = prev.get(ids[0]);
      if (!p) return [];
      ids.unshift(p);
    }
    return ids;
  }

  function findPath(fromPos, fromFloor, toNodeId, exactEnd) {
    const targetNode = navNodes[toNodeId];
    if (!targetNode) return [];
    const targetBlocked = blockers({ floor: targetNode.floor, ignoreDoors: true, ignorePlayer: true });
    const rawTarget = exactEnd ?? targetNode;
    const goalRoom = targetNode.floor < 0 ? '地下室' : getRoomAt(rawTarget.x, rawTarget.z, targetNode.floor);
    const sameRoomAccept = (x, z) => (targetNode.floor < 0 ? '地下室' : getRoomAt(x, z, targetNode.floor)) === goalRoom;
    const safeTarget = findNearestClear(rawTarget, targetBlocked, 1.35, sameRoomAccept)
      || findNearestClear(rawTarget, targetBlocked, 1.35)
      || rawTarget;
    const inStair1 = fromPos.x >= 1.0 && fromPos.x <= 2.6 && fromPos.z >= -3.25 && fromPos.z <= 2.65;
    const inStair2 = fromPos.x >= -8.65 && fromPos.x <= -4.20 && fromPos.z >= -8.05 && fromPos.z <= -6.45;
    if (fromFloor === targetNode.floor && !inStair1 && !inStair2) {
      if (clearLine(fromPos, safeTarget, targetBlocked, .10)) {
        return [{ x: safeTarget.x, y: targetNode.y, z: safeTarget.z, floor: fromFloor, type: 'walk' }];
      }
      const sameRoom = getRoomAt(fromPos.x, fromPos.z, fromFloor) === getRoomAt(safeTarget.x, safeTarget.z, fromFloor);
      if (sameRoom && Math.hypot(fromPos.x - safeTarget.x, fromPos.z - safeTarget.z) < 7.5) {
        const direct = smoothWalkSegment(fromPos, safeTarget, fromFloor, targetNode.y);
        if (direct && direct.length) return direct;
      }
    }
    const startId = nearestNode(fromPos, fromFloor, true);
    if (!startId) return [];
    if (startId === toNodeId) {
      if (fromFloor === targetNode.floor && !inStair1 && !inStair2) {
        return smoothWalkSegment(fromPos, safeTarget, fromFloor, targetNode.y)
          || [{ x: safeTarget.x, y: targetNode.y, z: safeTarget.z, floor: targetNode.floor, type: 'walk' }];
      }
      return [{ x: safeTarget.x, y: targetNode.y, z: safeTarget.z, floor: targetNode.floor, type: 'walk' }];
    }
    const nodeIds = dijkstraNodes(startId, toNodeId);
    const rawSteps = [];
    for (let i = 1; i < nodeIds.length; i++) {
      const prev = nodeIds[i - 1], curr = nodeIds[i];
      const edge = adj[prev].find(e => e.to === curr);
      const n = navNodes[curr];
      rawSteps.push({ x: n.x, y: n.y, z: n.z, floor: n.floor, type: edge?.type || 'walk' });
    }
    if (exactEnd) {
      rawSteps.push({ x: safeTarget.x, y: targetNode.y, z: safeTarget.z, floor: targetNode.floor, type: 'walk' });
    }
    // Smooth each contiguous same-floor walk segment while preserving stairs1/stairs2 transitions intact
    const steps = [];
    let anchor = { x: fromPos.x, z: fromPos.z };
    let i = 0;
    while (i < rawSteps.length) {
      if (rawSteps[i].type?.startsWith('stairs')) {
        steps.push(rawSteps[i]);
        anchor = { x: rawSteps[i].x, z: rawSteps[i].z };
        i++;
        continue;
      }
      const runFloor = rawSteps[i].floor;
      const runY = rawSteps[i].y;
      let j = i;
      while (j < rawSteps.length && !rawSteps[j].type?.startsWith('stairs') && rawSteps[j].floor === runFloor) j++;
      const run = rawSteps.slice(i, j);
      const planBlocked = blockers({ floor: runFloor, ignoreDoors: true, ignorePlayer: true });
      const pulled = stringPullSteps(anchor, run, runFloor);
      let prevPt = anchor;
      for (const wp of pulled) {
        if (clearLine(prevPt, wp, planBlocked, .10)) {
          steps.push(wp);
        } else {
          const seg = detour(prevPt, wp, planBlocked, { step: .20, maxIter: 4000 });
          if (seg && seg.length) steps.push(...seg.map(p => ({ x: p.x, y: runY, z: p.z, floor: runFloor, type: 'walk' })));
          else steps.push(wp);
        }
        prevPt = wp;
      }
      anchor = { x: run.at(-1).x, z: run.at(-1).z };
      i = j;
    }
    return steps;
  }

  function planButlerPath(toNodeId, exactEnd) {
    if (!toNodeId || !navNodes[toNodeId]) return [];
    const targetFloor = navNodes[toNodeId].floor;
    const bx = butler.position.x, by = butler.position.y, bz = butler.position.z;
    const curStepType = butlerPath[0]?.type;
    const onStair1 = curStepType === 'stairs1' ||
      (bx >= 1.0 && bx <= 2.6 && bz >= -3.25 && bz <= 2.65 && by > .15 && by < rise - .15);
    const onStair2 = curStepType === 'stairs2' ||
      (bx >= -8.65 && bx <= -4.20 && bz >= -8.05 && bz <= -6.45 && by < -.15 && by > -bmDepth + .15);

    if (onStair1) {
      const exitId = targetFloor <= 0 ? 'f0_st_bot' : 'f1_st_top';
      const exitNode = navNodes[exitId];
      const first = { x: exitNode.x, y: exitNode.y, z: exitNode.z, floor: exitNode.floor, type: 'stairs1' };
      const rest = exitId === toNodeId
        ? (exactEnd ? [{ x: exactEnd.x, y: exitNode.y, z: exactEnd.z, floor: exitNode.floor, type: 'walk' }] : [])
        : findPath(exitNode, exitNode.floor, toNodeId, exactEnd);
      return [first, ...rest];
    }
    if (onStair2) {
      const exitId = targetFloor < 0 ? 'bm_bot' : 'f0_bm_top';
      const exitNode = navNodes[exitId];
      const first = { x: exitNode.x, y: exitNode.y, z: exitNode.z, floor: exitNode.floor, type: 'stairs2' };
      const rest = exitId === toNodeId
        ? (exactEnd ? [{ x: exactEnd.x, y: exitNode.y, z: exactEnd.z, floor: exitNode.floor, type: 'walk' }] : [])
        : findPath(exitNode, exitNode.floor, toNodeId, exactEnd);
      return [first, ...rest];
    }
    return findPath(butler.position, butlerFloor, toNodeId, exactEnd);
  }

  let butlerFloor = 0;
  let butlerPath = [];
  let butlerWait = 1.0;
  let butlerWalkPhase = 0;
  let butlerWalkedThisFrame = false;
  let butlerLastStop = 'f0_hall_s';
  let butlerTask = null; // { phase, ... }
  let waitedNotice = false;

  const butlerCarry = { left: null, right: null, crate: null, extra: { left: [], right: [] } };
  const reaction=impactController(butler,[leftArmPivot,rightArmPivot],[leftElbowPivot,rightElbowPivot],butlerCarry,()=>blockers());
  const isBoxEntry = entry => !!(entry?.item?.heavy || entry?.item?.kind === 'packet');
  const _handL = new THREE.Vector3();
  const _handR = new THREE.Vector3();

  function detachEntryFromCarry(entry) {
    if (!entry) return;
    for (const slot of ['left', 'right', 'crate']) {
      if (butlerCarry[slot] === entry) {
        const mount = slot === 'crate' ? butlerCrateMount : slot === 'left' ? leftHandSocket : rightHandSocket;
        if (entry.group.parent === mount) scene.attach(entry.group);
        butlerCarry[slot] = null;
      }
      if (slot !== 'crate') {
        const ex = butlerCarry.extra[slot];
        const idx = ex.indexOf(entry);
        if (idx >= 0) {
          const mount = slot === 'left' ? leftHandSocket : rightHandSocket;
          if (entry.group.parent === mount) scene.attach(entry.group);
          ex.splice(idx, 1);
        }
      }
    }
  }

  function mountInHand(entry, slot) {
    if (!entry) return null;
    const land=storage.begin(entry);
    detachEntryFromCarry(entry);
    if (slot === 'crate' || isBoxEntry(entry)) {
      if (butlerCarry.crate && butlerCarry.crate !== entry) {
        const old = butlerCarry.crate;
        if (old.group.parent === butlerCrateMount) scene.attach(old.group);
      }
      butlerCarry.crate = entry;
      butlerCrateMount.add(entry.group);
      const heavy = !!entry.item?.heavy;
      const s = heavy ? .68 : .78;
      entry.group.scale.setScalar(s);
      const h = (entry.dims?.height || (heavy ? .50 : .24)) * s;
      const d = (entry.dims?.depth || (heavy ? .66 : .28)) * s;
      entry.group.position.set(0, -h * (heavy ? .40 : .44), d * (heavy ? .36 : .26));
      entry.group.rotation.set(0, 0, 0);
      land(.38);return 'crate';
    }
    const targetSlot = slot === 'left' ? 'left' : 'right';
    const side = targetSlot === 'left' ? -1 : 1;
    const socket = side < 0 ? leftHandSocket : rightHandSocket;
    let stackIdx = 0;
    if (butlerCarry[targetSlot] && butlerCarry[targetSlot] !== entry) {
      // Stack up to 2+ small items visibly in this hand for batch carry!
      butlerCarry.extra[targetSlot].push(entry);
      stackIdx = butlerCarry.extra[targetSlot].length;
    } else {
      butlerCarry[targetSlot] = entry;
    }
    socket.add(entry.group);
    const dims = entry.dims || { width: .30, height: .04, depth: .24 };
    const s = entry.item?.kind === 'paper' ? .84 : .78;
    entry.group.scale.setScalar(s);
    if (entry.upright) {
      entry.group.rotation.set(0, 0, 0);
      entry.group.position.set(side * (dims.width * s * .45 + .018 + stackIdx * .032), -dims.height * s * .76 + stackIdx * .045, .015 + stackIdx * .025);
    } else {
      entry.group.rotation.set(0, 0, -side * Math.PI / 2);
      entry.group.position.set(side * (.016 + stackIdx * .034), -dims.width * s * .34 + stackIdx * .045, .015 + stackIdx * .024);
    }
    land(.38);return targetSlot;
  }

  function addButlerCarried(entry, preferred = 'right') {
    if (!entry) return null;
    if (isBoxEntry(entry)) {
      if (butlerCarry.left || butlerCarry.right) return null;
      return mountInHand(entry, 'crate');
    }
    if (butlerCarry.crate) return null;
    const other = preferred === 'left' ? 'right' : 'left';
    if (!butlerCarry[preferred]) return mountInHand(entry, preferred);
    if (!butlerCarry[other]) return mountInHand(entry, other);
    if (butlerCarry.extra[preferred].length < 2) return mountInHand(entry, preferred);
    if (butlerCarry.extra[other].length < 2) return mountInHand(entry, other);
    return null;
  }

  function removeButlerCarried(entryOrSlot) {
    if (!entryOrSlot) return null;
    if (typeof entryOrSlot === 'string') {
      const entry = butlerCarry[entryOrSlot];
      if (!entry) return null;
      const mount = entryOrSlot === 'crate' ? butlerCrateMount : entryOrSlot === 'left' ? leftHandSocket : rightHandSocket;
      if (entry.group.parent === mount) scene.attach(entry.group);
      butlerCarry[entryOrSlot] = null;
      return entry;
    }
    for (const slot of ['left', 'right', 'crate']) {
      if (butlerCarry[slot] === entryOrSlot) {
        const mount = slot === 'crate' ? butlerCrateMount : slot === 'left' ? leftHandSocket : rightHandSocket;
        if (entryOrSlot.group.parent === mount) scene.attach(entryOrSlot.group);
        butlerCarry[slot] = null;
        return entryOrSlot;
      }
      if (slot !== 'crate') {
        const ex = butlerCarry.extra[slot];
        const idx = ex.indexOf(entryOrSlot);
        if (idx >= 0) {
          const mount = slot === 'left' ? leftHandSocket : rightHandSocket;
          if (entryOrSlot.group.parent === mount) scene.attach(entryOrSlot.group);
          ex.splice(idx, 1);
          return entryOrSlot;
        }
      }
    }
    return null;
  }

  function clearButlerCarried() {
    const out = [];
    for (const slot of ['left', 'right', 'crate']) {
      const entry = butlerCarry[slot];
      if (entry) {
        const mount = slot === 'crate' ? butlerCrateMount : slot === 'left' ? leftHandSocket : rightHandSocket;
        if (entry.group.parent === mount) scene.attach(entry.group);
        butlerCarry[slot] = null;
        out.push(entry);
      }
      if (slot !== 'crate') {
        const mount = slot === 'left' ? leftHandSocket : rightHandSocket;
        while (butlerCarry.extra[slot].length) {
          const ex = butlerCarry.extra[slot].pop();
          if (ex.group.parent === mount) scene.attach(ex.group);
          out.push(ex);
        }
      }
    }
    return out;
  }
  function listButlerHeldNames() {
    const names = [];
    for (const slot of ['left', 'right', 'crate']) {
      if (butlerCarry[slot]?.item?.name) names.push(butlerCarry[slot].item.name);
      if (slot !== 'crate') {
        for (const e of butlerCarry.extra[slot]) if (e?.item?.name) names.push(e.item.name);
      }
    }
    return names;
  }

  function setButlerCarried(entry) {
    clearButlerCarried();
    if (entry) addButlerCarried(entry, 'right');
  }

  function handWorldPos(slot) {
    butler.updateWorldMatrix(true, true);
    const mount = slot === 'crate' ? butlerCrateMount : slot === 'left' ? leftHandSocket : rightHandSocket;
    return mount.getWorldPosition(new THREE.Vector3());
  }

  function applyButlerCarryPose(dt, walking, skipArm = null, running = false) {
    const nowSec = performance.now() / 1000;
    const breath = Math.sin(nowSec * 1.7);
    if (butlerCarry.crate && skipArm !== 'both') {
      const heavy = !!butlerCarry.crate.item?.heavy;
      const s = heavy ? .68 : .78;
      const boxW = (butlerCarry.crate.dims?.width || .36) * s;
      const bounce = walking ? Math.sin(butlerWalkPhase * 2) * (running ? .075 : .042) : Math.sin(nowSec * 1.8) * .016;
      const targetAx = (heavy ? -.46 : -.52) + bounce;
      const targetElbow = (heavy ? -.84 : -.90) + bounce * .7;
      const az = THREE.MathUtils.clamp((.24 - boxW * .48) / .42, -.34, .32);
      leftArmPivot.rotation.x = THREE.MathUtils.damp(leftArmPivot.rotation.x, targetAx, 12, dt);
      rightArmPivot.rotation.x = THREE.MathUtils.damp(rightArmPivot.rotation.x, targetAx, 12, dt);
      leftArmPivot.rotation.z = THREE.MathUtils.damp(leftArmPivot.rotation.z, az, 12, dt);
      rightArmPivot.rotation.z = THREE.MathUtils.damp(rightArmPivot.rotation.z, -az, 12, dt);
      leftElbowPivot.rotation.x = THREE.MathUtils.damp(leftElbowPivot.rotation.x, targetElbow, 12, dt);
      rightElbowPivot.rotation.x = THREE.MathUtils.damp(rightElbowPivot.rotation.x, targetElbow, 12, dt);
      // Sync crate mount directly to the world-space midpoint between both hands (ZERO float!)
      butler.updateWorldMatrix(true, true);
      leftHandSocket.getWorldPosition(_handL);
      rightHandSocket.getWorldPosition(_handR);
      _handL.add(_handR).multiplyScalar(.5);
      if (butlerCrateMount.parent) butlerCrateMount.parent.worldToLocal(_handL);
      butlerCrateMount.position.copy(_handL);
      return;
    }
    const speakingNow = speechBubble.visible && !butlerThinking;
    for (const side of [-1, 1]) {
      const slot = side < 0 ? 'left' : 'right';
      const arm = side < 0 ? leftArmPivot : rightArmPivot;
      const elbow = side < 0 ? leftElbowPivot : rightElbowPivot;
      if (skipArm === 'both' || skipArm === slot) continue;
      const held = side < 0 ? butlerCarry.left : butlerCarry.right;
      const swing = -side * Math.cos(butlerWalkPhase);
      if (butlerGesture && !held) continue;
      if (held) {
        const targetX = walking ? (running ? -.36 + swing * .52 : -.22 + swing * .26) : -.24 + breath * .02;
        const targetZ = side * (running && walking ? .14 : .10);
        const targetElbow = walking ? (running ? -1.08 : -.68 - Math.max(0, -swing) * .14) : -.72;
        arm.rotation.x = THREE.MathUtils.damp(arm.rotation.x, targetX, walking ? (running ? 18 : 14) : 10, dt);
        arm.rotation.z = THREE.MathUtils.damp(arm.rotation.z, targetZ, 12, dt);
        elbow.rotation.x = THREE.MathUtils.damp(elbow.rotation.x, targetElbow, running ? 16 : 12, dt);
      } else if (walking && running) {
        const targetX = -.18 + swing * .94;
        const targetZ = side * (.12 - Math.max(0, -swing) * .06);
        const targetElbow = -1.48 - Math.max(0, -swing) * .22 + Math.max(0, swing) * .18;
        arm.rotation.x = THREE.MathUtils.damp(arm.rotation.x, targetX, 20, dt);
        arm.rotation.z = THREE.MathUtils.damp(arm.rotation.z, targetZ, 12, dt);
        elbow.rotation.x = THREE.MathUtils.damp(elbow.rotation.x, targetElbow, 18, dt);
      } else if (walking) {
        const targetX = swing * .26;
        const targetElbow = -.14 - Math.max(0, -swing) * .12;
        arm.rotation.x = THREE.MathUtils.damp(arm.rotation.x, targetX, 14, dt);
        arm.rotation.z = THREE.MathUtils.damp(arm.rotation.z, 0, 12, dt);
        elbow.rotation.x = THREE.MathUtils.damp(elbow.rotation.x, targetElbow, 12, dt);
      } else if (speakingNow) {
        const ph = nowSec * 4.5 + side * 1.4;
        const targetX = -.34 + Math.sin(ph) * .14;
        const targetZ = side * (.12 + Math.sin(nowSec * 3.2 + side) * .06);
        const targetElbow = -.92 + Math.sin(ph) * .20;
        arm.rotation.x = THREE.MathUtils.damp(arm.rotation.x, targetX, 10, dt);
        arm.rotation.z = THREE.MathUtils.damp(arm.rotation.z, targetZ, 10, dt);
        elbow.rotation.x = THREE.MathUtils.damp(elbow.rotation.x, targetElbow, 10, dt);
      } else {
        arm.rotation.x = THREE.MathUtils.damp(arm.rotation.x, -.05 + breath * .022, 8, dt);
        arm.rotation.z = THREE.MathUtils.damp(arm.rotation.z, side * (.048 + breath * .012), 8, dt);
        elbow.rotation.x = THREE.MathUtils.damp(elbow.rotation.x, -.22 + breath * .03, 8, dt);
      }
    }
  }

  const queue = [];
  const memoryKey='house.recentTasks.v1';
  let recentTasks=[];
  function persist(){
    recentTasks=recentTasks.slice(-8);
    try{localStorage.setItem(memoryKey,JSON.stringify(recentTasks))}catch{}
  }
  try{
    const rows=JSON.parse(localStorage.getItem(memoryKey)||'[]');
    if(Array.isArray(rows))recentTasks=rows.filter(r=>typeof r?.goal==='string').slice(-8);
    for(const r of recentTasks)if(['执行中','待执行'].includes(r.status))r.status='上次页面关闭时中断';
    persist();
  }catch{}
  function mark(record,status){
    if(!record)return;
    record.status=status;
    persist();
  }
  const status=document.getElementById('activity'), job=document.getElementById('job');
  document.getElementById('cancel-job').onclick=()=>cancelWork();
  function actionPriority(type) {
    if (['stop_task', 'come_to_player', 'confirm_offer'].includes(type)) return 100;
    if (['fetch_prop', 'fetch_item', 'fetch_remote', 'take_from_player', 'play_music', 'tv_control', 'tv_interact', 'projector_control', 'set_lights', 'toggle_door', 'toggle_trapdoor', 'all_doors', 'open_furniture', 'close_furniture', 'walk_to_room', 'sit_rest', 'leave'].includes(type)) return 60;
    if (['tidy_room', 'take_out_items', 'move_items', 'fold_clothes', 'bin_control'].includes(type)) return 20;
    return 40;
  }
  function phasePriority(phase = '') {
    if (!phase) return 0;
    if (phase === 'summon_to_player' || phase === 'fetch_confirm_offer') return 100;
    if (phase.startsWith('tidy') || phase.startsWith('take_out') || phase.startsWith('move') || phase.startsWith('fold') || phase.startsWith('bin_')) return 20;
    return 60;
  }
  function preemptCurrentTask(reason = '已被高优先级任务抢占') {
    if (!butlerTask) return;
    mark(butlerTask.record, reason);
    butlerTask.job?.cancel?.();
    const toReturn = new Set(clearButlerCarried());
    if (butlerTask.carryEntry) toReturn.add(butlerTask.carryEntry);
    for (const e of butlerTask.carried || []) if (e) toReturn.add(e);
    for (const e of toReturn) {
      const p = e.group.getWorldPosition(new THREE.Vector3());
      p.y = butler.position.y + .01;
      storage.placeAtByButler(e, p, butlerFloor);
    }
    butlerTask = null;
    butlerPath = [];
    resumePoint = null;
  }
  function cancelWork() {
    mark(butlerTask?.record,'已停止');
    for(const fn of queue)mark(fn.record,'已取消');
    queue.length=0; delayUntil=0; patrolEnabled=false;
    butlerTask?.job?.cancel();
    const toReturn = new Set(clearButlerCarried());
    if (butlerTask?.carryEntry) toReturn.add(butlerTask.carryEntry);
    for (const e of butlerTask?.carried || []) if (e) toReturn.add(e);
    for(const e of toReturn){
      const p=e.group.getWorldPosition(new THREE.Vector3());p.y=butler.position.y+.01;
      storage.placeAtByButler(e,p,butlerFloor);
    }
    butlerTask=null; butlerPath=[]; resumePoint=null;
    files.notify('任务已停止，巡逻已暂停。');
  }
  function butlerPhaseLabel(phase, now = performance.now()) {
    if (now < yieldUntil) return '正在让路';
    if (now < delayUntil) return '等待中';
    if (butlerJump) return '正在跳越障碍';
    return ({
      fetch_to_player:'送到你身边',
      fetch_confirm_offer:`等待确认「${butlerTask?.carryEntry?.item?.name || '物品'}」`,
      summon_to_player:'正在赶来',
      walk_to_node:'前往房间',
      solo_open_cabinet:'前往柜前',
      toggle_door_walk:'处理房门',
      toggle_trapdoor_walk:'前往地下室入口',
      guiding_to_cabinet:'正在带路',
      play_music_walk:'操作唱片机',
      tv_control_walk:'操作电视机',
      sit_rest_walk:'前往沙发休息',
      take_out_walk:'前往柜前取物',
      take_out_open:'正在翻开柜格',
      take_out_pull:'正在取出物品',
      take_out_floor_walk:'正在打开地上文件夹',
      take_out_floor_unpack:'正在打开地上文件夹',
      take_out_prop_walk:'正在翻乱物品',
      take_out_prop_toss:'正在翻乱物品',
    })[phase] || (phase.startsWith('fetch')?'正在取件':phase.startsWith('move')?'正在搬运':phase.startsWith('tidy')?'正在整理':queue.length?'准备执行':'');
  }
  function showWork(now) {
    const phase=butlerTask?.phase||'';
    const label = butlerPhaseLabel(phase, now);
    job.hidden=!label;
    const text='管家 · '+label+(queue.length?' · 后续 '+queue.length+' 项':'');
    if(label && status.textContent!==text) status.textContent=text;
  }
  let patrolEnabled=true, lightsOn=true, delayUntil=0, yieldUntil=0, resumePoint=null;
  const lastPlayer = camera.position.clone();
  function yieldToPlayer(dt,now) {
    const p=camera.position, b=butler.position;
    let vx=p.x-lastPlayer.x, vz=p.z-lastPlayer.z;
    lastPlayer.copy(p);
    const len=Math.hypot(vx,vz);
    if (Math.abs(b.y-groundY)>.7 || Math.hypot(b.x-p.x,b.z-p.z)>1.65) return false;
    if (len<.0001) return now<yieldUntil;
    vx/=len; vz/=len;
    const along=(b.x-p.x)*vx+(b.z-p.z)*vz, side=(b.x-p.x)*vz-(b.z-p.z)*vx;
    if(along<-.25 || Math.abs(side)>.69) return now<yieldUntil;
    const sign=side<0?-1:1;
    const yieldBlocked = blockers({ floor: butlerFloor, ignorePlayer: true });
    for(const dir of [sign,-sign]) {
      const amount=Math.min(3.6*dt,.73-dir*side);
      const x=b.x+vz*dir*amount,z=b.z-vx*dir*amount;
      if (yieldBlocked(x, z)) continue;
      if (butlerPath[0]?.type==='stairs1' && (x<1.32||x>2.37)) continue;
      if (butlerPath[0]?.type==='stairs2' && (z< -7.9||z> -6.7)) continue;
      resumePoint ??= {x:b.x,y:b.y,z:b.z,floor:butlerFloor,type:'walk',path:butlerPath};
      b.x=x;b.z=z;
      break;
    }
    yieldUntil=now+350;
    return true;
  }
  function findUnopenedFloorContainers(roomName) {
    const list = (storage.placedItems?.() || storage.floorItems()).filter(e =>
      e && e.item?.source && !e.unpacked && !e.busy
    );
    if (!roomName || roomName === 'all') return list;
    const roomOf = e => {
      const p = e.group.getWorldPosition(new THREE.Vector3());
      return e.floor < 0 ? '地下室' : getRoomAt(p.x, p.z, e.floor);
    };
    const exact = list.filter(e => roomOf(e) === roomName);
    if (exact.length) return exact;
    const openHall = new Set(['客厅', '玄关', '中央走廊']);
    if (openHall.has(roomName)) {
      const near = list.filter(e => e.floor === 0 && openHall.has(roomOf(e)));
      if (near.length) return near;
    }
    return list
      .filter(e => e.floor === butlerFloor)
      .sort((a, b) => a.group.position.distanceTo(butler.position) - b.group.position.distanceTo(butler.position));
  }
  function findScatterProps(targetType, roomName, itemName = '', allowFallback = true) {
    const kw = String(itemName || '').trim().toLowerCase();
    const roomOf = e => {
      if (!e?.group) return '';
      const p = e.group.getWorldPosition(new THREE.Vector3());
      return e.floor < 0 ? '地下室' : getRoomAt(p.x, p.z, e.floor);
    };
    const pool = targetType === 'clothes'
      ? extension.props.filter(e => e?.item?.cloth && !e.busy && e.state !== 'held' && e.state !== 'butler')
      : [...extension.props, ...movableDecorProps, ...devices.remotes].filter(e => {
          if (!e || e.busy || e.state === 'held' || e.state === 'butler') return false;
          if (targetType === 'props' && e.item?.cloth && !kw) return false;
          return true;
        });
    const matchKw = e => !kw || String(e.item?.name || '').toLowerCase().includes(kw);
    const filtered = pool.filter(matchKw);
    if (roomName && roomName !== 'all') {
      const inRoom = filtered.filter(e => roomOf(e) === roomName);
      if (inRoom.length) return inRoom;
      if (allowFallback && targetType === 'clothes') {
        for (const fallback of ['衣帽间', '家务间']) {
          const hit = filtered.filter(e => roomOf(e) === fallback);
          if (hit.length) return hit;
        }
      }
      return [];
    }
    return filtered;
  }
  function advanceTakeOutTask(task) {
    if (Array.isArray(task.moreFurniture) && task.moreFurniture.length) {
      const nextKey = task.moreFurniture.shift();
      const nextCab = cabinetNav[nextKey];
      if (nextCab) {
        task.furnKey = nextKey;
        task.cab = nextCab;
        task.shelf = 1;
        task.explicitShelf = false;
        task.queue = [];
        butlerPath = planButlerPath(nextCab.node);
        task.phase = 'take_out_walk';
        return true;
      }
    }
    if (!task.floorChecked && (task.openFolders || task.source === 'both')) {
      task.floorChecked = true;
      const floorList = findUnopenedFloorContainers(task.room);
      if (floorList.length) {
        task.floorQueue = floorList.slice(0, task.count);
        task.unpackedCount = 0;
        const first = task.floorQueue[0];
        const fp = first.group.getWorldPosition(new THREE.Vector3());
        butlerPath = planButlerPath(nearestNode(fp, first.floor), fp);
        task.phase = 'take_out_floor_walk';
        butlerSay(`再去把${task.room || '地上'} ${task.floorQueue.length} 个未拆文件夹打开抖出来。`, { duration: 2800 });
        return true;
      }
    }
    if (Array.isArray(task.afterProps) && task.afterProps.length) {
      const first = task.afterProps[0];
      const fp = first.group.getWorldPosition(new THREE.Vector3());
      butlerPath = planButlerPath(nearestNode(fp, first.floor), fp);
      task.propQueue = task.afterProps.splice(0);
      task.targetType = 'all';
      task.tossedCount = 0;
      task.phase = 'take_out_prop_walk';
      return true;
    }
    return false;
  }
  function fetchLoose(entry){
    if(!entry||entry.physics||entry.state==='held'||entry.state==='butler')return;
    const point=entry.group.getWorldPosition(new THREE.Vector3());
    butlerPath=planButlerPath(nearestNode(point,entry.floor),point);
    butlerTask={phase:'fetch_to_cabinet',loose:entry,itemInfo:entry.item,cab:{look:[point.x,point.z],open:false}};
  }
  function blockers(opts = null){
    const isArr = Array.isArray(opts);
    const o = (!isArr && opts && typeof opts === 'object') ? opts : {};
    const lvl = o.floor ?? butlerFloor;
    const ignoreEntries = isArr ? opts : o.ignoreEntries;
    const ignoreDoors = !!o.ignoreDoors;
    const ignorePlayer = !!o.ignorePlayer;
    const includeStairs = o.includeStairs !== false;
    const feet = lvl < 0 ? -bmDepth : lvl * rise;
    const ignore=new Set(ignoreEntries||[]);
    if(butlerTask?.loose)ignore.add(butlerTask.loose);
    if(butlerTask?.items?.[0])ignore.add(butlerTask.items[0]);
    const activeJobTarget=butlerTask?.job?.currentTarget?.();
    if(activeJobTarget)ignore.add(activeJobTarget);
    const flatKinds=new Set(['paper','folder','binder','album','audio','video','remote','pouch']);
    const loose=storage.floorItems().filter(e=>e.floor===lvl && !ignore.has(e) && !flatKinds.has(e.item?.kind) && (e.dims?.height||0)>=.72);
    const fixed=obstacles.filter(ob=>ob.active&&ob.floor===lvl&&!(ignoreDoors&&ob.isDoor)&&!(ob.isDoor&&ob.doorObj?.open)&&(ob.yMax??3.2)>.14);
    const decor=looseDecor.filter(d=>d.floor===lvl);
    const _bp=new THREE.Vector3();
    return (x,z)=>{
      if(fixed.some(ob=>{
        const pad=ob.isDoor&&ob.doorObj?.open?.00:.01;
        return Math.abs(x-ob.x)<ob.a+pad&&Math.abs(z-ob.z)<ob.b+pad;
      }))return true;
      if(panels.some(({bounds:b,level})=>level===lvl&&b.max.y>feet+.04&&b.min.y<feet+1.55&&x>b.min.x-.18&&x<b.max.x+.18&&z>b.min.z-.18&&z<b.max.z+.18))return true;
      if(decor.some(d=>d.g.parent===scene && !d.g.userData?.storage?.physics && Math.hypot(d.g.position.x-x,d.g.position.z-z)<.34))return true;
      if(bins.some(bin=>{
        if(bin.floor!==lvl||bin.body?.state!=='placed'||bin.body?.physics)return false;
        bin.shell.updateWorldMatrix?.(true,false);
        const p=bin.shell.getWorldPosition(_bp);
        const dx=x-p.x,dz=z-p.z,c=Math.cos(bin.shell.rotation.y),s=Math.sin(bin.shell.rotation.y);
        return Math.abs(dx*c-dz*s)<.56&&Math.abs(dx*s+dz*c)<.48;
      }))return true;
      if(loose.some(e=>Math.hypot(e.group.position.x-x,e.group.position.z-z)<.18+Math.max(e.dims.width,e.dims.depth)*.42))return true;
      if(includeStairs){
        if(lvl===0&&((x>.92&&x<2.75&&z>-3.35&&z<2.40)||(trapOpen&&x>-8.75&&x<-4.10&&z>-8.15&&z<-6.35)))return true;
        if(lvl===1&&x>.92&&x<2.75&&z>-3.22&&z<2.75)return true;
        if(lvl===-1&&x>-8.40&&x<-4.05&&z>-8.15&&z<-6.35)return true;
      }
      if(!ignorePlayer&&lvl===floor&&Math.hypot(camera.position.x-x,camera.position.z-z)<.46)return true;
      return false;
    };
  }
  const butlerRestSpots = {
    '客厅':   { node: 'f0_liv_in',  x: -5.55, z: 4.89, floor: 0, look: [-5.55, 0.30], tvId: 'living' },
    '家务间': { node: 'f0_util_mid', x: 6.38, z: -4.2, floor: 0, look: [9.72, -4.2],  tvId: 'utility' },
  };
  let nextIdleCheck=0,resting=false,butlerSeatedSpot=null,butlerJump=null,reclaim=null;
  function resolveButlerOffer(accept) {
    const task = butlerTask;
    if (!task || task.phase !== 'fetch_confirm_offer') return false;
    files.onButlerOffer?.(null);
    const entry = task.carryEntry;
    if (accept) {
      setButlerCarried(null);
      storage.receiveFromButler(entry, { furniture: task.furniture, shelf: task.shelf, room: task.room, cabinet: task.cabinet });
      butlerFace.setOverride('proud', 2800);
      butlerGesture = { type: 'present', startAt: performance.now(), endAt: performance.now() + 900 };
      butlerSay(`好的，给您「${entry?.item?.name || '物品'}」。`, { duration: 4000 });
      butlerTask = null;
      butlerWait = queue.length ? 0 : 3.5;
    } else {
      butlerSay(`好的，我这就把「${entry?.item?.name || '物品'}」放回原处。`, { duration: 4500 });
      setButlerCarried(null);
      const dropPos = butler.position.clone();
      dropPos.y = butler.position.y + .02;
      storage.placeAtByButler(entry, dropPos, butlerFloor);
      butlerTask = null;
      if (entry) house.tidyRoom('all', { confirmed: true, silentStart: true, item_name: entry.item?.name || '' });
    }
    return true;
  }
  const waiting=new WeakSet();
  function stepButler(dt, now) {
    if(reaction.tick(dt)){
      if(butlerTask?.timer)butlerTask.timer+=dt*1000;
      if(butlerTask?.repathAt)butlerTask.repathAt+=dt*1000;
      return;
    }
    const previous=butler.position.clone();
    const faceToward = (tx, tz) => {
      const targetYaw = Math.atan2(tx - butler.position.x, tz - butler.position.z);
      let diff = targetYaw - butler.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      butler.rotation.y += diff * Math.min(1, dt * (butlerTask ? 14 : 8));
    };
    const stopLegs = () => {
      butlerWalkedThisFrame=false;
    };

    const updateBubbleAndGesture = () => {
      // Cloud bubble pop-in & auto-hide
      if (speechBubble.visible) {
        if (now >= bubbleUntil) {
          speechBubble.visible = false;
        } else {
          const age = Math.max(0, (now - bubbleStart) / 1000);
          const remain = Math.max(0, (bubbleUntil - now) / 1000);
          const pop = age < .18 ? .3 + .78 * (1 - Math.pow(1 - age / .18, 3))
            : age < .28 ? 1.08 - .08 * ((age - .18) / .10) : 1;
          const fade = remain < .35 ? Math.max(0, remain / .35) : 1;
          speechBubble.scale.set(2.05 * pop, .86 * pop, 1);
          bubbleMat.opacity = fade;
        }
      }
      // Body & arm gestures (never overwrite an arm holding an item or box)
      const leftHeld = !!(butlerCarry.left || butlerCarry.crate);
      const rightHeld = !!(butlerCarry.right || butlerCarry.crate);
      if (butlerGesture && now < butlerGesture.endAt) {
        const gt = (now - butlerGesture.startAt) / 1000;
        if (butlerGesture.type === 'greet') {
          if (!rightHeld) {
            rightArmPivot.rotation.x = THREE.MathUtils.damp(rightArmPivot.rotation.x, -.55, 10, dt);
            rightArmPivot.rotation.z = THREE.MathUtils.damp(rightArmPivot.rotation.z, .72 + Math.sin(gt * 9.5) * .22, 12, dt);
            rightElbowPivot.rotation.x = THREE.MathUtils.damp(rightElbowPivot.rotation.x, -1.48 + Math.sin(gt * 9.5) * .24, 12, dt);
          } else head.rotation.x = Math.sin(gt * 7) * .12;
          if (!leftHeld) {
            leftArmPivot.rotation.x = THREE.MathUtils.damp(leftArmPivot.rotation.x, -.12, 10, dt);
            leftArmPivot.rotation.z = THREE.MathUtils.damp(leftArmPivot.rotation.z, -.08, 10, dt);
            leftElbowPivot.rotation.x = THREE.MathUtils.damp(leftElbowPivot.rotation.x, -.36, 10, dt);
          }
        } else if (butlerGesture.type === 'think') {
          if (!rightHeld) {
            rightArmPivot.rotation.x = THREE.MathUtils.damp(rightArmPivot.rotation.x, -.84, 10, dt);
            rightArmPivot.rotation.z = THREE.MathUtils.damp(rightArmPivot.rotation.z, -.34, 10, dt);
            rightElbowPivot.rotation.x = THREE.MathUtils.damp(rightElbowPivot.rotation.x, -1.66 + Math.sin(gt * 3) * .06, 10, dt);
          }
          if (!leftHeld) {
            leftArmPivot.rotation.x = THREE.MathUtils.damp(leftArmPivot.rotation.x, -.36, 10, dt);
            leftArmPivot.rotation.z = THREE.MathUtils.damp(leftArmPivot.rotation.z, .26, 10, dt);
            leftElbowPivot.rotation.x = THREE.MathUtils.damp(leftElbowPivot.rotation.x, -1.12, 10, dt);
          }
          head.rotation.z = Math.sin(gt * 2) * .12;
        } else if (butlerGesture.type === 'nod') {
          head.rotation.x = Math.sin(gt * 9) * .16;
          if (!rightHeld) {
            rightArmPivot.rotation.x = THREE.MathUtils.damp(rightArmPivot.rotation.x, -.48, 8, dt);
            rightArmPivot.rotation.z = THREE.MathUtils.damp(rightArmPivot.rotation.z, -.18, 10, dt);
            rightElbowPivot.rotation.x = THREE.MathUtils.damp(rightElbowPivot.rotation.x, -1.08, 10, dt);
          }
          if (!leftHeld) {
            leftArmPivot.rotation.x = THREE.MathUtils.damp(leftArmPivot.rotation.x, -.12, 8, dt);
            leftElbowPivot.rotation.x = THREE.MathUtils.damp(leftElbowPivot.rotation.x, -.30, 8, dt);
          }
        } else if (butlerGesture.type === 'beckon') {
          if (!rightHeld) {
            rightArmPivot.rotation.x = THREE.MathUtils.damp(rightArmPivot.rotation.x, -.76 + Math.sin(gt * 6) * .14, 10, dt);
            rightArmPivot.rotation.z = THREE.MathUtils.damp(rightArmPivot.rotation.z, .28 + Math.sin(gt * 6) * .14, 10, dt);
            rightElbowPivot.rotation.x = THREE.MathUtils.damp(rightElbowPivot.rotation.x, -1.05 + Math.sin(gt * 6) * .32, 10, dt);
          } else head.rotation.x = Math.sin(gt * 6) * .12;
          if (!leftHeld) {
            leftArmPivot.rotation.x = THREE.MathUtils.damp(leftArmPivot.rotation.x, -.16, 10, dt);
            leftElbowPivot.rotation.x = THREE.MathUtils.damp(leftElbowPivot.rotation.x, -.38, 10, dt);
          }
        } else if (butlerGesture.type === 'work') {
          if (!leftHeld) {
            leftArmPivot.rotation.x = THREE.MathUtils.damp(leftArmPivot.rotation.x, -.62 + Math.sin(gt * 8) * .18, 10, dt);
            leftElbowPivot.rotation.x = THREE.MathUtils.damp(leftElbowPivot.rotation.x, -.92 - Math.sin(gt * 8) * .22, 10, dt);
          }
          if (!rightHeld) {
            rightArmPivot.rotation.x = THREE.MathUtils.damp(rightArmPivot.rotation.x, -.62 - Math.sin(gt * 8) * .18, 10, dt);
            rightArmPivot.rotation.z = THREE.MathUtils.damp(rightArmPivot.rotation.z, 0, 10, dt);
            rightElbowPivot.rotation.x = THREE.MathUtils.damp(rightElbowPivot.rotation.x, -.92 + Math.sin(gt * 8) * .22, 10, dt);
          }
        } else if (butlerGesture.type === 'present') {
          if (!rightHeld) {
            rightArmPivot.rotation.x = THREE.MathUtils.damp(rightArmPivot.rotation.x, -.72, 10, dt);
            rightArmPivot.rotation.z = THREE.MathUtils.damp(rightArmPivot.rotation.z, .08, 10, dt);
            rightElbowPivot.rotation.x = THREE.MathUtils.damp(rightElbowPivot.rotation.x, -.68, 10, dt);
          }
          if (!leftHeld) {
            leftArmPivot.rotation.x = THREE.MathUtils.damp(leftArmPivot.rotation.x, -.28, 10, dt);
            leftElbowPivot.rotation.x = THREE.MathUtils.damp(leftElbowPivot.rotation.x, -.72, 10, dt);
          }
        }
      } else {
        butlerGesture = null;
        head.rotation.z = THREE.MathUtils.damp(head.rotation.z, 0, 10, dt);
      }
    };
    updateBubbleAndGesture();
    butlerWalkedThisFrame = false;
    try {

    // Auto-open nearby room doors when butler walks through
    for (const d of roomDoors) {
      if (butlerPath.length && d.floor === butlerFloor && !d.open && Math.hypot(butler.position.x - d.x, butler.position.z - d.z) < 2.65) {
        setDoorOpen(d, true, 4200);
      }
      if (d.autoCloseAt && now >= d.autoCloseAt) {
        if (Math.hypot(butler.position.x - d.x, butler.position.z - d.z) > 2.15 &&
            Math.hypot(camera.position.x - d.x, camera.position.z - d.z) > 2.4) {
          setDoorOpen(d, false);
        } else d.autoCloseAt = now + 1400;
      }
    }

    if (yieldToPlayer(dt,now)) { stopLegs(); return; }
    if(resumePoint) {
      const {path,...point}=resumePoint;
      if(path===butlerPath && path.length && Math.hypot(point.x-camera.position.x,point.z-camera.position.z)>.8)
        path.unshift(point);
      resumePoint=null;
    }
    const walkAlongPath = () => {
      if (butlerJump) {
        butlerJump.t = Math.min(1, butlerJump.t + dt / butlerJump.dur);
        const u = butlerJump.t;
        const x = THREE.MathUtils.lerp(butlerJump.from.x, butlerJump.to.x, u);
        const z = THREE.MathUtils.lerp(butlerJump.from.z, butlerJump.to.z, u);
        const y = THREE.MathUtils.lerp(butlerJump.from.y, butlerJump.to.y, u) + Math.sin(Math.PI * u) * 0.78;
        butler.position.set(x, y, z);
        faceToward(butlerJump.to.x, butlerJump.to.z);
        butlerWalkedThisFrame = true;
        if (u >= 1) {
          butlerJump = null;
          soundEngine.playEffect(butlerFloor < 0 ? 'step_stone' : 'step_wood', butler.position.clone(), { intensity: 0.9, maxDistance: 10 });
        }
        return false;
      }
      if (!butlerPath.length) return true;
      const step = butlerPath[0];
      const dx = step.x - butler.position.x;
      const dz = step.z - butler.position.z;
      const dist = Math.hypot(dx, dz);
      const speed=(butlerTask?(step.type?.startsWith('stairs')?3.25:4.35):1.28)*dt;
      if(step.type?.startsWith('stairs')&&Math.abs(groundY-butler.position.y)<1.35){
        const b=butler.position,d=Math.hypot(b.x-camera.position.x,b.z-camera.position.z);
        if(d<.54&&dx*(camera.position.x-b.x)+dz*(camera.position.z-b.z)>0){
          const side=step.type==='stairs1'?'x':'z';
          const low=side==='x'?1.32:-7.72,high=side==='x'?2.32:-6.83;
          const target=b[side]<camera.position[side]?low:high;
          b[side]+=THREE.MathUtils.clamp(target-b[side],-speed,speed);
          return false;
        }
      }
      if(!step.type?.startsWith('stairs')&&dist>.001){
        const stepBlocked=blockers({floor:butlerFloor,ignoreDoors:false}),k=Math.min(1,speed/dist);
        const checks=Math.max(2,Math.ceil(speed/.08));
        let hit=false;
        let hitX=butler.position.x, hitZ=butler.position.z;
        for(let ci=1;ci<=checks;ci++){
          const t=(ci/checks)*k;
          const tx=butler.position.x+dx*t, tz=butler.position.z+dz*t;
          if(stepBlocked(tx,tz)){hit=true;hitX=tx;hitZ=tz;break;}
        }
        if(hit){
          // 0. If already within reach of final tidy waypoint, accept arrival instead of nudging into furniture/wall padding
          if(butlerPath.length===1&&butlerTask?.phase==='tidy_walk'&&dist<=1.40){
            butlerPath.shift();
            return true;
          }
          // 1. Open any nearby closed room door blocking the path
          const nearbyClosed=roomDoors.find(d=>d.floor===butlerFloor&&!d.open&&(Math.hypot(butler.position.x-d.x,butler.position.z-d.z)<2.6||Math.hypot(hitX-d.x,hitZ-d.z)<1.3));
          if(nearbyClosed){
            setDoorOpen(nearbyClosed,true,4200);
            return false;
          }
          // 2. Close any open cabinet drawer blocking the walkway
          for(const d of [...openDrawers]){
            if(!d?.drawer||d.bin||d.floor!==butlerFloor)continue;
            const dp=d.drawer.getWorldPosition(new THREE.Vector3());
            if(Math.hypot(dp.x-hitX,dp.z-hitZ)<1.45){
              openDrawers.delete(d);
              butlerSay('前面柜门开着挡路了，我顺手关一下。',{duration:3000});
              return false;
            }
          }
          // 3. Physically shove/toss aside any movable blocking prop, decor, bin, or remote (except current target)
          if(now>(step.shoveCd||0)){
            const curTgt=butlerTask?.loose||butlerTask?.job?.currentTarget?.();
            const movableCandidates=[
              ...movableDecorProps,
              ...storage.floorItems(),
              ...bins.flatMap(b=>[b.body,b.cap]),
              ...extension.props,
              ...devices.remotes,
            ];
            let looseBlock=null,bestDist=Infinity;
            const seenCand=new Set();
            for(const e of movableCandidates){
              if(!e||seenCand.has(e)||e===curTgt||e.busy||e.physics||e.floor!==butlerFloor)continue;
              if(e.state!=='placed'&&e.state!=='stored')continue;
              seenCand.add(e);
              const p=e.group.getWorldPosition(new THREE.Vector3());
              const dHit=Math.hypot(p.x-hitX,p.z-hitZ);
              const dBut=Math.hypot(p.x-butler.position.x,p.z-butler.position.z);
              if(dHit<1.15||dBut<1.05){
                const score=Math.min(dHit,dBut);
                if(score<bestDist){bestDist=score;looseBlock=e;}
              }
            }
            if(looseBlock&&storage.shoveAway){
              step.shoveCd=now+300;
              const lp=looseBlock.group.getWorldPosition(new THREE.Vector3());
              const perpX=-dz/dist,perpZ=dx/dist;
              const outX=lp.x-butler.position.x,outZ=lp.z-butler.position.z;
              const sideSign=(perpX*outX+perpZ*outZ)>=0?1:-1;
              const sideX=perpX*sideSign+outX*0.35,sideZ=perpZ*sideSign+outZ*0.35;
              if(storage.shoveAway(looseBlock,sideX,sideZ,5.4)){
                butlerSay(`有「${looseBlock.item?.name||'东西'}」挡路，我先把它扔远点。`,{duration:3200});
                return false;
              }
            }
          }
          // 4. Repeated parabolic vault-jump over low obstacles (yMax <= 0.95)
          if(now>(step.jumpCd||0)){
            const lowHit=obstacles.find(ob=>ob.active&&ob.floor===butlerFloor&&(ob.yMax??3.2)<=.95&&Math.abs(hitX-ob.x)<ob.a+.14&&Math.abs(hitZ-ob.z)<ob.b+.14);
            if(lowHit){
              for(const jumpDist of [.95,1.25,1.55]){
                const landX=butler.position.x+(dx/dist)*jumpDist,landZ=butler.position.z+(dz/dist)*jumpDist;
                if(!stepBlocked(landX,landZ)){
                  step.jumpCd=now+620;
                  butlerJump={from:butler.position.clone(),to:new THREE.Vector3(landX,step.y,landZ),t:0,dur:.46};
                  butlerSay('我直接跳过去。',{duration:2200});
                  return false;
                }
              }
            }
          }
          // 4b. Player-style X/Z axis wall-sliding so butler glides smoothly along edges instead of stopping
          if(Math.abs(dx)>.05){
            const sx=butler.position.x+Math.sign(dx)*speed;
            if(!stepBlocked(sx,butler.position.z)){
              butler.position.x=sx;
              faceToward(step.x,step.z);
              butlerWalkedThisFrame=true;
              return false;
            }
          }
          if(Math.abs(dz)>.05){
            const sz=butler.position.z+Math.sign(dz)*speed;
            if(!stepBlocked(butler.position.x,sz)){
              butler.position.z=sz;
              faceToward(step.x,step.z);
              butlerWalkedThisFrame=true;
              return false;
            }
          }
          // 5. Escape slight overlap if already touching an obstacle
          if(stepBlocked(butler.position.x,butler.position.z)){
            const safe=findNearestClear(butler.position,stepBlocked,.95);
            if(safe){
              const sdx=safe.x-butler.position.x,sdz=safe.z-butler.position.z;
              const sd=Math.hypot(sdx,sdz);
              if(sd>.001){
                const mv=Math.min(speed,sd);
                butler.position.x+=(sdx/sd)*mv;
                butler.position.z+=(sdz/sd)*mv;
                butlerWalkedThisFrame=true;
                return false;
              }
            }
          }
          if(step.retry>now)return false;
          step.retry=now+180;
          const goalRoom = butlerFloor < 0 ? '地下室' : getRoomAt(step.x, step.z, butlerFloor);
          const sameRoomAccept = (x, z) => (butlerFloor < 0 ? '地下室' : getRoomAt(x, z, butlerFloor)) === goalRoom;
          if(stepBlocked(step.x,step.z)){
            const clearGoal=findNearestClear(step,stepBlocked,1.75,sameRoomAccept)||findNearestClear(step,stepBlocked,1.75);
            if(clearGoal){step.x=clearGoal.x;step.z=clearGoal.z;}
          }
          const path=detour(butler.position,step,stepBlocked,{step:.20,maxIter:8000,allowPartial:true,maxBestH:1.55,goalAccept:sameRoomAccept})
            || detour(butler.position,step,stepBlocked,{step:.30,maxIter:8000,allowPartial:true,maxBestH:2.2,goalAccept:sameRoomAccept});
          if(path){butlerPath.splice(0,1,...path);return !butlerPath.length}
          if(!step.since)step.since=now;
          const maxWait = butlerTask?.phase==='tidy_walk' ? 2500 : 4500;
          if(now-step.since>maxWait){
            if(butlerTask?.phase==='tidy_walk'){
              butlerPath=[];
              return true;
            }
            if(butlerTask) {
              butlerTask.result='通路受阻';
              butlerFace.setOverride('awkward',3400);
              const toDrop = new Set(clearButlerCarried());
              if (butlerTask.carryEntry) toDrop.add(butlerTask.carryEntry);
              for (const e of butlerTask.carried || []) if (e) toDrop.add(e);
              for (const e of toDrop) {
                const p = e.group.getWorldPosition(new THREE.Vector3()); p.y = butler.position.y + .01;
                storage.placeAtByButler(e, p, butlerFloor);
              }
              butlerTask.job?.cancel?.();
              mark(butlerTask.record, '通路受阻');
              butlerTask = null;
              files.notify('当前步骤通路受阻，继续处理后续任务。');
            }
            butlerPath=[];
          }
          return false;
        }
      }
      if (step.type === 'stairs2' && !trapOpen) {
        setTrapOpen(true);
        trapAutoClose = true;
      }
      if (dist <= speed) {
        const dy=step.y-butler.position.y;
        butler.position.set(step.x,butler.position.y+THREE.MathUtils.clamp(dy,-speed,speed),step.z);
        if(Math.abs(dy)>speed)return false;
        butlerFloor = step.floor;
        butlerPath.shift();
        if (step.type === 'stairs2' && trapAutoClose && floor >= 0) {
          setTrapOpen(false);
          trapAutoClose = false;
        }
        return !butlerPath.length;
      }
      const nx = butler.position.x + (dx / dist) * speed;
      const nz = butler.position.z + (dz / dist) * speed;
      let ny = butler.position.y;
      if (step.type === 'stairs1') {
        const t1 = THREE.MathUtils.clamp((2.6 - nz) / (2.6 - (-3.2)), 0, 1);
        ny = rise * t1;
        butlerFloor = t1 > .5 ? 1 : 0;
      } else if (step.type === 'stairs2') {
        const t2 = THREE.MathUtils.clamp((-4.25 - nx) / (-4.25 - (-8.6)), 0, 1);
        ny = -bmDepth * t2;
        butlerFloor = t2 > .5 ? -1 : 0;
      } else {
        ny = THREE.MathUtils.damp(butler.position.y, step.y, 10, dt);
      }
      faceToward(step.x, step.z);
      butler.position.set(nx,butler.position.y+THREE.MathUtils.clamp(ny-butler.position.y,-speed,speed),nz);
      butlerWalkedThisFrame = true;
      return false;
    };

    if (butlerTask) {
      const task = butlerTask;
      if(task.phase==='tv_wait'){stopLegs();return}
      if(task.phase==='ask_release'){
        if(storage.heldItem()!==task.entry){butlerTask=null;return}
        if(floor!==butlerFloor||butler.position.distanceTo(camera.position)>2.1){
          if(!butlerPath.length)butlerPath=planButlerPath(nearestNode(camera.position,floor),camera.position);
          walkAlongPath();return;
        }
        if(!task.asked){
          task.asked=true;task.until=now+12000;
          void requestConsent(task);
        }
        if(now>task.until||task.done){
          if(task.accept&&storage.heldItem()===task.entry)storage.offer(task.entry);
          waiting.add(task.entry);butlerTask=null;
          reclaim=task.room;
        }
        return;
      }
      if (task.phase === 'walk_to_node') {
        if (walkAlongPath()) {
          stopLegs();
          butlerTask = null;
          butlerWait = 3.0;
        }
      } else if (task.phase === 'sit_rest_walk') {
        if (walkAlongPath()) {
          stopLegs();
          butlerSeatedSpot = task.spot;
          resting = true;
          patrolEnabled = false;
          faceToward(task.spot.look[0], task.spot.look[1]);
          if (task.watchTv && task.spot.tvId) {
            const tvAct = {
              tv: task.spot.tvId,
              power: true,
              ...(task.query ? { query: task.query, url: 'https://search.bilibili.com/all?keyword=' + encodeURIComponent(task.query) } : {}),
            };
            void tvSystem.butlerControl(tvAct).catch(() => {});
          }
          butlerFace.setOverride('happy', 3200);
          butlerTask = null;
          butlerWait = 9999;
        }
      } else if (task.phase === 'solo_open_cabinet') {
        if (walkAlongPath()) {
          stopLegs();
          faceToward(task.cab.look[0], task.cab.look[1]);
          if (task.cab.open) openDrawer(task.furniture, task.shelf, true);
          butlerTask = null;
          butlerWait = 3.0;
        }
      } else if (task.phase === 'take_out_walk') {
        if (walkAlongPath()) {
          stopLegs();
          faceToward(task.cab.look[0], task.cab.look[1]);
          if (task.cab.open) openDrawer(task.furnKey, task.shelf, true);
          if (!task.explicitShelf) {
            for (let sIdx = 1; sIdx <= 4; sIdx++) {
              const dr = drawers.get(`${task.furnKey}:${sIdx}`);
              if (dr && !dr.stock && !dr.loading) loadSlot(dr, task.furnKey, sIdx, dr.count || 4, dr.mode);
            }
            for (const sh of [...bookcases, ...basementShelves]) {
              if (sh.key === task.furnKey && !sh.stock && !sh.loading) {
                loadSlot(sh, sh.key, sh.layer, 4, sh.mode);
              }
            }
          } else {
            const dr = drawers.get(`${task.furnKey}:${task.shelf}`);
            if (dr && !dr.stock && !dr.loading) loadSlot(dr, task.furnKey, task.shelf, dr.count || 4, dr.mode);
            if (!dr) {
              for (const sh of [...bookcases, ...basementShelves]) {
                if (sh.key === task.furnKey && !sh.stock && !sh.loading) {
                  loadSlot(sh, sh.key, sh.layer, 4, sh.mode);
                }
              }
            }
          }
          task.phase = 'take_out_open';
          task.timer = now + 950;
        }
      } else if (task.phase === 'take_out_open') {
        stopLegs();
        faceToward(task.cab.look[0], task.cab.look[1]);
        const targetDrawers = [];
        const mainDr = drawers.get(`${task.furnKey}:${task.shelf}`);
        if (mainDr) targetDrawers.push({ dr: mainDr, shelf: task.shelf });
        if (!task.explicitShelf) {
          for (let sIdx = 1; sIdx <= 4; sIdx++) {
            const d = drawers.get(`${task.furnKey}:${sIdx}`);
            if (d && !targetDrawers.some(x => x.dr === d)) targetDrawers.push({ dr: d, shelf: sIdx });
          }
          for (const sh of [...bookcases, ...basementShelves]) {
            if (sh.key === task.furnKey && !targetDrawers.some(x => x.dr === sh)) targetDrawers.push({ dr: sh, shelf: sh.layer || 1 });
          }
        }
        const loading = targetDrawers.some(({ dr }) => dr.loading);
        const loadedCount = targetDrawers.filter(({ dr }) => Array.isArray(dr.stock)).length;
        const ready = loadedCount > 0 && !loading;
        if ((ready && now >= task.timer - 350) || (!loading && now >= task.timer) || now >= task.timer + 1400) {
          const pool = [];
          const seen = new Set();
          for (const { dr, shelf: sNum } of targetDrawers) {
            if (!Array.isArray(dr.stock)) continue;
            for (const e of dr.stock) {
              if (!e || seen.has(e) || e.busy || e.state === 'held' || e.state === 'butler') continue;
              if (e.state === 'placed') continue;
              seen.add(e);
              pool.push({ entry: e, drawer: dr, shelf: sNum });
            }
          }
          if (task.random && pool.length > 1) {
            for (let i = pool.length - 1; i > 0; i--) {
              const j = Math.floor(Math.random() * (i + 1));
              [pool[i], pool[j]] = [pool[j], pool[i]];
            }
          }
          task.queue = pool.slice(0, task.perCab || task.count);
          if (!task.queue.length) {
            if (advanceTakeOutTask(task)) return;
            butlerSay(`「${furnishings[task.furnKey]?.name || task.furnKey}」里没有可取出的物品。`, { duration: 3200 });
            mark(task.record, '柜格为空');
            butlerTask = null;
            return;
          }
          task.phase = 'take_out_pull';
          task.nextPullAt = now;
        }
      } else if (task.phase === 'take_out_pull') {
        stopLegs();
        faceToward(task.cab.look[0], task.cab.look[1]);
        if (now < (task.nextPullAt || 0)) return;
        const item = task.queue.shift();
        if (!item) {
          if (advanceTakeOutTask(task)) return;
          const label = furnishings[task.furnKey]?.name || task.furnKey;
          const extra = task.spilled > 0 ? `，并打开抖落了 ${task.spilled} 份子文件` : '';
          butlerSay(`已从「${label}」取出 ${task.pulled} 件物品${extra}。`, { duration: 3600 });
          mark(task.record, `已取出 ${task.pulled} 件`);
          butlerTask = null;
          butlerWait = 2.5;
          return;
        }
        const { entry: e, drawer: itemDr, shelf: itemShelf } = item;
        if (task.cab.open && itemDr && !openDrawers.has(itemDr)) {
          openDrawer(task.furnKey, itemShelf || 1, true);
        }
        task.nextPullAt = now + 340;
        const hp = handWorldPos('right');
        let dirX = butler.position.x - task.cab.look[0];
        let dirZ = butler.position.z - task.cab.look[1];
        const dLen = Math.hypot(dirX, dirZ) || 1;
        dirX /= dLen; dirZ /= dLen;
        // Swing right arm outward while tossing
        rightArmPivot.rotation.x = -1.15;
        if (rightElbowPivot) rightElbowPivot.rotation.x = -.62;
        if (storage.butlerTossItem?.(e, hp, dirX, dirZ, butlerFloor, task.toss ? 2.4 : .9, task.toss)) {
          task.pulled++;
          if (task.openFolders && e.item?.source && storage.butlerUnpackToFloor) {
            storage.butlerUnpackToFloor(e, hp.clone(), dirX, dirZ, butlerFloor, 6, task.toss)
              .then(n => { if (n > 0) task.spilled += n; });
          }
        }
      } else if (task.phase === 'take_out_floor_walk') {
        const cur = task.floorQueue?.[0];
        if (!cur) {
          if (advanceTakeOutTask(task)) return;
          const n = task.unpackedCount || 0, sp = task.spilled || 0;
          butlerSay(n ? `已把地上 ${n} 个文件夹打开，抖落了 ${sp} 份子文件。` : '地上没有可继续打开的文件夹了。', { duration: 3600 });
          mark(task.record, n ? `已打开 ${n} 个` : '无可打开项');
          butlerTask = null;
          butlerWait = 2.5;
          return;
        }
        const cp = cur.group.getWorldPosition(new THREE.Vector3());
        const closeEnough = cur.floor === butlerFloor && Math.hypot(butler.position.x - cp.x, butler.position.z - cp.z) <= 1.25;
        if (closeEnough || walkAlongPath()) {
          stopLegs();
          faceToward(cp.x, cp.z);
          task.phase = 'take_out_floor_unpack';
          task.timer = now + 260;
          task.unpacking = false;
        }
      } else if (task.phase === 'take_out_floor_unpack') {
        const cur = task.floorQueue?.[0];
        if (!cur) { task.phase = 'take_out_floor_walk'; return; }
        if (now < task.timer) return;
        if (task.unpacking) return;
        task.unpacking = true;
        const cp = cur.group.getWorldPosition(new THREE.Vector3());
        const origin = cp.clone().add(new THREE.Vector3(0, .55, 0));
        let dirX = cp.x - butler.position.x, dirZ = cp.z - butler.position.z;
        const dLen = Math.hypot(dirX, dirZ) || 1;
        dirX /= dLen; dirZ /= dLen;
        rightArmPivot.rotation.x = -1.1;
        leftArmPivot.rotation.x = -1.0;
        if (rightElbowPivot) rightElbowPivot.rotation.x = -.62;
        if (leftElbowPivot) leftElbowPivot.rotation.x = -.62;
        storage.butlerUnpackToFloor(cur, origin, dirX, dirZ, cur.floor, 6, task.toss)
          .then(n => {
            task.floorQueue.shift();
            if (n > 0) {
              task.unpackedCount = (task.unpackedCount || 0) + 1;
              task.spilled = (task.spilled || 0) + n;
            }
            const next = task.floorQueue[0];
            if (next) {
              const np = next.group.getWorldPosition(new THREE.Vector3());
              butlerPath = planButlerPath(nearestNode(np, next.floor), np);
            } else butlerPath = [];
            task.unpacking = false;
            task.phase = 'take_out_floor_walk';
          });
      } else if (task.phase === 'take_out_prop_walk') {
        const cur = task.propQueue?.[0];
        if (!cur) {
          const n = task.tossedCount || 0;
          const kindLabel = task.targetType === 'clothes' ? '件衣服' : '件物品';
          butlerSay(n ? `已把 ${n} ${kindLabel}全部打乱扔到地上了。` : '这里没有可打乱的目标物品。', { duration: 3600 });
          mark(task.record, n ? `已打乱 ${n} 件` : '无可处理物品');
          butlerTask = null;
          butlerWait = 2.5;
          return;
        }
        const cp = cur.group.getWorldPosition(new THREE.Vector3());
        const closeEnough = cur.floor === butlerFloor && Math.hypot(butler.position.x - cp.x, butler.position.z - cp.z) <= 1.35;
        if (closeEnough || walkAlongPath()) {
          stopLegs();
          faceToward(cp.x, cp.z);
          task.phase = 'take_out_prop_toss';
          task.timer = now + 220;
        }
      } else if (task.phase === 'take_out_prop_toss') {
        const cur = task.propQueue?.[0];
        if (!cur) { task.phase = 'take_out_prop_walk'; return; }
        if (now < task.timer) return;
        task.propQueue.shift();
        cur.group.updateMatrixWorld?.(true);
        const cp = cur.group.getWorldPosition(new THREE.Vector3());
        const baseY = cur.floor < 0 ? -bmDepth : cur.floor * rise;
        const origin = cp.clone();
        origin.y = Math.max(origin.y, baseY + .85);
        // Toss outward away from wall/cabinet toward butler/room interior
        let dirX = butler.position.x - cp.x, dirZ = butler.position.z - cp.z;
        const dLen = Math.hypot(dirX, dirZ) || 1;
        dirX /= dLen; dirZ /= dLen;
        rightArmPivot.rotation.x = -1.18;
        if (rightElbowPivot) rightElbowPivot.rotation.x = -.60;
        cur.cloth?.onPick?.();
        if (storage.butlerTossItem?.(cur, origin, dirX, dirZ, cur.floor, task.toss ? 2.6 : 1.0, task.toss)) {
          task.tossedCount = (task.tossedCount || 0) + 1;
        }
        const next = task.propQueue[0];
        if (next) {
          const np = next.group.getWorldPosition(new THREE.Vector3());
          const stayClose = next.floor === butlerFloor && Math.hypot(butler.position.x - np.x, butler.position.z - np.z) <= 1.45;
          if (!stayClose) butlerPath = planButlerPath(nearestNode(np, next.floor), np);
          else butlerPath = [];
        } else butlerPath = [];
        task.phase = 'take_out_prop_walk';
      } else if (task.phase === 'toggle_door_walk') {
        if (walkAlongPath()) {
          stopLegs();
          setDoorOpen(task.door, task.open);
          butlerTask = null;
          butlerWait = 2.0;
        }
      } else if (task.phase === 'toggle_trapdoor_walk') {
        if (walkAlongPath()) {
          stopLegs();
          setTrapOpen(task.open);
          butlerTask = null;
          butlerWait = 2.0;
        }
      } else if (task.phase === 'play_music_walk') {
        if (walkAlongPath()) {
          stopLegs();
          if (task.target === 'study') faceToward(-6.47, -4.63);
          else faceToward(-8.92, .82);
          vinylSystem.playSongByButler(task.act);
          butlerTask = null;
          butlerWait = queue.length ? 0 : 2.0;
        }
      } else if (task.phase === 'projector_walk') {
        if (walkAlongPath()) {
          stopLegs();
          faceToward(-6.7, 6.68);
          if (task.act?.dim_lights) setRoomLights('卧室', false);
          devices.butlerProjector(task.act);
          butlerTask = null;
          butlerWait = queue.length ? 0 : 1.5;
        }
      } else if (task.phase === 'bin_control_walk') {
        if (walkAlongPath()) {
          stopLegs();
          const targets = task.index ? [bins[task.index - 1]].filter(Boolean) : bins;
          for (const b of targets) {
            if (!b?.shell || !b?.lid) continue;
            if (task.op === 'open' && !b.detached) {
              scene.attach(b.lid);
              b.lid.position.set(Math.min(6.1, Math.max(-8.7, b.shell.position.x + .95)), -bmDepth + .036, Math.min(3.0, b.shell.position.z));
              b.detached = true;
              if (b.cap) { b.cap.state = 'placed'; b.cap.floor = -1; b.cap.onFloor = true; }
              openDrawers.add(b);
              soundEngine.playEffect('bin_open', b.shell.getWorldPosition(new THREE.Vector3()), { intensity: .9 });
            } else if (task.op === 'close' && b.detached && b.cap?.state !== 'held' && !b.cap?.physics) {
              const tgtParent = b.floor < 0 ? basement : scene;
              tgtParent.add(b.lid);
              b.lid.position.copy(b.shell.position);
              b.lid.position.y += .542;
              b.lid.rotation.set(0, b.shell.rotation.y, 0);
              b.detached = false;
              if (b.cap) { b.cap.state = 'stored'; b.cap.onFloor = false; }
              openDrawers.delete(b);
              soundEngine.playEffect('bin_close', b.shell.getWorldPosition(new THREE.Vector3()), { intensity: .9 });
            }
          }
          butlerTask = null;
          butlerWait = queue.length ? 0 : 1.2;
        }
      } else if (task.phase === 'fold_clothes_walk') {
        if (walkAlongPath()) {
          stopLegs();
          for (const e of task.items || []) {
            if (e?.cloth) {
              e.cloth.setFoldProgress(1);
              if (e.cloth.foldedDims) Object.assign(e.dims, e.cloth.foldedDims);
            }
          }
          files.notify(`已叠好 ${task.items?.length || 0} 件衣物。`);
          butlerFace.setOverride('proud', 2400);
          butlerTask = null;
          butlerWait = queue.length ? 0 : 1.2;
        }
      } else if (task.phase === 'take_from_player_walk') {
        const distPlayer = Math.hypot(camera.position.x - butler.position.x, camera.position.z - butler.position.z);
        const dyPlayer = Math.abs(butler.position.y - (groundY + jumpOffset));
        if (butlerFloor === floor && distPlayer < 2.05 && dyPlayer < .9) {
          butlerPath = [];
          stopLegs();
          faceToward(camera.position.x, camera.position.z);
          const inHand = storage.heldItem();
          if (inHand) {
            storage.offer(inHand);
            if (task.after === 'move' && task.to_room) {
              butlerTask = null;
              house.moveItems({ item_name: inHand.item?.name || '', to_room: task.to_room });
              return;
            }
            butlerTask = null;
            house.tidyRoom('all', { confirmed: true, item_name: inHand.item?.name || '' });
            return;
          }
          files.notify('主人手上目前没有物品。');
          butlerTask = null;
        } else {
          const onStairStep = butlerPath[0]?.type === 'stairs1' || butlerPath[0]?.type === 'stairs2';
          if (!onStairStep && now >= (task.repathAt || 0)) {
            task.repathAt = now + 700;
            butlerPath = planButlerPath(nearestNode(camera.position, floor), { x: camera.position.x, z: camera.position.z });
          }
          walkAlongPath();
        }
      } else if (task.phase === 'tv_control_walk') {
        if (walkAlongPath()) {
          stopLegs();
          const isUtil = task.act.tv === 'utility';
          faceToward(isUtil ? 9.72 : -6.4, isUtil ? -4.2 : .30);
          const runner=task.act.type==='tv_interact'?tvSystem.butlerInteract(task.act):tvSystem.butlerControl(task.act);
          task.phase='tv_wait';
          void runner.then(()=>task.result='设备已响应',()=>{task.result='网页未找到可操作的媒体或访问受限';files.notify(task.result)})
            .finally(()=>{
              if(butlerTask!==task)return;
              mark(task.record,task.result);butlerTask=null;
              if(task.result!=='设备已响应'){
                files.notify(task.result);
                void fetch('/api/outcome',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:task.result})})
                  .then(r=>r.json()).then(r=>{if(r.say&&!talking&&!butlerTask)butlerSay(r.say)}).catch(()=>{});
                while(queue[0]?.record?.action==='tv_interact')mark(queue.shift().record,'前置步骤未成功');
              }
            });
        }
      } else if (task.phase === 'summon_to_player') {
        const distPlayer = Math.hypot(camera.position.x - butler.position.x, camera.position.z - butler.position.z);
        const dyPlayer = Math.abs(butler.position.y - (groundY + jumpOffset));
        if (butlerFloor === floor && distPlayer < 1.95 && dyPlayer < .9) {
          butlerPath = [];
          stopLegs();
          faceToward(camera.position.x, camera.position.z);
          if (!queue.length) focusButler();
          butlerTask = null;
          butlerWait = queue.length ? 0 : 8.0;
        } else {
          const onStairStep = butlerPath[0]?.type === 'stairs1' || butlerPath[0]?.type === 'stairs2';
          if (!onStairStep && now >= (task.repathAt || 0)) {
            task.repathAt = now + 700;
            const playerNode = nearestNode(camera.position, floor);
            butlerPath = planButlerPath(playerNode, { x: camera.position.x, z: camera.position.z });
          }
          walkAlongPath();
        }
      } else if (task.phase === 'guiding_to_cabinet') {
        const distPlayer = Math.hypot(camera.position.x - butler.position.x, camera.position.z - butler.position.z);
        if (butlerFloor === floor && distPlayer > 5.8 && butlerPath.length > 0 && butlerPath[0].type === 'walk') {
          stopLegs();
          faceToward(camera.position.x, camera.position.z);
          if (!waitedNotice) {
            waitedNotice = true;
          }
          torso.userData.floor = head.userData.floor = butlerFloor;
          return;
        }
        waitedNotice = false;
        if (walkAlongPath()) {
          stopLegs();
          faceToward(task.cab.look[0], task.cab.look[1]);
          if (task.cab.open) openDrawer(task.furniture, task.shelf, true);
          butlerTask = null;
          butlerWait = 3.5;
        }
      } else if (task.phase === 'fetch_to_cabinet') {
        if (walkAlongPath()) {
          stopLegs();
          faceToward(task.cab.look[0], task.cab.look[1]);
          task.phase = 'fetch_opening';
          task.timer = now + (task.cab.open ? 600 : 250);
          if (task.cab.open) openDrawer(task.furniture, task.shelf, true);
        }
      } else if (task.phase === 'fetch_opening') {
        stopLegs();
        faceToward(task.cab.look[0], task.cab.look[1]);
        if (now >= task.timer) {
          if(task.loose){
            const p=task.loose.group.getWorldPosition(new THREE.Vector3());
            if(!['placed','stored'].includes(task.loose.state)||task.loose.physics||task.loose.floor!==butlerFloor||Math.hypot(p.x-butler.position.x,p.z-butler.position.z)>2.6){
              task.result='目标已移动';butlerTask=null;return;
            }
            task.loose.cloth?.onPick?.();
            task.carryEntry=storage.prepareButlerCarry(task.loose)||storage.createItem(task.itemInfo,shelfSource(task));
          }else{
            task.carryEntry=storage.createItem(task.itemInfo,shelfSource(task));
          }
          if(!task.carryEntry) {
            task.result='未取到，物品正在使用';
            files.notify('这份物品正在使用，暂时不能取走。');
            butlerTask=null;
            return;
          }
          setButlerCarried(task.carryEntry);
          task.phase = 'fetch_picking';
          task.timer = now + 400;
        }
      } else if (task.phase === 'fetch_picking') {
        stopLegs();
        if (now >= task.timer) {
          if(task.cab.open)closeFurnitureDrawers(task.furniture);
          if(task.device){
            const projector=task.device==='projector';
            butlerPath=planButlerPath(projector?'f1_night':'bm_vinyl',projector?{x:-8.25,z:6.4}:undefined);
            task.phase='load_media';return;
          }
          task.phase = 'fetch_to_player';
          task.repathAt = now + 700;
          const playerNode = nearestNode(camera.position, floor);
          butlerPath = planButlerPath(playerNode, { x: camera.position.x, z: camera.position.z });
        }
      }else if(task.phase==='load_media'){
        if(!walkAlongPath())return;
        const target=devices.slots[task.device];
        faceToward(target.x,target.z);
        setButlerCarried(null);
        if(!devices.load(task.device,task.carryEntry)){
          storage.placeAtByButler(task.carryEntry,{...butler.position,y:butler.position.y+.01},butlerFloor);
          task.result='设备已有介质';
        }
        butlerTask=null;
      } else if (task.phase === 'fetch_to_player') {
        const distPlayer = Math.hypot(camera.position.x - butler.position.x, camera.position.z - butler.position.z);
        const dyPlayer = Math.abs(butler.position.y - (groundY + jumpOffset));
        if (butlerFloor === floor && distPlayer < 2.05 && dyPlayer < .9) {
          butlerPath = [];
          stopLegs();
          faceToward(camera.position.x, camera.position.z);
          if (!queue.length) focusButler();
          task.phase = 'fetch_confirm_offer';
          task.offerAt = now;
          const itemName = task.carryEntry?.item?.name || '这件物品';
          butlerFace.setOverride('happy', 6000);
          butlerGesture = { type: 'present', startAt: now, endAt: now + 6000 };
          butlerSay(`主人，您要的是「${itemName}」吗？`, { duration: 15000 });
          files.onButlerOffer?.({
            name: itemName,
            accept: () => resolveButlerOffer(true),
            reject: () => resolveButlerOffer(false),
          });
        } else {
          const onStairStep = butlerPath[0]?.type === 'stairs1' || butlerPath[0]?.type === 'stairs2';
          if (!onStairStep && now >= (task.repathAt || 0)) {
            task.repathAt = now + 700;
            const playerNode = nearestNode(camera.position, floor);
            butlerPath = planButlerPath(playerNode, { x: camera.position.x, z: camera.position.z });
          }
          walkAlongPath();
        }
      } else if (task.phase === 'fetch_confirm_offer') {
        stopLegs();
        faceToward(camera.position.x, camera.position.z);
        if (now - (task.offerAt || now) > 45000) {
          resolveButlerOffer(false);
        }
      } else if (task.phase === 'tidy_walk') {
        const done=task.job.tick(dt,walkAlongPath,faceToward,stopLegs);
        if(done){
          if(done.skipped)task.result='部分完成，有物品正在使用';
          else butlerFace.setOverride('proud',2800);
          butlerTask=null;butlerWait=1.5;
        }
      } else if (task.phase === 'move_pickup_walk') {
        const cur = task.items[0];
        if (!cur) {
          if (task.carried?.length) {
            butlerPath = planButlerPath(task.dest.node);
            task.phase = 'move_carry_walk';
          } else butlerTask = null;
          return;
        }
        const closeEnough = cur.floor === butlerFloor &&
          Math.hypot(butler.position.x - cur.group.position.x, butler.position.z - cur.group.position.z) < 1.45;
        if (closeEnough || walkAlongPath()) {
          if(!closeEnough||cur.physics||cur.state==='held'){task.items.shift();return}
          if(!task.reach){task.reach=now+370;return}
          if(now<task.reach)return;
          task.reach=0;
          butlerPath = [];
          stopLegs();
          faceToward(cur.group.position.x, cur.group.position.z);
          task.carried ??= [];
          const picked = task.items.shift();
          const carried = storage.prepareButlerCarry(picked);
          if (carried) {
            const slot = addButlerCarried(carried, 'right');
            if (slot) {
              task.carried.push(carried);
              task.carryEntry = carried;
            } else {
              task.items.unshift(picked);
            }
          }
          if (!task.carried.length) {
            if (!task.items.length) { butlerTask = null; return; }
            const next = task.items[0];
            butlerPath = planButlerPath(nearestNode(next.group.position, next.floor), { x: next.group.position.x, z: next.group.position.z });
            return;
          }
          butlerPath = planButlerPath(task.dest.node);
          task.phase = 'move_carry_walk';
        }
      } else if (task.phase === 'move_fetch_to_cabinet') {
        if (walkAlongPath()) {
          stopLegs();
          faceToward(task.cab.look[0], task.cab.look[1]);
          task.phase = 'move_fetch_opening';
          task.timer = now + (task.cab.open ? 600 : 250);
          if (task.cab.open) openDrawer(task.furniture, task.shelf, true);
        }
      } else if (task.phase === 'move_fetch_opening') {
        stopLegs();
        faceToward(task.cab.look[0], task.cab.look[1]);
        if (now >= task.timer) {
          task.carryEntry=storage.createItem(task.itemInfo,shelfSource(task));
          if(!task.carryEntry) {
            task.result='未取到，物品正在使用';
            files.notify('这份物品正在使用，暂时不能取走。');
            butlerTask=null;
            return;
          }
          task.carried = [task.carryEntry];
          setButlerCarried(task.carryEntry);
          if (task.cab.open) closeFurnitureDrawers(task.furniture);
          butlerPath = planButlerPath(task.dest.node);
          task.phase = 'move_carry_walk';
        }
      } else if (task.phase === 'move_carry_walk') {
        if (walkAlongPath()) {
          stopLegs();
          faceToward(task.dest.x, task.dest.z);
          clearButlerCarried();
          const toPlace = task.carried?.length ? task.carried.splice(0) : (task.carryEntry ? [task.carryEntry] : []);
          task.carryEntry = null;
          for (const entry of toPlace) {
            storage.placeAtByButler(entry, task.dest, task.dest.floor, task.movedCount++, task.dest.axis);
          }
          if (task.items && task.items.length > 0) {
            const next = task.items[0];
            butlerPath = planButlerPath(nearestNode(next.group.position, next.floor), { x: next.group.position.x, z: next.group.position.z });
            task.phase = 'move_pickup_walk';
          } else {
            files.notify(`管家已把 ${task.movedCount} 件物品放到${task.dest.label}。`);
            butlerFace.setOverride('proud', 2800);
            butlerTask = null;
            butlerWait = 2.0;
          }
        }
      }
      return;
    }

    if (!patrolEnabled || delayUntil>now || queue.length) { stopLegs(); return; }
    if ((talking || butlerThinking) && !butlerPath.length) {
      stopLegs();
      faceToward(camera.position.x, camera.position.z);
      return;
    }

    if (butlerPath.length) {
      if (walkAlongPath()) {
        stopLegs();
        butlerWait = (talking || butlerThinking) ? 0 : 1.2 + Math.random() * 1.4;
      }
    } else {
      stopLegs();
      butlerWait -= dt;
      if (butlerWait <= 0) {
        const choices = patrolStops.filter(id => id !== butlerLastStop);
        resting=Math.random()<.18&&!seatedSeat;
        butlerLastStop = resting?'f0_liv_in':choices[Math.floor(Math.random() * choices.length)];
        butlerPath = planButlerPath(butlerLastStop,resting?{x:-5.55,z:4.89}:undefined);
      }
    }
    } finally {
      const skipArm = butlerTask?.phase === 'tidy_walk' ? (butlerTask.job?.activeArm?.() || null) : null;
      const activeRestSpot = butlerSeatedSpot || (resting ? butlerRestSpots['客厅'] : null);
      const sit = !!(activeRestSpot && !butlerPath.length && !butlerTask && butlerFloor === activeRestSpot.floor && Math.hypot(butler.position.x - activeRestSpot.x, butler.position.z - activeRestSpot.z) < 0.35);
      if (sit) faceToward(activeRestSpot.look[0], activeRestSpot.look[1]);
      const bend=butlerTask?.job?.bend?.()||((butlerTask?.loose&&butlerTask.phase==='fetch_opening'||butlerTask?.reach)?1:0);
      const running=!!butlerTask;
      butlerWalkPhase=pose(dt,previous.distanceTo(butler.position),running,bend,sit);
      if(butlerWalkedThisFrame){
        const bStepIdx=Math.floor(butlerWalkPhase/Math.PI);
        if(bStepIdx!==lastButlerStepIdx){
          lastButlerStepIdx=bStepIdx;
          soundEngine.playEffect(butlerFloor<0?'step_stone':'step_wood',
            new THREE.Vector3(butler.position.x,butler.position.y+.05,butler.position.z),
            {intensity:running?0.72:0.45,maxDistance:10});
        }
      }
      applyButlerCarryPose(dt,butlerWalkedThisFrame,skipArm,running);
      if(!butlerGesture){
        head.rotation.x=THREE.MathUtils.damp(head.rotation.x,(butlerWalkedThisFrame&&running)?-.22:0,10,dt);
      }
      const workingFace=bend>.15||['tidy_walk','fetch_opening','move_pickup_walk','play_music_walk','tv_control_walk'].includes(butlerTask?.phase);
      const onStairPlayer1 = camera.position.x >= 1.0 && camera.position.x <= 2.6 && camera.position.z >= -3.25 && camera.position.z <= 2.65;
      const onStairPlayer2 = camera.position.x >= -8.65 && camera.position.x <= -4.20 && camera.position.z >= -8.05 && camera.position.z <= -6.45;
      const butlerFaceVisible = butlerFloor === floor || onStairPlayer1 || onStairPlayer2 || (floor < 0 && trapOpen) || (floor === 0 && butlerFloor === 1 && Math.abs(camera.position.x) < 2.88);
      butlerFace.update(dt,now,{
        visible:butlerFaceVisible,
        thinking:butlerThinking,
        speaking:speechBubble.visible&&!butlerThinking,
        talking,
        sitting:sit,
        working:workingFace,
        running:running&&butlerWalkedThisFrame,
        greet:butlerGesture?.type==='greet',
      });
      torso.userData.floor = head.userData.floor = butlerFloor;
    }
  }

  const skipBatchRoots = [
    butler, camera, scene.getObjectByName('player-avatar'), trapHingeN, trapHingeS, turntablePlatter, tonearmPivot,
    vinylConsole?.screenMesh?.parent?.parent, studyConsole?.screenMesh,
    ...roomDoors.map(d => d.hinge),
    ...galleryDoors.map(g => g.hinge),
    ...bins.flatMap(b => [b.shell, b.lid]),
    ...[...drawers.values()].flatMap(d => [d.drawer, d.lid]),
    ...mirrorManager.list.map(m => m.mesh),
    ...movableDecorProps.map(p => p?.group),
    ...extension.props.map(p => p?.group),
    ...devices.remotes.map(r => r?.group),
    tvSystem.getScreenMesh('living'), tvSystem.getScreenMesh('utility'),
  ].filter(Boolean);
  batchArchitecture([scene,upper,basement],objects,panels,skipBatchRoots);
  const roomVisibility=closedRooms(scene,roomDoors);
  let lastPanelsLen = -1;
  let panelsDirty = true;
  let lastAimAt = 0, lastAimFloor = -99, lastAimLocked = false;
  let lastAimCamX = 0, lastAimCamY = 0, lastAimCamZ = 0, lastAimRx = 0, lastAimRy = 0;
  let lastAimCurX = -99, lastAimCurY = -99;
  renderer.setAnimationLoop(now => {
    const dt = Math.max(0,Math.min((now - last) / 1000, .06));
    adaptResolution(dt);
    last = now;
    const onStair1 = camera.position.x >= 1.0 && camera.position.x <= 2.6 && camera.position.z >= -3.25 && camera.position.z <= 2.65;
    const onStair2 = camera.position.x >= -8.65 && camera.position.x <= -4.20 && camera.position.z >= -8.05 && camera.position.z <= -6.45;
    upper.visible=floor===1||onStair1||(floor===0&&(camera.position.z>8.2||Math.abs(camera.position.x)<2.88));
    const inStorageRoom1F = floor === 0 && camera.position.x < -2.2 && camera.position.z < -2.0;
    basement.visible = floor < 0 || trapOpen || onStair2 || inStorageRoom1F;
    syncRoomLightVisibility();
    const prevTrapAngle = trapAngle;
    trapAngle = THREE.MathUtils.damp(trapAngle, trapOpen ? 1.50 : 0, 4.2, dt);
    if (Math.abs(trapAngle - prevTrapAngle) > 1e-4) panelsDirty = true;
    trapHingeN.rotation.x = -trapAngle;
    trapHingeS.rotation.x = trapAngle;

    let anyPanelMoving = panelsDirty || panels.length !== lastPanelsLen;
    panelsDirty = false;
    for (const d of roomDoors) {
      const targetAngle = d.open ? d.openDir * 1.55 : 0;
      const nextAngle = THREE.MathUtils.damp(d.angle, targetAngle, 4.0, dt);
      if (Math.abs(nextAngle - d.angle) > 1e-4) anyPanelMoving = true;
      d.angle = nextAngle;
      d.hinge.rotation.y = d.angle;
    }
    for (const drawer of drawers.values()) {
      if (drawer.key === 'gallery' || drawer.bin || drawer.extra) continue;
      const distance = openDrawers.has(drawer) ? .46 : 0;
      if (drawer.lid) {
        if (drawer.fridgeDoor) {
          const nv = THREE.MathUtils.damp(drawer.lid.rotation.y, distance ? -1.52 : 0, 10, dt);
          if (Math.abs(nv - drawer.lid.rotation.y) > 1e-4) anyPanelMoving = true;
          drawer.lid.rotation.y = nv;
        } else if (drawer.key === 'safe') {
          const nv = THREE.MathUtils.damp(drawer.lid.rotation.y, distance ? -1.38 : 0, 10, dt);
          if (Math.abs(nv - drawer.lid.rotation.y) > 1e-4) anyPanelMoving = true;
          drawer.lid.rotation.y = nv;
        } else {
          const nv = THREE.MathUtils.damp(drawer.lid.rotation.x, distance ? -1.48 : 0, 10, dt);
          if (Math.abs(nv - drawer.lid.rotation.x) > 1e-4) anyPanelMoving = true;
          drawer.lid.rotation.x = nv;
        }
        continue;
      }
      const nz = THREE.MathUtils.damp(drawer.drawer.position.z, drawer.z + distance * (drawer.direction || 1), 12, dt);
      if (Math.abs(nz - drawer.drawer.position.z) > 1e-4) anyPanelMoving = true;
      drawer.drawer.position.z = nz;
    }
    for (const { hinge, side, bay } of galleryDoors) {
      const bayOpen = openDrawers.has(drawers.get('gallery:' + bay)) || (bay == null && isGalleryOpen());
      const galTarget = bayOpen ? 1.55 : 0;
      const nv = THREE.MathUtils.damp(hinge.rotation.y, side * galTarget, 11, dt);
      if (Math.abs(nv - hinge.rotation.y) > 1e-4) anyPanelMoving = true;
      hinge.rotation.y = nv;
    }
    if (floor === 1) {
      for (let layer = 1; layer <= 4; layer++) {
        loadSlot(drawers.get('gallery:' + layer), 'gallery', layer, 4, 'binders');
      }
    }
    if (floor === 1 && camera.position.z < -3.0 && camera.position.x < -2.3) {
      for (const shelf of bookcases) {
        shelf.openShelf = true;
        loadSlot(shelf, 'study', shelf.layer, 4, 'binders');
      }
    }
    if (floor < 0 || trapOpen) {
      let triggered = 0;
      for (const shelf of basementShelves) {
        if (!shelf.loading && (!shelf.stock || shelf.dirty)) {
          loadSlot(shelf, shelf.key, shelf.layer, 4, shelf.mode);
          if (++triggered >= 2) break;
        }
      }
    }
    for (let i = pendingLoads.length - 1; i >= 0; i--) {
      if (now >= pendingLoads[i].time) {
        const { drawer, key, shelf, count } = pendingLoads.splice(i, 1)[0];
        if (!openDrawers.has(drawer)) continue;
        if (key === 'gallery') {
          for (let layer = 1; layer <= count; layer++) loadSlot(drawers.get(key + ':' + layer), key, layer, count, 'binders');
        } else loadSlot(drawer, key, shelf, count);
      }
    }

    if (anyPanelMoving) {
      lastPanelsLen = panels.length;
      for (const {mesh,bounds} of panels) {
        mesh.updateWorldMatrix(true,false);
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        bounds.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
      }
    }
    storage.updateAlbum(dt);
    storage.updatePhysics(dt);
    tvSystem.tick(now, camera, seatedSeat?.tvId || null, acousticWalls, roomDoors);
    if (Math.abs(camera.fov - seatTargetFov) > .05) {
      camera.fov = THREE.MathUtils.damp(camera.fov, seatTargetFov, 9, dt);
      camera.updateProjectionMatrix();
    }
    if (turntablePlatter && tonearmPivot) {
      const spinning = vinylSystem.isSpinning();
      if (spinning) turntablePlatter.rotation.y -= dt * 3.4;
      tonearmPivot.rotation.y = THREE.MathUtils.damp(tonearmPivot.rotation.y, spinning ? .38 : 0, 8, dt);
      if (turntableLedMat) {
        turntableLedMat.color.set(spinning ? '#5ef29d' : '#c04438');
        turntableLedMat.emissive.set(spinning ? '#3bd17c' : '#601812');
        turntableLedMat.emissiveIntensity = spinning ? 1.8 : .7;
      }
    }
    if (vinylConsole && basement.visible) vinylConsole.update(dt, now, vinylSystem.getConsoleState('vinyl'));
    if (studyConsole) studyConsole.tick(upper.visible && floor === 1);
    // Live free-walk cursor tracking on TV screen while holding any universal remote
    let aimedTv=null;
    if (!seatedSeat && !vinylFocused && !studyFocused && !talking && !storage.isReading()) {
      if (holdingRemote()) {
        const locked = document.pointerLockElement === canvas;
        look.setFromCamera(locked ? center : cursor, camera);
        let best = null;
        for (const rtv of ['living', 'utility']) {
          const scr = tvSystem.getScreenMesh(rtv);
          if (!scr) continue;
          const hits = look.intersectObject(scr, false);
          if (hits[0]?.uv && hits[0].distance <= 9.5 && (!best || hits[0].distance < best.dist)) {
            best = { tvId: rtv, uv: hits[0].uv, dist: hits[0].distance };
          }
        }
        if (best) {
          aimedTv=best.tvId;
          tvSystem.handleScreenPointer(best.tvId, best.uv, 'move');
          tvSystem.setCursorVisible(best.tvId === 'living' ? 'utility' : 'living', false);
        } else {
          tvSystem.setCursorVisible('living', false);
          tvSystem.setCursorVisible('utility', false);
        }
      }
    }
    updateHistoryBar(aimedTv);

    if (camGlide) {
      camGlide.t = Math.min(1, camGlide.t + dt / camGlide.dur);
      const e = 1 - Math.pow(1 - camGlide.t, 3);
      camera.position.lerpVectors(camGlide.fromPos, camGlide.toPos, e);
      camera.rotation.x = THREE.MathUtils.lerp(camGlide.fromRotX, camGlide.toRotX, e);
      camera.rotation.y = THREE.MathUtils.lerp(camGlide.fromRotY, camGlide.toRotY, e);
      if (camGlide.t >= 1) {
        const done = camGlide.onDone;
        camGlide = null;
        done?.();
      }
    }
    const lockedView = !!(seatedSeat || devices.ui.open || vinylFocused || studyFocused || camGlide || butlerPov);
    const wantCrouch = !lockedView && !talking && !storage.isReading() && (active.has('ControlLeft') || active.has('ControlRight'));
    crouchBlend = THREE.MathUtils.damp(crouchBlend, wantCrouch ? 1 : 0, 12, dt);
    const eyeHeight = 1.68 - crouchBlend * 0.58;
    const sideways = lockedView ? 0 : Number(active.has('KeyD') || active.has('ArrowRight')) - Number(active.has('KeyA') || active.has('ArrowLeft'));
    const forward = lockedView ? 0 : Number(active.has('KeyW') || active.has('ArrowUp')) - Number(active.has('KeyS') || active.has('ArrowDown'));
    updateCharge();
    if (!lockedView) updateLook(dt);
    const yaw = camera.rotation.y;
    beforeWalk.copy(camera.position);
    if (!lockedView && (sideways || forward)) {
      const moveRate = THREE.MathUtils.lerp(3.2, 1.72, crouchBlend);
      const speed = moveRate * dt / Math.max(1, Math.hypot(sideways, forward));
      move(camera.position.x + (sideways * Math.cos(yaw) - forward * Math.sin(yaw)) * speed,
        camera.position.z - (sideways * Math.sin(yaw) + forward * Math.cos(yaw)) * speed);
      if (jumpOffset <= landingHeight() + .02) {
        playerStepTimer -= dt;
        if (playerStepTimer <= 0) {
          playerStepTimer = THREE.MathUtils.lerp(.44, .56, crouchBlend);
          const px = camera.position.x, pz = camera.position.z;
          const onStair = onStair1 || onStair2;
          const onRug = floor === 0 && ((px > -9.1 && px < -3.7 && pz > 1.2 && pz < 6.4) || (px > 3.8 && px < 9.0 && pz > -6.6 && pz < -2.0));
          const stepSfx = onStair ? 'step_stair' : onRug ? 'step_rug' : (floor < 0 || Math.abs(px) < 1.16) ? 'step_stone' : 'step_wood';
          soundEngine.playEffect(stepSfx, camera.position, { self: true, intensity: THREE.MathUtils.lerp(0.72, 0.36, crouchBlend) });
        }
      }
    } else {
      playerStepTimer = 0.08;
    }

    if (!lockedView) {
      extension.tick(dt,butler,butlerFloor);
      carry.tick();
      simulateFloor(dt,camera.position,beforeWalk,floor,groundY,jumpOffset,butler.position,butlerFloor);
      const prevFeetY = groundY + jumpOffset;
      const curGroundY = floorSurfaceY(camera.position.x, camera.position.z, prevFeetY, jumpOffset > 0.05 ? 0.04 : 0.25);
      if (Math.abs(curGroundY - groundY) > 1e-4) {
        jumpOffset = Math.max(0, prevFeetY - curGroundY);
        groundY = curGroundY;
      }
      floor = deriveFloor(groundY + jumpOffset);
      const support = landingHeight();
      if (jumpOffset > support + 0.001 || jumpVel !== 0 || support > 0) {
        lastJumpVel = jumpVel;
        jumpVel -= 14.0 * dt;
        let nextFeetY = groundY + jumpOffset + jumpVel * dt;
        for(const {bounds:b,level} of panels)if(level===floor && jumpVel>0 && b.min.y>=prevFeetY+1.79 &&
          camera.position.x>b.min.x-.18&&camera.position.x<b.max.x+.18&&camera.position.z>b.min.z-.18&&camera.position.z<b.max.z+.18&&nextFeetY+1.8>b.min.y){
          nextFeetY=b.min.y-1.8;jumpVel=0;
        }
        const ceilFootY = prevFeetY < -0.15
          ? (onStair2 && trapOpen ? rise - 1.95 : -bmDepth + 1.8)
          : (prevFeetY < rise - 0.15 && !onStair1) ? rise - 1.95
          : rise + 1.25;
        // Only stop upward velocity hitting a ceiling from BELOW — never teleport downward!
        if (jumpVel > 0 && prevFeetY <= ceilFootY + 0.05 && nextFeetY > ceilFootY) {
          nextFeetY = ceilFootY;
          jumpVel = 0;
        }
        const floorLandingY = groundY + support;
        if (nextFeetY <= floorLandingY) {
          if (lastJumpVel < -1.8) {
            soundEngine.playEffect('land', camera.position, { self: true, intensity: Math.min(1.2, Math.abs(lastJumpVel) / 6.0) });
          }
          nextFeetY = floorLandingY;
          jumpVel = 0;
          lastJumpVel = 0;
        }
        jumpOffset = Math.max(0, nextFeetY - groundY);
        floor = deriveFloor(nextFeetY);
      }
      camera.position.y = eyeHeight + groundY + jumpOffset;
    }
    const cStr = crouchBlend > 0.5 ? '1' : '0';
    if (canvas.dataset.crouch !== cStr) canvas.dataset.crouch = cStr;
    const eStr = eyeHeight.toFixed(2);
    if (canvas.dataset.eyeHeight !== eStr) canvas.dataset.eyeHeight = eStr;

    if (!reaction.active && !butlerTask && queue.length && now>=delayUntil) queue.shift()();
    const running=butlerTask;
    const playerCurRoom = floor < 0 ? '地下室' : getRoomAt(camera.position.x, camera.position.z, floor);
    const targetExposure = !lightsOn ? .78 : (roomLightState.get(playerCurRoom) === false ? .86 : 1.24);
    renderer.toneMappingExposure = THREE.MathUtils.damp(renderer.toneMappingExposure, targetExposure, 5, dt);
    devices.tick(roomLightState.get('卧室') !== false, upper.visible && floor === 1);
    stepButler(dt, now);
    if(running?.record && running!==butlerTask)mark(running.record,running.result||'已完成');
    showWork(now);
    if(!reaction.active&&!talking&&!butlerTask&&!queue.length&&now>=nextIdleCheck){
      nextIdleCheck=now+1800;
      if(reclaim){const room=reclaim;reclaim=null;house.tidyRoom(room,{confirmed:true})}
      else if(patrolEnabled)house.tidyRoom('all',{idle:true});
    }
    const pose = reaction.active ? (reaction.down?butler.userData.pose:"stagger") : butlerTask ? butlerTask.phase : talking ? 'talking' : 'patrolling';
    if(canvas.dataset.butler!==pose)canvas.dataset.butler=pose;
    if(canvas.dataset.butlerFloor!==String(butlerFloor+1))canvas.dataset.butlerFloor=String(butlerFloor+1);
    const botPos = butler.position.x.toFixed(3) + ',' + butler.position.z.toFixed(3);
    if(canvas.dataset.butlerPosition!==botPos)canvas.dataset.butlerPosition=botPos;

    const locked = document.pointerLockElement === canvas;
    if (!seatedSeat && !vinylFocused && !studyFocused && !talking && !storage.isReading() && (locked || cursorOverHouse)) {
      const camMoved = Math.abs(camera.position.x - lastAimCamX) > 1e-4 || Math.abs(camera.position.y - lastAimCamY) > 1e-4 || Math.abs(camera.position.z - lastAimCamZ) > 1e-4 || Math.abs(camera.rotation.x - lastAimRx) > 1e-4 || Math.abs(camera.rotation.y - lastAimRy) > 1e-4;
      const curPt = locked ? center : cursor;
      const curMoved = Math.abs(curPt.x - lastAimCurX) > 1e-3 || Math.abs(curPt.y - lastAimCurY) > 1e-3;
      if (now - lastAimAt >= 48 || camMoved || curMoved || floor !== lastAimFloor || locked !== lastAimLocked) {
        lastAimAt = now;
        lastAimFloor = floor;
        lastAimLocked = locked;
        lastAimCamX = camera.position.x; lastAimCamY = camera.position.y; lastAimCamZ = camera.position.z;
        lastAimRx = camera.rotation.x; lastAimRy = camera.rotation.y;
        lastAimCurX = curPt.x; lastAimCurY = curPt.y;
        hovered = aim(curPt);
      }
    } else {
      hovered = undefined;
    }
    setHighlight(hovered);

    const { x, z } = camera.position;
    const position = x.toFixed(1) + ',' + z.toFixed(1);
    if (position !== positionLabel) { positionLabel = position; canvas.dataset.position = position; }
    const storeState=storage.state(),opened=[...openDrawers].map(d => d.key).join(',');
    if(canvas.dataset.floor!==String(floor+1))canvas.dataset.floor=String(floor+1);
    if(canvas.dataset.storage!==storeState)canvas.dataset.storage=storeState;
    if(canvas.dataset.drawerOpen!==opened)canvas.dataset.drawerOpen=opened;

    const roomLabel = (floor < 0 ? '地下室' : (floor ? '二楼' : '一楼') + ' · ' + getRoomAt(x, z, floor));
    soundEngine.setVinylSpinning(vinylSystem.isSpinning(), turntableWorldPos);
    soundEngine.update(now, getRoomAt(x, z, floor), floor);
    const dropTarget=storage.heldItem()&&!talking&&!storage.isReading() && receivingSlot(locked||!cursorOverHouse?center:cursor);
    const st = hovered?.storage;
    const baseLabel = st ? (st.item.kind==='packet'?'收纳盒':st.item.name) : hovered?.shelf ? undefined : hovered?.name;
    let interactLabel = baseLabel;
    if (dropTarget) interactLabel = 'Q 放入柜格';
    else if (st) {
      if (st.item.cloth) interactLabel = (st.cloth?.isMessy?.() ? '左键拿起 · E 叠整齐 · ' : '左键拿起 · ') + baseLabel;
      else if (st.bin || st.item.lid) interactLabel = '左键拿起 · E 开/合箱盖 · ' + baseLabel;
      else if (['paper','album','folder','pouch','packet','audio','video','photo'].includes(st.item.kind)) interactLabel = '左键拿起 · E 打开 · ' + baseLabel;
      else interactLabel = '左键拿起 · ' + baseLabel;
    } else if (baseLabel) {
      interactLabel = 'E · ' + baseLabel;
    }
    const next = [roomLabel, interactLabel].join('|');
    if (next !== room) { room = next; onRoom(roomLabel, interactLabel, !!hovered?.storage, true); }
    const moveDist = Math.hypot(camera.position.x - _prevAvatarPos.x, camera.position.z - _prevAvatarPos.z);
    const playerSpeed = dt > 1e-4 ? Math.min(8, moveDist / dt) : 0;
    _prevAvatarPos.set(camera.position.x, camera.position.y, camera.position.z);
    playerAvatar.update(
      dt,
      { x: camera.position.x, y: groundY + jumpOffset, z: camera.position.z },
      camera.rotation.y,
      playerSpeed,
      jumpOffset <= landingHeight() + .02 && jumpVel <= 0,
      camera.rotation.x,
      crouchBlend,
    );
    const savedUpperVis = upper.visible, savedBmVis = basement.visible;
    const savedHeadVis = head.visible, savedBubbleVis = speechBubble.visible;
    let activeCam = camera;
    if (butlerPov) {
      butler.updateMatrixWorld(true);
      head.getWorldPosition(_bEye);
      const bYaw = butler.rotation.y;
      butlerCam.position.set(_bEye.x + Math.sin(bYaw) * 0.19, _bEye.y + 0.02, _bEye.z + Math.cos(bYaw) * 0.19);
      butlerCam.rotation.y = bYaw + Math.PI + povYawOff;
      butlerCam.rotation.x = THREE.MathUtils.clamp(head.rotation.x + (butler.userData.rig?.body?.rotation?.x || 0) * 0.45 + povPitchOff, -0.75, 0.55);
      butlerCam.rotation.z = 0;
      const bOnStair1 = butler.position.x > 0.85 && butler.position.x < 2.8 && butler.position.z > -3.4 && butler.position.z < 2.8;
      const bOnStair2 = butler.position.x > -8.7 && butler.position.x < -4.1 && butler.position.z > -8.1 && butler.position.z < -6.3;
      upper.visible = butlerFloor === 1 || bOnStair1 || (butlerFloor === 0 && (butler.position.z > 8.2 || Math.abs(butler.position.x) < 2.88));
      basement.visible = butlerFloor < 0 || trapOpen || bOnStair2 || (butlerFloor === 0 && butler.position.x < -2.2 && butler.position.z < -2.0);
      syncRoomLightVisibility(true);
      head.visible = false;
      speechBubble.visible = false;
      activeCam = butlerCam;
    }
    roomVisibility.hide(activeCam);
    try {
      mirrorManager.update(renderer, scene, activeCam, ++mirrorFrame);
      renderer.render(scene, activeCam);
    } finally {
      roomVisibility.restore();
      if (butlerPov) {
        upper.visible = savedUpperVis;
        basement.visible = savedBmVis;
        head.visible = savedHeadVis;
        speechBubble.visible = savedBubbleVis;
        syncRoomLightVisibility(true);
      }
    }
  });

  function shelfSource(task){
    const d=drawers.get(task.furniture+':'+task.shelf)||[...bookcases,...basementShelves].find(d=>d.key===task.furniture&&d.layer===task.shelf);
    if(d?.drawer)d.drawer.userData.floor=d.floor??(task.furniture==='study'?1:butlerFloor);
    return d?.drawer;
  }
  async function requestConsent(task){
    const r=await fetch('/api/consent',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:task.entry.item.name})}).then(r=>r.json()).catch(()=>null);
    if(task!==butlerTask||!r?.say)return;
    butlerSay(r.say);
    const d=document.createElement('dialog');d.textContent=r.say;
    d.style.cssText='background:#30271e;color:ivory;border:1px solid tan;border-radius:16px';
    for(const [label,yes] of [['交给管家',true],['继续使用',false]]){
      const b=document.createElement('button');b.textContent=label;d.append(b);b.onclick=()=>{task.accept=yes;d.close()};
    }
    d.onclose=()=>{task.done=true;d.remove();resumeWalk()};
    document.exitPointerLock?.();document.body.append(d);d.showModal();setTimeout(()=>d.close(),9000);
  }
  const house={
    talk(active) {
      talking = active;
      resetLook();
      if (active && butlerFloor === floor) {
        if (!butlerTask) butlerPath = [];
        focusButler();
      }
    },
    isReading: () => storage.isReading(),
    butlerSay,
    setThinking,
    hideButlerBubble,
    summonButler(keepTalking = false) {
      if (butlerTask && butlerTask.phase !== 'summon_to_player') {
        preemptCurrentTask('响应主人呼唤');
      }
      butlerSeatedSpot = null; resting = false;
      butlerFace.setOverride('surprised', 1100);
      const dist = Math.hypot(camera.position.x - butler.position.x, camera.position.z - butler.position.z);
      if (!keepTalking) talking = false;
      if (butlerFloor === floor && dist < 2.2) {
        butlerTask = null;
        butlerPath = [];
        butlerWait = 8.0;
        focusButler();
        return;
      }
      const playerNode = nearestNode(camera.position, floor);
      butlerPath = planButlerPath(playerNode, { x: camera.position.x, z: camera.position.z });
      butlerTask = { phase: 'summon_to_player', repathAt: performance.now() + 700 };
      files.notify('管家正朝你走过来…');
    },
    callButler() {
      if (butlerTask) { focusButler(); return; }
      const dist = Math.hypot(camera.position.x - butler.position.x, camera.position.z - butler.position.z);
      if (butlerFloor !== floor || dist > 3.2) {
        this.summonButler(true);
        return;
      }
      butlerTask = null;
      butlerPath = [];
      butlerWait = 8.0;
      focusButler();
    },
    openAlbum(source) { return storage.openAlbumBook(source); },
    refreshFile(key) {
      storage.invalidate(key);
      const safe = drawers.get('safe:1');
      if (safe) { safe.dirty = true; if (openDrawers.has(safe)) loadSlot(safe, 'safe', 1, 1); }
    },
    openDrawer,
    closeDrawer() { closeFurnitureDrawers(); },
    deliver(itemInfo, opts = {}) {
      const furniture = furnishings[itemInfo.furniture] ? itemInfo.furniture : 'store';
      const cab = cabinetNav[furniture] ?? cabinetNav.store;
      const area = furnishings[furniture];
      const maxSlots = furniture === 'lounge' || furniture === 'fridge' || furniture === 'night' ? 2
        : furniture === 'pantry' ? 3 : furniture === 'coffee' || furniture === 'safe' ? 1 : 4;
      const shelf = Math.max(1, Math.min(maxSlots, ((Number(itemInfo.shelf) || 1) - 1) % maxSlots + 1));
      butlerPath = planButlerPath(cab.node);
      waitedNotice = false;
      butlerTask = {
        phase: 'guiding_to_cabinet',
        furniture, shelf, cab,
        room: itemInfo.room || area.room,
        cabinet: itemInfo.cabinet || area.name,
        itemInfo,
      };
      this.guide(furniture);
      if (!opts.silentStart) {
      }
    },
    returnDelivered() {
      closeFurnitureDrawers();
      butlerTask = null;
    },
    tidyRoom(roomName, opts = {}) {
      if (!opts?.idle) { butlerSeatedSpot = null; resting = false; }
      const label = !roomName || roomName === 'all' ? '家里' : roomName;
      const filterName = String(opts.item_name || '').trim().toLowerCase();
      const inHand=storage.heldItem();
      if(!opts.idle&&!opts.confirmed&&!filterName&&inHand&&inHand.item.kind!=='remote'&&!waiting.has(inHand)){
        butlerPath=planButlerPath(nearestNode(camera.position,floor),camera.position);
        butlerTask={phase:'ask_release',entry:inHand,room:roomName||'all'};return;
      }
      let items=storage.getPlacedInRoom(filterName?'all':roomName).filter(e=>!e.loaded&&e.item.kind!=='remote'&&(!opts.idle||waiting.has(e)||performance.now()-e.touched>90000));
      if(filterName){
        items=items.filter(e=>String(e.item?.name||'').toLowerCase().includes(filterName));
      }
      if(!items.length)return;
      butlerPath=[];
      const job=tidyJob(items,{scene,butler,storage,leftArm:leftArmPivot,rightArm:rightArmPivot,leftElbow:leftElbowPivot,rightElbow:rightElbowPivot,
        opened:openDrawers,drawers,bookcases,basementShelves,level:()=>butlerFloor,stop:()=>{butlerPath=[]},
        carry:{mountInHand,remove:removeButlerCarried,isBox:isBoxEntry,handWorldPos},
        onBinLid:(bin,opening,stage)=>{
          const p=bin.shell.getWorldPosition(new THREE.Vector3());
          if((opening&&stage==='start')||(!opening&&stage==='done')){
            soundEngine.playEffect(opening?'bin_open':'bin_close',p,{intensity:.92});
          }
          if(!opening&&stage==='done'&&!bin.detached){
            const tgtParent=bin.floor<0?basement:scene;
            if(bin.lid.parent!==tgtParent)tgtParent.add(bin.lid);
            bin.lid.position.copy(bin.shell.position);
            bin.lid.position.y+=.542;
            bin.lid.rotation.set(0,bin.shell.rotation.y,0);
          }
        },
        route:(dest,lvl)=>{butlerPath=planButlerPath(nearestNode(dest,lvl),dest)}});
      butlerTask={phase:'tidy_walk',job,label};
    },
    getHouseState() {
      const details = storage.getScatteredDetails('all');
      const scatteredByRoom = {};
      for (const item of details) {
        scatteredByRoom[item.room] = (scatteredByRoom[item.room] || 0) + 1;
      }
      const playerRoom = getRoomAt(camera.position.x, camera.position.z, floor);
      const serHeld = e => e ? {
        name: e.item?.name || '',
        kind: e.item?.kind || '',
        id: e.item?.id || 0,
        path: e.item?.path || '',
        room: playerRoom,
        isFolder: e.item?.kind === 'folder' || e.item?.kind === 'pouch',
      } : null;
      const locOf = e => {
        if (!e) return '';
        if (e.state === 'held') return '在玩家手上';
        if (e.state === 'butler') return '在管家手上';
        const p = e.group.getWorldPosition(new THREE.Vector3());
        const rm = (e.floor < 0 ? '地下室' : getRoomAt(p.x, p.z, e.floor));
        return rm + (e.onFloor ? '（在地上）' : '（在台面/原位）');
      };
      const propLocations = {};
      const propDirectory = [];
      const seenDir = new Set();
      const skipGeneric = new Set(['精装卷册','书籍','杂志','画册','展讯','笔记本']);
      const roomOf = e => {
        if (!e) return '';
        if (e.state === 'held' || e.state === 'butler') return e.state === 'held' ? playerRoom : getRoomAt(butler.position.x, butler.position.z, butlerFloor);
        const p = e.group.getWorldPosition(new THREE.Vector3());
        return e.floor < 0 ? '地下室' : getRoomAt(p.x, p.z, e.floor);
      };
      const statusOf = (e, extra = '') => {
        if (!e) return extra;
        const base = e.state === 'held' ? '主人手持' : e.state === 'butler' ? '管家手持' : e.onFloor ? '地上' : '';
        return base && extra ? `${base},${extra}` : (base || extra);
      };
      const pushDir = (name, room, status = '') => {
        const k = `${room}|${name}|${status}`;
        if (seenDir.has(k)) return;
        seenDir.add(k);
        propDirectory.push({ name, room, status });
      };
      for (const e of [...extension.props, ...movableDecorProps, ...devices.remotes]) {
        const nm = e?.item?.name;
        if (!nm || skipGeneric.has(nm)) continue;
        if (!(nm in propLocations) || e.state === 'held' || e.floor === floor) {
          propLocations[nm] = locOf(e);
        }
        pushDir(nm, roomOf(e), statusOf(e));
      }
      bins.forEach((b, idx) => {
        const label = `${idx + 1}号储物箱`;
        const lid = b.detached ? '盖开' : '盖合';
        if (b.body) {
          propLocations[label] = locOf(b.body) + (b.detached ? '（盖子已打开）' : '（盖子闭合）');
          pushDir(label, roomOf(b.body), statusOf(b.body, lid));
        }
        if (b.detached && b.cap) {
          propLocations[`${label}盖`] = locOf(b.cap);
          pushDir(`${label}盖`, roomOf(b.cap), statusOf(b.cap));
        }
      });
      const bRoom = getRoomAt(butler.position.x, butler.position.z, butlerFloor);
      const bPose = reaction.active ? '跌倒起身中'
        : butlerJump ? '跳跃中'
        : butlerSeatedSpot ? '坐着休息'
        : (butlerTask?.job?.bend?.() > .15) ? '弯腰拾取'
        : butlerWalkedThisFrame ? (butlerTask ? '奔跑中' : '行走中')
        : '站立';
      return {
        playerRoom,
        heldItem: serHeld(storage.rightItem?.() || storage.heldItem()),
        leftItem: serHeld(storage.leftItem?.()),
        recentTasks,
        playerFloor: floor + 1,
        butlerRoom: bRoom,
        butlerFloor: butlerFloor + 1,
        butlerSelf: {
          room: bRoom,
          floor: butlerFloor + 1,
          pose: bPose,
          seated: !!butlerSeatedSpot,
          seatedRoom: butlerSeatedSpot ? (butlerSeatedSpot.tvId === 'utility' ? '家务间' : '客厅') : '',
          taskPhase: butlerTask?.phase || 'idle',
          taskLabel: butlerPhaseLabel(butlerTask?.phase || '') || '空闲',
          queueCount: queue.length,
          holding: listButlerHeldNames(),
          offering: butlerTask?.phase === 'fetch_confirm_offer' ? (butlerTask.carryEntry?.item?.name || '') : '',
          patrolling: patrolEnabled,
        },
        trapdoorOpen: trapOpen,
        drawerOpen: [...openDrawers][0]?.key || '',
        controls: {lightsOn, lightsByRoom: Object.fromEntries(roomLightState), patrolEnabled, butlerSeated: !!butlerSeatedSpot, phase:butlerTask?.phase || 'idle', pending:queue.length,
          doors: Object.fromEntries(roomDoors.map(d=>[d.label,d.open])), hatch:trapOpen,
          cabinets:[...openDrawers].map(d=>d.key), playerHands:storage.state(),
          hotbar: storage.getHotbarSummary?.(),
          tv: { living: tvSystem.isPowered('living'), utility: tvSystem.isPowered('utility') },
          projector: devices.getProjectorState?.(),
          music: vinylSystem.getDeckStates?.(),
          vinylPlaying: vinylSystem.isSpinning(), studyPlaying: vinylSystem.isStudyPlaying()},
        scatteredByRoom,
        scatteredItems: details.slice(0, 16),
        propLocations,
        propDirectory,
      };
    },
    moveItems({ from_room, to_room, to_furniture, item_name, item } = {}, opts = {}) {
      butlerSeatedSpot = null; resting = false;
      const dest = (to_furniture && dropSpots[to_furniture]) || (to_room && dropSpots[to_room]);
      if (!dest) {
        return;
      }
      const kw = String(item_name || '').trim().toLowerCase();
      const wantsRemote = /遥控/.test(kw);
      const wantsBin = /箱|储物/.test(kw);
      const matchName = e => {
        if (!wantsRemote && e.item.kind === 'remote') return false;
        if (!kw) return true;
        return String(e.item.name || '').toLowerCase().includes(kw);
      };
      const poolOf = room => {
        const list = storage.getPlacedInRoom(room || 'all');
        for (const e of extension.props) {
          if (e?.state !== 'placed' || e.physics || e.busy || list.includes(e)) continue;
          if (!room || room === 'all' || getRoomAt(e.group.position.x, e.group.position.z, e.floor) === room) list.push(e);
        }
        if (wantsBin) {
          for (const b of bins) if (b.body?.state === 'placed' && !b.body.physics && !list.includes(b.body)) list.push(b.body);
        }
        return list;
      };
      let candidates = poolOf(from_room || 'all').filter(matchName);
      if (!candidates.length && from_room && from_room !== 'all') {
        candidates = poolOf('all').filter(matchName);
      }
      if (!candidates.length && item?.id) {
        const furniture = furnishings[item.furniture] ? item.furniture : 'store';
        const cab = cabinetNav[furniture] ?? cabinetNav.store;
        const maxSlots = furniture === 'lounge' || furniture === 'fridge' || furniture === 'night' ? 2
          : furniture === 'pantry' ? 3 : furniture === 'coffee' || furniture === 'safe' ? 1 : 4;
        const shelf = Math.max(1, Math.min(maxSlots, ((Number(item.shelf) || 1) - 1) % maxSlots + 1));
        const physicalItem = {
          id: item.id,
          key: 'file:' + (item.identity || item.id),
          kind: item.is_folder ? 'folder' : item.preview ? 'album' : item.media === 'audio' ? 'audio' : item.media === 'video' ? 'video' : 'paper',
          name: item.name || '文件',
          weight: item.weight,
          ...(item.is_folder ? { source: { inside: item.id } } : {}),
          ...(item.preview ? { album: { id: item.id } } : {}),
        };
        butlerPath = planButlerPath(cab.node);
        butlerTask = { phase: 'move_fetch_to_cabinet', furniture, shelf, cab, itemInfo: physicalItem, dest, items: [], movedCount: 0 };
        return;
      }
      if (!candidates.length) {
        files.notify(kw ? `未找到名为「${item_name}」的散落物品。` : '没有找到需要搬运的散落物品。');
        return;
      }
      const first = candidates[0];
      butlerPath = planButlerPath(nearestNode(first.group.position, first.floor), { x: first.group.position.x, z: first.group.position.z });
      butlerTask = { phase: 'move_pickup_walk', items: candidates, carried: [], dest, movedCount: 0 };
    },
    fetchItem(itemInfo, opts = {}) {
      if (!itemInfo?.id) return;
      butlerSeatedSpot = null; resting = false;
      const furniture = furnishings[itemInfo.furniture] ? itemInfo.furniture : 'store';
      const cab = cabinetNav[furniture] ?? cabinetNav.store;
      const area = furnishings[furniture];
      const maxSlots = furniture === 'lounge' || furniture === 'fridge' || furniture === 'night' ? 2
        : furniture === 'pantry' ? 3 : furniture === 'coffee' || furniture === 'safe' ? 1 : 4;
      const shelf = Math.max(1, Math.min(maxSlots, ((Number(itemInfo.shelf) || 1) - 1) % maxSlots + 1));
      const physicalItem = {
        id: itemInfo.id,
        key: 'file:' + (itemInfo.identity || itemInfo.id),
        kind: itemInfo.is_folder ? 'folder' : itemInfo.preview ? 'album' : itemInfo.media === 'audio' ? 'audio' : itemInfo.media === 'video' ? 'video' : 'paper',
        name: itemInfo.name || '文件',
        weight: itemInfo.weight,
        ...(Array.isArray(itemInfo.ancestors) && itemInfo.ancestors.length ? { ancestors: itemInfo.ancestors } : {}),
        ...(itemInfo.is_folder ? { source: { inside: itemInfo.id } } : {}),
        ...(itemInfo.preview ? { album: { id: itemInfo.id } } : {}),
      };
      const located=storage.find(physicalItem);
      if(located?.state==='placed')return fetchLoose(located);
      butlerPath = planButlerPath(cab.node);
      butlerTask = {
        phase: 'fetch_to_cabinet',
        furniture, shelf, cab,
        room: itemInfo.room || area.room,
        cabinet: itemInfo.cabinet || area.name,
        itemInfo: physicalItem,
      };
      if (!opts.silentStart) {
      }
    },
    executeActions(actions = [], goal='') {
      if(actions.length===1 && actions[0].type==='set_lights'){
        const targetRoom = actions[0].room || 'all';
        for(let i=queue.length-1;i>=0;i--)if(queue[i].record?.action==='set_lights' && (targetRoom==='all' || queue[i].record?.target===targetRoom)){
          mark(queue[i].record,'已被新灯光指令替代');
          queue.splice(i,1);
        }
      }
      for(const act of actions) {
        const record={goal:(goal||act.type).slice(0,96),action:act.type,
          target:String(act.item?.name||act.to_room||act.furniture||act.room||'').slice(0,48),status:'待执行'};
        const execute=()=>{
          const prior=butlerTask;
          if(act.type==='stop_task')cancelWork();
          else this.runAction(act);
          if(butlerTask && prior!==butlerTask){
            butlerTask.record=record;
            mark(record,'执行中');
          }else if(['move_items','tidy_room','fetch_item'].includes(act.type))mark(record,'没有可处理的物品');
          else if(act.type==='set_lights'){
            const rLabel = !act.room || act.room==='all' ? '全屋' : act.room;
            mark(record, rLabel + (act.open ? '已开灯' : '已关灯'));
          }else mark(record,'已执行');
        };
        recentTasks.push(record);
        const prio = actionPriority(act.type);
        const jobFn = Object.assign(execute, { record, prio });
        if (act.type === 'stop_task' || (act.type === 'set_lights' && actions.length === 1)) {
          execute();
        } else if (butlerTask && prio > phasePriority(butlerTask.phase)) {
          preemptCurrentTask('让位于高优先级指令');
          queue.unshift(jobFn);
        } else if (prio >= 60 && queue.length) {
          const insertAt = queue.findIndex(fn => (fn.prio ?? 20) < prio);
          if (insertAt >= 0) queue.splice(insertAt, 0, jobFn);
          else queue.push(jobFn);
        } else {
          queue.push(jobFn);
        }
      }
      persist();
    },
    runAction(act) {
      if (act && !['sit_rest', 'set_lights', 'inspect_house', 'wait'].includes(act.type)) {
        butlerSeatedSpot = null; resting = false;
      }
      if(act.videoItem||act.localAudio){
        const isStudyAudio = !act.videoItem && act.target === 'study';
        if (isStudyAudio) {
          butlerPath = planButlerPath('f1_stu_desk');
          butlerTask = { phase: 'play_music_walk', target: 'study', act: { ...act, target: 'study' } };
          return;
        }
        this.fetchItem(act.videoItem||act.localAudio,{silentStart:true});
        if(butlerTask?.phase==='fetch_to_cabinet')butlerTask.device=act.videoItem?'projector':'vinyl_player';
        return;
      }
      if (act.type==='wait') delayUntil=performance.now()+act.seconds*1000;
      else if(act.type==='set_patrol') {
        patrolEnabled=act.open; butlerWait=0;
        if (patrolEnabled) { butlerSeatedSpot = null; resting = false; }
        if (!patrolEnabled) butlerPath=[];
      } else if(act.type==='set_lights') {
        setRoomLights(act.room || 'all', act.open);
      } else if(act.type==='all_doors') {
        for (const d of roomDoors) setDoorOpen(d,act.open);
      } else if(act.type==='inspect_house') {
        const s=this.getHouseState(), c=s.controls;
        files.notify('开着的门：'+(Object.keys(c.doors).filter(k=>c.doors[k]).join('、')||'无')+' · 打开的柜格 '+c.cabinets.length+' · 散落物 '+Object.values(s.scatteredByRoom).reduce((a,b)=>a+b,0));
      } else if(act.type==='mark_furniture') this.guide(act.furniture);
      else if (act.type === 'come_to_player') {
          this.summonButler(false);
        } else if (act.type === 'leave') {
          const farStops = patrolStops.filter(id => {
            const n = navNodes[id];
            return n && (n.floor !== floor || Math.hypot(n.x - camera.position.x, n.z - camera.position.z) > 4.5);
          });
          const pool = farStops.length ? farStops : patrolStops;
          const awayStop = pool[Math.floor(Math.random() * pool.length)];
          butlerLastStop = awayStop;
          butlerTask = null;
          butlerWait = 0;
          talking = false;
          butlerFace.setOverride('awkward', 3400);
          butlerPath = planButlerPath(awayStop);
        } else if(act.type==='fetch_remote'){
          const chosen = act.tv
            ? devices.remotes.find(e => e.item.tv === act.tv)
            : [...devices.remotes].sort((a, b) => a.group.getWorldPosition(new THREE.Vector3()).distanceTo(camera.position) - b.group.getWorldPosition(new THREE.Vector3()).distanceTo(camera.position))[0];
          fetchLoose(chosen || devices.remotes[0]);
        } else if (act.type === 'fetch_item' && act.item) {
          this.fetchItem(act.item, { silentStart: true });
        } else if (act.type === 'walk_to_room') {
          const node = roomNav[act.room];
          if (node) {
            butlerPath = planButlerPath(node);
            butlerTask = { phase: 'walk_to_node' };
          }
        } else if (act.type === 'guide_to_furniture' && act.furniture) {
          this.deliver({ furniture: act.furniture, shelf: act.shelf || 1, name: '' }, { silentStart: true });
        } else if (act.type === 'open_furniture' && act.furniture) {
          const cab = cabinetNav[act.furniture];
          if (cab) {
            butlerPath = planButlerPath(cab.node);
            butlerTask = { phase: 'solo_open_cabinet', furniture: act.furniture, shelf: act.shelf || 1, cab };
          }
        } else if (act.type === 'take_out_items') {
          const targetType = ['files', 'clothes', 'props', 'all'].includes(act.target_type) ? act.target_type : 'files';
          const count = Math.min(20, Math.max(1, Number(act.count) || 8));
          const toss = act.toss !== false;
          if (act.room === 'all' || (!act.room && !act.furniture && targetType === 'all')) {
            const byFloor = {
              0: ['客厅', '厨房', '家务间'],
              1: ['衣帽间', '书房', '卧室', '展示厅'],
              [-1]: ['地下室'],
            };
            const order = butlerFloor === 1
              ? [...byFloor[1], ...byFloor[0], ...byFloor[-1]]
              : butlerFloor === -1
              ? [...byFloor[-1], ...byFloor[0], ...byFloor[1]]
              : [...byFloor[0], ...byFloor[1], ...byFloor[-1]];
            const [firstRoom, ...restRooms] = order;
            for (const r of restRooms.reverse()) {
              queue.unshift(Object.assign(() => {
                this.runAction({ type: 'take_out_items', room: r, target_type: targetType, open_folders: true, count: Math.min(6, count), toss });
              }, { record: { goal: `打乱${r}`, action: 'take_out_items', room: r, status: '待执行' } }));
            }
            this.runAction({ type: 'take_out_items', room: firstRoom, target_type: targetType, open_folders: true, count: Math.min(6, count), toss });
            return;
          }
          const targetRoom = act.room || (targetType === 'clothes' ? '' : playerRoom);
          const source = ['cabinet', 'floor', 'both'].includes(act.source) ? act.source : 'cabinet';
          if (targetType === 'clothes' || targetType === 'props') {
            const list = findScatterProps(targetType, targetRoom, act.item_name || '');
            if (!list.length) {
              const label = targetType === 'clothes' ? '衣服' : '可搬动物品';
              butlerSay(`${targetRoom || '家里'}没有找到可以打乱的${label}。`, { duration: 3200 });
              return;
            }
            const first = list[0];
            const fp = first.group.getWorldPosition(new THREE.Vector3());
            butlerPath = planButlerPath(nearestNode(fp, first.floor), fp);
            butlerTask = {
              phase: 'take_out_prop_walk',
              room: targetRoom,
              targetType,
              toss,
              propQueue: list.slice(0, count),
              tossedCount: 0,
            };
            return;
          }
          if (source === 'floor') {
            const list = findUnopenedFloorContainers(targetRoom);
            if (!list.length) {
              butlerSay(`${targetRoom}地上没有可继续打开的文件夹。`, { duration: 3200 });
              return;
            }
            const first = list[0];
            const fp = first.group.getWorldPosition(new THREE.Vector3());
            butlerPath = planButlerPath(nearestNode(fp, first.floor), fp);
            butlerTask = {
              phase: 'take_out_floor_walk',
              room: targetRoom,
              source,
              count,
              openFolders: true,
              toss,
              floorQueue: list.slice(0, count),
              unpackedCount: 0,
              spilled: 0,
            };
            return;
          }
          const roomFurnMap = {
            '客厅': ['lounge', 'coffee'],
            '厨房': ['pantry', 'fridge'],
            '家务间': ['utility'],
            '地下室': ['store', 'archive', 'sysvault', 'safe'],
            '卧室': ['night'],
            '书房': ['study'],
            '展示厅': ['gallery'],
            '衣帽间': ['linen'],
          };
          const candKeys = act.furniture && cabinetNav[act.furniture]
            ? [act.furniture]
            : (roomFurnMap[targetRoom] || ['lounge']);
          const furnKey = candKeys.find(k => cabinetNav[k]) || 'lounge';
          const moreFurniture = act.furniture ? [] : candKeys.slice(1).filter(k => k !== furnKey && cabinetNav[k]);
          const perCab = Math.max(2, Math.ceil(count / Math.max(1, 1 + moreFurniture.length)));
          const cab = cabinetNav[furnKey];
          if (cab) {
            const explicitShelf = Number.isInteger(act.shelf) && act.shelf >= 1;
            const shelf = explicitShelf ? act.shelf : 1;
            const afterProps = targetType === 'all'
              ? [
                  ...findScatterProps('clothes', targetRoom, act.item_name || '', false).filter(e => !e.cloth?.isMessy?.()),
                  ...findScatterProps('props', targetRoom, act.item_name || '', false).filter(e => !e.onFloor),
                ].slice(0, count)
              : null;
            butlerPath = planButlerPath(cab.node);
            butlerTask = {
              phase: 'take_out_walk',
              room: targetRoom,
              source,
              furnKey,
              moreFurniture,
              perCab,
              floorChecked: false,
              cab,
              shelf,
              explicitShelf,
              count,
              random: !!act.random,
              openFolders: !!act.open_folders,
              toss,
              pulled: 0,
              spilled: 0,
              queue: [],
              afterProps,
            };
          }
        } else if (act.type === 'close_furniture') {
          closeFurnitureDrawers(act.furniture);
        } else if (act.type === 'confirm_offer') {
          resolveButlerOffer(act.accept !== false);
        } else if (act.type === 'tidy_room') {
          this.tidyRoom(act.room || 'all', { silentStart: true, item_name: act.item_name });
        } else if (act.type === 'sit_rest') {
          const spot = butlerRestSpots[act.room] || butlerRestSpots['客厅'];
          butlerSeatedSpot = null;
          resting = false;
          patrolEnabled = false;
          butlerPath = planButlerPath(spot.node, { x: spot.x, z: spot.z });
          butlerTask = { phase: 'sit_rest_walk', spot, watchTv: !!act.watch_tv, query: act.query || '' };
        } else if (act.type === 'take_from_player') {
          butlerPath = planButlerPath(nearestNode(camera.position, floor), { x: camera.position.x, z: camera.position.z });
          butlerTask = { phase: 'take_from_player_walk', after: act.after || 'return', to_room: act.to_room };
        } else if (act.type === 'bin_control') {
          butlerPath = planButlerPath('bm_store');
          butlerTask = { phase: 'bin_control_walk', op: act.op || 'open', index: act.index };
        } else if (act.type === 'fold_clothes') {
          const kw = String(act.item_name || '').trim().toLowerCase();
          const cloths = extension.props.filter(e => e?.item?.cloth && (!kw || e.item.name.toLowerCase().includes(kw)) && (!act.room || getRoomAt(e.group.position.x, e.group.position.z, e.floor) === act.room));
          const messy = cloths.filter(e => e.cloth?.isMessy?.());
          const targets = messy.length ? messy : cloths.slice(0, 1);
          if (targets.length) {
            const p = targets[0].group.getWorldPosition(new THREE.Vector3());
            butlerPath = planButlerPath(nearestNode(p, targets[0].floor), p);
            butlerTask = { phase: 'fold_clothes_walk', items: targets };
          } else files.notify('没有需要折叠的衣物。');
        } else if (act.type === 'projector_control') {
          butlerPath = planButlerPath('f1_night', { x: -8.25, z: 6.4 });
          butlerTask = { phase: 'projector_walk', act };
        } else if (act.type === 'move_items') {
          this.moveItems(act, { silentStart: true });
        } else if (act.type === 'toggle_door' && act.room) {
          const wantLabel = (act.room === '前庭' || act.room === '玄关') ? '入户玄关' : act.room;
          const door = roomDoors.find(d => d.label === wantLabel) || roomDoors.find(d => d.label === act.room);
          if (door) {
          const node = nearestNode({ x: door.x, z: door.z }, door.floor);
          const approach=navNodes[node];
          butlerPath = planButlerPath(node);
          if(act.open===false && approach && butlerPath.length) {
            const prev=butlerPath.at(-2) || butler.position;
            butlerPath.at(-1).x=door.x+(prev.x<door.x?-.65:.65);
          }
          butlerTask = { phase: 'toggle_door_walk', door, open: act.open !== false };
          }
        } else if (act.type === 'toggle_trapdoor') {
          butlerPath = planButlerPath('f0_bm_top');
          butlerTask = { phase: 'toggle_trapdoor_walk', open: act.open !== false };
        } else if (act.type === 'play_music') {
          if (act.target === 'both') {
            const first = floor === 1 ? 'study' : 'vinyl';
            const second = first === 'study' ? 'vinyl' : 'study';
            const nextAct = { ...act, target: second };
            butlerPath = planButlerPath(first === 'study' ? 'f1_stu_desk' : 'bm_vinyl');
            butlerTask = { phase: 'play_music_walk', target: first, act: { ...act, target: first } };
            queue.unshift(Object.assign(() => {
              this.runAction(nextAct);
            }, { record: { goal: '同步另一台音乐设备', action: 'play_music', target: second, status: '待执行' } }));
            return;
          }
          const target = act.target === 'study' ? 'study'
            : act.target === 'vinyl' ? 'vinyl'
            : (act.playlist === 'daily' || act.playlist === 'liked' || butlerFloor === 1 ? 'study' : 'vinyl');
          butlerPath = planButlerPath(target === 'study' ? 'f1_stu_desk' : 'bm_vinyl');
          butlerTask = { phase: 'play_music_walk', target, act: { ...act, target } };
        } else if ((act.type === 'locate_prop' || act.type === 'fetch_prop') && act.item_name) {
          const kw = String(act.item_name).trim().toLowerCase();
          const wantRoom = String(act.room || '').trim();
          const allProps = [
            ...extension.props,
            ...movableDecorProps,
            ...devices.remotes,
            ...bins.map(b => b.body).filter(Boolean),
            ...bins.map(b => b.cap).filter(Boolean),
          ];
          const score = e => {
            const nm = String(e.item?.name || '').toLowerCase();
            if (!nm) return -1;
            let s = -1;
            if (nm === kw) s = 100;
            else if (nm.includes(kw) || (nm.length >= 2 && kw.includes(nm))) s = 70;
            if (s < 0) return -1;
            const ep = e.group.getWorldPosition(new THREE.Vector3());
            if (wantRoom) {
              const eRoom = e.floor < 0 ? '地下室' : getRoomAt(ep.x, ep.z, e.floor);
              if (eRoom === wantRoom) s += 30;
            }
            if (e.floor === butlerFloor) s += 10;
            return s - Math.min(8, ep.distanceTo(butler.position) * 0.25);
          };
          const ranked = allProps.map(e => ({ e, s: score(e) })).filter(x => x.s >= 0).sort((a, b) => b.s - a.s);
          const entry = ranked[0]?.e || null;
          if (entry) {
            const p = entry.group.getWorldPosition(new THREE.Vector3());
            const rName = entry.floor < 0 ? '地下室' : getRoomAt(p.x, p.z, entry.floor);
            if (act.type === 'fetch_prop') fetchLoose(entry);
            else {
              butlerPath = planButlerPath(nearestNode(p, entry.floor), p);
              butlerTask = { phase: 'walk_to_node' };
              files.notify(`「${entry.item.name}」目前在${rName}。`);
            }
          } else {
            butlerFace.setOverride('awkward', 3400);
            files.notify(`暂未找到「${act.item_name}」。`);
          }
        } else if (act.type === 'tv_control' || act.type === 'tv_interact') {
          if (act.type === 'tv_control' && act.tv === 'all') {
            void tvSystem.butlerControl({ ...act, tv: 'living' });
            void tvSystem.butlerControl({ ...act, tv: 'utility' });
            return;
          }
          butlerPath = planButlerPath(act.tv === 'utility' ? 'f0_util_tv' : 'f0_tv');
          butlerTask = { phase: 'tv_control_walk', act };
        }
    },
    guide(key) {
      target = furnishings[key];
      if (!target) return;
      const sameFloor = target.floor === floor + 1;
      const gx = sameFloor ? target.x : target.floor === 0 ? -3.75 : 1.8;
      const gz = sameFloor ? target.z : target.floor === 0 ? -7.25 : 2.6;
      camera.rotation.y = Math.atan2(camera.position.x - gx, camera.position.z - gz);
      camera.rotation.x = -.05;
    },
    auditNav() {
      const blockedNodes = [];
      const blockedEdges = [];
      const blockedByFloor = {
        [-1]: blockers({ floor: -1, ignoreDoors: true, ignorePlayer: true }),
        0: blockers({ floor: 0, ignoreDoors: true, ignorePlayer: true }),
        1: blockers({ floor: 1, ignoreDoors: true, ignorePlayer: true }),
      };
      for (const [id, n] of Object.entries(navNodes)) {
        if (blockedByFloor[n.floor](n.x, n.z)) blockedNodes.push({ id, x: n.x, z: n.z, floor: n.floor });
      }
      for (const [a, b, type] of navEdges) {
        if (type && type.startsWith('stairs')) continue;
        const na = navNodes[a], nb = navNodes[b];
        if (!na || !nb) { blockedEdges.push({ a, b, reason: 'missing_node' }); continue; }
        if (na.floor !== nb.floor) { blockedEdges.push({ a, b, reason: 'floor_mismatch' }); continue; }
        if (!clearLine(na, nb, blockedByFloor[na.floor], .10)) {
          blockedEdges.push({ a, b, floor: na.floor, ax: na.x, az: na.z, bx: nb.x, bz: nb.z });
        }
      }
      const targets = new Set([
        ...Object.values(roomNav),
        ...Object.values(cabinetNav).map(c => c.node),
        ...Object.values(dropSpots).map(d => d.node),
        'f0_tv', 'f0_util_tv', 'bm_vinyl', 'f1_stu_desk',
        'f0_bath_w', 'f0_bath_e', 'f1_bath_in', 'f0_garden', 'f0_util_wash', 'f1_gal_east',
      ]);
      const unreachable = [];
      const starts = Object.entries(roomNav);
      let pairs = 0, reachablePairs = 0;
      for (const [sr, sNode] of starts) {
        for (const tNode of targets) {
          pairs++;
          const path = findPath(navNodes[sNode], navNodes[sNode].floor, tNode);
          if (path && path.length > 0 || sNode === tNode) reachablePairs++;
          else unreachable.push({ fromRoom: sr, fromNode: sNode, toNode: tNode });
        }
      }
      return {
        nodeCount: Object.keys(navNodes).length,
        edgeCount: navEdges.length,
        blockedNodes,
        blockedEdges,
        pairs,
        reachablePairs,
        allPairsReachable: unreachable.length === 0,
        unreachable: unreachable.slice(0, 30),
        butlerPos: { x: butler.position.x, y: butler.position.y, z: butler.position.z, floor: butlerFloor },
        butlerTask: butlerTask?.phase || null,
        queueLen: queue.length,
        vinylPlaying: vinylSystem.isSpinning(),
        studyPlaying: vinylSystem.isStudyPlaying(),
        deckStates: vinylSystem.getDeckStates(),
        roomLights: Object.fromEntries(roomLightState),
      };
    },
    getAudioDebug() {
      return {
        vinylPlaying: vinylSystem.isSpinning(),
        studyPlaying: vinylSystem.isStudyPlaying(),
        decks: vinylSystem.getDeckStates(),
      };
    },
    getRenderStats() {
      return {
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        pixelRatio: renderer.getPixelRatio(),
        activePointLights: allRoomPointLights.filter(x => x.light.visible).length,
        totalPointLights: allRoomPointLights.length,
      };
    },
    walk: resumeWalk,
    setButlerPov,
    isButlerPov: () => butlerPov,
  };
  return house;
}
