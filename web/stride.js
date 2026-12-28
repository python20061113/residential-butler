import * as T from './vendor/three.module.js';
export function skeleton(root,box,round,dark,brass){
  const body=new T.Group();body.position.y=.76;root.add(body);
  for(const part of [...root.children])if(part!==body&&part.position.y>.08)body.attach(part);
  const legs=[-1,1].map(side=>{
    const hip=new T.Group(),knee=new T.Group(),foot=new T.Group();
    hip.position.x=side*.103;root.add(hip);hip.add(knee);knee.add(foot);
    knee.position.y=-.355;foot.position.y=-.347;
    round(hip,dark,0,-.162,0,.084,.225,.09);
    round(knee,brass,0,0,0,.071,.069,.072);
    round(knee,dark,0,-.162,-.008,.071,.185,.078);
    round(foot,brass,0,.024,0,.061,.046,.06);
    box(0,-.024,.047,.144,.09,.241,dark,false,foot);
    box(0,-.065,.047,.149,.021,.248,brass,false,foot);
    return {hip,knee,foot,side};
  });
  root.userData.rig={body,legs};
  let sitting=0,bend=0,amount=0,runBlend=0,phase=0;
  return (dt,distance,run,pick,sit)=>{
    const damp=(a,b)=>T.MathUtils.damp(a,b,12,dt);
    sitting=damp(sitting,+sit);bend=damp(bend,pick);amount=damp(amount,distance>.0001?1:0);
    runBlend=T.MathUtils.damp(runBlend,run&&distance>.0001?1:0,10,dt);
    const active=amount*(1-sitting)*(1-bend);
    const stride=T.MathUtils.lerp(.48,.96,runBlend);
    phase+=distance*Math.PI/stride;
    const lift=Math.abs(Math.sin(phase));
    const walkBob=.018*lift;
    const runBounce=-.058+.088*Math.pow(lift,.82);
    body.position.y=.752-.28*sitting-.27*bend+active*T.MathUtils.lerp(walkBob,runBounce,runBlend);
    body.position.z=-.32*sitting-.1*bend+active*runBlend*.055;
    const lean=T.MathUtils.lerp(.04,.31,runBlend)+runBlend*.042*Math.cos(phase*2);
    body.rotation.x=bend*1.04+active*lean;
    body.rotation.y=active*T.MathUtils.lerp(.045,.18,runBlend)*Math.cos(phase);
    body.rotation.z=active*T.MathUtils.lerp(.014,.055,runBlend)*Math.cos(phase);
    for(const {hip,knee,foot,side} of legs){
      hip.position.y=body.position.y;hip.position.z=body.position.z;
      const a=phase+(side<0?Math.PI:0);
      const sA=Math.sin(a),cA=Math.cos(a);
      const swing=Math.max(0,sA);
      const halfStride=stride*.5*active;
      const reach=-cA*halfStride+active*runBlend*(.055+.05*Math.max(0,-cA)*swing)+.325*sitting+.1*bend;
      const walkLift=.085*swing;
      const runLift=swing*(.215+.115*Math.max(0,cA));
      const height=Math.max(.24,body.position.y-.076-active*T.MathUtils.lerp(walkLift,runLift,runBlend));
      const dist2=height*height+reach*reach;
      const cosFlex=T.MathUtils.clamp((dist2-.355**2-.347**2)/(2*.355*.347),-1,1);
      const flex=Math.acos(cosFlex);
      hip.rotation.x=-Math.atan2(reach,height)-flex/2;
      knee.rotation.x=flex;
      const toeOff=sA<=0?Math.max(0,cA)*.36:(.42*Math.max(0,cA)-.18*Math.max(0,-cA))*swing;
      const walkPitch=sA>0?.1*swing:-.06*Math.max(0,-cA);
      foot.rotation.x=-hip.rotation.x-flex+active*T.MathUtils.lerp(walkPitch,toeOff,runBlend);
    }
    root.userData.pose=sitting>.1?'sit':bend>.1?'pick':amount>.1?run?'run':'walk':'idle';
    return phase;
  };
}

export function clearLine(a, b, blocked, step = .12) {
  const dist = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.max(1, Math.ceil(dist / step));
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    if (blocked(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false;
  }
  return true;
}

export function findNearestClear(pt, blocked, maxR = 1.05, accept = null) {
  if (!pt) return null;
  if (!blocked(pt.x, pt.z) && (!accept || accept(pt.x, pt.z))) return { x: pt.x, z: pt.z };
  const rings = [.14, .26, .40, .56, .74, .92, 1.08, 1.28, 1.50, 1.75, 2.00];
  for (const r of rings) {
    if (r > maxR + 1e-4) break;
    const count = r < .45 ? 12 : 16;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const x = pt.x + Math.cos(a) * r;
      const z = pt.z + Math.sin(a) * r;
      if (Math.abs(x) > 9.8 || z < -13.35 || z > 21.7) continue;
      if (!blocked(x, z) && (!accept || accept(x, z))) return { x, z };
    }
  }
  return null;
}

// Fast binary-heap 8-directional A* with endpoint unblocking, corner-cut guards, and string-pulling.
export function detour(start, goal, blocked, opts = {}) {
  const step = opts.step ?? .20;
  const maxIter = opts.maxIter ?? 8000;
  const reachTol = opts.reachTol ?? .24;
  const allowPartial = !!opts.allowPartial;
  const maxBestH = allowPartial ? (opts.maxBestH ?? 1.35) : reachTol;

  const s = findNearestClear(start, blocked, 1.35);
  const g = (opts.goalAccept ? findNearestClear(goal, blocked, opts.goalClearR ?? 1.65, opts.goalAccept) : null)
    || findNearestClear(goal, blocked, opts.goalClearR ?? 1.65);
  if (!s || !g) return null;
  if (clearLine(s, g, blocked, .10)) return [{ ...goal, x: g.x, z: g.z }];

  const h = (x, z) => {
    const dx = Math.abs(g.x - x), dz = Math.abs(g.z - z);
    return dx + dz + (Math.SQRT2 - 2) * Math.min(dx, dz);
  };
  const key = (i, j) => (i + 512) * 1024 + (j + 512);
  const startNode = { i: 0, j: 0, x: s.x, z: s.z, g: 0, f: h(s.x, s.z), prev: null };

  // Inline binary min-heap on f
  const heap = [startNode];
  const push = node => {
    heap.push(node);
    let idx = heap.length - 1;
    while (idx > 0) {
      const p = (idx - 1) >> 1;
      if (heap[p].f <= heap[idx].f) break;
      const tmp = heap[p]; heap[p] = heap[idx]; heap[idx] = tmp;
      idx = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let idx = 0, len = heap.length;
      while (true) {
        const l = (idx << 1) + 1, r = l + 1;
        let sm = idx;
        if (l < len && heap[l].f < heap[sm].f) sm = l;
        if (r < len && heap[r].f < heap[sm].f) sm = r;
        if (sm === idx) break;
        const tmp = heap[sm]; heap[sm] = heap[idx]; heap[idx] = tmp;
        idx = sm;
      }
    }
    return top;
  };

  const gScore = new Map([[key(0, 0), 0]]);
  const closed = new Set();
  let best = startNode;
  let bestH = h(s.x, s.z);

  const dirs = [
    [1, 0, step], [-1, 0, step], [0, 1, step], [0, -1, step],
    [1, 1, step * Math.SQRT2], [1, -1, step * Math.SQRT2],
    [-1, 1, step * Math.SQRT2], [-1, -1, step * Math.SQRT2],
  ];

  for (let iter = 0; iter < maxIter && heap.length; iter++) {
    const cur = pop();
    const ck = key(cur.i, cur.j);
    if (closed.has(ck)) continue;
    closed.add(ck);

    const ch = h(cur.x, cur.z);
    if (ch < bestH) { bestH = ch; best = cur; }
    if (ch <= reachTol) break;

    for (const [di, dj, cost] of dirs) {
      const ni = cur.i + di, nj = cur.j + dj;
      const nk = key(ni, nj);
      if (closed.has(nk)) continue;
      const nx = s.x + ni * step, nz = s.z + nj * step;
      if (Math.abs(nx) > 9.82 || nz < -13.35 || nz > 21.75) continue;
      if (blocked(nx, nz)) continue;
      if (di !== 0 && dj !== 0) {
        if (blocked(cur.x + di * step, cur.z) || blocked(cur.x, cur.z + dj * step)) continue;
        if (blocked(cur.x + di * step * .5, cur.z + dj * step * .5)) continue;
      }
      const ng = cur.g + cost;
      if (ng < (gScore.get(nk) ?? Infinity)) {
        gScore.set(nk, ng);
        push({ i: ni, j: nj, x: nx, z: nz, g: ng, f: ng + h(nx, nz), prev: cur });
      }
    }
  }
  if (bestH > maxBestH) return null;
  if (bestH > reachTol && (!allowPartial || !clearLine(best, g, blocked, .10))) return null;
  if (best === startNode && Math.hypot(s.x - g.x, s.z - g.z) > reachTol) return null;

  const raw = [];
  for (let p = best; p && p.prev; p = p.prev) raw.push({ ...goal, x: p.x, z: p.z });
  raw.reverse();
  if (bestH <= reachTol && (!raw.length || Math.hypot(raw.at(-1).x - g.x, raw.at(-1).z - g.z) > .04)) {
    raw.push({ ...goal, x: g.x, z: g.z });
  }
  if (!raw.length) return null;

  // String-pulling: collapse intermediate waypoints whenever line-of-sight is clear
  const smooth = [];
  let anchor = { x: s.x, z: s.z };
  let idx = 0;
  while (idx < raw.length) {
    let farthest = idx;
    for (let j = raw.length - 1; j > idx; j--) {
      if (clearLine(anchor, raw[j], blocked, .10)) { farthest = j; break; }
    }
    smooth.push(raw[farthest]);
    anchor = raw[farthest];
    idx = farthest + 1;
  }
  return smooth;
}
