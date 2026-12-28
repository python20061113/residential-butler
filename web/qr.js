// Pure-JS zero-dependency Byte-mode QR Code encoder (Versions 1..6, ECC Level L)

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function rsMul(a, b) {
  return a && b ? EXP[LOG[a] + LOG[b]] : 0;
}

function rsPoly(ecLen) {
  let poly = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= rsMul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecLen) {
  const gen = rsPoly(ecLen);
  const res = new Uint8Array(data.length + ecLen);
  res.set(data, 0);
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (!coef) continue;
    for (let j = 1; j < gen.length; j++) res[i + j] ^= rsMul(gen[j], coef);
  }
  return res.slice(data.length);
}

// [version, size, totalDataBytes, ecBytesPerBlock, numBlocks, alignPositions]
const VERSION_TABLE = [
  null,
  [1, 21, 19, 7, 1, []],
  [2, 25, 34, 10, 1, [6, 18]],
  [3, 29, 55, 15, 1, [6, 22]],
  [4, 33, 80, 20, 1, [6, 26]],
  [5, 37, 108, 26, 1, [6, 30]],
  [6, 41, 136, 18, 2, [6, 34]],
];

const FORMAT_BITS_L = [
  0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976,
];

function pushBits(bits, val, len) {
  for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
}

function placeFinder(grid, reserved, r0, c0) {
  const size = grid.length;
  for (let r = -1; r <= 7; r++) {
    for (let c = -1; c <= 7; c++) {
      const rr = r0 + r, cc = c0 + c;
      if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
      reserved[rr][cc] = true;
      const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
      const border = r === 0 || r === 6 || c === 0 || c === 6;
      const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      grid[rr][cc] = inOuter && (border || core) ? 1 : 0;
    }
  }
}

function placeAlign(grid, reserved, r0, c0) {
  for (let r = -2; r <= 2; r++) {
    for (let c = -2; c <= 2; c++) {
      reserved[r0 + r][c0 + c] = true;
      const d = Math.max(Math.abs(r), Math.abs(c));
      grid[r0 + r][c0 + c] = d === 2 || d === 0 ? 1 : 0;
    }
  }
}

function applyMask(grid, reserved, mask) {
  const n = grid.length;
  const out = grid.map(row => row.slice());
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (reserved[r][c]) continue;
      let flip = false;
      if (mask === 0) flip = (r + c) % 2 === 0;
      else if (mask === 1) flip = r % 2 === 0;
      else if (mask === 2) flip = c % 3 === 0;
      else if (mask === 3) flip = (r + c) % 3 === 0;
      else if (mask === 4) flip = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      else if (mask === 5) flip = ((r * c) % 2) + ((r * c) % 3) === 0;
      else if (mask === 6) flip = (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      else flip = (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      if (flip) out[r][c] ^= 1;
    }
  }
  const bits = FORMAT_BITS_L[mask];
  for (let i = 0; i < 15; i++) {
    const bit = (bits >> i) & 1;
    if (i < 6) out[i][8] = bit;
    else if (i < 8) out[i + 1][8] = bit;
    else out[n - 15 + i][8] = bit;

    if (i < 8) out[8][n - i - 1] = bit;
    else if (i < 9) out[8][15 - i] = bit;
    else out[8][15 - i - 1] = bit;
  }
  out[n - 8][8] = 1;
  return out;
}

function penaltyScore(m) {
  const n = m.length;
  let score = 0;
  for (let r = 0; r < n; r++) {
    let run = 1;
    for (let c = 1; c < n; c++) {
      if (m[r][c] === m[r][c - 1]) run++;
      else { if (run >= 5) score += 3 + (run - 5); run = 1; }
    }
    if (run >= 5) score += 3 + (run - 5);
  }
  for (let c = 0; c < n; c++) {
    let run = 1;
    for (let r = 1; r < n; r++) {
      if (m[r][c] === m[r - 1][c]) run++;
      else { if (run >= 5) score += 3 + (run - 5); run = 1; }
    }
    if (run >= 5) score += 3 + (run - 5);
  }
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const s = m[r][c] + m[r][c + 1] + m[r + 1][c] + m[r + 1][c + 1];
      if (s === 0 || s === 4) score += 3;
    }
  }
  return score;
}

export function encodeQR(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  let info = null;
  for (let v = 1; v < VERSION_TABLE.length; v++) {
    const cap = VERSION_TABLE[v][2];
    const headerBytes = 2; // 4-bit mode + 8-bit length + 4-bit terminator
    if (bytes.length + headerBytes <= cap) { info = VERSION_TABLE[v]; break; }
  }
  if (!info) info = VERSION_TABLE[VERSION_TABLE.length - 1];
  const [, size, totalData, ecPerBlock, numBlocks, aligns] = info;

  const bits = [];
  pushBits(bits, 0b0100, 4); // Byte mode
  pushBits(bits, Math.min(bytes.length, totalData - 2), 8);
  for (let i = 0; i < Math.min(bytes.length, totalData - 2); i++) pushBits(bits, bytes[i], 8);
  for (let i = 0; i < 4 && bits.length < totalData * 8; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const data = new Uint8Array(totalData);
  let idx = 0;
  for (let i = 0; i < bits.length && idx < totalData; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | (bits[i + j] || 0);
    data[idx++] = b;
  }
  let pad = 0;
  while (idx < totalData) data[idx++] = pad++ % 2 === 0 ? 0xec : 0x11;

  // Split into RS blocks & interleave
  const blockSize = Math.floor(totalData / numBlocks);
  const dataBlocks = [], ecBlocks = [];
  for (let i = 0; i < numBlocks; i++) {
    const slice = data.slice(i * blockSize, (i + 1) * blockSize);
    dataBlocks.push(slice);
    ecBlocks.push(rsEncode(slice, ecPerBlock));
  }
  const stream = [];
  for (let i = 0; i < blockSize; i++) for (const b of dataBlocks) stream.push(b[i]);
  for (let i = 0; i < ecPerBlock; i++) for (const b of ecBlocks) stream.push(b[i]);

  const grid = Array.from({ length: size }, () => new Array(size).fill(0));
  const reserved = Array.from({ length: size }, () => new Array(size).fill(false));
  placeFinder(grid, reserved, 0, 0);
  placeFinder(grid, reserved, 0, size - 7);
  placeFinder(grid, reserved, size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    reserved[6][i] = reserved[i][6] = true;
    grid[6][i] = grid[i][6] = i % 2 === 0 ? 1 : 0;
  }
  for (const r of aligns) {
    for (const c of aligns) {
      if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) continue;
      placeAlign(grid, reserved, r, c);
    }
  }
  // Reserve format info + dark module
  for (let i = 0; i < 9; i++) {
    reserved[8][i] = reserved[i][8] = true;
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][size - 1 - i] = reserved[size - 1 - i][8] = true;
  }
  reserved[size - 8][8] = true;

  // Zigzag place data bits
  let bitIdx = 0;
  const totalBits = stream.length * 8;
  let up = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let k = 0; k < size; k++) {
      const r = up ? size - 1 - k : k;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (reserved[r][c]) continue;
        if (bitIdx < totalBits) {
          grid[r][c] = (stream[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
          bitIdx++;
        }
      }
    }
    up = !up;
  }

  let best = null, bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = applyMask(grid, reserved, mask);
    const sc = penaltyScore(candidate);
    if (sc < bestScore) { bestScore = sc; best = candidate; }
  }
  return { size, modules: best };
}

export function drawQR(ctx, text, x, y, pixelSize) {
  const { size, modules } = encodeQR(text);
  const quiet = 4;
  const cell = pixelSize / (size + quiet * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, pixelSize, pixelSize);
  ctx.fillStyle = '#000000';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) {
        ctx.fillRect(
          Math.floor(x + (c + quiet) * cell),
          Math.floor(y + (r + quiet) * cell),
          Math.ceil(cell),
          Math.ceil(cell),
        );
      }
    }
  }
}
