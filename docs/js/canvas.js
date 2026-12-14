// Infinite Canvas (Pure Black + White Dot Grid), Card Rendering (Filters/Crop/Flip/Grid), Sticky Notes, Proportion Ruler & Protractor
import { rgbToHex, luminancePercent } from './palette.js';

export class InfiniteCanvasController {
  constructor(opts) {
    this.viewportEl = opts.viewportEl;
    this.dotGridCanvas = opts.dotGridCanvas;
    this.worldLayer = opts.worldLayer;
    this.imagesLayer = opts.imagesLayer;
    this.notesLayer = opts.notesLayer;
    this.drawCaptureLayer = opts.drawCaptureLayer;
    this.rulerSvg = opts.rulerSvg;
    this.rulerHud = opts.rulerHud;
    this.loupeEl = opts.loupeEl;
    this.emptyHintEl = opts.emptyHintEl;
    this.sketch = opts.sketch;

    this.getBoard = opts.getBoard;
    this.getToolMode = opts.getToolMode;
    this.getMultiSelect = opts.getMultiSelect;
    this.getSelectedIds = opts.getSelectedIds;
    this.onSelectionChange = opts.onSelectionChange;
    this.onBoardMutated = opts.onBoardMutated;
    this.onSketchEnded = opts.onSketchEnded;
    this.onColorPicked = opts.onColorPicked;
    this.onFocusItem = opts.onFocusItem;
    this.onEditLinked3D = opts.onEditLinked3D;
    this.onExternalFilesDropped = opts.onExternalFilesDropped;

    this.processedCache = new Map(); // cacheKey -> { dataUrl, imgEl }
    this.activePointers = new Map();
    this.pinchStart = null;
    this.panStart = null;
    this.isDrawing = false;
    this.lastDrawWorld = null;

    // Proportion Ruler State (screen space)
    this.rulerA = { x: 80, y: 170 };
    this.rulerB = { x: 80, y: 255 };
    this.rulerSegments = 8;
    this.draggingRulerHandle = null;

    this.bindViewportEvents();
    this.bindDrawEvents();
    this.bindRulerEvents();
    this.bindExternalDrop();

    window.addEventListener('resize', () => this.drawDotGrid());
  }

  clearFilterCache() {
    this.processedCache.clear();
  }

  screenToWorld(sx, sy) {
    const board = this.getBoard();
    if (!board) return { x: sx, y: sy };
    const rect = this.viewportEl.getBoundingClientRect();
    const localX = sx - rect.left;
    const localY = sy - rect.top;
    const { x, y, scale } = board.viewport;
    if (board.isGlobalFlipH) {
      const flippedX = rect.width - localX;
      return { x: (flippedX - x) / scale, y: (localY - y) / scale };
    }
    return { x: (localX - x) / scale, y: (localY - y) / scale };
  }

  updateViewportTransform() {
    const board = this.getBoard();
    if (!board) return;
    const { x, y, scale } = board.viewport;
    if (board.isGlobalFlipH) {
      const w = this.viewportEl.clientWidth || 360;
      this.worldLayer.style.transform = `translate(${w - x}px, ${y}px) scale(${-scale}, ${scale})`;
    } else {
      this.worldLayer.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    }
    this.drawDotGrid();
  }

  drawDotGrid() {
    const board = this.getBoard();
    const canvas = this.dotGridCanvas;
    const dpr = window.devicePixelRatio || 1;
    const w = this.viewportEl.clientWidth || window.innerWidth;
    const h = this.viewportEl.clientHeight || window.innerHeight;
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Pure black infinite canvas background
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    const vp = board ? board.viewport : { x: 0, y: 0, scale: 1 };
    const step = Math.max(18, 30 * vp.scale);
    const offX = ((vp.x % step) + step) % step;
    const offY = ((vp.y % step) + step) % step;

    // Crisp white dot grid
    ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
    for (let x = offX; x < w; x += step) {
      for (let y = offY; y < h; y += step) {
        ctx.fillRect(x - 1, y - 1, 2, 2);
      }
    }
  }

  /** Renders item with non-destructive crop, grayscale, posterize, and flip baked in (used for display AND Procreate drag) */
  async getProcessedImageDataURL(item, globalGray) {
    const effGray = Boolean(item.isGrayscale || globalGray);
    const crop = item.crop || { x: 0, y: 0, w: 1, h: 1 };
    const isFullCrop = crop.x < 0.001 && crop.y < 0.001 && crop.w > 0.999 && crop.h > 0.999;
    const key = `${item.id}_${item.src.length}_${effGray}_${item.posterize || 0}_${Boolean(item.flipH)}_${Boolean(item.flipV)}_${crop.x}_${crop.y}_${crop.w}_${crop.h}`;

    if (this.processedCache.has(key)) {
      return this.processedCache.get(key);
    }

    if (isFullCrop && !effGray && !(item.posterize >= 2) && !item.flipH && !item.flipV) {
      const entry = { dataUrl: item.src };
      this.processedCache.set(key, entry);
      return entry;
    }

    const img = await new Promise((res) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => res(null);
      i.src = item.src;
    });
    if (!img) return { dataUrl: item.src };

    const sx = Math.round(crop.x * img.naturalWidth);
    const sy = Math.round(crop.y * img.naturalHeight);
    const sw = Math.max(8, Math.round(crop.w * img.naturalWidth));
    const sh = Math.max(8, Math.round(crop.h * img.naturalHeight));

    const c = document.createElement('canvas');
    c.width = sw;
    c.height = sh;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.save();
    ctx.translate(sw * 0.5, sh * 0.5);
    ctx.scale(item.flipH ? -1 : 1, item.flipV ? -1 : 1);
    ctx.drawImage(img, sx, sy, sw, sh, -sw * 0.5, -sh * 0.5, sw, sh);
    ctx.restore();

    if (effGray || item.posterize >= 2) {
      const idata = ctx.getImageData(0, 0, sw, sh);
      const d = idata.data;
      const levels = item.posterize >= 2 ? item.posterize : 0;
      for (let i = 0; i < d.length; i += 4) {
        let r = d[i], g = d[i + 1], b = d[i + 2];
        if (effGray) {
          const y = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
          r = g = b = y;
        }
        if (levels >= 2) {
          const step = 255 / (levels - 1);
          r = Math.round(Math.round(r / step) * step);
          g = Math.round(Math.round(g / step) * step);
          b = Math.round(Math.round(b / step) * step);
        }
        d[i] = r; d[i + 1] = g; d[i + 2] = b;
      }
      ctx.putImageData(idata, 0, 0);
    }

    const entry = { dataUrl: c.toDataURL('image/png') };
    this.processedCache.set(key, entry);
    return entry;
  }

  renderAll() {
    const board = this.getBoard();
    if (!board) return;

    this.updateViewportTransform();
    this.emptyHintEl.classList.toggle('hidden', board.items.length > 0);

    // Annotations / Sketch Layer visibility
    const sketchEl = this.sketch.canvas;
    sketchEl.style.display = board.showAnnotations ? 'block' : 'none';
    this.notesLayer.style.display = board.showAnnotations ? 'block' : 'none';

    // Capture layer visibility for Drawing/Eyedropper
    const mode = this.getToolMode();
    const captureOn = mode === 'brush' || mode === 'smudge' || mode === 'eraser' || mode === 'eyedropper';
    this.drawCaptureLayer.classList.toggle('hidden', !captureOn);

    // Ruler overlay
    const rulerOn = mode === 'ruler';
    this.rulerSvg.classList.toggle('hidden', !rulerOn);
    this.rulerHud.classList.toggle('hidden', !rulerOn);
    if (rulerOn) this.renderRuler();

    // Render Reference Image Cards
    const selectedIds = this.getSelectedIds();
    this.imagesLayer.innerHTML = '';
    const sorted = [...board.items].sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));

    for (const item of sorted) {
      const isSelected = selectedIds.has(item.id);
      const card = document.createElement('div');
      card.className = 'canvas-card' + (isSelected ? ' selected' : '');
      card.dataset.id = item.id;
      card.style.left = (item.x - item.width * 0.5) + 'px';
      card.style.top = (item.y - item.height * 0.5) + 'px';
      card.style.width = item.width + 'px';
      card.style.height = item.height + 'px';
      card.style.transform = `rotate(${item.rotation || 0}deg)`;

      const img = document.createElement('img');
      img.className = 'card-img';
      img.alt = item.title || '레퍼런스';
      img.src = item.src;
      card.appendChild(img);

      // Apply async filtered/cropped rendering cleanly
      this.getProcessedImageDataURL(item, board.isGlobalGrayscale).then((res) => {
        if (img.isConnected && res.dataUrl !== img.src) {
          img.src = res.dataUrl;
        }
      });

      // Grid Overlay
      if (item.gridMode && item.gridMode !== 'none') {
        card.appendChild(this.createGridOverlaySvg(item.gridMode, item.gridDivisions || 4));
      }

      // Badges (Lock / Live 3D Re-edit)
      if (item.isLocked || item.linked3DScene) {
        const badges = document.createElement('div');
        badges.className = 'card-badges';
        if (item.isLocked) {
          const b = document.createElement('span');
          b.className = 'card-badge lock';
          b.textContent = '잠금';
          badges.appendChild(b);
        }
        if (item.linked3DScene) {
          const b = document.createElement('button');
          b.className = 'card-badge';
          b.textContent = item.linked3DScene.type === 'perspective' ? '3D 투시' : '3D 포즈';
          b.addEventListener('pointerdown', (e) => e.stopPropagation());
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            this.onEditLinked3D(item, item.linked3DScene);
          });
          badges.appendChild(b);
        }
        card.appendChild(badges);
      }

      // Resize Handle when selected & unlocked
      if (isSelected && mode === 'arrange' && !item.isLocked) {
        const handle = document.createElement('div');
        handle.className = 'resize-handle';
        this.bindResizeHandle(handle, item, card);
        card.appendChild(handle);
      }

      this.bindCardPointerEvents(card, item);
      this.imagesLayer.appendChild(card);
    }

    // Render Sticky Notes
    this.notesLayer.innerHTML = '';
    for (const note of board.notes || []) {
      this.notesLayer.appendChild(this.createStickyNoteElement(note));
    }
  }

  createGridOverlaySvg(mode, divisions) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'card-grid-overlay');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');

    const addLine = (x1, y1, x2, y2) => {
      const l = document.createElementNS(ns, 'line');
      l.setAttribute('x1', x1); l.setAttribute('y1', y1);
      l.setAttribute('x2', x2); l.setAttribute('y2', y2);
      l.setAttribute('stroke', 'rgba(34,211,238,0.75)');
      l.setAttribute('stroke-width', '0.6');
      svg.appendChild(l);
    };

    if (mode === 'square') {
      const n = Math.max(2, divisions);
      for (let i = 1; i < n; i++) {
        const p = (100 * i) / n;
        addLine(p, 0, p, 100);
        addLine(0, p, 100, p);
      }
    } else if (mode === 'thirds') {
      addLine(33.33, 0, 33.33, 100);
      addLine(66.66, 0, 66.66, 100);
      addLine(0, 33.33, 100, 33.33);
      addLine(0, 66.66, 100, 66.66);
    } else if (mode === 'perspective') {
      addLine(0, 0, 100, 100);
      addLine(100, 0, 0, 100);
      addLine(50, 0, 50, 100);
      addLine(0, 50, 100, 50);
    }
    return svg;
  }

  bindCardPointerEvents(cardEl, item) {
    let lastTapTime = 0;

    cardEl.addEventListener('pointerdown', (e) => {
      if (this.getToolMode() !== 'arrange') return;
      if (e.target.classList.contains('resize-handle') || e.target.classList.contains('card-badge')) return;
      e.stopPropagation();

      const now = Date.now();
      if (now - lastTapTime < 280) {
        lastTapTime = 0;
        this.onFocusItem(item);
        return;
      }
      lastTapTime = now;

      const board = this.getBoard();
      const selected = new Set(this.getSelectedIds());
      if (this.getMultiSelect()) {
        if (selected.has(item.id)) selected.delete(item.id);
        else selected.add(item.id);
      } else {
        selected.clear();
        selected.add(item.id);
        const maxZ = Math.max(0, ...board.items.map((it) => it.zIndex || 0));
        item.zIndex = maxZ + 1;
      }
      this.onSelectionChange(selected);

      if (item.isLocked) return;

      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const origX = item.x;
      const origY = item.y;
      const scale = board.viewport.scale || 1;
      const flipSign = board.isGlobalFlipH ? -1 : 1;
      let moved = false;

      cardEl.setPointerCapture(e.pointerId);
      const onMove = (ev) => {
        const dx = ((ev.clientX - startClientX) / scale) * flipSign;
        const dy = (ev.clientY - startClientY) / scale;
        if (Math.hypot(dx, dy) > 2) moved = true;
        item.x = origX + dx;
        item.y = origY + dy;
        cardEl.style.left = (item.x - item.width * 0.5) + 'px';
        cardEl.style.top = (item.y - item.height * 0.5) + 'px';
      };
      const onUp = () => {
        cardEl.removeEventListener('pointermove', onMove);
        cardEl.removeEventListener('pointerup', onUp);
        cardEl.removeEventListener('pointercancel', onUp);
        if (moved) this.onBoardMutated(false);
      };
      cardEl.addEventListener('pointermove', onMove);
      cardEl.addEventListener('pointerup', onUp);
      cardEl.addEventListener('pointercancel', onUp);
    });
  }

  bindResizeHandle(handleEl, item, cardEl) {
    handleEl.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const board = this.getBoard();
      const scale = board.viewport.scale || 1;
      const startX = e.clientX;
      const startW = item.width;
      const ratio = item.width / Math.max(1, item.height);

      handleEl.setPointerCapture(e.pointerId);
      const onMove = (ev) => {
        const dx = (ev.clientX - startX) / scale;
        const newW = Math.max(70, Math.min(900, startW + dx));
        item.width = newW;
        item.height = newW / Math.max(0.2, ratio);
        cardEl.style.width = item.width + 'px';
        cardEl.style.height = item.height + 'px';
        cardEl.style.left = (item.x - item.width * 0.5) + 'px';
        cardEl.style.top = (item.y - item.height * 0.5) + 'px';
      };
      const onUp = () => {
        handleEl.removeEventListener('pointermove', onMove);
        handleEl.removeEventListener('pointerup', onUp);
        handleEl.removeEventListener('pointercancel', onUp);
        this.onBoardMutated(false);
      };
      handleEl.addEventListener('pointermove', onMove);
      handleEl.addEventListener('pointerup', onUp);
      handleEl.addEventListener('pointercancel', onUp);
    });
  }

  createStickyNoteElement(note) {
    const el = document.createElement('div');
    el.className = 'sticky-note';
    el.style.left = (note.x - 78) + 'px';
    el.style.top = (note.y - 40) + 'px';

    const head = document.createElement('div');
    head.className = 'sticky-note-head';
    head.innerHTML = '<span>메모</span>';
    const delBtn = document.createElement('button');
    delBtn.className = 'sticky-note-del';
    delBtn.textContent = 'x';
    delBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const board = this.getBoard();
      board.notes = board.notes.filter((n) => n.id !== note.id);
      this.onBoardMutated(true);
    });
    head.appendChild(delBtn);

    const ta = document.createElement('textarea');
    ta.value = note.text || '';
    ta.placeholder = '메모 입력...';
    ta.addEventListener('pointerdown', (e) => e.stopPropagation());
    ta.addEventListener('input', () => {
      note.text = ta.value;
      this.onBoardMutated(false);
    });

    head.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const board = this.getBoard();
      const scale = board.viewport.scale || 1;
      const sx = e.clientX, sy = e.clientY;
      const ox = note.x, oy = note.y;
      head.setPointerCapture(e.pointerId);
      const onMove = (ev) => {
        note.x = ox + (ev.clientX - sx) / scale;
        note.y = oy + (ev.clientY - sy) / scale;
        el.style.left = (note.x - 78) + 'px';
        el.style.top = (note.y - 40) + 'px';
      };
      const onUp = () => {
        head.removeEventListener('pointermove', onMove);
        head.removeEventListener('pointerup', onUp);
        this.onBoardMutated(false);
      };
      head.addEventListener('pointermove', onMove);
      head.addEventListener('pointerup', onUp);
    });

    el.appendChild(head);
    el.appendChild(ta);
    return el;
  }

  // --- Infinite Canvas Pan & Pinch Zoom ---

  bindViewportEvents() {
    const vpEl = this.viewportEl;

    vpEl.addEventListener('pointerdown', (e) => {
      if (this.getToolMode() !== 'arrange') return;
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      vpEl.setPointerCapture(e.pointerId);

      const board = this.getBoard();
      if (!board) return;

      if (this.activePointers.size === 1) {
        this.panStart = {
          px: e.clientX,
          py: e.clientY,
          vx: board.viewport.x,
          vy: board.viewport.y,
          moved: false
        };
      } else if (this.activePointers.size === 2) {
        const pts = [...this.activePointers.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) * 0.5;
        const midY = (pts[0].y + pts[1].y) * 0.5;
        this.pinchStart = {
          dist: Math.max(10, dist),
          midX,
          midY,
          scale: board.viewport.scale,
          vx: board.viewport.x,
          vy: board.viewport.y
        };
        this.panStart = null;
      }
    });

    vpEl.addEventListener('pointermove', (e) => {
      if (!this.activePointers.has(e.pointerId)) return;
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const board = this.getBoard();
      if (!board) return;

      if (this.activePointers.size === 2 && this.pinchStart) {
        const pts = [...this.activePointers.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) * 0.5;
        const midY = (pts[0].y + pts[1].y) * 0.5;
        const nextScale = Math.max(0.2, Math.min(4.0, this.pinchStart.scale * (dist / this.pinchStart.dist)));
        const factor = nextScale / this.pinchStart.scale;
        board.viewport.scale = nextScale;
        board.viewport.x = midX - (this.pinchStart.midX - this.pinchStart.vx) * factor;
        board.viewport.y = midY - (this.pinchStart.midY - this.pinchStart.vy) * factor;
        this.updateViewportTransform();
      } else if (this.activePointers.size === 1 && this.panStart) {
        const dx = e.clientX - this.panStart.px;
        const dy = e.clientY - this.panStart.py;
        if (Math.hypot(dx, dy) > 4) this.panStart.moved = true;
        board.viewport.x = this.panStart.vx + dx;
        board.viewport.y = this.panStart.vy + dy;
        this.updateViewportTransform();
      }
    });

    const endPtr = (e) => {
      if (!this.activePointers.has(e.pointerId)) return;
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size === 0) {
        if (this.panStart && !this.panStart.moved && !this.getMultiSelect()) {
          this.onSelectionChange(new Set());
        } else if (this.panStart?.moved || this.pinchStart) {
          this.onBoardMutated(false);
        }
        this.panStart = null;
        this.pinchStart = null;
      }
    };
    vpEl.addEventListener('pointerup', endPtr);
    vpEl.addEventListener('pointercancel', endPtr);

    // Desktop trackpad / mouse wheel zoom support
    vpEl.addEventListener('wheel', (e) => {
      e.preventDefault();
      const board = this.getBoard();
      if (!board) return;
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      const next = Math.max(0.2, Math.min(4.0, board.viewport.scale * factor));
      const ratio = next / board.viewport.scale;
      board.viewport.scale = next;
      board.viewport.x = e.clientX - (e.clientX - board.viewport.x) * ratio;
      board.viewport.y = e.clientY - (e.clientY - board.viewport.y) * ratio;
      this.updateViewportTransform();
      this.onBoardMutated(false);
    }, { passive: false });
  }

  // --- Brush / Smudge / Eraser / Eyedropper Events ---

  bindDrawEvents() {
    const layer = this.drawCaptureLayer;

    layer.addEventListener('pointerdown', async (e) => {
      const mode = this.getToolMode();
      layer.setPointerCapture(e.pointerId);
      const wpt = this.screenToWorld(e.clientX, e.clientY);

      if (mode === 'eyedropper') {
        await this.sampleAndShowLoupe(e.clientX, e.clientY, wpt);
        return;
      }

      if (mode === 'brush' || mode === 'smudge' || mode === 'eraser') {
        this.isDrawing = true;
        this.sketch.pushUndo();
        this.lastDrawWorld = wpt;
        this.sketch.drawSegment(wpt, wpt, mode, e.pressure || 0.85);
      }
    });

    layer.addEventListener('pointermove', async (e) => {
      const mode = this.getToolMode();
      const wpt = this.screenToWorld(e.clientX, e.clientY);

      if (mode === 'eyedropper' && e.buttons > 0) {
        await this.sampleAndShowLoupe(e.clientX, e.clientY, wpt);
        return;
      }

      if (this.isDrawing && this.lastDrawWorld) {
        this.sketch.drawSegment(this.lastDrawWorld, wpt, mode, e.pressure || 0.85);
        this.lastDrawWorld = wpt;
      }
    });

    const endDraw = () => {
      const mode = this.getToolMode();
      if (mode === 'eyedropper') {
        this.loupeEl.classList.add('hidden');
        return;
      }
      if (this.isDrawing) {
        this.isDrawing = false;
        this.lastDrawWorld = null;
        this.onSketchEnded();
      }
    };
    layer.addEventListener('pointerup', endDraw);
    layer.addEventListener('pointercancel', endDraw);
  }

  async sampleAndShowLoupe(sx, sy, wpt) {
    const hex = await this.sampleCanvasColor(wpt);
    const lum = luminancePercent(hex);
    this.loupeEl.classList.remove('hidden');
    this.loupeEl.style.left = Math.max(54, Math.min(window.innerWidth - 54, sx)) + 'px';
    this.loupeEl.style.top = Math.max(78, sy) + 'px';
    document.getElementById('loupe-circle').style.background = hex;
    document.getElementById('loupe-text').textContent = `${hex} · ${lum}%`;
    this.onColorPicked(hex);
  }

  async sampleCanvasColor(wpt) {
    const board = this.getBoard();
    if (board?.showAnnotations) {
      const sketchColor = this.sketch.samplePixel(wpt.x, wpt.y);
      if (sketchColor) return sketchColor;
    }

    if (board) {
      const sorted = [...board.items].sort((a, b) => (b.zIndex || 0) - (a.zIndex || 0));
      for (const item of sorted) {
        const lx = wpt.x - item.x;
        const ly = wpt.y - item.y;
        const rad = -(item.rotation || 0) * Math.PI / 180;
        const rx = lx * Math.cos(rad) - ly * Math.sin(rad);
        const ry = lx * Math.sin(rad) + ly * Math.cos(rad);
        const hw = item.width * 0.5;
        const hh = item.height * 0.5;
        if (Math.abs(rx) <= hw && Math.abs(ry) <= hh) {
          const u = (rx + hw) / Math.max(1, item.width);
          const v = (ry + hh) / Math.max(1, item.height);
          const processed = await this.getProcessedImageDataURL(item, board.isGlobalGrayscale);
          const picked = await this.sampleFromDataURL(processed.dataUrl, u, v);
          if (picked) return picked;
        }
      }
    }
    return '#000000';
  }

  sampleFromDataURL(dataUrl, u, v) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = 1;
        c.height = 1;
        const ctx = c.getContext('2d');
        const sx = Math.min(img.naturalWidth - 1, Math.max(0, Math.floor(u * img.naturalWidth)));
        const sy = Math.min(img.naturalHeight - 1, Math.max(0, Math.floor(v * img.naturalHeight)));
        ctx.drawImage(img, sx, sy, 1, 1, 0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        resolve(rgbToHex(d[0] / 255, d[1] / 255, d[2] / 255));
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }

  // --- Proportion Ruler & Protractor Overlay ---

  bindRulerEvents() {
    const svg = this.rulerSvg;
    svg.addEventListener('pointerdown', (e) => {
      const r = svg.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      const dA = Math.hypot(x - this.rulerA.x, y - this.rulerA.y);
      const dB = Math.hypot(x - this.rulerB.x, y - this.rulerB.y);
      if (dA < 32) this.draggingRulerHandle = 'A';
      else if (dB < 32) this.draggingRulerHandle = 'B';
      else this.draggingRulerHandle = null;
      if (this.draggingRulerHandle) svg.setPointerCapture(e.pointerId);
    });

    svg.addEventListener('pointermove', (e) => {
      if (!this.draggingRulerHandle) return;
      const r = svg.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      if (this.draggingRulerHandle === 'A') this.rulerA = { x, y };
      else this.rulerB = { x, y };
      this.renderRuler();
    });

    const endRuler = () => { this.draggingRulerHandle = null; };
    svg.addEventListener('pointerup', endRuler);
    svg.addEventListener('pointercancel', endRuler);

    document.getElementById('ruler-seg-minus').onclick = () => {
      this.rulerSegments = Math.max(2, this.rulerSegments - 1);
      this.renderRuler();
    };
    document.getElementById('ruler-seg-plus').onclick = () => {
      this.rulerSegments = Math.min(10, this.rulerSegments + 1);
      this.renderRuler();
    };
  }

  renderRuler() {
    const svg = this.rulerSvg;
    const ns = 'http://www.w3.org/2000/svg';
    svg.innerHTML = '';

    const a = this.rulerA;
    const b = this.rulerB;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / dist;
    const ny = dx / dist;
    const deg = (Math.atan2(dy, dx) * 180) / Math.PI;

    document.getElementById('ruler-readout').textContent = `각도 ${deg.toFixed(1)}° | 1기준 ${Math.round(dist)}px`;
    document.getElementById('ruler-seg-count').textContent = String(this.rulerSegments);

    const line = (x1, y1, x2, y2, stroke, width, dash = '') => {
      const el = document.createElementNS(ns, 'line');
      el.setAttribute('x1', x1); el.setAttribute('y1', y1);
      el.setAttribute('x2', x2); el.setAttribute('y2', y2);
      el.setAttribute('stroke', stroke);
      el.setAttribute('stroke-width', width);
      if (dash) el.setAttribute('stroke-dasharray', dash);
      svg.appendChild(el);
    };

    // Extended proportion line
    line(a.x, a.y, a.x + dx * this.rulerSegments, a.y + dy * this.rulerSegments, 'rgba(250,204,21,0.85)', '1.5', '5,4');
    // Unit segment
    line(a.x, a.y, b.x, b.y, '#f97316', '2.6');

    for (let i = 0; i <= this.rulerSegments; i++) {
      const px = a.x + dx * i;
      const py = a.y + dy * i;
      const len = i <= 1 ? 14 : 9;
      line(px - nx * len, py - ny * len, px + nx * len, py + ny * len, i <= 1 ? '#f97316' : '#facc15', '1.6');
    }

    const handle = (pt, label, fill) => {
      const g = document.createElementNS(ns, 'g');
      const c = document.createElementNS(ns, 'circle');
      c.setAttribute('cx', pt.x); c.setAttribute('cy', pt.y); c.setAttribute('r', '13');
      c.setAttribute('fill', fill);
      const t = document.createElementNS(ns, 'text');
      t.setAttribute('x', pt.x); t.setAttribute('y', pt.y + 4);
      t.setAttribute('text-anchor', 'middle');
      t.setAttribute('font-size', '11');
      t.setAttribute('font-weight', '700');
      t.setAttribute('fill', '#000');
      t.textContent = label;
      g.appendChild(c); g.appendChild(t);
      svg.appendChild(g);
    };
    handle(a, '0', '#f97316');
    handle(b, '1', '#facc15');
  }

  // --- External Drag & Drop Receiver (Safari / Photos / Files -> Canvas) ---

  bindExternalDrop() {
    const vp = this.viewportEl;
    vp.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    });
    vp.addEventListener('drop', (e) => {
      e.preventDefault();
      const files = [...(e.dataTransfer?.files || [])].filter((f) => f.type.startsWith('image/'));
      if (files.length) {
        const wpt = this.screenToWorld(e.clientX, e.clientY);
        this.onExternalFilesDropped(files, wpt);
      }
    });
  }
}
