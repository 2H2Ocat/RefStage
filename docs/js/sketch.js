// Free-space & over-painting Brush, Real Pixel Smudge Blend, Eraser, Undo/Redo, and Eyedropper
import { hexToRgb, rgbToHex } from './palette.js';

export class SketchEngine {
  constructor(canvasEl, onChanged) {
    this.canvas = canvasEl;
    this.ctx = canvasEl.getContext('2d', { willReadFrequently: true });
    this.size = 2048;
    this.originOffset = -1024;
    this.onChanged = onChanged;

    this.color = '#E66C4F';
    this.brushSize = 16;
    this.opacity = 0.85;
    this.smudgeStrength = 0.78;

    this.undoStack = [];
    this.redoStack = [];
    this.maxUndo = 12;
  }

  async loadFromDataURL(dataUrl) {
    this.undoStack = [];
    this.redoStack = [];
    this.ctx.clearRect(0, 0, this.size, this.size);
    if (!dataUrl) return;
    await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        this.ctx.drawImage(img, 0, 0, this.size, this.size);
        resolve();
      };
      img.onerror = () => resolve();
      img.src = dataUrl;
    });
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
    this.onChanged?.();
    return true;
  }

  redo() {
    if (!this.redoStack.length) return false;
    this.undoStack.push(this.ctx.getImageData(0, 0, this.size, this.size));
    const next = this.redoStack.pop();
    this.ctx.putImageData(next, 0, 0);
    this.onChanged?.();
    return true;
  }

  clearAll() {
    this.pushUndo();
    this.ctx.clearRect(0, 0, this.size, this.size);
    this.onChanged?.();
  }

  worldToLocal(wx, wy) {
    return { x: wx - this.originOffset, y: wy - this.originOffset };
  }

  drawSegment(w0, w1, tool, pressure = 0.85) {
    const p0 = this.worldToLocal(w0.x, w0.y);
    const p1 = this.worldToLocal(w1.x, w1.y);
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const dist = Math.hypot(dx, dy);

    const pf = Math.max(0.35, Math.min(1.35, pressure > 0 ? pressure : 0.85));
    const radius = Math.max(2, (this.brushSize * 0.5) * pf);
    const stepDist = Math.max(1.2, radius * 0.28);
    const steps = Math.max(1, Math.ceil(dist / stepDist));

    let prevX = p0.x;
    let prevY = p0.y;

    for (let i = 0; i <= steps; i++) {
      const t = steps === 0 ? 1 : i / steps;
      const cx = p0.x + dx * t;
      const cy = p0.y + dy * t;
      if (tool === 'brush') {
        this.dabBrush(cx, cy, radius, pf);
      } else if (tool === 'smudge') {
        this.dabSmudge(prevX, prevY, cx, cy, radius);
      } else if (tool === 'eraser') {
        this.dabEraser(cx, cy, radius * 1.2);
      }
      prevX = cx;
      prevY = cy;
    }
  }

  dabBrush(cx, cy, radius, pf) {
    const ctx = this.ctx;
    const { r, g, b } = hexToRgb(this.color);
    const r255 = Math.round(r * 255);
    const g255 = Math.round(g * 255);
    const b255 = Math.round(b * 255);
    const alpha = Math.min(1, Math.max(0.06, this.opacity * pf * 0.45));

    const grad = ctx.createRadialGradient(cx, cy, radius * 0.15, cx, cy, radius);
    grad.addColorStop(0, `rgba(${r255},${g255},${b255},${alpha})`);
    grad.addColorStop(1, `rgba(${r255},${g255},${b255},0)`);

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** Real pixel-level smudge blend: samples 5-point kernel at previous point and blends softly forward */
  dabSmudge(fromX, fromY, toX, toY, radius) {
    const sx = Math.round(fromX);
    const sy = Math.round(fromY);
    if (sx < 3 || sx >= this.size - 3 || sy < 3 || sy >= this.size - 3) return;

    const patch = this.ctx.getImageData(sx - 2, sy - 2, 5, 5).data;
    let rSum = 0, gSum = 0, bSum = 0, aSum = 0, cnt = 0;
    for (let i = 0; i < patch.length; i += 4) {
      const a = patch[i + 3] / 255;
      if (a > 0.02) {
        rSum += patch[i];
        gSum += patch[i + 1];
        bSum += patch[i + 2];
        aSum += a;
        cnt++;
      }
    }
    if (cnt === 0) return;

    const r = Math.round(rSum / cnt);
    const g = Math.round(gSum / cnt);
    const b = Math.round(bSum / cnt);
    const avgA = aSum / cnt;
    const blendAlpha = Math.min(0.85, Math.max(0.12, this.smudgeStrength * avgA * 0.52));

    const ctx = this.ctx;
    const grad = ctx.createRadialGradient(toX, toY, radius * 0.1, toX, toY, radius);
    grad.addColorStop(0, `rgba(${r},${g},${b},${blendAlpha})`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(toX, toY, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  dabEraser(cx, cy, radius) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    const grad = ctx.createRadialGradient(cx, cy, radius * 0.2, cx, cy, radius);
    grad.addColorStop(0, 'rgba(0,0,0,0.85)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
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
