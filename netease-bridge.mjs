import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const COMMON_PATHS = [
  'C:\\Program Files (x86)\\NetEase\\CloudMusic\\cloudmusic.exe',
  'C:\\Program Files\\NetEase\\CloudMusic\\cloudmusic.exe',
  `${process.env.LOCALAPPDATA || ''}\\Programs\\CloudMusic\\cloudmusic.exe`,
  `${process.env.LOCALAPPDATA || ''}\\NetEase\\CloudMusic\\cloudmusic.exe`,
  'D:\\CloudMusic\\cloudmusic.exe',
  'D:\\Program Files (x86)\\NetEase\\CloudMusic\\cloudmusic.exe',
  'D:\\Program Files\\NetEase\\CloudMusic\\cloudmusic.exe',
];

const MEDIA_KEYS = {
  play_pause: 0xB3,
  next: 0xB0,
  prev: 0xB1,
  vol_up: 0xAF,
  vol_down: 0xAE,
};

const BASE_HEADERS = {
  Referer: 'https://music.163.com/',
  Origin: 'https://music.163.com',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Content-Type': 'application/x-www-form-urlencoded',
};

let statusCache = { at: 0, value: null };
let cachedExe = null;
let cookieFile = '';
let cookieMap = new Map();
let accountCache = { at: 0, value: { loggedIn: false, userId: 0, nickname: '', vipType: 0, isVip: false, avatarUrl: '' } };
let cdpHooks = null;

function parseCookieString(str) {
  const out = new Map();
  for (const part of String(str || '').split(';')) {
    const t = part.trim();
    const eq = t.indexOf('=');
    if (eq <= 0) continue;
    const k = t.slice(0, eq).trim();
    const v = t.slice(eq + 1).trim();
    if (k && v) out.set(k, v);
  }
  return out;
}

function loadCookies() {
  if (!cookieFile || !existsSync(cookieFile)) return;
  try {
    const raw = JSON.parse(readFileSync(cookieFile, 'utf8'));
    if (typeof raw?.cookie === 'string') {
      cookieMap = parseCookieString(raw.cookie);
    }
  } catch {}
}

function saveCookies() {
  if (!cookieFile) return;
  try {
    mkdirSync(dirname(cookieFile), { recursive: true });
    writeFileSync(cookieFile, JSON.stringify({ cookie: cookieHeader(), updatedAt: Date.now() }, null, 2), 'utf8');
  } catch {}
}

function mergeSetCookies(res) {
  const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  let changed = false;
  for (const line of list) {
    const first = line.split(';')[0] || '';
    const eq = first.indexOf('=');
    if (eq <= 0) continue;
    const k = first.slice(0, eq).trim();
    const v = first.slice(eq + 1).trim();
    if (k && v && cookieMap.get(k) !== v) {
      cookieMap.set(k, v);
      changed = true;
    }
  }
  if (changed) saveCookies();
  return changed;
}

function cookieHeader() {
  const base = new Map(cookieMap);
  if (!base.has('os')) base.set('os', 'pc');
  if (!base.has('appver')) base.set('appver', '8.10.0');
  return [...base.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

function reqHeaders() {
  return { ...BASE_HEADERS, Cookie: cookieHeader() };
}

function configure({ dataDir, getBrowserCookies, setBrowserCookie } = {}) {
  if (dataDir) {
    cookieFile = join(dataDir, 'netease-cookie.json');
    loadCookies();
  }
  if (getBrowserCookies || setBrowserCookie) {
    cdpHooks = { getBrowserCookies, setBrowserCookie };
  }
}

function findExePath() {
  if (cachedExe !== null) return cachedExe;
  if (process.platform === 'win32') {
    try {
      const out = execFileSync('powershell.exe', ['-NoProfile', '-Command',
        "(Get-ItemProperty 'Registry::HKEY_CLASSES_ROOT\\orpheus\\shell\\open\\command' -ErrorAction SilentlyContinue).'(default)'"
      ], { encoding: 'utf8', windowsHide: true, timeout: 3000 }).trim();
      const match = out.match(/"?([^"]+cloudmusic\.exe)"?/i);
      if (match && existsSync(match[1])) {
        cachedExe = match[1];
        return cachedExe;
      }
    } catch {}
  }
  for (const p of COMMON_PATHS) {
    if (p && existsSync(p)) {
      cachedExe = p;
      return cachedExe;
    }
  }
  cachedExe = '';
  return '';
}

function getStatus() {
  const now = Date.now();
  if (statusCache.value && now - statusCache.at < 2500) return statusCache.value;
  const exePath = findExePath();
  let running = false;
  let nowPlaying = '';
  if (process.platform === 'win32') {
    try {
      const out = execFileSync('powershell.exe', ['-NoProfile', '-Command',
        "Get-Process -Name cloudmusic -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle } | Select-Object -First 1 -ExpandProperty MainWindowTitle"
      ], { encoding: 'utf8', windowsHide: true, timeout: 2500 }).trim();
      if (out) {
        running = true;
        nowPlaying = out;
      } else {
        const procCheck = execFileSync('powershell.exe', ['-NoProfile', '-Command',
          "(Get-Process -Name cloudmusic -ErrorAction SilentlyContinue | Measure-Object).Count"
        ], { encoding: 'utf8', windowsHide: true, timeout: 2000 }).trim();
        running = Number(procCheck) > 0;
      }
    } catch {}
  }
  const value = {
    installed: !!exePath,
    running,
    exePath: exePath || '',
    nowPlaying,
    loggedIn: accountCache.value.loggedIn,
    isVip: accountCache.value.isVip,
    nickname: accountCache.value.nickname,
  };
  statusCache = { at: now, value };
  return value;
}

function launch() {
  const exePath = findExePath();
  statusCache.at = 0;
  if (exePath) {
    try {
      const proc = spawn(exePath, [], { detached: true, stdio: 'ignore', windowsHide: false });
      proc.on('error', () => {});
      proc.unref();
      return { ok: true, installed: true, launched: true, exePath };
    } catch (err) {
      return { ok: false, installed: true, error: err?.message || '启动网易云音乐失败' };
    }
  }
  return { ok: true, installed: false, fallbackWeb: true, webUrl: 'https://music.163.com' };
}

function control(cmd) {
  const vk = MEDIA_KEYS[cmd];
  if (!vk) return { ok: false, error: '不支持的控制指令' };
  if (process.platform !== 'win32') return { ok: false, error: '仅支持 Windows 媒体键控制' };
  try {
    const script = `
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class MK { [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo); }';
[MK]::keybd_event(${vk}, 0, 0, [UIntPtr]::Zero);
[MK]::keybd_event(${vk}, 0, 2, [UIntPtr]::Zero);
`;
    execFileSync('powershell.exe', ['-NoProfile', '-Command', script], {
      windowsHide: true,
      timeout: 3500,
    });
    return { ok: true, cmd };
  } catch (err) {
    return { ok: false, error: err?.message || '发送媒体键失败' };
  }
}

async function syncFromBrowserIfEmpty() {
  if (cookieMap.has('MUSIC_U')) return false;
  if (!cdpHooks?.getBrowserCookies) return false;
  try {
    const str = await cdpHooks.getBrowserCookies();
    if (str && str.includes('MUSIC_U=')) {
      cookieMap = parseCookieString(str);
      saveCookies();
      accountCache.at = 0;
      return true;
    }
  } catch {}
  return false;
}

async function syncFromBrowser() {
  if (!cdpHooks?.getBrowserCookies) {
    return {
      ok: false,
      synced: false,
      account: await getAccount(false),
      message: '电视浏览器同步通道未就绪，请直接用手机扫码登录。',
    };
  }
  const str = await cdpHooks.getBrowserCookies({ allowLaunch: true });
  if (!str || !str.includes('MUSIC_U=')) {
    return {
      ok: true,
      synced: false,
      account: await getAccount(true),
      message: '电视浏览器尚未登录网易云，请先在电视打开网易云登录，或直接手机扫码。',
    };
  }
  cookieMap = parseCookieString(str);
  saveCookies();
  accountCache.at = 0;
  statusCache.at = 0;
  const account = await getAccount(true);
  if (account.loggedIn) {
    return {
      ok: true,
      synced: true,
      account,
      message: `已同步电视浏览器账号：${account.nickname}${account.isVip ? '（VIP）' : ''}`,
    };
  }
  return {
    ok: true,
    synced: false,
    account,
    message: '电视浏览器中的网易云登录已失效，请重新扫码或在电视重新登录。',
  };
}

async function getAccount(force = false) {
  const now = Date.now();
  if (!force && now - accountCache.at < 15000) return accountCache.value;
  await syncFromBrowserIfEmpty();
  if (!cookieMap.has('MUSIC_U')) {
    accountCache = { at: now, value: { loggedIn: false, userId: 0, nickname: '', vipType: 0, isVip: false, avatarUrl: '' } };
    return accountCache.value;
  }
  try {
    const res = await fetch('https://music.163.com/api/nuser/account/get', {
      method: 'POST',
      headers: reqHeaders(),
      signal: AbortSignal.timeout(6000),
    });
    const data = await res.json();
    const profile = data?.profile;
    const acc = data?.account;
    if (profile?.userId) {
      const vipType = Number(profile.vipType ?? acc?.vipType ?? 0);
      accountCache = {
        at: now,
        value: {
          loggedIn: true,
          userId: Number(profile.userId),
          nickname: String(profile.nickname || '网易云用户'),
          vipType,
          isVip: vipType > 0,
          avatarUrl: String(profile.avatarUrl || ''),
        },
      };
      return accountCache.value;
    }
  } catch {}
  accountCache = { at: now, value: { loggedIn: false, userId: 0, nickname: '', vipType: 0, isVip: false, avatarUrl: '' } };
  return accountCache.value;
}

async function qrStart() {
  try {
    const res = await fetch('https://music.163.com/api/login/qrcode/unikey?type=1', {
      method: 'POST',
      headers: BASE_HEADERS,
      body: 'type=1',
      signal: AbortSignal.timeout(6000),
    });
    const data = await res.json();
    if (data?.code === 200 && data?.unikey) {
      return {
        ok: true,
        unikey: data.unikey,
        url: `https://music.163.com/login?codekey=${encodeURIComponent(data.unikey)}`,
      };
    }
    return { ok: false, error: '获取登录二维码失败' };
  } catch {
    return { ok: false, error: '无法连接网易云登录服务' };
  }
}

async function qrCheck(key) {
  const k = String(key || '').trim();
  if (!k) return { code: 400, message: '缺少二维码 key' };
  try {
    const res = await fetch(`https://music.163.com/api/login/qrcode/client/login?key=${encodeURIComponent(k)}&type=1`, {
      method: 'POST',
      headers: reqHeaders(),
      signal: AbortSignal.timeout(6000),
    });
    mergeSetCookies(res);
    const data = await res.json();
    if (data?.code === 803) {
      if (typeof data.cookie === 'string' && data.cookie.includes('MUSIC_U=')) {
        const parsed = parseCookieString(data.cookie);
        for (const [ck, cv] of parsed) cookieMap.set(ck, cv);
        saveCookies();
      }
      if (cdpHooks?.setBrowserCookie) void cdpHooks.setBrowserCookie(cookieHeader());
      const account = await getAccount(true);
      statusCache.at = 0;
      return { code: 803, message: '登录成功', account };
    }
    return { code: Number(data?.code || 0), message: String(data?.message || '') };
  } catch {
    return { code: 500, message: '查询扫码状态失败' };
  }
}

function logout() {
  cookieMap.clear();
  if (cookieFile && existsSync(cookieFile)) {
    try { unlinkSync(cookieFile); } catch {}
  }
  accountCache = { at: 0, value: { loggedIn: false, userId: 0, nickname: '', vipType: 0, isVip: false, avatarUrl: '' } };
  statusCache.at = 0;
  return { ok: true };
}

async function fetchSongUrlsBatch(ids) {
  const clean = [...new Set(ids.map(Number).filter(n => Number.isSafeInteger(n) && n > 0))];
  const map = new Map();
  if (!clean.length) return map;
  const levels = cookieMap.has('MUSIC_U') ? ['exhigh', 'standard'] : ['standard'];
  for (const level of levels) {
    const missing = clean.filter(id => !map.get(id)?.url);
    if (!missing.length) break;
    try {
      const body = `ids=${encodeURIComponent(JSON.stringify(missing))}&level=${level}&encodeType=mp3`;
      const res = await fetch('https://music.163.com/api/song/enhance/player/url/v1', {
        method: 'POST',
        headers: reqHeaders(),
        body,
        signal: AbortSignal.timeout(7000),
      });
      const json = await res.json();
      for (const item of json?.data || []) {
        if (item?.url) {
          map.set(Number(item.id), {
            url: item.url,
            isTrial: !!item.freeTrialInfo,
            br: Number(item.br || 0),
            size: Number(item.size || 0),
            type: item.type || 'mp3',
          });
        }
      }
    } catch {}
  }
  return map;
}

async function getSongStreamInfo(id) {
  const songId = Number(id);
  if (!Number.isSafeInteger(songId) || songId < 1) return { ok: false, error: '无效歌曲 ID' };
  const batch = await fetchSongUrlsBatch([songId]);
  const info = batch.get(songId);
  if (info?.url && !info.isTrial) {
    return { ok: true, ...info, needVipLogin: false };
  }
  if (info?.url && info.isTrial && !cookieMap.has('MUSIC_U')) {
    return { ok: false, ...info, needVipLogin: true };
  }
  if (info?.url && info.isTrial) {
    // Logged in user is still restricted (non-VIP account) -> play trial or flag clearly
    return { ok: true, ...info, needVipLogin: false };
  }
  // Free public outer URL fallback
  try {
    const res = await fetch(`https://music.163.com/song/media/outer/url?id=${songId}.mp3`, {
      method: 'HEAD',
      redirect: 'follow',
      headers: reqHeaders(),
      signal: AbortSignal.timeout(3500),
    });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if ((res.status === 200 || res.status === 206) && ct.startsWith('audio/')) {
      return { ok: true, url: `https://music.163.com/song/media/outer/url?id=${songId}.mp3`, isTrial: false, needVipLogin: false };
    }
  } catch {}
  return { ok: false, needVipLogin: !cookieMap.has('MUSIC_U'), error: '该曲目需要 VIP 账号或版权授权' };
}

function mapSongRow(s) {
  const artists = s.artists || s.ar || [];
  const album = s.album || s.al || {};
  return {
    id: Number(s.id),
    name: s.name || '未命名曲目',
    artist: Array.isArray(artists) ? artists.map(a => a.name).filter(Boolean).join(' / ') : '',
    album: album?.name || '',
    duration: Math.round((Number(s.duration ?? s.dt) || 0) / 1000),
    fee: Number(s.fee ?? 0),
  };
}

async function searchSongs(query) {
  const q = String(query || '').trim().slice(0, 120);
  if (!q) return { songs: [] };
  try {
    const url = `https://music.163.com/api/search/get/web?s=${encodeURIComponent(q)}&type=1&limit=50`;
    const res = await fetch(url, { headers: reqHeaders(), signal: AbortSignal.timeout(7000) });
    if (!res.ok) return { songs: [], error: `网易云接口返回 ${res.status}` };
    const data = await res.json();
    const mapped = (data?.result?.songs || []).map(mapSongRow);
    const urls = await fetchSongUrlsBatch(mapped.slice(0, 30).map(s => s.id));
    const acc = await getAccount();
    const enriched = mapped.map(s => {
      const info = urls.get(s.id);
      const isFree = s.fee === 0 || s.fee === 8;
      const fullOk = info?.url ? (!info.isTrial || acc.isVip) : isFree;
      return { ...s, playable: fullOk, isTrial: !!info?.isTrial };
    });
    // Preserve original ranking if logged in as VIP; otherwise float playable tracks first
    if (!acc.isVip) {
      enriched.sort((a, b) => Number(b.playable) - Number(a.playable));
    }
    return { songs: enriched, account: acc };
  } catch {
    return { songs: [], error: '无法连接网易云音乐搜索（离线或网络受限）' };
  }
}

async function getDailyRecommend() {
  const acc = await getAccount();
  if (!acc.loggedIn) return { songs: [], needLogin: true, error: '请先扫码登录网易云账号' };
  try {
    const res = await fetch('https://music.163.com/api/v3/discovery/recommend/songs', {
      method: 'POST',
      headers: reqHeaders(),
      signal: AbortSignal.timeout(7000),
    });
    const data = await res.json();
    const list = (data?.data?.dailySongs || []).map(mapSongRow);
    const urls = await fetchSongUrlsBatch(list.map(s => s.id));
    return {
      songs: list.map(s => {
        const info = urls.get(s.id);
        return { ...s, playable: info?.url ? (!info.isTrial || acc.isVip) : (s.fee === 0 || s.fee === 8), isTrial: !!info?.isTrial };
      }),
      account: acc,
    };
  } catch {
    return { songs: [], error: '无法获取每日推荐' };
  }
}

async function getLikedSongs() {
  const acc = await getAccount();
  if (!acc.loggedIn || !acc.userId) return { songs: [], needLogin: true, error: '请先扫码登录网易云账号' };
  try {
    const plRes = await fetch(`https://music.163.com/api/user/playlist?uid=${acc.userId}&limit=10`, {
      method: 'POST',
      headers: reqHeaders(),
      signal: AbortSignal.timeout(7000),
    });
    const plData = await plRes.json();
    const liked = (plData?.playlist || []).find(p => p.specialType === 5) || plData?.playlist?.[0];
    if (!liked?.id) return { songs: [], account: acc };
    const dtRes = await fetch(`https://music.163.com/api/v6/playlist/detail?id=${liked.id}&n=1000`, {
      method: 'POST',
      headers: reqHeaders(),
      signal: AbortSignal.timeout(10000),
    });
    const dtData = await dtRes.json();
    const rawTracks = Array.isArray(dtData?.playlist?.tracks) ? dtData.playlist.tracks : [];
    const seenIds = new Set(rawTracks.map(t => Number(t?.id)).filter(Boolean));
    const missingIds = (Array.isArray(dtData?.playlist?.trackIds) ? dtData.playlist.trackIds : [])
      .map(t => Number(t?.id))
      .filter(id => id && !seenIds.has(id));
    const extraTracks = [];
    for (let i = 0; i < missingIds.length; i += 400) {
      const chunk = missingIds.slice(i, i + 400);
      try {
        const body = 'c=' + encodeURIComponent(JSON.stringify(chunk.map(id => ({ id }))));
        const dRes = await fetch('https://music.163.com/api/v3/song/detail', {
          method: 'POST',
          headers: { ...reqHeaders(), 'Content-Type': 'application/x-www-form-urlencoded' },
          body,
          signal: AbortSignal.timeout(10000),
        });
        const dData = await dRes.json();
        if (Array.isArray(dData?.songs)) extraTracks.push(...dData.songs);
      } catch {}
    }
    const list = [...rawTracks, ...extraTracks].map(mapSongRow);
    const urls = await fetchSongUrlsBatch(list.slice(0, 30).map(s => s.id));
    return {
      songs: list.map(s => {
        const info = urls.get(s.id);
        return { ...s, playable: info?.url ? (!info.isTrial || acc.isVip) : (s.fee === 0 || s.fee === 8 || acc.isVip), isTrial: !!info?.isTrial };
      }),
      totalCount: list.length,
      playlistName: liked.name || '我喜欢的音乐',
      account: acc,
    };
  } catch {
    return { songs: [], error: '无法获取喜欢歌单' };
  }
}

export const neteaseBridge = {
  configure,
  status: getStatus,
  launch,
  control,
  getAccount,
  syncFromBrowser,
  qrStart,
  qrCheck,
  logout,
  getSongStreamInfo,
  searchSongs,
  getDailyRecommend,
  getLikedSongs,
};
