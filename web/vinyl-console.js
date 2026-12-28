import * as THREE from './vendor/three.module.js';
import { drawQR } from './qr.js';

const SCREEN_W = 960;
const SCREEN_H = 640;
const PAGE_SIZE = 5;
const SLEEVE_COLORS = ['#c46a4e', '#488894', '#6d8f66', '#c89b52', '#7d6996', '#b85d6c', '#3d5866', '#8a6f4c'];

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawCircleBtn(ctx, cx, cy, r, fill, stroke = null, lw = 2) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

function drawPrevIcon(ctx, cx, cy, s, color) {
  ctx.fillStyle = color;
  ctx.fillRect(cx - s * 0.72, cy - s * 0.65, s * 0.24, s * 1.3);
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.42, cy);
  ctx.lineTo(cx + s * 0.68, cy - s * 0.68);
  ctx.lineTo(cx + s * 0.68, cy + s * 0.68);
  ctx.closePath();
  ctx.fill();
}

function drawNextIcon(ctx, cx, cy, s, color) {
  ctx.fillStyle = color;
  ctx.fillRect(cx + s * 0.48, cy - s * 0.65, s * 0.24, s * 1.3);
  ctx.beginPath();
  ctx.moveTo(cx + s * 0.42, cy);
  ctx.lineTo(cx - s * 0.68, cy - s * 0.68);
  ctx.lineTo(cx - s * 0.68, cy + s * 0.68);
  ctx.closePath();
  ctx.fill();
}

function drawPlayPauseIcon(ctx, cx, cy, s, playing, color) {
  ctx.fillStyle = color;
  if (playing) {
    ctx.fillRect(cx - s * 0.56, cy - s * 0.68, s * 0.36, s * 1.36);
    ctx.fillRect(cx + s * 0.20, cy - s * 0.68, s * 0.36, s * 1.36);
  } else {
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.42, cy - s * 0.72);
    ctx.lineTo(cx + s * 0.74, cy);
    ctx.lineTo(cx - s * 0.42, cy + s * 0.72);
    ctx.closePath();
    ctx.fill();
  }
}

function drawSpeakerIcon(ctx, cx, cy, s, loud, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.72, cy - s * 0.32);
  ctx.lineTo(cx - s * 0.30, cy - s * 0.32);
  ctx.lineTo(cx + s * 0.14, cy - s * 0.72);
  ctx.lineTo(cx + s * 0.14, cy + s * 0.72);
  ctx.lineTo(cx - s * 0.30, cy + s * 0.32);
  ctx.lineTo(cx - s * 0.72, cy + s * 0.32);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + s * 0.24, cy, s * 0.36, -0.78, 0.78);
  ctx.stroke();
  if (loud) {
    ctx.beginPath();
    ctx.arc(cx + s * 0.24, cy, s * 0.68, -0.78, 0.78);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSearchIcon(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx - s * 0.15, cy - s * 0.15, s * 0.56, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + s * 0.28, cy + s * 0.28);
  ctx.lineTo(cx + s * 0.74, cy + s * 0.74);
  ctx.stroke();
  ctx.restore();
}

function drawQrIcon(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.2;
  ctx.strokeRect(cx - s, cy - s, s * 0.78, s * 0.78);
  ctx.strokeRect(cx + s * 0.22, cy - s, s * 0.78, s * 0.78);
  ctx.strokeRect(cx - s, cy + s * 0.22, s * 0.78, s * 0.78);
  ctx.fillRect(cx + s * 0.26, cy + s * 0.26, s * 0.32, s * 0.32);
  ctx.fillRect(cx + s * 0.66, cy + s * 0.66, s * 0.32, s * 0.32);
  ctx.fillRect(cx + s * 0.66, cy + s * 0.26, s * 0.26, s * 0.26);
  ctx.restore();
}

function drawCloseIcon(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - s, cy - s);
  ctx.lineTo(cx + s, cy + s);
  ctx.moveTo(cx + s, cy - s);
  ctx.lineTo(cx - s, cy + s);
  ctx.stroke();
  ctx.restore();
}

function drawChevron(ctx, cx, cy, s, dir, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - dir * s * 0.45, cy - s * 0.72);
  ctx.lineTo(cx + dir * s * 0.45, cy);
  ctx.lineTo(cx - dir * s * 0.45, cy + s * 0.72);
  ctx.stroke();
  ctx.restore();
}

function wrapText(ctx, text, x, y, maxW, lineH, maxLines = 3) {
  const chars = Array.from(String(text || ''));
  let line = '';
  let row = 0;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === '\n') {
      ctx.fillText(line, x, y + row * lineH);
      line = '';
      row++;
      if (row >= maxLines) return;
      continue;
    }
    const test = line + ch;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y + row * lineH);
      line = ch;
      row++;
      if (row >= maxLines) return;
    } else {
      line = test;
    }
  }
  if (line && row < maxLines) ctx.fillText(line, x, y + row * lineH);
}

const qrOverlayButtons = [
  { id: 'qr_refresh', x: 506 / SCREEN_W, y: 344 / SCREEN_H, w: 120 / SCREEN_W, h: 46 / SCREEN_H, label: '刷新二维码' },
  { id: 'qr_sync', x: 636 / SCREEN_W, y: 344 / SCREEN_H, w: 130 / SCREEN_W, h: 46 / SCREEN_H, label: '同步电视登录' },
  { id: 'qr_close', x: 506 / SCREEN_W, y: 404 / SCREEN_H, w: 260 / SCREEN_W, h: 44 / SCREEN_H, label: '关闭窗口' },
];

export function createVinylConsole({
  parent,
  materials,
  anisotropy = 4,
  turntableLocalPos = new THREE.Vector3(-8.92, .90, .93),
  turntableLabelMat = null,
  onCommand,
  onOpenSearch,
  onPickSong,
  onExit,
  onFlipSound,
}) {
  const { walnut, espresso, brass, cream, dark } = materials;

  // --- 1. Tilted 3D Hi-Fi Mini Touchscreen (south side of turntable, facing +X east) ---
  const screenGroup = new THREE.Group();
  screenGroup.position.set(-8.89, .80, 1.54);
  screenGroup.rotation.y = Math.PI / 2;
  parent.add(screenGroup);

  const standBase = new THREE.Mesh(new THREE.BoxGeometry(.44, .03, .22), espresso);
  standBase.position.set(0, .015, 0);
  screenGroup.add(standBase);

  const tiltPivot = new THREE.Group();
  tiltPivot.position.set(0, .155, -.01);
  tiltPivot.rotation.x = -.36;
  screenGroup.add(tiltPivot);

  const housing = new THREE.Mesh(new THREE.BoxGeometry(.505, .332, .062), espresso);
  housing.position.z = -.016;
  tiltPivot.add(housing);
  for (const sign of [-1, 1]) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(.016, .018, .024, 24), brass);
    knob.rotation.x = Math.PI / 2; knob.position.set(.232 * sign, -.105, .024); tiltPivot.add(knob);
    for (let i = 0; i < 9; i++) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(.022, .004, .003), brass);
      vent.position.set(.232 * sign, -.03 + i * .018, .017); tiltPivot.add(vent);
    }
  }
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(.426, .286, .012), brass);
  bezel.position.z = .015;
  tiltPivot.add(bezel);

  const canvas = document.createElement('canvas');
  canvas.width = SCREEN_W;
  canvas.height = SCREEN_H;
  const ctx = canvas.getContext('2d', { alpha: false });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.anisotropy = Math.max(1, anisotropy);

  const screenMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(.405, .27),
    new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })
  );
  screenMesh.position.z = .0225;
  tiltPivot.add(screenMesh);

  // --- 2. 3D Wooden Record & Cassette Crate (north side of turntable, facing +X east) ---
  const crateGroup = new THREE.Group();
  crateGroup.position.set(-8.86, .80, .40);
  crateGroup.rotation.y = Math.PI / 2;
  parent.add(crateGroup);

  const crateFloor = new THREE.Mesh(new THREE.BoxGeometry(.38, .02, .42), walnut);
  crateFloor.position.y = .01;
  crateGroup.add(crateFloor);
  for (const s of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(.024, .18, .42), walnut);
    side.position.set(s * .18, .10, 0);
    crateGroup.add(side);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(.38, .06, .02), espresso);
    rail.position.set(0, .06, s * .20);
    crateGroup.add(rail);
    const upperRail = new THREE.Mesh(new THREE.BoxGeometry(.38, .04, .02), brass);
    upperRail.position.set(0, .145, s * .20);
    crateGroup.add(upperRail);
  }

  const slotCount = 8;
  const slots = [];
  const crateMeshes = [];
  for (let i = 0; i < slotCount; i++) {
    const isCassette = i % 3 === 1;
    const pivot = new THREE.Group();
    const baseZ = -.145 + i * .042;
    pivot.position.set(0, .024, baseZ);
    crateGroup.add(pivot);

    const colorHex = SLEEVE_COLORS[i % SLEEVE_COLORS.length];
    const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: .58 });
    let hitMesh;
    if (isCassette) {
      const caseMesh = new THREE.Mesh(new THREE.BoxGeometry(.20, .13, .020), bodyMat);
      caseMesh.position.y = .065;
      const win = new THREE.Mesh(new THREE.BoxGeometry(.12, .04, .022), dark);
      win.position.set(0, .07, 0);
      const reelL = new THREE.Mesh(new THREE.CylinderGeometry(.014, .014, .024, 12), cream);
      reelL.rotation.x = Math.PI / 2;
      reelL.position.set(-.035, .07, 0);
      const reelR = new THREE.Mesh(new THREE.CylinderGeometry(.014, .014, .024, 12), cream);
      reelR.rotation.x = Math.PI / 2;
      reelR.position.set(.035, .07, 0);
      pivot.add(caseMesh, win, reelL, reelR);
      hitMesh = caseMesh;
    } else {
      const sleeve = new THREE.Mesh(new THREE.BoxGeometry(.26, .25, .014), bodyMat);
      sleeve.position.y = .125;
      const peekingDisc = new THREE.Mesh(
        new THREE.CylinderGeometry(.11, .11, .005, 22),
        new THREE.MeshStandardMaterial({ color: '#141518', roughness: .22, metalness: .35 })
      );
      peekingDisc.rotation.x = Math.PI / 2;
      peekingDisc.position.set(0, .20, 0);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(.21, .028, .016), cream);
      stripe.position.set(0, .18, 0);
      pivot.add(sleeve, peekingDisc, stripe);
      hitMesh = sleeve;
    }
    hitMesh.userData.crateSlot = i;
    crateMeshes.push(hitMesh);
    slots.push({ pivot, hitMesh, bodyMat, baseZ, colorHex, targetY: .024, curY: .024, targetRotX: 0, curRotX: 0 });
  }

  // --- 3. Parabolic Flying Vinyl Disc Transfer Mesh ---
  const flyingDisc = new THREE.Group();
  const fDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(.155, .155, .008, 28),
    new THREE.MeshStandardMaterial({ color: '#141518', roughness: .22, metalness: .35 })
  );
  const fLabelMat = new THREE.MeshStandardMaterial({ color: '#c46a4e', roughness: .6 });
  const fLabel = new THREE.Mesh(new THREE.CylinderGeometry(.048, .048, .010, 18), fLabelMat);
  flyingDisc.add(fDisc, fLabel);
  flyingDisc.visible = false;
  parent.add(flyingDisc);

  // --- Vector Icon Circular Hitboxes ---
  const circleControls = [
    { id: 'qr_login',   cx: 834, cy: 64,  r: 23 },
    { id: 'exit',       cx: 898, cy: 64,  r: 23 },
    { id: 'page_prev',  cx: 66,  cy: 571, r: 22 },
    { id: 'page_next',  cx: 230, cy: 571, r: 22 },
    { id: 'prev',       cx: 398, cy: 571, r: 26 },
    { id: 'play_pause', cx: 480, cy: 571, r: 34 },
    { id: 'next',       cx: 562, cy: 571, r: 26 },
    { id: 'vol_down',   cx: 698, cy: 571, r: 22 },
    { id: 'vol_up',     cx: 894, cy: 571, r: 22 },
  ];

  // Rect hitboxes (normalized [0..1] in screen coords)
  const rectButtons = [
    { id: 'search_box', x: 34 / SCREEN_W,  y: 122 / SCREEN_H, w: 798 / SCREEN_W, h: 58 / SCREEN_H },
    { id: 'search_go',  x: 844 / SCREEN_W, y: 122 / SCREEN_H, w: 82 / SCREEN_W,  h: 58 / SCREEN_H },
    { id: 'song_0', x: 34 / SCREEN_W, y: 198 / SCREEN_H, w: 892 / SCREEN_W, h: 56 / SCREEN_H },
    { id: 'song_1', x: 34 / SCREEN_W, y: 262 / SCREEN_H, w: 892 / SCREEN_W, h: 56 / SCREEN_H },
    { id: 'song_2', x: 34 / SCREEN_W, y: 326 / SCREEN_H, w: 892 / SCREEN_W, h: 56 / SCREEN_H },
    { id: 'song_3', x: 34 / SCREEN_W, y: 390 / SCREEN_H, w: 892 / SCREEN_W, h: 56 / SCREEN_H },
    { id: 'song_4', x: 34 / SCREEN_W, y: 454 / SCREEN_H, w: 892 / SCREEN_W, h: 56 / SCREEN_H },
  ];

  let songs = [];
  let page = 0;
  let queryText = '';
  let editing = false;
  let hoverId = null;
  let hoveredSlot = -1;
  let activeSlot = -1;
  let rummageTimer = 0;
  let rummageFlipCount = 0;
  let transfer = null;
  let lastDrawAt = 0;
  let vuPhase = 0;
  let dirty = true;
  let qrState = null;
  let account = { loggedIn: false, nickname: '', isVip: false };

  const totalPages = () => Math.max(1, Math.ceil(songs.length / PAGE_SIZE));
  const clampPage = () => { page = Math.max(0, Math.min(totalPages() - 1, page)); };

  function startRummage() {
    rummageTimer = 1.25;
    rummageFlipCount = 0;
    dirty = true;
  }

  function setSongs(list) {
    songs = Array.isArray(list) ? list : [];
    page = 0;
    activeSlot = -1;
    slots.forEach((s, i) => {
      s.targetY = i < songs.length ? .082 : .024;
    });
    dirty = true;
  }

  function setQueryText(text, isEditing = false) {
    queryText = String(text || '');
    editing = !!isEditing;
    dirty = true;
  }

  function playRecordAnim(slotIdx = 0, colorHex = null) {
    const idx = Math.max(0, Math.min(slots.length - 1, slotIdx % slots.length));
    activeSlot = slotIdx;
    const color = colorHex || slots[idx].colorHex;
    fLabelMat.color.set(color);
    const start = new THREE.Vector3();
    slots[idx].pivot.getWorldPosition(start);
    parent.worldToLocal(start);
    start.y += .18;
    flyingDisc.position.copy(start);
    flyingDisc.rotation.set(0, 0, Math.PI / 2);
    flyingDisc.visible = true;
    transfer = { start, end: turntableLocalPos.clone(), t: 0, colorHex: color };
    dirty = true;
  }

  function clearHover() {
    hoverId = null;
    hoveredSlot = -1;
    dirty = true;
  }

  function drawScreen(state = {}) {
    clampPage();
    const playing = !!state.playing;
    const vol = typeof state.volume === 'number' ? state.volume : 1;
    const trackName = state.trackName || (playing ? '正在播放' : '黑胶唱机 · 待机');
    const bg = ctx.createLinearGradient(0, 0, 0, SCREEN_H);
    bg.addColorStop(0, '#4a301c');
    bg.addColorStop(1, '#20130b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

    // Subtle brass frame inset
    ctx.strokeStyle = '#9c7844';
    ctx.lineWidth = 4;
    roundedRect(ctx, 12, 12, SCREEN_W - 24, SCREEN_H - 24, 18);
    ctx.stroke();

    // Header: status dot + track name + compact VU bars + QR/Exit circular icons
    ctx.fillStyle = playing ? '#ffce75' : '#c95c48';
    ctx.beginPath();
    ctx.arc(46, 54, 9, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f8e6c2';
    ctx.font = 'bold 28px Georgia, SimSun, serif';
    ctx.fillText(trackName.slice(0, 22), 68, 63, 455);

    ctx.fillStyle = '#b99f77';
    ctx.font = '17px system-ui';
    ctx.fillText(rummageTimer > 0 ? '正在翻找唱片箱里的磁带与黑胶…' : (state.statusText || '独立黑胶音源'), 68, 94, 455);

    // 14 animated amber VU meter bars
    for (let i = 0; i < 14; i++) {
      const x = 544 + i * 18;
      const lvl = playing
        ? Math.max(0.18, Math.abs(Math.sin(vuPhase * (2.6 + (i % 5) * 0.45) + i * 0.7)) * 0.92)
        : 0.10 + 0.04 * Math.sin(vuPhase + i);
      const bh = Math.round(lvl * 56);
      ctx.fillStyle = lvl > 0.72 ? '#efb255' : playing ? '#d89b4a' : '#574634';
      roundedRect(ctx, x, 94 - bh, 11, bh, 3);
      ctx.fill();
    }

    // Header circular QR & Exit icon buttons
    drawCircleBtn(ctx, 834, 64, 23, hoverId === 'qr_login' ? '#c89a50' : '#2e2116', hoverId === 'qr_login' ? '#f5cf8a' : '#8a6b42', 1.8);
    drawQrIcon(ctx, 834, 64, 9, hoverId === 'qr_login' ? '#1b120a' : '#f3e1c2');

    drawCircleBtn(ctx, 898, 64, 23, hoverId === 'exit' ? '#8c3329' : '#3a211b', hoverId === 'exit' ? '#f0867d' : '#7b493c', 1.8);
    drawCloseIcon(ctx, 898, 64, 7.5, '#f8e6c2');

    // Search bar pill + magnifying glass icon button
    roundedRect(ctx, 34, 122, 798, 58, 29);
    ctx.fillStyle = editing || hoverId === 'search_box' ? '#2c2219' : '#16110d';
    ctx.fill();
    ctx.strokeStyle = editing ? '#f0c46c' : hoverId === 'search_box' ? '#d4a356' : '#73583a';
    ctx.lineWidth = editing ? 3.5 : 2;
    ctx.stroke();
    ctx.font = '24px system-ui';
    ctx.fillStyle = queryText ? '#fff2d8' : '#8d785c';
    const cursorChar = editing && Math.floor(vuPhase * 2) % 2 === 0 ? '▌' : '';
    ctx.fillText((queryText || '点击输入歌名 / 歌手，翻箱找歌…') + cursorChar, 60, 159, 750);

    roundedRect(ctx, 844, 122, 82, 58, 29);
    ctx.fillStyle = hoverId === 'search_go' ? '#e5b96b' : '#c89a50';
    ctx.fill();
    drawSearchIcon(ctx, 885, 151, 13, '#1f150c');

    // Song result rows (paginated)
    const startIdx = page * PAGE_SIZE;
    if (!songs.length) {
      roundedRect(ctx, 34, 198, SCREEN_W - 68, 310, 14);
      ctx.fillStyle = '#19130e';
      ctx.fill();
      ctx.strokeStyle = '#3f3023';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#cbb38d';
      ctx.font = '25px system-ui';
      ctx.fillText(rummageTimer > 0 ? '正在翻找唱片箱…' : '点击上方搜索框，翻找唱片箱里的黑胶与磁带', SCREEN_W / 2, 342);
      ctx.fillStyle = '#8b775b';
      ctx.font = '19px system-ui';
      ctx.fillText('也可直接点击右侧木箱里的唱片，或拿着 3D 磁带/黑胶点唱机播放', SCREEN_W / 2, 386);
      ctx.textAlign = 'left';
    } else {
      for (let i = 0; i < PAGE_SIZE; i++) {
        const idx = startIdx + i;
        const b = rectButtons[2 + i];
        const song = songs[idx];
        const isHov = hoverId === b.id || hoveredSlot === (idx % slots.length && i);
        const isAct = state.activeSongId ? state.activeSongId === song?.id : activeSlot === idx;
        roundedRect(ctx, b.x * SCREEN_W, b.y * SCREEN_H, b.w * SCREEN_W, b.h * SCREEN_H, 10);
        ctx.fillStyle = isAct ? '#49351e' : (song && isHov) ? '#382a1d' : '#1b140f';
        ctx.fill();
        ctx.strokeStyle = isAct ? '#f0c46c' : (song && isHov) ? '#c99b52' : '#3a2c20';
        ctx.lineWidth = isAct || (song && isHov) ? 2.5 : 1.5;
        ctx.stroke();
        if (!song) continue;
        ctx.fillStyle = slots[idx % slots.length].colorHex;
        roundedRect(ctx, b.x * SCREEN_W + 14, b.y * SCREEN_H + 11, 14, b.h * SCREEN_H - 22, 5);
        ctx.fill();
        ctx.fillStyle = isAct ? '#ffe09a' : '#f7e7c8';
        ctx.font = 'bold 22px system-ui';
        ctx.fillText(`${idx + 1}. ${song.name}`.slice(0, 28), b.x * SCREEN_W + 42, b.y * SCREEN_H + 36, 540);
        ctx.fillStyle = '#b99f77';
        ctx.font = '18px system-ui';
        ctx.fillText([song.artist, song.album].filter(Boolean).join(' · ').slice(0, 18), b.x * SCREEN_W + 594, b.y * SCREEN_H + 35, 210);
        const isVip = song.playable === false;
        const badgeX = (b.x + b.w) * SCREEN_W - 64;
        const badgeY = b.y * SCREEN_H + 13;
        roundedRect(ctx, badgeX, badgeY, 52, b.h * SCREEN_H - 26, 7);
        ctx.fillStyle = isVip ? '#2e221b' : '#1e3529';
        ctx.fill();
        ctx.fillStyle = isVip ? '#8f6f57' : '#62d896';
        ctx.font = 'bold 15px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(isVip ? 'VIP' : '直连', badgeX + 26, badgeY + 20);
        ctx.textAlign = 'left';
      }
    }

    // Bottom Vintage Brass Dock: Pagination | Transport | Volume Bar
    roundedRect(ctx, 28, 524, SCREEN_W - 56, 92, 22);
    ctx.fillStyle = 'rgba(20, 13, 8, 0.90)';
    ctx.fill();
    ctx.strokeStyle = '#684e31';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Left: Pagination ‹  1 / N  ›
    const tp = totalPages();
    const canPrev = page > 0;
    const canNext = page < tp - 1;
    drawCircleBtn(ctx, 66, 571, 22,
      canPrev ? (hoverId === 'page_prev' ? '#c89a50' : '#2d2117') : '#1c140e',
      canPrev ? '#9c7844' : '#3d2f21', 1.8);
    drawChevron(ctx, 66, 571, 7.5, -1, canPrev ? (hoverId === 'page_prev' ? '#1b120a' : '#f3e1c2') : '#5d4a36');

    roundedRect(ctx, 98, 551, 100, 40, 20);
    ctx.fillStyle = '#221810';
    ctx.fill();
    ctx.fillStyle = '#e5cfa8';
    ctx.font = 'bold 18px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(`${page + 1} / ${tp}`, 148, 577);

    drawCircleBtn(ctx, 230, 571, 22,
      canNext ? (hoverId === 'page_next' ? '#c89a50' : '#2d2117') : '#1c140e',
      canNext ? '#9c7844' : '#3d2f21', 1.8);
    drawChevron(ctx, 230, 571, 7.5, 1, canNext ? (hoverId === 'page_next' ? '#1b120a' : '#f3e1c2') : '#5d4a36');

    // Center: Circular Vector Transport
    drawCircleBtn(ctx, 398, 571, 26, hoverId === 'prev' ? '#c89a50' : '#2a1f15', '#8a6b42', 2);
    drawPrevIcon(ctx, 398, 571, 11.5, hoverId === 'prev' ? '#1b120a' : '#f3e1c2');

    drawCircleBtn(ctx, 480, 571, 34, hoverId === 'play_pause' ? '#f0c574' : '#c89a50', '#ffe09a', 2);
    drawPlayPauseIcon(ctx, 480, 571, 15, playing, '#1f150c');

    drawCircleBtn(ctx, 562, 571, 26, hoverId === 'next' ? '#c89a50' : '#2a1f15', '#8a6b42', 2);
    drawNextIcon(ctx, 562, 571, 11.5, hoverId === 'next' ? '#1b120a' : '#f3e1c2');

    // Right: Vector Volume Icons + Brass Bar
    drawCircleBtn(ctx, 698, 571, 22, hoverId === 'vol_down' ? '#c89a50' : '#2a1f15', '#8a6b42', 1.8);
    drawSpeakerIcon(ctx, 698, 571, 10, false, hoverId === 'vol_down' ? '#1b120a' : '#f3e1c2');

    const barX = 730, barY = 566, barW = 132, barH = 10;
    roundedRect(ctx, barX, barY, barW, barH, 5);
    ctx.fillStyle = '#332519';
    ctx.fill();
    roundedRect(ctx, barX, barY, Math.max(10, Math.round(barW * Math.max(0, Math.min(1, vol)))), barH, 5);
    ctx.fillStyle = '#d4a356';
    ctx.fill();

    drawCircleBtn(ctx, 894, 571, 22, hoverId === 'vol_up' ? '#c89a50' : '#2a1f15', '#8a6b42', 1.8);
    drawSpeakerIcon(ctx, 894, 571, 10, true, hoverId === 'vol_up' ? '#1b120a' : '#f3e1c2');
    ctx.textAlign = 'left';

    if (qrState) {
      roundedRect(ctx, 164, 118, 632, 372, 18);
      ctx.fillStyle = 'rgba(24, 17, 11, 0.97)';
      ctx.fill();
      ctx.strokeStyle = '#d4a356';
      ctx.lineWidth = 3;
      ctx.stroke();
      if (qrState.url) {
        drawQR(ctx, qrState.url, 198, 166, 276);
      } else {
        roundedRect(ctx, 198, 166, 276, 276, 14);
        ctx.fillStyle = '#2d2118';
        ctx.fill();
        ctx.strokeStyle = '#7e623f';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#cbb38d';
        ctx.font = '20px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(qrState.message?.includes('正在') ? '正在获取二维码…' : '暂未生成二维码', 336, 310, 240);
        ctx.textAlign = 'left';
      }
      ctx.fillStyle = '#f8e6c2';
      ctx.font = 'bold 28px system-ui';
      ctx.fillText('手机网易云扫码登录', 506, 206);
      ctx.fillStyle = '#cbb38d';
      ctx.font = '19px system-ui';
      wrapText(ctx, qrState.message || '登录后可完整播放 VIP 歌曲', 506, 246, 264, 26, 3);
      for (const b of qrOverlayButtons) {
        const isHov = hoverId === b.id;
        roundedRect(ctx, b.x * SCREEN_W, b.y * SCREEN_H, b.w * SCREEN_W, b.h * SCREEN_H, 9);
        ctx.fillStyle = b.id === 'qr_refresh'
          ? (isHov ? '#e0a951' : '#b88235')
          : b.id === 'qr_sync'
            ? (isHov ? '#4e3c28' : '#33261a')
            : (isHov ? '#5c3128' : '#3b211c');
        ctx.fill();
        ctx.strokeStyle = isHov ? '#f5cf8a' : '#7e623f';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.fillStyle = b.id === 'qr_refresh' && isHov ? '#1b120a' : '#f7e7c8';
        ctx.font = 'bold 17px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(b.label, (b.x + b.w / 2) * SCREEN_W, b.y * SCREEN_H + 29);
      }
      ctx.textAlign = 'left';
    }
    texture.needsUpdate = true;
  }

  function findScreenHit(uv) {
    const px = uv.x * SCREEN_W;
    const py = (1 - uv.y) * SCREEN_H;
    const u = uv.x, v = 1 - uv.y;
    if (qrState) {
      const qhit = qrOverlayButtons.find(b => u >= b.x && u <= b.x + b.w && v >= b.y && v <= b.y + b.h);
      if (qhit) return qhit.id;
      for (const c of circleControls) if ((c.id === 'qr_login' || c.id === 'exit') && Math.hypot(px - c.cx, py - c.cy) <= c.r + 3) return c.id;
      return null;
    }
    for (const c of circleControls) if (Math.hypot(px - c.cx, py - c.cy) <= c.r + 3) return c.id;
    const rhit = rectButtons.find(b => u >= b.x && u <= b.x + b.w && v >= b.y && v <= b.y + b.h);
    return rhit?.id || null;
  }

  function handlePointer(raycaster, type, deltaY = 0) {
    const screenHits = raycaster.intersectObject(screenMesh, false);
    if (screenHits.length && screenHits[0].uv) {
      hoveredSlot = -1;
      if (type === 'wheel') {
        if (!qrState && totalPages() > 1) {
          page = Math.max(0, Math.min(totalPages() - 1, page + (deltaY > 0 ? 1 : -1)));
          dirty = true;
        }
        return true;
      }
      const nextId = findScreenHit(screenHits[0].uv);
      if (type === 'move') {
        if (nextId !== hoverId) { hoverId = nextId; dirty = true; }
        return true;
      }
      if (type === 'click' && nextId) {
        if (nextId === 'search_box') onOpenSearch?.();
        else if (nextId === 'search_go') onOpenSearch?.(true);
        else if (nextId === 'exit') onExit?.();
        else if (nextId === 'page_prev') { if (page > 0) { page--; dirty = true; } }
        else if (nextId === 'page_next') { if (page < totalPages() - 1) { page++; dirty = true; } }
        else if (nextId.startsWith('song_')) {
          const globalIdx = page * PAGE_SIZE + Number(nextId.slice(5));
          if (songs[globalIdx]) onPickSong?.(globalIdx);
        } else {
          onCommand?.(nextId);
          dirty = true;
        }
        return true;
      }
      return true;
    }

    const crateHits = raycaster.intersectObjects(crateMeshes, false);
    if (crateHits.length) {
      hoverId = null;
      const idx = crateHits[0].object.userData.crateSlot;
      if (type === 'move') {
        if (idx !== hoveredSlot) { hoveredSlot = idx; dirty = true; }
        return true;
      }
      if (type === 'click') {
        const globalIdx = page * PAGE_SIZE + idx;
        if (songs[globalIdx]) onPickSong?.(globalIdx);
        else if (songs[idx]) onPickSong?.(idx);
        else {
          startRummage();
          onOpenSearch?.();
        }
        return true;
      }
      return true;
    }

    if (type === 'move' && (hoverId !== null || hoveredSlot !== -1)) {
      hoverId = null;
      hoveredSlot = -1;
      dirty = true;
    }
    return false;
  }

  function update(dt, now, state = {}) {
    vuPhase += dt * (state.playing ? 2.4 : 1.0);

    if (rummageTimer > 0) {
      rummageTimer = Math.max(0, rummageTimer - dt);
      const progress = 1 - rummageTimer / 1.25;
      const expectedFlips = Math.floor(progress * 5);
      if (expectedFlips > rummageFlipCount) {
        rummageFlipCount = expectedFlips;
        onFlipSound?.();
      }
      slots.forEach((s, i) => {
        const wave = Math.sin(progress * Math.PI * 3.5 - i * 0.65);
        s.targetRotX = wave * 0.28;
        s.targetY = .024 + Math.max(0, wave) * 0.068;
      });
      if (rummageTimer === 0) {
        slots.forEach((s, i) => {
          s.targetRotX = 0;
          s.targetY = i < songs.length ? .082 : .024;
        });
      }
      dirty = true;
    } else {
      slots.forEach((s, i) => {
        const hoverBoost = hoveredSlot === i ? .045 : 0;
        const activeBoost = activeSlot === i ? .02 : 0;
        s.targetY = (i < songs.length ? .082 : .024) + hoverBoost + activeBoost;
        s.targetRotX = hoveredSlot === i ? .18 : 0;
      });
    }

    for (const s of slots) {
      s.curY = THREE.MathUtils.damp(s.curY, s.targetY, 12, dt);
      s.curRotX = THREE.MathUtils.damp(s.curRotX, s.targetRotX, 12, dt);
      s.pivot.position.y = s.curY;
      s.pivot.rotation.x = s.curRotX;
    }

    if (transfer) {
      transfer.t = Math.min(1, transfer.t + dt / 0.62);
      const u = transfer.t * transfer.t * (3 - 2 * transfer.t);
      flyingDisc.position.lerpVectors(transfer.start, transfer.end, u);
      flyingDisc.position.y += Math.sin(Math.PI * transfer.t) * 0.28;
      flyingDisc.rotation.z = THREE.MathUtils.lerp(Math.PI / 2, 0, u);
      flyingDisc.rotation.y += dt * 7;
      if (transfer.t >= 1) {
        if (turntableLabelMat) turntableLabelMat.color.set(transfer.colorHex);
        flyingDisc.visible = false;
        transfer = null;
      }
    }

    const needsAnim = state.playing || editing || rummageTimer > 0;
    if (dirty || (needsAnim && now - lastDrawAt > 70)) {
      dirty = false;
      lastDrawAt = now;
      drawScreen(state);
    }
  }

  return {
    screenMesh,
    crateMeshes,
    interactiveMeshes: [standBase, housing, bezel, screenMesh, crateFloor, ...crateMeshes],
    buttons: rectButtons,
    slots,
    handlePointer,
    update,
    startRummage,
    setSongs,
    setQueryText,
    setAccount(acc) { account = acc || account; dirty = true; },
    setQrState(st) { qrState = st; dirty = true; },
    showLogin() { dirty = true; },
    playRecordAnim,
    clearHover,
    getPageInfo() { return { page, totalPages: totalPages(), totalSongs: songs.length }; },
  };
}
