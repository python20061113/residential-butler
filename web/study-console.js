import * as THREE from './vendor/three.module.js';
import { drawQR } from './qr.js';

const W = 1024;
const H = 600;

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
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

function drawLoopIcon(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const w = s * 1.15, h = s * 0.58;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.55, cy - h * 0.4);
  ctx.lineTo(cx + w * 0.45, cy - h * 0.4);
  ctx.arc(cx + w * 0.45, cy, h * 0.4, -Math.PI / 2, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + w * 0.65, cy - h * 0.4);
  ctx.lineTo(cx + w * 0.26, cy - h * 0.85);
  ctx.lineTo(cx + w * 0.26, cy + h * 0.05);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx + w * 0.55, cy + h * 0.4);
  ctx.lineTo(cx - w * 0.45, cy + h * 0.4);
  ctx.arc(cx - w * 0.45, cy, h * 0.4, Math.PI / 2, Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.65, cy + h * 0.4);
  ctx.lineTo(cx - w * 0.26, cy - h * 0.05);
  ctx.lineTo(cx - w * 0.26, cy + h * 0.85);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawSpeakerIcon(ctx, cx, cy, s, loud, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.4;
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
  ctx.lineWidth = 3;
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

function drawCloseIcon(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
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

export function createStudyConsole({ screenMesh, vinylSystem, onOpenSearch, onExit, anisotropy = 4 }) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.anisotropy = Math.max(1, anisotropy);

  screenMesh.material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });

  const tabs = [
    { id: 'search', label: '搜索', x: 32 / W, y: 86 / H, w: 108 / W, h: 38 / H },
    { id: 'daily',  label: '每日推荐', x: 152 / W, y: 86 / H, w: 132 / W, h: 38 / H },
    { id: 'liked',  label: '我喜欢', x: 296 / W, y: 86 / H, w: 118 / W, h: 38 / H },
    { id: 'local',  label: '本地曲库', x: 426 / W, y: 86 / H, w: 132 / W, h: 38 / H },
    { id: 'login',  label: '扫码登录', x: 570 / W, y: 86 / H, w: 132 / W, h: 38 / H },
  ];

  // Circular vector transport & utility hitboxes
  const dockControls = [
    { id: 'loop',       cx: 368, cy: 545, r: 22 },
    { id: 'prev',       cx: 432, cy: 545, r: 23 },
    { id: 'play_pause', cx: 512, cy: 545, r: 29 },
    { id: 'next',       cx: 592, cy: 545, r: 23 },
    { id: 'vol_down',   cx: 724, cy: 545, r: 20 },
    { id: 'vol_up',     cx: 952, cy: 545, r: 20 },
  ];
  const exitBtn = { id: 'exit', cx: 966, cy: 43, r: 22 };
  const pagePrevBtn = { id: 'page_prev', cx: 404, cy: 474, r: 19 };
  const pageNextBtn = { id: 'page_next', cx: 620, cy: 474, r: 19 };

  let tab = 'search';
  let songs = [];
  let queryText = '';
  let hoverId = null;
  let page = 0;
  let qrState = null;
  let account = { loggedIn: false, nickname: '', isVip: false };
  let lastDrawAt = 0;
  let dirty = true;

  const pageSize = () => (tab === 'search' ? 5 : 6);
  const totalPages = () => Math.max(1, Math.ceil(songs.length / pageSize()));
  const clampPage = () => { page = Math.max(0, Math.min(totalPages() - 1, page)); };

  function circleHit(btn, px, py) {
    return Math.hypot(px - btn.cx, py - btn.cy) <= btn.r + 3;
  }

  function rectButtons() {
    const list = [
      { id: 'acct_pill', x: 650 / W, y: 21 / H, w: 276 / W, h: 44 / H },
      ...tabs,
    ];
    if (tab === 'search') {
      list.push(
        { id: 'search_box', x: 32 / W, y: 138 / H, w: 868 / W, h: 48 / H },
        { id: 'search_go',  x: 912 / W, y: 138 / H, w: 80 / W, h: 48 / H },
      );
    }
    if (tab === 'login') {
      list.push(
        { id: 'qr_box', x: 86 / W, y: 184 / H, w: 272 / W, h: 272 / H },
        { id: 'qr_refresh', x: 520 / W, y: 318 / H, w: 270 / W, h: 50 / H },
        { id: 'logout', x: 520 / W, y: 382 / H, w: 270 / W, h: 50 / H },
      );
    }
    const ps = pageSize();
    const rowStartY = tab === 'search' ? 198 : 140;
    const rowStep = 50;
    const startIdx = page * ps;
    if (tab !== 'login') {
      for (let i = 0; i < ps; i++) {
        const idx = startIdx + i;
        if (!songs[idx]) break;
        list.push({ id: 'song_' + idx, x: 32 / W, y: (rowStartY + i * rowStep) / H, w: 960 / W, h: 44 / H });
      }
    }
    return list;
  }

  function draw() {
    clampPage();
    const st = vinylSystem.getConsoleState('study');
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#181c24');
    bg.addColorStop(1, '#0e1116');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Top bar
    ctx.fillStyle = '#c83431';
    rr(ctx, 32, 22, 42, 42, 12);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 26px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('♪', 53, 52);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#f5f0e8';
    ctx.font = 'bold 26px system-ui';
    ctx.fillText('书房音响 · 网易云', 88, 46);
    ctx.fillStyle = '#9aa5b2';
    ctx.font = '16px system-ui';
    ctx.fillText((st.playing ? '▶ ' : '■ ') + (st.trackName || '待机中'), 88, 69, 530);

    // Account VIP pill
    const vipText = account.loggedIn
      ? (account.isVip ? `VIP · ${account.nickname}` : account.nickname)
      : '未登录 · 扫码解锁';
    rr(ctx, 650, 21, 276, 44, 22);
    ctx.fillStyle = account.isVip ? '#3b2e19' : (hoverId === 'acct_pill' ? '#2c3440' : '#212731');
    ctx.fill();
    ctx.strokeStyle = account.isVip ? '#e2b154' : '#434f5e';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = account.isVip ? '#f5cb73' : '#cfd6de';
    ctx.font = 'bold 17px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(vipText.slice(0, 18), 788, 49);
    ctx.textAlign = 'left';

    // Top-right circular X close button
    drawCircleBtn(ctx, exitBtn.cx, exitBtn.cy, exitBtn.r, hoverId === 'exit' ? '#a63632' : '#262d38', hoverId === 'exit' ? '#f0867d' : '#434f5e', 1.6);
    drawCloseIcon(ctx, exitBtn.cx, exitBtn.cy, 7, '#f5f0e8');

    // Tab pills
    for (const t of tabs) {
      const active = tab === t.id;
      const hov = hoverId === t.id;
      rr(ctx, t.x * W, t.y * H, t.w * W, t.h * H, 19);
      ctx.fillStyle = active ? '#c83431' : hov ? '#2c3542' : '#1f252e';
      ctx.fill();
      ctx.fillStyle = active ? '#ffffff' : '#c9d2dc';
      ctx.font = 'bold 17px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(t.label, (t.x + t.w / 2) * W, (t.y + t.h / 2) * H + 6);
    }
    ctx.textAlign = 'left';

    // Body
    if (tab === 'login') {
      rr(ctx, 32, 144, 960, 344, 18);
      ctx.fillStyle = '#181e26';
      ctx.fill();
      ctx.strokeStyle = '#2d3744';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (account.loggedIn && !qrState?.url) {
        ctx.fillStyle = account.isVip ? '#f5cb73' : '#e8eef2';
        ctx.font = 'bold 34px system-ui';
        ctx.fillText(`已登录：${account.nickname}`, 76, 240);
        ctx.fillStyle = '#9aa8b4';
        ctx.font = '21px system-ui';
        ctx.fillText(account.isVip ? '已解锁 VIP 完整版音频流、每日推荐与我喜欢歌单。' : '当前为普通账号，部分 VIP 曲目仅支持试听。', 76, 290);
      } else {
        const qrSize = 272;
        if (qrState?.url) drawQR(ctx, qrState.url, 86, 184, qrSize);
        else {
          rr(ctx, 86, 184, qrSize, qrSize, 14);
          ctx.fillStyle = '#262f3b';
          ctx.fill();
          ctx.fillStyle = '#9aa8b4';
          ctx.font = '20px system-ui';
          ctx.textAlign = 'center';
          ctx.fillText('点击生成二维码', 86 + qrSize / 2, 184 + qrSize / 2 + 7);
          ctx.textAlign = 'left';
        }
        ctx.fillStyle = '#f2ede4';
        ctx.font = 'bold 29px system-ui';
        ctx.fillText('手机网易云扫码登录', 420, 224);
        ctx.fillStyle = '#a4b2be';
        ctx.font = '19px system-ui';
        const msg = qrState?.message || '登录后自动同步 Cookie 到书房音响、黑胶机与客厅电视。';
        let line = '', row = 0;
        for (const ch of Array.from(msg)) {
          if (ch === '\n' || (ctx.measureText(line + ch).width > 510 && line)) {
            ctx.fillText(line, 420, 264 + row * 26);
            line = ch === '\n' ? '' : ch;
            row++;
            if (row >= 2) break;
          } else line += ch;
        }
        if (line && row < 2) ctx.fillText(line, 420, 264 + row * 26);
      }
      for (const [id, label, y, bgc] of [
        ['qr_refresh', '刷新 / 生成二维码', 318, '#c83431'],
        ['logout', account.loggedIn ? '退出当前账号' : '同步电视浏览器登录', 382, '#2f3845'],
      ]) {
        const hov = hoverId === id;
        rr(ctx, 520, y, 270, 50, 25);
        ctx.fillStyle = hov ? (id === 'qr_refresh' ? '#e34845' : '#404c5e') : bgc;
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 18px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(label, 655, y + 31);
      }
      ctx.textAlign = 'left';
    } else {
      if (tab === 'search') {
        rr(ctx, 32, 138, 868, 48, 24);
        ctx.fillStyle = hoverId === 'search_box' ? '#252d38' : '#12161d';
        ctx.fill();
        ctx.strokeStyle = hoverId === 'search_box' ? '#c83431' : '#333c48';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = queryText ? '#f6f2eb' : '#7f8a96';
        ctx.font = '20px system-ui';
        ctx.fillText(queryText || '点击输入歌名 / 歌手（支持中文输入）…', 56, 169, 820);

        rr(ctx, 912, 138, 80, 48, 24);
        ctx.fillStyle = hoverId === 'search_go' ? '#e34845' : '#c83431';
        ctx.fill();
        drawSearchIcon(ctx, 952, 162, 11, '#ffffff');
      }

      const ps = pageSize();
      const rowStartY = tab === 'search' ? 198 : 140;
      const rowStep = 50;
      const startIdx = page * ps;

      if (!songs.length) {
        ctx.fillStyle = '#8b97a6';
        ctx.font = '22px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(
          tab === 'search' ? '搜索网易云曲库，VIP 登录账号可直接播放完整版'
            : tab === 'local' ? '暂无本地音频或正在加载…'
              : (account.loggedIn ? '正在加载或暂无曲目…' : '请先点「扫码登录」绑定网易云账号'),
          W / 2, 330
        );
        ctx.textAlign = 'left';
      } else {
        for (let i = 0; i < ps; i++) {
          const idx = startIdx + i;
          const s = songs[idx];
          if (!s) break;
          const hov = hoverId === 'song_' + idx;
          const active = st.activeSongId && st.activeSongId === s.id;
          const y = rowStartY + i * rowStep;
          const h = 44;
          rr(ctx, 32, y, 960, h, 10);
          ctx.fillStyle = active ? '#492224' : hov ? '#262f3b' : '#191f28';
          ctx.fill();
          if (active) {
            ctx.strokeStyle = '#c83431';
            ctx.lineWidth = 1.6;
            ctx.stroke();
          }
          ctx.fillStyle = active ? '#ff8b80' : '#f2ede4';
          ctx.font = 'bold 19px system-ui';
          ctx.fillText(`${idx + 1}. ${s.name}`, 52, y + 29, 560);
          ctx.fillStyle = '#96a3b0';
          ctx.font = '16px system-ui';
          ctx.fillText(s.artist || '', 636, y + 28, 220);
          const badge = s.playable === false ? 'VIP' : (s.fee === 1 ? 'VIP✓' : '可播');
          ctx.fillStyle = s.playable === false ? '#d98f4e' : (s.fee === 1 ? '#e2b154' : '#58b88a');
          ctx.font = 'bold 15px system-ui';
          ctx.textAlign = 'right';
          ctx.fillText(badge, W - 52, y + 28);
          ctx.textAlign = 'left';
        }
      }

      // Clean circular pagination bar
      const tp = totalPages();
      const canPrev = page > 0;
      const canNext = page < tp - 1;
      drawCircleBtn(ctx, pagePrevBtn.cx, pagePrevBtn.cy, pagePrevBtn.r,
        canPrev ? (hoverId === 'page_prev' ? '#394557' : '#232a34') : '#171c23',
        canPrev ? '#506073' : '#28303b', 1.5);
      drawChevron(ctx, pagePrevBtn.cx, pagePrevBtn.cy, 7, -1, canPrev ? '#f2ede4' : '#4d5866');

      rr(ctx, 434, 456, 156, 36, 18);
      ctx.fillStyle = '#191f28';
      ctx.fill();
      ctx.fillStyle = '#c5ced8';
      ctx.font = 'bold 16px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(`${page + 1} / ${tp}  ·  ${songs.length}首`, 512, 480);

      drawCircleBtn(ctx, pageNextBtn.cx, pageNextBtn.cy, pageNextBtn.r,
        canNext ? (hoverId === 'page_next' ? '#394557' : '#232a34') : '#171c23',
        canNext ? '#506073' : '#28303b', 1.5);
      drawChevron(ctx, pageNextBtn.cx, pageNextBtn.cy, 7, 1, canNext ? '#f2ede4' : '#4d5866');
      ctx.textAlign = 'left';
    }

    // Bottom Sleek Icon Transport Dock
    rr(ctx, 24, 506, W - 48, 78, 22);
    ctx.fillStyle = '#151a22';
    ctx.fill();
    ctx.strokeStyle = '#2a3340';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Left mini track summary
    ctx.fillStyle = st.playing ? '#58d494' : '#65707d';
    ctx.beginPath();
    ctx.arc(54, 545, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#eef2f6';
    ctx.font = 'bold 17px system-ui';
    ctx.fillText((st.trackName || '未播放').slice(0, 18), 72, 541, 250);
    ctx.fillStyle = '#7e8b99';
    ctx.font = '14px system-ui';
    ctx.fillText(st.playing ? '正在播放 · 书房音响' : '点击列表曲目播放', 72, 563, 250);

    // Center circular vector icons
    const vol = typeof st.volume === 'number' ? st.volume : 1;
    const loopHov = hoverId === 'loop';
    drawCircleBtn(ctx, 368, 545, 22, loopHov ? '#2d3745' : (st.loop ? '#3b1e20' : '#1f252f'), st.loop ? '#e05b56' : '#3a4554', 1.6);
    drawLoopIcon(ctx, 368, 545, 11, st.loop ? '#ff7c76' : '#8d99a6');

    drawCircleBtn(ctx, 432, 545, 23, hoverId === 'prev' ? '#364152' : '#232a35', '#445061', 1.6);
    drawPrevIcon(ctx, 432, 545, 10, '#f5f0e8');

    drawCircleBtn(ctx, 512, 545, 29, hoverId === 'play_pause' ? '#e34946' : '#c83431', '#f1827d', 1.5);
    drawPlayPauseIcon(ctx, 512, 545, 13, st.playing, '#ffffff');

    drawCircleBtn(ctx, 592, 545, 23, hoverId === 'next' ? '#364152' : '#232a35', '#445061', 1.6);
    drawNextIcon(ctx, 592, 545, 10, '#f5f0e8');

    // Right vector volume icons + sleek volume bar
    drawCircleBtn(ctx, 724, 545, 20, hoverId === 'vol_down' ? '#364152' : '#202630', '#3a4554', 1.4);
    drawSpeakerIcon(ctx, 724, 545, 9, false, '#d8e0e8');

    const barX = 754, barY = 541, barW = 166, barH = 8;
    rr(ctx, barX, barY, barW, barH, 4);
    ctx.fillStyle = '#2a323e';
    ctx.fill();
    rr(ctx, barX, barY, Math.max(8, Math.round(barW * Math.max(0, Math.min(1, vol)))), barH, 4);
    ctx.fillStyle = '#e0534f';
    ctx.fill();

    drawCircleBtn(ctx, 952, 545, 20, hoverId === 'vol_up' ? '#364152' : '#202630', '#3a4554', 1.4);
    drawSpeakerIcon(ctx, 952, 545, 9, true, '#d8e0e8');

    texture.needsUpdate = true;
    dirty = false;
    lastDrawAt = performance.now();
  }

  function findHit(uv) {
    const px = uv.x * W, py = (1 - uv.y) * H;
    if (circleHit(exitBtn, px, py)) return exitBtn.id;
    for (const b of dockControls) if (circleHit(b, px, py)) return b.id;
    if (tab !== 'login') {
      if (circleHit(pagePrevBtn, px, py)) return pagePrevBtn.id;
      if (circleHit(pageNextBtn, px, py)) return pageNextBtn.id;
    }
    const nx = uv.x, ny = 1 - uv.y;
    for (const b of rectButtons()) {
      if (nx >= b.x && nx <= b.x + b.w && ny >= b.y && ny <= b.y + b.h) return b.id;
    }
    return null;
  }

  function handlePointer(uv, type = 'move', deltaY = 0) {
    if (!uv) {
      if (hoverId) { hoverId = null; dirty = true; }
      return false;
    }
    if (type === 'wheel') {
      if (tab !== 'login' && totalPages() > 1) {
        page = Math.max(0, Math.min(totalPages() - 1, page + (deltaY > 0 ? 1 : -1)));
        dirty = true;
      }
      return true;
    }
    const hitId = findHit(uv);
    if (hitId !== hoverId) { hoverId = hitId; dirty = true; }
    if (type !== 'click' || !hitId) return !!hitId;

    if (hitId === 'exit') onExit?.();
    else if (hitId === 'acct_pill') { tab = 'login'; if (!account.loggedIn) void vinylSystem.startQrLogin?.('study', true); dirty = true; }
    else if (hitId === 'search') { tab = 'search'; page = 0; dirty = true; }
    else if (hitId === 'daily') { tab = 'daily'; page = 0; void vinylSystem.loadDailyRecommend?.('study'); dirty = true; }
    else if (hitId === 'liked') { tab = 'liked'; page = 0; void vinylSystem.loadLikedSongs?.('study'); dirty = true; }
    else if (hitId === 'local') { tab = 'local'; page = 0; void vinylSystem.loadLocalLibrary?.('study'); dirty = true; }
    else if (hitId === 'login') { tab = 'login'; if (!account.loggedIn) void vinylSystem.startQrLogin?.('study', true); dirty = true; }
    else if (hitId === 'search_box') onOpenSearch?.();
    else if (hitId === 'search_go') void vinylSystem.searchAndRummage(queryText, 'study');
    else if (hitId === 'qr_box' || hitId === 'qr_refresh') void vinylSystem.startQrLogin?.('study', true);
    else if (hitId === 'logout') {
      if (account.loggedIn) void vinylSystem.logout?.();
      else void vinylSystem.syncBrowserLogin?.();
    } else if (hitId === 'page_prev') {
      if (page > 0) { page--; dirty = true; }
    } else if (hitId === 'page_next') {
      if (page < totalPages() - 1) { page++; dirty = true; }
    } else if (hitId === 'prev') { vinylSystem.prevTrack?.('study'); dirty = true; }
    else if (hitId === 'next') { vinylSystem.nextTrack?.('study'); dirty = true; }
    else if (hitId === 'play_pause') { vinylSystem.sendControl('play_pause', 'study'); dirty = true; }
    else if (hitId === 'loop') { vinylSystem.toggleLoop?.(); dirty = true; }
    else if (hitId === 'vol_up') { vinylSystem.sendControl('vol_up', 'study'); dirty = true; }
    else if (hitId === 'vol_down') { vinylSystem.sendControl('vol_down', 'study'); dirty = true; }
    else if (hitId.startsWith('song_')) {
      const idx = Number(hitId.slice(5));
      vinylSystem.playQueueItem?.(songs, idx, 'study');
      dirty = true;
    }
    return true;
  }

  return {
    screenMesh,
    setSongs(list) { songs = Array.isArray(list) ? list : []; page = 0; dirty = true; },
    setQueryText(text) { queryText = String(text || ''); dirty = true; },
    setAccount(acc) { account = acc || { loggedIn: false, nickname: '', isVip: false }; dirty = true; },
    setQrState(st) { qrState = st; if (st?.url) tab = 'login'; dirty = true; },
    showLogin() { tab = 'login'; dirty = true; },
    setTab(nextTab) { if (['search', 'daily', 'liked', 'local', 'login'].includes(nextTab)) { tab = nextTab; page = 0; dirty = true; } },
    startRummage() { dirty = true; },
    playRecordAnim() { dirty = true; },
    clearHover() { hoverId = null; dirty = true; },
    handlePointer,
    getPageInfo() { return { page, totalPages: totalPages(), totalSongs: songs.length }; },
    tick(visible = true) {
      const now = performance.now();
      if (dirty || (visible && vinylSystem.getConsoleState('study').playing && now - lastDrawAt > 650)) draw();
    },
  };
}
