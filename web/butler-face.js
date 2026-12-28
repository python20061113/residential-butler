import * as T from './vendor/three.module.js';

const EXPRESSIONS = new Set([
  'happy', 'focused', 'working', 'thinking', 'speaking',
  'proud', 'surprised', 'sleepy', 'awkward', 'curious',
]);

// Curved Canvas2D LED visor expression system mounted on the butler's head.
export function createButlerFace(head) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.minFilter = T.LinearFilter;
  tex.magFilter = T.LinearFilter;
  // Mirror horizontally so canvas left matches viewer's left on front (+Z) visor patch
  tex.wrapS = T.RepeatWrapping;
  tex.repeat.x = -1;
  tex.offset.x = 1;

  // Ellipsoid front patch aligned flush (~3mm proud) over the dark visor at (0, -0.009, 0.104)
  // In Three.js SphereGeometry, phi=Math.PI/2 points along +Z; center phiStart around +Z!
  const patchGeo = new T.SphereGeometry(
    1, 24, 14,
    Math.PI * 0.16, Math.PI * 0.68,
    Math.PI * 0.24, Math.PI * 0.52,
  );
  const patchMat = new T.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new T.Mesh(patchGeo, patchMat);
  mesh.scale.set(0.140, 0.082, 0.067);
  mesh.position.set(0, -0.009, 0.104);
  mesh.renderOrder = 10;
  head.add(mesh);

  let current = 'happy';
  let overrideExpr = '';
  let overrideUntil = 0;
  let lastDraw = 0;
  let nextBlinkAt = performance.now() + 2600 + Math.random() * 2000;
  let blinkUntil = 0;

  const GOLD = '#ffe6a3';
  const CYAN = '#8cf2ff';
  const AMBER = '#ffbf5e';
  const BLUSH = 'rgba(255, 138, 138, 0.55)';

  function resetGlow(color, blur = 12, width = 9) {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = blur;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }

  function drawCheeks(y = 86, rx = 18, ry = 8) {
    ctx.save();
    ctx.shadowBlur = 10;
    ctx.shadowColor = '#ff8f8f';
    ctx.fillStyle = BLUSH;
    ctx.beginPath(); ctx.ellipse(54, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(202, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawArchEye(cx, cy, r = 21, color = GOLD, width = 10) {
    resetGlow(color, 13, width);
    ctx.beginPath();
    ctx.arc(cx, cy + 8, r, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  }

  function drawStar(cx, cy, r, color = GOLD) {
    ctx.save();
    resetGlow(color, 12, 2);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? r : r * 0.34;
      const x = cx + Math.cos(a) * rad;
      const y = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function render(expr, tSec, blinking = false) {
    ctx.clearRect(0, 0, 256, 128);
    const LX = 82, RX = 174, EY = 60;

    if (expr === 'happy') {
      if (blinking) {
        resetGlow(GOLD, 10, 9);
        ctx.beginPath(); ctx.moveTo(LX - 18, EY + 2); ctx.lineTo(LX + 18, EY + 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(RX - 18, EY + 2); ctx.lineTo(RX + 18, EY + 2); ctx.stroke();
      } else {
        drawArchEye(LX, EY, 21, GOLD, 10);
        drawArchEye(RX, EY, 21, GOLD, 10);
      }
      drawCheeks(84);
    } else if (expr === 'focused') {
      // Sleek sharp angled sprint visor bars (\ /)
      const pulse = 0.9 + 0.1 * Math.sin(tSec * 14);
      ctx.globalAlpha = pulse;
      resetGlow(CYAN, 14, 10);
      ctx.beginPath(); ctx.moveTo(LX - 22, EY - 10); ctx.lineTo(LX + 20, EY + 6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(RX + 22, EY - 10); ctx.lineTo(RX - 20, EY + 6); ctx.stroke();
      resetGlow(GOLD, 8, 5);
      ctx.beginPath(); ctx.moveTo(LX - 10, EY + 14); ctx.lineTo(LX + 14, EY + 16); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(RX + 10, EY + 14); ctx.lineTo(RX - 14, EY + 16); ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (expr === 'working') {
      // Half-lidded concentrated eyes + animated amber status glint
      resetGlow(GOLD, 11, 9);
      ctx.beginPath(); ctx.moveTo(LX - 20, EY - 2); ctx.lineTo(LX + 20, EY - 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(RX - 20, EY - 2); ctx.lineTo(RX + 20, EY - 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(LX, EY + 4, 11, 0, Math.PI); ctx.fill();
      ctx.beginPath(); ctx.arc(RX, EY + 4, 11, 0, Math.PI); ctx.fill();
      const spin = (tSec * 5) % (Math.PI * 2);
      resetGlow(AMBER, 10, 4);
      ctx.beginPath(); ctx.arc(128, 92, 9, spin, spin + Math.PI * 1.2); ctx.stroke();
    } else if (expr === 'thinking') {
      // Upward-looking curious eyes + 3 animated bouncing LED dots
      resetGlow(CYAN, 12, 8);
      ctx.beginPath(); ctx.arc(LX + 6, EY - 10, 12, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(RX + 6, EY - 10, 12, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 3; i++) {
        const bounce = Math.sin(tSec * 7 - i * 0.9) * 5;
        const alpha = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(tSec * 7 - i * 0.9));
        ctx.globalAlpha = alpha;
        resetGlow(GOLD, 10, 2);
        ctx.beginPath(); ctx.arc(100 + i * 28, 92 + bounce, 7, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (expr === 'speaking') {
      drawArchEye(LX, EY - 6, 18, GOLD, 9);
      drawArchEye(RX, EY - 6, 18, GOLD, 9);
      // Animated LED voice-wave equalizer mouth
      resetGlow(CYAN, 10, 6);
      for (let i = -3; i <= 3; i++) {
        const h = 4 + Math.abs(Math.sin(tSec * 12 + i * 0.85)) * 12 * (1 - Math.abs(i) * 0.14);
        const bx = 128 + i * 13;
        ctx.beginPath(); ctx.moveTo(bx, 90 - h * 0.5); ctx.lineTo(bx, 90 + h * 0.5); ctx.stroke();
      }
    } else if (expr === 'proud') {
      // Happy left arch + cheeky right wink + twinkling star sparkle
      drawArchEye(LX, EY, 21, GOLD, 10);
      resetGlow(GOLD, 13, 10);
      ctx.beginPath();
      ctx.moveTo(RX + 16, EY - 10);
      ctx.lineTo(RX - 14, EY + 2);
      ctx.lineTo(RX + 16, EY + 14);
      ctx.stroke();
      drawCheeks(86, 19, 8);
      const twinkle = 0.8 + 0.35 * Math.sin(tSec * 10);
      drawStar(218, 30, 12 * twinkle, '#fff2b8');
      drawStar(42, 34, 7 * (1.4 - twinkle * 0.4), AMBER);
    } else if (expr === 'surprised') {
      // Wide bright O O rings + inner sparkle + tiny ! pop
      resetGlow(CYAN, 14, 8);
      ctx.beginPath(); ctx.arc(LX, EY, 20, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(RX, EY, 20, 0, Math.PI * 2); ctx.stroke();
      resetGlow('#ffffff', 8, 2);
      ctx.beginPath(); ctx.arc(LX - 6, EY - 7, 5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(RX - 6, EY - 7, 5, 0, Math.PI * 2); ctx.fill();
      resetGlow(GOLD, 10, 5);
      ctx.beginPath(); ctx.arc(128, 95, 7, 0, Math.PI * 2); ctx.stroke();
      resetGlow(AMBER, 10, 6);
      ctx.beginPath(); ctx.moveTo(224, 22); ctx.lineTo(224, 42); ctx.stroke();
      ctx.beginPath(); ctx.arc(224, 52, 3.5, 0, Math.PI * 2); ctx.fill();
    } else if (expr === 'sleepy') {
      const breathe = 0.65 + 0.35 * (0.5 + 0.5 * Math.sin(tSec * 2.2));
      ctx.globalAlpha = breathe;
      resetGlow(GOLD, 9, 8);
      ctx.beginPath(); ctx.arc(LX, EY - 4, 19, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
      ctx.beginPath(); ctx.arc(RX, EY - 4, 19, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
      ctx.globalAlpha = 1;
      // Drifting sleepy "z" (counter-mirror horizontally so glyph reads normally on visor)
      const drift = (tSec * 14) % 18;
      ctx.save();
      ctx.globalAlpha = Math.max(0.2, 1 - drift / 18);
      ctx.translate(214, 46 - drift);
      ctx.scale(-1, 1);
      resetGlow(CYAN, 8, 4);
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('z', 0, 0);
      ctx.restore();
    } else if (expr === 'awkward') {
      // Sheepish > < eyes + sliding cyan sweatdrop on right temple
      resetGlow(GOLD, 12, 9);
      ctx.beginPath(); ctx.moveTo(LX - 18, EY - 14); ctx.lineTo(LX + 12, EY); ctx.lineTo(LX - 18, EY + 14); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(RX + 18, EY - 14); ctx.lineTo(RX - 12, EY); ctx.lineTo(RX + 18, EY + 14); ctx.stroke();
      // Small wavy awkward mouth
      resetGlow(GOLD, 8, 5);
      ctx.beginPath();
      ctx.moveTo(106, 93); ctx.quadraticCurveTo(117, 86, 128, 93); ctx.quadraticCurveTo(139, 100, 150, 93);
      ctx.stroke();
      // Sliding cyan sweatdrop
      const dropY = 30 + ((tSec * 22) % 24);
      ctx.save();
      resetGlow(CYAN, 10, 2);
      ctx.beginPath();
      ctx.moveTo(214, dropY - 12);
      ctx.quadraticCurveTo(226, dropY + 4, 214, dropY + 12);
      ctx.quadraticCurveTo(202, dropY + 4, 214, dropY - 12);
      ctx.fill();
      ctx.restore();
    } else if (expr === 'curious') {
      // Attentive asymmetric o O eyes waiting for reply
      resetGlow(GOLD, 12, 8);
      ctx.beginPath(); ctx.arc(LX, EY + 4, 12, 0, Math.PI * 2); ctx.fill();
      resetGlow(CYAN, 13, 8);
      ctx.beginPath(); ctx.arc(RX, EY - 4, 18, 0, Math.PI * 2); ctx.stroke();
      resetGlow('#ffffff', 8, 2);
      ctx.beginPath(); ctx.arc(RX - 5, EY - 9, 4.5, 0, Math.PI * 2); ctx.fill();
      resetGlow(GOLD, 8, 5);
      ctx.beginPath(); ctx.moveTo(112, 92); ctx.quadraticCurveTo(128, 98, 142, 89); ctx.stroke();
    }

    tex.needsUpdate = true;
  }

  render('happy', 0, false);

  return {
    mesh,
    setOverride(expr, durationMs = 2500) {
      if (!EXPRESSIONS.has(expr)) return;
      overrideExpr = expr;
      overrideUntil = performance.now() + Math.max(200, durationMs);
    },
    setExpression(expr, tSec = 0.25) {
      if (!EXPRESSIONS.has(expr)) return;
      current = expr;
      render(expr, tSec, false);
    },
    getExpression() {
      return current;
    },
    update(dt, now, state = {}) {
      let next = 'happy';
      if (state.thinking) next = 'thinking';
      else if (overrideExpr && now < overrideUntil) next = overrideExpr;
      else if (state.greet) next = 'happy';
      else if (state.speaking) next = 'speaking';
      else if (state.sitting) next = 'sleepy';
      else if (state.working) next = 'working';
      else if (state.running) next = 'focused';
      else if (state.talking) next = 'curious';

      if (overrideExpr && now >= overrideUntil) overrideExpr = '';

      let blinking = false;
      if (next === 'happy') {
        if (now >= nextBlinkAt) {
          blinkUntil = now + 115;
          nextBlinkAt = now + 3200 + Math.random() * 2000;
        }
        blinking = now < blinkUntil;
      }

      const changed = next !== current;
      if (state.visible === false && !changed) {
        current = next;
        return;
      }
      const animated = next !== 'happy' || blinking;
      if (changed || (animated && now - lastDraw >= 66) || (next === 'happy' && !blinking && lastDraw >= blinkUntil - 20 && lastDraw < blinkUntil)) {
        current = next;
        lastDraw = now;
        render(current, now / 1000, blinking);
      }
    },
  };
}
