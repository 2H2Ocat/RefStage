// Color utilities, K-Means palette extraction, Procreate .swatches ZIP exporter, and Color Harmony analyzer

export function hexToRgb(hex) {
  const clean = (hex || '#888888').replace(/[^0-9a-fA-F]/g, '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255
  };
}

export function rgbToHex(r, g, b) {
  const to255 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  return '#' + [to255(r), to255(g), to255(b)].map((n) => n.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function rgbToHsb(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  const s = max === 0 ? 0 : d / max;
  const v = max;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return { h, s, b: v };
}

export function hsbToHex(h, s, b) {
  const hw = ((h % 1) + 1) % 1;
  const sc = Math.max(0, Math.min(1, s));
  const bc = Math.max(0, Math.min(1, b));
  const i = Math.floor(hw * 6);
  const f = hw * 6 - i;
  const p = bc * (1 - sc);
  const q = bc * (1 - f * sc);
  const t = bc * (1 - (1 - f) * sc);
  let r, g, bl;
  switch (i % 6) {
    case 0: r = bc; g = t; bl = p; break;
    case 1: r = q; g = bc; bl = p; break;
    case 2: r = p; g = bc; bl = t; break;
    case 3: r = p; g = q; bl = bc; break;
    case 4: r = t; g = p; bl = bc; break;
    default: r = bc; g = p; bl = q; break;
  }
  return rgbToHex(r, g, bl);
}

export function luminancePercent(hex) {
  const { r, g, b } = hexToRgb(hex);
  return Math.round((0.2126 * r + 0.7152 * g + 0.0722 * b) * 100);
}

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function extractPaletteFromDataURLs(dataUrls, count = 8) {
  const k = Math.max(3, Math.min(15, count));
  const samples = [];
  const side = 36;
  const c = document.createElement('canvas');
  c.width = side;
  c.height = side;
  const ctx = c.getContext('2d', { willReadFrequently: true });

  for (const url of dataUrls) {
    const img = await loadImage(url);
    if (!img) continue;
    ctx.clearRect(0, 0, side, side);
    ctx.drawImage(img, 0, 0, side, side);
    const data = ctx.getImageData(0, 0, side, side).data;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      samples.push([data[i] / 255, data[i + 1] / 255, data[i + 2] / 255]);
    }
  }
  if (!samples.length) return ['#888888'];

  const centroids = [];
  const step = Math.max(1, Math.floor(samples.length / k));
  for (let i = 0; i < k; i++) {
    const s = samples[Math.min(samples.length - 1, i * step)];
    centroids.push([s[0], s[1], s[2]]);
  }

  for (let iter = 0; iter < 10; iter++) {
    const sum = Array.from({ length: k }, () => [0, 0, 0, 0]);
    for (const s of samples) {
      let best = 0;
      let bestDist = Infinity;
      for (let ci = 0; ci < k; ci++) {
        const dr = s[0] - centroids[ci][0];
        const dg = s[1] - centroids[ci][1];
        const db = s[2] - centroids[ci][2];
        const d = dr * dr + dg * dg + db * db;
        if (d < bestDist) { bestDist = d; best = ci; }
      }
      sum[best][0] += s[0];
      sum[best][1] += s[1];
      sum[best][2] += s[2];
      sum[best][3] += 1;
    }
    for (let ci = 0; ci < k; ci++) {
      if (sum[ci][3] > 0) {
        centroids[ci] = [sum[ci][0] / sum[ci][3], sum[ci][1] / sum[ci][3], sum[ci][2] / sum[ci][3]];
      }
    }
  }

  const out = [];
  for (const cen of centroids) {
    const hex = rgbToHex(cen[0], cen[1], cen[2]);
    if (!out.includes(hex)) out.push(hex);
  }
  return out.sort((a, b) => luminancePercent(b) - luminancePercent(a));
}

// --- Pure JS Store ZIP Writer for Procreate `.swatches` ---

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeSingleFileZip(fileName, contentBytes) {
  const nameBytes = new TextEncoder().encode(fileName);
  const crc = crc32(contentBytes);
  const size = contentBytes.length;

  const localLen = 30 + nameBytes.length + size;
  const centralLen = 46 + nameBytes.length;
  const totalLen = localLen + centralLen + 22;
  const buf = new ArrayBuffer(totalLen);
  const view = new DataView(buf);
  const u8 = new Uint8Array(buf);

  // Local Header
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(6, 0, true);
  view.setUint16(8, 0, true); // Store
  view.setUint32(14, crc, true);
  view.setUint32(18, size, true);
  view.setUint32(22, size, true);
  view.setUint16(26, nameBytes.length, true);
  view.setUint16(28, 0, true);
  u8.set(nameBytes, 30);
  u8.set(contentBytes, 30 + nameBytes.length);

  // Central Directory Header
  const co = localLen;
  view.setUint32(co, 0x02014b50, true);
  view.setUint16(co + 4, 20, true);
  view.setUint16(co + 6, 20, true);
  view.setUint32(co + 16, crc, true);
  view.setUint32(co + 20, size, true);
  view.setUint32(co + 24, size, true);
  view.setUint16(co + 28, nameBytes.length, true);
  view.setUint32(co + 42, 0, true);
  u8.set(nameBytes, co + 46);

  // End of Central Directory
  const eo = localLen + centralLen;
  view.setUint32(eo, 0x06054b50, true);
  view.setUint16(eo + 8, 1, true);
  view.setUint16(eo + 10, 1, true);
  view.setUint32(eo + 12, centralLen, true);
  view.setUint32(eo + 16, co, true);

  return new Blob([buf], { type: 'application/octet-stream' });
}

export function downloadProcreateSwatches(palette) {
  const swatches = palette.colors.slice(0, 30).map((hex) => {
    const { r, g, b } = hexToRgb(hex);
    const hsb = rgbToHsb(r, g, b);
    return {
      alpha: 1,
      origin: 2,
      colorSpace: 0,
      hue: hsb.h,
      saturation: hsb.s,
      brightness: hsb.b
    };
  });
  while (swatches.length < 30) swatches.push(null);

  const json = JSON.stringify([{ name: palette.name || 'RefStage', swatches }]);
  const zipBlob = makeSingleFileZip('Swatches.json', new TextEncoder().encode(json));
  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(palette.name || 'RefStage').replace(/[^\w가-힣-]/g, '_')}.swatches`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Generate a PNG strip image so the user can also long-press drag directly into Procreate Palettes panel */
export function renderPaletteStripDataURL(colors) {
  const list = colors.length ? colors : ['#888888'];
  const cw = 80;
  const ch = 120;
  const c = document.createElement('canvas');
  c.width = cw * list.length;
  c.height = ch;
  const ctx = c.getContext('2d');
  list.forEach((hex, idx) => {
    ctx.fillStyle = hex;
    ctx.fillRect(idx * cw, 0, cw, ch);
  });
  return c.toDataURL('image/png');
}

function shiftHue(h, target, amt) {
  let diff = target - h;
  if (diff > 0.5) diff -= 1;
  if (diff < -0.5) diff += 1;
  return h + diff * amt;
}

export function computeHarmonies(hex) {
  const { r, g, b } = hexToRgb(hex);
  const { h, s, b: v } = rgbToHsb(r, g, b);
  return {
    warmLight: [
      hsbToHex(shiftHue(h, 0.13, 0.25), Math.max(0.08, s * 0.72), Math.min(1, v + (1 - v) * 0.55)),
      hex,
      hsbToHex(shiftHue(h, 0.66, 0.22), Math.min(1, s * 1.15 + 0.08), Math.max(0.1, v * 0.65)),
      hsbToHex(shiftHue(h, 0.69, 0.4), Math.min(1, s * 1.25 + 0.12), Math.max(0.06, v * 0.36))
    ],
    coolLight: [
      hsbToHex(shiftHue(h, 0.57, 0.25), Math.max(0.08, s * 0.75), Math.min(1, v + (1 - v) * 0.5)),
      hex,
      hsbToHex(shiftHue(h, 0.02, 0.22), Math.min(1, s * 1.12 + 0.08), Math.max(0.1, v * 0.65)),
      hsbToHex(shiftHue(h, 0.96, 0.36), Math.min(1, s * 1.22 + 0.1), Math.max(0.06, v * 0.36))
    ],
    complementary: [hex, hsbToHex(h + 0.5, s, v)],
    analogous: [hsbToHex(h - 0.083, s, v), hex, hsbToHex(h + 0.083, s, v)],
    triadic: [hex, hsbToHex(h + 0.333, s, v), hsbToHex(h + 0.666, s, v)],
    splitComp: [hex, hsbToHex(h + 0.417, s, v), hsbToHex(h + 0.583, s, v)]
  };
}
