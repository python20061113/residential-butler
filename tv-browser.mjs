import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const WIDTH = 1280;
const HEIGHT = 720;
const DEFAULT_URLS = {
  living: 'http://127.0.0.1:4323/tv-home.html',
  utility: 'http://127.0.0.1:4323/tv-home.html',
};
const QUALITY_PRESETS = {
  hidden: { active: false, minIntervalMs: 1000 },
  far:    { active: true, maxWidth: 512,  maxHeight: 288, quality: 58, everyNthFrame: 3, minIntervalMs: 65 },
  focus:  { active: true, maxWidth: 1024, maxHeight: 576, quality: 72, everyNthFrame: 1, minIntervalMs: 25 },
};

const BROWSER_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

function findBrowser() {
  for (const p of BROWSER_PATHS) if (existsSync(p)) return p;
  return '';
}

function normalizeUrl(raw) {
  const text = String(raw || '').trim();
  if (!text) return 'https://www.bing.com';
  if (/^https?:\/\//i.test(text)) return text;
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/.*)?$/i.test(text)) return 'https://' + text;
  return 'https://www.bing.com/search?q=' + encodeURIComponent(text);
}

class CdpSession {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.seq = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.ready = new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('CDP连接超时')), 8000);
      this.ws.addEventListener('open', () => { clearTimeout(t); resolve(); }, { once: true });
      this.ws.addEventListener('error', () => { clearTimeout(t); reject(new Error('CDP连接失败')); }, { once: true });
    });
    this.ws.addEventListener('message', ev => {
      let msg;
      try { msg = JSON.parse(String(ev.data)); } catch { return; }
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || 'CDP错误'));
        else resolve(msg.result);
      } else if (msg.method) {
        const handlers = this.listeners.get(msg.method);
        if (handlers) for (const fn of handlers) fn(msg.params);
      }
    });
    this.ws.addEventListener('close', () => {
      for (const { reject } of this.pending.values()) reject(new Error('CDP已关闭'));
      this.pending.clear();
    });
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }
  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      if (this.ws.readyState !== 1) return reject(new Error('CDP未连接'));
      const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error(method+' timeout'))},8000);
      this.pending.set(id,{resolve:v=>{clearTimeout(timer);resolve(v)},reject:e=>{clearTimeout(timer);reject(e)}});
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    try { this.ws.close(); } catch {}
  }
}

export function createTvController({ dataDir }) {
  const profileDir = join(dataDir, 'tv-profile');
  let closing=null,grace;
  let chromeProc = null;
  let debugBase = '';
  let browserWsUrl = '';
  let browserCdp = null;
  let launching = null;
  async function ensureBrowserCdp() {
    if (browserCdp && browserCdp.ws.readyState === 1) return browserCdp;
    if (!browserWsUrl) {
      const base = await ensureBrowser();
      const ver = await fetch(base + '/json/version', { signal: AbortSignal.timeout(4000) }).then(r => r.json());
      if (ver?.webSocketDebuggerUrl) browserWsUrl = ver.webSocketDebuggerUrl;
    }
    if (!browserWsUrl) throw new Error('浏览器控制通道未就绪');
    const c = new CdpSession(browserWsUrl);
    await c.ready;
    c.ws.once('close', () => { if (browserCdp === c) browserCdp = null; });
    browserCdp = c;
    return c;
  }
  const slots = new Map();

  function getSlot(tvId) {
    const id = tvId === 'utility' ? 'utility' : 'living';
    if (!slots.has(id)) {
      slots.set(id, {
        id,
        powered: false,
        url: DEFAULT_URLS[id],
        title: '',
        error: '',
        targetId: '',
        cdp: null,
        latestFrame: null,
        frameSeq: 0,
        lastGain: -1,
        lastPan: 0,
        lastCutoff: 20000,
        desiredAudio: { gain: 1, pan: 0, cutoff: 20000 },
        reapplyTimers: [],
        lastBroadcastAt: 0,
        lastInputAt: 0,
        tierChain: Promise.resolve(),
        qualityTier: 'focus',
        screencasting: false,
        minIntervalMs: QUALITY_PRESETS.focus.minIntervalMs,
        pendingFrame: null,
        flushTimer: null,
        clients: new Set(),
      });
    }
    return slots.get(id);
  }

  async function ensureBrowser() {
    clearTimeout(grace);
    if(closing)await closing;
    if (chromeProc && !chromeProc.killed && debugBase) return debugBase;
    if (launching) return launching;
    launching = (async () => {
      const exe = findBrowser();
      if (!exe) throw new Error('未找到 Chrome 或 Edge 浏览器');
      mkdirSync(profileDir, { recursive: true });
      const proc = spawn(exe, [
        '--headless=new',
        '--remote-debugging-port=0',
        `--window-size=${WIDTH},${HEIGHT}`,
        '--autoplay-policy=no-user-gesture-required',
        '--disable-blink-features=AutomationControlled',
        '--disable-background-timer-throttling',
        '--disable-backgrounding-occluded-windows',
        '--disable-renderer-backgrounding',
        '--disable-ipc-flooding-protection',
        '--disable-extensions',
        '--disable-sync',
        '--disable-default-apps',
        '--disable-component-update',
        '--metrics-recording-only',
        '--no-first-run',
        '--no-default-browser-check',
        `--user-data-dir=${profileDir}`,
        'about:blank',
      ], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
      chromeProc = proc;
      proc.on('exit', () => {
        if (chromeProc === proc) {
          chromeProc = null;
          debugBase = '';
          browserWsUrl = '';
          browserCdp?.close();
          browserCdp = null;
          for (const slot of slots.values()) {
            slot.cdp?.close();
            slot.cdp = null;
            slot.targetId = '';
            slot.powered = false;
          }
        }
      });
      const wsUrl = await new Promise((resolve, reject) => {
        let buf = '';
        const timer = setTimeout(() => reject(new Error('启动后台浏览器超时')), 12000);
        proc.stderr.on('data', chunk => {
          buf += chunk.toString();
          const m = buf.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/[^\s]+)/);
          if (m) { clearTimeout(timer); resolve(m[1]); }
        });
        proc.once('exit', code => { clearTimeout(timer); reject(new Error(`后台浏览器退出(${code})`)); });
        proc.once('error', err => { clearTimeout(timer); reject(err); });
      });
      browserWsUrl = wsUrl;
      debugBase = wsUrl.replace(/^ws:/, 'http:').replace(/\/devtools\/.*/, '');
      return debugBase;
    })().finally(() => { launching = null; });
    return launching;
  }

  function sendFrameNow(slot, buf) {
    slot.lastBroadcastAt = Date.now();
    slot.latestFrame = buf;
    slot.frameSeq++;
    const header = Buffer.from(`--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${buf.length}\r\n\r\n`);
    const tail = Buffer.from('\r\n');
    for (const res of [...slot.clients]) {
      if (res.destroyed || res.writableEnded) {
        slot.clients.delete(res);
        continue;
      }
      if(res.writableNeedDrain)continue;
      try {
        res.write(header);
        res.write(buf);
        res.write(tail);
      } catch {
        slot.clients.delete(res);
      }
    }
  }

  function broadcastFrame(slot, buf) {
    slot.lastFrame=Date.now();
    slot.error='';
    const wait=slot.minIntervalMs-(Date.now()-slot.lastBroadcastAt);
    if(wait<=0){
      clearTimeout(slot.flushTimer);
      slot.flushTimer=null;
      slot.pendingFrame=null;
      sendFrameNow(slot,buf);
      return;
    }
    slot.pendingFrame=buf;
    slot.flushTimer??=setTimeout(()=>{
      const frame=slot.pendingFrame;
      slot.pendingFrame=slot.flushTimer=null;
      if(frame&&slot.powered&&slot.screencasting&&slot.clients.size)sendFrameNow(slot,frame);
    },wait);
  }

  function normalizeTier(tier) {
    return tier === 'hidden' || tier === 'far' || tier === 'focus' ? tier : 'focus';
  }

  async function applyScreencastTierNow(slot, rawTier, forceRestart = false) {
    const tier = normalizeTier(rawTier);
    const prevTier = slot.qualityTier;
    const wasHidden = !slot.screencasting;
    slot.qualityTier = tier;
    const preset = QUALITY_PRESETS[tier];
    slot.minIntervalMs = preset.minIntervalMs;
    if (!slot.powered || !slot.cdp || slot.cdp.ws.readyState !== 1) {
      return { ok: true, tier, skipped: true };
    }
    if (!preset.active) {
      if (slot.screencasting) {
        slot.screencasting = false;
        await slot.cdp.send('Page.stopScreencast').catch(() => {});
      }
      return { ok: true, tier };
    }
    if (!forceRestart && slot.screencasting && prevTier === tier) {
      return { ok: true, tier, cached: true };
    }
    if (slot.screencasting) {
      await slot.cdp.send('Page.stopScreencast').catch(() => {});
    }
    if (tier === 'focus') {
      await slot.cdp.send('Page.bringToFront').catch(() => {});
    }
    slot.screencasting = true;
    await slot.cdp.send('Page.startScreencast', {
      format: 'jpeg',
      quality: preset.quality,
      maxWidth: preset.maxWidth,
      maxHeight: preset.maxHeight,
      everyNthFrame: preset.everyNthFrame,
    }).catch(() => {});
    if ((wasHidden || prevTier !== tier) && slot.powered && slot.cdp) {
      const seqBefore = slot.frameSeq;
      const cdpRef = slot.cdp;
      setTimeout(() => {
        if (!slot.powered || slot.cdp !== cdpRef || !slot.screencasting || slot.frameSeq !== seqBefore) return;
        cdpRef.send('Page.captureScreenshot', { format: 'jpeg', quality: preset.quality })
          .then(r => { if (r?.data && slot.powered && slot.screencasting) broadcastFrame(slot, Buffer.from(r.data, 'base64')); })
          .catch(() => {});
      }, 220);
    }
    return { ok: true, tier, preset: tier };
  }

  function applyScreencastTier(slot, rawTier, forceRestart = false) {
    const run = () => applyScreencastTierNow(slot, rawTier, forceRestart);
    const next = (slot.tierChain || Promise.resolve()).then(run, run);
    slot.tierChain = next.catch(() => {});
    return next;
  }

  async function setQuality(tvId, tier) {
    const slot = getSlot(tvId);
    return applyScreencastTier(slot, tier);
  }

  function clearReapplyTimers(slot) {
    if (!slot.reapplyTimers?.length) return;
    for (const tid of slot.reapplyTimers) clearTimeout(tid);
    slot.reapplyTimers = [];
  }

  function scheduleAudioReapply(slot) {
    clearReapplyTimers(slot);
    if (!slot.powered) return;
    slot.lastGain = -1;
    const run = () => {
      if (!slot.powered || !slot.cdp || slot.cdp.ws.readyState !== 1) return;
      void setAudio(slot.id, { ...slot.desiredAudio, force: true });
    };
    run();
    slot.reapplyTimers.push(setTimeout(run, 350));
    slot.reapplyTimers.push(setTimeout(run, 1200));
  }

  async function ensureTarget(slot, initialUrl) {
    const base = await ensureBrowser();
    if (slot.cdp && slot.cdp.ws.readyState === 1) return slot.cdp;
    const url = normalizeUrl(initialUrl || slot.url || DEFAULT_URLS[slot.id]);
    let info = null;
    try {
      const bCdp = await ensureBrowserCdp();
      const created = await bCdp.send('Target.createTarget', {
        url: 'about:blank',
        width: WIDTH,
        height: HEIGHT,
        newWindow: true,
      });
      if (created?.targetId) {
        const list = await fetch(`${base}/json/list`).then(r => r.json());
        info = list.find(t => t.id === created.targetId) || null;
      }
    } catch {}
    if (!info) {
      const res = await fetch(`${base}/json/new?${encodeURIComponent('about:blank')}`, { method: 'PUT' });
      if (!res.ok) throw new Error('无法创建电视浏览器标签页');
      info = await res.json();
    }
    slot.targetId = info.id;
    const cdp = new CdpSession(info.webSocketDebuggerUrl);
    await cdp.ready;
    slot.cdp = cdp;
    await cdp.send('Page.enable');
    await cdp.send('Page.bringToFront').catch(() => {});
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: WIDTH,
      height: HEIGHT,
      deviceScaleFactor: 1,
      mobile: false,
    });
    // Force all target="_blank" links and window.open() calls to navigate inside this single TV tab
    // and install persistent spatial audio controller across all documents/iframes.
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => {
        const origOpen = window.open;
        window.open = function(u) {
          if (u && typeof u === 'string' && !/^javascript:/i.test(u)) {
            try { location.href = new URL(u, location.href).href; } catch { location.href = u; }
          }
          return window;
        };
        document.addEventListener('click', ev => {
          const a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
          if (!a) return;
          if (a.target === '_blank' || a.target === '_new') a.setAttribute('target', '_self');
        }, true);
        void origOpen;

        const st = window.__houseAudioState = window.__houseAudioState || { g: 1, p: 0, c: 20000, muted: false };
        let mediaDirty = true;
        const canSpatial = el => {
          const src = el.currentSrc || el.src || '';
          if (!src) return false;
          if (src.startsWith('blob:') || src.startsWith('data:')) return true;
          if (el.crossOrigin === 'anonymous' || el.crossOrigin === 'use-credentials') return true;
          try { return new URL(src, location.href).origin === location.origin; } catch { return false; }
        };
        const apply = (rawG, rawP, rawC) => {
          const g = Math.max(0, Math.min(1, Number.isFinite(Number(rawG)) ? Number(rawG) : st.g));
          const p = Math.max(-1, Math.min(1, Number.isFinite(Number(rawP)) ? Number(rawP) : st.p));
          const c = Math.max(140, Math.min(20000, Number.isFinite(Number(rawC)) ? Number(rawC) : st.c));
          const muted = g < 0.003;
          st.g = g; st.p = p; st.c = c; st.muted = muted;

          let ha = window.__houseAudio;
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!ha && AC) {
            try {
              const ctx = new AC();
              const filter = ctx.createBiquadFilter();
              filter.type = 'lowpass';
              filter.frequency.value = c;
              const panner = ctx.createStereoPanner();
              panner.pan.value = p;
              const gainNode = ctx.createGain();
              gainNode.gain.value = muted ? 0 : g;
              filter.connect(panner);
              panner.connect(gainNode);
              gainNode.connect(ctx.destination);
              ha = window.__houseAudio = { ctx, filter, panner, gainNode, map: new WeakSet(), wired: false };
            } catch {}
          }
          if (ha) {
            try { if (ha.ctx.state === 'suspended') ha.ctx.resume().catch(() => {}); } catch {}
            const t = ha.ctx.currentTime || 0;
            try {
              ha.filter.frequency.setTargetAtTime(c, t, 0.10);
              ha.panner.pan.setTargetAtTime(p, t, 0.10);
              ha.gainNode.gain.setTargetAtTime(muted ? 0 : g, t, 0.10);
            } catch {}
          }
          const ctxRunning = !!(ha && ha.ctx.state === 'running');
          if (ha?.wired && !mediaDirty && ctxRunning) return;
          mediaDirty = false;
          window.__houseAudioApplying = true;
          try {
            let foundMedia = false;
            for (const el of document.querySelectorAll('video,audio')) {
              foundMedia = true;
              try {
                if (ctxRunning && !ha.map.has(el) && canSpatial(el)) {
                  const src = ha.ctx.createMediaElementSource(el);
                  src.connect(ha.filter);
                  ha.map.add(el);
                  if (el.dataset && el.dataset.houseMuted === '1') {
                    el.muted = false;
                    el.dataset.houseMuted = '';
                  }
                } else if (ha && ha.map.has(el)) {
                  if (el.dataset && el.dataset.houseMuted === '1' && !muted) {
                    el.muted = false;
                    el.dataset.houseMuted = '';
                  }
                } else {
                  el.volume = g;
                  el.muted = muted;
                  if (el.dataset) el.dataset.houseMuted = muted ? '1' : '';
                }
              } catch {
                try {
                  el.volume = g;
                  el.muted = muted;
                  if (el.dataset) el.dataset.houseMuted = muted ? '1' : '';
                } catch {}
              }
            }
            for (const f of document.querySelectorAll('iframe')) {
              try { f.contentWindow && f.contentWindow.postMessage({ __houseAudio: { g, p, c } }, '*'); } catch {}
            }
            if (ha && foundMedia && ctxRunning) ha.wired = true;
          } finally {
            window.__houseAudioApplying = false;
          }
        };
        window.__applyHouseAudio = apply;
        window.addEventListener('message', ev => {
          const d = ev && ev.data && ev.data.__houseAudio;
          if (d) apply(d.g, d.p, d.c);
        });
        const reapplyFromState = () => {
          if (window.__houseAudioApplying) return;
          mediaDirty = true;
          apply(st.g, st.p, st.c);
        };
        for (const evtName of ['play', 'playing', 'loadedmetadata', 'volumechange']) {
          document.addEventListener(evtName, reapplyFromState, true);
        }
        let obsQueued = false;
        const startObserver = () => {
          if (typeof MutationObserver === 'undefined' || !document.documentElement) return;
          const mo = new MutationObserver(muts => {
            if (obsQueued) return;
            for (const m of muts) {
              for (const n of m.addedNodes || []) {
                const tag = n && n.tagName ? n.tagName.toLowerCase() : '';
                if (tag === 'video' || tag === 'audio' || tag === 'iframe' || (n && n.querySelector && n.querySelector('video,audio,iframe'))) {
                  obsQueued = true;
                  setTimeout(() => { obsQueued = false; reapplyFromState(); }, 80);
                  return;
                }
              }
            }
          });
          mo.observe(document.documentElement, { childList: true, subtree: true });
        };
        if (document.documentElement) startObserver();
        else document.addEventListener('DOMContentLoaded', startObserver, { once: true });
      })();`,
    }).catch(() => {});
    cdp.on('Page.windowOpen', params => {
      if (params?.url && slot.powered && slot.cdp) {
        slot.url = params.url;
        slot.cdp.send('Page.navigate', { url: params.url }).catch(() => {});
      }
    });
    cdp.on('Page.screencastFrame', params => {
      cdp.send('Page.screencastFrameAck', { sessionId: params.sessionId }).catch(() => {});
      if(slot.cdp!==cdp)return;
      if (!slot.powered || !slot.screencasting || slot.clients.size === 0) return;
      slot.lastFrame=Date.now();
      if([...slot.clients].every(res=>res.writableNeedDrain))return;
      try {
        const buf = Buffer.from(params.data, 'base64');
        broadcastFrame(slot, buf);
      } catch {}
    });
    cdp.on('Page.frameNavigated', params => {
      if (!params.frame?.parentId && params.frame?.url && params.frame.url !== 'about:blank') {
        slot.url = params.frame.url;
        scheduleAudioReapply(slot);
      }
    });
    cdp.on('Page.loadEventFired', () => {
      scheduleAudioReapply(slot);
    });
    slot.screencasting = false;
    await applyScreencastTier(slot, slot.qualityTier || 'focus', true);
    slot.url = url;
    await cdp.send('Page.navigate', { url });
    scheduleAudioReapply(slot);
    return cdp;
  }

  // Keep the same browsing context (including sessionStorage) while off.
  async function suspend(slot){
    clearReapplyTimers(slot);
    slot.screencasting=false;slot.latestFrame=null;
    const c=slot.cdp;if(!c)return;
    await c.send('Page.stopScreencast').catch(()=>{});
    await c.send('Runtime.evaluate',{expression:"document.querySelectorAll('video,audio').forEach(m=>m.pause())"}).catch(()=>{});
  }
  const watchdog=setInterval(()=>{
    const now=Date.now();
    for(const s of slots.values()){
      if(!s.powered||!s.clients.size||s.recovering||s.qualityTier==='hidden')continue;
      const deadCdp=!s.cdp||s.cdp.ws.readyState!==1;
      const age=now-(s.lastFrame||0);
      const neverGotFrame=s.frameSeq===0&&age>4000;
      const maybeFrozen=s.screencasting&&age>2200;
      if(!deadCdp&&!neverGotFrame&&!maybeFrozen)continue;
      s.recovering=true;
      (async()=>{
        if(deadCdp||neverGotFrame){
          const c=await ensureTarget(s,s.url);
          if(!s.powered)return;
          const seq=s.frameSeq;
          const snap=await c.send('Page.captureScreenshot',{format:'jpeg',quality:72});
          if(s.powered&&s.cdp===c&&seq===s.frameSeq&&snap.data){
            broadcastFrame(s,Buffer.from(snap.data,'base64'));
            await applyScreencastTier(s,s.qualityTier,true);
          }
          return;
        }
        const c=s.cdp;
        const recentInput=(now-(s.lastInputAt||0))<3500;
        let videoActive=false;
        if(!recentInput){
          const probe=await c.send('Runtime.evaluate',{
            expression:"Array.from(document.querySelectorAll('video')).some(v=>!v.paused&&!v.ended&&v.readyState>=2)",
            returnByValue:true
          }).catch(()=>null);
          videoActive=probe?.result?.value===true;
        }
        if(recentInput||videoActive){
          const snap=await c.send('Page.captureScreenshot',{format:'jpeg',quality:70}).catch(()=>null);
          if(snap?.data&&s.powered&&s.cdp===c&&s.screencasting){
            broadcastFrame(s,Buffer.from(snap.data,'base64'));
          }
          if(s.powered&&s.cdp===c&&s.qualityTier!=='hidden'){
            await applyScreencastTier(s,s.qualityTier,true);
          }
        }
      })().catch(()=>{s.error='画面恢复重试中'}).finally(()=>{s.recovering=false});
    }
  },1500);
  watchdog.unref();

  async function power(tvId, on, initialUrl) {
    const slot = getSlot(tvId);
    if (!on) {
      slot.powered = false;
      slot.error = '';
      await suspend(slot);
      clearTimeout(grace);
      if(![...slots.values()].some(s=>s.powered)){
        grace=setTimeout(()=>{void closeBrowser().catch(()=>{})},120000);
        grace.unref();
      }
      return state(slot.id);
    }
    clearTimeout(grace);
    if(closing)await closing;
    slot.powered = true;
    slot.lastFrame=Date.now();
    slot.error = '';
    try {
      const resumed=slot.cdp?.ws.readyState===1;
      await ensureTarget(slot, initialUrl);
      if(resumed){
        await applyScreencastTier(slot,'focus',true);
      }
      if (initialUrl) {
        const u = normalizeUrl(initialUrl);
        slot.url = u;
        await slot.cdp.send('Page.navigate', { url: u });
      }
      // Capture an immediate initial frame once navigation settles
      setTimeout(() => {
        if (!slot.powered || !slot.cdp || slot.latestFrame) return;
        slot.cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 85 })
          .then(r => { if (r?.data && slot.powered) broadcastFrame(slot, Buffer.from(r.data, 'base64')); })
          .catch(() => {});
      }, 450);
    } catch (err) {
      slot.error = err?.message || '电视浏览器启动失败';
    }
    return state(slot.id);
  }

  async function navigate(tvId, rawInput) {
    const slot = getSlot(tvId);
    const url = normalizeUrl(rawInput);
    slot.url = url;
    slot.lastInputAt = Date.now();
    if (!slot.powered || !slot.cdp) return power(tvId, true, url);
    await slot.cdp.send('Page.navigate', { url });
    return state(slot.id);
  }

  async function input(tvId, evt = {}) {
    const slot = getSlot(tvId);
    if (!slot.powered || !slot.cdp) return { ok: false, error: '电视未开启' };
    slot.lastInputAt = Date.now();
    const cdp = slot.cdp;
    const x = Math.max(0, Math.min(WIDTH - 1, Math.round(Number(evt.x) || 0)));
    const y = Math.max(0, Math.min(HEIGHT - 1, Math.round(Number(evt.y) || 0)));
    const type = String(evt.type || '');
    if (type === 'move') {
      cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }).catch(() => {});
      return { ok: true };
    } else if (type === 'down') {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: evt.button === 2 ? 'right' : 'left', clickCount: 1 });
    } else if (type === 'up') {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: evt.button === 2 ? 'right' : 'left', clickCount: 1 });
    } else if (type === 'click') {
      const btn = evt.button === 2 ? 'right' : 'left';
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: btn, clickCount: 1 });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: btn, clickCount: 1 });
    } else if (type === 'wheel') {
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseWheel', x, y,
        deltaX: Math.round(Number(evt.deltaX) || 0),
        deltaY: Math.round(Number(evt.deltaY) || 0),
      });
    } else if (type === 'text' && typeof evt.text === 'string' && evt.text) {
      await cdp.send('Input.insertText', { text: evt.text });
    } else if (type === 'key') {
      const key = String(evt.key || '');
      const code = String(evt.code || key);
      const vkMap = {
        Backspace: 8, Tab: 9, Enter: 13, Escape: 27, Space: 32, ' ': 32,
        ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Delete: 46,
      };
      const vk = vkMap[key] || vkMap[code] || 0;
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
      if (key === 'Enter') await cdp.send('Input.dispatchKeyEvent', { type: 'char', text: '\r' });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
    } else if (type === 'back' || type === 'forward') {
      const hist = await cdp.send('Page.getNavigationHistory');
      const idx = hist.currentIndex + (type === 'back' ? -1 : 1);
      if (hist.entries?.[idx]) {
        await cdp.send('Page.navigateToHistoryEntry', { entryId: hist.entries[idx].id });
        slot.url = hist.entries[idx].url;
      }
    } else if (type === 'reload') {
      await cdp.send('Page.reload');
    } else if(type==='play'||type==='pause'){
      const expression=`(async()=>{const m=document.querySelector('video,audio');if(!m)return false;
        try{await m.${type}();return m.paused===${type==='pause'}}catch{return false}})()`;
      const r=await cdp.send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
      return {ok:r.result?.value===true};
    } else if(['volume_up','volume_down','mute','unmute','seek_forward','seek_back','fullscreen'].includes(type)){
      const expression=`(()=>{const m=document.querySelector('video,audio');if(!m)return false;
        if('${type}'==='volume_up')m.volume=Math.min(1,m.volume+0.15);
        else if('${type}'==='volume_down')m.volume=Math.max(0.05,m.volume-0.15);
        else if('${type}'==='mute')m.muted=true;
        else if('${type}'==='unmute')m.muted=false;
        else if('${type}'==='seek_forward')m.currentTime=Math.min(m.duration||1e9,m.currentTime+10);
        else if('${type}'==='seek_back')m.currentTime=Math.max(0,m.currentTime-10);
        else if('${type}'==='fullscreen'){try{if(document.fullscreenElement)document.exitFullscreen();else m.requestFullscreen?.();}catch{}}
        return true;})()`;
      const r=await cdp.send('Runtime.evaluate',{expression,returnByValue:true}).catch(()=>null);
      return {ok:r?.result?.value===true};
    } else if (type === 'click_first'||type==='click_result') {
      const expr = `(() => {
        const title=${JSON.stringify(type==='click_result'?String(evt.query||'').trim():'')};
        const selectors = [
          'a.bili-video-card__wrap',
          '.bili-video-card a[href*="/video/"]',
          '#content_left h3 a',
          'li.b_algo h2 a',
          'main a[href]',
          'article a[href]'
        ];
        for (const sel of selectors) {
          const nodes = [...document.querySelectorAll(sel)];
          const hit = nodes.find(el => {
              if(!/^https?:$/.test(el.protocol)|| (title&&!el.textContent.includes(title)&&!el.title.includes(title)))return false;
            const r = el.getBoundingClientRect();
            return r.width > 40 && r.height > 18 && r.top >= 0;
          });
          if (hit) {
            if (hit.target === '_blank' || hit.target === '_new') hit.setAttribute('target', '_self');
            hit.scrollIntoView({ behavior: 'instant', block: 'center' });
            hit.click();
            return hit.href || hit.textContent?.trim() || 'clicked';
          }
        }
        return '';
      })();`;
      const res = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true }).catch(() => null);
      return { ok: !!res?.result?.value, clicked: res?.result?.value || '' };
    }
    return { ok: true };
  }

  async function setAudio(tvId, { gain, pan = 0, cutoff = 20000, force = false } = {}) {
    const slot = getSlot(tvId);
    const g = Math.max(0, Math.min(1, Number.isFinite(Number(gain)) ? Number(gain) : 0));
    const p = Math.max(-1, Math.min(1, Number.isFinite(Number(pan)) ? Number(pan) : 0));
    const c = Math.max(140, Math.min(20000, Number.isFinite(Number(cutoff)) ? Number(cutoff) : 20000));
    slot.desiredAudio = { gain: g, pan: p, cutoff: c };
    if (!slot.powered || !slot.cdp || slot.cdp.ws.readyState !== 1) return { ok: true, gain: g, pan: p, cutoff: c, skipped: true };
    const wasMuted = slot.lastGain >= 0 && slot.lastGain < 0.003;
    const isMuted = g < 0.003;
    if (
      !force &&
      slot.lastGain >= 0 &&
      Math.abs(g - slot.lastGain) < 0.01 &&
      Math.abs(p - slot.lastPan) < 0.06 &&
      Math.abs(c - slot.lastCutoff) < 180 &&
      wasMuted === isMuted
    ) {
      return { ok: true, gain: g, pan: p, cutoff: c, cached: true };
    }
    slot.lastGain = g;
    slot.lastPan = p;
    slot.lastCutoff = c;
    const expr = `(() => {
      const g = ${g.toFixed(4)}, p = ${p.toFixed(3)}, c = ${Math.round(c)}, muted = g < 0.003;
      if (typeof window.__applyHouseAudio === 'function') {
        window.__applyHouseAudio(g, p, c);
        return true;
      }
      for (const el of document.querySelectorAll('video,audio')) {
        try { el.volume = g; el.muted = muted; } catch {}
      }
      for (const f of document.querySelectorAll('iframe')) {
        try { f.contentWindow && f.contentWindow.postMessage({ __houseAudio: { g, p, c } }, '*'); } catch {}
      }
      return true;
    })();`;
    try {
      await slot.cdp.send('Runtime.evaluate', { expression: expr });
    } catch {}
    return { ok: true, gain: g, pan: p, cutoff: c };
  }

  function state(tvId) {
    const slot = getSlot(tvId);
    return {
      tv: slot.id,
      powered: slot.powered,
      url: slot.url,
      title: slot.title,
      hasFrame: !!slot.latestFrame,
      frameSeq: slot.frameSeq,
      error: slot.error,
    };
  }

  function stream(tvId, req, res) {
    const slot = getSlot(tvId);
    res.writeHead(200, {
      'Content-Type': 'multipart/x-mixed-replace; boundary=frame',
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      Pragma: 'no-cache',
      Connection: 'keep-alive',
    });
    slot.clients.add(res);
    if (slot.latestFrame) {
      try {
        res.write(`--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${slot.latestFrame.length}\r\n\r\n`);
        res.write(slot.latestFrame);
        res.write('\r\n');
      } catch {}
    }
    const cleanup = () => slot.clients.delete(res);
    req.on('close', cleanup);
    res.on('close', cleanup);
  }

  function frame(tvId, res) {
    const slot = getSlot(tvId);
    if (!slot.latestFrame) {
      res.writeHead(204, { 'Cache-Control': 'no-store' });
      res.end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'image/jpeg',
      'Content-Length': slot.latestFrame.length,
      'Cache-Control': 'no-store',
    });
    res.end(slot.latestFrame);
  }

  async function shutdown() {
    clearInterval(watchdog);clearTimeout(grace);
    browserCdp?.close();
    browserCdp = null;
    browserWsUrl = '';
    for (const slot of slots.values()) {
      slot.powered = false;
      slot.cdp?.close();
      slot.cdp = null;
      for (const res of slot.clients) { try { res.end(); } catch {} }
      slot.clients.clear();
    }
    await closeBrowser();
  }
  function closeBrowser(){
    if(!closing)closing=finish().finally(()=>{closing=null});
    return closing;
  }
  async function finish(){
    if(chromeProc&&debugBase){
      const version=await fetch(debugBase+'/json/version',{signal:AbortSignal.timeout(3000)}).then(r=>r.json());
      const c=new CdpSession(version.webSocketDebuggerUrl);
      await c.ready;
      const stopped=new Promise(resolve=>chromeProc.once('exit',resolve));
      await c.send('Browser.close').catch(()=>{});c.close();
      await Promise.race([stopped,new Promise(r=>setTimeout(r,3500).unref())]);
    }
  }

  async function getNeteaseCookies({ allowLaunch = false } = {}) {
    let launchedForSync = false;
    if (!chromeProc || !debugBase) {
      if (!allowLaunch || !existsSync(profileDir)) return '';
      try {
        await ensureBrowser();
        launchedForSync = true;
      } catch { return ''; }
    }
    try {
      const version = await fetch(debugBase + '/json/version', { signal: AbortSignal.timeout(2500) }).then(r => r.json());
      const c = new CdpSession(version.webSocketDebuggerUrl);
      await c.ready;
      const res = await c.send('Storage.getCookies', {});
      c.close();
      const cookies = (res?.cookies || []).filter(k => /163\.com$/i.test(k.domain || ''));
      if (!cookies.some(k => k.name === 'MUSIC_U' && k.value)) return '';
      return cookies.map(k => `${k.name}=${k.value}`).join('; ');
    } catch { return ''; }
    finally {
      if (launchedForSync && ![...slots.values()].some(s => s.powered)) {
        clearTimeout(grace);
        grace = setTimeout(() => {
          if (![...slots.values()].some(s => s.powered)) void closeBrowser();
        }, 15000);
        grace.unref?.();
      }
    }
  }

  async function setNeteaseCookie(cookieStr) {
    if (!chromeProc || !debugBase || !cookieStr) return false;
    try {
      const version = await fetch(debugBase + '/json/version', { signal: AbortSignal.timeout(2500) }).then(r => r.json());
      const c = new CdpSession(version.webSocketDebuggerUrl);
      await c.ready;
      const pairs = String(cookieStr).split(';').map(s => s.trim()).filter(Boolean);
      const cookies = [];
      for (const pair of pairs) {
        const eq = pair.indexOf('=');
        if (eq <= 0) continue;
        const name = pair.slice(0, eq).trim();
        const value = pair.slice(eq + 1).trim();
        if (!name || !value) continue;
        cookies.push({
          name, value, domain: '.music.163.com', path: '/',
          httpOnly: name === 'MUSIC_U', secure: false,
          expires: Math.floor(Date.now() / 1000) + 86400 * 30,
        });
      }
      if (cookies.length) await c.send('Storage.setCookies', { cookies });
      c.close();
      return true;
    } catch { return false; }
  }

  return { power, navigate, input, setAudio, setQuality, state, stream, frame, shutdown, getNeteaseCookies, setNeteaseCookie };
}
