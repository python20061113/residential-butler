import * as T from './vendor/three.module.js';

const pi = Math.PI;
const fabricCache = new Map();
const textureCache = new Map();

function lightenHex(hex, amount = 0.28) {
  const c = new T.Color(hex);
  const w = new T.Color('#f8f3ea');
  return c.lerp(w, amount);
}

function makeFabricTextures(type, baseHex) {
  const key = `${type}:${baseHex}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const size = 256;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = colCanvas.height = size;
  const cctx = colCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d');

  const base = new T.Color(baseHex);
  const rgb = (mul = 1, add = 0) => {
    const r = Math.max(0, Math.min(255, Math.round(base.r * 255 * mul + add)));
    const g = Math.max(0, Math.min(255, Math.round(base.g * 255 * mul + add)));
    const b = Math.max(0, Math.min(255, Math.round(base.b * 255 * mul + add)));
    return `rgb(${r},${g},${b})`;
  };

  cctx.fillStyle = rgb(1);
  cctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Deterministic pseudo-random helper
  let s = 1337;
  const rand = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };

  if (type === 'knit') {
    // Chunky ribbed V-stitch cable knit
    const cols = 16;
    const rows = 20;
    const cw = size / cols;
    const rh = size / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cw;
        const y = r * rh;
        const rib = c % 2 === 0 ? 1.07 : 0.90;
        // Left & right V-stitch loops
        cctx.strokeStyle = rgb(rib * 1.06, 8);
        cctx.lineWidth = cw * 0.28;
        cctx.lineCap = 'round';
        cctx.beginPath();
        cctx.moveTo(x + cw * 0.16, y + rh * 0.12);
        cctx.lineTo(x + cw * 0.46, y + rh * 0.92);
        cctx.stroke();

        cctx.strokeStyle = rgb(rib * 0.92, -4);
        cctx.beginPath();
        cctx.moveTo(x + cw * 0.84, y + rh * 0.12);
        cctx.lineTo(x + cw * 0.54, y + rh * 0.92);
        cctx.stroke();

        const bVal = c % 2 === 0 ? 225 : 150;
        bctx.strokeStyle = `rgb(${bVal},${bVal},${bVal})`;
        bctx.lineWidth = cw * 0.30;
        bctx.lineCap = 'round';
        bctx.beginPath();
        bctx.moveTo(x + cw * 0.18, y + rh * 0.15);
        bctx.lineTo(x + cw * 0.46, y + rh * 0.90);
        bctx.moveTo(x + cw * 0.82, y + rh * 0.15);
        bctx.lineTo(x + cw * 0.54, y + rh * 0.90);
        bctx.stroke();
      }
    }
    // Subtle fuzzy yarn micro-grain
    for (let i = 0; i < 650; i++) {
      const x = rand() * size, y = rand() * size;
      cctx.fillStyle = rand() > 0.5 ? 'rgba(255,250,240,0.06)' : 'rgba(20,14,10,0.07)';
      cctx.fillRect(x, y, 2, 1.5);
    }
  } else if (type === 'linen') {
    // Organic warp/weft slub crosshatch
    for (let y = 0; y < size; y += 4) {
      const slub = rand() * 0.12 - 0.06;
      cctx.fillStyle = rgb(1 + slub);
      cctx.fillRect(0, y, size, 2 + (rand() > 0.8 ? 1 : 0));
      const bv = Math.round(135 + slub * 380);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(0, y, size, 2);
    }
    for (let x = 0; x < size; x += 4) {
      const slub = rand() * 0.14 - 0.07;
      cctx.fillStyle = `rgba(${slub > 0 ? '255,248,236' : '24,18,12'},${Math.abs(slub) * 1.4})`;
      cctx.fillRect(x, 0, 2, size);
      const bv = Math.round(115 + slub * 420);
      bctx.fillStyle = `rgba(${bv},${bv},${bv},0.65)`;
      bctx.fillRect(x, 0, 2, size);
    }
  } else if (type === 'wool') {
    // Diagonal brushed twill weave
    cctx.lineWidth = 3;
    bctx.lineWidth = 3;
    for (let i = -size; i < size * 2; i += 6) {
      const v = rand() * 0.10 - 0.05;
      cctx.strokeStyle = rgb(0.95 + v);
      cctx.beginPath();
      cctx.moveTo(i, 0);
      cctx.lineTo(i + size, size);
      cctx.stroke();

      const bv = Math.round(148 + v * 280);
      bctx.strokeStyle = `rgb(${bv},${bv},${bv})`;
      bctx.beginPath();
      bctx.moveTo(i, 0);
      bctx.lineTo(i + size, size);
      bctx.stroke();
    }
    for (let i = 0; i < 900; i++) {
      const x = rand() * size, y = rand() * size;
      cctx.fillStyle = rand() > 0.5 ? 'rgba(255,252,246,0.06)' : 'rgba(18,15,12,0.08)';
      cctx.fillRect(x, y, 1.5 + rand() * 2, 1.2);
    }
  } else if (type === 'velvet') {
    // Soft plush chenille / velvet directional nap
    for (let i = 0; i < 1400; i++) {
      const x = rand() * size, y = rand() * size;
      const bright = rand() > 0.5;
      cctx.fillStyle = bright ? 'rgba(255,250,242,0.06)' : 'rgba(10,18,16,0.08)';
      cctx.fillRect(x, y, 4 + rand() * 8, 2);
      bctx.fillStyle = bright ? 'rgba(185,185,185,0.18)' : 'rgba(90,90,90,0.18)';
      bctx.fillRect(x, y, 4, 2);
    }
  } else if (type === 'silk') {
    // Smooth fine satin sheen bands
    for (let y = 0; y < size; y += 2) {
      const wave = Math.sin((y / size) * pi * 6) * 0.05;
      cctx.fillStyle = rgb(1 + wave);
      cctx.fillRect(0, y, size, 2);
    }
    bctx.fillStyle = '#848484';
    bctx.fillRect(0, 0, size, size);
  } else {
    // Crisp oxford cotton micro-basketweave
    for (let y = 0; y < size; y += 4) {
      for (let x = 0; x < size; x += 4) {
        const checker = ((x / 4) + (y / 4)) % 2 === 0;
        cctx.fillStyle = rgb(checker ? 1.04 : 0.94);
        cctx.fillRect(x, y, 4, 4);
        bctx.fillStyle = checker ? '#9e9e9e' : '#686868';
        bctx.fillRect(x, y, 4, 4);
      }
    }
  }

  const map = new T.CanvasTexture(colCanvas);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.set(type === 'knit' ? 2.2 : 2.6, type === 'knit' ? 2.2 : 2.6);
  map.anisotropy = 4;

  const bumpMap = new T.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = T.RepeatWrapping;
  bumpMap.repeat.copy(map.repeat);
  bumpMap.anisotropy = 4;

  const pair = { map, bumpMap };
  textureCache.set(key, pair);
  return pair;
}

export function makeFabricMat(type = 'cotton', baseHex = '#d8cbb4', opts = {}) {
  const key = `${type}:${baseHex}:${opts.side || 'double'}`;
  if (fabricCache.has(key)) return fabricCache.get(key);

  const { map, bumpMap } = makeFabricTextures(type, baseHex);
  const spec = {
    knit: { roughness: 0.96, sheen: 0.78, sheenRoughness: 0.85, bumpScale: 0.015 },
    linen: { roughness: 0.92, sheen: 0.58, sheenRoughness: 0.76, bumpScale: 0.011 },
    wool: { roughness: 0.94, sheen: 0.68, sheenRoughness: 0.80, bumpScale: 0.012 },
    cotton: { roughness: 0.88, sheen: 0.52, sheenRoughness: 0.72, bumpScale: 0.008 },
    velvet: { roughness: 0.86, sheen: 0.92, sheenRoughness: 0.48, bumpScale: 0.009 },
    silk: { roughness: 0.52, sheen: 0.82, sheenRoughness: 0.34, bumpScale: 0.004 },
  }[type] || { roughness: 0.90, sheen: 0.58, sheenRoughness: 0.75, bumpScale: 0.009 };

  const mat = new T.MeshPhysicalMaterial({
    color: '#ffffff',
    map,
    bumpMap,
    bumpScale: spec.bumpScale,
    roughness: spec.roughness,
    metalness: 0,
    sheen: spec.sheen,
    sheenRoughness: spec.sheenRoughness,
    sheenColor: lightenHex(baseHex, type === 'silk' ? 0.38 : 0.25),
    side: opts.side === 'front' ? T.FrontSide : T.DoubleSide,
  });
  fabricCache.set(key, mat);
  return mat;
}

// =========================================================================
// HANGER & SCULPTED HANGING GARMENTS
// =========================================================================
export function buildHanger(mats = {}, hasCrossbar = false) {
  const g = new T.Group();
  const brass = mats.brass || new T.MeshStandardMaterial({ color: '#c89f54', roughness: 0.26, metalness: 0.84 });
  const walnut = mats.walnut || new T.MeshStandardMaterial({ color: '#5d3e28', roughness: 0.48, metalness: 0.04 });

  // Curved brass hook wrapping cleanly around rod at (0, 0, 0)
  const hookCurve = new T.CatmullRomCurve3([
    new T.Vector3(0, -0.012, 0.022),
    new T.Vector3(0, 0.020, 0.018),
    new T.Vector3(0, 0.024, -0.008),
    new T.Vector3(0, 0.002, -0.022),
    new T.Vector3(0, -0.032, -0.004),
    new T.Vector3(0, -0.072, 0),
  ]);
  const hook = new T.Mesh(new T.TubeGeometry(hookCurve, 18, 0.0032, 8, false), brass);
  g.add(hook);

  // Arched contoured wooden shoulder bar along Z axis (garments hang parallel to Z, spaced along X)
  const barCurve = new T.CatmullRomCurve3([
    new T.Vector3(0, -0.148, -0.195),
    new T.Vector3(0, -0.105, -0.115),
    new T.Vector3(0, -0.074, 0),
    new T.Vector3(0, -0.105, 0.115),
    new T.Vector3(0, -0.148, 0.195),
  ]);
  const bar = new T.Mesh(new T.TubeGeometry(barCurve, 20, 0.0095, 10, false), walnut);
  g.add(bar);

  if (hasCrossbar) {
    const cross = new T.Mesh(new T.CylinderGeometry(0.0065, 0.0065, 0.35, 10), walnut);
    cross.rotation.x = pi / 2;
    cross.position.set(0, -0.155, 0);
    g.add(cross);
  }
  return g;
}

function makeDrapedTorsoGeometry(len, shoulderHalfZ, hemHalfZ, depthX, pleats, flarePow = 1.0, seed = 0) {
  const geo = new T.CylinderGeometry(1, 1, len, 28, 16, true);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const ox = pos.getX(i);
    const oy = pos.getY(i); // +len/2 top -> -len/2 bottom
    const oz = pos.getZ(i);
    const theta = Math.atan2(oz, ox);
    const v = 0.5 - oy / len; // 0 = shoulder top, 1 = bottom hem

    // Soft shoulder slope near top, gentle taper or A-line flare downward
    const shoulderArch = v < 0.12 ? 0.72 + 0.28 * Math.sin((v / 0.12) * pi * 0.5) : 1.0;
    const widthProfile = T.MathUtils.lerp(shoulderHalfZ, hemHalfZ, Math.pow(v, flarePow)) * shoulderArch;
    const chestThick = depthX * (0.48 + 0.52 * Math.sin(Math.min(1, v * 1.45) * pi * 0.65));

    // Organic vertical gravity pleats deepening toward hem
    const pleatAmp = (0.007 + 0.018 * v * v);
    const pleat = Math.sin(theta * pleats + seed * 1.7 + v * 1.2) * pleatAmp
      + Math.cos(theta * (pleats - 2) - seed) * pleatAmp * 0.45;

    // Gentle side-shoulder curve
    const slopeDrop = v < 0.18 ? -Math.abs(Math.sin(theta)) * 0.044 * (1 - v / 0.18) : 0;
    const hemWave = v > 0.85 ? Math.sin(theta * 3 + seed) * 0.012 * ((v - 0.85) / 0.15) : 0;

    pos.setXYZ(
      i,
      Math.cos(theta) * (chestThick + pleat),
      oy + slopeDrop + hemWave,
      Math.sin(theta) * (widthProfile + pleat * 0.6),
    );
  }
  geo.computeVertexNormals();
  return geo;
}

function makeSleeveGeometry(side, len, topR, botR, seed = 0) {
  const curve = new T.CatmullRomCurve3([
    new T.Vector3(0.0, -0.132, side * 0.156),
    new T.Vector3(0.008 * Math.sin(seed), -0.132 - len * 0.30, side * 0.194),
    new T.Vector3(-0.006 * Math.cos(seed), -0.132 - len * 0.66, side * 0.188),
    new T.Vector3(0.004, -0.132 - len, side * 0.175),
  ]);
  const geo = new T.TubeGeometry(curve, 14, 1, 12, false);
  const pos = geo.attributes.position;
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const center = curve.getPointAt(t);
    const rad = T.MathUtils.lerp(topR, botR, t) * (1 + 0.06 * Math.sin(t * pi * 3 + seed));
    for (let j = 0; j <= 12; j++) {
      const idx = i * 13 + j;
      const dx = (pos.getX(idx) - center.x) * rad * 0.78;
      const dy = (pos.getY(idx) - center.y) * rad * 0.92;
      const dz = (pos.getZ(idx) - center.z) * rad * 1.04;
      pos.setXYZ(idx, center.x + dx, center.y + dy, center.z + dz);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildHangingGarment(spec = {}, mats = {}) {
  const {
    kind = 'shirt',
    fabricType = 'cotton',
    color = '#e8e4dc',
    accentColor = null,
    seed = 0,
  } = spec;

  const g = new T.Group();
  const isTrousers = kind === 'trousers';
  g.add(buildHanger(mats, isTrousers));

  const mat = makeFabricMat(fabricType, color);
  const trimMat = accentColor ? makeFabricMat(fabricType === 'silk' ? 'silk' : 'cotton', accentColor) : mat;
  const buttonMat = new T.MeshStandardMaterial({ color: '#efe9dd', roughness: 0.32, metalness: 0.08 });

  if (isTrousers) {
    // Draped trousers folded cleanly over the wooden crossbar at y = -0.155
    for (const side of [-1, 1]) {
      const zOff = side * 0.072;
      const legCurve = new T.CatmullRomCurve3([
        new T.Vector3(-0.022, -0.78, zOff),
        new T.Vector3(-0.018, -0.45, zOff + side * 0.006),
        new T.Vector3(-0.016, -0.18, zOff),
        new T.Vector3(0.0, -0.145, zOff),
        new T.Vector3(0.018, -0.18, zOff),
        new T.Vector3(0.020, -0.46, zOff - side * 0.004),
        new T.Vector3(0.024, -0.74, zOff),
      ]);
      const geo = new T.TubeGeometry(legCurve, 26, 0.018, 12, false);
      const pos = geo.attributes.position;
      for (let i = 0; i <= 26; i++) {
        const t = i / 26;
        const center = legCurve.getPointAt(t);
        const foldPinch = Math.abs(t - 0.5) < 0.08 ? 0.85 : 1.0;
        const widthZ = 0.070 * (0.85 + 0.15 * Math.sin(t * pi));
        for (let j = 0; j <= 12; j++) {
          const idx = i * 13 + j;
          const dx = (pos.getX(idx) - center.x) * foldPinch * 0.72;
          const dy = (pos.getY(idx) - center.y) * 0.9;
          const dz = (pos.getZ(idx) - center.z) * (widthZ / 0.018);
          pos.setXYZ(idx, center.x + dx, center.y + dy, center.z + dz);
        }
      }
      geo.computeVertexNormals();
      const leg = new T.Mesh(geo, mat);
      leg.castShadow = true;
      g.add(leg);
    }
    return g;
  }

  const len = kind === 'coat' ? 0.96 : kind === 'dress' ? 1.04 : kind === 'blazer' ? 0.72 : kind === 'cardigan' ? 0.66 : 0.68;
  const hemHalfZ = kind === 'dress' ? 0.255 : kind === 'coat' ? 0.215 : 0.185;
  const depthX = kind === 'coat' ? 0.064 : kind === 'blazer' ? 0.056 : kind === 'dress' ? 0.058 : 0.044;
  const pleats = kind === 'dress' ? 9 : kind === 'coat' ? 6 : 5;
  const flarePow = kind === 'dress' ? 1.45 : 1.0;

  const torsoGeo = makeDrapedTorsoGeometry(len, 0.188, hemHalfZ, depthX, pleats, flarePow, seed);
  const torso = new T.Mesh(torsoGeo, mat);
  torso.position.y = -0.095 - len * 0.5;
  torso.castShadow = true;
  g.add(torso);

  // Soft contoured collar / neckline
  const collar = new T.Mesh(new T.TorusGeometry(0.056, kind === 'coat' ? 0.014 : 0.010, 10, 22, pi * 1.65), trimMat);
  collar.rotation.set(pi / 2, 0.2, pi * 0.68);
  collar.scale.set(0.75, 1.15, 0.85);
  collar.position.set(0, -0.085, 0);
  g.add(collar);

  // Subtle shoulder yoke cap sealing the top silhouette smoothly
  const shoulderCap = new T.Mesh(new T.CylinderGeometry(0.055, 0.145, 0.045, 18), mat);
  shoulderCap.scale.set(depthX / 0.145 * 0.88, 1, 1.28);
  shoulderCap.position.y = -0.105;
  g.add(shoulderCap);

  // Separate draped sleeves hanging naturally down both sides with rounded shoulder caps
  if (kind !== 'dress') {
    const sleeveLen = kind === 'coat' ? 0.54 : kind === 'blazer' ? 0.48 : 0.46;
    const topR = kind === 'coat' ? 0.056 : 0.044;
    const botR = kind === 'coat' ? 0.042 : 0.031;
    for (const side of [-1, 1]) {
      const shoulder = new T.Mesh(new T.SphereGeometry(topR * 0.92, 14, 10), mat);
      shoulder.scale.set(0.76, 0.92, 1.08);
      shoulder.position.set(0, -0.145, side * 0.158);
      g.add(shoulder);
      const sleeve = new T.Mesh(makeSleeveGeometry(side, sleeveLen, topR, botR, seed + side), mat);
      sleeve.castShadow = true;
      g.add(sleeve);
    }
  } else {
    // Subtle tapered shoulder straps / soft fitted cap shoulders for the dress
    for (const side of [-1, 1]) {
      const cap = new T.Mesh(new T.CylinderGeometry(0.028, 0.042, 0.075, 14), mat);
      cap.scale.set(0.76, 1, 1.05);
      cap.position.set(0, -0.145, side * 0.162);
      cap.rotation.x = side * 0.22;
      g.add(cap);
    }
  }

  // Front placket seam + horn/pearl buttons for shirts, blazers, coats, cardigans
  if (['shirt', 'blazer', 'coat', 'cardigan'].includes(kind)) {
    const btnCount = kind === 'shirt' ? 5 : kind === 'coat' ? 3 : 4;
    for (let i = 0; i < btnCount; i++) {
      const t = i / Math.max(1, btnCount - 1);
      const y = -0.19 - t * (len * 0.62);
      const b = new T.Mesh(new T.SphereGeometry(kind === 'coat' ? 0.008 : 0.0055, 8, 6), buttonMat);
      b.scale.set(0.5, 1, 1);
      b.position.set(depthX * 0.96, y, 0);
      g.add(b);
    }
  }

  // Gentle natural rotation variety on the rod so garments don't look cloned
  g.rotation.y = (Math.sin(seed * 3.1) * 0.08);
  return g;
}

// =========================================================================
// DEFORMABLE FOLDABLE GARMENTS (Folded Stack <-> Billowing Flight <-> Crumpled Heap)
// =========================================================================
function buildCrumpledArray(baseUV, seed, messyW, messyH, messyD) {
  const out = new Float32Array(baseUV.length);
  const p1 = seed * 1.37;
  const p2 = seed * 2.13 + 0.9;
  const p3 = seed * 0.79 + 2.4;
  for (let i = 0; i < baseUV.length; i += 3) {
    const u = baseUV[i];     // -1 .. 1 (x)
    const t = baseUV[i + 1]; // -1 .. 1 (thickness y)
    const v = baseUV[i + 2]; // -1 .. 1 (z)
    const r = Math.hypot(u, v);
    const twist = (0.38 * Math.sin(p1) + 0.25 * (1 - Math.min(1, r))) * (0.4 + 0.6 * r);
    const cu = Math.cos(twist), su = Math.sin(twist);
    const ru = u * cu - v * su;
    const rv = u * su + v * cu;

    // Bunched cloth waves & slumped asymmetric folds
    const bunch =
      Math.sin(u * 3.2 + p1) * Math.cos(v * 2.6 + p2) * 0.028 +
      Math.sin((u + v) * 4.4 - p3) * 0.016 +
      Math.cos((u - v * 1.3) * 5.2 + p1 * 0.5) * 0.010;
    const cornerFlap = Math.max(0, r - 0.65) * (0.045 * Math.sin(u * 3.5 + v * 2.8 + p2));
    const spread = 1 + 0.16 * Math.sin(v * 2.4 + p1) + 0.12 * Math.cos(u * 2.9 - p2);

    const x = ru * (messyW * 0.5) * spread + Math.sin(v * 2.2 + p3) * 0.026;
    const z = rv * (messyD * 0.5) * (1 + 0.14 * Math.cos(u * 2.7 + p2)) + Math.cos(u * 2.1 - p1) * 0.022;

    const thick = (0.010 + 0.012 * (0.5 + 0.5 * Math.sin(u * 3.8 + p2))) * (0.35 + 0.65 * Math.max(0, 1 - r * 0.45));
    const dome = Math.max(0, 1 - r * r * 0.52) * (messyH * 0.58);
    let y = 0.004 + dome + bunch + cornerFlap + (t * 0.5 + 0.5) * thick;
    // Clamp underside softly above floor (never clip underneath y=0)
    if (y < 0.002 + (t > 0 ? 0.008 : 0)) y = 0.002 + (t > 0 ? 0.008 : 0);

    out[i] = x;
    out[i + 1] = y;
    out[i + 2] = z;
  }
  return out;
}

function mergePartArrays(parts) {
  let totalVerts = 0;
  let totalIdx = 0;
  for (const p of parts) {
    totalVerts += p.folded.length / 3;
    totalIdx += p.index.length;
  }
  const foldedPos = new Float32Array(totalVerts * 3);
  const openPos = new Float32Array(totalVerts * 3);
  const baseUV = new Float32Array(totalVerts * 3);
  const uv2d = new Float32Array(totalVerts * 2);
  const index = new Uint32Array(totalIdx);

  let vOff = 0, iOff = 0;
  for (const p of parts) {
    const n = p.folded.length / 3;
    foldedPos.set(p.folded, vOff * 3);
    openPos.set(p.open, vOff * 3);
    baseUV.set(p.uv3, vOff * 3);
    uv2d.set(p.uv2, vOff * 2);
    for (let k = 0; k < p.index.length; k++) index[iOff + k] = p.index[k] + vOff;
    vOff += n;
    iOff += p.index.length;
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(new Float32Array(foldedPos), 3));
  geo.setAttribute('uv', new T.BufferAttribute(uv2d, 2));
  geo.setIndex(new T.BufferAttribute(index, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return { geo, foldedPos, openPos, baseUV, count: totalVerts };
}

function makeSubdividedPart(sx, sy, sz, mapFn) {
  const box = new T.BoxGeometry(2, 2, 2, sx, sy, sz);
  const pos = box.attributes.position;
  const n = pos.count;
  const folded = new Float32Array(n * 3);
  const open = new Float32Array(n * 3);
  const uv3 = new Float32Array(n * 3);
  const uv2 = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const u = pos.getX(i), t = pos.getY(i), v = pos.getZ(i);
    const { fx, fy, fz, ox, oy, oz, au, av, uu, vv } = mapFn(u, t, v);
    const bi = i * 3;
    folded[bi] = fx; folded[bi + 1] = fy; folded[bi + 2] = fz;
    open[bi] = ox; open[bi + 1] = oy; open[bi + 2] = oz;
    uv3[bi] = au; uv3[bi + 1] = t; uv3[bi + 2] = av;
    uv2[i * 2] = uu; uv2[i * 2 + 1] = vv;
  }
  const idx = box.index.array;
  const index = new Uint32Array(idx.length);
  index.set(idx);
  box.dispose();
  return { folded, open, uv3, uv2, index };
}

function buildGarmentGeometry(kind, w, h, d, openW, openD) {
  if (kind === 'blanket') {
    return mergePartArrays([
      makeSubdividedPart(14, 3, 12, (u, t, v) => {
        const edgeU = Math.pow(Math.max(0.02, 1 - Math.pow(Math.abs(u), 3.6)), 0.34);
        const edgeV = Math.pow(Math.max(0.02, 1 - Math.pow(Math.abs(v), 3.6)), 0.34);
        const halfT = (h * 0.5) * (0.28 + 0.72 * edgeU * edgeV);
        const ridge = 0.007 * Math.exp(-Math.pow(v + 0.12, 2) * 16) * (t > 0 ? 1 : 0);
        return {
          fx: u * w * 0.5, fy: Math.max(0.001, h * 0.5 + 0.001 + t * halfT + ridge), fz: v * d * 0.5,
          ox: u * openW * 0.5, oy: 0.024 + t * 0.007 + Math.sin(u * 2.2) * 0.012, oz: v * openD * 0.5,
          au: u, av: v, uu: (u + 1) * 0.5, vv: (v + 1) * 0.5,
        };
      }),
    ]);
  }

  if (kind === 'trousers') {
    const parts = [];
    // Waistband
    parts.push(makeSubdividedPart(10, 2, 3, (u, t, v) => ({
      fx: u * w * 0.48,
      fy: Math.max(0.002, h * 0.52 + t * (h * 0.38)),
      fz: -d * 0.34 + v * (d * 0.16),
      ox: u * 0.185,
      oy: 0.026 + t * 0.016,
      oz: -0.34 + v * 0.055,
      au: u * 0.65, av: -0.9 + v * 0.15, uu: (u + 1) * 0.5, vv: (v + 1) * 0.12,
    })));
    // Left & Right distinct trouser legs
    for (const side of [-1, 1]) {
      parts.push(makeSubdividedPart(5, 2, 12, (u, t, v) => {
        const s = (v + 1) * 0.5; // 0 hip .. 1 ankle cuff
        const legHalfW = T.MathUtils.lerp(0.092, 0.068, s);
        const legX = side * T.MathUtils.lerp(0.095, 0.118, s) + u * legHalfW;
        const round = Math.pow(Math.max(0.05, 1 - u * u * 0.72), 0.45);
        return {
          fx: side * (w * 0.22) + u * (w * 0.23),
          fy: Math.max(0.002, h * 0.46 + t * (h * 0.36 * (0.45 + 0.55 * round))),
          fz: -d * 0.28 + s * (d * 0.74),
          ox: legX,
          oy: 0.026 + t * 0.017 * (0.35 + 0.65 * round) + Math.sin(s * pi) * 0.008,
          oz: -0.29 + s * 0.68,
          au: side * 0.38 + u * 0.32, av: -0.7 + s * 1.65,
          uu: (u + 1) * 0.25 + (side > 0 ? 0.5 : 0), vv: 0.12 + s * 0.88,
        };
      }));
    }
    return mergePartArrays(parts);
  }

  if (kind === 'dress') {
    const parts = [];
    // Fitted bodice + flared pleated A-line skirt
    parts.push(makeSubdividedPart(14, 2, 16, (u, t, v) => {
      const s = (v + 1) * 0.5; // 0 neckline .. 1 hem
      const neckDip = (s < 0.16 && Math.abs(u) < 0.40) ? (1 - s / 0.16) * (1 - Math.abs(u) / 0.40) * 0.075 : 0;
      const halfWidth = s < 0.38
        ? T.MathUtils.lerp(0.16, 0.135, s / 0.38)
        : T.MathUtils.lerp(0.135, 0.34, Math.pow((s - 0.38) / 0.62, 1.15));
      const pleat = s > 0.36 ? Math.sin(u * 10) * 0.016 * ((s - 0.36) / 0.64) : 0;
      const round = Math.pow(Math.max(0.05, 1 - u * u * 0.68), 0.42);
      const edgeU = Math.pow(Math.max(0.04, 1 - Math.pow(Math.abs(u), 3.4)), 0.35);
      const edgeV = Math.pow(Math.max(0.04, 1 - Math.pow(Math.abs(v), 3.4)), 0.35);
      return {
        fx: u * w * 0.48,
        fy: Math.max(0.002, h * 0.50 + t * (h * 0.42 * (0.3 + 0.7 * edgeU * edgeV))),
        fz: v * d * 0.48,
        ox: u * halfWidth,
        oy: 0.025 + t * (0.015 * (0.35 + 0.65 * round)) + pleat,
        oz: -0.39 + s * 0.78 + neckDip,
        au: u * (0.6 + 0.45 * s), av: v, uu: (u + 1) * 0.5, vv: s,
      };
    }));
    // Soft cap sleeves on both shoulders
    for (const side of [-1, 1]) {
      parts.push(makeSubdividedPart(4, 2, 3, (u, t, v) => {
        const s = (u * side + 1) * 0.5;
        return {
          fx: side * (w * 0.24) + u * 0.045,
          fy: h * 0.22 + t * 0.008,
          fz: -d * 0.16 + v * 0.045,
          ox: side * (0.145 + s * 0.075),
          oy: 0.028 + t * 0.012,
          oz: -0.34 + v * 0.055 + s * 0.04,
          au: side * (0.6 + s * 0.35), av: -0.82 + v * 0.12,
          uu: (u + 1) * 0.2, vv: (v + 1) * 0.2,
        };
      }));
    }
    return mergePartArrays(parts);
  }

  // Default: shirt / sweater / cardigan / blazer / coat — TORSO + 2 DISTINCT SLEEVES + COLLAR!
  const isLong = kind === 'coat';
  const torsoLen = isLong ? 0.66 : 0.48;
  const torsoW = isLong ? 0.205 : 0.185;
  const slLen = isLong ? 0.32 : kind === 'shirt' ? 0.24 : 0.28;
  const parts = [];

  // 1. Torso with curved neckline cutout
  parts.push(makeSubdividedPart(12, 2, 12, (u, t, v) => {
    const s = (v + 1) * 0.5; // 0 shoulders .. 1 hem
    const neckDip = (s < 0.18 && Math.abs(u) < 0.42) ? (1 - s / 0.18) * (1 - Math.abs(u) / 0.42) * 0.075 : 0;
    const hemFlare = isLong ? 1.0 + s * 0.14 : 0.96 + (1 - s) * 0.06;
    const edgeU = Math.pow(Math.max(0.04, 1 - Math.pow(Math.abs(u), 3.4)), 0.34);
    const edgeV = Math.pow(Math.max(0.04, 1 - Math.pow(Math.abs(v), 3.4)), 0.34);
    const round = Math.pow(Math.max(0.06, 1 - u * u * 0.62), 0.42);
    return {
      fx: u * w * 0.49,
      fy: Math.max(0.002, h * 0.54 + t * (h * 0.38 * (0.3 + 0.7 * edgeU * edgeV)) + (s < 0.25 && t > 0 ? 0.004 : 0)),
      fz: v * d * 0.48,
      ox: u * torsoW * hemFlare,
      oy: 0.028 + t * (0.017 * (0.35 + 0.65 * round)),
      oz: -torsoLen * 0.5 + s * torsoLen + neckDip,
      au: u * 0.62, av: v * 0.88, uu: (u + 1) * 0.5, vv: s,
    };
  }));

  // 2. Two distinct angled sleeves extending outward from the shoulders (tucked inside when folded!)
  for (const side of [-1, 1]) {
    parts.push(makeSubdividedPart(7, 2, 4, (u, t, v) => {
      const s = (u * side + 1) * 0.5; // 0 shoulder seam .. 1 cuff
      const cuffR = T.MathUtils.lerp(0.076, 0.048, s);
      const ang = 0.58; // angled naturally downward & outward like a real shirt/coat!
      const sx = side * (torsoW * 0.90 + s * Math.cos(ang) * slLen);
      const sz = -torsoLen * 0.42 + s * Math.sin(ang) * slLen + v * cuffR;
      const round = Math.pow(Math.max(0.06, 1 - v * v * 0.72), 0.45);
      return {
        // Folded: sleeves neatly tucked flat inside underside of folded torso
        fx: side * (w * 0.16) * (1 - s) + (side * -w * 0.12) * s,
        fy: Math.max(0.002, h * 0.26 + t * (h * 0.16 * round)),
        fz: -d * 0.10 + s * d * 0.16 + v * (d * 0.18),
        // Open: full unmistakable outstretched sleeves!
        ox: sx,
        oy: 0.026 + t * (0.015 * round) - s * 0.008,
        oz: sz,
        au: side * (0.58 + s * 0.42), av: -0.72 + s * 0.55 + v * 0.18,
        uu: s * 0.5, vv: (v + 1) * 0.25 + (side > 0 ? 0.5 : 0),
      };
    }));
  }

  // 3. Curved neckline collar rim
  parts.push(makeSubdividedPart(8, 2, 2, (u, t, v) => {
    const a = u * pi * 0.52;
    const rad = 0.076;
    return {
      fx: Math.sin(a) * (w * 0.18),
      fy: h * 0.86 + t * 0.008,
      fz: -d * 0.36 + (1 - Math.cos(a)) * 0.04 + v * 0.014,
      ox: Math.sin(a) * rad,
      oy: 0.032 + t * 0.012,
      oz: -torsoLen * 0.5 + 0.022 + (1 - Math.cos(a)) * 0.055 + v * 0.016,
      au: u * 0.30, av: -0.94, uu: (u + 1) * 0.5, vv: 0.05,
    };
  }));

  return mergePartArrays(parts);
}

export function buildFoldableGarment(spec = {}) {
  const {
    name = '叠好的衣服',
    fabricType = 'knit',
    color = '#efe6d4',
    kind = 'sweater',
    foldedSize = null,
    seed = 1,
  } = spec;

  const w = foldedSize?.w ?? (kind === 'blanket' ? 0.36 : 0.34);
  const h = foldedSize?.h ?? (kind === 'blanket' ? 0.068 : kind === 'coat' ? 0.072 : kind === 'sweater' ? 0.064 : kind === 'trousers' ? 0.056 : 0.050);
  const d = foldedSize?.d ?? (kind === 'blanket' ? 0.64 : 0.28);

  const openW = kind === 'blanket' ? 0.66 : kind === 'dress' ? 0.68 : kind === 'trousers' ? 0.42 : 0.86;
  const openD = kind === 'blanket' ? 0.72 : kind === 'dress' ? 0.82 : kind === 'trousers' ? 0.76 : 0.58;
  const messyW = kind === 'blanket' ? 0.54 : kind === 'trousers' ? 0.44 : 0.68;
  const messyH = kind === 'blanket' ? 0.115 : 0.105;
  const messyD = kind === 'blanket' ? 0.48 : 0.54;

  const { geo, foldedPos, openPos, baseUV, count } = buildGarmentGeometry(kind, w, h, d, openW, openD);
  const posAttr = geo.attributes.position;

  function buildGarmentCrumple(newSeed) {
    const out = new Float32Array(openPos.length);
    const p1 = newSeed * 1.37;
    const p2 = newSeed * 2.13 + 0.9;
    const p3 = newSeed * 0.79 + 2.4;
    const twist = 0.28 * Math.sin(p1);
    const ct = Math.cos(twist), st = Math.sin(twist);
    for (let i = 0; i < count; i++) {
      const bi = i * 3;
      const ox = openPos[bi], oy = openPos[bi + 1], oz = openPos[bi + 2];
      const u = baseUV[bi], v = baseUV[bi + 2];
      const isOuter = Math.max(Math.abs(u) - 0.58, 0) > 0; // sleeves / outer flare
      // Compress slightly & add natural organic cloth folds while PRESERVING true sleeves/legs/skirt!
      const shrink = kind === 'blanket' ? 0.82 : 0.84;
      const rx = ox * shrink * ct - oz * shrink * st;
      const rz = ox * shrink * st + oz * shrink * ct;
      const flopX = isOuter ? Math.sin(p2 + u * 2.0) * 0.065 : 0;
      const flopZ = isOuter ? (0.045 + Math.cos(p1 + u * 1.8) * 0.055) : 0;
      const wave =
        Math.sin(ox * 11.5 + p1) * Math.cos(oz * 9.5 + p2) * 0.026 +
        Math.sin((ox + oz) * 14.0 - p3) * 0.015 +
        (1 - Math.min(1, Math.hypot(u, v) * 0.85)) * 0.032;
      out[bi] = rx + flopX;
      out[bi + 1] = Math.max(0.004, oy + wave + (oy > 0.028 ? 0.014 : 0));
      out[bi + 2] = rz + flopZ;
    }
    return out;
  }

  let crumpledPos = buildGarmentCrumple(seed);
  let fromPos = new Float32Array(foldedPos);

  const mat = makeFabricMat(fabricType, color, { side: 'double' });
  const mesh = new T.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  const g = new T.Group();
  g.add(mesh);

  const foldedDims = { width: w, height: h, depth: d };
  const messyDims = { width: messyW, height: messyH, depth: messyD };
  const curDims = { ...foldedDims };

  let state = 'folded'; // 'folded' | 'flying' | 'crumpled'
  let foldProgress = 1;
  let lastSeed = seed;

  const cloth = {
    name,
    foldedDims,
    messyDims,
    get state() { return state; },
    get foldProgress() { return foldProgress; },
    isMessy() { return state !== 'folded' || foldProgress < 0.85; },
    unfold(newSeed = Math.random() * 1000) {
      lastSeed = newSeed;
      crumpledPos = buildGarmentCrumple(newSeed);
      fromPos = new Float32Array(posAttr.array);
      state = 'flying';
      foldProgress = 0;
      Object.assign(curDims, messyDims);
    },
    updateAirborne(_dt, vel, age = 0) {
      const speed = vel ? Math.min(2.2, Math.hypot(vel.x, vel.y, vel.z) / 3.2) : 0.8;
      const flutter = 0.030 + 0.052 * speed;
      const arr = posAttr.array;
      const blend = Math.min(1, age * 4.5);
      for (let i = 0; i < count; i++) {
        const bi = i * 3;
        const u = baseUV[bi];
        const v = baseUV[bi + 2];
        const ox = fromPos[bi] + (openPos[bi] - fromPos[bi]) * blend;
        const oy = fromPos[bi + 1] + (openPos[bi + 1] - fromPos[bi + 1]) * blend;
        const oz = fromPos[bi + 2] + (openPos[bi + 2] - fromPos[bi + 2]) * blend;
        const limbBoost = Math.abs(u) > 0.58 ? 1.55 : 1.0;
        const wave =
          (Math.sin(u * 4.8 - age * 11.5 + lastSeed) * flutter +
          Math.cos(v * 4.2 - age * 8.2 + lastSeed * 0.7) * flutter * 0.70) * limbBoost;
        arr[bi] = ox + Math.sin(v * 3.1 + age * 6.5) * flutter * 0.25;
        arr[bi + 1] = oy + wave;
        arr[bi + 2] = oz + Math.cos(u * 2.8 - age * 7.2) * flutter * 0.22;
      }
      posAttr.needsUpdate = true;
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
    },
    crumple(newSeed = lastSeed) {
      if (state === 'crumpled' && newSeed === lastSeed) return;
      lastSeed = newSeed;
      crumpledPos = buildGarmentCrumple(newSeed);
      posAttr.array.set(crumpledPos);
      posAttr.needsUpdate = true;
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      fromPos = new Float32Array(crumpledPos);
      state = 'crumpled';
      foldProgress = 0;
      Object.assign(curDims, messyDims);
    },
    setFoldProgress(tRaw) {
      const t = T.MathUtils.clamp(tRaw, 0, 1);
      if (t <= 0.001 && state === 'crumpled') {
        fromPos = new Float32Array(posAttr.array);
      }
      const ease = t * t * (3 - 2 * t);
      const liftArc = Math.sin(pi * t);
      const arr = posAttr.array;
      for (let i = 0; i < count; i++) {
        const bi = i * 3;
        const u = baseUV[bi];
        const v = baseUV[bi + 2];
        const edgeLift = (Math.abs(u) * 0.65 + Math.abs(v) * 0.35) * liftArc * 0.055;
        arr[bi] = T.MathUtils.lerp(fromPos[bi], foldedPos[bi], ease);
        arr[bi + 1] = Math.max(0.001, T.MathUtils.lerp(fromPos[bi + 1], foldedPos[bi + 1], ease) + edgeLift);
        arr[bi + 2] = T.MathUtils.lerp(fromPos[bi + 2], foldedPos[bi + 2], ease);
      }
      posAttr.needsUpdate = true;
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      foldProgress = t;
      if (t >= 0.99) {
        posAttr.array.set(foldedPos);
        posAttr.needsUpdate = true;
        geo.computeVertexNormals();
        fromPos = new Float32Array(foldedPos);
        state = 'folded';
        Object.assign(curDims, foldedDims);
      } else {
        state = 'crumpled';
      }
    },
  };

  return { group: g, mesh, dims: curDims, cloth };
}

// =========================================================================
// DUAL-MODE INTERACTIVE HANGING GARMENTS (Rod Hanging <-> Flying/Crumpled/Folded!)
// =========================================================================
export function buildInteractiveHangingGarment(spec = {}, mats = {}) {
  const {
    name = '挂着的衣物',
    kind = 'shirt',
    fabricType = 'linen',
    color = '#ece4d6',
    seed = 1,
  } = spec;

  const hanging = buildHangingGarment({ kind, fabricType, color, seed }, mats);
  // Extract the curved wooden/brass hanger so it stays cleanly on the wardrobe rod!
  const rodHanger = hanging.children[0];
  if (rodHanger) hanging.remove(rodHanger);

  // Build invisible generous hit proxy inside the hanging view for effortless picking
  const hitW = kind === 'trousers' ? 0.14 : 0.18;
  const hitH = kind === 'coat' ? 0.92 : kind === 'dress' ? 1.0 : 0.66;
  const hitD = kind === 'dress' ? 0.44 : 0.34;
  const hitProxy = new T.Mesh(
    new T.BoxGeometry(hitW, hitH, hitD),
    new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  hitProxy.position.y = -0.095 - hitH * 0.5;
  hanging.add(hitProxy);

  const deformable = buildFoldableGarment({ name, kind, fabricType, color, seed });
  deformable.group.visible = false;

  const root = new T.Group();
  root.add(hanging);
  root.add(deformable.group);

  let isHanging = true;
  const cloth = {
    ...deformable.cloth,
    get isHanging() { return isHanging; },
    onPick() {
      if (!isHanging) return;
      isHanging = false;
      hanging.visible = false;
      deformable.group.visible = true;
      deformable.cloth.crumple(seed + 1.5);
      // Slight gentle unfurl silhouette when held in hand!
      deformable.cloth.setFoldProgress(1);
    },
    onRehang() {
      isHanging = true;
      deformable.group.visible = false;
      hanging.visible = true;
      deformable.cloth.setFoldProgress(1);
      Object.assign(deformable.dims, deformable.cloth.foldedDims);
    },
    isMessy() { return !isHanging && deformable.cloth.isMessy(); },
    unfold(s) {
      if (isHanging) { isHanging = false; hanging.visible = false; deformable.group.visible = true; }
      deformable.cloth.unfold(s);
    },
    crumple(s) {
      if (isHanging) { isHanging = false; hanging.visible = false; deformable.group.visible = true; }
      deformable.cloth.crumple(s);
    },
    updateAirborne(dt, vel, age) { deformable.cloth.updateAirborne(dt, vel, age); },
    setFoldProgress(t) { deformable.cloth.setFoldProgress(t); },
  };

  return {
    group: root,
    rodHanger,
    mesh: hitProxy,
    clothMesh: deformable.mesh,
    pickMeshes: [hitProxy, deformable.mesh],
    dims: deformable.dims,
    cloth,
  };
}

// =========================================================================
// REFINED SCULPTED CLOSET ACCESSORIES
// =========================================================================
export function buildSculptedShoe(color = '#3a2920', isBoot = false) {
  const g = new T.Group();
  const leather = new T.MeshStandardMaterial({ color, roughness: 0.44, metalness: 0.06 });
  const sole = new T.MeshStandardMaterial({ color: '#1e1b18', roughness: 0.78, metalness: 0.02 });

  // Curved rubber sole base
  const soleShape = new T.Shape();
  soleShape.moveTo(-0.032, -0.10);
  soleShape.quadraticCurveTo(-0.036, 0.0, -0.028, 0.095);
  soleShape.quadraticCurveTo(0, 0.118, 0.028, 0.095);
  soleShape.quadraticCurveTo(0.036, 0.0, 0.032, -0.10);
  soleShape.quadraticCurveTo(0, -0.112, -0.032, -0.10);
  const soleMesh = new T.Mesh(new T.ExtrudeGeometry(soleShape, { depth: 0.015, bevelEnabled: false }), sole);
  soleMesh.rotation.x = pi / 2;
  soleMesh.position.y = 0.015;
  g.add(soleMesh);

  // Heel block
  const heel = new T.Mesh(new T.CylinderGeometry(0.026, 0.024, 0.016, 12), sole);
  heel.position.set(0, 0.008, -0.068);
  g.add(heel);

  // Sculpted rounded toe vamp
  const vamp = new T.Mesh(new T.SphereGeometry(0.034, 16, 12), leather);
  vamp.scale.set(0.95, 0.72, 1.85);
  vamp.position.set(0, 0.032, 0.034);
  g.add(vamp);

  // Heel counter & collar cuff (or taller ankle boot shaft)
  const shaftH = isBoot ? 0.115 : 0.056;
  const shaft = new T.Mesh(new T.CylinderGeometry(0.032, 0.034, shaftH, 14), leather);
  shaft.scale.set(0.92, 1, 1.18);
  shaft.position.set(0, 0.016 + shaftH / 2, -0.052);
  g.add(shaft);

  return g;
}

export function buildSculptedHandbag(color = '#7c4a32', brass = null) {
  const g = new T.Group();
  const leather = new T.MeshStandardMaterial({ color, roughness: 0.50, metalness: 0.05 });
  const claspMat = brass || new T.MeshStandardMaterial({ color: '#c89f54', roughness: 0.25, metalness: 0.85 });

  // Tapered soft trapezoid tote body
  const bodyGeo = new T.BoxGeometry(0.24, 0.19, 0.105, 6, 4, 4);
  const pos = bodyGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const t = (y + 0.095) / 0.19; // 0 bottom .. 1 top
    const taper = T.MathUtils.lerp(1.06, 0.90, t);
    const puff = 1 + 0.16 * Math.cos((x / 0.12) * pi * 0.5) * Math.sin(t * pi);
    pos.setXYZ(i, x * taper, y, z * puff);
  }
  bodyGeo.computeVertexNormals();
  const body = new T.Mesh(bodyGeo, leather);
  body.position.y = 0.095;
  body.castShadow = true;
  g.add(body);

  // Curved front flap draping downward cleanly across front face + brass turn-lock clasp
  const flap = new T.Mesh(new T.CircleGeometry(0.092, 24, pi, pi), leather);
  flap.material = leather.clone();
  flap.material.side = T.DoubleSide;
  flap.scale.set(1.06, 0.78, 1);
  flap.position.set(0, 0.175, 0.062);
  g.add(flap);
  const clasp = new T.Mesh(new T.BoxGeometry(0.032, 0.020, 0.016), claspMat);
  clasp.position.set(0, 0.118, 0.066);
  g.add(clasp);

  // Arched twin leather handles
  for (const sz of [-0.032, 0.032]) {
    const curve = new T.CatmullRomCurve3([
      new T.Vector3(-0.065, 0.185, sz),
      new T.Vector3(-0.055, 0.275, sz),
      new T.Vector3(0, 0.305, sz),
      new T.Vector3(0.055, 0.275, sz),
      new T.Vector3(0.065, 0.185, sz),
    ]);
    g.add(new T.Mesh(new T.TubeGeometry(curve, 16, 0.0075, 8, false), leather));
  }
  return g;
}

export function buildStrawSunhat(brimHex = '#d8c49a', ribbonHex = '#524034') {
  const g = new T.Group();
  const straw = makeFabricMat('linen', brimHex);
  const ribbon = makeFabricMat('silk', ribbonHex);

  // Organic wavy brim lathe deformed with soft brim ripple (double-sided & slightly lifted edge)
  const brimPts = [
    new T.Vector2(0.072, 0.018),
    new T.Vector2(0.115, 0.012),
    new T.Vector2(0.162, 0.016),
    new T.Vector2(0.176, 0.024),
  ];
  const brimGeo = new T.LatheGeometry(brimPts, 32);
  const bPos = brimGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const x = bPos.getX(i), y = bPos.getY(i), z = bPos.getZ(i);
    const r = Math.hypot(x, z);
    const a = Math.atan2(z, x);
    if (r > 0.085) bPos.setY(i, y + Math.sin(a * 3) * 0.010 * ((r - 0.085) / 0.09));
  }
  brimGeo.computeVertexNormals();
  g.add(new T.Mesh(brimGeo, straw));

  // Solid underside lip so brim is visible even from below on high wardrobe shelves
  const underBrim = new T.Mesh(new T.RingGeometry(0.072, 0.172, 32), straw);
  underBrim.rotation.x = pi / 2;
  underBrim.position.y = 0.014;
  g.add(underBrim);

  // Rounded domed crown
  const crownPts = [
    new T.Vector2(0.086, 0.012),
    new T.Vector2(0.084, 0.058),
    new T.Vector2(0.068, 0.094),
    new T.Vector2(0.036, 0.105),
    new T.Vector2(0.001, 0.102),
  ];
  g.add(new T.Mesh(new T.LatheGeometry(crownPts, 28), straw));

  // Contrasting grosgrain ribbon band
  const band = new T.Mesh(new T.CylinderGeometry(0.086, 0.087, 0.022, 28, 1, true), ribbon);
  band.position.y = 0.026;
  g.add(band);
  return g;
}

export function buildDrapedScarf(fabricMat = null) {
  const mat = fabricMat || makeFabricMat('knit', '#8d4d42');
  const g = new T.Group();
  for (const side of [-1, 1]) {
    const len = side < 0 ? 0.56 : 0.44;
    const geo = new T.PlaneGeometry(0.095, len, 6, 18);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      const t = 0.5 - y / len; // 0 top .. 1 bottom
      const zWave = Math.sin(t * pi * 2.8 + side * 0.9) * 0.018 * (0.3 + 0.7 * t)
        + Math.cos(x * 38) * 0.008;
      const xSway = side * 0.018 * t + Math.sin(t * pi * 1.4) * 0.012;
      pos.setXYZ(i, x + xSway, y - len * 0.5, zWave + side * 0.012);
    }
    geo.computeVertexNormals();
    g.add(new T.Mesh(geo, mat));

    // Soft hanging fringe tassels at scarf end
    for (let f = -3; f <= 3; f++) {
      const fringe = new T.Mesh(new T.CylinderGeometry(0.0028, 0.0022, 0.048, 5), mat);
      fringe.position.set(f * 0.014 + side * 0.018, -len - 0.020, side * 0.012 + Math.sin(f) * 0.005);
      g.add(fringe);
    }
  }
  // Curved loop draped over coat hook
  const loop = new T.Mesh(new T.TorusGeometry(0.036, 0.016, 8, 18, pi * 1.3), mat);
  loop.rotation.set(0.25, 0.6, 0.25);
  loop.position.set(0, -0.01, 0);
  g.add(loop);
  return g;
}
