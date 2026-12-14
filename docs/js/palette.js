// Perceptual OKLab/OKLCH Color Engine:
// 1) Distinct/Diverse Feature Color Extraction
// 2) Dominant Color Proportion (%) Analyzer
// 3) Perceptual OKLCH Color Harmonies & Physically-Inspired 5-Step Light/Shadow Ramps
// 4) Procreate .swatches ZIP Exporter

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

export function luminancePercent(hex) {
  const { r, g, b } = hexToRgb(hex);
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const y = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  // Return perceptual L* style percentage (0..100) so mid-gray reads ~50% naturally
  const lStar = y <= 0.008856 ? y * 903.3 : 116 * Math.cbrt(y) - 16;
  return Math.max(0, Math.min(100, Math.round(lStar)));
}

// --- Linear sRGB <-> OKLab / OKLCH Conversions ---

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c) {
  const cl = Math.max(0, Math.min(1, c));
  return cl <= 0.0031308 ? 12.92 * cl : 1.055 * Math.pow(cl, 1 / 2.4) - 0.055;
}

export function rgbToOklab(r, g, b) {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);

  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  return {
    L: 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
  };
}

function oklabToLinearRgb(L, a, b) {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  return {
    r: +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    g: -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    b: -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  };
}

function inGamut(lin) {
  return lin.r >= -0.001 && lin.r <= 1.001 && lin.g >= -0.001 && lin.g <= 1.001 && lin.b >= -0.001 && lin.b <= 1.001;
}

/** Converts OKLCH (L: 0..1, C: 0..0.4, hRad) to Hex with smooth chroma gamut clipping so lightness/hue never distort */
function oklchToHexGamutSafe(L, C, hRad) {
  const clL = Math.max(0.02, Math.min(0.985, L));
  const cosH = Math.cos(hRad);
  const sinH = Math.sin(hRad);

  let lo = 0;
  let hi = Math.max(0, C);
  let best = oklabToLinearRgb(clL, hi * cosH, hi * sinH);

  if (!inGamut(best)) {
    for (let i = 0; i < 10; i++) {
      const mid = (lo + hi) * 0.5;
      const cand = oklabToLinearRgb(clL, mid * cosH, mid * sinH);
      if (inGamut(cand)) {
        lo = mid;
        best = cand;
      } else {
        hi = mid;
      }
    }
    best = oklabToLinearRgb(clL, lo * cosH, lo * sinH);
  }

  return rgbToHex(linearToSrgb(best.r), linearToSrgb(best.g), linearToSrgb(best.b));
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

async function sampleImagePixels(dataUrls, side = 52) {
  const samples = [];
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
  return samples;
}

/**
 * 1) Diverse & Feature-Rich Palette Extraction (Default!)
 * Uses OKLab perceptual quantization + Farthest-Point Max-Min Diversity Sampling with Chroma/Accent weighting.
 * Finds distinct accent colors, highlights, shadows, and midtones even when one color dominates 85% of the photo!
 */
export async function extractPaletteFromDataURLs(dataUrls, count = 8) {
  const k = Math.max(3, Math.min(15, count));
  const samples = await sampleImagePixels(dataUrls, 56);
  if (!samples.length) return ['#888888'];

  // Quantize into perceptual OKLab buckets to filter out single-pixel compression noise
  const buckets = new Map();
  for (const [r, g, b] of samples) {
    const lab = rgbToOklab(r, g, b);
    const qL = Math.round(lab.L * 22);
    const qa = Math.round((lab.a + 0.4) * 32);
    const qb = Math.round((lab.b + 0.4) * 32);
    const key = `${qL}_${qa}_${qb}`;
    let entry = buckets.get(key);
    if (!entry) {
      entry = { count: 0, rSum: 0, gSum: 0, bSum: 0, LSum: 0, aSum: 0, bSum: 0 };
      buckets.set(key, entry);
    }
    entry.count += 1;
    entry.rSum += r;
    entry.gSum += g;
    entry.bSum += b;
    entry.LSum += lab.L;
    entry.aSum += lab.a;
    entry.bSum += lab.b;
  }

  // Keep valid buckets (ignore ultra-isolated 1px JPEG artifacts if image has enough buckets)
  let candidates = [];
  for (const entry of buckets.values()) {
    const n = entry.count;
    const L = entry.LSum / n;
    const a = entry.aSum / n;
    const b = entry.bSum / n;
    const chroma = Math.hypot(a, b);
    candidates.push({
      count: n,
      r: entry.rSum / n,
      g: entry.gSum / n,
      b: entry.bSum / n,
      L,
      a,
      bLab: b,
      chroma
    });
  }

  const minCountThreshold = samples.length > 800 ? 2 : 1;
  const filtered = candidates.filter((c) => c.count >= minCountThreshold);
  if (filtered.length >= k) candidates = filtered;

  candidates.sort((x, y) => y.count - x.count);
  if (!candidates.length) return ['#888888'];

  // Seed 1: The primary anchor color (most frequent bucket)
  const picked = [candidates[0]];
  const totalPixels = samples.length;

  // Greedily pick k-1 maximally distinct & expressive colors in OKLab space
  while (picked.length < k && picked.length < candidates.length) {
    let bestCand = null;
    let bestScore = -1;

    for (const cand of candidates) {
      let minDist = Infinity;
      for (const p of picked) {
        const dL = (cand.L - p.L) * 1.15;
        const da = cand.a - p.a;
        const db = cand.bLab - p.bLab;
        const dist = Math.sqrt(dL * dL + da * da + db * db);
        if (dist < minDist) minDist = dist;
      }
      if (minDist < 0.015) continue;

      // Mild log frequency support + strong perceptual distance + vivid accent boost
      const freqFactor = 0.72 + 0.28 * (Math.log1p(cand.count) / Math.log1p(totalPixels * 0.25));
      const chromaBoost = 1.0 + cand.chroma * 2.4;
      const score = minDist * chromaBoost * freqFactor;

      if (score > bestScore) {
        bestScore = score;
        bestCand = cand;
      }
    }

    if (!bestCand) break;
    picked.push(bestCand);
  }

  const out = [];
  for (const p of picked) {
    const hex = rgbToHex(p.r, p.g, p.b);
    if (!out.includes(hex)) out.push(hex);
  }

  // Sort cleanly by perceptual lightness descending
  return out.sort((a, b) => luminancePercent(b) - luminancePercent(a));
}

/**
 * 2) Dominant Color Area Proportion (%) Analyzer
 * Runs K-Means in OKLab space and computes exact area percentage (%) of each color cluster in the photo(s).
 */
export async function analyzeColorProportionsFromDataURLs(dataUrls, clusterCount = 6) {
  const samples = await sampleImagePixels(dataUrls, 44);
  if (!samples.length) return [];

  const labSamples = samples.map(([r, g, b]) => ({ r, g, b, ...rgbToOklab(r, g, b) }));
  const k = Math.max(2, Math.min(10, clusterCount, labSamples.length));

  // K-Means++ style spread initialization
  const centroids = [{ L: labSamples[0].L, a: labSamples[0].a, b: labSamples[0].b }];
  while (centroids.length < k) {
    let farthest = labSamples[0];
    let maxD = -1;
    for (let i = 0; i < labSamples.length; i += 3) {
      const s = labSamples[i];
      let minD = Infinity;
      for (const c of centroids) {
        const d = (s.L - c.L) ** 2 + (s.a - c.a) ** 2 + (s.b - c.b) ** 2;
        if (d < minD) minD = d;
      }
      if (minD > maxD) {
        maxD = minD;
        farthest = s;
      }
    }
    centroids.push({ L: farthest.L, a: farthest.a, b: farthest.b });
  }

  let assignments = new Int32Array(labSamples.length);
  for (let iter = 0; iter < 12; iter++) {
    const sums = Array.from({ length: k }, () => ({ L: 0, a: 0, b: 0, count: 0 }));
    for (let i = 0; i < labSamples.length; i++) {
      const s = labSamples[i];
      let best = 0;
      let bestD = Infinity;
      for (let ci = 0; ci < k; ci++) {
        const c = centroids[ci];
        const d = (s.L - c.L) ** 2 + (s.a - c.a) ** 2 + (s.b - c.b) ** 2;
        if (d < bestD) { bestD = d; best = ci; }
      }
      assignments[i] = best;
      sums[best].L += s.L;
      sums[best].a += s.a;
      sums[best].b += s.b;
      sums[best].count += 1;
    }
    for (let ci = 0; ci < k; ci++) {
      if (sums[ci].count > 0) {
        centroids[ci] = {
          L: sums[ci].L / sums[ci].count,
          a: sums[ci].a / sums[ci].count,
          b: sums[ci].b / sums[ci].count
        };
      }
    }
  }

  const finalClusters = Array.from({ length: k }, () => ({ r: 0, g: 0, b: 0, count: 0 }));
  for (let i = 0; i < labSamples.length; i++) {
    const ci = assignments[i];
    finalClusters[ci].r += labSamples[i].r;
    finalClusters[ci].g += labSamples[i].g;
    finalClusters[ci].b += labSamples[i].b;
    finalClusters[ci].count += 1;
  }

  const total = labSamples.length;
  const results = finalClusters
    .filter((c) => c.count > 0)
    .map((c) => ({
      hex: rgbToHex(c.r / c.count, c.g / c.count, c.b / c.count),
      rawPct: (c.count / total) * 100
    }))
    .sort((a, b) => b.rawPct - a.rawPct);

  // Normalize rounded integer percentages to sum cleanly to 100%
  let sumPct = 0;
  const rounded = results.map((r, idx) => {
    const pct = idx === results.length - 1 ? Math.max(1, 100 - sumPct) : Math.max(1, Math.round(r.rawPct));
    sumPct += pct;
    return { hex: r.hex, percent: pct };
  });

  return rounded;
}

/**
 * 3) Perceptual OKLCH Color Harmonies & Painterly 5-Step Light/Shadow Ramps
 */
export function computeHarmonies(hex) {
  const { r, g, b } = hexToRgb(hex);
  const lab = rgbToOklab(r, g, b);
  const L = Math.max(0.15, Math.min(0.92, lab.L));
  const C = Math.hypot(lab.a, lab.b);
  const hRad = C < 0.008 ? 0.45 : Math.atan2(lab.b, lab.a);
  const effC = Math.max(0.035, C); // Give near-neutrals gentle subtle tint in harmonies instead of harsh neon

  const rot = (deg, lOff = 0, cScale = 1) =>
    oklchToHexGamutSafe(L + lOff, (C < 0.015 ? 0.025 : effC) * cScale, hRad + (deg * Math.PI) / 180);

  // Physically-inspired linear light + ambient shadow ramp generator
  const linBase = { r: srgbToLinear(r), g: srgbToLinear(g), b: srgbToLinear(b) };

  function buildShadingRamp(lightHex, lightBoost, shadowAmbientHex, terminatorTintHex) {
    const lRgb = hexToRgb(lightHex);
    const sRgb = hexToRgb(shadowAmbientHex);
    const tRgb = hexToRgb(terminatorTintHex);
    const linLight = { r: srgbToLinear(lRgb.r), g: srgbToLinear(lRgb.g), b: srgbToLinear(lRgb.b) };
    const linAmb = { r: srgbToLinear(sRgb.r), g: srgbToLinear(sRgb.g), b: srgbToLinear(sRgb.b) };
    const linTerm = { r: srgbToLinear(tRgb.r), g: srgbToLinear(tRgb.g), b: srgbToLinear(tRgb.b) };

    const toHex = (lr, lg, lb) => rgbToHex(linearToSrgb(lr), linearToSrgb(lg), linearToSrgb(lb));

    // 1. Specular / Direct Highlight (brightened by light source + slight specular bounce)
    const hi = toHex(
      linBase.r * (1.25 * linLight.r) + 0.22 * linLight.r * lightBoost,
      linBase.g * (1.25 * linLight.g) + 0.22 * linLight.g * lightBoost,
      linBase.b * (1.25 * linLight.b) + 0.22 * linLight.b * lightBoost
    );

    // 2. Lit Halftone
    const lit = toHex(
      linBase.r * (0.98 * linLight.r) + 0.07 * linLight.r,
      linBase.g * (0.98 * linLight.g) + 0.07 * linLight.g,
      linBase.b * (0.98 * linLight.b) + 0.07 * linLight.b
    );

    // 3. Local Base Color
    const base = hex;

    // 4. Core Shadow / Terminator (richer subsurface saturation + ambient sky bounce)
    const midShadow = toHex(
      linBase.r * 0.42 + linBase.r * linTerm.r * 0.22 + linAmb.r * 0.09,
      linBase.g * 0.42 + linBase.g * linTerm.g * 0.22 + linAmb.g * 0.09,
      linBase.b * 0.42 + linBase.b * linTerm.b * 0.22 + linAmb.b * 0.09
    );

    // 5. Deep Occlusion Shadow
    const deepShadow = toHex(
      linBase.r * 0.16 + linAmb.r * 0.06,
      linBase.g * 0.16 + linAmb.g * 0.06,
      linBase.b * 0.16 + linAmb.b * 0.06
    );

    return [
      { label: '하이라이트', hex: hi },
      { label: '밝은면', hex: lit },
      { label: '본색', hex: base },
      { label: '중간그림자', hex: midShadow },
      { label: '깊은어둠', hex: deepShadow }
    ];
  }

  return {
    sunlightRamp: buildShadingRamp('#FFF4D6', 1.0, '#3B5E9E', '#D96B43'),
    moonlightRamp: buildShadingRamp('#CEE6FF', 0.85, '#5C3D5E', '#4F6B94'),
    sunsetRamp: buildShadingRamp('#FFB978', 1.05, '#47337A', '#C94A6A'),
    complementary: [hex, rot(180, 0, 0.95)],
    analogous: [rot(-32, 0.03, 0.95), hex, rot(32, -0.03, 0.95)],
    triadic: [hex, rot(120, 0, 0.92), rot(240, 0, 0.92)],
    splitComp: [hex, rot(150, 0.02, 0.92), rot(210, -0.02, 0.92)]
  };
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

  view.setUint32(0, 0x04034b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(6, 0, true);
  view.setUint16(8, 0, true);
  view.setUint32(14, crc, true);
  view.setUint32(18, size, true);
  view.setUint32(22, size, true);
  view.setUint16(26, nameBytes.length, true);
  view.setUint16(28, 0, true);
  u8.set(nameBytes, 30);
  u8.set(contentBytes, 30 + nameBytes.length);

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
