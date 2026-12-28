import * as THREE from './vendor/three.module.js';
import {transit,bouncePanels} from './transit.js';
import {mill} from './craft.js';
import {createHotbar} from './hotbar.js';

const PAPER_WIDTH = .32;
const PAPER_DEPTH = .24;
const ALBUM_COLORS = ['#6d2c36', '#27574c', '#3c436b', '#5f422e'];
const MONO_PALETTE = ['#23272b', '#e8e1d3', '#7b766c', '#cfc6b6', '#3d4045', '#8f7356', '#5a4636', '#b8afa0'];
const MONO_DARK = new Set(['#23272b', '#3d4045', '#5a4636']);
const MONO_BOX_COLORS = ['#7b766c', '#5a4636', '#c6bcb0', '#3d4045', '#968674'];
const VINYL_SLEEVE_COLORS = ['#2e4652', '#6b3230', '#3f4f3c', '#5c4632', '#3d3954'];
const CASSETTE_COLORS = ['#d8c9a8', '#c85b42', '#3d6368', '#3c3e42', '#b98b4d'];

export function createStorage({ renderer, scene, camera, surfaces, level, load, read, notify, getRoomAt, physicsEnv, onAudio, onVideo, onSound }) {
  const objects = new Map();
  let uidSeq = 0;
  const activeBodies = new Set();
  const ray = new THREE.Raycaster();
  const downRay = new THREE.Raycaster();
  const downDir = new THREE.Vector3(0, -1, 0);
  const worldUp = new THREE.Vector3(0, 1, 0);
  const center = new THREE.Vector2();
  let held, left;
  const isLarge = e => e?.item?.heavy || e?.item?.kind === 'packet';
  const activeHeld = () => held || left;
  const {begin,tick,moving}=transit();
  const masses = {paper:.012, photo:.018, folder:.48, pouch:.24, remote:.16, audio:.25,
    video:.76, packet:2.2, album:1.1, cloth:.26};
  function massOf(e){
    if(e.mass>0)return e.mass;
    const {item,dims}=e;
    const volume=dims.width*dims.height*dims.depth;
    const estimate=item.heavy?5.4:item.lid?.72:masses[item.kind]??THREE.MathUtils.clamp(volume*64,.08,3.2);
    e.mass=Number.isFinite(item.mass)&&item.mass>0?item.mass:estimate;
    return e.mass;
  }
  const reserves=[null,null,null];
  let selected=0;
  const showSlot=createHotbar(renderer,reserves.length);
  function updateBelt(){
    for(let i=0;i<reserves.length;i++){
      const e=i===selected?activeHeld():reserves[i];
      showSlot(i,e,i===selected);
      if(i!==selected && e && !moving(e))e.group.visible=false;
    }
  }
  function findEmptySlot() {
    for (let off = 1; off < reserves.length; off++) {
      const idx = (selected + off) % reserves.length;
      if (!reserves[idx]) return idx;
    }
    return -1;
  }
  function switchSlot(number){
    const index=number-1;
    if(!Number.isInteger(index)||index<0||index>=reserves.length)return;
    if(index===selected||reading||albumView||held?.busy||left?.busy)return;
    if(left||isLarge(held))return notify('请先放下双手占用的物品或左手文件夹');
    if(held){
      const finish=begin(held);
      reserves[selected]=held;
      held.group.position.set(.27,-.92,-.3);
      finish(.16);
    }
    held=reserves[index];
    reserves[index]=null;
    selected=index;
    if(held){
      held.group.visible=true;
      setEntryFloor(held,level());
      const finish=begin(held);
      positionHeld(held);
      finish(.19);
    }
    updateBelt();
  }
  function supports(f,self){
    const list=surfaces.filter(m=>{
      if(!m.parent||m.userData.storage===self||m.userData.storage?.state==='held')return false;
      if(self&&belongsTo(m,self.group))return false;
      const bs=m.userData.binSurface;
      if(bs&&(bs.body===self||bs.body?.state==='held'||bs.body?.physics))return false;
      const lb=m.userData.lidBin;
      if(lb&&(lb.body===self||lb.cap===self||lb.cap?.state==='held'||lb.body?.physics||lb.cap?.physics))return false;
      return !!(m.userData.tread||m.userData.floor===f);
    });
    for(const e of objects.values())if(e!==self&&e.floor===f&&e.state==='placed'&&!e.physics&&e.group.parent===scene&&(!self||!belongsTo(e.mesh,self.group)))list.push(e.mesh);
    return list;
  }
  function belongsTo(mesh,owner){
    for(let p=mesh;p;p=p.parent)if(p===owner)return true;
    return false;
  }
  function up(hit){return hit.face?.normal.clone().transformDirection(hit.object.matrixWorld).y>.65}
  function positionHeld(entry) {
    if (isLarge(entry)) {
      entry.group.position.set(0, entry.item.heavy?-.65:-.30, entry.item.heavy?-1.03:-.72);
      entry.group.rotation.set(.18, 0, 0);
    } else if (entry.item.kind === 'photo') {
      entry.group.position.set(.24, -.19, -.52);
      entry.group.rotation.set(.92, -.22, -.12);
    } else if (entry.item.kind === 'video') {
      entry.group.position.set(.27, -.24, -.58);
      entry.group.rotation.set(.62, -.22, -.12);
    } else if (entry.item.kind === 'audio') {
      entry.group.position.set(.27, -.24, -.56);
      entry.group.rotation.set(.58, -.18, -.10);
    } else {
      entry.group.position.set(.28, -.25, -.63);
      entry.group.rotation.set(.34, -.12, -.14);
    }
  }
  function positionLeft(entry) {
    const land=begin(entry);
    entry.group.position.set(-.28, -.26, -.62);
    entry.group.rotation.set(.32, .26, .14);
    land(.25);
  }
  function freeRight(){
    if(held?.unpacked && !held.busy && !left && !isLarge(held)){
      left=held;
      held=undefined;
      positionLeft(left);
    }
  }
  function releaseGrip(){
    const entry = held || left;
    if (!entry) return;
    if(entry.item.kind==='packet' && entry.unpacked){
      for(const child of entry.children)if(child.state==='stored')dispose(child);
      entry.children=[];
      entry.unpacked=false;
      if(entry.lidHinge)entry.lidHinge.rotation.x=0;
    }
    if (held === entry) held = undefined;
    else left = undefined;
  }
  let reading;
  let albumView;
  const colors = ['#cf8e78', '#79a9b9', '#789679', '#ceaa6f', '#ae90ae'];
  const imgCache = new Map();

  function crispTexture(canvas) {
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = 8;
    return texture;
  }

  function label(text, large = false, bg = '#f4e7ca', fg = '#34291d') {
    const canvas = document.createElement('canvas');
    canvas.width = large ? 2048 : 512;
    canvas.height = large ? 2560 : 256;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = fg;
    ctx.font = large ? '44px Consolas, monospace' : 'bold 34px system-ui';
    if (!large) {
      const name = [...String(text || '')];
      ctx.fillText(name.slice(0, 22).join(''), 25, 97, 460);
      if (name.length > 22) ctx.fillText(name.slice(22, 43).join('') + (name.length > 43 ? '…' : ''), 25, 151, 460);
    }
    const texture = large ? crispTexture(canvas) : new THREE.CanvasTexture(canvas);
    if (!large) {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
    }
    return { canvas, ctx, texture };
  }

  function shape(item, upright = false) {
    const group = new THREE.Group();
    const binder = item.kind === 'folder';
    const isAlbum = item.kind === 'album';
    const pouch = item.kind === 'pouch';
    const crate = item.kind === 'packet';
    const isAudio = item.kind === 'audio';
    const isVideo = item.kind === 'video';
    let dims = { width: PAPER_WIDTH, height: .009, depth: PAPER_DEPTH };
    let lidHinge;
    let mesh;

    if (crate) {
      const count = Math.max(1, Math.min(10, Number(item.count) || 4));
      const avgW = Math.max(1, Math.min(10, Number(item.avgWeight) || 4));
      const isMono = item.palette === 'mono';
      const boxW = THREE.MathUtils.clamp(.22 + count * .048 + avgW * .015, .24, .68);
      const boxH = THREE.MathUtils.clamp(.21 + avgW * .01, .22, .31);
      const boxD = .30;
      const wallT = .015;
      const frontH = Math.min(.16, boxH * .66);
      const baseColor = isMono
        ? MONO_BOX_COLORS[(item.color ?? 0) % MONO_BOX_COLORS.length]
        : item.color === undefined ? '#bb9368' : colors[item.color % colors.length];
      const wallMat = new THREE.MeshStandardMaterial({ color: baseColor, roughness: .82 });
      const innerMat = new THREE.MeshStandardMaterial({ color: isMono ? '#463b32' : '#9c7852', roughness: .9 });
      const lidColor = isMono ? '#d9d2c5' : '#dfd1b8';
      const tagBg = isMono ? '#efe9dc' : '#f4e7ca';
      const tagFg = '#2b241d';

      mesh = new THREE.Mesh(mill(boxW, wallT, boxD,.004), innerMat);
      mesh.position.y = wallT / 2;
      const leftWall = new THREE.Mesh(mill(wallT, boxH, boxD,.004), wallMat);
      leftWall.position.set(-boxW / 2 + wallT / 2, boxH / 2, 0);
      const rightWall = new THREE.Mesh(mill(wallT, boxH, boxD,.004), wallMat);
      rightWall.position.set(boxW / 2 - wallT / 2, boxH / 2, 0);
      const backWall = new THREE.Mesh(mill(boxW, boxH, wallT,.004), wallMat);
      backWall.position.set(0, boxH / 2, -boxD / 2 + wallT / 2);
      const frontWall = new THREE.Mesh(mill(boxW, frontH, wallT,.004), wallMat);
      frontWall.position.set(0, frontH / 2, boxD / 2 - wallT / 2);
      const grip = new THREE.Mesh(mill(Math.min(.095, boxW * .4), .024, .01,.004),
        new THREE.MeshStandardMaterial({ color: isMono ? '#b89658' : '#443c34', metalness: isMono ? .55 : 0, roughness: isMono ? .35 : .7 }));
      grip.position.set(0, frontH * .58, boxD / 2 + .004);
      const tag = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(.20, boxW - .04), .052),
        new THREE.MeshBasicMaterial({ map: label(`${item.name} (${count})`, false, tagBg, tagFg).texture }));
      tag.position.set(0, frontH * .27, boxD / 2 + .003);

      lidHinge = new THREE.Group();
      lidHinge.position.set(0, boxH, -boxD / 2);
      const lid = new THREE.Mesh(mill(boxW + .018, .018, boxD + .018,.004),
        new THREE.MeshStandardMaterial({ color: lidColor, roughness: .8 }));
      lid.position.set(0, .009, boxD / 2);
      lidHinge.add(lid);

      group.add(mesh, leftWall, rightWall, backWall, frontWall, grip, tag, lidHinge);
      group.userData.lid = lidHinge;
      dims = { width: boxW, height: boxH, depth: boxD };
    } else if (pouch) {
      const w = .28, h = .022, d = .22;
      mesh = new THREE.Mesh(mill(w, h, d,.004),
        new THREE.MeshStandardMaterial({ color: '#c89d66', roughness: .88 }));
      mesh.position.y = h / 2;
      const flap = new THREE.Mesh(mill(w, .006, .065,.004),
        new THREE.MeshStandardMaterial({ color: '#b58852', roughness: .85 }));
      flap.position.set(0, h + .002, -.077);
      const clasp = new THREE.Mesh(new THREE.CylinderGeometry(.014, .014, .008, 12),
        new THREE.MeshStandardMaterial({ color: '#5c3b22', roughness: .6 }));
      clasp.position.set(0, h + .005, -.05);
      const tag = new THREE.Mesh(new THREE.PlaneGeometry(.22, .085),
        new THREE.MeshBasicMaterial({ map: label(item.name).texture }));
      tag.rotation.x = -Math.PI / 2;
      tag.position.set(0, h + .002, .04);
      group.add(mesh, flap, clasp, tag);
      dims = { width: w, height: h, depth: d };
    } else if (isAlbum) {
      const hash = [...String(item.name || '')].reduce((s, c) => s + c.charCodeAt(0), 0);
      const coverColor = ALBUM_COLORS[hash % ALBUM_COLORS.length];
      if (upright) {
        const thick = .056, h = .255, d = .26;
        mesh = new THREE.Mesh(mill(thick, h, d,.004),
          new THREE.MeshStandardMaterial({ color: coverColor, roughness: .58 }));
        mesh.position.y = h / 2;
        const goldBand = new THREE.MeshStandardMaterial({ color: '#d4ab62', roughness: .32, metalness: .65 });
        const topBand = new THREE.Mesh(new THREE.BoxGeometry(thick + .002, .012, .006), goldBand);
        topBand.position.set(0, h - .03, d / 2 + .001);
        const botBand = new THREE.Mesh(new THREE.BoxGeometry(thick + .002, .012, .006), goldBand);
        botBand.position.set(0, .035, d / 2 + .001);
        const spineTag = new THREE.Mesh(new THREE.PlaneGeometry(thick * .82, .14),
          new THREE.MeshBasicMaterial({ map: label(item.name, false, '#f6ebd0', '#2b1e16').texture }));
        spineTag.position.set(0, h * .5, d / 2 + .0025);
        const pages = new THREE.Mesh(mill(thick - .01, h - .018, d - .014,.004),
          new THREE.MeshStandardMaterial({ color: '#f3ead4', roughness: .9 }));
        pages.position.set(0, h / 2, -.005);
        group.add(mesh, pages, topBand, botBand, spineTag);
        dims = { width: thick, height: h, depth: d };
      } else {
        const tall = .056;
        mesh = new THREE.Mesh(mill(PAPER_WIDTH, tall, PAPER_DEPTH,.004),
          new THREE.MeshStandardMaterial({ color: coverColor, roughness: .58 }));
        mesh.position.y = tall / 2;
        const tag = new THREE.Mesh(new THREE.PlaneGeometry(.24, .09),
          new THREE.MeshBasicMaterial({ map: label(item.name, false, '#f6ebd0', '#2b1e16').texture }));
        tag.rotation.x = -Math.PI / 2;
        tag.position.set(0, tall + .002, .02);
        const gold = new THREE.Mesh(new THREE.BoxGeometry(.016, tall + .004, PAPER_DEPTH + .004),
          new THREE.MeshStandardMaterial({ color: '#d4ab62', roughness: .32, metalness: .65 }));
        gold.position.set(-PAPER_WIDTH / 2 + .008, tall / 2, 0);
        group.add(mesh, tag, gold);
        dims = { width: PAPER_WIDTH, height: tall, depth: PAPER_DEPTH };
      }
    } else if (binder) {
      const hash = [...String(item.name || '')].reduce((s, c) => s + c.charCodeAt(0), 0);
      const w = Math.max(1, Math.min(10, Number(item.weight) || 4));
      const isMono = item.palette === 'mono';
      const color = isMono ? MONO_PALETTE[hash % MONO_PALETTE.length] : '#2e5fa1';
      const darkCover = isMono && MONO_DARK.has(color);
      const tagBg = isMono ? (darkCover ? '#2c3035' : '#f2ece0') : '#f4e7ca';
      const tagFg = isMono ? (darkCover ? '#f0e7d5' : '#2b241c') : '#34291d';
      if (upright) {
        const thick = THREE.MathUtils.clamp(.028 + w * .0042, .030, .072);
        const h = THREE.MathUtils.clamp(.22 + w * .014 + (hash % 3) * .012, .23, .38);
        const d = .25;
        mesh = new THREE.Mesh(mill(thick, h, d,.004),
          new THREE.MeshStandardMaterial({ color, roughness: isMono ? .66 : .72 }));
        mesh.position.y = h / 2;
        const spineTag = new THREE.Mesh(new THREE.PlaneGeometry(thick * .84, Math.min(.145, h * .52)),
          new THREE.MeshBasicMaterial({ map: label(item.name, false, tagBg, tagFg).texture }));
        spineTag.position.set(0, h * .54, d / 2 + .002);
        const topRim = new THREE.Mesh(new THREE.BoxGeometry(thick - .008, .012, d - .014),
          new THREE.MeshStandardMaterial({ color: '#eee2c9' }));
        topRim.position.set(0, h - .004, 0);
        group.add(mesh, spineTag, topRim);
        const grommet=new THREE.Mesh(new THREE.TorusGeometry(.011,.002,6,24),new THREE.MeshStandardMaterial({color:'#c0c7cc',metalness:.54}));
        grommet.position.set(0,h*.157,d/2+.002);
        const hole=new THREE.Mesh(new THREE.CircleGeometry(.011,24),new THREE.MeshBasicMaterial({color:'#172134'}));
        hole.position.copy(grommet.position);
        group.add(grommet,hole);
        if (isMono) {
          const bandMat = new THREE.MeshStandardMaterial({ color: darkCover ? '#c5a15c' : '#4a4035', roughness: .38, metalness: darkCover ? .55 : 0 });
          const band = new THREE.Mesh(new THREE.BoxGeometry(thick + .002, .009, .005), bandMat);
          band.position.set(0, .045, d / 2 + .001);
          group.add(band);
        }
        dims = { width: thick, height: h, depth: d };
      } else {
        const tall = THREE.MathUtils.clamp(.044 + w * .004, .046, .084);
        mesh = new THREE.Mesh(mill(PAPER_WIDTH, tall, PAPER_DEPTH,.004),
          new THREE.MeshStandardMaterial({ color, roughness: isMono ? .66 : .75 }));
        mesh.position.y = tall / 2;
        const tag = new THREE.Mesh(new THREE.PlaneGeometry(.267, .052),
          new THREE.MeshBasicMaterial({ map: label(item.name, false, tagBg, tagFg).texture }));
        tag.rotation.x = -Math.PI / 2;
        tag.position.set(0, tall + .002, .066);
        const spine = new THREE.Mesh(new THREE.PlaneGeometry(.272, Math.min(.048, tall * .8)), tag.material);
        spine.position.set(0, tall / 2, .122);
        const rim = new THREE.Mesh(new THREE.BoxGeometry(.298, Math.min(.046, tall * .75), .018),
          new THREE.MeshStandardMaterial({ color: '#eee2c9' }));
        rim.position.set(0, tall * .5, -.117);
        group.add(mesh, tag, spine, rim);
        dims = { width: PAPER_WIDTH, height: tall, depth: PAPER_DEPTH };
      }
    } else if (isAudio) {
      const hash = [...String(item.name || '')].reduce((s, c) => s + c.charCodeAt(0), 0);
      const ext = (String(item.name || '').match(/\.[^.]+$/) || [''])[0].toLowerCase();
      const useVinyl = ['.flac', '.wav', '.ape', '.alac'].includes(ext) || hash % 2 === 0;
      if (useVinyl) {
        const sleeveW = .22, sleeveH = .016, sleeveD = .235;
        const sleeveColor = VINYL_SLEEVE_COLORS[hash % VINYL_SLEEVE_COLORS.length];
        mesh = new THREE.Mesh(mill(sleeveW, sleeveH, sleeveD, .003),
          new THREE.MeshStandardMaterial({ color: sleeveColor, roughness: .72 }));
        mesh.position.set(-.035, sleeveH / 2, 0);
        const coverTag = new THREE.Mesh(new THREE.PlaneGeometry(.17, .09),
          new THREE.MeshBasicMaterial({ map: label(item.name, false, '#f4e7ca', '#241a12').texture }));
        coverTag.rotation.x = -Math.PI / 2;
        coverTag.position.set(-.035, sleeveH + .0015, .02);
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(.106, .106, .006, 28),
          new THREE.MeshStandardMaterial({ color: '#141518', roughness: .22, metalness: .35 }));
        disc.position.set(.038, .008, 0);
        const groove = new THREE.Mesh(new THREE.TorusGeometry(.078, .0018, 6, 32),
          new THREE.MeshStandardMaterial({ color: '#2b2e33', roughness: .3, metalness: .5 }));
        groove.rotation.x = Math.PI / 2;
        groove.position.set(.038, .0115, 0);
        const centerLbl = new THREE.Mesh(new THREE.CylinderGeometry(.036, .036, .007, 20),
          new THREE.MeshStandardMaterial({ color: colors[hash % colors.length], roughness: .65 }));
        centerLbl.position.set(.038, .0085, 0);
        const hole = new THREE.Mesh(new THREE.CylinderGeometry(.006, .006, .009, 12),
          new THREE.MeshStandardMaterial({ color: '#0d0e10' }));
        hole.position.set(.038, .0085, 0);
        group.add(mesh, coverTag, disc, groove, centerLbl, hole);
        dims = { width: .29, height: .018, depth: sleeveD };
      } else {
        const cw = .19, ch = .024, cd = .125;
        const bodyColor = CASSETTE_COLORS[hash % CASSETTE_COLORS.length];
        mesh = new THREE.Mesh(mill(cw, ch, cd, .005),
          new THREE.MeshStandardMaterial({ color: bodyColor, roughness: .42, metalness: .08 }));
        mesh.position.y = ch / 2;
        const bridge = new THREE.Mesh(mill(cw * .78, .009, .026, .002),
          new THREE.MeshStandardMaterial({ color: '#232629', roughness: .5 }));
        bridge.position.set(0, ch + .001, cd / 2 - .015);
        const tapeLabel = new THREE.Mesh(new THREE.PlaneGeometry(.158, .062),
          new THREE.MeshBasicMaterial({ map: label(item.name, false, '#f6ecd3', '#231b14').texture }));
        tapeLabel.rotation.x = -Math.PI / 2;
        tapeLabel.position.set(0, ch + .0018, -.016);
        const win = new THREE.Mesh(new THREE.BoxGeometry(.104, .005, .028),
          new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: .25, metalness: .4 }));
        win.position.set(0, ch + .0025, -.005);
        const spoolMat = new THREE.MeshStandardMaterial({ color: '#efe8d5', roughness: .5 });
        const hubL = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .008, 16), spoolMat);
        hubL.position.set(-.036, ch + .003, -.005);
        const hubR = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .008, 16), spoolMat);
        hubR.position.set(.036, ch + .003, -.005);
        group.add(mesh, bridge, tapeLabel, win, hubL, hubR);
        dims = { width: cw, height: ch + .004, depth: cd };
      }
    } else if (isVideo) {
      const hash = [...String(item.name || '')].reduce((s, c) => s + c.charCodeAt(0), 0);
      const r = .124, h = .044;
      const metal = new THREE.MeshStandardMaterial({ color: '#8f98a2', roughness: .32, metalness: .72 });
      const filmMat = new THREE.MeshStandardMaterial({ color: '#1e1b18', roughness: .42, metalness: .2 });
      const brassHub = new THREE.MeshStandardMaterial({ color: '#c49b52', roughness: .3, metalness: .75 });
      mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, .007, 28), metal);
      mesh.position.y = .0035;
      const coil = new THREE.Mesh(new THREE.CylinderGeometry(r * .76, r * .76, h - .014, 24), filmMat);
      coil.position.y = h / 2;
      const topFlange = new THREE.Mesh(new THREE.CylinderGeometry(r, r, .007, 28), metal);
      topFlange.position.y = h - .0035;
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(.026, .026, h + .006, 18), brassHub);
      hub.position.y = h / 2;
      const spokeMat = new THREE.MeshStandardMaterial({ color: '#1c2024', roughness: .5 });
      for (let i = 0; i < 3; i++) {
        const a = i * (Math.PI * 2 / 3);
        const slot = new THREE.Mesh(new THREE.CylinderGeometry(.022, .022, .009, 14), spokeMat);
        slot.position.set(Math.cos(a) * .068, h - .003, Math.sin(a) * .068);
        group.add(slot);
      }
      const tail = new THREE.Mesh(new THREE.BoxGeometry(.095, .003, .028), filmMat);
      tail.position.set(r * .88, .016, .04);
      tail.rotation.y = -.28;
      const perf = new THREE.Mesh(new THREE.BoxGeometry(.088, .004, .018),
        new THREE.MeshStandardMaterial({ color: '#c99c4a', roughness: .5 }));
      perf.position.set(r * .88, .0165, .04);
      perf.rotation.y = -.28;
      const reelTag = new THREE.Mesh(new THREE.PlaneGeometry(.12, .046),
        new THREE.MeshBasicMaterial({ map: label(item.name, false, colors[hash % colors.length], '#fff7e6').texture }));
      reelTag.rotation.x = -Math.PI / 2;
      reelTag.position.set(0, h + .002, .055);
      group.add(mesh, coil, topFlange, hub, tail, perf, reelTag);
      dims = { width: r * 2, height: h + .004, depth: r * 2 };
    } else if (item.kind === 'photo') {
      const pw = .22, ph = .007, pd = .165;
      mesh = new THREE.Mesh(mill(pw, ph, pd, .002),
        new THREE.MeshStandardMaterial({ color: '#f8f4ea', roughness: .42, metalness: .04 }));
      mesh.position.y = ph / 2;
      const pCanvas = document.createElement('canvas');
      pCanvas.width = 768;
      pCanvas.height = 576;
      const pCtx = pCanvas.getContext('2d');
      pCtx.imageSmoothingEnabled = true;
      pCtx.imageSmoothingQuality = 'high';
      const pTex = crispTexture(pCanvas);
      const drawPrint = img => {
        pCtx.fillStyle = '#fffaf0';
        pCtx.fillRect(0, 0, 768, 576);
        pCtx.strokeStyle = '#d8cbb4';
        pCtx.lineWidth = 6;
        pCtx.strokeRect(3, 3, 762, 570);
        if (img) {
          const maxW = 708, maxH = 478;
          const ir = img.width / (img.height || 1);
          let dw = maxW, dh = maxH;
          if (ir > maxW / maxH) dh = maxW / ir; else dw = maxH * ir;
          pCtx.drawImage(img, (768 - dw) / 2, 26 + (maxH - dh) / 2, dw, dh);
        } else {
          pCtx.fillStyle = '#e5dccb';
          pCtx.fillRect(30, 26, 708, 478);
        }
        pCtx.fillStyle = '#3b2b1d';
        pCtx.font = 'bold 26px system-ui';
        pCtx.fillText(String(item.name || '照片').slice(0, 32), 34, 544, 700);
        pTex.needsUpdate = true;
      };
      drawPrint(imgCache.get(String(item.id)));
      if (item.id) loadImage(item.id).then(drawPrint).catch(() => {});
      const front = new THREE.Mesh(new THREE.PlaneGeometry(pw - .008, pd - .008),
        new THREE.MeshBasicMaterial({ map: pTex, toneMapped: false }));
      front.rotation.x = -Math.PI / 2;
      front.position.y = ph + .001;
      group.add(mesh, front);
      dims = { width: pw, height: ph, depth: pd };
    } else {
      const tall = .009;
      mesh = new THREE.Mesh(mill(PAPER_WIDTH, tall, PAPER_DEPTH,.004),
        new THREE.MeshStandardMaterial({ color: '#f2e4c7', roughness: .85 }));
      mesh.position.y = tall / 2;
      const tag = new THREE.Mesh(new THREE.PlaneGeometry(.267, .127),
        new THREE.MeshBasicMaterial({ map: label(item.name).texture }));
      tag.rotation.x = -Math.PI / 2;
      tag.position.set(0, tall + .002, 0);
      group.add(mesh, tag);
      dims = { width: PAPER_WIDTH, height: tall, depth: PAPER_DEPTH };
    }

    const storageData = { uid: item.key + '#' + (++uidSeq), item, group, mesh, state: 'stored', floor: level(), children: [], home: null, touched: performance.now(), dims, lidHinge, upright };
    group.traverse(child => { if (child.isMesh) child.userData.storage = storageData; });
    massOf(storageData);
    return storageData;
  }

  function stopPhysics(entry) {
    if (!entry) return;
    entry.physics = null;
    activeBodies.delete(entry);
  }

  function dispose(entry) {
    stopPhysics(entry);
    for (const child of entry.children) if (child.state === 'stored') dispose(child);
    if (objects.get(entry.uid) === entry) objects.delete(entry.uid);
    entry.group.removeFromParent();
    entry.group.traverse(node => {
      node.geometry?.dispose();
      node.material?.map?.dispose();
      node.material?.dispose();
    });
  }

  // Pack books/binders/albums/boxes cleanly side-by-side without overlap; stop at shelf edge
  function arrangeTightUpright(parent, entries, width, height, depth, gap = .006, itemFloor = level()) {
    const visible = [];
    const seen = new Set();
    let cursorX = -width / 2 + .02;
    for (const item of entries) {
      if (seen.has(item.key) || present(item)) continue;
      seen.add(item.key);
      const useUpright = item.kind === 'folder' || item.kind === 'album';
      const entry = shape(item, useUpright);
      const scale = useUpright ? 1
        : item.kind === 'packet' ? Math.min(.86, (width - .08) / Math.max(.32, entry.dims.width))
        : Math.min(.75, (width - .06) / Math.max(.24, entry.dims.width));
      const itemW = entry.dims.width * scale;
      if (cursorX + itemW > width / 2 - .02) {
        dispose(entry);
        break;
      }
      entry.group.scale.setScalar(scale);
      entry.group.position.set(cursorX + itemW / 2, height + (useUpright ? 0 : .004), depth);
      entry.floor = itemFloor;
      entry.group.traverse(child => { if (child.isMesh) child.userData.floor = itemFloor; });
      cursorX += itemW + (useUpright ? gap : .024);
      parent.add(entry.group);
      objects.set(entry.uid, entry);
      visible.push(entry);
    }
    return visible;
  }

  // Pack crates/boxes tightly left to right inside drawers or open shelves (or 2 clean rows when fanning out a folder)
  function arrangeTightBoxes(parent, entries, width, height, depth, isDrawer = false, itemFloor = level()) {
    const visible = [];
    const seen = new Set();
    const unique = [];
    for (const item of entries) {
      if (seen.has(item.key) || present(item)) continue;
      seen.add(item.key);
      unique.push(item);
    }
    if (!isDrawer && unique.length > 5) {
      const perRow = Math.ceil(unique.length / 2);
      const gap = .028;
      const cellW = .30;
      for (let r = 0; r < 2; r++) {
        const rowItems = unique.slice(r * perRow, (r + 1) * perRow);
        const rowW = rowItems.length * cellW + Math.max(0, rowItems.length - 1) * gap;
        let rx = -rowW / 2;
        const rz = depth + r * .30;
        for (const item of rowItems) {
          const entry = shape(item, false);
          entry.group.position.set(rx + cellW / 2, height, rz);
          entry.floor = itemFloor;
          entry.group.traverse(child => { if (child.isMesh) child.userData.floor = itemFloor; });
          rx += cellW + gap;
          parent.add(entry.group);
          objects.set(entry.uid, entry);
          visible.push(entry);
        }
      }
      return visible;
    }
    const widths = unique.map(item => {
      if (item.kind !== 'packet') return .30;
      const c = Math.max(1, Math.min(10, Number(item.count) || 4));
      const aw = Math.max(1, Math.min(10, Number(item.avgWeight) || 4));
      return THREE.MathUtils.clamp(.22 + c * .048 + aw * .015, .24, .68);
    });
    const gap = .018;
    const totalW = widths.reduce((a, b) => a + b, 0) + gap * Math.max(0, unique.length - 1);
    const scale = isDrawer && totalW > width ? Math.max(.42, width / totalW) : 1;
    let cursorX = isDrawer ? (-width / 2 + .02) : (-totalW / 2);
    for (let i = 0; i < unique.length; i++) {
      const item = unique[i];
      const entry = shape(item, false);
      const itemW = entry.dims.width * scale;
      if (isDrawer && cursorX + itemW > width / 2 - .015) {
        dispose(entry);
        break;
      }
      entry.group.scale.setScalar(scale);
      entry.group.position.set(cursorX + itemW / 2, height, depth);
      entry.floor = itemFloor;
      entry.group.traverse(child => { if (child.isMesh) child.userData.floor = itemFloor; });
      cursorX += itemW + gap * scale;
      parent.add(entry.group);
      objects.set(entry.uid, entry);
      visible.push(entry);
    }
    return visible;
  }

  function arrangeInCrate(parentEntry, entries) {
    const { width } = parentEntry.dims;
    const innerW = width - .036;
    const visible = [];
    const seen = new Set();
    let cursorX = -innerW / 2;
    const gap = .005;
    for (const item of entries) {
      if (seen.has(item.key) || present(item)) continue;
      seen.add(item.key);
      const useUpright = item.kind === 'folder' || item.kind === 'album';
      const entry = shape(item, useUpright);
      const itemW = useUpright ? entry.dims.width : .042;
      if (cursorX + itemW > innerW / 2 + .01) break;
      if (useUpright) {
        entry.group.position.set(cursorX + itemW / 2, .016, 0);
      } else {
        entry.group.scale.setScalar(Math.min(.72, innerW / .34));
        entry.group.position.set(cursorX + itemW / 2, .022, 0);
      }
      entry.floor = parentEntry.floor;
      setEntryFloor(entry, parentEntry.floor);
      cursorX += itemW + gap;
      parentEntry.group.add(entry.group);
      objects.set(entry.uid, entry);
      visible.push(entry);
    }
    return visible;
  }

  function stock(drawer, entries) {
    for (const item of drawer.stock ?? []) if (item.state === 'stored' && item.group.parent===drawer.drawer && !item.custom) dispose(item);
    const dFloor = drawer.floor ?? level();
    const dZ = drawer.contentsZ ?? (drawer.tight ? -.02 : -.22);
    if (drawer.tight) {
      drawer.stock = arrangeTightUpright(drawer.drawer, entries, drawer.width - .04, drawer.contentsY, dZ, .006, dFloor);
    } else {
      drawer.stock = arrangeTightBoxes(drawer.drawer, entries, drawer.width - .08, drawer.contentsY, dZ, true, dFloor);
    }
    if(drawer.bin && drawer.stock.length){
      const last=drawer.stock.at(-1);
      const shift=-(drawer.stock[0].group.position.x+last.group.position.x)/2;
      for(const item of drawer.stock)item.group.position.x+=shift;
    }
    for (const item of drawer.stock) item.drawer = drawer;
    if(drawer.customized)repack(drawer);
  }

  function repack(d){
    const items=[...objects.values()].filter(e=>e.group.parent===d.drawer && ['stored','open'].includes(e.state));
    const gap=.008, usable=d.width-((d.tight||d.manual) ? .05 : .24);
    const scales=items.map(e=>Math.min(1,(d.clearance??.42)/e.dims.height,.34/e.dims.depth));
    const width=items.reduce((w,e,i)=>w+scales[i]*e.dims.width,0);
    const factor=Math.min(1,usable/(width+gap*items.length));
    let x=-(width+gap*(items.length-1))*factor/2;
    for(const [i,e] of items.entries()){
      const scale=scales[i]*factor,w=e.dims.width*scale;
      const settle=begin(e);
      e.group.scale.setScalar(scale);
      e.group.position.set(x+w/2,(d.contentsY??0)+.002,d.contentsZ??(d.tight?-.02:-.22));
      x+=w+gap*factor;
      settle(.35);
    }
  }
  function putIn(d){
    const e=activeHeld();
    if(e?.item.heavy||e?.item.lid||e?.slot===d)return notify('请把它放到平面上。');
    if(!e||e.busy)return;
    if(d.loading||(!d.manual&&!d.stock)){notify('正在打开柜格，稍后按 Q 放入。');return;}
    const land=begin(e);
    releaseGrip();
    if(e.owner)e.owner.children=e.owner.children.filter(child=>child!==e);
    e.owner=undefined;
    e.home=null;
    e.custom=true;
    e.state='stored';
    e.onFloor=false;
    e.drawer=d.openShelf?undefined:d;
    d.drawer.add(e.group);
    e.group.rotation.set(0,0,0);
    setEntryFloor(e,level());
    d.customized=true;
    repack(d);
    e.home={
      parent:d.drawer,
      position:e.group.position.clone(),
      rotation:e.group.rotation.clone(),
      scale:e.group.scale.clone(),
      floor:level(),
      drawer:d.openShelf?undefined:d,
      openShelf:!!d.openShelf,
    };
    land();
    onSound?.('place', d.drawer.getWorldPosition(new THREE.Vector3()), 0.72);
    notify('已放入「'+e.item.name+'」。');
  }
  function present(item){
    return [...objects.values()].some(e=>e.item.key===item.key || (item.id && e.item.id===item.id));
  }
  function saveHomeIfMissing(entry) {
    if (!entry.home && (entry.state === 'stored' || entry.item.kind === 'prop')) {
      entry.home = {
        parent: entry.group.parent || scene,
        position: entry.group.position.clone(),
        rotation: entry.group.rotation.clone(),
        scale: entry.group.scale.clone(),
        floor: entry.floor,
        drawer: entry.drawer,
        owner: entry.owner,
        openShelf: !entry.drawer,
      };
    }
  }
  function take(entry) {
    entry.loaded=false;
    if (isLarge(entry)) {
      if (left) { notify('搬收纳箱需要两只手，请先按 Q 放下手里的东西。'); return; }
      if (held) {
        const freeIdx = !isLarge(held) ? findEmptySlot() : -1;
        if (freeIdx < 0) { notify('搬收纳箱需要两只手，请先按 Q 放下手里的东西。'); return; }
        const stw = begin(held);
        reserves[selected] = held;
        held.group.position.set(.27, -.92, -.3);
        stw(.16);
        selected = freeIdx;
        held = undefined;
      }
      const land=begin(entry);
      stopPhysics(entry);
      saveHomeIfMissing(entry);
      held = entry;
      entry.drawer = undefined;
      entry.state = 'held';
      entry.touched = performance.now();
      entry.group.removeFromParent();
      camera.add(entry.group);
      entry.group.scale.setScalar(1);
      entry.group.visible = true;
      positionHeld(entry);
      land();
      updateBelt();
      notify('双手抱起了「' + entry.item.name + '」。轻按 Q 放下，长按 Q 蓄力扔出，E 掀开盖子。');
      return;
    }
    freeRight();
    if (held) {
      const freeIdx = findEmptySlot();
      if (freeIdx < 0) { notify('物品栏已满（3/3），请先按 Q 放下部分物品。'); return; }
      const stw = begin(held);
      reserves[selected] = held;
      held.group.position.set(.27, -.92, -.3);
      held.group.rotation.set(.34, -.12, -.14);
      stw(.16);
      selected = freeIdx;
      held = undefined;
    }
    const land = begin(entry);
    stopPhysics(entry);
    saveHomeIfMissing(entry);
    held = entry;
    entry.drawer = undefined;
    entry.state = 'held';
    entry.touched = performance.now();
    entry.group.removeFromParent();
    camera.add(entry.group);
    entry.group.scale.setScalar(1);
    entry.group.visible = true;
    positionHeld(entry);
    if (entry.item.cloth) entry.cloth?.onPick?.();
    land(.20);
    updateBelt();
    onSound?.('pickup', camera.position.clone(), 0.7);
    notify('已拿取「' + entry.item.name + '」（切至第 ' + (selected + 1) + ' 格）');
    if (entry.item.cloth) {
      entry.cloth?.onPick?.();
      notify('拿起了「' + entry.item.name + '」。轻按 Q 放下，长按 Q 扔出（会飘散变乱）' + (entry.cloth?.isMessy() ? '，E 叠整齐' : ''));
      return;
    }
    if (left) notify('左手拿着「' + left.item.name + '」，右手已取出「' + entry.item.name + '」。');
    else notify('右手拿起了「' + entry.item.name + '」。轻按 Q 放下，长按 Q 蓄力，松开扔出。');
  }

  function setEntryFloor(entry, f) {
    entry.floor = f;
    entry.group.traverse(child => {
      if (child.isMesh && child.userData) child.userData.floor = f;
    });
  }

  function worldToBinLocal(x, z, bx, bz, yaw) {
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const dx = x - bx, dz = z - bz;
    return { lx: dx * cos - dz * sin, lz: dx * sin + dz * cos, cos, sin };
  }

  function obbLocalExtents(quat, yaw, hx, hy, hz) {
    const qLocal = new THREE.Quaternion().setFromAxisAngle(worldUp, -yaw).multiply(quat);
    return obbHalfExtents(qLocal, hx, hy, hz);
  }

  const _binPos = new THREE.Vector3();
  const _lidPos = new THREE.Vector3();
  function binWorldPos(bin, out = _binPos) {
    bin.shell.updateWorldMatrix?.(true, false);
    return bin.shell.getWorldPosition(out);
  }
  function lidWorldPos(bin, out = _lidPos) {
    bin.lid.updateWorldMatrix?.(true, false);
    return bin.lid.getWorldPosition(out);
  }

  function findContainingBin(x, y, z, f) {
    const bins = physicsEnv?.getBins?.() ?? [];
    for (const bin of bins) {
      if (!bin.detached || bin.floor !== f) continue;
      if (bin.body && (bin.body.state !== 'placed' || bin.body.physics)) continue;
      const p = binWorldPos(bin);
      const { lx, lz } = worldToBinLocal(x, z, p.x, p.z, bin.shell.rotation.y);
      const ly = y - p.y;
      if (Math.abs(lx) <= 0.39 && Math.abs(lz) <= 0.295 && ly >= 0.08 && ly <= 0.54) {
        return bin;
      }
    }
    return null;
  }

  function supportHeightAt(x, y, z, body) {
    const rise = physicsEnv?.rise ?? 3.22;
    const bmDepth = physicsEnv?.bmDepth ?? 3.8;
    const stairways = physicsEnv?.getStairways?.() ?? [];
    const trapOpen = !!physicsEnv?.isTrapOpen?.();
    let bestY = body.floor < 0 ? -bmDepth : body.floor * rise;
    const baseFloorY = bestY;
    // Footprint-aware rug clearance so NO corner or edge of papers/pouches dips under a rug!
    if (y <= baseFloorY + 0.25 && physicsEnv?.rugHeightUnderBox) {
      const rugTop = physicsEnv.rugHeightUnderBox(x, z, (body.hx || 0.08) + 0.02, (body.hz || 0.08) + 0.02, body.floor) || 0;
      if (rugTop > 0) bestY = Math.max(bestY, baseFloorY + rugTop);
    }
    body.inFlightZone=false;
    for (const s of stairways) {
      if(body.floor!==s.fromFloor&&body.floor!==s.toFloor)continue;
      if (s.toFloor === -1 && body.floor === 0 && !trapOpen) continue;
      if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ) {
        const posAlong = s.axis === 'x' ? x : z;
        const t = THREE.MathUtils.clamp((posAlong - s.startPos) / (s.endPos - s.startPos), 0, 1);
        body.inFlightZone=true;
        const step=Math.max(1,Math.min(18,Math.ceil(t*18-1e-6)));
        const stairY=THREE.MathUtils.lerp(s.startY,s.endY,step/18);
        bestY=y>=stairY-.13?stairY:Math.min(s.startY,s.endY);
        body.floor=y>(s.startY+s.endY)/2?Math.max(s.fromFloor,s.toFloor):Math.min(s.fromFloor,s.toFloor);
      }
    }
    const bins = physicsEnv?.getBins?.() ?? [];
    for (const bin of bins) {
      if (body.entry && body.entry === bin.body) continue;
      if (bin.floor === body.floor && (!bin.body || (bin.body.state === 'placed' && !bin.body.physics))) {
        const p = binWorldPos(bin);
        const by = p.y;
        const { lx, lz } = worldToBinLocal(x, z, p.x, p.z, bin.shell.rotation.y);
        if (bin.detached) {
          if ((body.entry?.item?.lid || body.entry?.item?.heavy) && Math.abs(lx) <= 0.46 && Math.abs(lz) <= 0.36 && y >= by + 0.42) {
            bestY = Math.max(bestY, by + 0.50);
          } else if (Math.abs(lx) <= 0.39 && Math.abs(lz) <= 0.295) {
            if (by + 0.125 <= y + 0.18 && by + 0.125 > bestY) bestY = by + 0.125;
            // Support gentle stacking on top of already-settled items inside this bin
            for (const e of objects.values()) {
              if (e.drawer !== bin || e.state !== 'placed' || e.physics || e.busy) continue;
              const top = Math.min(by + 0.44, by + 0.125 + Math.max(0.03, e.dims?.height || 0.06));
              if (top <= y + 0.18 && top > bestY) bestY = top;
            }
          } else if (Math.abs(lx) <= 0.455 && Math.abs(lz) <= 0.355 && y >= by + 0.42 && by + 0.50 <= y + 0.18) {
            bestY = Math.max(bestY, by + 0.50);
          }
        } else if (Math.abs(lx) <= 0.47 && Math.abs(lz) <= 0.38 && y >= by + 0.44) {
          bestY = Math.max(bestY, by + 0.58);
        }
      }
      if (bin.detached && bin.cap?.state === 'placed' && !bin.cap?.physics && bin.cap.floor === body.floor) {
        const lp = lidWorldPos(bin);
        const lyTop = lp.y + 0.038;
        const ll = worldToBinLocal(x, z, lp.x, lp.z, bin.lid.rotation.y);
        if (Math.abs(ll.lx) <= 0.47 && Math.abs(ll.lz) <= 0.38 && lyTop <= y + 0.18) {
          bestY = Math.max(bestY, lyTop);
        }
      }
    }
    if (surfaces?.length) {
      const floorSurfaces=supports(body.floor,body.entry);
      if (floorSurfaces.length) {
        downRay.set(new THREE.Vector3(x, y + .35, z), downDir);
        const hits = downRay.intersectObjects(floorSurfaces, false);
        for (const hit of hits) {
          if (up(hit) && (!body.inFlightZone || hit.object.userData.tread || hit.object.material.transparent) && hit.point.y <= y + .24 && hit.point.y > bestY) bestY = hit.point.y;
        }
      }
    }
    return {supportY:bestY,baseFloorY:body.floor<0?-bmDepth:body.floor*rise};
  }

  function obbHalfExtents(quat, hx, hy, hz) {
    const e = new THREE.Matrix4().makeRotationFromQuaternion(quat).elements;
    return {
      x: Math.abs(e[0]) * hx + Math.abs(e[4]) * hy + Math.abs(e[8]) * hz,
      y: Math.abs(e[1]) * hx + Math.abs(e[5]) * hy + Math.abs(e[9]) * hz,
      z: Math.abs(e[2]) * hx + Math.abs(e[6]) * hy + Math.abs(e[10]) * hz,
    };
  }

  function snapToNearestFace(body) {
    const axes = [
      { v: new THREE.Vector3(1, 0, 0), half: body.hx },
      { v: new THREE.Vector3(-1, 0, 0), half: body.hx },
      { v: new THREE.Vector3(0, 1, 0), half: body.hy },
      { v: new THREE.Vector3(0, -1, 0), half: body.hy },
      { v: new THREE.Vector3(0, 0, 1), half: body.hz },
      { v: new THREE.Vector3(0, 0, -1), half: body.hz },
    ];
    let best = axes[2];
    let bestDot = -2;
    let bestWorld = new THREE.Vector3(0, 1, 0);
    for (const ax of axes) {
      const w = ax.v.clone().applyQuaternion(body.quat);
      const d = w.dot(worldUp);
      if (d > bestDot) { bestDot = d; best = ax; bestWorld = w; }
    }
    const align = new THREE.Quaternion().setFromUnitVectors(bestWorld.normalize(), worldUp);
    body.quat.premultiply(align).normalize();
    return best.half;
  }

  function cancelPendingLoad(entry) {
    if (!entry) return;
    entry._loadToken = (entry._loadToken || 0) + 1;
    entry.busy = false;
  }

  function sweepSegmentAABB(x0, z0, x1, z1, cx, cz, hx, hz) {
    const minX = cx - hx, maxX = cx + hx;
    const minZ = cz - hz, maxZ = cz + hz;
    const dx = x1 - x0, dz = z1 - z0;
    let tMin = 0, tMax = 1, nx = 0, nz = 0;
    if (Math.abs(dx) < 1e-8) {
      if (x0 < minX || x0 > maxX) return null;
    } else {
      const inv = 1 / dx;
      let t1 = (minX - x0) * inv, t2 = (maxX - x0) * inv;
      let sNx = -1;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sNx = 1; }
      if (t1 > tMin) { tMin = t1; nx = sNx; nz = 0; }
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
    }
    if (Math.abs(dz) < 1e-8) {
      if (z0 < minZ || z0 > maxZ) return null;
    } else {
      const inv = 1 / dz;
      let t1 = (minZ - z0) * inv, t2 = (maxZ - z0) * inv;
      let sNz = -1;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sNz = 1; }
      if (t1 > tMin) { tMin = t1; nx = 0; nz = sNz; }
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
    }
    return { t: tMin, nx, nz };
  }

  function clampOutOfWalls(x, z, y, hy, padX, padZ, refX, refZ, f, wallsOnly = false) {
    const baseY = f < 0 ? (-(physicsEnv?.bmDepth ?? 3.8)) : f * (physicsEnv?.rise ?? 3.22);
    const obs = physicsEnv?.obstacles ?? [];
    let bestT = 1, hitWall = false;
    for (const ob of obs) {
      if (!ob.active || ob.floor !== f) continue;
      if (wallsOnly && (ob.yMax ?? 3.2) < 1.8) continue;
      const top = baseY + (ob.yMax ?? 3.2);
      if (y - hy >= top - .018) continue;
      const realA = Math.max(.04, ob.a - .20);
      const realB = Math.max(.04, ob.b - .20);
      const hit = sweepSegmentAABB(refX, refZ, x, z, ob.x, ob.z, realA + padX, realB + padZ);
      if (hit && hit.t < bestT) {
        bestT = hit.t;
        hitWall = true;
      }
    }
    if (hitWall) {
      const safeT = Math.max(0, bestT - .03);
      x = refX + (x - refX) * safeT;
      z = refZ + (z - refZ) * safeT;
    }
    const minX = -9.12 + padX, maxX = 6.32 - padX;
    const minZ = -7.82 + padZ, maxZ = 3.05 - padZ;
    if (f < 0) {
      x = THREE.MathUtils.clamp(x, minX, maxX);
      z = THREE.MathUtils.clamp(z, minZ, maxZ);
    }
    // Second pass (2 iterations for adjacent/wall-flush obstacles): push strictly outside ALL overlapping active obstacles without pushing back into basement walls
    for (let iter = 0; iter < 2; iter++) {
      for (const ob of obs) {
        if (!ob.active || ob.floor !== f) continue;
        if (wallsOnly && (ob.yMax ?? 3.2) < 1.8) continue;
        const top = baseY + (ob.yMax ?? 3.2);
        if (y - hy >= top - .022) continue;
        const realA = Math.max(.04, ob.a - .20);
        const realB = Math.max(.04, ob.b - .20);
        const dx = x - ob.x, dz = z - ob.z;
        const ox = realA + padX - Math.abs(dx);
        const oz = realB + padZ - Math.abs(dz);
        if (ox > 0 && oz > 0) {
          let sx = (refX - ob.x) >= 0 ? 1 : -1;
          let sz = (refZ - ob.z) >= 0 ? 1 : -1;
          let candX = ob.x + sx * (realA + padX + .012);
          let candZ = ob.z + sz * (realB + padZ + .012);
          if (f < 0) {
            if (candX < minX || candX > maxX) { sx = -sx; candX = ob.x + sx * (realA + padX + .012); }
            if (candZ < minZ || candZ > maxZ) { sz = -sz; candZ = ob.z + sz * (realB + padZ + .012); }
            const xOk = candX >= minX && candX <= maxX;
            const zOk = candZ >= minZ && candZ <= maxZ;
            if (zOk && (!xOk || oz <= ox)) z = candZ;
            else if (xOk) x = candX;
            else z = Math.max(minZ, Math.min(maxZ, candZ));
          } else {
            if (ox < oz) x = candX;
            else z = candZ;
          }
        }
      }
    }
    // Third pass: push outside vertical glass/solid panels
    const panelList = physicsEnv?.solids ?? [];
    const _pb = new THREE.Box3();
    for (const pm of panelList) {
      if (!pm?.parent || !pm.visible) continue;
      const pf = pm.userData?.floor;
      if (pf !== undefined && pf !== f) continue;
      pm.updateWorldMatrix?.(true, false);
      _pb.setFromObject(pm);
      if (_pb.max.y < baseY - .1 || _pb.min.y > baseY + 3.4) continue;
      if (y - hy >= _pb.max.y - .02 || y + hy <= _pb.min.y + .02) continue;
      const cx = (_pb.min.x + _pb.max.x) * .5, cz = (_pb.min.z + _pb.max.z) * .5;
      const pa = (_pb.max.x - _pb.min.x) * .5 + padX, pb = (_pb.max.z - _pb.min.z) * .5 + padZ;
      const ox = pa - Math.abs(x - cx), oz = pb - Math.abs(z - cz);
      if (ox > 0 && oz > 0) {
        if (ox < oz) x = cx + ((refX - cx) >= 0 ? 1 : -1) * (pa + .012);
        else z = cz + ((refZ - cz) >= 0 ? 1 : -1) * (pb + .012);
      }
    }
    if (f < 0) {
      x = THREE.MathUtils.clamp(x, minX, maxX);
      z = THREE.MathUtils.clamp(z, minZ, maxZ);
    }
    return { x, z, hitWall };
  }

  function throwHeld(power = .5, spill = null) {
    const target = activeHeld();
    if (!spill && !target) return false;
    const entry = spill?.entry ?? target;
    if (!spill && entry.busy) cancelPendingLoad(entry);
    if (!spill) releaseGrip();
    camera.updateMatrixWorld?.(true);
    entry.group.updateMatrixWorld?.(true);

    const worldPos = new THREE.Vector3();
    const worldQuat = new THREE.Quaternion();
    entry.group.getWorldPosition(worldPos);
    entry.group.getWorldQuaternion(worldQuat);

    const dir = new THREE.Vector3(0, 0, -1);
    if (typeof camera.getWorldDirection === 'function') camera.getWorldDirection(dir);
    else dir.applyQuaternion(camera.quaternion);
    dir.normalize();
    const right = new THREE.Vector3().crossVectors(dir, worldUp);
    if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
    else right.normalize();
    const up = new THREE.Vector3().crossVectors(right, dir).normalize();

    begin(entry); // cancel an unfinished hand transfer at its current world pose
    scene.add(entry.group);
    entry.group.scale.setScalar(1);
    entry.group.quaternion.copy(worldQuat);

    const hx = entry.dims.width / 2;
    const hy = entry.dims.height / 2;
    const hz = entry.dims.depth / 2;
    const localCom = new THREE.Vector3(0, hy, 0);
    const com = worldPos.clone().add(localCom.clone().applyQuaternion(worldQuat));
    if (!spill) {
      const f=level();
      const baseY=f<0?-(physicsEnv?.bmDepth??3.8):f*(physicsEnv?.rise??3.3);
      com.y=Math.max(baseY+hy+.01,com.y);
    }

    const kind = entry.item.kind;
    let body;
    if (entry.item.cloth) {
      const crumpleSeed = Math.random() * 1000;
      entry.cloth?.unfold(crumpleSeed);
      Object.assign(entry.dims, entry.cloth?.messyDims || entry.dims);
      const vel = dir.clone().multiplyScalar(3.8).addScaledVector(worldUp, 1.45);
      body = {
        isCloth: true, isPaper: false, mass: .26,
        hx: entry.dims.width / 2, hy: entry.dims.height / 2, hz: entry.dims.depth / 2,
        com, quat: worldQuat.clone(), vel,
        angVel: new THREE.Vector3(0, 0, 0),
        restitution: .04, mu: .88, airDrag: 1.9, angDrag: 2.2,
        floor: level(), age: 0, restTime: 0,
        phase: Math.random() * Math.PI * 2,
        crumpleSeed, crumpled: false,
      };
      const tilt = new THREE.Quaternion().setFromAxisAngle(right, .36);
      body.quat.premultiply(tilt).normalize();
    } else if (kind === 'paper' || kind === 'photo') {
      const vel = dir.clone().multiplyScalar(kind === 'photo' ? 3.9 : 3.3).addScaledVector(worldUp, 1.0);
      body = {
        isPaper: true, mass: kind === 'photo' ? .12 : .08, hx, hy, hz,
        com, quat: worldQuat.clone(), vel,
        angVel: new THREE.Vector3(0, 0, 0),
        restitution: .03, mu: .65, airDrag: 1.4, angDrag: 2.0,
        floor: level(), age: 0, restTime: 0,
        phase: Math.random() * Math.PI * 2,
      };
      // Gentle initial tilt so aerodynamic glide starts visibly right away
      const tilt = new THREE.Quaternion().setFromAxisAngle(right, .28);
      body.quat.premultiply(tilt).normalize();
    } else if (kind === 'pouch') {
      const vel = dir.clone().multiplyScalar(4.8).addScaledVector(worldUp, 1.3);
      const angVel = right.clone().multiplyScalar(4.2 + Math.random() * 2.0)
        .addScaledVector(up, (Math.random() - .5) * 3.0);
      body = {
        isPaper: false, mass: .45, hx, hy, hz,
        com, quat: worldQuat.clone(), vel, angVel,
        restitution: .14, mu: .62, airDrag: 1.4, angDrag: 1.2,
        floor: level(), age: 0, restTime: 0,
      };
    } else if (kind === 'packet') {
      const vel = dir.clone().multiplyScalar(4.5).addScaledVector(worldUp, 1.45);
      const spin = 5.0 + Math.random() * 2.0;
      const angVel = right.clone().multiplyScalar(spin)
        .addScaledVector(dir, (Math.random() - .5) * 3.2)
        .addScaledVector(up, (Math.random() - .5) * 2.5);
      body = {
        isPaper: false, mass: 2.2, hx, hy, hz,
        com, quat: worldQuat.clone(), vel, angVel,
        restitution: .28, mu: .58, airDrag: .18, angDrag: .28,
        floor: level(), age: 0, restTime: 0,
      };
    } else if (kind === 'audio' || kind === 'video') {
      const vel = dir.clone().multiplyScalar(5.0).addScaledVector(worldUp, 1.5);
      const spin = 6.5 + Math.random() * 3.0;
      const angVel = right.clone().multiplyScalar(spin)
        .addScaledVector(up, (Math.random() - .5) * 4.5);
      body = {
        isPaper: false, mass: kind === 'video' ? .85 : .55, hx, hy, hz,
        com, quat: worldQuat.clone(), vel, angVel,
        restitution: .22, mu: .52, airDrag: .28, angDrag: .32,
        floor: level(), age: 0, restTime: 0,
      };
    } else {
      // folder / album
      const vel = dir.clone().multiplyScalar(5.6).addScaledVector(worldUp, 1.65);
      const spin = 7.0 + Math.random() * 4.0;
      const angVel = right.clone().multiplyScalar(spin)
        .addScaledVector(dir, (Math.random() - .5) * 4.0)
        .addScaledVector(up, (Math.random() - .5) * 3.0);
      body = {
        isPaper: false, mass: 1.15, hx, hy, hz,
        com, quat: worldQuat.clone(), vel, angVel,
        restitution: .24, mu: .54, airDrag: .22, angDrag: .30,
        floor: level(), age: 0, restTime: 0,
      };
    }

    const strength = THREE.MathUtils.clamp(power, 0, 1);
    body.mass=massOf(entry);
    body.acceleration=new THREE.Vector3(0,-9.81,0);
    body.vel.multiplyScalar((.42+strength*1.16)*Math.min(1,Math.sqrt(3/body.mass)));
    body.angVel.multiplyScalar((entry.item.lid || entry.item.heavy) ? .32 : (.55 + strength * .9));
    if (entry.item.lid || entry.item.heavy) {
      body.restitution = .10;
      body.mu = .72;
      body.angDrag = 1.6;
    }
    if(spill?.fall){
      body.vel.set(0,0,0);body.angVel.set(0,0,0);
      body.quat.copy(worldQuat);body.floor=entry.floor;entry.restsOn=null;
    }else if(spill){
      const forward=new THREE.Vector3(-Math.sin(camera.rotation.y),0,-Math.cos(camera.rotation.y));
      body.vel.copy(forward).multiplyScalar(1.2+spill.row*.68)
        .addScaledVector(right,spill.side*1.85+.38);
      body.vel.y=.28;
      body.angVel.multiplyScalar(.23);
    }
    body.invI = 3 / (body.mass * Math.max(.02, hx * hx + hy * hy + hz * hz));
    body.entry = entry;
    entry.state = 'placed';
    entry.touched = performance.now();
    entry.physics = body;
    setEntryFloor(entry, body.floor);
    entry.group.position.copy(body.com).sub(localCom.clone().applyQuaternion(body.quat));
    activeBodies.add(entry);
    if(!spill) notify('扔出了「' + entry.item.name + '」。');
    return true;
  }

  function resolveWallsAndObstacles(body, baseFloorY, ext, e, supportY, prevX = body.com.x, prevZ = body.com.z) {
    const actor=physicsEnv?.butlerPosition?.();
    if(actor){
      // Vertical capsule against the closest point of the rotating object's bounds.
      const c=body.com;
      const gap=(d,r)=>Math.sign(d)*Math.max(0,Math.abs(d)-r);
      const normal=new THREE.Vector3(gap(c.x-actor.x,ext.x),
        gap(c.y-THREE.MathUtils.clamp(c.y,actor.y+.225,actor.y+(physicsEnv.butlerHeight?.()??1.36)),ext.y),
        gap(c.z-actor.z,ext.z));
      const distance=normal.length();
      if(distance<.229){
        if(distance>1e-6)normal.divideScalar(distance);
        else normal.copy(body.vel).normalize().negate();
        c.addScaledVector(normal,.23-distance);
        const vn=body.vel.dot(normal);
        if(vn<0){
          const rebound=body.isPaper?1.22:1.56;
          const impulse=-vn*rebound/(1/body.mass+1/42);
          body.vel.addScaledVector(normal,impulse/body.mass);
          if(!body.struck && impulse>.65){
            body.struck=true;
            physicsEnv.onImpact?.(impulse,normal,body.mass);
          }
          if(!body.isPaper)body.angVel.addScaledVector(new THREE.Vector3(normal.z,0,-normal.x),vn*.78);
        }
      }
    }
    const minX = body.floor < 0 ? -9.12 : -9.7;
    const maxX = body.floor < 0 ? 6.32 : 9.7;
    const minZ = body.floor < 0 ? -7.82 : body.floor===0?-13.36:-8.2;
    const maxZ = body.floor < 0 ? 3.05 : body.floor===0?21.8:12.58;
    const bounceWall = (axis, sign, normal) => {
      const vn = body.vel[axis] * sign;
      if (vn < 0) {
        body.vel[axis] = -body.vel[axis] * e;
        if (axis === 'x') { body.vel.z *= .72; body.vel.y *= .88; }
        else { body.vel.x *= .72; body.vel.y *= .88; }
        if (!body.isPaper) {
          const r = normal.clone().multiplyScalar(-Math.max(ext.x, ext.z) * .5);
          const imp = normal.clone().multiplyScalar(-vn * body.mass * (1 + e) * .6);
          body.angVel.add(new THREE.Vector3().crossVectors(r, imp).multiplyScalar(body.invI));
        }
      }
    };
    if (body.com.x - ext.x < minX) { body.com.x = minX + ext.x; bounceWall('x', 1, new THREE.Vector3(1, 0, 0)); }
    if (body.com.x + ext.x > maxX) { body.com.x = maxX - ext.x; bounceWall('x', -1, new THREE.Vector3(-1, 0, 0)); }
    if (body.com.z - ext.z < minZ) { body.com.z = minZ + ext.z; bounceWall('z', 1, new THREE.Vector3(0, 0, 1)); }
    if (body.com.z + ext.z > maxZ) { body.com.z = maxZ - ext.z; bounceWall('z', -1, new THREE.Vector3(0, 0, -1)); }

    // Resolve short furniture first, then full-height walls LAST so furniture can never shove an item through a wall
    const obsList = (physicsEnv?.obstacles ?? []).slice().sort((a, b) => ((a.yMax ?? 3.2) >= 1.8 ? 1 : 0) - ((b.yMax ?? 3.2) >= 1.8 ? 1 : 0));
    for (const ob of obsList) {
      if (!ob.active || ob.floor !== body.floor) continue;
      const top=baseFloorY+(ob.yMax??3.2);
      if (body.com.y-ext.y>=top-.012 || (supportY>=top-.025 && body.com.y>=top-.06)) continue;
      const realA = Math.max(.04, ob.a - .20);
      const realB = Math.max(.04, ob.b - .20);
      const exA = realA + ext.x;
      const exB = realB + ext.z;
      const hit = sweepSegmentAABB(prevX, prevZ, body.com.x, body.com.z, ob.x, ob.z, exA, exB);
      if (hit && (hit.nx !== 0 || hit.nz !== 0)) {
        body.com.x = prevX + (body.com.x - prevX) * hit.t + hit.nx * .003;
        body.com.z = prevZ + (body.com.z - prevZ) * hit.t + hit.nz * .003;
        if (hit.nx !== 0) bounceWall('x', hit.nx, new THREE.Vector3(hit.nx, 0, 0));
        else bounceWall('z', hit.nz, new THREE.Vector3(0, 0, hit.nz));
        continue;
      }
      const dx = body.com.x - ob.x;
      const dz = body.com.z - ob.z;
      const ox = exA - Math.abs(dx);
      const oz = exB - Math.abs(dz);
      if (ox > 0 && oz > 0) {
        const pdx = prevX - ob.x;
        const pdz = prevZ - ob.z;
        if (ox < oz) {
          const sign = (Math.abs(pdx) > 1e-4 ? pdx : dx) >= 0 ? 1 : -1;
          body.com.x = ob.x + sign * (exA + .002);
          bounceWall('x', sign, new THREE.Vector3(sign, 0, 0));
        } else {
          const sign = (Math.abs(pdz) > 1e-4 ? pdz : dz) >= 0 ? 1 : -1;
          body.com.z = ob.z + sign * (exB + .002);
          bounceWall('z', sign, new THREE.Vector3(0, 0, sign));
        }
      }
    }

    {
      const bins = physicsEnv?.getBins?.() ?? [];
      const resolveLocalBox = (bx, by, bz, yaw, minX, maxX, minY, maxY, minZ, maxZ, elx, ely, elz, bounceE) => {
        const { lx, lz, cos, sin } = worldToBinLocal(body.com.x, body.com.z, bx, bz, yaw);
        const ly = body.com.y - by;
        const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5;
        const hx = (maxX - minX) * 0.5, hy = (maxY - minY) * 0.5, hz = (maxZ - minZ) * 0.5;
        const ox = hx + elx - Math.abs(lx - cx);
        const oy = hy + ely - Math.abs(ly - cy);
        const oz = hz + elz - Math.abs(lz - cz);
        if (ox <= 0 || oy <= 0 || oz <= 0) return;
        const pe = Math.min(bounceE, 0.22);
        if (oy <= ox && oy <= oz) {
          const sign = ly >= cy ? 1 : -1;
          body.com.y = by + cy + sign * (hy + ely);
          if (body.vel.y * sign < 0) {
            body.vel.y = Math.abs(body.vel.y) < 0.45 ? 0 : -body.vel.y * pe;
            body.vel.x *= 0.72;
            body.vel.z *= 0.72;
          }
          return;
        }
        let nxL = 0, nzL = 0;
        let nextLx = lx, nextLz = lz;
        if (ox <= oz) {
          nxL = lx >= cx ? 1 : -1;
          nextLx = cx + nxL * (hx + elx);
        } else {
          nzL = lz >= cz ? 1 : -1;
          nextLz = cz + nzL * (hz + elz);
        }
        // Convert corrected local position and normal back to world (+yaw)
        body.com.x = bx + nextLx * cos + nextLz * sin;
        body.com.z = bz - nextLx * sin + nextLz * cos;
        const nxW = nxL * cos + nzL * sin;
        const nzW = -nxL * sin + nzL * cos;
        const vn = body.vel.x * nxW + body.vel.z * nzW;
        if (vn < 0) {
          const tx = -nzW, tz = nxW;
          const vt = body.vel.x * tx + body.vel.z * tz;
          const refl = -vn * pe;
          body.vel.x = nxW * refl + tx * vt * 0.68;
          body.vel.z = nzW * refl + tz * vt * 0.68;
          body.vel.y *= 0.85;
          if (!body.isPaper) {
            body.angVel.addScaledVector(new THREE.Vector3(nzW, 0, -nxW), vn * 0.45);
          }
        }
      };

      for (const bin of bins) {
        if (body.entry && body.entry === bin.body) continue;
        if (bin.floor === body.floor && (!bin.body || (bin.body.state === 'placed' && !bin.body.physics))) {
          const p = binWorldPos(bin);
          const by = p.y;
          const sExt = obbLocalExtents(body.quat, bin.shell.rotation.y, body.hx, body.hy, body.hz);
          const sLoc = worldToBinLocal(body.com.x, body.com.z, p.x, p.z, bin.shell.rotation.y);
          const ly = body.com.y - by;
          if (!bin.detached) {
            // Top face (0.58) is solved by supportHeightAt + 8-corner solver so items tumble/settle cleanly on top
            const onTop = Math.abs(sLoc.lx) <= 0.47 && Math.abs(sLoc.lz) <= 0.38 && ly - sExt.y >= 0.52;
            if (!onTop) {
              resolveLocalBox(p.x, by, p.z, bin.shell.rotation.y, -0.47, 0.47, 0, 0.57, -0.38, 0.38, sExt.x, sExt.y, sExt.z, e);
            }
          } else if (body.entry?.item?.lid || body.entry?.item?.heavy) {
            // A wide lid/shell cannot fall into the hollow cavity; collide smoothly with the rimmed outer volume
            const onRim = Math.abs(sLoc.lx) <= 0.46 && Math.abs(sLoc.lz) <= 0.36 && ly - sExt.y >= 0.44;
            if (!onRim) {
              resolveLocalBox(p.x, by, p.z, bin.shell.rotation.y, -0.455, 0.455, 0, 0.49, -0.355, 0.355, sExt.x, sExt.y, sExt.z, Math.min(e, 0.08));
            }
          } else {
            // Hollow 4-wall plastic container; inner floor top (0.125) is solved by supportHeightAt + 8-corner solver
            const insideCavity = Math.abs(sLoc.lx) <= 0.39 && Math.abs(sLoc.lz) <= 0.295 && ly >= 0.11;
            if (!insideCavity) {
              resolveLocalBox(p.x, by, p.z, bin.shell.rotation.y, -0.455, 0.455, 0, 0.115, -0.355, 0.355, sExt.x, sExt.y, sExt.z, e);
            }
            resolveLocalBox(p.x, by, p.z, bin.shell.rotation.y, -0.455, -0.385, 0.12, 0.50, -0.355, 0.355, sExt.x, sExt.y, sExt.z, e);
            resolveLocalBox(p.x, by, p.z, bin.shell.rotation.y, 0.385, 0.455, 0.12, 0.50, -0.355, 0.355, sExt.x, sExt.y, sExt.z, e);
            resolveLocalBox(p.x, by, p.z, bin.shell.rotation.y, -0.455, 0.455, 0.12, 0.50, -0.355, -0.285, sExt.x, sExt.y, sExt.z, e);
            resolveLocalBox(p.x, by, p.z, bin.shell.rotation.y, -0.455, 0.455, 0.12, 0.50, 0.285, 0.355, sExt.x, sExt.y, sExt.z, e);
          }
        }
        if (body.entry && body.entry === bin.cap) continue;
        if (bin.detached && bin.cap?.state === 'placed' && !bin.cap?.physics && bin.cap.floor === body.floor) {
          const lp = lidWorldPos(bin);
          const lExt = obbLocalExtents(body.quat, bin.lid.rotation.y, body.hx, body.hy, body.hz);
          const lLoc = worldToBinLocal(body.com.x, body.com.z, lp.x, lp.z, bin.lid.rotation.y);
          const lLy = body.com.y - lp.y;
          const onLidTop = Math.abs(lLoc.lx) <= 0.47 && Math.abs(lLoc.lz) <= 0.38 && lLy - lExt.y >= 0.01;
          if (!onLidTop) {
            resolveLocalBox(lp.x, lp.y, lp.z, bin.lid.rotation.y, -0.47, 0.47, -0.04, 0.032, -0.38, 0.38, lExt.x, lExt.y, lExt.z, e);
          }
        }
      }
    }

    const ceilH = body.floor < 0 ? 3.52 : 3.12;
    bouncePanels(body,ext,physicsEnv?.solids??[],e);
    if (!body.inFlightZone && body.com.y + ext.y > baseFloorY + ceilH) {
      body.com.y = baseFloorY + ceilH - ext.y;
      if (body.vel.y > 0) body.vel.y = -body.vel.y * e;
    }
  }

  function updatePhysics(rawDt) {
    tick(rawDt);
    updateBelt();
    for(const e of objects.values()){
      if(e.state==='placed'&&!e.physics&&e.restsOn&&e.restsOn.state!=='placed'){
        throwHeld(0,{entry:e,fall:true});
      }
    }
    if (!activeBodies.size) return;
    const dt = Math.min(Math.max(Number(rawDt) || 0, 0), .05);
    if (dt <= 0) return;
    const substeps = Math.max(3,Math.ceil(dt*180));
    const h = dt / substeps;
    const cornerSigns = [
      [-1,-1,-1], [1,-1,-1], [-1,1,-1], [1,1,-1],
      [-1,-1, 1], [1,-1, 1], [-1,1, 1], [1,1, 1],
    ];

    for (const entry of [...activeBodies]) {
      const body = entry.physics;
      if (!body) { activeBodies.delete(entry); continue; }
      body.entry=entry;
      const bin=physicsEnv.catchAt?.(body);
      if(bin){
        const finish=begin(entry);
        stopPhysics(entry);entry.state='stored';entry.drawer=bin;entry.custom=true;
        entry.onFloor=false;entry.home=null;bin.drawer.add(entry.group);
        entry.group.rotation.set(0,0,0);repack(bin);finish(.27);
        continue;
      }
      const localCom = new THREE.Vector3(0, body.hy, 0);

      for (let s = 0; s < substeps; s++) {
        body.age += h;
        const { supportY, baseFloorY } = supportHeightAt(body.com.x, body.com.y, body.com.z, body);
        const ext = obbHalfExtents(body.quat, body.hx, body.hy, body.hz);
        const prevX = body.com.x, prevZ = body.com.z;

        if (body.isCloth) {
          // Soft-cloth billowing flight with high air drag & gentle tumbling sway
          const N = new THREE.Vector3(0, 1, 0).applyQuaternion(body.quat).normalize();
          const vnMag = body.vel.dot(N);
          const vn = N.clone().multiplyScalar(vnMag);
          const vt = body.vel.clone().sub(vn);
          const grav=body.acceleration.clone();
          const dragN = N.clone().multiplyScalar(-6.8 * Math.abs(vnMag) * vnMag - 3.6 * vnMag);
          const dragT = vt.clone().multiplyScalar(-1.6);
          body.vel.addScaledVector(grav.add(dragN).add(dragT), h);
          body.com.addScaledVector(body.vel, h);

          const airborne = body.com.y - ext.y > supportY + .022;
          if (airborne) {
            const pitchTarget = Math.sin(body.age * 3.8 + body.phase) * .52;
            const rollTarget = Math.cos(body.age * 2.9 + body.phase) * .42;
            const yaw = new THREE.Euler().setFromQuaternion(body.quat, 'YXZ').y + h * 0.9 * Math.sin(body.phase);
            const targetQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitchTarget, yaw, rollTarget, 'YXZ'));
            body.quat.slerp(targetQ, Math.min(1, h * 4.2));
            const horiz = new THREE.Vector3(N.x, 0, N.z);
            body.vel.addScaledVector(horiz, 0.95 * h);
          }

          resolveWallsAndObstacles(body, baseFloorY, ext, .06, supportY, prevX, prevZ);

          const postExt = obbHalfExtents(body.quat, body.hx, body.hy, body.hz);
          if (body.com.y - postExt.y < supportY) {
            body.com.y = supportY + postExt.y;
            if (!body.crumpled) {
              body.crumpled = true;
              entry.cloth?.crumple(body.crumpleSeed);
              onSound?.('place', body.com.clone(), 0.42);
            }
            if (body.vel.y < 0) body.vel.y = Math.abs(body.vel.y) < .30 ? 0 : -body.vel.y * body.restitution;
            body.vel.x *= Math.max(0, 1 - 10.5 * h);
            body.vel.z *= Math.max(0, 1 - 10.5 * h);
            const curN = new THREE.Vector3(0, 1, 0).applyQuaternion(body.quat).normalize();
            const flipN = curN.y < 0 ? curN.negate() : curN;
            const flatQ = new THREE.Quaternion().setFromUnitVectors(flipN, worldUp).multiply(body.quat).normalize();
            body.quat.slerp(flatQ, Math.min(1, h * 15));
            if (body.vel.lengthSq() < .01 && Math.abs(curN.y) > .94) body.restTime += h;
            else body.restTime = 0;
          } else {
            body.restTime = 0;
          }
        } else if (body.isPaper) {
          // Aerodynamic falling-leaf simulation for paper sheets
          const N = new THREE.Vector3(0, 1, 0).applyQuaternion(body.quat).normalize();
          const vnMag = body.vel.dot(N);
          const vn = N.clone().multiplyScalar(vnMag);
          const vt = body.vel.clone().sub(vn);
          const grav=body.acceleration.clone();
          const dragN = N.clone().multiplyScalar(-10.5 * Math.abs(vnMag) * vnMag - 4.2 * vnMag);
          const dragT = vt.clone().multiplyScalar(-1.4);
          body.vel.addScaledVector(grav.add(dragN).add(dragT), h);
          body.com.addScaledVector(body.vel, h);

          const airborne = body.com.y - ext.y > supportY + .018;
          if (airborne) {
            // Smooth falling-leaf pitch/roll oscillation + gentle lateral swoop
            const pitchTarget = Math.sin(body.age * 4.6 + body.phase) * .56;
            const rollTarget = Math.cos(body.age * 3.2 + body.phase) * .48;
            const yaw = new THREE.Euler().setFromQuaternion(body.quat, 'YXZ').y;
            const targetQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitchTarget, yaw, rollTarget, 'YXZ'));
            body.quat.slerp(targetQ, Math.min(1, h * 5.2));
            const horiz = new THREE.Vector3(N.x, 0, N.z);
            body.vel.addScaledVector(horiz, 1.35 * h);
          }

          resolveWallsAndObstacles(body, baseFloorY, ext, .08, supportY, prevX, prevZ);

          const postExt = obbHalfExtents(body.quat, body.hx, body.hy, body.hz);
          if (body.com.y - postExt.y < supportY) {
            body.com.y = supportY + postExt.y;
            if (body.vel.y < 0) body.vel.y = Math.abs(body.vel.y) < .35 ? 0 : -body.vel.y * body.restitution;
            body.vel.x *= Math.max(0, 1 - 6.5 * h);
            body.vel.z *= Math.max(0, 1 - 6.5 * h);
            // Smoothly flatten paper onto floor normal
            const curN = new THREE.Vector3(0, 1, 0).applyQuaternion(body.quat).normalize();
            const flipN = curN.y < 0 ? curN.negate() : curN;
            const flatQ = new THREE.Quaternion().setFromUnitVectors(flipN, worldUp).multiply(body.quat).normalize();
            body.quat.slerp(flatQ, Math.min(1, h * 14));
            if (body.vel.lengthSq() < .008 && Math.abs(curN.y) > .96) body.restTime += h;
            else body.restTime = 0;
          } else {
            body.restTime = 0;
          }
        } else {
          // 3D Rigid-body OBB tumbling with 8-corner impulse + torque solver
          body.vel.addScaledVector(body.acceleration,h);
          const linAir = Math.max(0, 1 - body.airDrag * h);
          const angAir = Math.max(0, 1 - body.angDrag * h);
          body.vel.multiplyScalar(linAir);
          body.angVel.multiplyScalar(angAir);

          body.com.addScaledVector(body.vel, h);
          const angLen = body.angVel.length();
          if (angLen > 20) body.angVel.multiplyScalar(20 / angLen);
          const spin = body.angVel.length();
          if (spin > 1e-4) {
            const dq = new THREE.Quaternion().setFromAxisAngle(body.angVel.clone().divideScalar(spin), spin * h);
            body.quat.premultiply(dq);
            if (body.quat.lengthSq() > 0) body.quat.normalize();
          }

          resolveWallsAndObstacles(body, baseFloorY, ext, body.restitution, supportY, prevX, prevZ);

          // 8-corner floor/table/stair contact check
          let minY = Infinity;
          const worldCorners = [];
          for (const [sx, sy, sz] of cornerSigns) {
            const c = new THREE.Vector3(sx * body.hx, sy * body.hy, sz * body.hz)
              .applyQuaternion(body.quat).add(body.com);
            worldCorners.push(c);
            if (c.y < minY) minY = c.y;
          }

          if (minY < supportY) {
            body.com.y += supportY - minY;
            const contacts = [];
            for (const c of worldCorners) {
              c.y += supportY - minY;
              if (c.y <= supportY + .018) contacts.push(c);
            }
            const cp = new THREE.Vector3();
            for (const c of contacts) cp.add(c);
            cp.divideScalar(Math.max(1, contacts.length));

            const r = cp.clone().sub(body.com);
            const vCp = body.vel.clone().add(new THREE.Vector3().crossVectors(body.angVel, r));

            if (vCp.y < 0) {
              const impactSpeed = Math.abs(vCp.y);
              if (impactSpeed > 0.55) {
                const nowMs = performance.now();
                if (!entry._lastImpactAt || nowMs - entry._lastImpactAt > 95) {
                  entry._lastImpactAt = nowMs;
                  const kind = entry.item.kind;
                  const sfx = kind === 'packet' ? 'impact_packet' : kind === 'audio' ? 'impact_audio' : kind === 'video' ? 'impact_video' : 'impact_folder';
                  onSound?.(sfx, body.com.clone(), Math.min(1.2, impactSpeed / 4.2));
                }
              }
              const e = Math.abs(vCp.y) < .65 ? 0 : body.restitution;
              const rn = new THREE.Vector3().crossVectors(r, worldUp);
              const denom = (1 / body.mass) + rn.lengthSq() * body.invI;
              const jn = -(1 + e) * vCp.y / Math.max(1e-5, denom);
              body.vel.y += jn / body.mass;
              const nImp = new THREE.Vector3(0, jn, 0);
              body.angVel.add(new THREE.Vector3().crossVectors(r, nImp).multiplyScalar(body.invI));

              // Coulomb tangential friction + tumbling spin torque
              const vt = new THREE.Vector3(vCp.x, 0, vCp.z);
              const vtLen = vt.length();
              if (vtLen > 1e-4) {
                const tDir = vt.divideScalar(vtLen);
                const rt = new THREE.Vector3().crossVectors(r, tDir);
                const tDenom = (1 / body.mass) + rt.lengthSq() * body.invI;
                const jtMag = Math.min(body.mu * jn, vtLen / Math.max(1e-5, tDenom));
                const tImp = tDir.multiplyScalar(-jtMag);
                body.vel.addScaledVector(tImp, 1 / body.mass);
                body.angVel.add(new THREE.Vector3().crossVectors(r, tImp).multiplyScalar(body.invI));
              }
            }

            // Gravitational tipping/righting torque around support contact
            const supForce=body.acceleration.clone().multiplyScalar(-body.mass);
            const tipTorque = new THREE.Vector3().crossVectors(r, supForce);
            body.angVel.addScaledVector(tipTorque, body.invI * h);

            // Grounded damping
            const gLin = Math.max(0, 1 - 4.2 * h);
            const gAng = Math.max(0, 1 - 6.0 * h);
            body.vel.x *= gLin;
            body.vel.z *= gLin;
            body.angVel.multiplyScalar(gAng);

            if (body.vel.lengthSq() < .015 && body.angVel.lengthSq() < .05) body.restTime += h;
            else body.restTime = 0;
          } else {
            body.restTime = 0;
          }
        }

        // Guard against any NaN divergence
        if (!Number.isFinite(body.com.x) || !Number.isFinite(body.com.y) || !Number.isFinite(body.com.z)) {
          body.com.set(entry.group.position.x, supportY + body.hy, entry.group.position.z);
          body.vel.set(0, 0, 0);
          body.angVel.set(0, 0, 0);
          body.restTime = 1;
        }

        // Clean settling & sleep
        if (body.restTime > .22 || body.age > 5.8) {
          const finalSup = supportHeightAt(body.com.x, body.com.y, body.com.z, body);
          const settle=begin(entry);
          if(body.com.y-finalSup.supportY>ext.y+.12){
            body.restTime=0;body.age=0;continue;
          }
          const restHalf = (body.isPaper || body.isCloth) ? body.hy : snapToNearestFace(body);
          if (body.isPaper || body.isCloth) {
            const curN = new THREE.Vector3(0, 1, 0).applyQuaternion(body.quat).normalize();
            const flipN = curN.y < 0 ? curN.negate() : curN;
            body.quat.premultiply(new THREE.Quaternion().setFromUnitVectors(flipN, worldUp)).normalize();
          }
          if (body.isCloth) {
            entry.cloth?.crumple(body.crumpleSeed);
            Object.assign(entry.dims, entry.cloth?.messyDims || entry.dims);
          }
          body.com.y = Math.max(body.com.y, finalSup.supportY + restHalf + 0.001);
          const safeSettle = clampOutOfWalls(body.com.x, body.com.z, body.com.y, restHalf, body.hx * .9, body.hz * .9, body.com.x, body.com.z, body.floor, false);
          body.com.x = safeSettle.x;
          body.com.z = safeSettle.z;
          entry.group.quaternion.copy(body.quat);
          entry.group.position.copy(body.com).sub(localCom.clone().applyQuaternion(body.quat));
          setEntryFloor(entry, body.floor);
          const containingBin = findContainingBin(body.com.x, body.com.y, body.com.z, body.floor);
          if (containingBin) {
            entry.group.updateMatrixWorld?.(true);
            containingBin.shell.parent?.updateWorldMatrix?.(true, false);
            containingBin.shell.updateWorldMatrix?.(true, false);
            containingBin.shell.attach(entry.group);
            entry.drawer = containingBin;
            entry.onFloor = false;
            notify('「' + entry.item.name + '」已落入储物箱。');
          } else {
            entry.onFloor = finalSup.supportY < finalSup.baseFloorY + .11;
          }
          entry.touched = performance.now();
          stopPhysics(entry);
          settle(.14);
          break;
        }
      }

      if (entry.physics) {
        if (body.isCloth && !body.crumpled) {
          entry.cloth?.updateAirborne(dt, body.vel, body.age);
        }
        entry.group.quaternion.copy(body.quat);
        entry.group.position.copy(body.com).sub(localCom.clone().applyQuaternion(body.quat));
        if(entry.floor!==body.floor)setEntryFloor(entry, body.floor);
      }
    }
  }

  function place(point = center) {
    const entry = activeHeld();
    if (!entry) return false;
    if (entry.busy) cancelPendingLoad(entry);
    ray.setFromCamera(point, camera);
    const curFloor = level();
    const baseY = curFloor < 0 ? (-(physicsEnv?.bmDepth ?? 3.8)) : curFloor * (physicsEnv?.rise ?? 3.22);
    const wallMeshes = (physicsEnv?.walls ?? []).filter(w => w.parent && w.userData.acousticKind === 'wall' && (w.userData.floor ?? curFloor) === curFloor);
    const solidMeshes = (physicsEnv?.solids ?? []).filter(m => m?.parent && m.visible && (m.userData?.floor === undefined || m.userData.floor === curFloor));
    const blockMeshes = solidMeshes.length ? [...wallMeshes, ...solidMeshes] : wallMeshes;
    const wallHit = blockMeshes.length ? ray.intersectObjects(blockMeshes, false)[0] : null;
    const wallDist = wallHit ? wallHit.distance - .04 : 5;
    const hits=ray.intersectObjects(supports(curFloor,entry),false);
    const hit=hits.find(item=>{
      if(item.distance>=5||!up(item))return false;
      if(entry.group.getObjectById?.(item.object.id))return false;
      if(item.object?.userData?.storage===entry)return false;
      if(entry.item.heavy&&(item.object?.userData?.binSurface||item.object?.userData?.lidBin))return false;
      return true;
    });
    const releaseToGravity=()=>{
      releaseGrip();
      scene.attach(entry.group);
      entry.state='placed';
      setEntryFloor(entry,curFloor);
      entry.restsOn=null;
      entry.onFloor=false;
      return throwHeld(0,{entry,fall:true});
    };
    if (!hit || hit.distance >= wallDist) {
      if(entry.item.heavy||entry.item.lid)return releaseToGravity();
      if (!hit) { notify('把视线放低，对准能放东西的地面或桌面。'); return true; }
      notify('视线被墙体遮挡，请对准房间内的地面或桌面。');
      return true;
    }
    if (entry.item.heavy && (hit.point.y > baseY + .15 && !!hit.object?.userData?.storage)) {
      return releaseToGravity();
    }
    const land=begin(entry);
    releaseGrip();
    entry.state = 'placed';
    setEntryFloor(entry, curFloor);
    entry.touched = performance.now();
    const binSurface = hit.object?.userData?.binSurface;
    const lidBin = hit.object?.userData?.lidBin;
    scene.add(entry.group);
    entry.group.scale.setScalar(1);
    entry.group.rotation.set(0, Math.round(camera.rotation.y / (Math.PI / 2)) * (Math.PI / 2), 0);
    entry.restsOn=hit.object.userData.storage||null;
    const camPos = new THREE.Vector3();
    camera.getWorldPosition(camPos);
    const sideways=Math.abs(Math.sin(entry.group.rotation.y))>.5;
    const pHalfX=(sideways?entry.dims.depth:entry.dims.width)*.49;
    const pHalfZ=(sideways?entry.dims.width:entry.dims.depth)*.49;
    const safePt = clampOutOfWalls(hit.point.x, hit.point.z, hit.point.y + entry.dims.height * .5, entry.dims.height * .5, pHalfX, pHalfZ, camPos.x, camPos.z, curFloor, false);
    let placeY = hit.point.y + .002;
    if (!binSurface && !lidBin && hit.point.y < baseY + .14 && physicsEnv?.rugHeightUnderBox) {
      const rugTop = physicsEnv.rugHeightUnderBox(safePt.x, safePt.z, entry.dims.width * .5, entry.dims.depth * .5, curFloor) || 0;
      placeY = Math.max(placeY, baseY + rugTop + .003);
    }
    entry.group.position.set(safePt.x, placeY, safePt.z);
    if (!binSurface && !lidBin && hit.point.y > baseY + .14 && Math.hypot(safePt.x - hit.point.x, safePt.z - hit.point.z) > .06) {
      entry.restsOn = null;
      entry.onFloor = false;
      return throwHeld(0, { entry, fall: true });
    }
    if (binSurface && binSurface.detached) {
      entry.group.updateMatrixWorld?.(true);
      binSurface.shell.parent?.updateWorldMatrix?.(true, false);
      binSurface.shell.updateWorldMatrix?.(true, false);
      binSurface.shell.attach(entry.group);
      entry.drawer = binSurface;
      entry.onFloor = false;
      land();
      onSound?.('place', hit.point.clone(), 0.78);
      notify('已放入储物箱「' + entry.item.name + '」。');
      return true;
    }
    entry.onFloor = !lidBin && hit.point.y < baseY + .14;
    land();
    onSound?.('place', hit.point.clone(), 0.78);
    const openable = ['paper','album','folder','pouch','packet','audio','video','photo'].includes(entry.item.kind);
    notify('已放下「' + entry.item.name + '」。左键拿起' + (openable ? ' · E 打开' : ''));
    return true;
  }

  function renderPaper() {
    const { ctx, canvas, texture, lines, page, name, truncated } = reading;
    ctx.fillStyle = '#fff5df';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#d4c19e';
    ctx.lineWidth = 6;
    ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);
    ctx.fillStyle = '#3a291a';
    ctx.font = 'bold 64px system-ui';
    ctx.fillText(name.slice(0, 44), 116, 162, 1816);
    ctx.fillStyle = '#cbb38a';
    ctx.fillRect(116, 206, 1816, 4);
    ctx.fillStyle = '#3f2e1f';
    ctx.font = '44px Consolas, monospace';
    lines.slice(page * 32, page * 32 + 32).forEach((line, row) => ctx.fillText(line, 116, 290 + row * 64, 1816));
    ctx.fillStyle = '#6f563d';
    ctx.font = '38px system-ui';
    ctx.fillText(`只读  ·  ${page + 1} / ${Math.max(1, Math.ceil(lines.length / 32))}${truncated ? '  ·  正文预览' : ''}  ·  可自由走动`, 116, 2436, 1816);
    texture.needsUpdate = true;
  }

  async function showPaper(item) {
    const result = await read(item);
    if (reading) closePaper();
    const art = label('', true);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(.66, .825),
      new THREE.MeshBasicMaterial({ map: art.texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    mesh.position.set(0, -.01, -.78);
    mesh.renderOrder = 910;
    camera.add(mesh);
    const lines = result.text.split(/\r?\n/).flatMap(line => line.match(/.{1,62}/gu) ?? ['']);
    reading = { ...art, mesh, name: result.name, truncated: result.truncated, lines, page: 0 };
    renderPaper();
    notify('纸页只读（可自由走动）· ← / → 翻页 · E 或 Esc 收起');
  }

  async function showPhoto(item) {
    if (reading) closePaper();
    const canvas = document.createElement('canvas');
    canvas.width = 2400;
    canvas.height = 1800;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const texture = crispTexture(canvas);
    const drawPhoto = img => {
      ctx.fillStyle = '#fff9ee';
      ctx.fillRect(0, 0, 2400, 1800);
      ctx.strokeStyle = '#c8b494';
      ctx.lineWidth = 14;
      ctx.strokeRect(7, 7, 2386, 1786);
      if (img) {
        const maxW = 2280, maxH = 1580;
        const ir = img.width / (img.height || 1);
        let dw = maxW, dh = maxH;
        if (ir > maxW / maxH) dh = maxW / ir; else dw = maxH * ir;
        ctx.drawImage(img, (2400 - dw) / 2, 62 + (maxH - dh) / 2, dw, dh);
      } else {
        ctx.fillStyle = '#6f5941';
        ctx.font = '64px system-ui';
        ctx.fillText('正在读取原图…', 960, 860);
      }
      ctx.fillStyle = '#312316';
      ctx.font = 'bold 50px system-ui';
      ctx.fillText(String(item.name || '照片').slice(0, 46), 72, 1726, 1620);
      ctx.fillStyle = '#6e5840';
      ctx.font = '38px system-ui';
      ctx.textAlign = 'right';
      ctx.fillText('对准放映机按 E 投屏  ·  E / Esc 收起', 2328, 1726, 680);
      ctx.textAlign = 'start';
      texture.needsUpdate = true;
    };
    drawPhoto(imgCache.get(String(item.id)));
    if (item.id) loadImage(item.id).then(drawPhoto).catch(() => {});
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(.78, .585),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    mesh.position.set(0, -.01, -.78);
    mesh.renderOrder = 910;
    camera.add(mesh);
    reading = { canvas, ctx, texture, mesh, name: item.name, truncated: false, lines: [], page: 0, isPhoto: true };
    notify('正在查看照片「' + item.name + '」（可自由走动）· E / Esc 收起');
  }

  function closePaper() {
    if (!reading) return false;
    reading.mesh.removeFromParent();
    reading.mesh.geometry.dispose();
    reading.mesh.material.dispose();
    reading.texture.dispose();
    reading = undefined;
    return true;
  }

  // --- 3D Handheld Photo Book Album (8 photos per open spread: 4 left + 4 right) ---
  function loadImage(photoId) {
    const key = String(photoId);
    const cached = imgCache.get(key);
    if (cached) return Promise.resolve(cached);
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        imgCache.set(key, img);
        if (imgCache.size > 64) imgCache.delete(imgCache.keys().next().value);
        resolve(img);
      };
      img.onerror = reject;
      img.src = '/api/preview?id=' + encodeURIComponent(photoId);
    });
  }

  function drawAlbumPage(pageObj, side, data, hoverIdx) {
    const { ctx, texture } = pageObj;
    const W = 1024, H = 800;
    ctx.save();
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#f6eedb';
    ctx.fillRect(0, 0, W, H);
    // Subtle inner spine shadow
    const grad = side === 0
      ? ctx.createLinearGradient(W - 44, 0, W, 0)
      : ctx.createLinearGradient(0, 0, 44, 0);
    if (side === 0) { grad.addColorStop(0, '#00000000'); grad.addColorStop(1, '#3b2c1d28'); }
    else { grad.addColorStop(0, '#3b2c1d28'); grad.addColorStop(1, '#00000000'); }
    ctx.fillStyle = grad;
    ctx.fillRect(side === 0 ? W - 44 : 0, 0, 44, H);

    // Header
    ctx.fillStyle = '#5a432d';
    ctx.font = 'bold 26px system-ui';
    const dirLabel = data?.name ? data.name.split(/[\\/]/).at(-1) : '相册';
    if (side === 0) ctx.fillText(dirLabel, 48, 48, W - 96);
    else ctx.fillText(`共 ${data?.total ?? 0} 张照片 · 按 1–8 放大`, 48, 48, W - 96);

    // 2x2 photo grid
    const padX = 52, padTop = 74, gapX = 28, gapY = 30;
    const slotW = (W - padX * 2 - gapX) / 2;
    const slotH = 290;
    const items = data?.items ?? [];

    for (let i = 0; i < 4; i++) {
      const col = i % 2, row = Math.floor(i / 2);
      const sx = padX + col * (slotW + gapX);
      const sy = padTop + row * (slotH + gapY);
      const globalIdx = side * 4 + i;
      const item = items[globalIdx];

      // Frame background
      ctx.fillStyle = item ? '#fffaf0' : '#ece2cb';
      ctx.fillRect(sx, sy, slotW, slotH);
      ctx.strokeStyle = hoverIdx === globalIdx ? '#d89b3c' : '#c8b698';
      ctx.lineWidth = hoverIdx === globalIdx ? 6 : 2;
      ctx.strokeRect(sx, sy, slotW, slotH);

      if (!item) {
        if (side === 0 && i === 0 && data && data.total === 0) {
          ctx.fillStyle = '#8b7355';
          ctx.font = '24px system-ui';
          ctx.fillText('这层没有照片', sx + 40, sy + slotH / 2);
        }
        continue;
      }

      const img = imgCache.get(String(item.id));
      const imgPad = 10, capH = 38;
      const boxW = slotW - imgPad * 2, boxH = slotH - imgPad * 2 - capH;
      if (img) {
        const ir = img.width / (img.height || 1);
        const br = boxW / boxH;
        let dw = boxW, dh = boxH, dx = sx + imgPad, dy = sy + imgPad;
        if (ir > br) { dh = boxW / ir; dy += (boxH - dh) / 2; }
        else { dw = boxH * ir; dx += (boxW - dw) / 2; }
        ctx.drawImage(img, dx, dy, dw, dh);
      } else {
        ctx.fillStyle = '#dfd3bc';
        ctx.fillRect(sx + imgPad, sy + imgPad, boxW, boxH);
        ctx.fillStyle = '#7d664c';
        ctx.font = '20px system-ui';
        ctx.fillText('加载中…', sx + slotW / 2 - 40, sy + boxH / 2 + 12);
      }
      // Number key badge 1-8
      ctx.fillStyle = 'rgba(56, 36, 22, 0.90)';
      ctx.fillRect(sx + 10, sy + 10, 34, 34);
      ctx.strokeStyle = '#d8b068';
      ctx.lineWidth = 2;
      ctx.strokeRect(sx + 10, sy + 10, 34, 34);
      ctx.fillStyle = '#f8e6be';
      ctx.font = 'bold 21px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(globalIdx + 1), sx + 27, sy + 28);
      ctx.textAlign = 'start';
      ctx.textBaseline = 'alphabetic';

      ctx.fillStyle = '#3b2b1d';
      ctx.font = '19px system-ui';
      ctx.fillText(item.name.slice(0, 26), sx + 12, sy + slotH - 14, slotW - 24);
    }

    // Footer & corner flip hints
    ctx.fillStyle = '#755c42';
    ctx.font = '22px system-ui';
    if (side === 0) {
      ctx.fillText(data && data.spread > 0 ? '‹ 上一跨页 (←)' : '', 48, H - 30);
      ctx.fillText(`第 ${((data?.spread ?? 0) * 2) + 1} 页`, W - 150, H - 30);
    } else {
      ctx.fillText(`第 ${((data?.spread ?? 0) * 2) + 2} 页`, 48, H - 30);
      ctx.fillText(data && data.spread + 1 < data.totalSpreads ? '下一跨页 (→) ›' : '已到末页', W - 210, H - 30);
    }
    ctx.restore();
    texture.needsUpdate = true;
  }

  function makePageCanvas() {
    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = 1600;
    const ctx = canvas.getContext('2d');
    const texture = crispTexture(canvas);
    return { canvas, ctx, texture };
  }

  function redrawAlbum() {
    if (!albumView) return;
    drawAlbumPage(albumView.leftPage, 0, albumView.data, albumView.hoverSlot);
    drawAlbumPage(albumView.rightPage, 1, albumView.data, albumView.hoverSlot);
  }

  async function loadAlbumSpread(source, spread) {
    const params = new URLSearchParams(source);
    if (spread !== undefined) params.set('spread', String(spread));
    const response = await fetch('/api/album-spread?' + params);
    if (!response.ok) throw new Error('无法读取相册');
    return response.json();
  }

  function populateSpread(data) {
    if (!albumView) return;
    albumView.data = data;
    albumView.hoverSlot = -1;
    redrawAlbum();
    const currentToken = ++albumView.loadToken;
    for (let i = 0; i < data.items.length; i++) {
      const item = data.items[i];
      if (!imgCache.has(String(item.id))) {
        loadImage(item.id).then(() => {
          if (!albumView || albumView.loadToken !== currentToken) return;
          if (i < 4) drawAlbumPage(albumView.leftPage, 0, albumView.data, albumView.hoverSlot);
          else drawAlbumPage(albumView.rightPage, 1, albumView.data, albumView.hoverSlot);
        }).catch(() => {});
      }
    }
    // Preload next spread silently
    for (const item of data.nextItems ?? []) {
      if (!imgCache.has(String(item.id))) loadImage(item.id).catch(() => {});
    }
  }

  function closeZoomCard() {
    if (!albumView?.zoom) return;
    albumView.zoom.closing = true;
  }

  function removeZoomCardImmediate() {
    if (!albumView?.zoom) return;
    const { mesh } = albumView.zoom;
    mesh.removeFromParent();
    mesh.geometry?.dispose();
    mesh.material?.map?.dispose();
    mesh.material?.dispose();
    albumView.zoom = null;
  }

  function openZoomCard(slotIdx) {
    if (!albumView?.data?.items[slotIdx]) return;
    removeZoomCardImmediate();
    const item = albumView.data.items[slotIdx];
    const side = slotIdx < 4 ? 0 : 1;
    const localIdx = slotIdx % 4;
    const col = localIdx % 2, row = Math.floor(localIdx / 2);
    const pw = .38, ph = .30;
    const startX = (side === 0 ? -pw / 2 : pw / 2) + (col === 0 ? -.085 : .085);
    const startY = row === 0 ? .052 : -.052;

    const canvas = document.createElement('canvas');
    canvas.width = 2400;
    canvas.height = 1800;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const texture = crispTexture(canvas);
    const drawZoom = img => {
      ctx.fillStyle = '#fff9ee';
      ctx.fillRect(0, 0, 2400, 1800);
      ctx.strokeStyle = '#c8b494';
      ctx.lineWidth = 14;
      ctx.strokeRect(7, 7, 2386, 1786);
      if (img) {
        const maxW = 2280, maxH = 1580;
        const ir = img.width / (img.height || 1);
        let dw = maxW, dh = maxH;
        if (ir > maxW / maxH) dh = maxW / ir; else dw = maxH * ir;
        ctx.drawImage(img, (2400 - dw) / 2, 62 + (maxH - dh) / 2, dw, dh);
      } else {
        ctx.fillStyle = '#6f5941';
        ctx.font = '64px system-ui';
        ctx.fillText('正在读取原图…', 960, 860);
      }
      ctx.fillStyle = '#312316';
      ctx.font = 'bold 52px system-ui';
      ctx.fillText(`[${slotIdx + 1}] ${item.name.slice(0, 44)}`, 72, 1726, 1620);
      ctx.fillStyle = '#6e5840';
      ctx.font = '38px system-ui';
      ctx.textAlign = 'right';
      ctx.fillText(`← / → 切换  ·  F 抽出拿在手上  ·  ${slotIdx + 1} / E / Esc 放回`, 2328, 1726, 980);
      ctx.textAlign = 'start';
      texture.needsUpdate = true;
    };
    drawZoom(imgCache.get(String(item.id)));
    loadImage(item.id).then(drawZoom).catch(() => {});

    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(.52, .39),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    mesh.renderOrder = 920;
    albumView.group.add(mesh);
    albumView.zoom = { mesh, slotIdx, start: new THREE.Vector3(startX, startY, .02), end: new THREE.Vector3(0, .005, .13), t: 0, closing: false };
    notify(`正在细看 [${slotIdx + 1}]「${item.name}」 · F 抽出拿到手上 · ← / → 切换 · E / Esc 放回`);
  }

  function extractZoomPhoto() {
    if (!albumView?.zoom) return false;
    const item = albumView.data?.items[albumView.zoom.slotIdx];
    if (!item) return false;
    const albumOwner = albumView.ownerEntry || null;
    closeAlbumBook();
    // Free right hand: park existing non-large held album/folder into left hand if free
    if (held) {
      if (!left && !isLarge(held)) {
        left = held;
        held = undefined;
        positionLeft(left);
      } else {
        const prev = held;
        held = undefined;
        scene.add(prev.group);
        prev.group.scale.setScalar(1);
        const dropPos = new THREE.Vector3();
        camera.getWorldPosition(dropPos);
        prev.group.position.set(dropPos.x, Math.max(level() < 0 ? -3.79 : level() * 3.3 + .02, dropPos.y - 1.66), dropPos.z);
        prev.state = 'placed';
        setEntryFloor(prev, level());
      }
    }
    const photoItem = { id: item.id, key: 'photo:' + item.id, kind: 'photo', name: item.name, preview: true };
    const existing = objects.get(photoItem.key) || [...objects.values()].find(e => e.item.kind === 'photo' && e.item.id === item.id);
    const entry = existing || shape(photoItem, false);
    stopPhysics(entry);
    entry.state = 'held';
    entry.drawer = undefined;
    entry.onFloor = false;
    entry.touched = performance.now();
    if (albumOwner) {
      entry.owner = albumOwner;
      entry.home = {
        owner: albumOwner,
        parent: albumOwner.group,
        floor: albumOwner.floor ?? level(),
        position: new THREE.Vector3(0, .015, 0),
        rotation: new THREE.Euler(),
        scale: new THREE.Vector3(1, 1, 1),
      };
    }
    entry.group.removeFromParent();
    camera.add(entry.group);
    entry.group.scale.setScalar(1);
    setEntryFloor(entry, level());
    held = entry;
    objects.set(entry.uid, entry);
    positionHeld(entry);
    onSound?.('pickup', camera.position.clone(), 0.65);
    notify('已抽出照片「' + item.name + '」拿到手上 · 对准卧室放映机按 E 投屏观看，Q 放下/扔出，E 细看');
    return true;
  }

  function turnAlbum(delta) {
    if (!albumView || albumView.flip || albumView.zoom || !albumView.data) return;
    const nextSpread = albumView.data.spread + delta;
    if (nextSpread < 0 || nextSpread >= albumView.data.totalSpreads) return;
    const dir = delta > 0 ? 1 : -1;
    const leafCanvas = makePageCanvas();
    drawAlbumPage(leafCanvas, dir > 0 ? 1 : 0, albumView.data, -1);
    const leafMesh = new THREE.Mesh(new THREE.PlaneGeometry(.38, .30),
      new THREE.MeshBasicMaterial({ map: leafCanvas.texture, side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    leafMesh.position.x = dir > 0 ? .19 : -.19;
    const pivot = new THREE.Group();
    pivot.position.set(0, 0, .012);
    pivot.add(leafMesh);
    leafMesh.renderOrder = 912;
    albumView.group.add(pivot);
    albumView.flip = { pivot, leafMesh, leafCanvas, dir, t: 0, targetSpread: nextSpread, swapped: false };
  }

  async function openAlbumBook(source, ownerEntry = null) {
    if (reading) closePaper();
    if (albumView) closeAlbumBook();

    const group = new THREE.Group();
    const scale = Math.min(1, Math.max(.76, camera.aspect / 1.45));
    group.position.set(0, -.01, -.49);
    group.scale.setScalar(scale);
    group.rotation.x = -.025;
    camera.add(group);

    // Hardcover backing & gold spine (rendered in transparent pass after all scene glass)
    const cover = new THREE.Mesh(new THREE.PlaneGeometry(.80, .33),
      new THREE.MeshBasicMaterial({ color: '#4a2328', transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    cover.position.z = -.002;
    cover.renderOrder = 900;
    const spine = new THREE.Mesh(new THREE.PlaneGeometry(.026, .334),
      new THREE.MeshBasicMaterial({ color: '#c8a055', transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    spine.position.z = -.001;
    spine.renderOrder = 902;

    const leftPage = makePageCanvas();
    const rightPage = makePageCanvas();
    const leftMesh = new THREE.Mesh(new THREE.PlaneGeometry(.38, .30),
      new THREE.MeshBasicMaterial({ map: leftPage.texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    leftMesh.position.set(-.192, 0, .002);
    leftMesh.renderOrder = 905;
    const rightMesh = new THREE.Mesh(new THREE.PlaneGeometry(.38, .30),
      new THREE.MeshBasicMaterial({ map: rightPage.texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    rightMesh.position.set(.192, 0, .002);
    rightMesh.renderOrder = 905;

    group.add(cover, spine, leftMesh, rightMesh);
    albumView = {
      source, ownerEntry, group, leftPage, rightPage, leftMesh, rightMesh,
      data: null, hoverSlot: -1, loadToken: 0, flip: null, zoom: null,
    };
    redrawAlbum();
    notify('已翻开相册（可自由走动）· ← / → 翻页 · 1–8 放大照片 · E / Esc 合上');
    try {
      const data = await loadAlbumSpread(source);
      if (albumView?.source === source) populateSpread(data);
    } catch {
      notify('暂时无法读取这本相册。');
      closeAlbumBook();
    }
  }

  function closeAlbumBook() {
    if (!albumView) return false;
    removeZoomCardImmediate();
    if (albumView.flip) {
      albumView.flip.pivot.removeFromParent();
      albumView.flip.leafMesh.geometry.dispose();
      albumView.flip.leafMesh.material.dispose();
      albumView.flip.leafCanvas.texture.dispose();
    }
    albumView.group.removeFromParent();
    albumView.group.traverse(node => {
      node.geometry?.dispose();
      node.material?.map?.dispose();
      node.material?.dispose();
    });
    albumView = undefined;
    return true;
  }

  function updateAlbum(dt) {
    if (!albumView) return;
    if (albumView.flip) {
      const f = albumView.flip;
      f.t = Math.min(1, f.t + dt / .26);
      const ease = 1 - Math.pow(1 - f.t, 3);
      f.pivot.rotation.y = f.dir > 0 ? -Math.PI * ease : Math.PI * ease;
      if (!f.swapped && f.t >= .5) {
        f.swapped = true;
        loadAlbumSpread(albumView.source, f.targetSpread).then(populateSpread).catch(() => {});
      }
      if (f.t >= 1) {
        f.pivot.removeFromParent();
        f.leafMesh.geometry.dispose();
        f.leafMesh.material.dispose();
        f.leafCanvas.texture.dispose();
        albumView.flip = null;
      }
    }
    if (albumView.zoom) {
      const z = albumView.zoom;
      z.t += (z.closing ? -1 : 1) * dt / .22;
      if (z.closing && z.t <= 0) {
        removeZoomCardImmediate();
        return;
      }
      z.t = Math.max(0, Math.min(1, z.t));
      const ease = 1 - Math.pow(1 - z.t, 3);
      z.mesh.position.lerpVectors(z.start, z.end, ease);
      z.mesh.scale.setScalar(.24 + .76 * ease);
    }
  }

  function handleAlbumPointer(ndc, isClick) {
    if (!albumView) return false;
    if (albumView.zoom) {
      if (isClick && !albumView.zoom.closing) closeZoomCard();
      return true;
    }
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects([albumView.leftMesh, albumView.rightMesh], false);
    if (!hits.length) {
      if (albumView.hoverSlot !== -1) { albumView.hoverSlot = -1; redrawAlbum(); }
      return isClick;
    }
    const hit = hits[0];
    const side = hit.object === albumView.leftMesh ? 0 : 1;
    const uv = hit.uv;
    // Bottom corners act as prev/next page buttons
    if (isClick && uv.y < .09) {
      if (side === 0 && uv.x < .45) { turnAlbum(-1); return true; }
      if (side === 1 && uv.x > .55) { turnAlbum(1); return true; }
    }
    const col = uv.x < .5 ? 0 : 1;
    const row = uv.y > .51 ? 0 : 1;
    const slot = side * 4 + row * 2 + col;
    if (slot !== albumView.hoverSlot) {
      albumView.hoverSlot = slot;
      redrawAlbum();
    }
    if (isClick && albumView.data?.items[slot]) openZoomCard(slot);
    return true;
  }

  async function interact(entry) {
    entry.touched = performance.now();
    if (entry.busy || entry.physics) return;
    const kind=entry.item.kind;
    if(!['paper','album','packet','audio','video','photo'].includes(kind) && held!==entry && left!==entry){
      take(entry);
      return;
    }
    if((entry===held || entry===left) && entry.unpacked){
      notify(isLarge(entry)?'已掀开盒盖，按 Q 放到地上/桌上即可取出里面物品。':'内容已经取出。左键拿起子项，Q 放下文件夹。');
      return;
    }
    if (entry.state === 'open') {
      for (const child of entry.children) if (child.state === 'stored') dispose(child);
      entry.children = [];
      if(entry.lidHinge)entry.lidHinge.rotation.x=0;
      entry.state = entry.previousState || 'placed';
      return;
    }
    const token = entry._loadToken = (entry._loadToken || 0) + 1;
    entry.busy = true;
    try {
      if (entry.item.kind === 'paper') await showPaper(entry.item);
      else if (entry.item.kind === 'photo') await showPhoto(entry.item);
      else if (entry.item.kind === 'album') await openAlbumBook(entry.item.source || entry.item.album, entry);
      else if (entry.item.kind === 'audio') { onAudio?.(entry); }
      else if (entry.item.kind === 'video') { onVideo?.(entry); }
      else {
        const entries = await load(entry.item.source);
        if (entry._loadToken !== token || !['held','placed','open'].includes(entry.state)) return;
        if (kind === 'packet') {
          entry.children = arrangeInCrate(entry, entries);
          for (const child of entry.children) {
            child.owner = entry;
            child.drawer=entry.drawer;
            setEntryFloor(child, entry.floor);
          }
          if (entry.lidHinge) entry.lidHinge.rotation.x = -1.72;
          entry.previousState=entry.state;
          if(entry===held){
            entry.unpacked=true;
            notify(entries.length ? '已掀开盒盖；按 Q 放到地上/桌上即可腾出双手取出里面物品。' : '盒子是空的。');
          }else{
            entry.state = 'open';
            notify(entries.length ? '左键取出盒内物品，E 打开。' : '盒子是空的。');
          }
        } else {
          if (!entries.length) {
            notify('「' + entry.item.name + '」是空的或暂无访问权限。');
            return;
          }
          if(left && left!==entry){
            const old=left;
            left=undefined;
            throwHeld(0,{entry:old,side:-1,row:0});
          }
          if(entry===held){
            left=entry;
            held=undefined;
          }
          positionLeft(entry);
          setEntryFloor(entry,level());
          const children=arrangeTightBoxes(entry.group,entries,1.56,0,0,false,level());
          entry.children=children;
          for(const child of children){
            child.owner=entry;
            child.group.position.set(0,.012,0);
            child.group.visible=false;
          }
          for(const [i,child] of children.entries()){
            if (entry._loadToken !== token) break;
            child.group.visible=true;
            child.home={owner:entry,parent:entry.group,floor:level(),position:new THREE.Vector3(0,.015,0),
              rotation:new THREE.Euler(),scale:new THREE.Vector3(1,1,1)};
            throwHeld(0,{entry:child,side:((i%5)-Math.min(4,children.length-1)/2)*.49,row:Math.floor(i/5)});
            if(i+1<children.length)await new Promise(resolve=>setTimeout(resolve,65));
          }
          entry.unpacked=children.length>0;
          notify('左手拿着文件夹，右手已空出！左键拿出里面的子项。');
        }
      }
    } catch { if (entry._loadToken === token) notify('暂时打不开这个物件。'); }
    finally { if (entry._loadToken === token) entry.busy = false; }
  }

  function key(event) {
    if (albumView) {
      const dm = /^(?:Digit|Numpad)([1-8])$/.exec(event.code);
      const digitIdx = dm ? Number(dm[1]) - 1 : -1;
      if (albumView.zoom) {
        if (event.code === 'Escape' || event.code === 'KeyE') { closeZoomCard(); return true; }
        if (event.code === 'KeyF') { extractZoomPhoto(); return true; }
        if (digitIdx >= 0) {
          if (digitIdx === albumView.zoom.slotIdx) closeZoomCard();
          else if (albumView.data?.items[digitIdx]) openZoomCard(digitIdx);
          return true;
        }
        if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
          const next = albumView.zoom.slotIdx + (event.code === 'ArrowRight' ? 1 : -1);
          if (albumView.data?.items[next]) openZoomCard(next);
          return true;
        }
        return false;
      }
      if (event.code === 'ArrowLeft') { turnAlbum(-1); return true; }
      if (event.code === 'ArrowRight') { turnAlbum(1); return true; }
      if (digitIdx >= 0) {
        if (albumView.data?.items[digitIdx]) openZoomCard(digitIdx);
        return true;
      }
      if (event.code === 'Escape' || event.code === 'KeyE') { closeAlbumBook(); return true; }
      return false;
    }
    if (reading) {
      if (!reading.isPhoto && (event.code === 'ArrowLeft' || event.code === 'ArrowRight')) {
        reading.page = Math.min(Math.max(0, reading.page + (event.code === 'ArrowRight' ? 1 : -1)),
          Math.max(0, Math.ceil(reading.lines.length / 32) - 1));
        renderPaper();
        return true;
      } else if (event.code === 'KeyE' || event.code === 'Escape') { closePaper(); return true; }
      return false;
    }
    return false;
  }

  const _homePos = new THREE.Vector3();
  const _curPos = new THREE.Vector3();
  function isDisplacedProp(entry) {
    if (entry.item.kind !== 'prop') return false;
    if (entry.state !== 'placed') return false;
    if (entry.item.cloth) return true;
    if ((entry.touched || 0) <= 0) return false;
    if (entry.home?.parent) {
      if (entry.floor !== entry.home.floor) return true;
      entry.home.parent.updateWorldMatrix?.(true, false);
      _homePos.copy(entry.home.position).applyMatrix4(entry.home.parent.matrixWorld);
      entry.group.updateWorldMatrix?.(true, false);
      entry.group.getWorldPosition(_curPos);
      return _curPos.distanceTo(_homePos) > 0.16;
    }
    return !!entry.onFloor;
  }

  return {
    offer(e){
      if(e!==activeHeld()||e.busy)return;
      releaseGrip();scene.attach(e.group);e.state='placed';e.floor=level();e.touched=performance.now();
      return true;
    },
    unload(e,pos,floor){
      if(e===activeHeld())this.offer(e);
      this.placeAtByButler(e,pos,floor);
      e.loaded=true;
    },
    prop(item,group,mesh,dims,floor=0){
      const entry={uid:item.key,item,group,mesh,dims,state:'placed',floor,children:[],touched:0,pick:[]};
      entry.home={
        parent:group.parent||scene,
        position:group.position.clone(),
        rotation:group.rotation.clone(),
        scale:group.scale.clone(),
        floor,
        openShelf:true,
      };
      group.traverse(m=>{if(m.isMesh&&!m.userData.storage){m.userData.storage=entry;m.userData.floor=floor;entry.pick.push(m)}});
      massOf(entry);
      objects.set(item.key,entry);return entry;
    },
    switchSlot,moving,massOf,
    begin, find:item=>[...objects.values()].find(e=>item.id&&e.item.id===item.id||item.key&&e.item.key===item.key),
    stock, place, throwHeld, updatePhysics, interact, key, closePaper, openAlbumBook, closeAlbumBook, updateAlbum, handleAlbumPointer, extractZoomPhoto,
    putIn, heldItem: activeHeld, rightItem: () => held, leftItem: () => left,
    floorItems: () => [...objects.values()].filter(e=>!e.bin && !moving(e) && e.onFloor && !e.busy && !e.physics &&
      (e.state==='placed'||e.state==='open') && e.group.parent===scene),
    placedItems: () => [...objects.values()].filter(e=>!e.bin && !e.busy &&
      (e.state==='placed'||e.state==='open') && e.group?.parent===scene),
    async openItem(entry) {
      if (!entry || entry.busy || entry.physics) return;
      if(entry.item.kind==='prop')return entry.use?.();
      return interact(entry);
    },
    isAlbumOpen: () => !!albumView,
    getPlacedInRoom(roomName) {
      return [...objects.values()].filter(entry => {
        if (entry.item.kind === 'prop' && !isDisplacedProp(entry)) return false;
        if ((entry.state !== 'placed' && entry.state !== 'open') || entry.busy || entry.physics || entry.group.parent !== scene) return false;
        if (!roomName || roomName === 'all') return true;
        return getRoomAt?.(entry.group.position.x, entry.group.position.z, entry.floor) === roomName;
      });
    },
    getScatteredDetails(roomName = 'all') {
      const list = [];
      for (const entry of objects.values()) {
        if ((entry.state !== 'placed' && entry.state !== 'open') || entry.busy || entry.physics || entry.group.parent !== scene) continue;
        if (entry.item.kind === 'prop' && !isDisplacedProp(entry)) continue;
        const r = getRoomAt?.(entry.group.position.x, entry.group.position.z, entry.floor) || '未知';
        if (roomName && roomName !== 'all' && r !== roomName) continue;
        list.push({
          id: entry.item.id || 0,
          name: entry.item.name,
          kind: entry.item.kind,
          room: r,
          open: entry.state === 'open',
          ...(entry.item.cloth ? { cloth: true, messy: !!entry.cloth?.isMessy?.() } : {}),
        });
        if (entry.state === 'open' && Array.isArray(entry.children)) {
          for (const child of entry.children) {
            if (child.state !== 'stored') continue;
            list.push({
              id: child.item.id || 0,
              name: child.item.name,
              kind: child.item.kind,
              room: r,
              inside: entry.item.name,
            });
          }
        }
      }
      return list;
    },
    forceReturn(entry) {
      const land=begin(entry);
      stopPhysics(entry);
      if (entry.cloth) {
        if (entry.cloth.onRehang) entry.cloth.onRehang();
        else {
          entry.cloth.setFoldProgress(1);
          Object.assign(entry.dims, entry.cloth.foldedDims);
        }
      }
      entry.unpacked=false;
      if(entry.lidHinge)entry.lidHinge.rotation.x=0;
      if (entry.state === 'open') {
        for (const child of entry.children) if (child.state === 'stored') dispose(child);
        entry.children = [];
        if (entry.lidHinge) entry.lidHinge.rotation.x = 0;
      }
      const home = entry.home;
      if (home?.parent && (home.parent === scene || home.parent.parent) && (!home.owner || home.owner.state === 'open')) {
        home.parent.add(entry.group);
        entry.group.position.copy(home.position);
        entry.group.rotation.copy(home.rotation);
        if (home.scale) entry.group.scale.copy(home.scale);
        setEntryFloor(entry, home.floor);
        entry.drawer = home.drawer;
        entry.touched = 0;
        entry.onFloor = (home.position.y - (home.floor < 0 ? -3.8 : home.floor * 3.3)) < .08;
        entry.state = (home.drawer || entry.item.cloth || entry.item.kind !== 'prop' || home.parent !== scene) ? 'stored' : 'placed';
        land(.28);
      } else {
        scene.attach(entry.group);
        entry.state='placed';entry.touched=performance.now();
        entry.group.position.y=entry.floor<0?-3.8:entry.floor*3.3;
        land(.55);
      }
    },
    createItem(item,source) {
      const existing=[...objects.values()].find(e=>(item.id && e.item.id===item.id) || e.item.key===item.key);
      if (existing && !['stored','placed'].includes(existing.state)) return null;
      const entry=existing || shape(item,false);
      if(existing?.state==='stored'&&!existing.home)existing.home={parent:existing.group.parent,position:existing.group.position.clone(),
        rotation:existing.group.rotation.clone(),scale:existing.group.scale.clone(),drawer:existing.drawer,floor:existing.floor,owner:existing.owner};
      if(!existing){
        if(!source)return null;
        source.add(entry.group);
        entry.group.position.set(0,.01,0);
        entry.home={parent:source,position:entry.group.position.clone(),rotation:entry.group.rotation.clone(),scale:entry.group.scale.clone(),floor:source.userData.floor??0};
      }
      objects.set(entry.uid,entry);
      return this.prepareButlerCarry(entry);
    },
    prepareButlerCarry(entry) {
      if (!entry) return null;
      stopPhysics(entry);
      if (entry.state === 'open') {
        for (const child of entry.children) if (child.state === 'stored') dispose(child);
        entry.children = [];
        if (entry.lidHinge) entry.lidHinge.rotation.x = 0;
      }
      entry.loaded=false;
      entry.state = 'butler';
      entry.touched = performance.now();
      return entry;
    },
    placeAtByButler(entry, pos, destFloor, index = 0, axis = 'x') {
      if (!entry) return;
      const land=begin(entry);
      entry.restsOn=null;
      stopPhysics(entry);
      entry.group.removeFromParent();
      scene.add(entry.group);
      entry.group.scale.setScalar(1);
      entry.group.rotation.set(0, 0, 0);
      const col = index % 4;
      const row = Math.floor(index / 4);
      const slotOff = col === 0 ? 0 : Math.ceil(col / 2) * (col % 2 === 1 ? .36 : -.36);
      const rowOff = row * .28;
      const ox = axis === 'z' ? rowOff : slotOff;
      const oz = axis === 'z' ? slotOff : rowOff;
      const fx = pos.x + ox, fz = pos.z + oz;
      const baseY = destFloor < 0 ? -3.8 : destFloor * 3.3;
      let fy = pos.y;
      if (fy < baseY + .18 && physicsEnv?.rugHeightUnderBox) {
        const rugTop = physicsEnv.rugHeightUnderBox(fx, fz, entry.dims.width * .5, entry.dims.depth * .5, destFloor) || 0;
        fy = Math.max(fy, baseY + rugTop + .003);
      }
      const clamped = clampOutOfWalls(fx, fz, fy + entry.dims.height * .5, entry.dims.height * .5, entry.dims.width * .49, entry.dims.depth * .49, pos.x, pos.z, destFloor, false);
      entry.group.position.set(clamped.x, fy, clamped.z);
      entry.state = 'placed';
      setEntryFloor(entry, destFloor);
      entry.onFloor = fy < baseY + .14;
      entry.touched = performance.now();
      objects.set(entry.uid, entry);
      land(.58);
    },
    receiveFromButler(entry, origin) {
      if (!entry) return 'none';
      const land=begin(entry);
      const curFloor = level();
      entry.origin = origin;
      entry.floor = curFloor;
      entry.touched = performance.now();
      entry.group.removeFromParent();
      entry.group.scale.setScalar(1);
      entry.group.traverse(child => { if (child.isMesh) { child.userData.floor = curFloor; child.userData.storage = entry; } });
      objects.set(entry.uid, entry);
      if (!held && (!isLarge(entry) || !left)) {
        camera.add(entry.group);
        positionHeld(entry);
        entry.state = 'held';
        held = entry;
        entry.group.visible = true;
        land(.52);
        updateBelt();
        return 'held';
      }
      if (!isLarge(entry)) {
        const freeIdx = findEmptySlot();
        if (freeIdx >= 0) {
          const stw = begin(held);
          reserves[selected] = held;
          held.group.position.set(.27, -.92, -.3);
          held.group.rotation.set(.34, -.12, -.14);
          stw(.16);
          selected = freeIdx;
          camera.add(entry.group);
          positionHeld(entry);
          entry.state = 'held';
          held = entry;
          entry.group.visible = true;
          land(.42);
          updateBelt();
          notify('已收下「' + entry.item.name + '」（切至第 ' + (selected + 1) + ' 格）');
          return 'held';
        }
      }
      const baseY = curFloor < 0 ? -3.8 : curFloor * 3.3;
      const yaw = camera.rotation.y;
      const rx = camera.position.x - Math.sin(yaw) * .85;
      const rz = camera.position.z - Math.cos(yaw) * .85;
      const rugTop = physicsEnv?.rugHeightUnderBox?.(rx, rz, entry.dims.width * .5, entry.dims.depth * .5, curFloor) || 0;
      scene.add(entry.group);
      entry.group.position.set(rx, baseY + Math.max(.02, rugTop + .003), rz);
      entry.group.rotation.set(0, Math.round(yaw / (Math.PI / 2)) * (Math.PI / 2), 0);
      entry.state = 'placed';
      entry.onFloor = true;
      land(.64);
      return 'placed';
    },
    respawnChild(parentEntry, childEntry) {
      if (!parentEntry?.group || !childEntry?.item) return null;
      const fresh = shape(childEntry.item, false);
      childEntry.group = fresh.group;
      childEntry.mesh = fresh.mesh;
      childEntry.dims = fresh.dims;
      childEntry.lidHinge = fresh.lidHinge;
      childEntry.upright = fresh.upright;
      childEntry.group.traverse(child => {
        if (child.isMesh) {
          child.userData.storage = childEntry;
          child.userData.floor = parentEntry.floor;
        }
      });
      childEntry.owner = parentEntry;
      childEntry.state = 'stored';
      childEntry.floor = parentEntry.floor;
      childEntry.drawer = parentEntry.drawer;
      childEntry.children = [];
      childEntry.unpacked = false;
      childEntry.home = {
        owner: parentEntry,
        parent: parentEntry.group,
        floor: parentEntry.floor,
        position: new THREE.Vector3(0, .015, 0),
        rotation: new THREE.Euler(),
        scale: new THREE.Vector3(1, 1, 1),
      };
      parentEntry.group.add(childEntry.group);
      childEntry.group.position.set(0, .015, 0);
      childEntry.group.rotation.set(0, 0, 0);
      childEntry.group.scale.setScalar(.15);
      if (!parentEntry.children.includes(childEntry)) parentEntry.children.push(childEntry);
      objects.set(childEntry.uid, childEntry);
      return childEntry;
    },
    createNestedAncestor(item, drawerParent, homePos, ancFloor, drawerObj) {
      const existing = [...objects.values()].find(e => (item.id && e.item.id === item.id) || (item.key && e.item.key === item.key));
      if (existing) return existing;
      const entry = shape({ ...item, source: item.id ? { inside: item.id } : undefined }, !!drawerObj?.tight);
      const posVec = new THREE.Vector3(homePos.x || 0, homePos.y || 0, homePos.z || 0);
      drawerParent.add(entry.group);
      entry.group.position.copy(posVec);
      entry.floor = ancFloor;
      entry.drawer = drawerObj;
      entry.state = 'stored';
      entry.home = {
        parent: drawerParent,
        position: posVec,
        rotation: new THREE.Euler(),
        scale: entry.group.scale.clone(),
        floor: ancFloor,
        drawer: drawerObj,
        openShelf: !!drawerObj?.openShelf,
      };
      entry.group.traverse(child => {
        if (child.isMesh) {
          child.userData.storage = entry;
          child.userData.floor = ancFloor;
        }
      });
      objects.set(entry.uid, entry);
      return entry;
    },
    disposeEntry: dispose,
    relocate(entry) {
      if (entry.busy || !['stored','placed','open'].includes(entry.state)) return;
      freeRight();
      const canAccept = !isLarge(entry)
        ? (!held || findEmptySlot() >= 0)
        : (!left && (!held || (!isLarge(held) && findEmptySlot() >= 0)));
      if (canAccept && entry.state === 'open') {
        for (const child of entry.children) if (child.state === 'stored') dispose(child);
        entry.children = [];
        entry.state=entry.previousState || 'placed';
        if (entry.lidHinge) entry.lidHinge.rotation.x = 0;
      }
      take(entry);
    },
    invalidate(key) {
      const matches = [...objects.values()].filter(e => e.item.key === key);
      for (const entry of matches) {
        stopPhysics(entry);
        const slot=reserves.indexOf(entry);
        if(slot>=0)reserves[slot]=null;
        if (left===entry) left=undefined;
        if (held===entry) releaseGrip();
        if (entry.drawer) entry.drawer.dirty = true;
        dispose(entry);
      }
    },
    isReading: () => !!reading || !!albumView,
    shoveAway(entry, dirX, dirZ, speed = 3.2) {
      if (!entry || entry.busy || entry.state === 'held' || entry.state === 'butler') return false;
      const len = Math.hypot(dirX, dirZ) || 1;
      const nx = dirX / len, nz = dirZ / len;
      if (!entry.physics) {
        entry.group.updateMatrixWorld?.(true);
        scene.attach(entry.group);
        entry.state = 'placed';
        entry.restsOn = null;
        throwHeld(0, { entry, fall: true });
      }
      if (entry.physics?.vel) {
        entry.physics.vel.x += nx * speed;
        entry.physics.vel.z += nz * speed;
        entry.physics.vel.y = Math.max(entry.physics.vel.y, 1.35);
        entry.physics.restTime = 0;
        entry.touched = performance.now();
        return true;
      }
      return false;
    },
    butlerTossItem(entry, originPos, dirX, dirZ, floorLevel, speed = 2.4, toss = true) {
      if (!entry) return false;
      begin(entry);
      stopPhysics(entry);
      entry.group.removeFromParent();
      scene.add(entry.group);
      entry.group.visible = true;
      entry.group.position.copy(originPos);
      entry.group.scale.setScalar(1);
      setEntryFloor(entry, floorLevel);
      entry.state = 'placed';
      entry.restsOn = null;
      entry.onFloor = false;
      entry.touched = performance.now();
      objects.set(entry.uid, entry);
      const len = Math.hypot(dirX, dirZ) || 1;
      const nx = dirX / len, nz = dirZ / len;
      throwHeld(0, { entry, fall: true });
      if (entry.physics?.vel) {
        entry.physics.vel.x += nx * speed + (Math.random() - .5) * .65;
        entry.physics.vel.z += nz * speed + (Math.random() - .5) * .65;
        entry.physics.vel.y = toss ? 1.25 + Math.random() * .45 : .35;
        if (entry.physics.angVel) {
          entry.physics.angVel.set((Math.random() - .5) * 4.5, (Math.random() - .5) * 3.5, (Math.random() - .5) * 4.5);
        }
        entry.physics.restTime = 0;
        return true;
      }
      return false;
    },
    async butlerUnpackToFloor(entry, originPos, dirX, dirZ, floorLevel, maxChildren = 6, toss = true) {
      if (!entry?.item?.source || entry.busy) return 0;
      entry.busy = true;
      try {
        const entries = await load(entry.item.source);
        if (!Array.isArray(entries) || !entries.length) return 0;
        const subset = entries.slice(0, maxChildren);
        const children = arrangeTightBoxes(entry.group, subset, 1.56, 0, 0, false, floorLevel);
        entry.children = children;
        entry.unpacked = children.length > 0;
        if (entry.lidHinge) entry.lidHinge.rotation.x = -1.72;
        const baseAngle = Math.atan2(dirZ, dirX);
        for (const [i, child] of children.entries()) {
          child.owner = entry;
          child.unpacked = false;
          child.home = {
            owner: entry,
            parent: entry.group,
            floor: floorLevel,
            position: new THREE.Vector3(0, .015, 0),
            rotation: new THREE.Euler(),
            scale: new THREE.Vector3(1, 1, 1),
          };
          const spread = baseAngle + ((i - (children.length - 1) / 2) * .42);
          this.butlerTossItem(child, originPos.clone(), Math.cos(spread), Math.sin(spread), floorLevel, toss ? 2.2 : .9, toss);
        }
        return children.length;
      } catch {
        return 0;
      } finally {
        entry.busy = false;
      }
    },
    getHotbarSummary: () => ({
      selected: selected + 1,
      slots: reserves.map((e, i) => (i === selected ? activeHeld() : e)?.item?.name || ''),
    }),
    targets: drawer => [...objects.values()].filter(entry => entry.group.visible && !entry.busy && !['butler','held','returning'].includes(entry.state)
      && entry.floor === level() && (!entry.drawer || entry.drawer === drawer || (drawer instanceof Set && drawer.has(entry.drawer)))).flatMap(entry => {
      if(entry.pick)return entry.pick.filter(m=>m.userData.storage===entry);
      if (entry.item.kind === 'packet' && entry.state !== 'open') {
        const meshes = [];
        entry.group.traverse(child => { if (child.isMesh) meshes.push(child); });
        return meshes;
      }
      return [entry.mesh];
    }),
    state: () => albumView ? 'album' : reading ? 'reading' : (held || left) ? 'holding' : 'free',
  };
}
