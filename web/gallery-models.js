import * as T from './vendor/three.module.js';
import {
  makeFabricMat, buildHangingGarment, buildSculptedShoe,
  buildSculptedHandbag, buildStrawSunhat, buildDrapedScarf,
} from './closet-clothes.js';
import { createPlanarMirror } from './mirror.js';

const pi = Math.PI;

function std(color, roughness = .55, metalness = 0, extra = {}) {
  return new T.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function makeTex(w, h, drawFn, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  drawFn(c.getContext('2d'), w, h);
  const tex = new T.CanvasTexture(c);
  if (srgb) tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function bx(p, m, x, y, z, w, h, d, cast = h > .08) {
  const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  p.add(mesh);
  return mesh;
}

function cyl(p, m, x, y, z, rt, h, rb = rt, seg = 24, cast = h > .08) {
  const mesh = new T.Mesh(new T.CylinderGeometry(rt, rb, h, seg), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  p.add(mesh);
  return mesh;
}

function lathe(p, m, x, y, z, pts, seg = 28) {
  const geo = new T.LatheGeometry(pts.map(([r, h]) => new T.Vector2(Math.max(0.0008, r), h)), seg);
  const mesh = new T.Mesh(geo, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  p.add(mesh);
  return mesh;
}

// =========================================================================
// 1. PURE SEALED MUSEUM VITRINE (NO cabinets, NO doors, NO drawers, FIXED)
// =========================================================================
export function buildSealedVitrine({ w = 0.84, d = 0.68, pedH = 0.78, glassH = 0.56, title = '', subtitle = '', mats = {} }) {
  const g = new T.Group();
  const slate = std('#4d4b47', .72, .08);
  const kick = std('#2b2926', .78, .12);
  const limestone = std('#e6dfd2', .48, .02);
  const velvet = std('#dcd3c2', .92, 0);
  const brass = mats.brass || std('#c89f54', .26, .80);
  const clearGlass = new T.MeshStandardMaterial({
    color: '#e6f1ee', roughness: .05, metalness: .10,
    transparent: true, opacity: .16, depthWrite: false, side: T.DoubleSide,
  });
  const topLed = new T.MeshBasicMaterial({ color: '#fff3d6' });

  // Solid recessed kickplate + monolithic matte charcoal-slate pedestal (ZERO doors/handles!)
  bx(g, kick, 0, 0.035, 0, w - 0.06, 0.07, d - 0.06);
  bx(g, slate, 0, 0.07 + (pedH - 0.14) / 2, 0, w, pedH - 0.14, d);
  // Subtle horizontal brass reveal trim around upper shoulder
  bx(g, brass, 0, pedH - 0.072, 0, w + 0.008, 0.014, d + 0.008, false);
  // Stepped limestone deck cap + recessed linen display mat
  bx(g, limestone, 0, pedH - 0.032, 0, w + 0.024, 0.064, d + 0.024);
  bx(g, velvet, 0, pedH + 0.006, 0, w - 0.07, 0.012, d - 0.07, false);

  // Subtle brass front nameplate plaque
  if (title) {
    const tex = makeTex(256, 72, (ctx, cw, ch) => {
      ctx.fillStyle = '#24211c';
      ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = '#c89f54';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, cw - 8, ch - 8);
      ctx.fillStyle = '#f5e8cc';
      ctx.font = 'bold 26px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(title.slice(0, 12), cw / 2, 34);
      if (subtitle) {
        ctx.fillStyle = '#cbb38a';
        ctx.font = '16px system-ui';
        ctx.fillText(subtitle.slice(0, 18), cw / 2, 58);
      }
    });
    const plaque = new T.Mesh(new T.PlaneGeometry(Math.min(0.28, w * 0.42), 0.078), new T.MeshBasicMaterial({ map: tex }));
    plaque.position.set(0, pedH - 0.145, d / 2 + 0.006);
    g.add(plaque);
  }

  // 5-sided sealed clear glass hood with ultra-slim mitered brass corner rails
  const gw = w - 0.03, gd = d - 0.03, gy = pedH + glassH / 2 + 0.006;
  const sidePanels = [
    [0, gy, gd / 2, gw, glassH, 0.008],
    [0, gy, -gd / 2, gw, glassH, 0.008],
    [-gw / 2, gy, 0, 0.008, glassH, gd],
    [gw / 2, gy, 0, 0.008, glassH, gd],
  ];
  for (const [px, py, pz, pw, ph, pd] of sidePanels) {
    const pane = bx(g, clearGlass, px, py, pz, pw, ph, pd, false);
    pane.renderOrder = 3;
  }
  const topGlass = bx(g, clearGlass, 0, pedH + glassH + 0.008, 0, gw, 0.010, gd, false);
  topGlass.renderOrder = 3;

  // Slim brushed-brass perimeter edge trims (base + top + 4 verticals)
  const t = 0.0085;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      bx(g, brass, sx * gw / 2, gy, sz * gd / 2, t, glassH, t, false);
    }
    bx(g, brass, sx * gw / 2, pedH + 0.010, 0, t, t, gd + t, false);
    bx(g, brass, sx * gw / 2, pedH + glassH + 0.008, 0, t, t, gd + t, false);
  }
  for (const sz of [-1, 1]) {
    bx(g, brass, 0, pedH + 0.010, sz * gd / 2, gw + t, t, t, false);
    bx(g, brass, 0, pedH + glassH + 0.008, sz * gd / 2, gw + t, t, t, false);
  }
  // Concealed warm museum light bar inside upper rim
  bx(g, topLed, 0, pedH + glassH - 0.002, 0, gw * 0.62, 0.006, 0.016, false);

  const exhibitMount = new T.Group();
  exhibitMount.position.set(0, pedH + 0.012, 0);
  g.add(exhibitMount);
  return { group: g, exhibitMount, topGlass };
}

// =========================================================================
// 2. FOUR ULTRA-DETAILED CENTERPIECE EXHIBITS
// =========================================================================

// (A) Classical Domed Rotunda Architectural Model
export function buildRotundaModel(mats = {}) {
  const g = new T.Group();
  const walnut = mats.walnut || std('#3f291e', .46, .04);
  const marble = std('#efeae0', .38, .02);
  const trav = std('#d8cfbe', .52, .02);
  const copper = std('#6d9c92', .36, .42);
  const bronze = std('#4c6b64', .34, .52);
  const brass = mats.brass || std('#c89f54', .26, .82);
  const hedge = std('#4f7045', .82, 0);
  const lawn = std('#7c9964', .86, 0);
  const warmGlow = new T.MeshBasicMaterial({ color: '#ffd996' });

  // Framed walnut presentation base + manicured courtyard lawn
  bx(g, walnut, 0, 0.014, 0, 0.56, 0.028, 0.52);
  bx(g, lawn, 0, 0.030, 0, 0.51, 0.006, 0.47, false);
  // Corner manicured hedges & paved walkways
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      bx(g, hedge, sx * 0.195, 0.044, sz * 0.175, 0.095, 0.024, 0.095, false);
      const shrub = new T.Mesh(new T.SphereGeometry(0.022, 10, 8), std('#5e8250', .8, 0));
      shrub.position.set(sx * 0.21, 0.058, sz * 0.19);
      g.add(shrub);
    }
  }
  for (const a of [0, pi / 2]) {
    const walk = bx(g, trav, 0, 0.0335, 0, 0.075, 0.003, 0.46, false);
    walk.rotation.y = a;
  }

  // Stepped circular stylobate plinth (3 tiers)
  cyl(g, trav, 0, 0.040, 0, 0.215, 0.016, 0.222, 36);
  cyl(g, trav, 0, 0.056, 0, 0.196, 0.016, 0.202, 36);
  cyl(g, marble, 0, 0.072, 0, 0.180, 0.016, 0.184, 36);

  // Inner cylindrical cella drum with recessed warmly lit arched openings
  cyl(g, marble, 0, 0.145, 0, 0.096, 0.130, 0.096, 28);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * pi * 2;
    const arch = new T.Group();
    arch.rotation.y = a;
    g.add(arch);
    bx(arch, warmGlow, 0, 0.125, 0.095, 0.034, 0.055, 0.006, false);
    cyl(arch, warmGlow, 0, 0.152, 0.095, 0.017, 0.006, 0.017, 14, false).rotation.x = pi / 2;
    bx(arch, trav, 0, 0.125, 0.092, 0.044, 0.068, 0.008, false);
  }

  // 12 fluted classical columns around peristyle with bases & capitals
  const colR = 0.156;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * pi * 2;
    const cx = Math.cos(a) * colR, cz = Math.sin(a) * colR;
    bx(g, trav, cx, 0.084, cz, 0.026, 0.008, 0.026, false);
    cyl(g, marble, cx, 0.145, cz, 0.0095, 0.114, 0.011, 12);
    cyl(g, trav, cx, 0.205, cz, 0.014, 0.010, 0.010, 12, false);
    bx(g, marble, cx, 0.212, cz, 0.026, 0.006, 0.026, false);
  }

  // Entablature frieze ring, cornice & upper balustrade parapet
  cyl(g, marble, 0, 0.224, 0, 0.172, 0.020, 0.170, 36);
  cyl(g, brass, 0, 0.236, 0, 0.178, 0.006, 0.175, 36, false);
  cyl(g, trav, 0, 0.248, 0, 0.154, 0.020, 0.154, 32);
  // 16 tiny roof balustrade finials
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * pi * 2;
    cyl(g, marble, Math.cos(a) * 0.158, 0.264, Math.sin(a) * 0.158, 0.004, 0.014, 0.004, 8, false);
  }
  const rail = new T.Mesh(new T.TorusGeometry(0.158, 0.004, 8, 36), marble);
  rail.rotation.x = pi / 2;
  rail.position.y = 0.271;
  g.add(rail);

  // Ribbed verdigris-copper hemispherical dome + lantern cupola + brass finial
  const dome = new T.Mesh(new T.SphereGeometry(0.128, 32, 18, 0, pi * 2, 0, pi / 2), copper);
  dome.position.y = 0.258;
  dome.castShadow = true;
  g.add(dome);
  for (let i = 0; i < 8; i++) {
    const rib = new T.Mesh(new T.TorusGeometry(0.130, 0.0038, 6, 22, pi / 2), bronze);
    rib.position.y = 0.258;
    rib.rotation.y = (i / 8) * pi * 2;
    g.add(rib);
  }
  cyl(g, marble, 0, 0.398, 0, 0.026, 0.036, 0.028, 16);
  const cup = new T.Mesh(new T.SphereGeometry(0.026, 16, 10, 0, pi * 2, 0, pi / 2), copper);
  cup.position.y = 0.416;
  g.add(cup);
  cyl(g, brass, 0, 0.455, 0, 0.0025, 0.038, 0.005, 8, false);
  const orb = new T.Mesh(new T.SphereGeometry(0.008, 10, 8), brass);
  orb.position.y = 0.448;
  g.add(orb);
  return g;
}

// (B) Heritage Brick & Limestone Villa Miniature (warmly lit interior windows!)
export function buildHeritageVillaModel(mats = {}) {
  const g = new T.Group();
  const walnut = mats.walnut || std('#3f291e', .46, .04);
  const brick = std('#9c5640', .78, 0);
  const stone = std('#dfd5c3', .56, .02);
  const terracotta = std('#b3593a', .68, 0);
  const darkRoof = std('#6d3828', .72, 0);
  const brass = mats.brass || std('#c89f54', .26, .82);
  const lawn = std('#6d8c56', .88, 0);
  const cypress = std('#375a3d', .85, 0);
  const litWin = new T.MeshBasicMaterial({ color: '#ffdf9d' });

  // Framed walnut plinth + lawn + stone garden path + miniature cypress trees
  bx(g, walnut, 0, 0.015, 0, 0.58, 0.030, 0.48);
  bx(g, lawn, 0, 0.032, 0, 0.53, 0.006, 0.43, false);
  bx(g, stone, 0, 0.036, 0.14, 0.08, 0.003, 0.15, false);
  for (const [tx, tz, h] of [[-0.21, 0.14, 0.14], [0.21, 0.14, 0.13], [-0.22, -0.13, 0.16], [0.22, -0.12, 0.12]]) {
    cyl(g, walnut, tx, 0.048, tz, 0.006, 0.03, 0.008, 8, false);
    const cone = new T.Mesh(new T.ConeGeometry(0.026, h, 10), cypress);
    cone.position.set(tx, 0.062 + h / 2, tz);
    cone.castShadow = true;
    g.add(cone);
  }

  // Stone foundation podium + main 2-story brick mass + corner quoins
  bx(g, stone, 0, 0.052, -0.02, 0.36, 0.034, 0.25);
  bx(g, brick, 0, 0.175, -0.02, 0.34, 0.215, 0.23);
  // Limestone belt course & upper eaves cornice
  bx(g, stone, 0, 0.172, -0.02, 0.352, 0.016, 0.242, false);
  bx(g, stone, 0, 0.284, -0.02, 0.362, 0.018, 0.252, false);
  // Corner limestone quoins
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    for (let r = 0; r < 6; r++) {
      bx(g, stone, sx * 0.17, 0.086 + r * 0.034, -0.02 + sz * 0.114, 0.024, 0.020, 0.024, false);
    }
  }

  // Warmly glowing multi-pane windows (front & back facades + sides)
  const addWin = (p, x, y, z, ry = 0, ww = 0.042, wh = 0.064) => {
    const wg = new T.Group();
    wg.position.set(x, y, z);
    wg.rotation.y = ry;
    p.add(wg);
    bx(wg, stone, 0, 0, 0, ww + 0.012, wh + 0.012, 0.008, false);
    bx(wg, litWin, 0, 0, 0.003, ww, wh, 0.004, false);
    // Window mullions
    bx(wg, walnut, 0, 0, 0.006, 0.004, wh, 0.004, false);
    bx(wg, walnut, 0, 0, 0.006, ww, 0.004, 0.004, false);
    bx(wg, stone, 0, -wh / 2 - 0.006, 0.006, ww + 0.018, 0.006, 0.014, false);
  };
  for (const side of [-1, 1]) {
    const zf = -0.02 + side * 0.116;
    const ry = side > 0 ? 0 : pi;
    for (const wx of [-0.105, 0.105]) {
      addWin(g, wx, 0.118, zf, ry);
      addWin(g, wx, 0.232, zf, ry);
    }
    if (side < 0) {
      addWin(g, 0, 0.118, zf, ry, 0.048, 0.068);
      addWin(g, 0, 0.232, zf, ry, 0.048, 0.068);
    }
  }
  for (const sx of [-1, 1]) {
    for (const wz of [-0.07, 0.03]) {
      addWin(g, sx * 0.171, 0.118, wz, sx > 0 ? pi / 2 : -pi / 2, 0.038, 0.058);
      addWin(g, sx * 0.171, 0.232, wz, sx > 0 ? pi / 2 : -pi / 2, 0.038, 0.058);
    }
  }

  // Front colonnaded entrance portico + glowing arched doorway + 2nd-floor balcony
  bx(g, stone, 0, 0.068, 0.118, 0.125, 0.024, 0.065);
  bx(g, walnut, 0, 0.122, 0.097, 0.046, 0.088, 0.008, false);
  bx(g, litWin, 0, 0.145, 0.099, 0.032, 0.028, 0.005, false);
  bx(g, brass, 0.015, 0.115, 0.103, 0.006, 0.006, 0.006, false);
  for (const cx of [-0.048, 0.048]) cyl(g, stone, cx, 0.126, 0.140, 0.009, 0.094, 0.010, 12);
  bx(g, stone, 0, 0.176, 0.126, 0.128, 0.016, 0.068, false);
  // Balcony balustrade on portico roof
  bx(g, stone, 0, 0.198, 0.156, 0.126, 0.006, 0.010, false);
  for (let i = -3; i <= 3; i++) bx(g, stone, i * 0.018, 0.188, 0.156, 0.006, 0.020, 0.006, false);
  for (const sx of [-1, 1]) bx(g, stone, sx * 0.058, 0.198, 0.126, 0.010, 0.006, 0.062, false);
  addWin(g, 0, 0.236, 0.096, 0, 0.048, 0.072);

  // Pitched terracotta hipped roof (pyramid cap) + ridge beam + twin dormers + brick chimneys
  const roof = new T.Mesh(new T.CylinderGeometry(0.09, 0.285, 0.125, 4), terracotta);
  roof.position.set(0, 0.354, -0.02);
  roof.rotation.y = pi / 4;
  roof.scale.set(1.06, 1, 0.76);
  roof.castShadow = true;
  g.add(roof);
  bx(g, darkRoof, 0, 0.417, -0.02, 0.14, 0.012, 0.018, false);
  // Front & rear dormer windows
  for (const dz of [0.068, -0.108]) {
    bx(g, stone, 0, 0.334, dz, 0.062, 0.050, 0.044);
    bx(g, litWin, 0, 0.334, dz + (dz > 0 ? 0.023 : -0.023), 0.036, 0.032, 0.004, false);
    const dCap = new T.Mesh(new T.ConeGeometry(0.046, 0.032, 4), darkRoof);
    dCap.position.set(0, 0.374, dz);
    dCap.rotation.y = pi / 4;
    g.add(dCap);
  }
  // Twin brick chimneys with limestone caps
  for (const sx of [-0.11, 0.11]) {
    bx(g, brick, sx, 0.39, -0.055, 0.034, 0.095, 0.034);
    bx(g, stone, sx, 0.440, -0.055, 0.042, 0.010, 0.042, false);
  }
  return g;
}

// (C) Calibrated 5-Ring Brass Armillary Sphere
export function buildArmillarySphere(mats = {}) {
  const g = new T.Group();
  const walnut = mats.walnut || std('#3f291e', .46, .04);
  const brass = mats.brass || std('#cf9f4b', .22, .88);
  const darkBrass = std('#8c6b32', .30, .82);
  const sunMat = new T.MeshStandardMaterial({ color: '#ffd97a', emissive: '#e6a83a', emissiveIntensity: 0.9, roughness: .2, metalness: .6 });

  // Stepped octagonal walnut & brass plinth
  cyl(g, walnut, 0, 0.014, 0, 0.135, 0.028, 0.148, 8);
  cyl(g, brass, 0, 0.031, 0, 0.122, 0.008, 0.128, 8, false);
  cyl(g, walnut, 0, 0.048, 0, 0.088, 0.028, 0.105, 8);
  cyl(g, brass, 0, 0.088, 0, 0.020, 0.056, 0.034, 20);
  const collar = new T.Mesh(new T.SphereGeometry(0.026, 16, 12), brass);
  collar.position.y = 0.092;
  g.add(collar);

  const centerY = 0.285;
  // 4 curved baroque scroll cradle arms supporting horizon ring
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * pi * 2 + pi / 4;
    const cx = Math.cos(a), cz = Math.sin(a);
    const curve = new T.CatmullRomCurve3([
      new T.Vector3(cx * 0.022, 0.094, cz * 0.022),
      new T.Vector3(cx * 0.145, 0.125, cz * 0.145),
      new T.Vector3(cx * 0.195, 0.220, cz * 0.195),
      new T.Vector3(cx * 0.184, centerY, cz * 0.184),
    ]);
    const arm = new T.Mesh(new T.TubeGeometry(curve, 18, 0.0075, 8, false), brass);
    arm.castShadow = true;
    g.add(arm);
  }

  // Calibrated zodiac band texture for the wide ecliptic ring
  const zodiacTex = makeTex(512, 48, (ctx, cw, ch) => {
    ctx.fillStyle = '#c89b48';
    ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = '#5e431a';
    ctx.lineWidth = 2;
    for (let x = 0; x < cw; x += 16) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, x % 32 === 0 ? ch : ch * 0.45); ctx.stroke();
    }
    ctx.fillStyle = '#4a3210';
    ctx.font = 'bold 20px serif';
    const marks = ['♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏', '♐', '♑', '♒', '♓'];
    marks.forEach((m, i) => ctx.fillText(m, i * (cw / 12) + 12, 32));
  });

  // Horizon ring (flat horizontal with engraved compass graduations)
  const hRing = new T.Mesh(new T.TorusGeometry(0.185, 0.009, 10, 48), darkBrass);
  hRing.position.y = centerY;
  hRing.rotation.x = pi / 2;
  g.add(hRing);

  // Tilted celestial sphere assembly
  const sphere = new T.Group();
  sphere.position.y = centerY;
  sphere.rotation.set(0.16, 0.45, -0.41);
  g.add(sphere);

  // Outer meridian ring
  sphere.add(new T.Mesh(new T.TorusGeometry(0.168, 0.0075, 10, 48), brass));
  // Colure ring (perpendicular meridian)
  const colure = new T.Mesh(new T.TorusGeometry(0.152, 0.006, 10, 44), darkBrass);
  colure.rotation.y = pi / 2;
  sphere.add(colure);
  // Equatorial ring
  const equator = new T.Mesh(new T.TorusGeometry(0.154, 0.0065, 10, 44), brass);
  equator.rotation.x = pi / 2;
  sphere.add(equator);
  // Tropics (two slim rings above & below equator)
  for (const s of [-1, 1]) {
    const tropic = new T.Mesh(new T.TorusGeometry(0.132, 0.004, 8, 40), darkBrass);
    tropic.rotation.x = pi / 2;
    tropic.position.y = s * 0.062;
    sphere.add(tropic);
  }
  // Wide tilted ecliptic zodiac band
  const ecliptic = new T.Mesh(
    new T.CylinderGeometry(0.145, 0.145, 0.028, 48, 1, true),
    std('#e0ba68', .28, .75, { map: zodiacTex, side: T.DoubleSide }),
  );
  ecliptic.rotation.z = 0.41;
  sphere.add(ecliptic);

  // Polar axis spear + glowing golden sun core + finials
  cyl(sphere, brass, 0, 0, 0, 0.004, 0.42, 0.004, 10, false);
  const sun = new T.Mesh(new T.SphereGeometry(0.036, 22, 16), sunMat);
  sphere.add(sun);
  const arrowTip = new T.Mesh(new T.ConeGeometry(0.011, 0.032, 10), brass);
  arrowTip.position.y = 0.218;
  sphere.add(arrowTip);
  const tailOrb = new T.Mesh(new T.SphereGeometry(0.012, 10, 8), brass);
  tailOrb.position.y = -0.214;
  sphere.add(tailOrb);
  return g;
}

// (D) Sculpted Veined Carrara Marble Classical Bust
export function buildClassicalBust(mats = {}) {
  const g = new T.Group();
  const darkMarble = std('#2e2d2b', .26, .12);
  const brass = mats.brass || std('#c89f54', .26, .82);
  const marbleTex = makeTex(256, 256, (ctx, cw, ch) => {
    ctx.fillStyle = '#f2efe8';
    ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = 'rgba(130, 126, 120, 0.24)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      const y = (i / 14) * ch;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(cw * 0.35, y + Math.sin(i) * 28, cw * 0.65, y - Math.cos(i) * 24, cw, y + 12);
      ctx.stroke();
    }
  });
  const marble = std('#ffffff', .34, .03, { map: marbleTex });

  // Square dark-marble plinth + brass band + turned classical socle
  bx(g, darkMarble, 0, 0.016, 0, 0.19, 0.032, 0.19);
  bx(g, brass, 0, 0.035, 0, 0.165, 0.006, 0.165, false);
  lathe(g, darkMarble, 0, 0.038, 0, [
    [0.001, 0], [0.082, 0], [0.072, 0.018], [0.044, 0.042],
    [0.038, 0.072], [0.058, 0.095], [0.064, 0.105],
  ], 28);

  // Sculpted draped toga chest & shoulders
  const torso = new T.Group();
  torso.position.y = 0.145;
  g.add(torso);
  const chest = lathe(torso, marble, 0, 0, 0, [
    [0.001, 0], [0.064, 0], [0.118, 0.045], [0.148, 0.105],
    [0.132, 0.145], [0.064, 0.162], [0.042, 0.170],
  ], 30);
  chest.scale.set(1.08, 1, 0.68);
  // Diagonal draped toga sash folds across chest
  for (let i = 0; i < 3; i++) {
    const fold = new T.Mesh(new T.TorusGeometry(0.105 - i * 0.01, 0.013, 10, 26, pi * 0.92), marble);
    fold.position.set(-0.01 + i * 0.012, 0.08 + i * 0.018, 0.042);
    fold.rotation.set(0.35, 0.18, -0.55);
    torso.add(fold);
  }
  // Contoured classical neck
  cyl(torso, marble, 0, 0.195, 0.006, 0.040, 0.075, 0.048, 22);

  // Classical proportioned head (gentle regal turn)
  const head = new T.Group();
  head.position.set(0, 0.285, 0.012);
  head.rotation.y = 0.18;
  torso.add(head);
  const skull = new T.Mesh(new T.SphereGeometry(0.072, 28, 22), marble);
  skull.scale.set(0.86, 1.12, 0.96);
  skull.castShadow = true;
  head.add(skull);
  // Sculpted jaw & brow ridge & classical straight nose
  const jaw = new T.Mesh(new T.SphereGeometry(0.046, 18, 14), marble);
  jaw.scale.set(0.92, 0.9, 1.0);
  jaw.position.set(0, -0.042, 0.018);
  head.add(jaw);
  // Softened classical brow ridge & sculpted nose bridge
  const brow = new T.Mesh(new T.SphereGeometry(0.036, 14, 10), marble);
  brow.scale.set(1.25, 0.25, 0.45); brow.position.set(0, 0.020, 0.056); head.add(brow);
  const nose = bx(head, marble, 0, -0.008, 0.068, 0.014, 0.036, 0.018, false);
  nose.rotation.x = -0.22;
  // Classical curly layered hair crown
  const curls = [
    [0, 0.068, -0.005, 0.046], [-0.044, 0.054, 0.01, 0.030], [0.044, 0.054, 0.01, 0.030],
    [-0.052, 0.022, -0.01, 0.028], [0.052, 0.022, -0.01, 0.028],
    [-0.04, 0.038, -0.042, 0.032], [0.04, 0.038, -0.042, 0.032],
    [0, 0.045, -0.052, 0.036], [0, -0.005, -0.055, 0.032],
  ];
  for (const [cx, cy, cz, cr] of curls) {
    const c = new T.Mesh(new T.SphereGeometry(cr, 14, 12), marble);
    c.position.set(cx, cy, cz);
    c.castShadow = true;
    head.add(c);
  }
  return g;
}

// =========================================================================
// 3. SIX ULTRA-DETAILED ARTIFACTS FOR EAST SEALED LONG VITRINE
// =========================================================================
export function buildEastVitrineArtifacts(mats = {}) {
  const g = new T.Group();
  const brass = mats.brass || std('#c89f54', .26, .82);
  const walnut = mats.walnut || std('#3f291e', .46, .04);
  const stone = std('#e8e2d6', .52, .02);
  const riserMat = std('#cfc6b6', .65, .02);

  // Helper: small museum label tent card
  const addLabel = (x, z, title) => {
    const tex = makeTex(128, 48, (ctx, cw, ch) => {
      ctx.fillStyle = '#f5f0e6'; ctx.fillRect(0, 0, cw, ch);
      ctx.fillStyle = '#2d261e'; ctx.font = 'bold 22px system-ui';
      ctx.textAlign = 'center'; ctx.fillText(title, cw / 2, 32);
    });
    const card = new T.Mesh(new T.PlaneGeometry(0.14, 0.052), new T.MeshBasicMaterial({ map: tex }));
    card.rotation.x = -0.65;
    card.position.set(x, 0.032, z + 0.16);
    g.add(card);
  };

  // (1) Blue-and-White Ming Porcelain Vase
  bx(g, riserMat, -1.16, 0.03, -0.02, 0.34, 0.06, 0.34);
  const mingTex = makeTex(256, 256, (ctx, cw, ch) => {
    ctx.fillStyle = '#f5f7f9'; ctx.fillRect(0, 0, cw, ch);
    ctx.fillStyle = '#244b85';
    ctx.fillRect(0, 12, cw, 16); ctx.fillRect(0, ch - 28, cw, 16);
    for (let x = 20; x < cw; x += 52) {
      ctx.beginPath(); ctx.arc(x, ch * 0.45, 22, 0, pi * 2); ctx.strokeStyle = '#244b85'; ctx.lineWidth = 4; ctx.stroke();
      ctx.beginPath(); ctx.arc(x, ch * 0.45, 9, 0, pi * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 26, ch * 0.65, 10, 0, pi * 2); ctx.fill();
    }
  });
  lathe(g, std('#ffffff', .18, .05, { map: mingTex }), -1.16, 0.06, -0.02, [
    [0.001, 0], [0.055, 0], [0.068, 0.04], [0.095, 0.14], [0.088, 0.22], [0.036, 0.29], [0.048, 0.35],
  ], 28);
  addLabel(-1.16, -0.02, '青花瓷瓶');

  // (2) Patina Bronze Tripod Ding Cauldron
  const patina = std('#4a6e63', .44, .58);
  const ding = new T.Group(); ding.position.set(-0.68, 0, -0.03); g.add(ding);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * pi * 2;
    const leg = cyl(ding, patina, Math.cos(a) * 0.068, 0.065, Math.sin(a) * 0.068, 0.012, 0.13, 0.008, 12);
    leg.rotation.set(Math.sin(a) * 0.1, 0, -Math.cos(a) * 0.1);
  }
  lathe(ding, patina, 0, 0.10, 0, [
    [0.001, 0], [0.075, 0.01], [0.105, 0.06], [0.102, 0.125], [0.112, 0.135], [0.088, 0.135], [0.078, 0.05],
  ], 26);
  for (const s of [-1, 1]) {
    const ear = new T.Mesh(new T.TorusGeometry(0.024, 0.006, 8, 18), patina);
    ear.position.set(s * 0.096, 0.25, 0);
    ding.add(ear);
  }
  addLabel(-0.68, -0.03, '青铜三足鼎');

  // (3) Gilded Laurel Trophy Chalice
  bx(g, riserMat, -0.22, 0.04, -0.02, 0.30, 0.08, 0.30);
  const cup = new T.Group(); cup.position.set(-0.22, 0.08, -0.02); g.add(cup);
  bx(cup, std('#242220', .3, .1), 0, 0.02, 0, 0.11, 0.04, 0.11);
  lathe(cup, brass, 0, 0.04, 0, [
    [0.001, 0], [0.045, 0], [0.018, 0.05], [0.024, 0.09], [0.078, 0.16], [0.086, 0.24], [0.072, 0.24], [0.055, 0.14],
  ], 28);
  for (const s of [-1, 1]) {
    const h = new T.Mesh(new T.TorusGeometry(0.034, 0.0055, 8, 18, pi * 1.2), brass);
    h.position.set(s * 0.078, 0.22, 0);
    h.rotation.z = s > 0 ? -pi * 0.55 : pi * 0.45;
    cup.add(h);
  }
  addLabel(-0.22, -0.02, '鎏金奖杯');

  // (4) Celadon Jade Bi Disc on Carved Rosewood Stand
  const jade = std('#7fa890', .22, .06, { transparent: true, opacity: .88 });
  const bi = new T.Group(); bi.position.set(0.24, 0, -0.02); g.add(bi);
  bx(bi, walnut, 0, 0.018, 0, 0.18, 0.036, 0.08);
  for (const s of [-1, 1]) bx(bi, walnut, s * 0.055, 0.048, 0, 0.028, 0.04, 0.045);
  const disc = new T.Mesh(new T.TorusGeometry(0.092, 0.032, 14, 36), jade);
  disc.scale.z = 0.26;
  disc.position.y = 0.148;
  bi.add(disc);
  addLabel(0.24, -0.02, '古玉璧');

  // (5) Unrolled Calligraphy Scroll & Miniature Brass Compass
  const scrollTex = makeTex(256, 128, (ctx, cw, ch) => {
    ctx.fillStyle = '#f2e3c2'; ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = '#c0a272'; ctx.lineWidth = 6; ctx.strokeRect(4, 4, cw - 8, ch - 8);
    ctx.fillStyle = '#2d241c';
    for (let x = 220; x > 40; x -= 26) {
      for (let y = 26; y < 106; y += 18) ctx.fillRect(x, y, 8 + (x + y) % 7, 10);
    }
  });
  bx(g, std('#fff', .85, 0, { map: scrollTex }), 0.72, 0.008, -0.02, 0.34, 0.006, 0.18, false);
  for (const s of [-1, 1]) cyl(g, walnut, 0.72 + s * 0.175, 0.016, -0.02, 0.016, 0.22, 0.016, 14).rotation.x = pi / 2;
  cyl(g, brass, 0.80, 0.018, 0.09, 0.034, 0.016, 0.034, 20, false);
  addLabel(0.72, -0.02, '书画卷轴');

  // (6) Sculpted Terracotta Figurine on Bronze Plinth
  bx(g, riserMat, 1.18, 0.025, -0.02, 0.26, 0.05, 0.26);
  const clay = std('#b56e4e', .76, 0);
  const fig = new T.Group(); fig.position.set(1.18, 0.05, -0.02); g.add(fig);
  bx(fig, std('#3d352e', .5, .4), 0, 0.01, 0, 0.11, 0.02, 0.11);
  lathe(fig, clay, 0, 0.02, 0, [
    [0.001, 0], [0.044, 0], [0.036, 0.09], [0.048, 0.16], [0.042, 0.21], [0.018, 0.23],
  ], 22);
  const fh = new T.Mesh(new T.SphereGeometry(0.028, 16, 12), clay);
  fh.scale.set(0.88, 1.1, 0.92); fh.position.y = 0.275; fig.add(fh);
  bx(fig, stone, 0, 0.295, -0.008, 0.034, 0.022, 0.026, false);
  addLabel(1.18, -0.02, '陶俑雕像');
  return g;
}

// =========================================================================
// 4. GALLERY CURATION & ARCHITECTURAL PROPS
// =========================================================================
export function buildReceptionPodium(mats = {}) {
  const g = new T.Group();
  const walnut = mats.walnut || std('#5e3b24', .48, .04);
  const brass = mats.brass || std('#c89f54', .26, .80);
  const ivory = std('#f3eee3', .42, .02);
  bx(g, walnut, 0, 0.04, 0, 0.86, 0.08, 0.48);
  bx(g, walnut, 0, 0.48, 0, 0.82, 0.80, 0.44);
  bx(g, brass, 0, 0.885, 0, 0.88, 0.018, 0.50, false);
  bx(g, walnut, 0, 0.92, 0, 0.90, 0.055, 0.52);
  // WELCOME sign plaque on countertop
  const signTex = makeTex(256, 128, (ctx, cw, ch) => {
    ctx.fillStyle = '#f8f3e8'; ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = '#c89f54'; ctx.lineWidth = 6; ctx.strokeRect(8, 8, cw - 16, ch - 16);
    ctx.fillStyle = '#2d2318'; ctx.font = 'bold 40px Georgia, serif';
    ctx.textAlign = 'center'; ctx.fillText('WELCOME', cw / 2, 62);
    ctx.font = '22px system-ui'; ctx.fillStyle = '#6c5a44';
    ctx.fillText('二楼 · 展示厅', cw / 2, 98);
  });
  const sign = new T.Mesh(new T.BoxGeometry(0.28, 0.16, 0.016), std('#fff', .3, 0, { map: signTex }));
  sign.position.set(0.18, 1.03, 0.08);
  sign.rotation.x = -0.18;
  g.add(sign);
  // Open guestbook
  bx(g, ivory, -0.18, 0.96, 0.04, 0.24, 0.022, 0.18, false);
  // Tiny succulent pot on corner
  cyl(g, ivory, -0.34, 0.985, -0.12, 0.048, 0.078, 0.036, 16, false);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * pi * 2;
    const lf = new T.Mesh(new T.SphereGeometry(0.028, 8, 6), std('#4a754c', .75, 0));
    lf.scale.set(1.3, 0.4, 0.7);
    lf.position.set(-0.34 + Math.cos(a) * 0.035, 1.035, -0.12 + Math.sin(a) * 0.035);
    lf.rotation.set(0.3, -a, 0.4);
    g.add(lf);
  }
  return g;
}

export function buildBrochureRack(mats = {}) {
  const g = new T.Group();
  const dark = std('#282a2c', .42, .45);
  for (const s of [-0.17, 0.17]) {
    const leg = bx(g, dark, s, 0.64, -0.02, 0.022, 1.28, 0.022);
    leg.rotation.x = -0.14;
    bx(g, dark, s, 0.015, 0.02, 0.028, 0.03, 0.34);
  }
  const colors = ['#486b7a', '#8f5946', '#6b8058'];
  for (let r = 0; r < 3; r++) {
    const y = 0.40 + r * 0.30, z = 0.04 - r * 0.04;
    bx(g, dark, 0, y, z, 0.34, 0.018, 0.08, false);
    bx(g, dark, 0, y + 0.05, z + 0.036, 0.34, 0.08, 0.012, false);
    for (const dx of [-0.075, 0.075]) {
      const tex = makeTex(96, 128, (ctx, cw, ch) => {
        ctx.fillStyle = '#f5f0e6'; ctx.fillRect(0, 0, cw, ch);
        ctx.fillStyle = colors[(r + (dx > 0 ? 1 : 0)) % 3]; ctx.fillRect(0, 0, cw, 56);
        ctx.fillStyle = '#333'; ctx.fillRect(10, 72, 72, 8); ctx.fillRect(10, 88, 52, 6);
      });
      const fly = new T.Mesh(new T.BoxGeometry(0.13, 0.21, 0.014), std('#fff', .75, 0, { map: tex }));
      fly.position.set(dx, y + 0.11, z);
      fly.rotation.x = -0.16;
      g.add(fly);
    }
  }
  return g;
}

export function buildInfoLectern(title, body, mats = {}) {
  const g = new T.Group();
  const dark = std('#282a2c', .42, .45);
  bx(g, dark, 0, 0.012, 0, 0.26, 0.024, 0.22);
  cyl(g, dark, 0, 0.50, 0, 0.018, 0.96, 0.018, 12);
  const tex = makeTex(256, 192, (ctx, cw, ch) => {
    ctx.fillStyle = '#f7f2e8'; ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = '#3a342e'; ctx.lineWidth = 5; ctx.strokeRect(8, 8, cw - 16, ch - 16);
    ctx.fillStyle = '#25201a'; ctx.font = 'bold 28px system-ui'; ctx.fillText(title, 24, 52);
    ctx.fillStyle = '#6c6256'; ctx.font = '18px system-ui';
    body.split('\n').forEach((line, i) => ctx.fillText(line, 24, 92 + i * 28));
  });
  const plate = new T.Mesh(new T.BoxGeometry(0.34, 0.26, 0.018), std('#fff', .65, 0, { map: tex }));
  plate.position.set(0, 1.00, 0.02);
  plate.rotation.x = -0.58;
  g.add(plate);
  return g;
}

export function buildWallBanner(mats = {}) {
  const g = new T.Group();
  const walnut = mats.walnut || std('#4a3022', .5, .05);
  const tex = makeTex(256, 384, (ctx, cw, ch) => {
    ctx.fillStyle = '#efe6d5'; ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = '#b99352'; ctx.lineWidth = 8; ctx.strokeRect(14, 14, cw - 28, ch - 28);
    ctx.fillStyle = '#6b7e6b'; ctx.fillRect(34, 48, cw - 68, 120);
    ctx.fillStyle = '#f4ebd8'; ctx.font = 'bold 34px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText('ARCHIVE', cw / 2, 118);
    ctx.fillStyle = '#3b2e22'; ctx.font = 'bold 26px system-ui';
    ctx.fillText('宅邸馆藏特展', cw / 2, 228);
    ctx.fillStyle = '#7b6a56'; ctx.font = '18px system-ui';
    ctx.fillText('建筑 · 器物 · 典藏', cw / 2, 268);
  });
  const cloth = new T.Mesh(new T.PlaneGeometry(0.72, 1.08), std('#fff', .92, 0, { map: tex, side: T.DoubleSide }));
  g.add(cloth);
  cyl(g, walnut, 0, 0.56, 0, 0.020, 0.84, 0.020, 14).rotation.z = pi / 2;
  return g;
}

export function buildGalleryPoster(variant = 0, mats = {}) {
  const g = new T.Group();
  const walnut = mats.walnut || std('#3a281c', .48, .05);
  const tex = makeTex(256, 320, (ctx, cw, ch) => {
    ctx.fillStyle = '#f7f2e8'; ctx.fillRect(0, 0, cw, ch);
    if (variant === 0) {
      ctx.fillStyle = '#d6cab4'; ctx.fillRect(28, 32, 200, 190);
      ctx.strokeStyle = '#5a4d3e'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(128, 130, 62, pi, 0); ctx.stroke();
      for (let x = 66; x <= 190; x += 24) { ctx.beginPath(); ctx.moveTo(x, 130); ctx.lineTo(x, 210); ctx.stroke(); }
      ctx.fillStyle = '#3a2e22'; ctx.font = 'bold 22px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('古典穹顶研究', 128, 266);
    } else if (variant === 1) {
      ctx.fillStyle = '#c9d4d2'; ctx.fillRect(28, 32, 200, 190);
      ctx.fillStyle = '#9c5640'; ctx.fillRect(72, 118, 112, 86);
      ctx.fillStyle = '#6d3828'; ctx.beginPath(); ctx.moveTo(58, 118); ctx.lineTo(128, 68); ctx.lineTo(198, 118); ctx.fill();
      ctx.fillStyle = '#3a2e22'; ctx.font = 'bold 22px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('住宅建筑档案', 128, 266);
    } else {
      ctx.fillStyle = '#dfd8c8'; ctx.fillRect(28, 32, 200, 190);
      ctx.strokeStyle = '#9c783c'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(128, 126, 56, 0, pi * 2); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(128, 126, 56, 22, 0.45, 0, pi * 2); ctx.stroke();
      ctx.fillStyle = '#3a2e22'; ctx.font = 'bold 22px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('天文仪器图录', 128, 266);
    }
  });
  bx(g, walnut, 0, 0, 0, 0.72, 0.90, 0.042);
  bx(g, std('#fff', .55, 0, { map: tex }), 0, 0, 0.024, 0.63, 0.81, 0.006, false);
  return g;
}

export function buildGalleryChandelier(mats = {}) {
  const g = new T.Group();
  const brass = mats.brass || std('#c89f54', .26, .82);
  const linen = std('#f7efdc', .82, 0, { emissive: '#ffdfaa', emissiveIntensity: .55, side: T.DoubleSide });
  cyl(g, brass, 0, 0.24, 0, 0.08, 0.03, 0.09, 20, false);
  cyl(g, brass, 0, 0.06, 0, 0.014, 0.36, 0.014, 12, false);
  const shade = new T.Mesh(new T.CylinderGeometry(0.32, 0.36, 0.22, 32, 1, true), linen);
  shade.position.y = -0.14;
  g.add(shade);
  for (const y of [-0.03, -0.25]) {
    const rim = new T.Mesh(new T.TorusGeometry(y < -0.1 ? 0.36 : 0.32, 0.009, 8, 36), brass);
    rim.rotation.x = pi / 2;
    rim.position.y = y;
    g.add(rim);
  }
  const glow = new T.Mesh(new T.CircleGeometry(0.34, 24), new T.MeshBasicMaterial({ color: '#fff3d6' }));
  glow.rotation.x = pi / 2;
  glow.position.y = -0.24;
  g.add(glow);
  return g;
}

// =========================================================================
// 5. WALK-IN CLOSET (二楼·衣帽间) LUXURY FURNITURE
// =========================================================================
export function makeGeometricRugMat(baseColor = '#d8cbb4', lineColor = '#b4a38a') {
  const tex = makeTex(256, 256, (ctx, cw, ch) => {
    ctx.fillStyle = baseColor; ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = lineColor; ctx.lineWidth = 5;
    for (let i = -cw; i < cw * 2; i += 42) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + ch, ch); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i + ch, 0); ctx.lineTo(i, ch); ctx.stroke();
    }
  });
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(3, 2);
  return std('#fff', .94, 0, { map: tex });
}

export function buildTuftedOttoman(mats = {}) {
  const g = new T.Group();
  const walnut = mats.walnut || std('#422a1e', .5, .04);
  const velvetTeal = makeFabricMat('velvet', '#4f8580', { side: 'front' });
  const btnMat = std('#2d5652', .92, 0);

  for (const sx of [-0.62, 0.62]) for (const sz of [-0.26, 0.26]) {
    cyl(g, walnut, sx, 0.08, sz, 0.028, 0.16, 0.018, 12);
  }
  bx(g, walnut, 0, 0.18, 0, 1.44, 0.045, 0.72);
  // Soft rounded velvet tufted cushion (beveled pillow profile)
  const seatGeo = new T.BoxGeometry(1.48, 0.28, 0.76, 14, 6, 10);
  const pos = seatGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = x / 0.74, nz = z / 0.38, ny = y / 0.14;
    const crown = Math.pow(Math.max(0.1, 1 - Math.pow(Math.abs(nx), 4.2)), 0.25)
      * Math.pow(Math.max(0.1, 1 - Math.pow(Math.abs(nz), 4.2)), 0.25);
    if (ny > 0) {
      let dimple = 0;
      for (const bxOff of [-0.46, -0.15, 0.15, 0.46]) {
        for (const bzOff of [-0.18, 0.18]) {
          const d2 = (x - bxOff) ** 2 + (z - bzOff) ** 2;
          dimple += Math.exp(-d2 * 55) * 0.024;
        }
      }
      y = y * (0.86 + 0.22 * crown) - dimple * ny;
    } else {
      y *= (0.94 + 0.06 * crown);
    }
    pos.setXYZ(i, x * (0.985 + 0.015 * Math.cos(ny * pi * 0.5)), y, z * (0.985 + 0.015 * Math.cos(ny * pi * 0.5)));
  }
  seatGeo.computeVertexNormals();
  const seat = new T.Mesh(seatGeo, velvetTeal);
  seat.position.set(0, 0.34, 0);
  seat.castShadow = true;
  seat.receiveShadow = true;
  g.add(seat);
  // Subtle perimeter piping cord
  const pipeGeo = new T.BoxGeometry(1.485, 0.012, 0.765);
  const pipe = new T.Mesh(pipeGeo, btnMat);
  pipe.position.set(0, 0.215, 0);
  g.add(pipe);
  // Deeply seated tufted buttons
  for (const bxOff of [-0.46, -0.15, 0.15, 0.46]) {
    for (const bzOff of [-0.18, 0.18]) {
      const btn = new T.Mesh(new T.SphereGeometry(0.017, 10, 8), btnMat);
      btn.scale.y = 0.42;
      btn.position.set(bxOff, 0.468, bzOff);
      g.add(btn);
    }
  }
  // Note: the draped cashmere blanket is now an interactive foldable garment spawned in residence.js!
  return { group: g, seat };
}

export function buildWalkInWardrobeNorth(mats = {}) {
  const g = new T.Group();
  const wood = mats.walnut || std('#634730', .56, .03);
  const brass = mats.brass || std('#c89f54', .28, .80);
  const linenBoxMat = makeFabricMat('linen', '#ece2ce', { side: 'front' });
  const tagMat = std('#6d4c34', .6, 0);
  const bagColors = ['#7c4a32', '#3a2b24', '#9e754c'];

  const totalW = 3.6, h = 2.38, d = 0.56;
  bx(g, wood, 0, h / 2, -d / 2 + 0.02, totalW, h, 0.04);
  bx(g, wood, 0, h - 0.03, 0, totalW, 0.06, d);
  bx(g, wood, 0, 0.04, 0, totalW, 0.08, d);
  for (const sx of [-1.8, -0.6, 0.6, 1.8]) bx(g, wood, sx, h / 2, 0, 0.045, h, d);

  // Upper shelf across all 3 bays (sculpted leather handbags + straw sunhats + linen boxes)
  bx(g, wood, 0, 1.86, 0, totalW, 0.036, d - 0.04);
  for (let i = 0; i < 3; i++) {
    const bag = buildSculptedHandbag(bagColors[i], brass);
    bag.position.set(-1.52 + i * 0.32, 1.878, 0.02);
    bag.rotation.y = (i - 1) * 0.14;
    g.add(bag);
  }
  for (let i = 0; i < 2; i++) {
    const hat = buildStrawSunhat(i === 0 ? '#dfc99e' : '#cbb48e', i === 0 ? '#4d3a2d' : '#586d60');
    hat.position.set(-0.24 + i * 0.48, 1.880, 0.04);
    hat.rotation.y = i * 0.7;
    hat.rotation.x = 0.14;
    g.add(hat);
  }
  for (const bxOff of [0.95, 1.45]) {
    bx(g, linenBoxMat, bxOff, 1.99, 0.02, 0.38, 0.22, 0.36, false);
    bx(g, tagMat, bxOff, 2.00, 0.205, 0.11, 0.045, 0.012, false);
  }

  // Left & Right hanging rods — return hangSlots so residence.js spawns ALL garments as interactive!
  const leftSpecs = [
    { name: '藏青羊毛大衣', kind: 'coat', fabricType: 'wool', color: '#334354', seed: 1 },
    { name: '白亚麻衬衫', kind: 'shirt', fabricType: 'linen', color: '#f0ece4', seed: 2 },
    { name: '豆绿针织开衫', kind: 'cardigan', fabricType: 'knit', color: '#60846a', seed: 3 },
    { name: '陶红真丝连衣裙', kind: 'dress', fabricType: 'silk', color: '#b5604e', seed: 4 },
  ];
  const rightSpecs = [
    { name: '米白棉质衬衫', kind: 'shirt', fabricType: 'cotton', color: '#eae4d8', seed: 5 },
    { name: '深灰西装外套', kind: 'blazer', fabricType: 'wool', color: '#454a50', seed: 6 },
    { name: '燕麦亚麻衬衫', kind: 'shirt', fabricType: 'linen', color: '#cdbca4', seed: 7 },
    { name: '墨青羊毛西裤', kind: 'trousers', fabricType: 'wool', color: '#34495a', seed: 8 },
  ];
  const hangSlots = [];
  for (const [bayX, specs] of [[-1.2, leftSpecs], [1.2, rightSpecs]]) {
    cyl(g, brass, bayX, 1.72, 0.02, 0.012, 1.15, 0.012, 12, false).rotation.z = pi / 2;
    specs.forEach((sp, i) => {
      const cx = bayX + (i - (specs.length - 1) / 2) * 0.255;
      hangSlots.push({ spec: sp, pos: new T.Vector3(cx, 1.72, 0.02), rot: new T.Euler(0, 0, 0) });
    });
  }

  // Center shelves (empty & exposed for interactive foldable garments spawned in residence.js!)
  const shelfSurfaces = [];
  for (const sy of [1.46, 1.10]) {
    const s = bx(g, wood, 0, sy, 0, 1.16, 0.032, d - 0.04, false);
    shelfSurfaces.push(s);
  }
  const foldSlots = [
    { pos: new T.Vector3(-0.27, 1.477, 0.02), rot: new T.Euler(0, 0.03, 0) },
    { pos: new T.Vector3(-0.27, 1.556, 0.02), rot: new T.Euler(0, -0.04, 0) },
    { pos: new T.Vector3(0.27, 1.477, 0.02), rot: new T.Euler(0, -0.02, 0) },
    { pos: new T.Vector3(0.27, 1.548, 0.02), rot: new T.Euler(0, 0.05, 0) },
    { pos: new T.Vector3(-0.27, 1.117, 0.02), rot: new T.Euler(0, 0.02, 0) },
    { pos: new T.Vector3(0.27, 1.117, 0.02), rot: new T.Euler(0, -0.03, 0) },
  ];

  // 2 walnut drawers
  for (const dy of [0.76, 0.44]) {
    bx(g, wood, 0, dy, 0.02, 1.14, 0.28, d - 0.08);
    bx(g, brass, 0, dy, d / 2 - 0.01, 0.18, 0.018, 0.025, false);
  }

  // Lower shoe racks with sculpted paired shoes & ankle boots
  for (const bayX of [-1.2, 1.2]) {
    bx(g, wood, bayX, 0.38, 0, 1.16, 0.028, d - 0.04, false);
    for (let s = -1; s <= 1; s++) {
      const col = ['#3a2920', '#8b5e3c', '#26282a'][s + 1];
      const topCol = ['#d8d2c6', '#604534', '#2e353a'][s + 1];
      for (const f of [-0.048, 0.048]) {
        const boot = buildSculptedShoe(col, true);
        boot.position.set(bayX + s * 0.30 + f, 0.08, 0.06);
        g.add(boot);
        const shoe = buildSculptedShoe(topCol, false);
        shoe.position.set(bayX + s * 0.30 + f, 0.394, 0.06);
        g.add(shoe);
      }
    }
  }
  return { group: g, shelfSurfaces, foldSlots, hangSlots };
}

export function buildWardrobeEast(mats = {}) {
  const g = new T.Group();
  const wood = mats.walnut || std('#634730', .56, .03);
  const sage = std('#5b7464', .62, .05);
  const brass = mats.brass || std('#c89f54', .26, .80);
  const linenBoxMat = makeFabricMat('linen', '#ece2ce', { side: 'front' });
  const tagMat = std('#6d4c34', .6, 0);
  const glass = new T.MeshStandardMaterial({ color: '#e2ece8', roughness: .08, metalness: .1, transparent: true, opacity: .26, depthWrite: false });
  const totalW = 2.4, h = 2.38, d = 0.58;
  bx(g, wood, 0, h / 2, -d / 2 + 0.02, totalW, h, 0.04);
  bx(g, wood, 0, h - 0.03, 0, totalW, 0.06, d);
  bx(g, wood, 0, 0.04, 0, totalW, 0.08, d);
  for (const sx of [-1.2, 0, 1.2]) bx(g, wood, sx, h / 2, 0, 0.045, h, d);

  // Left open hanging bay (interactive garments spawned by residence.js!)
  cyl(g, brass, -0.6, 1.72, 0.02, 0.012, 1.15, 0.012, 12, false).rotation.z = pi / 2;
  const eastLeftSpecs = [
    { name: '雾蓝西装外套', kind: 'blazer', fabricType: 'wool', color: '#426078', seed: 11 },
    { name: '奶白亚麻衬衫', kind: 'shirt', fabricType: 'linen', color: '#dfd2bc', seed: 12 },
    { name: '炭黑羊毛大衣', kind: 'coat', fabricType: 'wool', color: '#2f353a', seed: 13 },
    { name: '暖棕针织开衫', kind: 'cardigan', fabricType: 'knit', color: '#8f6c52', seed: 14 },
  ];
  const hangSlots = [];
  eastLeftSpecs.forEach((sp, i) => {
    hangSlots.push({ spec: sp, pos: new T.Vector3(-0.6 + (i - 1.5) * 0.25, 1.72, 0.02), rot: new T.Euler(0, 0, 0) });
  });

  const drawerTop = bx(g, wood, -0.6, 0.835, 0, 1.16, 0.030, d - 0.04, false);
  for (const dy of [0.68, 0.36]) {
    bx(g, wood, -0.6, dy, 0.02, 1.14, 0.28, d - 0.08);
    bx(g, brass, -0.6, dy, d / 2 - 0.01, 0.16, 0.018, 0.025, false);
  }
  const foldSlots = [
    { pos: new T.Vector3(-0.84, 0.851, 0.02), rot: new T.Euler(0, 0.04, 0) },
    { pos: new T.Vector3(-0.36, 0.851, 0.02), rot: new T.Euler(0, -0.05, 0) },
  ];

  // Right sage-framed glass door bay (hollow 4-bar frame revealing sparse draped garments & linen boxes!)
  const fz = d / 2 - 0.008, fThick = 0.024, barW = 0.065;
  bx(g, sage, 0.6, h - 0.09, fz, 1.16, barW, fThick, false); // top rail
  bx(g, sage, 0.6, 0.11, fz, 1.16, barW, fThick, false); // bottom rail
  for (const fx of [0.055, 0.60, 1.145]) bx(g, sage, fx, h / 2, fz, fx === 0.60 ? 0.045 : barW, h - 0.14, fThick, false);
  const gp = bx(g, glass, 0.6, h / 2, fz, 1.04, h - 0.24, 0.008, false);
  gp.renderOrder = 2;
  for (const hx of [0.54, 0.66]) bx(g, brass, hx, 1.18, d / 2 + 0.025, 0.018, 0.18, 0.024, false);
  bx(g, wood, 0.6, 1.86, -0.02, 1.16, 0.032, d - 0.06, false);
  cyl(g, brass, 0.6, 1.72, -0.02, 0.012, 1.12, 0.012, 12, false).rotation.z = pi / 2;
  for (const bxOff of [0.35, 0.85]) {
    bx(g, linenBoxMat, bxOff, 2.00, -0.04, 0.36, 0.22, 0.34, false);
    bx(g, tagMat, bxOff, 2.00, 0.135, 0.10, 0.04, 0.012, false);
  }
  const eastRightSpecs = [
    { name: '象牙真丝衬衫', kind: 'shirt', fabricType: 'silk', color: '#f2efe8', seed: 15 },
    { name: '青灰羊毛西装', kind: 'blazer', fabricType: 'wool', color: '#3c555e', seed: 16 },
    { name: '可可亚麻衬衫', kind: 'shirt', fabricType: 'linen', color: '#9c7864', seed: 17 },
    { name: '香槟真丝长裙', kind: 'dress', fabricType: 'silk', color: '#d8c5a8', seed: 18 },
  ];
  eastRightSpecs.forEach((sp, i) => {
    hangSlots.push({ spec: sp, pos: new T.Vector3(0.6 + (i - 1.5) * 0.25, 1.72, -0.04), rot: new T.Euler(0, 0, 0) });
  });
  for (const bxOff of [0.35, 0.85]) {
    bx(g, linenBoxMat, bxOff, 0.22, -0.04, 0.38, 0.22, 0.36, false);
    bx(g, tagMat, bxOff, 0.22, 0.145, 0.10, 0.04, 0.012, false);
  }
  return { group: g, shelfSurfaces: [drawerTop], foldSlots, hangSlots };
}

export function buildChevalMirror(mats = {}, registerMirror = null) {
  const g = new T.Group();
  const walnut = mats.walnut || std('#634730', .48, .04);
  for (const sx of [-0.34, 0.34]) {
    bx(g, walnut, sx, 0.03, 0, 0.055, 0.06, 0.44);
    cyl(g, walnut, sx, 0.78, 0, 0.022, 1.50, 0.025, 12);
  }
  // Tall full-length walnut cheval frame (0.20m .. 1.88m) so full body + HEAD reflect cleanly!
  bx(g, walnut, 0, 1.04, 0, 0.62, 1.68, 0.045);
  cyl(g, walnut, 0, 1.88, 0, 0.31, 0.045, 0.31, 24).rotation.x = pi / 2;
  if (registerMirror) {
    const mir = createPlanarMirror({ width: 0.54, height: 1.62, textureWidth: 512, textureHeight: 1024, color: 0xeef3f4 });
    mir.mesh.position.set(0, 1.05, 0.029);
    g.add(mir.mesh);
    registerMirror(mir);
  } else {
    bx(g, std('#d0d8da', .05, .94), 0, 1.04, 0.024, 0.54, 1.60, 0.01, false);
  }
  return g;
}

export function buildClosetVanity(mats = {}, registerMirror = null) {
  const g = new T.Group();
  const walnut = mats.walnut || std('#634730', .48, .04);
  const brass = mats.brass || std('#c89f54', .26, .82);
  const teal = mats.teal || std('#568d89', .84, 0);

  for (const sx of [-0.42, 0.42]) for (const sz of [-0.20, 0.20]) cyl(g, walnut, sx, 0.36, sz, 0.022, 0.72, 0.016, 12);
  bx(g, walnut, 0, 0.72, 0, 0.96, 0.14, 0.48);
  for (const sx of [-0.22, 0.22]) bx(g, brass, sx, 0.72, 0.25, 0.06, 0.016, 0.022, false);
  // Tabletop arched mirror
  bx(g, walnut, 0.18, 1.08, -0.14, 0.42, 0.58, 0.036);
  if (registerMirror) {
    const mir = createPlanarMirror({ width: 0.36, height: 0.52, textureWidth: 384, textureHeight: 512, color: 0xeef3f4 });
    mir.mesh.position.set(0.18, 1.08, -0.116);
    g.add(mir.mesh);
    registerMirror(mir);
  } else {
    bx(g, std('#d0d8da', .05, .94), 0.18, 1.08, -0.12, 0.36, 0.52, 0.008, false);
  }
  // Brass jewelry tree stand
  cyl(g, brass, -0.28, 0.80, -0.06, 0.06, 0.016, 0.06, 16, false);
  cyl(g, brass, -0.28, 0.94, -0.06, 0.008, 0.28, 0.008, 8, false);
  for (const y of [0.95, 1.04]) cyl(g, brass, -0.28, y, -0.06, 0.006, 0.18, 0.006, 8, false).rotation.z = pi / 2;
  // Ceramic perfume tray & amber glass perfume bottle
  const tray = new T.Mesh(new T.CylinderGeometry(0.10, 0.092, 0.014, 20), std('#f2eee6', .34, 0));
  tray.position.set(0.08, 0.797, 0.10); g.add(tray);
  const bottleMat = new T.MeshStandardMaterial({ color: '#e6be8a', roughness: 0.12, metalness: 0.08, transparent: true, opacity: 0.72 });
  const bottle = new T.Mesh(new T.CylinderGeometry(0.026, 0.028, 0.072, 16), bottleMat);
  bottle.position.set(0.08, 0.84, 0.10); g.add(bottle);
  cyl(g, brass, 0.08, 0.888, 0.10, 0.013, 0.024, 0.013, 12, false);
  // Upholstered vanity stool
  for (const sx of [-0.14, 0.14]) for (const sz of [-0.14, 0.14]) cyl(g, walnut, sx, 0.20, 0.44 + sz, 0.018, 0.40, 0.014, 10);
  bx(g, makeFabricMat('velvet', '#4f8580', { side: 'front' }), 0, 0.42, 0.44, 0.36, 0.08, 0.36);
  return g;
}

export function buildCoatHatTree(mats = {}) {
  const g = new T.Group();
  const walnut = mats.walnut || std('#5a3b26', .48, .04);
  cyl(g, walnut, 0, 0.04, 0, 0.22, 0.04, 0.24, 18);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * pi * 2;
    const leg = bx(g, walnut, Math.cos(a) * 0.14, 0.12, Math.sin(a) * 0.14, 0.28, 0.04, 0.04);
    leg.rotation.y = -a;
    leg.rotation.z = -0.35;
  }
  cyl(g, walnut, 0, 0.88, 0, 0.026, 1.72, 0.036, 16);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * pi * 2;
    const hook = bx(g, walnut, Math.cos(a) * 0.11, 1.54, Math.sin(a) * 0.11, 0.18, 0.026, 0.026);
    hook.rotation.y = -a; hook.rotation.z = 0.52;
  }
  // Sculpted straw sunhats with ribbon bands & draped knit scarf with fringe
  const hat = buildStrawSunhat('#d8c49a', '#524034');
  hat.position.set(0.16, 1.62, 0.04); hat.rotation.set(0.2, 0.4, -0.65); g.add(hat);
  const hat2 = buildStrawSunhat('#7f6f5f', '#2e2924');
  hat2.position.set(-0.15, 1.58, -0.05); hat2.rotation.set(-0.2, -0.5, 0.65); g.add(hat2);
  const scarf = buildDrapedScarf(makeFabricMat('knit', '#8d4d42'));
  scarf.position.set(0.12, 1.50, 0.10);
  scarf.rotation.y = 0.35;
  g.add(scarf);
  return g;
}
