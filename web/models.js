import * as T from './vendor/three.module.js';

const pi = Math.PI;

function std(color, roughness = .55, metalness = 0, extra = {}) {
  return new T.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function makeCanvasTex(w, h, drawFn, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  drawFn(c.getContext('2d'), w, h);
  const tex = new T.CanvasTexture(c);
  if (srgb) tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function cyl(p, m, x, y, z, rt, h, rb = rt, seg = 24) {
  const mesh = new T.Mesh(new T.CylinderGeometry(rt, rb, h, seg), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = h > .08;
  mesh.receiveShadow = true;
  p.add(mesh);
  return mesh;
}

function bx(p, m, x, y, z, w, h, d) {
  const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = h > .08;
  mesh.receiveShadow = true;
  p.add(mesh);
  return mesh;
}

function lathe(p, m, x, y, z, pts, seg = 28) {
  const geo = new T.LatheGeometry(pts.map(([r, h]) => new T.Vector2(Math.max(0.001, r), h)), seg);
  const mesh = new T.Mesh(geo, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  p.add(mesh);
  return mesh;
}

export function buildUmbrellaStand(mats = {}) {
  const g = new T.Group();
  const bronze = mats.bronze || std('#5a4636', .34, .68);
  const brass = mats.brass || std('#c49b56', .28, .78);
  const steel = mats.steel || std('#8e9698', .28, .74);
  const walnut = mats.walnut || std('#4a3022', .55, .05);

  // Solid weighted drip tray base
  lathe(g, bronze, 0, 0, 0, [
    [0.001, 0], [0.156, 0], [0.162, 0.015], [0.160, 0.052], [0.148, 0.058],
    [0.142, 0.022], [0.001, 0.020],
  ], 36);
  // Subtle rubber foot ring
  cyl(g, std('#202224', .9, 0), 0, 0.005, 0, 0.152, 0.01, 0.152, 28);

  // Open hollow cage: 12 vertical steel ribs + brass collar rings
  const ribR = 0.148;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * pi * 2;
    cyl(g, steel, Math.cos(a) * ribR, 0.245, Math.sin(a) * ribR, 0.0065, 0.40, 0.0065, 10);
  }
  for (const [y, r, tube, m] of [
    [0.052, 0.152, 0.009, brass],
    [0.24, 0.150, 0.007, steel],
    [0.445, 0.154, 0.013, brass],
  ]) {
    const ring = new T.Mesh(new T.TorusGeometry(r, tube, 12, 40), m);
    ring.rotation.x = pi / 2;
    ring.position.y = y;
    ring.castShadow = true;
    g.add(ring);
  }

  // Two distinct standalone folded umbrellas leaning inside (returned separately so stand stays fixed!)
  const umbConfigs = [
    { name: '深蓝长柄雨伞', x: -0.045, z: -0.025, rx: 0.13, rz: 0.16, ry: 0.35, color: '#243a56', len: 0.88, strap: '#d6bc84' },
    { name: '酒红长柄雨伞', x: 0.052, z: 0.032, rx: -0.14, rz: -0.13, ry: -2.1, color: '#6b2632', len: 0.80, strap: '#cbb490' },
  ];
  const umbrellas = [];
  for (const u of umbConfigs) {
    const ug = new T.Group();
    // Chrome ferrule tip at bottom
    cyl(ug, steel, 0, 0.045, 0, 0.007, 0.09, 0.004, 12);
    // Folded pleated canopy cone
    const cloth = std(u.color, .82, 0);
    lathe(ug, cloth, 0, 0.08, 0, [
      [0.014, 0], [0.024, 0.08], [0.036, 0.25], [0.042, 0.42], [0.035, 0.56], [0.016, 0.61],
    ], 16);
    // Pleat ridge strips around folded canopy
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * pi * 2;
      const rib = bx(ug, std(u.color, .9, 0), Math.cos(a) * 0.034, 0.38, Math.sin(a) * 0.034, 0.006, 0.44, 0.012);
      rib.rotation.y = -a;
    }
    // Wrap strap + brass snap button
    const strap = cyl(ug, std(u.strap, .65, 0), 0, 0.36, 0, 0.044, 0.026, 0.044, 20);
    strap.castShadow = false;
    cyl(ug, brass, 0.045, 0.36, 0, 0.006, 0.005, 0.006, 12).rotation.z = pi / 2;
    // Slim upper shaft + collar + wooden J-handle
    cyl(ug, std('#202326', .35, .6), 0, u.len - 0.16, 0, 0.0085, 0.32, 0.0085, 14);
    cyl(ug, brass, 0, u.len - 0.22, 0, 0.016, 0.024, 0.020, 16);
    const grip = cyl(ug, walnut, 0, u.len - 0.03, 0, 0.013, 0.075, 0.012, 14);
    grip.castShadow = true;
    const crook = new T.Mesh(new T.TorusGeometry(0.052, 0.0135, 12, 24, pi), walnut);
    crook.position.set(0.052, u.len + 0.005, 0);
    crook.castShadow = true;
    ug.add(crook);
    const cap = new T.Mesh(new T.SphereGeometry(0.0135, 12, 10), brass);
    cap.position.set(0.104, u.len + 0.005, 0);
    ug.add(cap);
    // Invisible pick cylinder wrapping the entire umbrella shaft & handle for effortless picking
    const pickProxy = new T.Mesh(
      new T.CylinderGeometry(0.058, 0.048, u.len + 0.08, 10),
      new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    pickProxy.position.set(0.015, (u.len + 0.04) * 0.5, 0);
    ug.add(pickProxy);
    umbrellas.push({
      name: u.name,
      group: ug,
      pickMesh: pickProxy,
      dims: { width: 0.11, height: u.len + 0.06, depth: 0.11 },
      restPos: new T.Vector3(u.x, 0.03, u.z),
      restRot: new T.Euler(u.rx, u.ry, u.rz),
    });
  }
  return { stand: g, umbrellas };
}

export function buildVase(mats = {}, bodyMat = null) {
  const g = new T.Group();
  const vaseMat = bodyMat || mats.ceramic || std('#e9e2d4', .34, .02);
  const brass = mats.brass || std('#c49b56', .28, .76);
  const stemMat = std('#415636', .78, 0);
  const leafMatA = std('#4d6b43', .68, 0, { side: T.DoubleSide });
  const leafMatB = std('#637e54', .72, 0, { side: T.DoubleSide });
  const petalPalette = [
    std('#f4ede0', .65, 0, { side: T.DoubleSide }),
    std('#d98c7a', .62, 0, { side: T.DoubleSide }),
    std('#e6b89e', .65, 0, { side: T.DoubleSide }),
  ];
  const centerMat = std('#d8a845', .6, 0);

  // Turned amphora vase with recessed hollow interior neck
  lathe(g, vaseMat, 0, 0, 0, [
    [0.001, 0], [0.068, 0], [0.088, 0.018], [0.112, 0.085], [0.114, 0.148],
    [0.095, 0.215], [0.052, 0.278], [0.043, 0.312], [0.047, 0.348],
    [0.058, 0.366], [0.056, 0.376], [0.040, 0.372], [0.036, 0.285],
  ], 32);
  // Subtle dark interior liner inside neck opening
  cyl(g, std('#241c17', .9, 0), 0, 0.31, 0, 0.036, 0.04, 0.036, 20);
  // Brass neck accent collar
  const neck = new T.Mesh(new T.TorusGeometry(0.045, 0.0045, 10, 28), brass);
  neck.rotation.x = pi / 2;
  neck.position.y = 0.326;
  g.add(neck);

  // Reusable teardrop leaf geometry
  const leafShape = new T.Shape();
  leafShape.moveTo(0, 0);
  leafShape.quadraticCurveTo(0.028, 0.024, 0.016, 0.065);
  leafShape.quadraticCurveTo(0, 0.088, 0, 0.095);
  leafShape.quadraticCurveTo(0, 0.088, -0.016, 0.065);
  leafShape.quadraticCurveTo(-0.028, 0.024, 0, 0);
  const leafGeo = new T.ShapeGeometry(leafShape, 8);

  const petalGeo = new T.SphereGeometry(0.022, 10, 8);
  petalGeo.scale(0.85, 0.22, 1.35);

  const branches = [
    { ang: 0.2, h: 0.62, reach: 0.14, bloom: true, pIdx: 0 },
    { ang: 1.55, h: 0.56, reach: 0.16, bloom: true, pIdx: 1 },
    { ang: 2.8, h: 0.68, reach: 0.10, bloom: true, pIdx: 0 },
    { ang: 4.1, h: 0.52, reach: 0.15, bloom: true, pIdx: 2 },
    { ang: 5.2, h: 0.60, reach: 0.12, bloom: false, pIdx: 1 },
  ];
  for (const [idx, br] of branches.entries()) {
    const cx = Math.cos(br.ang), cz = Math.sin(br.ang);
    const curve = new T.CatmullRomCurve3([
      new T.Vector3(cx * 0.008, 0.30, cz * 0.008),
      new T.Vector3(cx * br.reach * 0.38, 0.43, cz * br.reach * 0.38),
      new T.Vector3(cx * br.reach * 0.78, br.h - 0.07, cz * br.reach * 0.78),
      new T.Vector3(cx * br.reach, br.h, cz * br.reach),
    ]);
    const tube = new T.Mesh(new T.TubeGeometry(curve, 14, 0.0038, 7, false), stemMat);
    tube.castShadow = true;
    g.add(tube);

    // 2 organic lanceolate leaves along the arched stem
    for (const [t, side] of [[0.48, 1], [0.72, -1]]) {
      const pt = curve.getPoint(t);
      const leaf = new T.Mesh(leafGeo, (idx + (side > 0 ? 0 : 1)) % 2 ? leafMatA : leafMatB);
      leaf.position.copy(pt);
      leaf.rotation.set(0.75, br.ang + side * 0.9, side * 0.42);
      g.add(leaf);
    }

    const tip = curve.getPoint(1);
    const tangent = curve.getTangent(1);
    const head = new T.Group();
    head.position.copy(tip);
    head.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), tangent);
    g.add(head);

    if (br.bloom) {
      const pMat = petalPalette[br.pIdx];
      // 5 overlapping petals arranged around golden stamen center
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * pi * 2;
        const pet = new T.Mesh(petalGeo, pMat);
        pet.position.set(Math.cos(a) * 0.022, 0.005, Math.sin(a) * 0.022);
        pet.rotation.set(0.32, -a + pi / 2, 0);
        head.add(pet);
      }
      const center = new T.Mesh(new T.SphereGeometry(0.014, 12, 10), centerMat);
      center.scale.set(1, 0.65, 1);
      center.position.y = 0.011;
      head.add(center);
    } else {
      // Closed graceful bud
      const bud = new T.Mesh(new T.SphereGeometry(0.016, 12, 10), petalPalette[br.pIdx]);
      bud.scale.set(0.85, 1.45, 0.85);
      bud.position.y = 0.016;
      head.add(bud);
    }
  }
  return g;
}

export function buildMicrowave(mats = {}) {
  const g = new T.Group();
  const body = std('#ede7da', .34, .06);
  const dark = mats.dark || std('#26282a', .48, .25);
  const steel = mats.steel || std('#a8afb0', .22, .82);
  const cavity = std('#3e4142', .6, .15);
  const glass = new T.MeshStandardMaterial({ color: '#1b2124', roughness: .08, metalness: .18, transparent: true, opacity: .68 });

  // 4 rubber feet
  for (const fx of [-0.28, 0.28]) for (const fz of [-0.15, 0.15]) cyl(g, dark, fx, 0.011, fz, 0.022, 0.022, 0.022, 12);
  // Main chassis
  bx(g, body, 0, 0.20, 0, 0.68, 0.36, 0.42);
  // Recessed interior cavity behind glass door
  bx(g, cavity, -0.075, 0.198, 0.145, 0.42, 0.24, 0.12);
  cyl(g, std('#d8e2e4', .18, .25), -0.075, 0.092, 0.14, 0.11, 0.012, 0.11, 22);
  // Door bezel & dark translucent glass
  bx(g, dark, -0.075, 0.198, 0.214, 0.47, 0.285, 0.016);
  const pane = bx(g, glass, -0.075, 0.198, 0.223, 0.39, 0.215, 0.006);
  pane.castShadow = false;
  // Door handle (vertical chrome bar + 2 standoffs)
  cyl(g, steel, 0.125, 0.198, 0.248, 0.009, 0.21, 0.009, 14);
  for (const sy of [0.115, 0.28]) bx(g, steel, 0.125, sy, 0.233, 0.014, 0.014, 0.032);
  // Right control panel + LED clock canvas
  bx(g, dark, 0.248, 0.198, 0.214, 0.145, 0.31, 0.014);
  const lcdTex = makeCanvasTex(160, 64, (ctx, w, h) => {
    ctx.fillStyle = '#0d1914';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#5ee8a2';
    ctx.font = 'bold 34px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('12:30', w / 2, h / 2 + 2);
  });
  const lcd = new T.Mesh(new T.PlaneGeometry(0.11, 0.044), new T.MeshBasicMaterial({ map: lcdTex }));
  lcd.position.set(0.248, 0.295, 0.222);
  g.add(lcd);
  // 2x3 keypad touch buttons
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
    bx(g, std('#585d5f', .45, .3), 0.216 + c * 0.032, 0.23 - r * 0.028, 0.222, 0.024, 0.016, 0.006);
  }
  // Knurled rotary dial + start button
  cyl(g, steel, 0.248, 0.135, 0.228, 0.033, 0.026, 0.036, 24).rotation.x = pi / 2;
  cyl(g, dark, 0.248, 0.135, 0.242, 0.026, 0.006, 0.026, 20).rotation.x = pi / 2;
  bx(g, std('#4ca36d', .35, .1), 0.248, 0.078, 0.222, 0.088, 0.026, 0.01);
  // Side cooling louvers
  for (let i = 0; i < 6; i++) bx(g, dark, -0.342, 0.11 + i * 0.032, 0, 0.004, 0.01, 0.22);
  return g;
}

export function buildCoffeeMaker(mats = {}) {
  const g = new T.Group();
  const dark = mats.dark || std('#242628', .42, .22);
  const steel = mats.steel || std('#b2b8b9', .22, .84);
  const glass = new T.MeshStandardMaterial({ color: '#dce8ea', roughness: .06, metalness: .1, transparent: true, opacity: .36, depthWrite: false });
  const coffee = std('#2b170e', .14, .05);

  // Base warming plate chassis
  bx(g, dark, 0, 0.026, 0, 0.25, 0.052, 0.28);
  cyl(g, std('#3c3e40', .3, .5), 0, 0.054, 0.045, 0.086, 0.008, 0.086, 24);
  // Red power LED & toggle switch on front base
  bx(g, steel, 0.092, 0.028, 0.142, 0.028, 0.016, 0.008);
  const led = new T.Mesh(new T.SphereGeometry(0.006, 10, 8), new T.MeshBasicMaterial({ color: '#ff5238' }));
  led.position.set(-0.086, 0.028, 0.143);
  g.add(led);

  // Rear water reservoir column with translucent water gauge
  bx(g, dark, 0, 0.22, -0.075, 0.24, 0.34, 0.13);
  bx(g, steel, 0, 0.22, -0.007, 0.22, 0.30, 0.012);
  // Water level window on right side
  bx(g, new T.MeshStandardMaterial({ color: '#9fd0e0', roughness: .1, transparent: true, opacity: .55 }), 0.122, 0.21, -0.075, 0.006, 0.22, 0.036);
  for (let i = 0; i < 4; i++) bx(g, std('#f2f6f8', .5, 0), 0.125, 0.13 + i * 0.05, -0.075, 0.003, 0.004, 0.022);

  // Overhanging brew head + hinged top lid
  bx(g, dark, 0, 0.365, 0.025, 0.23, 0.082, 0.21);
  bx(g, steel, 0, 0.409, 0.01, 0.21, 0.012, 0.23);
  // Brew basket funnel underside
  cyl(g, dark, 0, 0.302, 0.045, 0.068, 0.055, 0.042, 20);

  // Transparent glass carafe sitting cleanly on the warming plate
  const carafe = new T.Group();
  carafe.position.set(0, 0.058, 0.045);
  g.add(carafe);
  // Dark brewed coffee fill inside
  lathe(carafe, coffee, 0, 0.004, 0, [
    [0.001, 0], [0.068, 0], [0.078, 0.03], [0.076, 0.085], [0.001, 0.085],
  ], 24);
  // Glass carafe outer body
  lathe(carafe, glass, 0, 0, 0, [
    [0.001, 0], [0.072, 0], [0.086, 0.038], [0.084, 0.105], [0.064, 0.165], [0.058, 0.185], [0.066, 0.192],
  ], 28);
  // Carafe steel rim collar + flip lid + pouring spout + black C-handle
  const collar = new T.Mesh(new T.TorusGeometry(0.060, 0.0055, 10, 28), steel);
  collar.rotation.x = pi / 2;
  collar.position.y = 0.172;
  carafe.add(collar);
  cyl(carafe, dark, 0, 0.19, 0, 0.062, 0.018, 0.058, 22);
  const spout = bx(carafe, dark, -0.056, 0.185, 0, 0.034, 0.018, 0.024);
  spout.rotation.z = 0.35;
  const handle = new T.Mesh(new T.TorusGeometry(0.056, 0.009, 10, 22, pi * 1.15), dark);
  handle.position.set(0.078, 0.105, 0);
  handle.rotation.z = -pi * 0.56;
  carafe.add(handle);
  return g;
}

export function buildFruitBowl(mats = {}) {
  const g = new T.Group();
  const bowlMat = mats.cream || std('#f0eadc', .26, .03);
  const stemMat = std('#4d3824', .85, 0);
  const leafMat = std('#4c7538', .65, 0);

  // True HOLLOW turned ceramic pedestal bowl (outer curve wraps over rim down into inner basin)
  lathe(g, bowlMat, 0, 0, 0, [
    [0.001, 0], [0.088, 0], [0.095, 0.012], [0.082, 0.028], [0.135, 0.048],
    [0.205, 0.088], [0.232, 0.135], [0.228, 0.142], [0.214, 0.140],
    [0.188, 0.094], [0.125, 0.056], [0.060, 0.038], [0.001, 0.035],
  ], 40);

  // Helper: dimpled apple
  const addApple = (x, y, z, color, yaw = 0) => {
    const a = new T.Group();
    a.position.set(x, y, z);
    a.rotation.y = yaw;
    g.add(a);
    lathe(a, std(color, .34, .02), 0, 0, 0, [
      [0.002, 0.008], [0.026, 0], [0.046, 0.018], [0.050, 0.042],
      [0.046, 0.068], [0.028, 0.080], [0.004, 0.068],
    ], 22);
    cyl(a, stemMat, 0, 0.082, 0, 0.0025, 0.026, 0.003, 8).rotation.z = 0.18;
    const lf = new T.Mesh(new T.SphereGeometry(0.014, 8, 6), leafMat);
    lf.scale.set(1.4, 0.2, 0.7);
    lf.position.set(0.016, 0.086, 0);
    lf.rotation.z = 0.4;
    a.add(lf);
  };
  // Helper: sculpted pear
  const addPear = (x, y, z, tilt = 0.18, yaw = 0) => {
    const p = new T.Group();
    p.position.set(x, y, z);
    p.rotation.set(tilt, yaw, 0.08);
    g.add(p);
    lathe(p, std('#9cb54e', .46, .02), 0, 0, 0, [
      [0.002, 0.004], [0.030, 0], [0.046, 0.022], [0.042, 0.050],
      [0.028, 0.078], [0.020, 0.102], [0.008, 0.114], [0.002, 0.116],
    ], 20);
    cyl(p, stemMat, 0, 0.122, 0, 0.0025, 0.022, 0.003, 8).rotation.z = -0.22;
  };
  // Helper: textured orange
  const addOrange = (x, y, z) => {
    const o = new T.Mesh(new T.SphereGeometry(0.048, 22, 16), std('#e37828', .66, 0));
    o.position.set(x, y, z);
    o.scale.set(1.03, 0.96, 1.03);
    o.castShadow = true;
    g.add(o);
    cyl(g, leafMat, x, y + 0.046, z, 0.006, 0.006, 0.003, 8);
  };
  // Helper: 3 curved bananas joined at stem
  const bananaMat = std('#e6c242', .52, 0);
  const bunch = new T.Group();
  bunch.position.set(0.02, 0.08, -0.05);
  bunch.rotation.set(0.28, 0.45, -0.15);
  g.add(bunch);
  for (let i = -1; i <= 1; i++) {
    const curve = new T.CatmullRomCurve3([
      new T.Vector3(i * 0.012, 0.01, -0.09),
      new T.Vector3(i * 0.026, -0.015, -0.01),
      new T.Vector3(i * 0.022, 0.012, 0.07),
      new T.Vector3(i * 0.010, 0.072, 0.115),
    ]);
    const ban = new T.Mesh(new T.TubeGeometry(curve, 16, 0.018, 10, false), bananaMat);
    ban.castShadow = true;
    bunch.add(ban);
    const tip = new T.Mesh(new T.SphereGeometry(0.010, 8, 6), stemMat);
    tip.position.set(i * 0.010, 0.074, 0.116);
    bunch.add(tip);
  }
  cyl(bunch, stemMat, 0, 0.016, -0.095, 0.012, 0.036, 0.014, 10).rotation.x = pi / 2;

  addApple(-0.082, 0.058, 0.055, '#b82e2a', 0.4);
  addApple(0.045, 0.058, 0.095, '#c93a2f', 1.8);
  addOrange(-0.105, 0.105, -0.045);
  addOrange(0.112, 0.102, 0.018);
  addPear(-0.018, 0.068, 0.022, 0.25, 0.9);
  addPear(0.088, 0.068, -0.062, -0.22, 2.3);
  return g;
}

export function buildCuttingBoard(mats = {}) {
  const g = new T.Group();
  const wood = mats.oak || std('#a8794d', .62, 0);
  const darkWood = std('#7c5330', .68, 0);
  // End-grain chamfered board + juice groove
  bx(g, wood, 0, 0.19, 0, 0.28, 0.36, 0.032);
  for (const s of [-1, 1]) bx(g, darkWood, s * 0.112, 0.19, 0.0165, 0.010, 0.30, 0.003);
  for (const y of [0.04, 0.34]) bx(g, darkWood, 0, y, 0.0165, 0.23, 0.010, 0.003);
  // Paddle handle with brass hanging grommet
  bx(g, wood, 0, 0.425, 0, 0.082, 0.12, 0.030);
  cyl(g, std('#2a2018', .8, 0), 0, 0.455, 0, 0.016, 0.034, 0.016, 16).rotation.x = pi / 2;
  const ring = new T.Mesh(new T.TorusGeometry(0.017, 0.0035, 8, 18), mats.brass || std('#c49b56', .3, .75));
  ring.position.set(0, 0.455, 0.016);
  g.add(ring);
  return g;
}

export function buildPrinter(mats = {}) {
  const g = new T.Group();
  const dark = std('#282b2e', .46, .16);
  const body = std('#e6e2d8', .40, .05);
  const slate = std('#41474b', .5, .2);
  const paper = std('#f8f6f0', .82, 0);
  const steel = mats.steel || std('#9aa2a4', .26, .78);

  // 4 rubber feet
  for (const fx of [-0.23, 0.23]) for (const fz of [-0.15, 0.15]) cyl(g, dark, fx, 0.01, fz, 0.02, 0.02, 0.02, 10);
  // Lower paper cassette drawer + recessed grip
  bx(g, dark, 0, 0.068, 0, 0.54, 0.10, 0.39);
  bx(g, slate, 0, 0.062, 0.197, 0.42, 0.056, 0.012);
  bx(g, dark, 0, 0.072, 0.205, 0.12, 0.016, 0.012);
  // Main mid chassis + dark output recess
  bx(g, body, 0, 0.175, -0.01, 0.56, 0.12, 0.41);
  bx(g, dark, 0, 0.165, 0.198, 0.38, 0.064, 0.02);
  // Extending front catch tray + emerging printed page
  const catchTray = bx(g, slate, 0, 0.125, 0.245, 0.28, 0.012, 0.12);
  catchTray.rotation.x = -0.08;
  const pageTex = makeCanvasTex(160, 200, (ctx, w, h) => {
    ctx.fillStyle = '#faf8f2';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#33404a';
    ctx.fillRect(20, 24, 96, 10);
    ctx.fillStyle = '#9aa3a8';
    for (let i = 0; i < 6; i++) ctx.fillRect(20, 50 + i * 16, 118 - (i % 3) * 18, 5);
  });
  const printed = new T.Mesh(new T.BoxGeometry(0.20, 0.004, 0.16), new T.MeshStandardMaterial({ map: pageTex, roughness: .8 }));
  printed.position.set(0, 0.138, 0.235);
  printed.rotation.x = -0.07;
  g.add(printed);

  // Beveled top flatbed scanner unit & hinged lid
  bx(g, dark, 0, 0.245, -0.01, 0.54, 0.024, 0.39);
  bx(g, body, 0, 0.272, -0.01, 0.55, 0.032, 0.40);
  bx(g, steel, 0, 0.288, -0.01, 0.52, 0.006, 0.024);

  // Angled front control panel + backlit LCD screen + buttons
  const panel = new T.Group();
  panel.position.set(0.145, 0.225, 0.202);
  panel.rotation.x = -0.45;
  g.add(panel);
  bx(panel, dark, 0, 0, 0, 0.21, 0.068, 0.024);
  const lcdTex = makeCanvasTex(192, 64, (ctx, w, h) => {
    ctx.fillStyle = '#143042';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#7ad4f5';
    ctx.font = 'bold 24px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('READY · A4', w / 2, h / 2);
  });
  const lcd = new T.Mesh(new T.PlaneGeometry(0.105, 0.036), new T.MeshBasicMaterial({ map: lcdTex }));
  lcd.position.set(-0.022, 0.004, 0.013);
  panel.add(lcd);
  // Power LED button + copy/scan buttons
  cyl(panel, std('#42b878', .35, .1), 0.068, 0.008, 0.014, 0.011, 0.008, 0.011, 14).rotation.x = pi / 2;
  for (let i = 0; i < 3; i++) bx(panel, steel, 0.05 + i * 0.02, -0.018, 0.013, 0.014, 0.01, 0.006);

  // Rear slanted input paper tray + crisp A4 stack + side guides
  const rear = new T.Group();
  rear.position.set(0, 0.26, -0.145);
  rear.rotation.x = -0.32;
  g.add(rear);
  bx(rear, slate, 0, 0.11, -0.02, 0.29, 0.22, 0.016);
  bx(rear, paper, 0, 0.095, -0.004, 0.22, 0.19, 0.022);
  for (const s of [-1, 1]) bx(rear, dark, s * 0.12, 0.065, 0.005, 0.016, 0.13, 0.028);
  // Side vent slits
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) bx(g, dark, s * 0.281, 0.14 + i * 0.016, -0.02, 0.004, 0.006, 0.20);
  return g;
}

export function buildStudyChair(mats = {}) {
  const g = new T.Group();
  const walnut = mats.walnut || std('#422a1e', .52, .05);
  const brass = mats.brass || std('#c49b56', .28, .78);
  const teal = mats.teal || std('#2f5e60', .78, 0);
  const cream = mats.upholstery || std('#e8decb', .82, 0);

  // Under-seat walnut apron frame
  bx(g, walnut, 0, 0.375, 0, 0.44, 0.045, 0.43);

  // 4 tapered walnut legs with brass foot ferrules
  for (const lx of [-0.19, 0.19]) {
    for (const lz of [-0.185, 0.185]) {
      const leg = cyl(g, walnut, lx, 0.19, lz, 0.024, 0.38, 0.015, 16);
      leg.rotation.x = lz < 0 ? -0.06 : 0.06;
      leg.rotation.z = lx < 0 ? 0.05 : -0.05;
      cyl(g, brass, lx + (lx < 0 ? -0.008 : 0.008), 0.026, lz + (lz < 0 ? -0.01 : 0.01), 0.017, 0.052, 0.015, 16);
    }
  }
  // Plush rounded teal seat cushion (returned for surface registration)
  const seat = bx(g, teal, 0, 0.435, 0.005, 0.48, 0.088, 0.465);
  bx(g, teal, 0, 0.435, 0.24, 0.46, 0.068, 0.028); // soft rounded front edge

  // Curved backrest assembly placed strictly behind the upholstered cushion (ZERO clipping!)
  const backGroup = new T.Group();
  backGroup.position.set(0, 0.41, -0.235);
  backGroup.rotation.x = -0.11;
  g.add(backGroup);
  // Two solid walnut exterior rear stiles behind the cushion
  for (const sx of [-0.175, 0.175]) {
    cyl(backGroup, walnut, sx, 0.24, -0.028, 0.019, 0.50, 0.022, 16);
    // Horizontal mounting bracket connecting stile to back of cushion
    bx(backGroup, brass, sx, 0.34, 0.002, 0.032, 0.024, 0.038);
    bx(backGroup, brass, sx, 0.18, 0.002, 0.032, 0.024, 0.038);
  }
  // Top arched walnut rail above cushion
  bx(backGroup, walnut, 0, 0.49, -0.022, 0.37, 0.026, 0.032);
  // Cream upholstered lumbar cushion sitting cleanly IN FRONT of the walnut stiles
  bx(backGroup, cream, 0, 0.31, 0.036, 0.465, 0.33, 0.066);
  // Smooth fabric back backing plate
  bx(backGroup, cream, 0, 0.31, 0.002, 0.445, 0.31, 0.012);
  return { group: g, seat };
}

export function buildDiningChair(mats = {}) {
  const g = new T.Group();
  const oak = mats.oak || std('#8d6644', .62, .02);
  const cream = mats.upholstery || std('#e8decb', .84, 0);

  // Legs + side stretchers
  for (const lx of [-0.20, 0.20]) {
    cyl(g, oak, lx, 0.21, 0.195, 0.021, 0.42, 0.016, 14);
    cyl(g, oak, lx, 0.47, -0.205, 0.020, 0.94, 0.018, 14).rotation.x = -0.05;
    bx(g, oak, lx, 0.16, 0, 0.024, 0.024, 0.39);
  }
  bx(g, oak, 0, 0.405, 0, 0.42, 0.042, 0.41);
  // Upholstered seat pad
  const seat = bx(g, cream, 0, 0.45, 0.006, 0.455, 0.058, 0.44);
  // Contoured twin backrest slats anchored between rear posts (zero poke-through)
  for (const [y, h] of [[0.67, 0.088], [0.87, 0.105]]) {
    bx(g, oak, 0, y, -0.22 - (y - 0.47) * 0.05, 0.41, h, 0.032).rotation.x = -0.05;
  }
  return { group: g, seat };
}

export function buildGlobe(mats = {}) {
  const g = new T.Group();
  const walnut = mats.walnut || std('#3f291e', .46, .06);
  const brass = mats.brass || std('#c89f54', .26, .80);

  // Stepped turned walnut base
  lathe(g, walnut, 0, 0, 0, [
    [0.001, 0], [0.115, 0], [0.118, 0.016], [0.098, 0.032],
    [0.068, 0.042], [0.032, 0.052], [0.022, 0.085], [0.030, 0.098], [0.018, 0.108],
  ], 32);
  cyl(g, brass, 0, 0.042, 0, 0.036, 0.009, 0.036, 24);
  cyl(g, brass, 0, 0.106, 0, 0.018, 0.014, 0.022, 20);

  // Meridian cradle pivot centered at globe center
  const centerY = 0.278;
  // Curved brass meridian half-ring (rotated into XY plane, opening toward -X or +X)
  const ring = new T.Mesh(new T.TorusGeometry(0.168, 0.0085, 12, 48, pi), brass);
  ring.position.set(0, centerY, 0);
  ring.rotation.z = -pi / 2 + 0.41; // 23.5 deg axial tilt
  ring.castShadow = true;
  g.add(ring);

  // Equirectangular procedural world-map texture
  const tex = makeCanvasTex(512, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#eef4f7');
    grad.addColorStop(0.1, '#2d6285');
    grad.addColorStop(0.5, '#3b7fa1');
    grad.addColorStop(0.9, '#2d6285');
    grad.addColorStop(1, '#eef4f7');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Stylized recognizable continents (vintage olive/ochre palette)
    const land = [
      // North America
      [[65, 58], [135, 48], [150, 78], [128, 108], [116, 126], [96, 118], [76, 92]],
      // South America
      [[128, 134], [160, 142], [170, 168], [148, 212], [134, 216], [122, 168]],
      // Greenland
      [[175, 28], [202, 26], [206, 48], [182, 50]],
      // Europe
      [[235, 52], [278, 48], [292, 74], [268, 92], [238, 86]],
      // Africa
      [[242, 98], [294, 96], [312, 128], [292, 184], [268, 188], [248, 142]],
      // Asia
      [[288, 46], [398, 44], [428, 76], [412, 112], [372, 130], [336, 114], [298, 92]],
      // India & SE Asia
      [[344, 114], [364, 118], [354, 152]],
      [[386, 118], [412, 128], [402, 148]],
      // Australia
      [[404, 166], [448, 162], [456, 192], [418, 200]],
    ];
    for (const poly of land) {
      ctx.beginPath();
      poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fillStyle = '#9aa876';
      ctx.fill();
      ctx.strokeStyle = '#6f784d';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    // Delicate gold lat/lon graticule
    ctx.strokeStyle = 'rgba(232, 208, 146, 0.35)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 42.66) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 32; y < h; y += 32) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    // Equator highlight
    ctx.strokeStyle = 'rgba(230, 192, 92, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
  });

  const globePivot = new T.Group();
  globePivot.position.set(0, centerY, 0);
  globePivot.rotation.z = -0.41;
  g.add(globePivot);

  const sphere = new T.Mesh(new T.SphereGeometry(0.145, 36, 24), new T.MeshStandardMaterial({ map: tex, roughness: .36, metalness: .08 }));
  sphere.castShadow = true;
  globePivot.add(sphere);

  // Polar brass finials connecting sphere to meridian ring
  for (const s of [-1, 1]) {
    cyl(globePivot, brass, 0, s * 0.156, 0, 0.008, 0.026, 0.008, 12);
    const fin = new T.Mesh(new T.SphereGeometry(0.011, 10, 8), brass);
    fin.position.y = s * 0.172;
    globePivot.add(fin);
  }
  return g;
}

export function buildToilet(mats = {}) {
  const g = new T.Group();
  const porc = mats.porcelain || std('#f5f3ee', .16, .04);
  const chrome = mats.chrome || std('#cfd6d8', .14, .92);
  const water = new T.MeshStandardMaterial({ color: '#a8d6e4', roughness: .05, metalness: .1, transparent: true, opacity: .7 });

  // Chamfered tank against rear wall (local z = -0.26)
  bx(g, porc, 0, 0.56, -0.25, 0.42, 0.46, 0.21);
  bx(g, porc, 0, 0.805, -0.248, 0.445, 0.036, 0.228);
  // Chrome dual-flush split button on top of tank
  cyl(g, chrome, 0, 0.828, -0.248, 0.032, 0.012, 0.032, 20);
  bx(g, std('#90989a', .3, .8), 0, 0.835, -0.248, 0.004, 0.004, 0.058);

  // Rear bridge shroud connecting tank to bowl
  bx(g, porc, 0, 0.23, -0.14, 0.31, 0.40, 0.26);

  // Sculpted bowl & pedestal (LatheGeometry)
  const bowl = lathe(g, porc, 0, 0, 0.11, [
    [0.001, 0], [0.145, 0], [0.155, 0.06], [0.145, 0.16],
    [0.185, 0.26], [0.215, 0.38], [0.222, 0.42], [0.185, 0.42],
    [0.155, 0.30], [0.10, 0.20], [0.001, 0.19],
  ], 32);
  bowl.scale.set(0.92, 1, 1.18);

  // Clear inner water surface
  const ws = new T.Mesh(new T.CircleGeometry(0.115, 22), water);
  ws.rotation.x = -pi / 2;
  ws.scale.set(0.86, 1.1, 1);
  ws.position.set(0, 0.235, 0.11);
  g.add(ws);

  // Hinged contoured seat ring + rear hinges + slightly raised back lid
  const seat = new T.Mesh(new T.TorusGeometry(0.172, 0.024, 12, 36), porc);
  seat.rotation.x = pi / 2;
  seat.scale.set(0.94, 1.18, 0.65);
  seat.position.set(0, 0.432, 0.105);
  g.add(seat);
  for (const s of [-0.08, 0.08]) cyl(g, chrome, s, 0.445, -0.11, 0.012, 0.022, 0.012, 12);
  // Vertical seat lid resting softly against tank
  const lid = new T.Mesh(new T.CylinderGeometry(0.18, 0.18, 0.02, 28), porc);
  lid.scale.set(0.94, 1, 1.15);
  lid.rotation.x = pi / 2 - 0.14;
  lid.position.set(0, 0.625, -0.115);
  g.add(lid);
  return g;
}

export function buildShowerFixture(mats = {}) {
  const g = new T.Group();
  const chrome = mats.chrome || std('#cdd4d6', .14, .92);
  const dark = mats.dark || std('#313538', .45, .3);

  // Vertical riser rail
  cyl(g, chrome, 0, 1.56, 0.04, 0.014, 1.38, 0.014, 16);
  // Wall mounting brackets
  for (const y of [0.95, 2.08]) cyl(g, chrome, 0, y, 0.015, 0.022, 0.05, 0.022, 14).rotation.x = pi / 2;
  // Thermostatic mixer bar with twin temperature/flow dials
  cyl(g, chrome, 0, 1.02, 0.072, 0.026, 0.30, 0.026, 20).rotation.z = pi / 2;
  for (const s of [-0.15, 0.15]) {
    cyl(g, chrome, s, 1.02, 0.072, 0.030, 0.034, 0.030, 18).rotation.z = pi / 2;
    cyl(g, chrome, s * 0.72, 1.02, 0.018, 0.032, 0.038, 0.032, 16).rotation.x = pi / 2;
  }
  // Overhead rainfall shower arm & wide flat disc head
  cyl(g, chrome, 0, 2.25, 0.20, 0.014, 0.36, 0.014, 14).rotation.x = pi / 2;
  cyl(g, chrome, 0, 2.20, 0.36, 0.155, 0.022, 0.155, 32);
  cyl(g, dark, 0, 2.186, 0.36, 0.138, 0.006, 0.138, 28);
  // Handheld wand holder + flexible hose curve
  bx(g, chrome, 0.045, 1.48, 0.07, 0.05, 0.03, 0.05);
  cyl(g, chrome, 0.068, 1.42, 0.09, 0.014, 0.16, 0.011, 12);
  cyl(g, chrome, 0.068, 1.52, 0.115, 0.042, 0.018, 0.042, 20).rotation.x = pi / 2 - 0.35;
  const hoseCurve = new T.CatmullRomCurve3([
    new T.Vector3(0, 0.99, 0.072),
    new T.Vector3(0.08, 0.72, 0.09),
    new T.Vector3(0.11, 1.05, 0.09),
    new T.Vector3(0.068, 1.34, 0.09),
  ]);
  g.add(new T.Mesh(new T.TubeGeometry(hoseCurve, 18, 0.0085, 8, false), chrome));
  return g;
}

export function buildShampooBottle(color = '#7aa29a') {
  const g = new T.Group();
  const bodyMat = std(color, .28, .05);
  const ivory = std('#f2eee4', .45, 0);
  const chrome = std('#d0d6d8', .18, .88);
  lathe(g, bodyMat, 0, 0, 0, [
    [0.001, 0], [0.056, 0], [0.062, 0.016], [0.062, 0.165],
    [0.054, 0.195], [0.024, 0.212], [0.024, 0.228],
  ], 22);
  // Label wrap
  cyl(g, ivory, 0, 0.10, 0, 0.0635, 0.085, 0.0635, 22);
  // Chrome pump collar + stem + spout nozzle
  cyl(g, chrome, 0, 0.236, 0, 0.026, 0.022, 0.026, 16);
  cyl(g, chrome, 0, 0.258, 0, 0.008, 0.028, 0.008, 12);
  bx(g, chrome, 0, 0.272, 0.024, 0.016, 0.011, 0.058);
  return g;
}

export function buildTowelBar(mats = {}) {
  const g = new T.Group();
  const brass = mats.brass || std('#c89f54', .26, .82);
  for (const sx of [-0.30, 0.30]) {
    cyl(g, brass, sx, 0, 0.016, 0.022, 0.032, 0.022, 14).rotation.x = pi / 2;
    cyl(g, brass, sx, 0, 0.06, 0.010, 0.09, 0.010, 12).rotation.x = pi / 2;
  }
  cyl(g, brass, 0, 0, 0.098, 0.011, 0.64, 0.011, 16).rotation.z = pi / 2;
  // Two plush draped folded towels
  for (const [tx, color] of [[-0.14, '#eef0ec'], [0.14, '#88a8a0']]) {
    const tMat = std(color, .94, 0);
    bx(g, tMat, tx, -0.22, 0.098, 0.22, 0.44, 0.054);
    cyl(g, tMat, tx, 0.0, 0.098, 0.027, 0.22, 0.027, 16).rotation.z = pi / 2;
  }
  return g;
}

export function buildTpHolder(mats = {}) {
  const g = new T.Group();
  const chrome = mats.chrome || std('#cfd6d8', .14, .92);
  cyl(g, chrome, -0.08, 0, 0.016, 0.02, 0.032, 0.02, 12).rotation.x = pi / 2;
  bx(g, chrome, -0.08, 0, 0.058, 0.014, 0.014, 0.08);
  cyl(g, chrome, 0, 0, 0.095, 0.008, 0.16, 0.008, 12).rotation.z = pi / 2;
  // Tissue roll + hanging flap
  const roll = cyl(g, std('#f7f5f0', .92, 0), 0, 0, 0.095, 0.054, 0.11, 0.054, 22);
  roll.rotation.z = pi / 2;
  bx(g, std('#f7f5f0', .92, 0), 0, -0.095, 0.146, 0.108, 0.14, 0.004);
  return g;
}

export function buildVanityDetails(mats = {}) {
  const g = new T.Group();
  const chrome = mats.chrome || std('#cfd6d8', .14, .92);
  const porc = mats.porcelain || std('#f5f3ee', .16, .04);
  // Sculpted vessel basin
  lathe(g, porc, 0, 0.0, 0, [
    [0.001, 0], [0.22, 0], [0.30, 0.028], [0.35, 0.115],
    [0.34, 0.125], [0.32, 0.125], [0.28, 0.045], [0.001, 0.022],
  ], 36).scale.set(1, 1, 0.72);
  // Chrome drain
  cyl(g, chrome, 0, 0.025, 0, 0.026, 0.006, 0.026, 16);
  // Curved gooseneck mixer faucet + lever
  const spoutCurve = new T.CatmullRomCurve3([
    new T.Vector3(0, 0.0, -0.22),
    new T.Vector3(0, 0.18, -0.22),
    new T.Vector3(0, 0.27, -0.15),
    new T.Vector3(0, 0.24, -0.07),
  ]);
  g.add(new T.Mesh(new T.TubeGeometry(spoutCurve, 18, 0.013, 12, false), chrome));
  cyl(g, chrome, 0, 0.012, -0.22, 0.026, 0.024, 0.026, 16);
  bx(g, chrome, 0.055, 0.085, -0.22, 0.075, 0.012, 0.018);
  // Soap dispenser + toothbrush tumbler
  const soap = buildShampooBottle('#c4b49a');
  soap.scale.setScalar(0.62);
  soap.position.set(0.46, 0, -0.08);
  g.add(soap);
  cyl(g, std('#e4e0d6', .38, 0), -0.46, 0.058, -0.08, 0.038, 0.116, 0.032, 20);
  for (const [bxOff, col] of [[-0.01, '#4b8a82'], [0.012, '#d8826a']]) {
    const brush = cyl(g, std(col, .5, 0), -0.46 + bxOff, 0.115, -0.08, 0.005, 0.15, 0.005, 8);
    brush.rotation.z = bxOff * 16;
  }
  return g;
}

export function makeMarbleTileMat(repeatX = 6, repeatY = 3) {
  const tex = makeCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#e7e4dc';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(130, 128, 122, 0.25)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 16; i++) {
      ctx.beginPath();
      const sy = Math.random() * h;
      ctx.moveTo(0, sy);
      ctx.bezierCurveTo(w * 0.3, sy + (Math.random() - 0.5) * 90, w * 0.7, sy + (Math.random() - 0.5) * 90, w, sy + (Math.random() - 0.5) * 60);
      ctx.stroke();
    }
    ctx.strokeStyle = '#c4beb2';
    ctx.lineWidth = 4;
    for (const pos of [0, 256, 512]) {
      ctx.beginPath(); ctx.moveTo(pos, 0); ctx.lineTo(pos, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, pos); ctx.lineTo(w, pos); ctx.stroke();
    }
  });
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return std('#ffffff', .26, .04, { map: tex });
}

export function makeSubwayTileMat(repeatX = 4, repeatY = 3) {
  const tex = makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#dcd6ca';
    ctx.fillRect(0, 0, w, h);
    const rows = 8, cols = 4, rh = h / rows, cw = w / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw / 2);
      for (let c = -1; c <= cols; c++) {
        ctx.fillStyle = (r + c) % 3 === 0 ? '#f3efe6' : '#ece7dc';
        ctx.fillRect(c * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
      }
    }
  });
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return std('#ffffff', .22, .05, { map: tex });
}

export function makeBathMatMat() {
  const tex = makeCanvasTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#c9c2b2';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#b4ab98';
    for (let y = 10; y < h; y += 14) ctx.fillRect(8, y, w - 16, 4);
    ctx.strokeStyle = '#9c927d';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);
  });
  return std('#ffffff', .95, 0, { map: tex });
}

// =========================================================================
// FINE UTILITY ROOM WASHER & DRYER + LAUNDRY ACCESSORIES + IRONING STATION
// =========================================================================
export function buildWasherDryerUnit(mats = {}) {
  const g = new T.Group();
  const oak = mats.oak || std('#c5a374', .58, .02);
  const white = std('#f3f1ec', .28, .06);
  const chrome = mats.chrome || std('#cfd6d8', .14, .92);
  const drumMat = std('#2b3136', .34, .78);
  const ledBg = std('#14191e', .26, .25);
  const ledGlow = new T.MeshBasicMaterial({ color: '#78e2c4' });
  const glassMat = new T.MeshStandardMaterial({
    color: '#c8d6d8', roughness: .06, metalness: .12,
    transparent: true, opacity: .38, depthWrite: false,
  });

  // Oak wraparound counter frame (left, center divider, right, plinth, thick top slab)
  bx(g, oak, -0.96, 0.50, 0, 0.06, 1.00, 0.90);
  bx(g, oak, 0.96, 0.50, 0, 0.06, 1.00, 0.90);
  bx(g, oak, 0, 0.50, 0, 0.04, 1.00, 0.88);
  bx(g, oak, 0, 0.025, 0, 1.98, 0.05, 0.88);
  const topSlab = bx(g, oak, 0, 1.025, 0, 2.02, 0.065, 0.96);

  for (let i = 0; i < 2; i++) {
    const cx = i === 0 ? -0.475 : 0.475;
    const isWasher = i === 0;
    const unit = new T.Group();
    unit.position.set(cx, 0, 0);
    g.add(unit);

    // Appliance body cabinet with recessed toe-kick
    bx(unit, std('#d8d4cc', .5, .1), 0, 0.055, 0.02, 0.84, 0.09, 0.80);
    bx(unit, white, 0, 0.54, 0.02, 0.86, 0.88, 0.84);
    // Subtle front seam panel line separating control fascia from main front
    bx(unit, std('#c8c3b8', .45, .08), 0, 0.815, -0.402, 0.85, 0.008, 0.012, false);

    // Slide-out detergent dispenser drawer (top-left)
    bx(unit, white, -0.25, 0.895, -0.408, 0.28, 0.125, 0.024, false);
    bx(unit, chrome, -0.25, 0.895, -0.422, 0.14, 0.018, 0.014, false);

    // Digital dark LED control panel + glowing indicators + program dial knob
    bx(unit, ledBg, 0.22, 0.895, -0.408, 0.34, 0.115, 0.022, false);
    bx(unit, ledGlow, 0.28, 0.905, -0.421, 0.10, 0.032, 0.006, false);
    for (let d = 0; d < 3; d++) {
      bx(unit, std(d === 0 ? '#55c7a2' : '#707880', .3, .4), 0.11 + d * 0.042, 0.875, -0.421, 0.024, 0.016, 0.008, false);
    }
    const dial = cyl(unit, chrome, 0.00, 0.895, -0.422, 0.048, 0.032, 0.052, 24);
    dial.rotation.x = pi / 2;
    const dialFace = cyl(unit, white, 0.00, 0.895, -0.439, 0.036, 0.008, 0.036, 20);
    dialFace.rotation.x = pi / 2;

    // Deep recessed stainless-steel inner drum cavity + back plate + 3 inner drum paddles
    const drumCavity = new T.Mesh(new T.CylinderGeometry(0.245, 0.245, 0.24, 28, 1, true), drumMat);
    drumCavity.rotation.x = pi / 2;
    drumCavity.position.set(0, 0.445, -0.29);
    unit.add(drumCavity);
    const drumBack = cyl(unit, std('#3d454c', .30, .82), 0, 0.445, -0.175, 0.244, 0.02, 0.244, 24);
    drumBack.rotation.x = pi / 2;
    for (let p = 0; p < 3; p++) {
      const a = (p / 3) * pi * 2 + (isWasher ? 0.3 : -0.4);
      const paddle = bx(unit, chrome, Math.cos(a) * 0.21, 0.445 + Math.sin(a) * 0.21, -0.28, 0.032, 0.06, 0.18, false);
      paddle.rotation.z = a;
    }

    // Thick rubber gasket ring + sculpted chrome outer bezel torus + door hinge + latch handle
    const gasket = new T.Mesh(new T.TorusGeometry(0.262, 0.026, 12, 32), std('#3b4045', .85, .05));
    gasket.position.set(0, 0.445, -0.404);
    unit.add(gasket);
    const bezel = new T.Mesh(new T.TorusGeometry(0.292, 0.030, 14, 36), chrome);
    bezel.position.set(0, 0.445, -0.422);
    unit.add(bezel);
    // Curved clear tinted porthole glass
    const doorGlass = new T.Mesh(new T.SphereGeometry(0.258, 24, 14, 0, pi * 2, 0, pi * 0.42), glassMat);
    doorGlass.rotation.x = -pi / 2;
    doorGlass.scale.set(1, 0.24, 1);
    doorGlass.position.set(0, 0.445, -0.404);
    unit.add(doorGlass);
    // Ergonomic latch handle & hinge
    bx(unit, chrome, -0.295, 0.445, -0.426, 0.036, 0.11, 0.034, false);
    bx(unit, std('#2c3034', .6, .2), 0.292, 0.445, -0.418, 0.030, 0.095, 0.026, false);
  }

  // Sculpted detergent jug + fabric softener bottle + spray bottle on top counter
  function makeJug(x, z, bodyHex, capHex, h = 0.27) {
    const jug = new T.Group();
    jug.position.set(x, 1.058, z);
    const mat = std(bodyHex, .34, .04);
    lathe(jug, mat, 0, 0, 0, [
      [0.001, 0], [0.072, 0], [0.084, 0.025], [0.084, h * 0.65],
      [0.056, h * 0.86], [0.032, h * 0.94], [0.001, h * 0.94],
    ], 18);
    // Side molded handle arch
    const hCurve = new T.CatmullRomCurve3([
      new T.Vector3(0.068, h * 0.22, 0),
      new T.Vector3(0.118, h * 0.34, 0),
      new T.Vector3(0.112, h * 0.62, 0),
      new T.Vector3(0.058, h * 0.72, 0),
    ]);
    jug.add(new T.Mesh(new T.TubeGeometry(hCurve, 12, 0.013, 8, false), mat));
    cyl(jug, std(capHex, .35, .06), 0, h * 0.97, 0, 0.034, 0.044, 0.034, 14);
    bx(jug, std('#f7f4ee', .6, 0), 0, h * 0.42, -0.078, 0.085, 0.095, 0.012, false);
    g.add(jug);
  }
  makeJug(-0.26, -0.02, '#f29ea8', '#e36e7e', 0.24);
  makeJug(-0.04, 0.04, '#6aaec9', '#407e99', 0.27);

  // White woven laundry basket (left side of counter)
  const wBasket = new T.Group();
  wBasket.position.set(-0.68, 1.058, 0.04);
  const wMat = std('#eeece6', .65, 0);
  bx(wBasket, wMat, 0, 0.012, 0, 0.42, 0.024, 0.30, false);
  for (const s of [-1, 1]) {
    bx(wBasket, wMat, 0, 0.11, s * 0.145, 0.42, 0.18, 0.018, false);
    bx(wBasket, wMat, s * 0.205, 0.11, 0, 0.018, 0.18, 0.30, false);
  }
  // Folded soft cloth hint inside basket
  bx(wBasket, std('#cfd8d6', .92, 0), 0, 0.08, 0, 0.34, 0.10, 0.22, false);
  g.add(wBasket);

  return { group: g, topSlab };
}

export function buildIroningBoard(mats = {}) {
  const g = new T.Group();
  const steel = mats.steel || std('#8d969c', .30, .78);
  const padTex = makeCanvasTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#e7edf0';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#739bb0';
    for (let x = 0; x < w; x += 28) ctx.fillRect(x, 0, 12, h);
  });
  const padMat = std('#ffffff', .90, 0, { map: padTex });

  // Scissor X-frame steel legs
  for (const dir of [-1, 1]) {
    const leg = cyl(g, steel, 0, 0.42, 0, 0.014, 0.96, 0.014, 10);
    leg.rotation.z = dir * 0.56;
    const foot = cyl(g, std('#2d3134', .7, .1), dir * 0.28, 0.016, 0, 0.018, 0.34, 0.018, 10);
    foot.rotation.x = pi / 2;
  }
  // Rounded ironing surface
  const boardShape = new T.Shape();
  boardShape.moveTo(-0.56, -0.17);
  boardShape.lineTo(0.28, -0.17);
  boardShape.quadraticCurveTo(0.56, -0.11, 0.60, 0);
  boardShape.quadraticCurveTo(0.56, 0.11, 0.28, 0.17);
  boardShape.lineTo(-0.56, 0.17);
  boardShape.quadraticCurveTo(-0.62, 0.10, -0.62, 0);
  boardShape.quadraticCurveTo(-0.62, -0.10, -0.56, -0.17);
  const boardGeo = new T.ExtrudeGeometry(boardShape, { depth: 0.036, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 });
  const board = new T.Mesh(boardGeo, padMat);
  board.rotation.x = -pi / 2;
  board.position.set(0, 0.80, 0);
  board.castShadow = true;
  g.add(board);

  // Steam iron resting on wide end
  const iron = new T.Group();
  iron.position.set(-0.34, 0.85, 0);
  iron.rotation.y = 0.2;
  const teal = std('#5c96a8', .32, .12);
  const chrome = mats.chrome || std('#cfd6d8', .14, .92);
  bx(iron, chrome, 0, 0.008, 0, 0.22, 0.014, 0.11, false);
  bx(iron, teal, -0.02, 0.048, 0, 0.17, 0.068, 0.092, false);
  bx(iron, std('#f6f4ef', .35, 0), 0.02, 0.098, 0, 0.16, 0.022, 0.034, false);
  g.add(iron);
  return g;
}

export function buildCleaningToolRack(mats = {}) {
  const g = new T.Group();
  const walnut = mats.walnut || std('#634730', .52, .03);
  const dark = mats.dark || std('#2f353b', .42, .45);
  const straw = std('#d2bc8c', .92, 0);
  const steel = mats.steel || std('#9ea8ae', .24, .82);

  bx(g, walnut, 0, 1.48, 0, 0.56, 0.09, 0.035, false);
  // Wooden broom
  cyl(g, std('#c4a06c', .6, 0), -0.16, 0.82, 0.055, 0.013, 1.38, 0.013, 10);
  bx(g, walnut, -0.16, 0.13, 0.055, 0.20, 0.05, 0.055);
  bx(g, straw, -0.16, 0.06, 0.055, 0.22, 0.10, 0.050);

  // Cordless stick vacuum
  cyl(g, steel, 0.14, 0.90, 0.065, 0.016, 1.12, 0.016, 12);
  bx(g, dark, 0.14, 1.42, 0.075, 0.10, 0.24, 0.12);
  bx(g, std('#b65e46', .4, .2), 0.14, 1.40, 0.11, 0.08, 0.11, 0.06);
  bx(g, dark, 0.14, 0.045, 0.075, 0.22, 0.055, 0.14);
  return g;
}

// =========================================================================
// STUDY ROOM ARTWORK & READING CORNER DECOR
// =========================================================================
export function buildWorldMapArt(mats = {}) {
  const g = new T.Group();
  const walnut = mats.walnut || std('#634730', .52, .03);
  const tex = makeCanvasTex(512, 300, (ctx, w, h) => {
    ctx.fillStyle = '#eadec8';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d3c1a2';
    ctx.lineWidth = 1;
    for (let x = 32; x < w; x += 48) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 30; y < h; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    // Stylized antique continent silhouettes
    ctx.fillStyle = '#9c7f5f';
    const blobs = [
      [[60,70],[115,52],[152,85],[138,132],[102,145],[78,124],[52,102]], // N.America
      [[112,158],[145,168],[155,212],[132,262],[112,248],[108,195]], // S.America
      [[222,68],[275,58],[308,74],[298,108],[242,115],[220,96]], // Europe
      [[228,122],[288,120],[310,164],[284,232],[252,238],[236,184],[216,154]], // Africa
      [[298,64],[410,56],[438,98],[422,148],[368,162],[320,148],[298,112]], // Asia
      [[388,194],[438,188],[448,224],[414,242],[384,226]], // Australia
    ];
    for (const pts of blobs) {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = '#6c5238';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, w - 20, h - 20);
  });
  bx(g, walnut, 0, 0, 0, 1.56, 0.94, 0.045);
  const art = new T.Mesh(new T.PlaneGeometry(1.44, 0.82), new T.MeshStandardMaterial({ map: tex, roughness: .82 }));
  art.position.z = 0.025;
  g.add(art);
  return g;
}

export function buildMinimalArtPrint(variant = 0, w = 0.56, h = 0.68, mats = {}) {
  const g = new T.Group();
  const walnut = mats.walnut || std('#634730', .52, .03);
  const tex = makeCanvasTex(256, 300, (ctx, cw, ch) => {
    ctx.fillStyle = '#f5efe4';
    ctx.fillRect(0, 0, cw, ch);
    if (variant === 0) {
      ctx.fillStyle = '#c8845a';
      ctx.beginPath(); ctx.arc(cw * 0.62, ch * 0.34, 42, 0, pi * 2); ctx.fill();
      ctx.fillStyle = '#4e4135';
      ctx.beginPath(); ctx.moveTo(28, ch - 42); ctx.lineTo(106, ch * 0.44); ctx.lineTo(186, ch - 42); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#8b6d52';
      ctx.beginPath(); ctx.moveTo(104, ch - 42); ctx.lineTo(174, ch * 0.56); ctx.lineTo(cw - 28, ch - 42); ctx.closePath(); ctx.fill();
    } else {
      ctx.fillStyle = '#6c877c';
      ctx.beginPath(); ctx.ellipse(cw * 0.5, ch * 0.58, 72, 48, 0, pi, 0); ctx.fill();
      ctx.fillStyle = '#d4a66a';
      ctx.beginPath(); ctx.arc(cw * 0.38, ch * 0.38, 28, 0, pi * 2); ctx.fill();
      ctx.fillStyle = '#53463a';
      ctx.fillRect(32, ch * 0.62, cw - 64, 34);
    }
  });
  bx(g, walnut, 0, 0, 0, w, h, 0.036);
  const art = new T.Mesh(new T.PlaneGeometry(w - 0.08, h - 0.08), new T.MeshStandardMaterial({ map: tex, roughness: .85 }));
  art.position.z = 0.020;
  g.add(art);
  return g;
}

export function buildReadingArmchair(mats = {}) {
  const g = new T.Group();
  const walnut = mats.walnut || std('#5a3d27', .52, .04);
  const teal = std('#4c8582', .88, 0);
  const olive = std('#8c914d', .90, 0);
  for (const sx of [-0.34, 0.34]) for (const sz of [-0.30, 0.30]) {
    cyl(g, walnut, sx, 0.14, sz, 0.026, 0.28, 0.018, 12);
  }
  bx(g, teal, 0, 0.32, 0.02, 0.84, 0.18, 0.78);
  bx(g, teal, 0, 0.64, -0.30, 0.84, 0.52, 0.18);
  for (const sx of [-0.35, 0.35]) bx(g, teal, sx, 0.50, 0.04, 0.15, 0.26, 0.72);
  const pillow = bx(g, olive, -0.10, 0.53, -0.14, 0.34, 0.30, 0.11, false);
  pillow.rotation.set(-0.22, 0.22, -0.06);
  return g;
}

export function buildRoundSideTable(mats = {}) {
  const g = new T.Group();
  const walnut = mats.walnut || std('#634730', .50, .04);
  const cream = mats.cream || std('#f0ebe0', .34, 0);
  cyl(g, walnut, 0, 0.46, 0, 0.28, 0.042, 0.28, 28);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * pi * 2;
    const leg = cyl(g, walnut, Math.cos(a) * 0.18, 0.23, Math.sin(a) * 0.18, 0.020, 0.46, 0.014, 10);
    leg.rotation.z = -Math.cos(a) * 0.12;
    leg.rotation.x = Math.sin(a) * 0.12;
  }
  // Closed hardcover book + ceramic mug
  bx(g, std('#7d493a', .7, 0), -0.05, 0.498, 0.03, 0.20, 0.034, 0.15, false);
  cyl(g, cream, 0.10, 0.525, -0.06, 0.038, 0.082, 0.034, 16, false);
  return g;
}

export function buildDeskDecorCluster(mats = {}) {
  const g = new T.Group();
  const walnut = mats.walnut || std('#634730', .50, .04);
  const brass = mats.brass || std('#c89f54', .26, .82);
  const paper = std('#f7f2e7', .82, 0);
  // Open lined notebook + brass pen (placed front-center of study desk)
  bx(g, std('#4a3c30', .7, 0), 0.12, 0.006, 0.24, 0.34, 0.010, 0.24, false);
  bx(g, paper, 0.03, 0.013, 0.24, 0.15, 0.008, 0.22, false);
  bx(g, paper, 0.21, 0.013, 0.24, 0.15, 0.008, 0.22, false);
  cyl(g, brass, 0.28, 0.022, 0.22, 0.005, 0.16, 0.005, 8, false).rotation.set(pi / 2, 0, -0.35);
  // Walnut pen cup with 4 colored pencils
  cyl(g, walnut, 0.46, 0.055, 0.14, 0.036, 0.11, 0.034, 16, false);
  for (const [ox, oz, col] of [[-0.01, 0, '#c85a48'], [0.012, 0.008, '#4a7a88'], [0.002, -0.012, '#d8aa54'], [-0.008, 0.010, '#2e3338']]) {
    const p = cyl(g, std(col, .6, 0), 0.46 + ox, 0.125, 0.14 + oz, 0.004, 0.15, 0.004, 6, false);
    p.rotation.z = ox * 10;
  }
  // Stacked hardcover books on right-front corner
  bx(g, std('#536d6a', .7, 0), 0.72, 0.018, 0.12, 0.24, 0.036, 0.18, false);
  bx(g, std('#9c5646', .7, 0), 0.72, 0.052, 0.12, 0.21, 0.032, 0.16, false);
  bx(g, std('#d8c7a6', .7, 0), 0.72, 0.082, 0.12, 0.19, 0.028, 0.15, false);
  return g;
}

export function buildSmallPlant(potHex = '#e6dfd2', leafy = false) {
  const g = new T.Group();
  const potMat = std(potHex, .46, .02);
  const leafMat = std('#4c7a48', .74, 0);
  const leafDark = std('#365e36', .76, 0);
  lathe(g, potMat, 0, 0, 0, [[0.001, 0], [0.075, 0], [0.105, 0.15], [0.098, 0.16], [0.001, 0.14]], 18);
  const count = leafy ? 9 : 6;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * pi * 2 + i * 0.2;
    const h = leafy ? 0.20 + (i % 3) * 0.06 : 0.26 + (i % 2) * 0.07;
    const leaf = new T.Mesh(new T.SphereGeometry(leafy ? 0.068 : 0.036, 10, 8), i % 2 ? leafMat : leafDark);
    leaf.scale.set(leafy ? 0.95 : 0.65, h / 0.12, 0.28);
    leaf.position.set(Math.cos(a) * 0.055, 0.15 + h * 0.35, Math.sin(a) * 0.055);
    leaf.rotation.set(Math.sin(a) * 0.55, a, -Math.cos(a) * 0.55);
    g.add(leaf);
  }
  return g;
}
