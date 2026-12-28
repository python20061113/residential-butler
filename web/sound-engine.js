import * as THREE from './vendor/three.module.js';

const _ray = new THREE.Raycaster();
const _dir = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _toSrc = new THREE.Vector3();
const _tmpA = new THREE.Vector3();
const _tmpB = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _perpR = new THREE.Vector3();
const _perpU = new THREE.Vector3();
const _samplePos = new THREE.Vector3();
const _diffPos = new THREE.Vector3();

const PENUMBRA_OFFSETS = [
  [0, 0, 0.36],
  [0.52, 0, 0.20],
  [-0.52, 0, 0.20],
  [0, 0.32, 0.12],
  [0, -0.32, 0.12],
];

function dedupeHits(hits, maxDist) {
  const seen = new Set();
  const out = [];
  for (const h of hits) {
    if (h.distance <= 0.06 || h.distance >= maxDist - 0.06) continue;
    if (seen.has(h.object)) continue;
    seen.add(h.object);
    out.push(h);
  }
  return out;
}

function activeOccluders(env) {
  const skip = env.ignoreOccluders?.length ? new Set(env.ignoreOccluders) : null;
  const list = [];
  for (const w of env.walls || []) if (!skip?.has(w)) list.push(w);
  for (const d of env.doors || []) {
    if (!d.open && d.doorPanel && !skip?.has(d.doorPanel)) list.push(d.doorPanel);
  }
  if (env.trapdoor && !env.trapdoor.isOpen()) {
    for (const p of env.trapdoor.panels || []) if (p && !skip?.has(p)) list.push(p);
  }
  return list;
}

function openPortals(env) {
  const list = [];
  for (const d of env.doors || []) {
    if (d.open) {
      const baseY = d.floor < 0 ? -3.8 : (d.floor || 0) * 3.3;
      list.push(new THREE.Vector3(d.x, baseY + 1.15, d.z));
    }
  }
  if (env.trapdoor?.isOpen() && env.trapdoor.portal) {
    list.push(env.trapdoor.portal);
  }
  for (const sp of env.stairwellPortals || []) list.push(sp);
  return list;
}

function lineClear(a, b, occluders) {
  const d = a.distanceTo(b);
  if (d <= 0.12) return true;
  _tmpA.copy(b).sub(a).multiplyScalar(1 / d);
  _ray.set(a, _tmpA);
  _ray.near = 0.05;
  _ray.far = d;
  return dedupeHits(_ray.intersectObjects(occluders, false), d).length === 0;
}

/**
 * Continuous 3D acoustic solver with 5-ray penumbra sampling, smooth multiplicative
 * barrier transmission, 1-hop & 2-hop open-portal diffraction, and zero hard cutoffs.
 */
export function computeAcousticPath(listenerPos, sourcePos, env = {}) {
  const maxDistance = env.maxDistance ?? 22;
  const distance = listenerPos.distanceTo(sourcePos);
  if (distance >= maxDistance) {
    return { gain: 0, cutoff: 140, virtualPos: sourcePos, barriers: 99, occluded: true, diffracted: false, distance };
  }
  if (distance < 0.05) {
    return { gain: 1, cutoff: 20000, virtualPos: sourcePos, barriers: 0, occluded: false, diffracted: false, distance };
  }

  const flatZone = Math.min(3.2, maxDistance * 0.16);
  const distFactor = d => {
    if (d >= maxDistance) return 0;
    const t = Math.max(0, 1 - Math.max(0, d - flatZone) / Math.max(0.5, maxDistance - flatZone));
    return Math.pow(t, 1.35);
  };

  const occluders = activeOccluders(env);
  if (!occluders.length) {
    return { gain: distFactor(distance), cutoff: 20000, virtualPos: sourcePos, barriers: 0, occluded: false, diffracted: false, distance };
  }

  _dir.copy(sourcePos).sub(listenerPos).multiplyScalar(1 / distance);
  _perpR.crossVectors(_dir, _worldUp);
  if (_perpR.lengthSq() < 1e-4) _perpR.set(1, 0, 0);
  else _perpR.normalize();
  _perpU.crossVectors(_perpR, _dir).normalize();
  const spread = THREE.MathUtils.clamp((distance - 0.8) / 2.2, 0, 1);

  let directTrans = 0;
  let directCutoff = 0;
  let centerBarriers = 0;
  for (let i = 0; i < PENUMBRA_OFFSETS.length; i++) {
    const [ox, oy, w] = PENUMBRA_OFFSETS[i];
    _samplePos.copy(sourcePos);
    if (i > 0 && spread > 0) {
      _samplePos.addScaledVector(_perpR, ox * spread).addScaledVector(_perpU, oy * spread);
    }
    const sd = listenerPos.distanceTo(_samplePos);
    if (sd <= 0.08) {
      directTrans += w;
      directCutoff += 20000 * w;
      continue;
    }
    _tmpB.copy(_samplePos).sub(listenerPos).multiplyScalar(1 / sd);
    _ray.set(listenerPos, _tmpB);
    _ray.near = 0.05;
    _ray.far = sd;
    const hits = dedupeHits(_ray.intersectObjects(occluders, false), sd);
    if (i === 0) centerBarriers = hits.length;
    let trans = 1.0;
    let rayCut = 20000;
    for (let k = 0; k < hits.length; k++) {
      const isDoor = hits[k].object?.userData?.acousticKind === 'door';
      trans *= isDoor ? 0.36 : 0.25;
      rayCut = k === 0
        ? (isDoor ? 950 : 560)
        : Math.max(160, rayCut * (isDoor ? 0.55 : 0.48));
    }
    directTrans += trans * w;
    directCutoff += rayCut * w;
  }

  const baseDistGain = distFactor(distance);
  const directGain = baseDistGain * directTrans;

  if (directTrans >= 0.98) {
    return {
      gain: directGain,
      cutoff: directCutoff,
      virtualPos: sourcePos,
      barriers: centerBarriers,
      occluded: false,
      diffracted: false,
      distance,
    };
  }

  // 1-hop and 2-hop open-portal diffraction
  const portals = openPortals(env);
  let diffGain = 0;
  let diffCutoff = 140;
  _diffPos.copy(sourcePos);

  if (portals.length) {
    const clearFromListener = [];
    const clearToSource = [];
    for (let i = 0; i < portals.length; i++) {
      const p = portals[i];
      const d1 = listenerPos.distanceTo(p);
      const d2 = p.distanceTo(sourcePos);
      // A route through this portal cannot beat its straight-line lower bound.
      if (d1 + d2 >= maxDistance) continue;
      const okL = d1 < maxDistance && lineClear(listenerPos, p, occluders);
      const okS = d2 < maxDistance && lineClear(p, sourcePos, occluders);
      if (okL && okS) {
        const dEff = d1 + d2;
        if (dEff < maxDistance) {
          const df = distFactor(dEff);
          const g = df * 0.84;
          if (g > diffGain) {
            diffGain = g;
            diffCutoff = Math.min(14000, 2600 + 6400 * df);
            _diffPos.lerpVectors(p, sourcePos, 0.35);
          }
        }
      }
      if (okL) clearFromListener.push({ p, d1 });
      if (okS) clearToSource.push({ p, d2 });
    }

    // 2-hop diffraction around corners (listener -> P1 -> P2 -> source)
    for (let i = 0; i < clearFromListener.length; i++) {
      const a = clearFromListener[i];
      for (let j = 0; j < clearToSource.length; j++) {
        const b = clearToSource[j];
        if (a.p === b.p) continue;
        const d12 = a.p.distanceTo(b.p);
        const dEff = a.d1 + d12 + b.d2;
        if (dEff >= maxDistance) continue;
        const df = distFactor(dEff);
        const g = df * 0.66;
        if (g <= diffGain) continue;
        if (!lineClear(a.p, b.p, occluders)) continue;
        diffGain = g;
        diffCutoff = Math.min(9000, 1800 + 4600 * df);
        _diffPos.lerpVectors(a.p, b.p, 0.25);
      }
    }
  }

  const gain = Math.max(directGain, diffGain);
  const energySum = directGain + diffGain;
  const wDiff = energySum > 1e-5 && diffGain > 1e-5 ? diffGain / energySum : 0;
  const cutoff = directCutoff * (1 - wDiff) + diffCutoff * wDiff;
  const virtualPos = new THREE.Vector3().lerpVectors(sourcePos, _diffPos, wDiff);

  return {
    gain,
    cutoff,
    virtualPos,
    barriers: centerBarriers,
    occluded: directTrans < 0.5 && diffGain <= directGain,
    diffracted: diffGain > directGain,
    distance,
  };
}

function makeRoomProfileKey(roomName, floor) {
  if (floor < 0 || roomName === '地下室') return 'basement';
  if (['客厅', '中央走廊', '玄关'].includes(roomName)) return 'open';
  if (['厨房', '家务间', '储藏室'].includes(roomName)) return 'bright';
  return 'cozy';
}

function createSeededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildImpulseResponse(ctx, rt60, bright = 1, seed = 42) {
  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(rate * rt60));
  const buf = ctx.createBuffer(2, length, rate);
  const rand = createSeededRand(seed);
  const earlyTaps = [0.008, 0.014, 0.023, 0.036, 0.052];
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let lp = 0;
    const alpha = Math.min(0.95, 0.15 + bright * 0.45);
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, 2.8);
      const white = (rand() * 2 - 1);
      lp += alpha * (white - lp);
      data[i] = lp * env * 0.55;
    }
    for (const tap of earlyTaps) {
      const idx = Math.floor((tap + ch * 0.0025) * rate);
      if (idx < length) data[idx] += (rand() * 0.6 + 0.35) * (ch === 0 ? 0.5 : -0.45);
    }
  }
  return buf;
}

function createNoiseBuffer(ctx, seconds = 2.5, mode = 'brown') {
  if (mode === true) mode = 'crackle';
  else if (mode === false) mode = 'brown';
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  const seed = mode === 'crackle' ? 777 : mode === 'pink' ? 321 : mode === 'white' ? 543 : 123;
  const rand = createSeededRand(seed);
  if (mode === 'white') {
    for (let i = 0; i < len; i++) data[i] = (rand() * 2 - 1) * 0.7;
    return buf;
  }
  if (mode === 'pink') {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = rand() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.14;
      b6 = white * 0.115926;
      data[i] = Math.max(-0.9, Math.min(0.9, sample));
    }
    return buf;
  }
  let last = 0;
  for (let i = 0; i < len; i++) {
    if (mode === 'crackle') {
      const r = rand();
      const pop = r > 0.9985 ? (rand() * 2 - 1) * 0.55 : r > 0.995 ? (rand() * 2 - 1) * 0.14 : 0;
      const hiss = (rand() * 2 - 1) * 0.025;
      last = last * 0.85 + hiss * 0.15;
      data[i] = last + pop;
    } else {
      const white = rand() * 2 - 1;
      last = (last + 0.03 * white) / 1.03;
      data[i] = last * 1.8;
    }
  }
  return buf;
}

const REVERB_PROFILES = {
  open:     { rt60: 0.65, wet: 0.26, bright: 0.72, seed: 101, toneGain: 0.012, toneFreq: 340 },
  cozy:     { rt60: 0.42, wet: 0.18, bright: 0.48, seed: 202, toneGain: 0.010, toneFreq: 260 },
  bright:   { rt60: 0.58, wet: 0.24, bright: 0.92, seed: 303, toneGain: 0.015, toneFreq: 420 },
  basement: { rt60: 1.35, wet: 0.42, bright: 0.34, seed: 404, toneGain: 0.018, toneFreq: 165 },
};

export function createSoundEngine({ camera, walls = [], doors = [], trapdoor = null }) {
  // Open architectural passages (archways, corridors, stairwell) so audio flows naturally around corners
  const stairwellPortals = [
    // Living room <-> 1F central corridor open archway
    new THREE.Vector3(-2.5, 1.5, 1.4),
    new THREE.Vector3(-2.5, 1.5, 4.2),
    // 1F central corridor spine
    new THREE.Vector3(0.0, 1.5, 1.6),
    new THREE.Vector3(0.0, 1.5, -2.5),
    // 1F <-> 2F open stairwell
    new THREE.Vector3(1.8, 1.2, 2.5),
    new THREE.Vector3(1.8, 2.4, -0.3),
    new THREE.Vector3(1.8, 4.3, -3.1),
    // 2F central corridor spine
    new THREE.Vector3(0.0, 4.5, 2.0),
    new THREE.Vector3(0.0, 4.5, -3.5),
  ];
  const env = { walls, doors, trapdoor, stairwellPortals };

  let ctx = null;
  let master = null;
  let dryBus = null;
  let reverbInput = null;
  let roomToneGain = null;
  let roomToneFilter = null;
  let noiseBuf = null;
  let pinkBuf = null;
  let whiteBuf = null;
  let crackleBuf = null;
  let stepParity = 0;
  const profileNodes = new Map();
  let activeProfile = '';

  const elementNodes = new WeakMap();
  const mediaSources = new Map();
  const remoteSources = new Map();
  const pendingMedia = [];
  let vinylCrackle = null; // { gain, filter, panner, src, pos, active }
  let lastPathAt = -1000;
  let lastUpdateAt = 0;

  function ensureContext() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
    } catch {
      return null;
    }
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.ratio.value = 4;
    master = ctx.createGain();
    master.gain.value = 0.95;
    comp.connect(master);
    master.connect(ctx.destination);

    dryBus = ctx.createGain();
    dryBus.gain.value = 1.0;
    dryBus.connect(comp);

    reverbInput = ctx.createGain();
    reverbInput.gain.value = 1.0;

    for (const [key, cfg] of Object.entries(REVERB_PROFILES)) {
      const conv = ctx.createConvolver();
      conv.buffer = buildImpulseResponse(ctx, cfg.rt60, cfg.bright, cfg.seed);
      const sendGain = ctx.createGain();
      sendGain.gain.value = key === 'open' ? cfg.wet : 0;
      reverbInput.connect(conv);
      conv.connect(sendGain);
      sendGain.connect(comp);
      profileNodes.set(key, sendGain);
    }

    noiseBuf = createNoiseBuffer(ctx, 3.0, 'brown');
    pinkBuf = createNoiseBuffer(ctx, 3.0, 'pink');
    whiteBuf = createNoiseBuffer(ctx, 2.0, 'white');
    crackleBuf = createNoiseBuffer(ctx, 2.5, 'crackle');

    // Subtle room-tone air bed
    const toneSrc = ctx.createBufferSource();
    toneSrc.buffer = noiseBuf;
    toneSrc.loop = true;
    roomToneFilter = ctx.createBiquadFilter();
    roomToneFilter.type = 'lowpass';
    roomToneFilter.frequency.value = 320;
    roomToneGain = ctx.createGain();
    roomToneGain.gain.value = 0.012;
    toneSrc.connect(roomToneFilter);
    roomToneFilter.connect(roomToneGain);
    roomToneGain.connect(master);
    toneSrc.start();

    // Flush any queued media attachments
    while (pendingMedia.length) {
      const args = pendingMedia.shift();
      wireMediaElement(args.id, args.element, args.opts);
    }
    return ctx;
  }

  function unlock() {
    ensureContext();
  }

  function wireMediaElement(id, element, opts = {}) {
    if (!ctx || !element) return;
    let src;
    if (elementNodes.has(element)) {
      src = elementNodes.get(element);
    } else {
      try {
        src = ctx.createMediaElementSource(element);
        elementNodes.set(element, src);
      } catch {
        return;
      }
    }
    const existing = mediaSources.get(id);
    if (existing) {
      if (opts.getPos) existing.getPos = opts.getPos;
      if (opts.maxDistance) existing.maxDistance = opts.maxDistance;
      if (opts.baseGain !== undefined) existing.baseGain = opts.baseGain;
      return;
    }
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 20000;
    filter.Q.value = 0.7;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = opts.refDistance ?? 3.2;
    panner.rolloffFactor = 0.35;
    panner.maxDistance = opts.maxDistance ?? 22;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(panner);
    panner.connect(dryBus);
    panner.connect(reverbInput);

    mediaSources.set(id, {
      id,
      element,
      filter,
      gain,
      panner,
      getPos: opts.getPos || (() => new THREE.Vector3()),
      maxDistance: opts.maxDistance ?? 22,
      baseGain: opts.baseGain ?? 1.0,
    });
  }

  function attachMediaElement(id, element, opts = {}) {
    if (ctx) {
      wireMediaElement(id, element, opts);
    } else {
      const idx = pendingMedia.findIndex(p => p.id === id);
      if (idx >= 0) pendingMedia[idx] = { id, element, opts };
      else pendingMedia.push({ id, element, opts });
    }
  }

  function setMediaPositionGetter(id, getPos) {
    const entry = mediaSources.get(id);
    if (entry && getPos) entry.getPos = getPos;
    const queued = pendingMedia.find(p => p.id === id);
    if (queued && getPos) queued.opts.getPos = getPos;
  }

  function registerRemoteSource(id, { getPos, maxDistance = 15, isActive, onGain }) {
    remoteSources.set(id, {
      id, getPos, maxDistance, isActive, onGain,
      lastSent: -1, lastPan: 0, lastCutoff: 20000,
      curGain: null, curPan: 0, curCutoff: 20000,
    });
  }

  function setVinylSpinning(spinning, pos) {
    if (!spinning) {
      if (vinylCrackle) {
        vinylCrackle.active = false;
        vinylCrackle.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      }
      return;
    }
    if (!ctx) return;
    if (!vinylCrackle) {
      const src = ctx.createBufferSource();
      src.buffer = crackleBuf;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1800;
      filter.Q.value = 0.6;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 1.8;
      panner.rolloffFactor = 0.55;
      panner.maxDistance = 10;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(panner);
      panner.connect(dryBus);
      panner.connect(reverbInput);
      src.start();
      vinylCrackle = { src, filter, gain, panner, pos: pos ? pos.clone() : new THREE.Vector3(), active: true };
    } else {
      vinylCrackle.active = true;
      if (pos) vinylCrackle.pos.copy(pos);
    }
  }

  function setPannerPos(panner, p, t) {
    if (panner.positionX) {
      panner.positionX.setTargetAtTime(p.x, t, 0.05);
      panner.positionY.setTargetAtTime(p.y, t, 0.05);
      panner.positionZ.setTargetAtTime(p.z, t, 0.05);
    } else {
      panner.setPosition(p.x, p.y, p.z);
    }
  }

  function applyProfile(roomName, floor) {
    if (!ctx) return;
    const key = makeRoomProfileKey(roomName, floor);
    if (key === activeProfile) return;
    activeProfile = key;
    const t = ctx.currentTime;
    for (const [k, gainNode] of profileNodes) {
      gainNode.gain.setTargetAtTime(k === key ? REVERB_PROFILES[k].wet : 0, t, 0.35);
    }
    const cfg = REVERB_PROFILES[key];
    roomToneFilter.frequency.setTargetAtTime(cfg.toneFreq, t, 0.4);
    roomToneGain.gain.setTargetAtTime(cfg.toneGain, t, 0.4);
  }

  let _lastListenPos = new THREE.Vector3(1e9, 1e9, 1e9);
  let _lastListenFwd = new THREE.Vector3(1e9, 1e9, 1e9);
  function updateListener() {
    if (!ctx || !camera) return;
    const listener = ctx.listener;
    const p = camera.position;
    _fwd.set(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
    if (_lastListenPos.distanceToSquared(p) < 1e-6 && _lastListenFwd.distanceToSquared(_fwd) < 1e-6) return;
    _lastListenPos.copy(p);
    _lastListenFwd.copy(_fwd);
    _up.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
    const t = ctx.currentTime;
    if (listener.positionX) {
      listener.positionX.setTargetAtTime(p.x, t, 0.02);
      listener.positionY.setTargetAtTime(p.y, t, 0.02);
      listener.positionZ.setTargetAtTime(p.z, t, 0.02);
      listener.forwardX.setTargetAtTime(_fwd.x, t, 0.02);
      listener.forwardY.setTargetAtTime(_fwd.y, t, 0.02);
      listener.forwardZ.setTargetAtTime(_fwd.z, t, 0.02);
      listener.upX.setTargetAtTime(_up.x, t, 0.02);
      listener.upY.setTargetAtTime(_up.y, t, 0.02);
      listener.upZ.setTargetAtTime(_up.z, t, 0.02);
    } else {
      listener.setPosition(p.x, p.y, p.z);
      listener.setOrientation(_fwd.x, _fwd.y, _fwd.z, _up.x, _up.y, _up.z);
    }
  }

  const paths = new WeakMap();
  function cachedPath(source,lp,sp,distance,layout){
    let saved=paths.get(source);
    if(saved && saved.layout===layout && saved.distance===distance &&
       saved.listener.distanceToSquared(lp)<.0009 && saved.source.distanceToSquared(sp)<.0004)return saved.path;
    const path=computeAcousticPath(lp,sp,{...env,maxDistance:distance});
    paths.set(source,{layout,distance,listener:lp.clone(),source:sp.clone(),path});
    return path;
  }

  function update(now, roomName, floor) {
    if (ctx) {
      updateListener();
      applyProfile(roomName, floor);
    }
    if (now - lastPathAt < 50) return;
    const dt = lastUpdateAt > 0 ? Math.min(0.25, Math.max(0.016, (now - lastUpdateAt) / 1000)) : 0.05;
    lastUpdateAt = now;
    lastPathAt = now;
    const lp = camera.position;
    // Rotation still updates stereo pan. Recompute obstruction when either end
    // moves or when any door changes the available paths.
    let layout=trapdoor?.isOpen()?1:0;
    for(const d of doors)layout=layout*2+Number(!!d.open);

    if (ctx) {
      const t = ctx.currentTime;
      for (const s of mediaSources.values()) {
        if(s.element.paused||s.element.ended)continue;
        const sp = s.getPos();
        if (!sp) continue;
        const path=cachedPath(s,lp,sp,s.maxDistance,layout);
        if (s._lastAppliedPath === path) continue;
        s._lastAppliedPath = path;
        s.filter.frequency.setTargetAtTime(path.cutoff, t, 0.14);
        s.gain.gain.setTargetAtTime(path.gain * s.baseGain, t, 0.14);
        setPannerPos(s.panner, path.virtualPos, t);
      }
      if (vinylCrackle?.active) {
        const path=cachedPath(vinylCrackle,lp,vinylCrackle.pos,10,layout);
        if (vinylCrackle._lastAppliedPath !== path) {
          vinylCrackle._lastAppliedPath = path;
          vinylCrackle.gain.gain.setTargetAtTime(path.gain * 0.065, t, 0.14);
          setPannerPos(vinylCrackle.panner, path.virtualPos, t);
        }
      }
    }

    // Remote sources (headless Chrome TV browser audio): smooth temporal slew + stereo pan + wall-muffle cutoff
    const alpha = 1 - Math.exp(-dt * 6.5);
    _right.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
    for (const r of remoteSources.values()) {
      if (!r.isActive?.()) continue;
      const sp = r.getPos?.();
      if (!sp) continue;
      const path=cachedPath(r,lp,sp,r.maxDistance,layout);
      const flatZone = Math.min(3.2, r.maxDistance * 0.16);
      const pannerFactor = 1 / (1 + 0.35 * Math.max(0, path.distance - flatZone) / Math.max(0.5, flatZone));
      const targetGain = Math.max(0, Math.min(1, path.gain * pannerFactor));
      _toSrc.copy(path.virtualPos).sub(lp);
      const len = _toSrc.length();
      const targetPan = len > 0.05 ? THREE.MathUtils.clamp(_toSrc.divideScalar(len).dot(_right), -1, 1) : 0;
      const targetCutoff = path.cutoff;

      if (r.curGain === null) {
        r.curGain = targetGain;
        r.curPan = targetPan;
        r.curCutoff = targetCutoff;
      } else {
        r.curGain += (targetGain - r.curGain) * alpha;
        r.curPan += (targetPan - r.curPan) * alpha;
        r.curCutoff += (targetCutoff - r.curCutoff) * alpha;
        if (Math.abs(targetGain - r.curGain) < 0.002) r.curGain = targetGain;
      }
      const sendGain = r.curGain < 0.003 ? 0 : r.curGain;
      const sendPan = r.curPan;
      const sendCutoff = Math.round(r.curCutoff);
      if (
        now - (r.lastSentAt || 0) >= 120 && (
          Math.abs(sendGain - r.lastSent) >= 0.012 ||
          Math.abs(sendPan - r.lastPan) >= 0.06 ||
          Math.abs(sendCutoff - r.lastCutoff) >= 180 ||
          ((sendGain < 0.003) !== (r.lastSent < 0.003))
        )
      ) {
        r.lastSentAt = now;
        r.lastSent = sendGain;
        r.lastPan = sendPan;
        r.lastCutoff = sendCutoff;
        r.onGain?.(sendGain, { ...path, pan: sendPan, cutoff: sendCutoff });
      }
    }
  }

  function playNoiseLayer({ buf, filterType = 'bandpass', freq = 500, endFreq = null, q = 1.2, attack = 0.004, dur = 0.08, gainVal = 0.15, dest, t }) {
    const buffer = buf || pinkBuf || noiseBuf;
    if (!buffer) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.Q.value = q;
    f.frequency.setValueAtTime(Math.max(20, freq), t);
    if (endFreq) f.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, gainVal), t + Math.min(attack, dur * 0.35));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(dest);
    const maxOffset = Math.max(0.01, (buffer.duration || 1.0) - dur - 0.05);
    src.start(t, Math.random() * maxOffset, dur + 0.02);
  }

  function playBurst({ freq, endFreq, dur, gainVal, q = 1, type = 'sine', noise = false, lpFreq = 1200, dest, t }) {
    if (noise) {
      playNoiseLayer({ buf: pinkBuf || noiseBuf, filterType: 'bandpass', freq, endFreq, q, dur, gainVal, dest, t });
      return;
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainVal, t + Math.min(0.01, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(dest);
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lpFreq;
    osc.connect(f);
    f.connect(g);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  function playEffect(type, pos, opts = {}) {
    if (!ctx || ctx.state !== 'running') return;
    const isSelf = !!opts.self;
    const vol = Math.max(0.05, Math.min(1.5, opts.intensity ?? 1));
    const maxDistance = opts.maxDistance ?? (type.startsWith('step_') ? 14 : 18);
    const t = ctx.currentTime;

    let dest = dryBus;
    let panner = null;
    let pathGain = 1;
    let cutoff = 20000;
    if (!isSelf && pos) {
      const path = computeAcousticPath(camera.position, pos, { ...env, maxDistance, ignoreOccluders: opts.ignoreOccluders });
      if (path.gain <= 0.005) return;
      pathGain = path.gain;
      cutoff = path.cutoff;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = cutoff;
      const g = ctx.createGain();
      g.gain.value = pathGain * vol;
      panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 2.6;
      panner.rolloffFactor = 0.38;
      panner.maxDistance = maxDistance;
      panner.positionX.value = path.virtualPos.x;
      panner.positionY.value = path.virtualPos.y;
      panner.positionZ.value = path.virtualPos.z;
      f.connect(g);
      g.connect(panner);
      panner.connect(dryBus);
      panner.connect(reverbInput);
      dest = f;
    } else {
      const g = ctx.createGain();
      g.gain.value = vol;
      g.connect(dryBus);
      g.connect(reverbInput);
      dest = g;
    }

    const isStep = type.startsWith('step_');
    const side = isStep ? ((stepParity ^= 1) ? 1.055 : 0.945) : 1;
    const r = (Math.random() * 0.10 + 0.95) * side;
    const toeDelay = 0.048 + Math.random() * 0.012;

    if (type === 'step_wood') {
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 165 * r, q: 1.45, attack: 0.003, dur: 0.046, gainVal: 0.36, dest, t });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 880 * r, q: 1.15, attack: 0.002, dur: 0.024, gainVal: 0.085, dest, t });
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 310 * r, q: 1.1, attack: 0.005, dur: 0.038, gainVal: 0.15, dest, t: t + toeDelay });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 1550 * r, q: 0.9, attack: 0.004, dur: 0.024, gainVal: 0.032, dest, t: t + toeDelay });
    } else if (type === 'step_stair') {
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 195 * r, q: 1.9, attack: 0.003, dur: 0.052, gainVal: 0.38, dest, t });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 1050 * r, q: 1.25, attack: 0.002, dur: 0.026, gainVal: 0.095, dest, t });
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 360 * r, q: 1.2, attack: 0.005, dur: 0.036, gainVal: 0.15, dest, t: t + toeDelay });
    } else if (type === 'step_stone') {
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 1450 * r, q: 1.7, attack: 0.0015, dur: 0.026, gainVal: 0.135, dest, t });
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 270 * r, q: 1.3, attack: 0.002, dur: 0.034, gainVal: 0.22, dest, t });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 2050 * r, q: 1.8, attack: 0.002, dur: 0.022, gainVal: 0.07, dest, t: t + toeDelay });
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 450 * r, q: 1.2, attack: 0.003, dur: 0.026, gainVal: 0.09, dest, t: t + toeDelay });
    } else if (type === 'step_rug') {
      playNoiseLayer({ buf: pinkBuf, filterType: 'lowpass', freq: 250 * r, q: 0.8, attack: 0.008, dur: 0.058, gainVal: 0.22, dest, t });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 760 * r, q: 0.7, attack: 0.008, dur: 0.052, gainVal: 0.052, dest, t: t + 0.044 });
    } else if (type === 'jump') {
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 210, endFreq: 360, q: 1.1, attack: 0.006, dur: 0.075, gainVal: 0.18, dest, t });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 1100, endFreq: 1550, q: 0.9, attack: 0.008, dur: 0.085, gainVal: 0.048, dest, t });
    } else if (type === 'land') {
      playNoiseLayer({ buf: pinkBuf, filterType: 'lowpass', freq: 185, q: 0.9, attack: 0.003, dur: 0.11, gainVal: 0.46, dest, t });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 720, q: 1.1, attack: 0.002, dur: 0.048, gainVal: 0.13, dest, t });
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 235, q: 1.2, attack: 0.004, dur: 0.06, gainVal: 0.22, dest, t: t + 0.034 });
    } else if (type === 'door_open') {
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 2550 * r, q: 3.4, attack: 0.0015, dur: 0.026, gainVal: 0.24, dest, t });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 1120 * r, q: 2.4, attack: 0.002, dur: 0.032, gainVal: 0.18, dest, t });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 1820 * r, q: 2.8, attack: 0.002, dur: 0.024, gainVal: 0.15, dest, t: t + 0.036 });
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 250, endFreq: 420, q: 1.5, attack: 0.045, dur: 0.28, gainVal: 0.28, dest, t: t + 0.045 });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 540 * r, endFreq: 690 * r, q: 6.5, attack: 0.04, dur: 0.21, gainVal: 0.06, dest, t: t + 0.06 });
    } else if (type === 'door_close') {
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 360, endFreq: 165, q: 1.2, attack: 0.03, dur: 0.145, gainVal: 0.24, dest, t });
      playNoiseLayer({ buf: pinkBuf, filterType: 'lowpass', freq: 175, q: 0.9, attack: 0.003, dur: 0.115, gainVal: 0.60, dest, t: t + 0.135 });
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 310 * r, q: 1.6, attack: 0.003, dur: 0.06, gainVal: 0.30, dest, t: t + 0.135 });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 2350 * r, q: 3.2, attack: 0.0015, dur: 0.030, gainVal: 0.26, dest, t: t + 0.152 });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 980 * r, q: 2.0, attack: 0.002, dur: 0.036, gainVal: 0.19, dest, t: t + 0.152 });
    } else if (type === 'hatch_open') {
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 1950 * r, q: 3.5, attack: 0.002, dur: 0.04, gainVal: 0.26, dest, t });
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 150, endFreq: 280, q: 1.5, attack: 0.04, dur: 0.34, gainVal: 0.38, dest, t: t + 0.04 });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 680 * r, endFreq: 840 * r, q: 4.0, attack: 0.04, dur: 0.24, gainVal: 0.10, dest, t: t + 0.04 });
    } else if (type === 'hatch_close') {
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 240, endFreq: 120, q: 1.3, attack: 0.03, dur: 0.22, gainVal: 0.30, dest, t });
      playNoiseLayer({ buf: pinkBuf, filterType: 'lowpass', freq: 135, q: 0.9, attack: 0.004, dur: 0.15, gainVal: 0.62, dest, t: t + 0.20 });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 900 * r, q: 2.4, attack: 0.002, dur: 0.05, gainVal: 0.22, dest, t: t + 0.21 });
    } else if (type === 'drawer_open' || type === 'drawer_slide') {
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 1220 * r, q: 2.0, attack: 0.002, dur: 0.024, gainVal: 0.16, dest, t });
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 340 * r, endFreq: 560 * r, q: 1.7, attack: 0.04, dur: 0.26, gainVal: 0.38, dest, t: t + 0.015 });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 1380 * r, endFreq: 1780 * r, q: 1.4, attack: 0.045, dur: 0.23, gainVal: 0.12, dest, t: t + 0.02 });
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 215 * r, q: 1.6, attack: 0.003, dur: 0.055, gainVal: 0.24, dest, t: t + 0.245 });
    } else if (type === 'drawer_close') {
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 520 * r, endFreq: 295 * r, q: 1.7, attack: 0.03, dur: 0.22, gainVal: 0.36, dest, t });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 1620 * r, endFreq: 1120 * r, q: 1.4, attack: 0.03, dur: 0.19, gainVal: 0.11, dest, t: t + 0.01 });
      playNoiseLayer({ buf: pinkBuf, filterType: 'lowpass', freq: 225, q: 0.9, attack: 0.003, dur: 0.09, gainVal: 0.48, dest, t: t + 0.205 });
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 460 * r, q: 1.9, attack: 0.003, dur: 0.048, gainVal: 0.24, dest, t: t + 0.205 });
    } else if (type === 'fridge_open' || type === 'fridge_door') {
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 230, endFreq: 520, q: 1.5, attack: 0.015, dur: 0.14, gainVal: 0.36, dest, t });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 1350, endFreq: 2150, q: 1.4, attack: 0.012, dur: 0.11, gainVal: 0.12, dest, t });
      playNoiseLayer({ buf: pinkBuf, filterType: 'lowpass', freq: 260, q: 0.8, attack: 0.03, dur: 0.16, gainVal: 0.20, dest, t: t + 0.06 });
    } else if (type === 'fridge_close') {
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 260, endFreq: 130, q: 1.1, attack: 0.03, dur: 0.14, gainVal: 0.24, dest, t });
      playNoiseLayer({ buf: pinkBuf, filterType: 'lowpass', freq: 155, q: 0.9, attack: 0.004, dur: 0.115, gainVal: 0.54, dest, t: t + 0.125 });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 920 * r, q: 1.8, attack: 0.002, dur: 0.038, gainVal: 0.15, dest, t: t + 0.14 });
    } else if (type === 'safe_open' || type === 'safe_door') {
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 2400 * r, q: 4.5, attack: 0.002, dur: 0.04, gainVal: 0.28, dest, t });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 1620 * r, q: 3.8, attack: 0.002, dur: 0.048, gainVal: 0.26, dest, t: t + 0.055 });
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 180, endFreq: 295, q: 1.6, attack: 0.04, dur: 0.26, gainVal: 0.34, dest, t: t + 0.08 });
    } else if (type === 'safe_close') {
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 240, endFreq: 120, q: 1.4, attack: 0.03, dur: 0.18, gainVal: 0.28, dest, t });
      playNoiseLayer({ buf: pinkBuf, filterType: 'lowpass', freq: 145, q: 1.0, attack: 0.003, dur: 0.14, gainVal: 0.62, dest, t: t + 0.16 });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 1920 * r, q: 4.0, attack: 0.002, dur: 0.045, gainVal: 0.30, dest, t: t + 0.185 });
    } else if (type === 'gallery_open') {
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 3150 * r, q: 4.0, attack: 0.0015, dur: 0.026, gainVal: 0.22, dest, t });
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 340, endFreq: 520, q: 1.3, attack: 0.03, dur: 0.20, gainVal: 0.20, dest, t: t + 0.03 });
    } else if (type === 'gallery_close') {
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 420, endFreq: 220, q: 1.2, attack: 0.025, dur: 0.14, gainVal: 0.18, dest, t });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 2850 * r, q: 4.2, attack: 0.0015, dur: 0.03, gainVal: 0.24, dest, t: t + 0.13 });
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 420 * r, q: 1.6, attack: 0.003, dur: 0.045, gainVal: 0.20, dest, t: t + 0.13 });
    } else if (type === 'bin_open') {
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 1550 * r, q: 2.2, attack: 0.002, dur: 0.038, gainVal: 0.22, dest, t });
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 520 * r, q: 2.0, attack: 0.004, dur: 0.07, gainVal: 0.24, dest, t });
    } else if (type === 'bin_close') {
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 440 * r, q: 2.0, attack: 0.003, dur: 0.07, gainVal: 0.28, dest, t });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 1720 * r, q: 2.4, attack: 0.002, dur: 0.036, gainVal: 0.22, dest, t: t + 0.04 });
    } else if (type === 'pickup') {
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 920 * r, endFreq: 1380 * r, q: 1.6, attack: 0.004, dur: 0.065, gainVal: 0.09, dest, t });
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 420 * r, q: 1.4, attack: 0.003, dur: 0.045, gainVal: 0.10, dest, t });
    } else if (type === 'place') {
      playNoiseLayer({ buf: pinkBuf, filterType: 'lowpass', freq: 240 * r, q: 0.9, attack: 0.003, dur: 0.08, gainVal: 0.24, dest, t });
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 980 * r, q: 1.5, attack: 0.002, dur: 0.03, gainVal: 0.08, dest, t });
    } else if (type === 'impact_paper') {
      playNoiseLayer({ buf: whiteBuf, filterType: 'bandpass', freq: 1750 * r, q: 1.4, attack: 0.004, dur: 0.065, gainVal: 0.09, dest, t });
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 650 * r, q: 1.2, attack: 0.004, dur: 0.055, gainVal: 0.06, dest, t });
    } else if (type === 'impact_packet') {
      playNoiseLayer({ buf: pinkBuf, filterType: 'lowpass', freq: 160 * r, q: 0.9, attack: 0.003, dur: 0.14, gainVal: 0.42, dest, t });
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 380 * r, q: 1.2, attack: 0.004, dur: 0.09, gainVal: 0.18, dest, t });
    } else if (type === 'impact_audio' || type === 'impact_video') {
      playBurst({ freq: (type === 'impact_video' ? 560 : 720) * r, endFreq: 240, dur: 0.09, gainVal: 0.12, type: 'triangle', lpFreq: 1500, dest, t });
      playNoiseLayer({ buf: pinkBuf, filterType: 'bandpass', freq: 320 * r, q: 1.4, attack: 0.003, dur: 0.065, gainVal: 0.16, dest, t });
    } else {
      playNoiseLayer({ buf: pinkBuf, filterType: 'lowpass', freq: 260 * r, q: 0.9, attack: 0.003, dur: 0.09, gainVal: 0.24, dest, t });
    }
  }

  return {
    unlock,
    attachMediaElement,
    setMediaPositionGetter,
    registerRemoteSource,
    setVinylSpinning,
    playEffect,
    update,
  };
}
