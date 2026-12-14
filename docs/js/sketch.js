// Free-space & over-painting Brush (Hard & Soft), Pressure Toggle, Real Pixel-Diffusion Smudge Blend, Eraser, Undo/Redo
import { hexToRgb, rgbToHex } from './palette.js';

export class SketchEngine {
  constructor(canvasEl, onChanged) {
    this.canvas = canvasEl;
    this.ctx = canvasEl.getContext('2d', { willReadFrequently: true });
    this.size = 2048;
    this.originOffset = -1024;
    this.onChanged = onChanged;

    this.color = '#E66C4F';
    this.brushType = 'hard'; // 'hard' (선명한 디지털 브러시) | 'soft' (테두리 은은한 브러시)
    this.usePressure = true;
    this.brushSize = 18;
    this.opacity = 0.90;
    this.smudgeStrength = 0.80;
    this.hasInk = false;

    // Smudge carry state (holds picked color across stroke so two colors truly bleed & blend together)
    this.carryR = 0;
    this.carryG = 0;
    this.carryB = 0;
    this.carryA = 0;
    this.carryInitialized = false;

    this.undoStack = [];
    this.redoStack = [];
    this.maxUndo = 12;
  }

  async loadFromDataURL(dataUrl) {
    this.undoStack = [];
    this.redoStack = [];
    this.ctx.clearRect(0, 0, this.size, this.size);
    this.hasInk = false;
    if (!dataUrl) return;
    await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        this.ctx.drawImage(img, 0, 0, this.size, this.size);
        this.hasInk = this.detectNonEmpty();
        resolve();
      };
      img.onerror = () => resolve();
      img.src = dataUrl;
    });
  }

  detectNonEmpty() {
    // Quick sparse check
    const data = this.ctx.getImageData(0, 0, this.size, this.size).data;
    for (let i = 3; i < data.length; i += 64) {
      if (data[i] > 8) return true;
    }
    return false;
  }

  exportDataURL() {
    return this.canvas.toDataURL('image/png');
  }

  pushUndo() {
    const snap = this.ctx.getImageData(0, 0, this.size, this.size);
    this.undoStack.push(snap);
    if (this.undoStack.length > this.maxUndo) this.undoStack.shift();
    this.redoStack = [];
  }

  undo() {
    if (!this.undoStack.length) return false;
    this.redoStack.push(this.ctx.getImageData(0, 0, this.size, this.size));
    const prev = this.undoStack.pop();
    this.ctx.putImageData(prev, 0, 0);
    this.hasInk = this.detectNonEmpty();
    this.onChanged?.();
    return true;
  }

  redo() {
    if (!this.redoStack.length) return false;
    this.undoStack.push(this.ctx.getImageData(0, 0, this.size, this.size));
    const next = this.redoStack.pop();
    this.ctx.putImageData(next, 0, 0);
    this.hasInk = this.detectNonEmpty();
    this.onChanged?.();
    return true;
  }

  clearAll() {
    this.pushUndo();
    this.ctx.clearRect(0, 0, this.size, this.size);
    this.hasInk = false;
    this.onChanged?.();
  }

  worldToLocal(wx, wy) {
    return { x: wx - this.originOffset, y: wy - this.originOffset };
  }

  beginStroke(worldPt, tool) {
    this.carryInitialized = false;
    if (tool === 'smudge') {
      const p = this.worldToLocal(worldPt.x, worldPt.y);
      this.seedSmudgeCarry(p.x, p.y, Math.max(4, this.brushSize * 0.5));
    }
  }

  resolvePressure(rawPressure, pointerType) {
    if (!this.usePressure) return 1.0;
    if (pointerType && pointerType !== 'pen') return 1.0;
    if (!rawPressure || rawPressure <= 0) return 1.0;
    return Math.max(0.25, Math.min(1.35, rawPressure * 1.15));
  }

  drawSegment(w0, w1, tool, rawPressure = 1.0, pointerType = 'pen') {
    const p0 = this.worldToLocal(w0.x, w0.y);
    const p1 = this.worldToLocal(w1.x, w1.y);
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const dist = Math.hypot(dx, dy);

    const pf = this.resolvePressure(rawPressure, pointerType);
    const radius = Math.max(1.5, (this.brushSize * 0.5) * (this.usePressure ? (0.45 + 0.55 * pf) : 1.0));
    const spacingRatio = tool === 'smudge' ? 0.22 : (this.brushType === 'hard' ? 0.18 : 0.25);
    const stepDist = Math.max(1.0, radius * spacingRatio);
    const steps = Math.max(1, Math.ceil(dist / stepDist));

    for (let i = 0; i <= steps; i++) {
      const t = steps === 0 ? 1 : i / steps;
      const cx = p0.x + dx * t;
      const cy = p0.y + dy * t;
      if (tool === 'brush') {
        this.dabBrush(cx, cy, radius, pf);
        this.hasInk = true;
      } else if (tool === 'smudge') {
        this.dabSmudge(cx, cy, radius);
      } else if (tool === 'eraser') {
        this.dabEraser(cx, cy, radius * 1.15);
      }
    }
  }

  dabBrush(cx, cy, radius, pf) {
    const ctx = this.ctx;
    const { r, g, b } = hexToRgb(this.color);
    const r255 = Math.round(r * 255);
    const g255 = Math.round(g * 255);
    const b255 = Math.round(b * 255);

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';

    if (this.brushType === 'hard') {
      // Crisp digital brush with clean anti-aliased edge
      const alpha = Math.min(1, Math.max(0.08, this.opacity * pf));
      const innerR = Math.max(0, radius - 1.2);
      const grad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, radius);
      grad.addColorStop(0, `rgba(${r255},${g255},${b255},${alpha})`);
      grad.addColorStop(0.85, `rgba(${r255},${g255},${b255},${alpha})`);
      grad.addColorStop(1, `rgba(${r255},${g255},${b255},0)`);
      ctx.fillStyle = grad;
    } else {
      // Soft feathered airbrush
      const alpha = Math.min(1, Math.max(0.05, this.opacity * pf * 0.45));
      const grad = ctx.createRadialGradient(cx, cy, radius * 0.1, cx, cy, radius);
      grad.addColorStop(0, `rgba(${r255},${g255},${b255},${alpha})`);
      grad.addColorStop(0.55, `rgba(${r255},${g255},${b255},${alpha * 0.45})`);
      grad.addColorStop(1, `rgba(${r255},${g255},${b255},0)`);
      ctx.fillStyle = grad;
    }

    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  seedSmudgeCarry(cx, cy, radius) {
    const rInt = Math.max(3, Math.ceil(radius * 0.7));
    const minX = Math.max(0, Math.floor(cx - rInt));
    const minY = Math.max(0, Math.floor(cy - rInt));
    const maxX = Math.min(this.size - 1, Math.ceil(cx + rInt));
    const maxY = Math.min(this.size - 1, Math.ceil(cy + rInt));
    const w = maxX - minX + 1;
    const h = maxY - minY + 1;
    if (w <= 0 || h <= 0) return;

    const data = this.ctx.getImageData(minX, minY, w, h).data;
    let sr = 0, sg = 0, sb = 0, sa = 0, wSum = 0;
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3] / 255;
      if (a > 0.01) {
        sr += data[i] * a;
        sg += data[i + 1] * a;
        sb += data[i + 2] * a;
        sa += a;
        wSum += a;
      }
    }
    if (wSum > 0.01) {
      this.carryR = sr / wSum;
      this.carryG = sg / wSum;
      this.carryB = sb / wSum;
      this.carryA = Math.min(1, sa / (data.length / 4));
      this.carryInitialized = true;
    }
  }

  /**
   * True pixel-level Smudge + Wet Diffusion Blur:
   * Mixes carried paint with underlying pixels AND diffuses neighboring pixels inside the brush circle,
   * so two adjacent colors genuinely bleed and blend into smooth intermediate gradients.
   */
  dabSmudge(cx, cy, radius) {
    const rPad = Math.ceil(radius) + 2;
    const minX = Math.max(0, Math.floor(cx - rPad));
    const minY = Math.max(0, Math.floor(cy - rPad));
    const maxX = Math.min(this.size - 1, Math.ceil(cx + rPad));
    const maxY = Math.min(this.size - 1, Math.ceil(cy + rPad));
    const w = maxX - minX + 1;
    const h = maxY - minY + 1;
    if (w <= 2 || h <= 2) return;

    const imgData = this.ctx.getImageData(minX, minY, w, h);
    const src = new Uint8ClampedArray(imgData.data);
    const dst = imgData.data;

    const r2 = radius * radius;
    const invR = 1 / radius;
    const strength = this.smudgeStrength;

    // 1. Sample average color currently under brush center to update carry paint
    let underR = 0, underG = 0, underB = 0, underA = 0, underWeight = 0, pixelCount = 0;

    for (let y = 1; y < h - 1; y++) {
      const wy = minY + y - cy;
      const wy2 = wy * wy;
      for (let x = 1; x < w - 1; x++) {
        const wx = minX + x - cx;
        const d2 = wx * wx + wy2;
        if (d2 > r2) continue;

        const norm = Math.sqrt(d2) * invR;
        const falloff = (1 - norm) * (1 - norm);
        const idx = (y * w + x) * 4;
        const a = src[idx + 3] / 255;

        pixelCount++;
        underA += a * falloff;
        if (a > 0.01) {
          const aw = a * falloff;
          underR += src[idx] * aw;
          underG += src[idx + 1] * aw;
          underB += src[idx + 2] * aw;
          underWeight += aw;
        }
      }
    }

    if (!this.carryInitialized) {
      if (underWeight > 0.01) {
        this.carryR = underR / underWeight;
        this.carryG = underG / underWeight;
        this.carryB = underB / underWeight;
        this.carryA = Math.min(1, (underA / Math.max(1, pixelCount)) * 2.2);
        this.carryInitialized = true;
      } else {
        return;
      }
    } else if (underWeight > 0.01) {
      // Continuously absorb new pigment as brush crosses into a second color!
      const pickup = 0.24 * (1.15 - strength * 0.5);
      const avgR = underR / underWeight;
      const avgG = underG / underWeight;
      const avgB = underB / underWeight;
      this.carryR = this.carryR * (1 - pickup) + avgR * pickup;
      this.carryG = this.carryG * (1 - pickup) + avgG * pickup;
      this.carryB = this.carryB * (1 - pickup) + avgB * pickup;
      this.carryA = Math.min(1, Math.max(this.carryA * 0.985, (underWeight / Math.max(1, pixelCount)) * 2.5));
    } else {
      // Extending paint into empty canvas fades out gradually like real wet paint
      this.carryA *= 0.94;
      if (this.carryA < 0.015) return;
    }

    // 2. Deposit & diffuse-blend across all pixels inside brush radius
    const mixRate = 0.22 + strength * 0.46;

    for (let y = 1; y < h - 1; y++) {
      const wy = minY + y - cy;
      const wy2 = wy * wy;
      for (let x = 1; x < w - 1; x++) {
        const wx = minX + x - cx;
        const d2 = wx * wx + wy2;
        if (d2 > r2) continue;

        const norm = Math.sqrt(d2) * invR;
        const falloff = 1 - norm * norm;
        const blend = falloff * falloff * mixRate;
        if (blend <= 0.003) continue;

        const idx = (y * w + x) * 4;

        // 5-neighbor local blur average (premultiplied-aware so transparent edges don't turn dark!)
        const nCoords = [
          idx,
          idx - 4,
          idx + 4,
          idx - w * 4,
          idx + w * 4
        ];
        let nr = 0, ng = 0, nb = 0, na = 0, nw = 0;
        for (const ni of nCoords) {
          const pa = src[ni + 3] / 255;
          na += pa;
          if (pa > 0.005) {
            nr += src[ni] * pa;
            ng += src[ni + 1] * pa;
            nb += src[ni + 2] * pa;
            nw += pa;
          }
        }
        const localA = na / 5;
        const localR = nw > 0.005 ? nr / nw : this.carryR;
        const localG = nw > 0.005 ? ng / nw : this.carryG;
        const localB = nw > 0.005 ? nb / nw : this.carryB;

        // Combine local neighbor diffusion + carried brush pigment
        const carryInfluence = blend * Math.min(1, this.carryA + 0.25);
        const outR = localR * (1 - carryInfluence) + this.carryR * carryInfluence;
        const outG = localG * (1 - carryInfluence) + this.carryG * carryInfluence;
        const outB = localB * (1 - carryInfluence) + this.carryB * carryInfluence;
        const outA = localA * (1 - blend * 0.65) + Math.max(localA, this.carryA * 0.92) * (blend * 0.65);

        dst[idx] = Math.round(outR);
        dst[idx + 1] = Math.round(outG);
        dst[idx + 2] = Math.round(outB);
        dst[idx + 3] = Math.round(Math.min(255, outA * 255));
      }
    }

    this.ctx.putImageData(imgData, minX, minY);
    this.hasInk = true;
  }

  dabEraser(cx, cy, radius) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    if (this.brushType === 'hard') {
      ctx.fillStyle = 'rgba(0,0,0,0.95)';
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const grad = ctx.createRadialGradient(cx, cy, radius * 0.2, cx, cy, radius);
      grad.addColorStop(0, 'rgba(0,0,0,0.88)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  samplePixel(wx, wy) {
    const p = this.worldToLocal(wx, wy);
    const ix = Math.round(p.x);
    const iy = Math.round(p.y);
    if (ix < 0 || ix >= this.size || iy < 0 || iy >= this.size) return null;
    const d = this.ctx.getImageData(ix, iy, 1, 1).data;
    if (d[3] < 20) return null;
    return rgbToHex(d[0] / 255, d[1] / 255, d[2] / 255);
  }
}
