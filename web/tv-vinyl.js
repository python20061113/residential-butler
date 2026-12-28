import * as THREE from './vendor/three.module.js';

const TV_WIDTH = 1280;
const TV_HEIGHT = 720;
const STANDBY_W = 640;
const STANDBY_H = 360;
const HOME_URL = (typeof location !== 'undefined' ? location.origin : 'http://127.0.0.1:4323') + '/tv-home.html';
const VIS_CHECK_INTERVAL_MS = 250;
const HIDE_DEBOUNCE_MS = 650;

export function createTvSystem({ notify, sound, anisotropy = 4 }) {
  const tvs = new Map();
  let lastMoveAt = 0;
  let lastVisCheckAt = 0;
  const _tvPos = new THREE.Vector3();
  const _tvNormal = new THREE.Vector3();
  const _camFwd = new THREE.Vector3();
  const _toTv = new THREE.Vector3();
  const _ray = new THREE.Raycaster();
  const _occluders = [];

  function makeTvState(tvId) {
    const standbyCanvas = document.createElement('canvas');
    standbyCanvas.width = STANDBY_W;
    standbyCanvas.height = STANDBY_H;
    const ctx = standbyCanvas.getContext('2d', { alpha: false });
    const standbyTexture = new THREE.CanvasTexture(standbyCanvas);
    standbyTexture.colorSpace = THREE.SRGBColorSpace;
    standbyTexture.minFilter = THREE.LinearFilter;
    standbyTexture.magFilter = THREE.LinearFilter;
    standbyTexture.generateMipmaps = false;

    const browserTexture = new THREE.Texture();
    browserTexture.colorSpace = THREE.SRGBColorSpace;
    browserTexture.minFilter = THREE.LinearFilter;
    browserTexture.magFilter = THREE.LinearFilter;
    browserTexture.generateMipmaps = false;
    browserTexture.flipY = false;
    browserTexture.anisotropy = Math.max(1, anisotropy);

    const video = document.createElement('video');
    video.playsInline = true;
    video.preload = 'auto';
    video.crossOrigin = 'anonymous';
    video.volume = 1.0;
    const videoTexture = new THREE.VideoTexture(video);
    videoTexture.colorSpace = THREE.SRGBColorSpace;
    videoTexture.minFilter = THREE.LinearFilter;
    videoTexture.magFilter = THREE.LinearFilter;
    videoTexture.generateMipmaps = false;

    const state = {
      id: tvId,
      standbyCanvas,
      ctx,
      standbyTexture,
      browserTexture,
      videoTexture,
      screenMat: null,
      cursorMesh: null,
      screenW: 2.02,
      screenH: 1.136,
      video,
      screenMesh: null,
      glowLight: null,
      ledMat: null,
      powered: false,
      mode: 'browser', // 'browser' | 'video'
      url: HOME_URL,
      videoName: '',
      error: '',
      hasImgFrame: false,
      lastBmpW: 0,
      lastBmpH: 0,
      streamAbort: null,
      activeBitmap: null,
      prevBitmap: null,
      cursor: { x: 0, y: 0, visible: false },
      inputQueue: [],
      sendingInput: false,
      lastTier: '',
      pendingHideAt: 0,
    };
    drawStandby(state);
    return state;
  }

  function showStandbyTexture(tv) {
    if (tv.screenMat && tv.screenMat.map !== tv.standbyTexture) {
      tv.screenMat.map = tv.standbyTexture;
      tv.screenMat.needsUpdate = true;
    }
  }

  function drawStandby(tv, subtitle = '拿起遥控器按 E 操作电视') {
    const { ctx, standbyTexture } = tv;
    const g = ctx.createLinearGradient(0, 0, STANDBY_W, STANDBY_H);
    g.addColorStop(0, '#0a0e13');
    g.addColorStop(1, '#1a1510');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, STANDBY_W, STANDBY_H);
    ctx.fillStyle = '#e2be79';
    ctx.font = 'bold 28px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(tv.powered ? '正在连接内置浏览器…' : '待机中', STANDBY_W / 2, STANDBY_H / 2 - 10);
    ctx.fillStyle = '#a89a84';
    ctx.font = '15px system-ui';
    ctx.fillText(tv.error || subtitle, STANDBY_W / 2, STANDBY_H / 2 + 22);
    ctx.textAlign = 'left';
    standbyTexture.needsUpdate = true;
    if (tv.mode !== 'video' && !tv.hasImgFrame) showStandbyTexture(tv);
  }

  function applyBrowserBitmap(tv, bitmap) {
    if (tv.prevBitmap) {
      try { tv.prevBitmap.close(); } catch {}
    }
    tv.prevBitmap = tv.activeBitmap;
    tv.activeBitmap = bitmap;
    if (tv.lastBmpW && (bitmap.width !== tv.lastBmpW || bitmap.height !== tv.lastBmpH)) {
      tv.browserTexture.dispose();
    }
    tv.lastBmpW = bitmap.width;
    tv.lastBmpH = bitmap.height;
    tv.browserTexture.image = bitmap;
    tv.browserTexture.needsUpdate = true;
    tv.hasImgFrame = true;
    if (tv.screenMat && tv.screenMat.map !== tv.browserTexture) {
      tv.screenMat.map = tv.browserTexture;
      tv.screenMat.needsUpdate = true;
    }
  }

  function closeBitmaps(tv) {
    if (tv.prevBitmap) { try { tv.prevBitmap.close(); } catch {} tv.prevBitmap = null; }
    if (tv.activeBitmap) { try { tv.activeBitmap.close(); } catch {} tv.activeBitmap = null; }
    tv.browserTexture.image = null;
  }

  function getTv(tvId) {
    const id = tvId === 'utility' ? 'utility' : 'living';
    if (!tvs.has(id)) tvs.set(id, makeTvState(id));
    return tvs.get(id);
  }

  function syncGlow(tv) {
    if (tv.glowLight) {
      tv.glowLight.visible = tv.powered;
      tv.glowLight.intensity = tv.powered ? 1.15 : 0;
    }
    if (tv.ledMat) {
      tv.ledMat.color.set(tv.powered ? '#5ef29d' : '#c04438');
      tv.ledMat.emissive.set(tv.powered ? '#3bd17c' : '#581912');
      tv.ledMat.emissiveIntensity = tv.powered ? 1.8 : 0.7;
    }
  }

  function stopFrameStream(tv) {
    tv.worker?.terminate();
    tv.worker=null;
    tv.pendingBitmap?.close();
    tv.pendingBitmap=null;
    if (tv.mode !== 'video') showStandbyTexture(tv);
    closeBitmaps(tv);
  }

  function startFrameStream(tv) {
    stopFrameStream(tv);
    const worker=new Worker(new URL('./tv-worker.js',import.meta.url));
    tv.worker=worker;
    worker.onmessage=({data:bitmap})=>{
      if(tv.worker!==worker||!tv.powered||tv.mode!=='browser'){bitmap.close();return}
      tv.pendingBitmap?.close();
      tv.pendingBitmap=bitmap;
      // Let the decoder work during rendering. Only the most recent frame
      // is uploaded, even if presentation briefly falls behind.
      worker.postMessage('ready');
    };
    worker.postMessage(tv.id);
  }

  function attachScreen(tvId, screenMesh, glowLight, ledMat) {
    const tv = getTv(tvId);
    tv.screenMesh = screenMesh;
    tv.glowLight = glowLight;
    tv.ledMat = ledMat;
    tv.screenW = screenMesh.geometry?.parameters?.width || 2.02;
    tv.screenH = screenMesh.geometry?.parameters?.height || 1.136;
    tv.screenMat = new THREE.MeshBasicMaterial({ map: tv.standbyTexture, toneMapped: false });
    screenMesh.material = tv.screenMat;

    const cursorGroup = new THREE.Group();
    cursorGroup.visible = false;
    cursorGroup.renderOrder = 5;
    const outer = new THREE.Mesh(
      new THREE.CircleGeometry(0.015, 16),
      new THREE.MeshBasicMaterial({ color: '#1e160e', depthTest: false, toneMapped: false })
    );
    const inner = new THREE.Mesh(
      new THREE.CircleGeometry(0.011, 16),
      new THREE.MeshBasicMaterial({ color: '#fff0c8', depthTest: false, toneMapped: false })
    );
    inner.position.z = 0.0005;
    cursorGroup.add(outer, inner);
    cursorGroup.position.set(0, 0, 0.004);
    screenMesh.add(cursorGroup);
    tv.cursorMesh = cursorGroup;

    syncGlow(tv);
    const _screenPos = new THREE.Vector3();
    const getScreenPos = () => {
      screenMesh.updateWorldMatrix(true, false);
      return screenMesh.getWorldPosition(_screenPos);
    };
    sound?.attachMediaElement?.('tv:' + tv.id, tv.video, {
      getPos: getScreenPos,
      maxDistance: 24,
      refDistance: 3.5,
      baseGain: 1.0,
    });
    sound?.registerRemoteSource?.('tv-web:' + tv.id, {
      getPos: getScreenPos,
      maxDistance: 24,
      isActive: () => tv.powered && tv.mode === 'browser',
      onGain: (gain, path) => {
        void fetch('/api/tv/audio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tv: tv.id,
            gain,
            pan: path?.pan ?? 0,
            cutoff: path?.cutoff ?? 20000,
          }),
        }).catch(() => {});
      },
    });
    // A page reload should rejoin an existing display without navigating it.
    fetch('/api/tv/state?tv='+tv.id,{cache:'no-store'}).then(r=>r.json()).then(state=>{
      if(!state.powered||tv.powered||tv.sessionStarted||tv.screenMesh!==screenMesh||tv.mode!=='browser')return;
      tv.powered=tv.sessionStarted=true;
      tv.url=state.url;
      tv.lastTier='';
      syncGlow(tv);
      startFrameStream(tv);
    }).catch(()=>{});
    return tv;
  }

  function getScreenMesh(tvId) {
    return getTv(tvId).screenMesh;
  }

  function isPowered(tvId) {
    return getTv(tvId).powered;
  }

  function getMode(tvId) {
    return getTv(tvId).mode;
  }

  function setCursorVisible(tvId, visible) {
    const tv = getTv(tvId);
    if (tv.cursor.visible === visible) return;
    tv.cursor.visible = visible;
    if (tv.cursorMesh) tv.cursorMesh.visible = visible && tv.powered && tv.mode === 'browser';
  }

  async function power(tvId, on, initialUrl) {
    const tv = getTv(tvId);
    if (!on) {
      tv.powered = false;
      tv.error = '';
      tv.hasImgFrame = false;
      tv.cursor.visible = false;
      tv.lastTier = '';
      tv.pendingHideAt = 0;
      if (tv.cursorMesh) tv.cursorMesh.visible = false;
      stopFrameStream(tv);
      tv.video.pause();
      tv.video.removeAttribute('src');
      tv.video.load();
      showStandbyTexture(tv);
      drawStandby(tv);
      syncGlow(tv);
      void fetch('/api/tv/power', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tv: tv.id, on: false }),
      }).catch(() => {});
      return tv;
    }
    tv.powered = true;
    tv.mode = 'browser';
    tv.error = '';
    tv.hasImgFrame = false;
    tv.lastTier = 'focus';
    tv.pendingHideAt = 0;
    tv.video.pause();
    showStandbyTexture(tv);
    drawStandby(tv, '正在启动高清内置浏览器…');
    syncGlow(tv);
    startFrameStream(tv);
    try {
      const res = await fetch('/api/tv/power', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tv: tv.id, on: true, url: initialUrl || (tv.sessionStarted?'':HOME_URL) }),
      });
      const data = await res.json();
      if (data.url) tv.url = data.url;
      if (data.error) tv.error = data.error;
      else tv.sessionStarted=true;
    } catch {
      tv.error = '无法连接后台浏览器服务';
    }
    return tv;
  }

  async function navigate(tvId, rawUrl) {
    const tv = getTv(tvId);
    if (!tv.powered || tv.mode !== 'browser') {
      await power(tvId, true, rawUrl);
      return;
    }
    try {
      const res = await fetch('/api/tv/navigate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tv: tv.id, url: rawUrl }),
      });
      const data = await res.json();
      if (data.url) tv.url = data.url;
    } catch {
      notify?.('电视浏览器跳转失败。');
    }
  }

  function playLocalVideo(tvId, item) {
    if (!item?.id) return;
    sound?.unlock?.();
    const tv = getTv(tvId);
    tv.powered = true;
    tv.mode = 'video';
    tv.error = '';
    tv.videoName = item.name || '本地视频';
    stopFrameStream(tv);
    tv.video.src = '/api/media?id=' + encodeURIComponent(item.id);
    tv.video.currentTime = 0;
    if (tv.cursorMesh) tv.cursorMesh.visible = false;
    if (tv.screenMat) {
      tv.screenMat.map = tv.videoTexture;
      tv.screenMat.needsUpdate = true;
    }
    syncGlow(tv);
    void tv.video.play().catch(() => {
      notify?.('该视频格式可能不受浏览器原生解码支持，可尝试 MP4/WebM。');
    });
  }

  async function flushInputQueue(tv) {
    if (tv.sendingInput) return;
    tv.sendingInput = true;
    try {
      while (tv.inputQueue.length) {
        const payload = tv.inputQueue.shift();
        await fetch('/api/tv/input', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tv: tv.id, ...payload }),
        }).catch(() => {});
      }
    } finally {
      tv.sendingInput = false;
    }
  }

  let lastSentMove = { tvId: '', x: -10, y: -10 };
  function sendInput(tvId, payload) {
    const tv = getTv(tvId);
    if (!tv.powered || tv.mode !== 'browser') return;
    // Drop queued moves so clicks/wheel/keys execute immediately with zero backlog
    tv.inputQueue = tv.inputQueue.filter(p => p.type !== 'move');
    tv.inputQueue.push(payload);
    void flushInputQueue(tv);
  }

  function handleScreenPointer(tvId, uv, type, extra = {}) {
    const tv = getTv(tvId);
    if (!tv.powered || !uv) return;
    if (tv.mode === 'video') {
      if (type === 'up') {
        if (tv.video.paused) void tv.video.play().catch(() => {});
        else tv.video.pause();
      } else if (type === 'wheel' && Number.isFinite(tv.video.duration) && tv.video.duration > 0) {
        tv.video.currentTime = Math.max(0, Math.min(tv.video.duration, tv.video.currentTime + (extra.deltaY > 0 ? 5 : -5)));
      }
      return;
    }
    const x = Math.round(THREE.MathUtils.clamp(uv.x, 0, 1) * (TV_WIDTH - 1));
    const y = Math.round(THREE.MathUtils.clamp(1 - uv.y, 0, 1) * (TV_HEIGHT - 1));
    if (type === 'move' && tv.cursor.visible && x === tv.cursor.x && y === tv.cursor.y) return;
    tv.cursor.x = x;
    tv.cursor.y = y;
    tv.cursor.visible = true;
    if (tv.cursorMesh) {
      tv.cursorMesh.position.set((uv.x - 0.5) * tv.screenW, (uv.y - 0.5) * tv.screenH, 0.004);
      tv.cursorMesh.visible = true;
    }
    if (type === 'move') {
      const now = performance.now();
      if (now - lastMoveAt < 75) return;
      if (lastSentMove.tvId === tv.id && Math.hypot(x - lastSentMove.x, y - lastSentMove.y) < 4) return;
      lastMoveAt = now;
      lastSentMove = { tvId: tv.id, x, y };
    }
    sendInput(tvId, { type, x, y, ...extra });
  }

  function handleKey(tvId, event) {
    const tv = getTv(tvId);
    if (!tv.powered) return;
    if (tv.mode === 'video') {
      if (event.code === 'ArrowRight') { tv.video.currentTime = Math.min(tv.video.duration || 0, tv.video.currentTime + 5); event.preventDefault(); }
      else if (event.code === 'ArrowLeft') { tv.video.currentTime = Math.max(0, tv.video.currentTime - 5); event.preventDefault(); }
      else if (event.code === 'KeyP' || event.code === 'KeyK') {
        if (tv.video.paused) void tv.video.play().catch(() => {});
        else tv.video.pause();
        event.preventDefault();
      }
      return;
    }
    const special = ['Backspace', 'Enter', 'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Delete'];
    if (special.includes(event.key)) {
      event.preventDefault();
      sendInput(tvId, { type: 'key', key: event.key, code: event.code });
    } else if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.length === 1) {
      event.preventDefault();
      sendInput(tvId, { type: 'text', text: event.key });
    }
  }

  function computeDesiredTier(tv, camera, seatedTvId, walls, doors) {
    if (seatedTvId === tv.id) return 'focus';
    if (!camera || !tv.screenMesh) return 'focus';
    tv.screenMesh.updateWorldMatrix(true, false);
    tv.screenMesh.getWorldPosition(_tvPos);
    tv.screenMesh.getWorldDirection(_tvNormal);
    camera.getWorldDirection(_camFwd);
    _toTv.subVectors(_tvPos, camera.position);
    const dist = _toTv.length();
    if (dist > 15.5) return 'hidden';
    if (dist > 0.05) {
      _toTv.multiplyScalar(1 / dist);
      if (_camFwd.dot(_toTv) < 0.2) return 'hidden';
      if (_tvNormal.dot(_toTv) > 0.15) return 'hidden';
      _occluders.length = 0;
      if (walls?.length) for (let i = 0; i < walls.length; i++) _occluders.push(walls[i]);
      if (doors?.length) {
        for (let i = 0; i < doors.length; i++) {
          const d = doors[i];
          if (d && !d.open && d.doorPanel) _occluders.push(d.doorPanel);
        }
      }
      if (_occluders.length) {
        _ray.set(camera.position, _toTv);
        _ray.near = 0.08;
        _ray.far = Math.max(0.08, dist - 0.18);
        const hits = _ray.intersectObjects(_occluders, false);
        for (let i = 0; i < hits.length; i++) {
          if (hits[i].distance > 0.08 && hits[i].distance < dist - 0.18) return 'hidden';
        }
      }
    }
    return 'focus';
  }

  function sendQuality(tv, tier) {
    tv.lastTier = tier;
    tv.worker?.postMessage({hidden:tier==='hidden'});
    tv.pendingHideAt = 0;
    void fetch('/api/tv/quality', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tv: tv.id, tier }),
    }).then(res=>{if(!res.ok&&tv.lastTier===tier)tv.lastTier=null})
      .catch(()=>{if(tv.lastTier===tier)tv.lastTier=null});
  }

  // Adaptive visibility-driven screencast throttling (VideoTexture handles local video natively).
  function tick(now = performance.now(), camera = null, seatedTvId = null, walls = null, doors = null) {
    for(const tv of tvs.values()){
      if(!tv.pendingBitmap)continue;
      const bitmap=tv.pendingBitmap;
      tv.pendingBitmap=null;
      applyBrowserBitmap(tv,bitmap);
    }
    if (!camera || now - lastVisCheckAt < VIS_CHECK_INTERVAL_MS) return;
    lastVisCheckAt = now;
    const browserTvs = [...tvs.values()].filter(tv => tv.powered && tv.mode === 'browser' && tv.screenMesh);
    for (const tv of browserTvs) {
      const visibleTier = computeDesiredTier(tv, camera, seatedTvId, walls, doors);
      // Keep both live streams warm when two sets are running. An obstructed
      // screen can use the low-bandwidth preset without losing its picture.
      const desired = browserTvs.length > 1 && visibleTier === 'hidden' ? 'far' : visibleTier;
      if (desired === tv.lastTier) {
        tv.pendingHideAt = 0;
        continue;
      }
      if (desired === 'hidden') {
        if (!tv.pendingHideAt) {
          tv.pendingHideAt = now;
          continue;
        }
        if (now - tv.pendingHideAt < HIDE_DEBOUNCE_MS) continue;
      }
      sendQuality(tv, desired);
    }
  }

  async function butlerControl(act = {}) {
    const tvId = act.tv === 'utility' ? 'utility' : 'living';
    if (act.power === false) {
      await power(tvId, false);
      return;
    }
    if(act.videoItem)throw new Error("请先装入胶卷");
    if (act.url) {
      await navigate(tvId, act.url);
      return;
    }
    await power(tvId, true);
    return;
  }

  async function butlerInteract(act = {}) {
    const tvId = act.tv === 'utility' ? 'utility' : 'living';
    const tv = getTv(tvId);
    if (!tv.powered) await power(tvId, true);
    const cmd = act.cmd;
    if (cmd === 'scroll_down') sendInput(tvId, { type: 'wheel', x: TV_WIDTH / 2, y: TV_HEIGHT / 2, deltaY: 640 });
    else if (cmd === 'scroll_up') sendInput(tvId, { type: 'wheel', x: TV_WIDTH / 2, y: TV_HEIGHT / 2, deltaY: -640 });
    else if(['back','forward','reload','click_first','click_result','play','pause','volume_up','volume_down','mute','unmute','seek_forward','seek_back','fullscreen'].includes(cmd)){
      for(let i=0;i<6;i++){
        const r=await fetch('/api/tv/input',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tv:tvId,type:cmd,query:act.query})}).then(r=>r.json());
        if(r.ok)return;
        await new Promise(resolve=>setTimeout(resolve,450));
      }
      throw new Error('未找到可用控件或媒体');
    }
  }

  function sendNav(tvId, cmd) {
    if (['back', 'forward', 'reload'].includes(cmd)) sendInput(tvId, { type: cmd });
  }

  return {
    attachScreen, getScreenMesh, isPowered, getMode, setCursorVisible,
    power, navigate, playLocalVideo, butlerControl, butlerInteract,
    handleScreenPointer, handleKey, tick, sendNav,
  };
}

export function createVinylSystem({ notify, sound, turntablePos, speakerPos }) {
  const normTarget = t => (t === 'study' ? 'study' : 'vinyl');
  const labelOf = t => (t === 'study' ? '书房音响' : '黑胶唱片机');
  const fixedPos = {
    vinyl: () => turntablePos || new THREE.Vector3(-8.92, -2.9, .93),
    study: () => speakerPos || new THREE.Vector3(-5.79, 4.3, -4.55),
  };

  let account = { loggedIn: false, userId: 0, nickname: '', vipType: 0, isVip: false };
  let qrState = null;
  let qrTimer = null;
  let loop = localStorage.getItem('studio.loop') === '1';
  const allConsoles = new Set();

  function broadcastAll(fn) {
    for (const c of allConsoles) { try { fn(c); } catch {} }
  }

  function broadcastDeck(deck, fn) {
    for (const c of deck.consoles) { try { fn(c); } catch {} }
  }

  function makeDeck(key) {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.volume = 1.0;

    const deck = {
      key,
      audio,
      playing: false,
      trackName: '',
      currentNeteaseSong: null,
      playSeq: 0,
      activeNeteaseToken: 0,
      activeSongId: null,
      lastPickSongId: null,
      lastPickAt: 0,
      songs: [],
      activeIdx: -1,
      advance: null,
      loadedId: null,
      consoles: new Set(),
      posFn: fixedPos[key],
    };

    sound?.attachMediaElement?.(key, audio, {
      getPos: () => deck.posFn(),
      maxDistance: 24,
      refDistance: 3.2,
      baseGain: 1.0,
    });

    audio.addEventListener('play', () => { deck.playing = true; });
    audio.addEventListener('pause', () => { deck.playing = false; });
    audio.addEventListener('ended', () => {
      deck.playing = false;
      if (deck.advance) { const next = deck.advance; deck.advance = null; next(); return; }
      if (!deck.songs.length) return;
      if (deck.activeIdx + 1 < deck.songs.length) playQueueItem(deck.songs, deck.activeIdx + 1, deck.key);
      else if (loop) playQueueItem(deck.songs, 0, deck.key);
    });
    audio.addEventListener('error', () => {
      if (!audio.getAttribute('src') || !deck.currentNeteaseSong || deck.activeNeteaseToken !== deck.playSeq) return;
      const song = deck.currentNeteaseSong;
      deck.currentNeteaseSong = null;
      void fetch('/api/netease/stream?id=' + encodeURIComponent(song.id), { method: 'HEAD' }).then(r => {
        if (r.status === 402) {
          notify?.(`${labelOf(deck.key)}：「${song.name}」需要 VIP 账号，请用手机网易云扫码登录。`);
          void startQrLogin(deck.key, true);
        } else {
          notify?.(`${labelOf(deck.key)}：「${song.name}」暂时无法播放，请检查登录状态或版权。`);
        }
      }).catch(() => notify?.(`${labelOf(deck.key)}：「${song.name}」音频流连接失败。`));
    });

    return deck;
  }

  const decks = {
    vinyl: makeDeck('vinyl'),
    study: makeDeck('study'),
  };

  const imeForm = document.getElementById('vinyl-ime');
  const imeInput = document.getElementById('vinyl-ime-input');
  let imeTarget = 'vinyl';

  function stopDeckAudio(deck) {
    deck.audio.pause();
    deck.audio.removeAttribute('src');
    try { deck.audio.load(); } catch {}
    deck.playing = false;
    deck.posFn = fixedPos[deck.key];
    sound?.setMediaPositionGetter?.(deck.key, fixedPos[deck.key]);
  }

  function stopQrPolling() {
    if (qrTimer) { clearInterval(qrTimer); qrTimer = null; }
  }

  function setQr(next) {
    qrState = next;
    broadcastAll(c => c.setQrState?.(next));
  }

  async function refreshAccount(force = false) {
    try {
      const res = await fetch('/api/netease/account' + (force ? '?force=1' : ''));
      if (res.ok) {
        account = await res.json();
        broadcastAll(c => c.setAccount?.(account));
      }
    } catch {}
    return account;
  }

  function attachConsole(obj, target = 'vinyl') {
    if (!obj) return;
    const deck = decks[normTarget(target)];
    allConsoles.add(obj);
    deck.consoles.add(obj);
    obj.setAccount?.(account);
    if (deck.songs.length) obj.setSongs?.(deck.songs);
    void refreshAccount();
  }

  async function startQrLogin(target = 'vinyl', force = false) {
    const key = normTarget(target);
    if (!force && qrState && key === 'vinyl') {
      stopQrPolling();
      setQr(null);
      return;
    }
    stopQrPolling();
    setQr({ url: '', message: '正在向网易云请求二维码…' });
    broadcastAll(c => c.showLogin?.());
    try {
      const res = await fetch('/api/netease/qr/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      let data = null;
      try { data = await res.json(); } catch {}
      if (!res.ok || !data?.ok || !data.url || !data.unikey) {
        const msg = data?.error || `获取二维码失败（HTTP ${res.status}）`;
        setQr({ url: '', message: msg });
        notify?.(msg);
        return;
      }
      setQr({ url: data.url, message: '请用手机网易云 App 扫码确认登录' });
      const qrKey = data.unikey;
      qrTimer = setInterval(async () => {
        try {
          const chk = await fetch('/api/netease/qr/check?key=' + encodeURIComponent(qrKey));
          const info = await chk.json();
          if (info.code === 800) {
            stopQrPolling();
            setQr({ url: '', message: '二维码已过期，请点击刷新重试' });
          } else if (info.code === 802) {
            setQr({ url: data.url, message: '已扫码，请在手机上点击确认登录…' });
          } else if (info.code === 803) {
            stopQrPolling();
            account = info.account || await refreshAccount(true);
            broadcastAll(c => c.setAccount?.(account));
            setQr(null);
            notify?.(`已登录网易云：${account.nickname}${account.isVip ? '（VIP）' : ''}`);
          }
        } catch {}
      }, 2000);
    } catch {
      const msg = '无法连接网易云登录服务';
      setQr({ url: '', message: msg });
      notify?.(msg);
    }
  }

  function closeQrLogin() {
    stopQrPolling();
    setQr(null);
  }

  async function syncBrowserLogin() {
    const prevUrl = qrState?.url || '';
    setQr({ url: prevUrl, message: '正在同步电视浏览器登录状态…' });
    try {
      const res = await fetch('/api/netease/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      let data = null;
      try { data = await res.json(); } catch {}
      if (data?.account) {
        account = data.account;
        broadcastAll(c => c.setAccount?.(account));
      }
      if (res.ok && data?.synced && account.loggedIn) {
        stopQrPolling();
        setQr(null);
        notify?.(data.message || `已同步电视浏览器账号：${account.nickname}${account.isVip ? '（VIP）' : ''}`);
        return account;
      }
      const msg = data?.message || data?.error || '同步失败，请先在电视浏览器登录或直接手机扫码。';
      setQr({ url: prevUrl, message: msg });
      notify?.(msg);
    } catch {
      const msg = '无法连接同步接口，请直接手机扫码登录。';
      setQr({ url: prevUrl, message: msg });
      notify?.(msg);
    }
    return account;
  }

  async function logout() {
    stopQrPolling();
    try {
      await fetch('/api/netease/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    } catch {}
    account = { loggedIn: false, userId: 0, nickname: '', vipType: 0, isVip: false };
    broadcastAll(c => c.setAccount?.(account));
    setQr(null);
    notify?.('已退出网易云账号。');
  }

  function playLocalAudio(item, posFn = null, next = null, target = 'vinyl') {
    const deck = decks[normTarget(target)];
    deck.advance = next;
    deck.loadedId = item?.id;
    if (!item?.id) return;
    sound?.unlock?.();
    const token = ++deck.playSeq;
    deck.activeNeteaseToken = 0;
    deck.currentNeteaseSong = null;
    deck.activeSongId = item.id;
    deck.posFn = typeof posFn === 'function' ? posFn : fixedPos[deck.key];
    sound?.setMediaPositionGetter?.(deck.key, () => deck.posFn());
    deck.audio.pause();
    deck.trackName = item.name || '音频';
    if (!posFn && deck.key === 'vinyl') broadcastDeck(deck, c => c.playRecordAnim?.(0, '#c46a4e'));
    deck.audio.src = '/api/media?id=' + encodeURIComponent(item.id);
    void deck.audio.play().then(() => {
      if (token !== deck.playSeq) return;
      notify?.(posFn ? `正在播放「${deck.trackName}」（随物件位置发声）` : `${labelOf(deck.key)}正在播放「${deck.trackName}」`);
    }).catch(err => {
      if (token !== deck.playSeq || err?.name === 'AbortError') return;
      notify?.('无法直接播放该音频格式。');
    });
  }

  function playNeteaseSong(song, slotIdx = 0, target = 'vinyl') {
    const deck = decks[normTarget(target)];
    deck.advance = null;
    deck.loadedId = null;
    if (!song?.id) return;
    sound?.unlock?.();
    const now = performance.now();
    if (deck.lastPickSongId === song.id && now - deck.lastPickAt < 500) return;
    deck.lastPickSongId = song.id;
    deck.lastPickAt = now;

    if (song.local) {
      playLocalAudio(song, null, () => {
        if (deck.activeIdx + 1 < deck.songs.length) playQueueItem(deck.songs, deck.activeIdx + 1, deck.key);
        else if (loop) playQueueItem(deck.songs, 0, deck.key);
      }, deck.key);
      return;
    }

    if (deck.activeSongId === song.id && deck.audio.getAttribute('src') && !deck.audio.error) {
      try { deck.audio.currentTime = 0; } catch {}
      deck.posFn = fixedPos[deck.key];
      sound?.setMediaPositionGetter?.(deck.key, fixedPos[deck.key]);
      void deck.audio.play().catch(() => {});
      notify?.(`${labelOf(deck.key)}已重播「${song.name}」`);
      return;
    }

    const token = ++deck.playSeq;
    deck.activeNeteaseToken = token;
    deck.activeSongId = song.id;
    deck.activeIdx = slotIdx;
    deck.currentNeteaseSong = song;
    deck.audio.pause();
    deck.posFn = fixedPos[deck.key];
    sound?.setMediaPositionGetter?.(deck.key, fixedPos[deck.key]);
    deck.trackName = `${song.name}${song.artist ? ' - ' + song.artist : ''}`;
    broadcastDeck(deck, c => c.playRecordAnim?.(slotIdx));
    deck.audio.src = '/api/netease/stream?id=' + encodeURIComponent(song.id);
    void deck.audio.play().then(() => {
      if (token !== deck.playSeq) return;
      notify?.(`${labelOf(deck.key)}正在播放「${song.name}」`);
    }).catch(err => {
      if (token !== deck.playSeq || err?.name === 'AbortError') return;
      if (deck.currentNeteaseSong !== song) return;
      deck.currentNeteaseSong = null;
      if (!account.loggedIn && song.playable === false) {
        notify?.(`「${song.name}」为 VIP 曲目，请扫码登录网易云账号后完整播放。`);
        void startQrLogin(deck.key, true);
      }
    });
  }

  function playQueueItem(list, idx, target = 'vinyl') {
    const deck = decks[normTarget(target)];
    if (!Array.isArray(list) || !list[idx]) return;
    deck.songs = list;
    deck.activeIdx = idx;
    playNeteaseSong(list[idx], idx, deck.key);
  }

  function pickSongAt(idx, target = 'vinyl') {
    const deck = decks[normTarget(target)];
    if (deck.songs[idx]) playNeteaseSong(deck.songs[idx], idx, deck.key);
  }

  function prevTrack(target = 'vinyl') {
    const deck = decks[normTarget(target)];
    if (!deck.songs.length) {
      notify?.(`${labelOf(deck.key)}当前播放列表为空。`);
      return;
    }
    const nextIdx = (deck.activeIdx - 1 + deck.songs.length) % deck.songs.length;
    playQueueItem(deck.songs, nextIdx, deck.key);
  }

  function nextTrack(target = 'vinyl') {
    const deck = decks[normTarget(target)];
    if (!deck.songs.length) {
      notify?.(`${labelOf(deck.key)}当前播放列表为空。`);
      return;
    }
    const nextIdx = (deck.activeIdx + 1) % deck.songs.length;
    playQueueItem(deck.songs, nextIdx, deck.key);
  }

  function toggleLoop() {
    loop = !loop;
    localStorage.setItem('studio.loop', loop ? '1' : '0');
    notify?.(loop ? '已开启列表循环' : '已切换为顺序播放');
  }

  function sendControl(cmd, target = 'vinyl') {
    const deck = decks[normTarget(target)];
    if (cmd === 'play_pause') {
      if (deck.audio.getAttribute('src')) {
        if (deck.audio.paused) void deck.audio.play().catch(() => {});
        else deck.audio.pause();
      } else if (deck.songs.length) {
        playQueueItem(deck.songs, Math.max(0, deck.activeIdx), deck.key);
      } else {
        notify?.(`${labelOf(deck.key)}当前播放列表为空，请先搜索或选择歌单。`);
      }
      return;
    }
    if (cmd === 'vol_up') { deck.audio.volume = Math.min(1, deck.audio.volume + 0.12); return; }
    if (cmd === 'vol_down') { deck.audio.volume = Math.max(0.05, deck.audio.volume - 0.12); return; }
    if (cmd === 'prev') { prevTrack(deck.key); return; }
    if (cmd === 'next') { nextTrack(deck.key); return; }
  }

  async function searchAndRummage(query, target = 'vinyl') {
    const deck = decks[normTarget(target)];
    const q = String(query || '').trim();
    if (!q) { openIme(deck.key); return; }
    broadcastDeck(deck, c => { c.setQueryText?.(q, false); c.startRummage?.(); });
    try {
      const res = await fetch('/api/netease/search?q=' + encodeURIComponent(q));
      const data = await res.json();
      deck.songs = Array.isArray(data.songs) ? data.songs : [];
      if (data.account) { account = data.account; broadcastAll(c => c.setAccount?.(account)); }
      broadcastDeck(deck, c => c.setSongs?.(deck.songs));
      if (!deck.songs.length) notify?.(data.error || '没有找到相关曲目。');
    } catch {
      deck.songs = [];
      broadcastDeck(deck, c => c.setSongs?.([]));
      notify?.('搜索失败，请检查网络。');
    }
  }

  function pickFromList(deck, autoPlay, pickIndex = 0, pickRandom = false) {
    if (!autoPlay || !deck.songs.length) return;
    let idx = -1;
    if (pickIndex >= 1) {
      idx = Math.max(0, Math.min(deck.songs.length - 1, Math.round(pickIndex) - 1));
    } else if (pickRandom) {
      const pool = deck.songs
        .map((s, i) => ({ s, i }))
        .filter(x => x.s.playable !== false && x.s.id !== deck.activeSongId);
      const list = pool.length ? pool : deck.songs.map((s, i) => ({ s, i })).filter(x => x.i !== deck.activeIdx);
      idx = list.length ? list[Math.floor(Math.random() * list.length)].i : 0;
    } else {
      idx = deck.songs.findIndex(s => s.playable !== false);
      if (idx < 0) idx = 0;
    }
    playQueueItem(deck.songs, idx, deck.key);
  }

  async function loadDailyRecommend(target = 'study', autoPlay = false, pickIndex = 0, pickRandom = false) {
    const deck = decks[normTarget(target)];
    try {
      const res = await fetch('/api/netease/recommend');
      const data = await res.json();
      if (data.needLogin) {
        notify?.('请先扫码登录网易云账号查看每日推荐');
        void startQrLogin(deck.key, true);
        return;
      }
      deck.songs = Array.isArray(data.songs) ? data.songs : [];
      broadcastDeck(deck, c => { c.setTab?.('daily'); c.setSongs?.(deck.songs); });
      pickFromList(deck, autoPlay, pickIndex, pickRandom);
    } catch { notify?.('无法获取每日推荐'); }
  }

  async function loadLikedSongs(target = 'study', autoPlay = false, pickIndex = 0, pickRandom = false) {
    const deck = decks[normTarget(target)];
    try {
      const res = await fetch('/api/netease/liked');
      const data = await res.json();
      if (data.needLogin) {
        notify?.('请先扫码登录网易云账号查看我喜欢歌单');
        void startQrLogin(deck.key, true);
        return;
      }
      deck.songs = Array.isArray(data.songs) ? data.songs : [];
      broadcastDeck(deck, c => { c.setTab?.('liked'); c.setSongs?.(deck.songs); });
      pickFromList(deck, autoPlay, pickIndex, pickRandom);
    } catch { notify?.('无法获取喜欢歌单'); }
  }

  async function loadLocalLibrary(target = 'study', autoPlay = false, pickIndex = 0, pickRandom = false) {
    const deck = decks[normTarget(target)];
    try {
      const res = await fetch('/api/studio');
      if (!res.ok) throw new Error();
      const list = await res.json();
      deck.songs = list.map(it => ({ id: it.id, name: it.name, artist: '本地音频', playable: true, fee: 0, local: true }));
      broadcastDeck(deck, c => c.setSongs?.(deck.songs));
      notify?.(`已加载 ${deck.songs.length} 首本地音频`);
      pickFromList(deck, autoPlay, pickIndex, pickRandom);
    } catch { notify?.('无法加载本地音乐库'); }
  }

  function openIme(target = 'vinyl') {
    imeTarget = normTarget(target);
    if (!imeForm || !imeInput) return;
    imeForm.hidden = false;
    broadcastDeck(decks[imeTarget], c => c.setQueryText?.(imeInput.value, true));
    imeInput.focus();
  }

  function closeIme() {
    if (!imeForm || imeForm.hidden) return false;
    imeForm.hidden = true;
    broadcastDeck(decks[imeTarget], c => c.setQueryText?.(imeInput?.value || '', false));
    imeInput?.blur();
    return true;
  }

  if (imeForm && imeInput) {
    imeInput.addEventListener('input', () => {
      broadcastDeck(decks[imeTarget], c => c.setQueryText?.(imeInput.value, true));
    });
    imeInput.addEventListener('blur', () => {
      broadcastDeck(decks[imeTarget], c => c.setQueryText?.(imeInput.value, false));
    });
    imeForm.addEventListener('submit', e => {
      e.preventDefault();
      const val = imeInput.value.trim();
      closeIme();
      if (val) void searchAndRummage(val, imeTarget);
    });
  }

  function applyDeckAction(deck, act = {}) {
    const target = deck.key;
    const mode = act.music_action || 'play';
    if (mode === 'pause') { deck.audio.pause(); return true; }
    if (mode === 'stop') {
      deck.playSeq++;
      deck.activeNeteaseToken = 0;
      deck.currentNeteaseSong = null;
      deck.activeSongId = null;
      deck.trackName = '';
      stopDeckAudio(deck);
      return true;
    }
    if (mode === 'resume') {
      if (deck.audio.getAttribute('src')) { sound?.unlock?.(); void deck.audio.play().catch(() => {}); }
      else if (deck.songs.length) playQueueItem(deck.songs, Math.max(0, deck.activeIdx), target);
      else notify?.(`${labelOf(target)}当前没有可恢复的曲目。`);
      return true;
    }
    if (mode === 'replay') {
      if (deck.audio.getAttribute('src')) {
        try { deck.audio.currentTime = 0; } catch {}
        sound?.unlock?.();
        void deck.audio.play().catch(() => {});
        notify?.(`${labelOf(target)}已重播当前曲目`);
      } else if (deck.songs.length) {
        playQueueItem(deck.songs, Math.max(0, deck.activeIdx), target);
      }
      return true;
    }
    if (mode === 'volume_up') {
      deck.audio.muted = false;
      deck.audio.volume = Math.min(1, +(deck.audio.volume + 0.15).toFixed(2));
      notify?.(`${labelOf(target)}音量 ${Math.round(deck.audio.volume * 100)}%`);
      return true;
    }
    if (mode === 'volume_down') {
      deck.audio.volume = Math.max(0.05, +(deck.audio.volume - 0.15).toFixed(2));
      notify?.(`${labelOf(target)}音量 ${Math.round(deck.audio.volume * 100)}%`);
      return true;
    }
    if (mode === 'mute') { deck.audio.muted = true; notify?.(`${labelOf(target)}已静音`); return true; }
    if (mode === 'unmute') { deck.audio.muted = false; notify?.(`${labelOf(target)}已取消静音`); return true; }
    if (mode === 'set_volume') {
      const v = Math.max(5, Math.min(100, Number(act.volume) || 60));
      deck.audio.muted = false;
      deck.audio.volume = v / 100;
      notify?.(`${labelOf(target)}音量已设为 ${v}%`);
      return true;
    }
    if (mode === 'loop_on') {
      loop = true;
      localStorage.setItem('studio.loop', '1');
      notify?.('已开启列表循环');
      return true;
    }
    if (mode === 'loop_off') {
      loop = false;
      localStorage.setItem('studio.loop', '0');
      notify?.('已切换为顺序播放');
      return true;
    }
    if (mode === 'qr_login') {
      void startQrLogin(target, true);
      return true;
    }
    if (mode === 'next') { nextTrack(target); return true; }
    if (mode === 'prev') { prevTrack(target); return true; }
    return false;
  }

  function runOnDeck(target, act = {}) {
    const deck = decks[normTarget(target)];
    const mode = act.music_action || 'play';
    if (applyDeckAction(deck, act)) return;
    if (act.needLogin) {
      notify?.('请先在书房屏幕扫码登录网易云账号后播放日推/喜爱歌单。');
      void startQrLogin(deck.key, true);
      return;
    }
    const wantIdx = Number.isInteger(Number(act.index)) && Number(act.index) >= 1 ? Number(act.index) : 0;
    const wantRandom = !!act.random;
    if (act.localAudio?.id) {
      playLocalAudio(act.localAudio, null, null, deck.key);
      return;
    }
    if (act.query && act.song?.id) {
      deck.songs = Array.isArray(act.songs) && act.songs.length ? act.songs : [act.song];
      const idx = wantIdx ? Math.min(deck.songs.length - 1, wantIdx - 1) : Math.max(0, deck.songs.findIndex(s => s.id === act.song.id));
      broadcastDeck(deck, c => { c.setQueryText?.(act.query || act.song.name, false); c.startRummage?.(); c.setSongs?.(deck.songs); });
      playNeteaseSong(deck.songs[idx], idx, deck.key);
      return;
    }
    if (act.playlist === 'daily') {
      if (Array.isArray(act.songs) && act.songs.length) {
        deck.songs = act.songs;
        broadcastDeck(deck, c => { c.setTab?.('daily'); c.setSongs?.(deck.songs); });
        pickFromList(deck, true, wantIdx, wantRandom);
      } else if (act.song?.id) {
        deck.songs = [act.song];
        broadcastDeck(deck, c => { c.setTab?.('daily'); c.setSongs?.(deck.songs); });
        playNeteaseSong(act.song, 0, deck.key);
      } else {
        void loadDailyRecommend(deck.key, true, wantIdx, wantRandom);
      }
      return;
    }
    if (act.playlist === 'liked') {
      if (Array.isArray(act.songs) && act.songs.length) {
        deck.songs = act.songs;
        broadcastDeck(deck, c => { c.setTab?.('liked'); c.setSongs?.(deck.songs); });
        pickFromList(deck, true, wantIdx, wantRandom);
      } else if (act.song?.id) {
        deck.songs = [act.song];
        broadcastDeck(deck, c => { c.setTab?.('liked'); c.setSongs?.(deck.songs); });
        playNeteaseSong(act.song, 0, deck.key);
      } else {
        void loadLikedSongs(deck.key, true, wantIdx, wantRandom);
      }
      return;
    }
    if (act.playlist === 'local') {
      void loadLocalLibrary(deck.key, true, wantIdx, wantRandom);
      return;
    }
    if (act.song?.id) {
      deck.songs = Array.isArray(act.songs) && act.songs.length ? act.songs : [act.song];
      const idx = wantIdx ? Math.min(deck.songs.length - 1, wantIdx - 1) : Math.max(0, deck.songs.findIndex(s => s.id === act.song.id));
      broadcastDeck(deck, c => { c.setQueryText?.(act.query || act.song.name, false); c.startRummage?.(); c.setSongs?.(deck.songs); });
      playNeteaseSong(deck.songs[idx], idx, deck.key);
      return;
    }
    if (mode === 'pick' || wantIdx >= 1) {
      if (deck.songs.length) pickFromList(deck, true, wantIdx || 1, false);
      else if (deck.key === 'study') void loadDailyRecommend('study', true, wantIdx || 1, false);
      else void loadLocalLibrary('vinyl', true, wantIdx || 1, false);
      return;
    }
    if (wantRandom) {
      if (deck.songs.length > 1) pickFromList(deck, true, 0, true);
      else if (deck.key === 'study') void loadDailyRecommend('study', true, 0, true);
      else void loadLocalLibrary('vinyl', true, 0, true);
      return;
    }
    if (deck.audio.getAttribute('src')) {
      sound?.unlock?.();
      void deck.audio.play().catch(() => {});
    } else if (deck.songs.length) {
      playQueueItem(deck.songs, Math.max(0, deck.activeIdx), deck.key);
    }
  }

  function playSongByButler(act = {}) {
    if (act.target === 'both') {
      runOnDeck('study', act);
      runOnDeck('vinyl', act);
      return;
    }
    runOnDeck(act.target === 'study' ? 'study' : 'vinyl', act);
  }

  function getDeckSummary(key) {
    const deck = decks[normTarget(key)];
    return {
      playing: deck.playing,
      paused: !!deck.audio.getAttribute('src') && deck.audio.paused,
      trackName: deck.trackName,
      activeIdx: deck.activeIdx >= 0 ? deck.activeIdx + 1 : 0,
      total: deck.songs.length,
      volume: Math.round(deck.audio.volume * 100),
      muted: deck.audio.muted,
      loop,
      queue: deck.songs.slice(0, 10).map((s, i) => `${i + 1}.${s.name}${s.artist ? '-' + s.artist : ''}`),
    };
  }

  function getConsoleState(target = 'vinyl') {
    const deck = decks[normTarget(target)];
    const statusText = account.loggedIn
      ? `${account.nickname}${account.isVip ? ' · VIP' : ''}`
      : (deck.key === 'study' ? '点「扫码登录」解锁日推与 VIP' : '3D 唱片箱 · 独立黑胶音源');
    return {
      playing: deck.playing,
      trackName: deck.trackName,
      statusText,
      activeSongId: deck.activeSongId,
      loop,
      volume: deck.audio.muted ? 0 : deck.audio.volume,
      muted: deck.audio.muted,
      account,
    };
  }

  return {
    attachConsole,
    isSpinning: () => decks.vinyl.playing,
    isStudyPlaying: () => decks.study.playing,
    getDeckStates: () => ({ vinyl: getDeckSummary('vinyl'), study: getDeckSummary('study') }),
    isImeOpen: () => !!(imeForm && !imeForm.hidden),
    playLocalAudio,
    toggle: (target = 'vinyl') => sendControl('play_pause', target),
    eject(item) {
      for (const deck of [decks.vinyl, decks.study]) {
        if (deck.loadedId === item.id) { deck.advance = null; stopDeckAudio(deck); deck.loadedId = null; }
      }
    },
    playNeteaseSong,
    playQueueItem,
    pickSongAt,
    prevTrack,
    nextTrack,
    toggleLoop,
    sendControl,
    searchAndRummage,
    loadDailyRecommend,
    loadLikedSongs,
    loadLocalLibrary,
    startQrLogin,
    closeQrLogin,
    syncBrowserLogin,
    logout,
    refreshAccount,
    playSongByButler,
    getConsoleState,
    openIme,
    closeIme,
  };
}
