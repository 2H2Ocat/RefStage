// Infinite Canvas (Pure Black + White Dot Grid), Smooth Non-Destructive Drag, Z-Index & Lock, Sheet Auto-Lift, and Measurement Suite (Ruler / Proportion / Protractor)
import { rgbToHex, luminancePercent } from './palette.js';

export class InfiniteCanvasController {
  constructor(opts) {
    this.viewportEl = opts.viewportEl;
    this.dotGridCanvas = opts.dotGridCanvas;
    this.worldLayer = opts.worldLayer;
    this.imagesLayer = opts.imagesLayer;
    this.notesLayer = opts.notesLayer;
    this.drawCaptureLayer = opts.drawCaptureLayer;
    this.measureSvg = opts.measureSvg;
    this.measureHud = opts.measureHud;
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

    this.processedCache = new Map();
    this.activePointers = new Map();
    this.pinchStart = null;
    this.isPinchZooming = false;
    this.panStart = null;
    this.isDrawing = false;
    this.drewDuringCurrentPointer = false;
    this.lastDrawWorld = null;
    this.activeCardDragCleanup = null;

    // Temporary vertical lift offset so bottom editing sheets don't cover the selected image
    this.sheetLiftX = 0;
    this.sheetLiftY = 0;

    // Multi-Instance Measurement Tool Suite (Multiple Rulers, Proportions, Protractors simultaneously)
    this.measurePalette = ['#38bdf8', '#fb923c', '#4ade80', '#f472b6', '#facc15', '#a78bfa'];
    this.measureSeq = 0;
    this.measureTools = [];
    this.selectedMeasureId = null;
    this.keepMeasureOverlay = false;
    this.draggingMeasure = null;
    this.addMeasureTool('ruler', false);

    this.bindViewportEvents();
    this.bindDrawEvents();
    this.bindMeasureEvents();
    this.bindExternalDrop();

    window.addEventListener('resize', () => this.drawDotGrid());
  }

  clearFilterCache() {
    this.processedCache.clear();
  }

  /** Smoothly lift canvas when bottom sheet opens so the selected item sits right in the visible upper area */
  liftCanvasForItem(item, sheetHeightRatio = 0.54) {
    const board = this.getBoard();
    if (!board || !item) return;
    const vh = this.viewportEl.clientHeight || window.innerHeight;
    const vw = this.viewportEl.clientWidth || window.innerWidth;
    const topBarH = 82;
    const visibleHeight = vh * (1 - sheetHeightRatio) - topBarH;
    const targetScreenY = topBarH + Math.max(60, visibleHeight * 0.5);
    const targetScreenX = vw * 0.5;

    const { x, y, scale } = board.viewport;
    const curScreenY = item.y * scale + y;
    const curScreenX = board.isGlobalFlipH ? (vw - (item.x * scale + x)) : (item.x * scale + x);

    this.sheetLiftY = targetScreenY - curScreenY;
    this.sheetLiftX = (targetScreenX - curScreenX) * (board.isGlobalFlipH ? -1 : 1);

    this.worldLayer.classList.add('smooth-lift');
    this.updateViewportTransform();
    setTimeout(() => this.worldLayer.classList.remove('smooth-lift'), 320);
  }

  restoreCanvasLift() {
    if (this.sheetLiftX === 0 && this.sheetLiftY === 0) return;
    this.sheetLiftX = 0;
    this.sheetLiftY = 0;
    this.worldLayer.classList.add('smooth-lift');
    this.updateViewportTransform();
    setTimeout(() => this.worldLayer.classList.remove('smooth-lift'), 320);
  }

  screenToWorld(sx, sy) {
    const board = this.getBoard();
    if (!board) return { x: sx, y: sy };
    const rect = this.viewportEl.getBoundingClientRect();
    const localX = sx - rect.left;
    const localY = sy - rect.top;
    const effX = board.viewport.x + this.sheetLiftX;
    const effY = board.viewport.y + this.sheetLiftY;
    const scale = board.viewport.scale;
    if (board.isGlobalFlipH) {
      const flippedX = rect.width - localX;
      return { x: (flippedX - effX) / scale, y: (localY - effY) / scale };
    }
    return { x: (localX - effX) / scale, y: (localY - effY) / scale };
  }

  updateViewportTransform() {
    const board = this.getBoard();
    if (!board) return;
    const effX = board.viewport.x + this.sheetLiftX;
    const effY = board.viewport.y + this.sheetLiftY;
    const scale = board.viewport.scale;
    if (board.isGlobalFlipH) {
      const w = this.viewportEl.clientWidth || 360;
      this.worldLayer.style.transform = `translate(${w - effX}px, ${effY}px) scale(${-scale}, ${scale})`;
    } else {
      this.worldLayer.style.transform = `translate(${effX}px, ${effY}px) scale(${scale})`;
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
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    const vp = board ? board.viewport : { x: 0, y: 0, scale: 1 };
    const step = Math.max(18, 30 * vp.scale);
    const offX = (((vp.x + this.sheetLiftX) % step) + step) % step;
    const offY = (((vp.y + this.sheetLiftY) % step) + step) % step;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
    for (let x = offX; x < w; x += step) {
      for (let y = offY; y < h; y += step) {
        ctx.fillRect(x - 1, y - 1, 2, 2);
      }
    }
  }

  updateEmptyHint() {
    const board = this.getBoard();
    const mode = this.getToolMode();
    const hasAnything = Boolean(
      board && (
        board.items.length > 0 ||
        (board.notes && board.notes.length > 0) ||
        this.sketch.hasInk ||
        mode !== 'arrange'
      )
    );
    this.emptyHintEl.classList.toggle('hidden', hasAnything);
  }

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

  /** Lightweight DOM selection/zIndex sync WITHOUT destroying active dragged card DOM nodes! */
  syncCardSelectionDOM() {
    const board = this.getBoard();
    if (!board) return;
    const selectedIds = this.getSelectedIds();
    const selectedArr = [...selectedIds];
    const mode = this.getToolMode();
    const multi = this.getMultiSelect();

    for (const cardEl of this.imagesLayer.querySelectorAll('.canvas-card')) {
      const id = cardEl.dataset.id;
      const item = board.items.find((it) => it.id === id);
      if (!item) continue;

      const isSelected = selectedIds.has(id);
      cardEl.classList.toggle('selected', isSelected);
      cardEl.classList.toggle('locked-card', Boolean(item.isLocked));
      cardEl.style.zIndex = String(Math.min(190000, Math.max(1, Math.round(item.zIndex || 1))));

      // Multi-select order badge
      let orderBadge = cardEl.querySelector('.card-select-order');
      if (multi && isSelected) {
        if (!orderBadge) {
          orderBadge = document.createElement('span');
          orderBadge.className = 'card-select-order';
          cardEl.appendChild(orderBadge);
        }
        orderBadge.textContent = String(selectedArr.indexOf(id) + 1);
      } else if (orderBadge) {
        orderBadge.remove();
      }

      // Resize handle
      let handle = cardEl.querySelector('.resize-handle');
      if (isSelected && mode === 'arrange' && !item.isLocked && !multi) {
        if (!handle) {
          handle = document.createElement('div');
          handle.className = 'resize-handle';
          this.bindResizeHandle(handle, item, cardEl);
          cardEl.appendChild(handle);
        }
      } else if (handle) {
        handle.remove();
      }

      // Draggable Vanishing Point Handles (VP1 / VP2) when perspective grid is active on selected card
      cardEl.querySelectorAll('.vp-handle').forEach((el) => el.remove());
      if (isSelected && item.gridMode === 'perspective' && !multi) {
        this.attachVanishingPointHandles(cardEl, item);
      }
    }
  }

  renderAll() {
    const board = this.getBoard();
    if (!board) return;

    this.updateViewportTransform();
    this.updateEmptyHint();

    const sketchEl = this.sketch.canvas;
    sketchEl.style.display = board.showAnnotations ? 'block' : 'none';
    this.notesLayer.style.display = board.showAnnotations ? 'block' : 'none';

    const mode = this.getToolMode();
    const captureOn = mode === 'brush' || mode === 'smudge' || mode === 'eraser' || mode === 'eyedropper';
    this.drawCaptureLayer.classList.toggle('hidden', !captureOn);

    const measureOn = mode === 'measure';
    const showMeasureSvg = measureOn || (this.keepMeasureOverlay && this.measureTools.length > 0);
    this.measureSvg.classList.toggle('hidden', !showMeasureSvg);
    this.measureSvg.classList.toggle('passthrough', !measureOn && this.keepMeasureOverlay);
    this.measureHud.classList.toggle('hidden', !measureOn);
    if (showMeasureSvg) this.renderMeasureTool();

    this.imagesLayer.innerHTML = '';
    const sorted = [...board.items].sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));

    for (const item of sorted) {
      const card = document.createElement('div');
      card.className = 'canvas-card';
      card.dataset.id = item.id;
      card.style.left = (item.x - item.width * 0.5) + 'px';
      card.style.top = (item.y - item.height * 0.5) + 'px';
      card.style.width = item.width + 'px';
      card.style.height = item.height + 'px';
      card.style.transform = `rotate(${item.rotation || 0}deg)`;
      card.style.zIndex = String(Math.min(190000, Math.max(1, Math.round(item.zIndex || 1))));

      const img = document.createElement('img');
      img.className = 'card-img';
      img.alt = item.title || '레퍼런스';
      img.src = item.src;
      card.appendChild(img);

      this.getProcessedImageDataURL(item, board.isGlobalGrayscale).then((res) => {
        if (img.isConnected && res.dataUrl !== img.src) {
          img.src = res.dataUrl;
        }
      });

      if (item.gridMode && item.gridMode !== 'none' && item.gridMode !== 'thirds') {
        card.appendChild(this.createGridOverlaySvg(item));
      }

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

      this.bindCardPointerEvents(card, item);
      this.imagesLayer.appendChild(card);
    }

    this.syncCardSelectionDOM();

    this.notesLayer.innerHTML = '';
    for (const note of board.notes || []) {
      this.notesLayer.appendChild(this.createStickyNoteElement(note));
    }
  }

  createGridOverlaySvg(item) {
    const mode = item.gridMode;
    const divisions = item.gridDivisions || 4;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'card-grid-overlay');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');

    const addLine = (parent, x1, y1, x2, y2, stroke = 'rgba(34,211,238,0.75)', width = '0.6', dash = '') => {
      const l = document.createElementNS(ns, 'line');
      l.setAttribute('x1', x1); l.setAttribute('y1', y1);
      l.setAttribute('x2', x2); l.setAttribute('y2', y2);
      l.setAttribute('stroke', stroke);
      l.setAttribute('stroke-width', width);
      if (dash) l.setAttribute('stroke-dasharray', dash);
      parent.appendChild(l);
    };

    if (mode === 'square') {
      const n = Math.max(2, divisions);
      for (let i = 1; i < n; i++) {
        const p = (100 * i) / n;
        addLine(svg, p, 0, p, 100);
        addLine(svg, 0, p, 100, p);
      }
    } else if (mode === 'perspective') {
      const clipId = `vpclip_${item.id.replace(/[^a-zA-Z0-9]/g, '')}`;
      const defs = document.createElementNS(ns, 'defs');
      const cp = document.createElementNS(ns, 'clipPath');
      cp.setAttribute('id', clipId);
      const rect = document.createElementNS(ns, 'rect');
      rect.setAttribute('x', '0'); rect.setAttribute('y', '0');
      rect.setAttribute('width', '100'); rect.setAttribute('height', '100');
      cp.appendChild(rect);
      defs.appendChild(cp);
      svg.appendChild(defs);

      const g = document.createElementNS(ns, 'g');
      g.setAttribute('clip-path', `url(#${clipId})`);
      svg.appendChild(g);

      const vp1 = item.vp1 || { x: 0.5, y: 0.5 };
      const vp2 = item.vp2 || { x: 1.25, y: 0.5 };
      const rays = Math.max(8, Math.min(36, item.vpRayCount || 16));
      const x1 = vp1.x * 100;
      const y1 = vp1.y * 100;

      // Horizon Line (Eye Level)
      if (item.useVP2) {
        const x2 = vp2.x * 100;
        const y2 = vp2.y * 100;
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len = Math.max(0.01, Math.hypot(dx, dy));
        const ux = dx / len;
        const uy = dy / len;
        addLine(g, x1 - ux * 400, y1 - uy * 400, x1 + ux * 400, y1 + uy * 400, 'rgba(250,204,21,0.9)', '0.85', '2.5,2');
      } else {
        addLine(g, -200, y1, 300, y1, 'rgba(250,204,21,0.9)', '0.85', '2.5,2');
      }

      // VP1 radial perspective rays
      for (let i = 0; i < rays; i++) {
        const ang = (i / rays) * Math.PI * 2;
        addLine(g, x1, y1, x1 + Math.cos(ang) * 400, y1 + Math.sin(ang) * 400, 'rgba(251,146,60,0.72)', '0.55');
      }

      // Optional VP2 radial perspective rays (2-point perspective)
      if (item.useVP2) {
        const x2 = vp2.x * 100;
        const y2 = vp2.y * 100;
        for (let i = 0; i < rays; i++) {
          const ang = (i / rays) * Math.PI * 2;
          addLine(g, x2, y2, x2 + Math.cos(ang) * 400, y2 + Math.sin(ang) * 400, 'rgba(56,189,248,0.68)', '0.55');
        }
      }
    }
    return svg;
  }

  attachVanishingPointHandles(cardEl, item) {
    if (!item.vp1) item.vp1 = { x: 0.5, y: 0.5 };
    if (!item.vp2) item.vp2 = { x: 1.25, y: 0.5 };

    const makeHandle = (key, label, color) => {
      const h = document.createElement('div');
      h.className = 'vp-handle';
      h.textContent = label;
      h.style.background = color;
      h.style.left = (item[key].x * 100) + '%';
      h.style.top = (item[key].y * 100) + '%';

      h.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        const pointerId = e.pointerId;
        const board = this.getBoard();
        const scale = board?.viewport?.scale || 1;
        const flipSign = board?.isGlobalFlipH ? -1 : 1;
        const startX = e.clientX;
        const startY = e.clientY;
        const origX = item[key].x;
        const origY = item[key].y;

        const onMove = (ev) => {
          if (ev.pointerId !== pointerId || this.isPinchZooming) return;
          const dx = (((ev.clientX - startX) / scale) * flipSign) / Math.max(20, item.width);
          const dy = ((ev.clientY - startY) / scale) / Math.max(20, item.height);
          item[key].x = Math.max(-0.8, Math.min(1.8, origX + dx));
          item[key].y = Math.max(-0.8, Math.min(1.8, origY + dy));
          h.style.left = (item[key].x * 100) + '%';
          h.style.top = (item[key].y * 100) + '%';

          // Live update SVG perspective rays
          const oldSvg = cardEl.querySelector('.card-grid-overlay');
          const newSvg = this.createGridOverlaySvg(item);
          if (oldSvg) oldSvg.replaceWith(newSvg);
          else cardEl.appendChild(newSvg);
        };

        const onUp = (ev) => {
          if (ev.pointerId !== pointerId) return;
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
          this.onBoardMutated(false);
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
      });

      cardEl.appendChild(h);
    };

    makeHandle('vp1', 'VP1', '#fb923c');
    if (item.useVP2) {
      makeHandle('vp2', 'VP2', '#38bdf8');
    }
  }

  bindCardPointerEvents(cardEl, item) {
    let lastTapTime = 0;

    cardEl.addEventListener('pointerdown', (e) => {
      if (this.getToolMode() !== 'arrange') return;
      if (this.isPinchZooming || this.activePointers.size >= 2) return;
      if (e.target.classList.contains('resize-handle') || e.target.classList.contains('card-badge') || e.target.classList.contains('vp-handle')) return;
      e.stopPropagation();

      const now = Date.now();
      if (now - lastTapTime < 280) {
        lastTapTime = 0;
        this.onFocusItem(item);
        return;
      }
      lastTapTime = now;

      const board = this.getBoard();
      if (!board) return;

      const selected = new Set(this.getSelectedIds());
      if (this.getMultiSelect()) {
        if (selected.has(item.id)) selected.delete(item.id);
        else selected.add(item.id);
      } else {
        selected.clear();
        selected.add(item.id);
        // Bring last touched item to front UNLESS it is locked!
        if (!item.isLocked) {
          const maxZ = Math.max(1, ...board.items.map((it) => it.zIndex || 1));
          item.zIndex = maxZ + 1;
        }
      }

      // IMPORTANT: Update selection WITHOUT destroying cardEl so pointer drag stays 100% alive!
      this.onSelectionChange(selected, /* skipFullRender */ true);
      this.syncCardSelectionDOM();

      // Locked items cannot be dragged!
      if (item.isLocked || this.getMultiSelect()) return;

      const pointerId = e.pointerId;
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const origX = item.x;
      const origY = item.y;
      const scale = board.viewport.scale || 1;
      const flipSign = board.isGlobalFlipH ? -1 : 1;

      const onMove = (ev) => {
        if (ev.pointerId !== pointerId || this.isPinchZooming) return;
        const dx = ((ev.clientX - startClientX) / scale) * flipSign;
        const dy = (ev.clientY - startClientY) / scale;
        item.x = origX + dx;
        item.y = origY + dy;
        cardEl.style.left = (item.x - item.width * 0.5) + 'px';
        cardEl.style.top = (item.y - item.height * 0.5) + 'px';
      };

      const finishDrag = (revert = false) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        this.activeCardDragCleanup = null;
        if (revert) {
          item.x = origX;
          item.y = origY;
          cardEl.style.left = (item.x - item.width * 0.5) + 'px';
          cardEl.style.top = (item.y - item.height * 0.5) + 'px';
        } else {
          this.onBoardMutated(false);
        }
      };

      const onUp = (ev) => {
        if (ev.pointerId !== pointerId) return;
        finishDrag(false);
      };

      this.activeCardDragCleanup = () => finishDrag(true);
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
  }

  bindResizeHandle(handleEl, item, cardEl) {
    handleEl.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (item.isLocked) return;
      const pointerId = e.pointerId;
      const board = this.getBoard();
      const scale = board.viewport.scale || 1;
      const startX = e.clientX;
      const startW = item.width;
      const ratio = item.width / Math.max(1, item.height);

      try { handleEl.setPointerCapture(pointerId); } catch {}

      const onMove = (ev) => {
        if (ev.pointerId !== pointerId) return;
        const dx = (ev.clientX - startX) / scale;
        const newW = Math.max(60, Math.min(1100, startW + dx));
        item.width = newW;
        item.height = newW / Math.max(0.15, ratio);
        cardEl.style.width = item.width + 'px';
        cardEl.style.height = item.height + 'px';
        cardEl.style.left = (item.x - item.width * 0.5) + 'px';
        cardEl.style.top = (item.y - item.height * 0.5) + 'px';
      };
      const onUp = (ev) => {
        if (ev.pointerId !== pointerId) return;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        this.onBoardMutated(false);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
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
      const pointerId = e.pointerId;
      const board = this.getBoard();
      const scale = board.viewport.scale || 1;
      const sx = e.clientX, sy = e.clientY;
      const ox = note.x, oy = note.y;
      try { head.setPointerCapture(pointerId); } catch {}
      const onMove = (ev) => {
        if (ev.pointerId !== pointerId) return;
        note.x = ox + (ev.clientX - sx) / scale;
        note.y = oy + (ev.clientY - sy) / scale;
        el.style.left = (note.x - 78) + 'px';
        el.style.top = (note.y - 40) + 'px';
      };
      const onUp = (ev) => {
        if (ev.pointerId !== pointerId) return;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        this.onBoardMutated(false);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    el.appendChild(head);
    el.appendChild(ta);
    return el;
  }

  // --- Global Priority 2-Finger Pinch Zoom / Pan (Overrides Brush, Cards, Smudge, Eyedropper, Everything!) ---

  bindViewportEvents() {
    const vpEl = this.viewportEl;

    // 1. Capture-phase tracker sees ALL pointers even over images, brush layer, or ruler!
    vpEl.addEventListener('pointerdown', (e) => {
      if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'BUTTON') return;
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      const board = this.getBoard();
      if (!board) return;

      // 2+ fingers -> IMMEDIATELY prioritize Pinch Zoom & 2-finger Pan!
      if (this.activePointers.size >= 2) {
        this.isPinchZooming = true;
        this.panStart = null;

        // Cancel any accidental 1-finger stroke that started a split-second before 2nd finger landed
        if (this.isDrawing) {
          this.isDrawing = false;
          this.lastDrawWorld = null;
          if (this.drewDuringCurrentPointer) {
            this.sketch.undo();
            this.drewDuringCurrentPointer = false;
          }
        }
        // Cancel any accidental 1-finger card drag & restore card position
        if (this.activeCardDragCleanup) {
          this.activeCardDragCleanup();
        }
        this.draggingMeasure = null;
        // Hide eyedropper loupe
        this.loupeEl.classList.add('hidden');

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
      }
    }, { capture: true });

    window.addEventListener('pointermove', (e) => {
      if (!this.activePointers.has(e.pointerId)) return;
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      const board = this.getBoard();
      if (!board) return;

      if (this.isPinchZooming && this.activePointers.size >= 2 && this.pinchStart) {
        const pts = [...this.activePointers.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) * 0.5;
        const midY = (pts[0].y + pts[1].y) * 0.5;
        const nextScale = Math.max(0.15, Math.min(5.0, this.pinchStart.scale * (dist / this.pinchStart.dist)));
        const factor = nextScale / this.pinchStart.scale;
        board.viewport.scale = nextScale;
        board.viewport.x = midX - (this.pinchStart.midX - this.pinchStart.vx) * factor;
        board.viewport.y = midY - (this.pinchStart.midY - this.pinchStart.vy) * factor;
        this.updateViewportTransform();
      } else if (!this.isPinchZooming && this.activePointers.size === 1 && this.panStart) {
        const dx = e.clientX - this.panStart.px;
        const dy = e.clientY - this.panStart.py;
        if (Math.hypot(dx, dy) > 4) this.panStart.moved = true;
        board.viewport.x = this.panStart.vx + dx;
        board.viewport.y = this.panStart.vy + dy;
        this.updateViewportTransform();
      }
    }, { capture: true });

    const endGlobalPtr = (e) => {
      if (!this.activePointers.has(e.pointerId)) return;
      this.activePointers.delete(e.pointerId);

      if (this.activePointers.size === 0) {
        if (this.isPinchZooming) {
          this.isPinchZooming = false;
          this.pinchStart = null;
          this.onBoardMutated(false);
        } else if (this.panStart) {
          if (!this.panStart.moved && !this.getMultiSelect()) {
            this.onSelectionChange(new Set(), true);
            this.syncCardSelectionDOM();
          } else if (this.panStart.moved) {
            this.onBoardMutated(false);
          }
          this.panStart = null;
        }
      }
    };
    window.addEventListener('pointerup', endGlobalPtr, { capture: true });
    window.addEventListener('pointercancel', endGlobalPtr, { capture: true });

    // 2. Bubble-phase 1-finger empty canvas pan (only when in arrange mode & not pinching)
    vpEl.addEventListener('pointerdown', (e) => {
      if (this.getToolMode() !== 'arrange') return;
      if (this.isPinchZooming || this.activePointers.size >= 2) return;
      if (e.target.closest('.canvas-card') || e.target.closest('.sticky-note')) return;

      const board = this.getBoard();
      if (!board) return;
      this.panStart = {
        px: e.clientX,
        py: e.clientY,
        vx: board.viewport.x,
        vy: board.viewport.y,
        moved: false
      };
    });

    vpEl.addEventListener('wheel', (e) => {
      e.preventDefault();
      const board = this.getBoard();
      if (!board) return;
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      const next = Math.max(0.15, Math.min(5.0, board.viewport.scale * factor));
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
      if (this.isPinchZooming || this.activePointers.size >= 2) return;
      const mode = this.getToolMode();
      const wpt = this.screenToWorld(e.clientX, e.clientY);

      if (mode === 'eyedropper') {
        await this.sampleAndShowLoupe(e.clientX, e.clientY, wpt);
        return;
      }

      if (mode === 'brush' || mode === 'smudge' || mode === 'eraser') {
        this.isDrawing = true;
        this.drewDuringCurrentPointer = true;
        this.sketch.pushUndo();
        this.sketch.beginStroke(wpt, mode);
        this.lastDrawWorld = wpt;
        this.sketch.drawSegment(wpt, wpt, mode, e.pressure, e.pointerType);
        this.updateEmptyHint();
      }
    });

    layer.addEventListener('pointermove', async (e) => {
      if (this.isPinchZooming || this.activePointers.size >= 2) return;
      const mode = this.getToolMode();
      const wpt = this.screenToWorld(e.clientX, e.clientY);

      if (mode === 'eyedropper' && e.buttons > 0) {
        await this.sampleAndShowLoupe(e.clientX, e.clientY, wpt);
        return;
      }

      if (this.isDrawing && this.lastDrawWorld) {
        const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
        for (const ev of events.length ? events : [e]) {
          const pt = this.screenToWorld(ev.clientX, ev.clientY);
          this.sketch.drawSegment(this.lastDrawWorld, pt, mode, ev.pressure, ev.pointerType);
          this.lastDrawWorld = pt;
        }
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
        this.drewDuringCurrentPointer = false;
        this.lastDrawWorld = null;
        this.updateEmptyHint();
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

  // --- Multi-Instance Measurement Tool Suite: Multiple Rulers (Parallel Clone!), Proportions & Protractors ---

  addMeasureTool(type = 'ruler', shouldRender = true) {
    this.measureSeq += 1;
    const color = this.measurePalette[(this.measureSeq - 1) % this.measurePalette.length];
    const r = this.viewportEl?.getBoundingClientRect();
    const cx = Math.max(120, Math.min(340, (r?.width || 360) * 0.5));
    const cy = Math.max(170, Math.min(460, (r?.height || 640) * 0.44));
    const jitter = ((this.measureTools.length % 5) - 2) * 22;
    const id = `mt_${this.measureSeq}_${Date.now()}`;

    let tool;
    if (type === 'ruler') {
      tool = {
        id,
        type: 'ruler',
        num: this.measureSeq,
        color,
        a: { x: cx - 85 + jitter, y: cy + jitter },
        b: { x: cx + 95 + jitter, y: cy + jitter }
      };
    } else if (type === 'proportion') {
      tool = {
        id,
        type: 'proportion',
        num: this.measureSeq,
        color,
        compareMode: false,
        segments: 8,
        a1: { x: cx - 45 + jitter, y: cy - 90 },
        a2: { x: cx - 45 + jitter, y: cy - 25 },
        b1: { x: cx + 45 + jitter, y: cy - 90 },
        b2: { x: cx + 45 + jitter, y: cy + 25 }
      };
    } else {
      tool = {
        id,
        type: 'protractor',
        num: this.measureSeq,
        color,
        v: { x: cx - 20 + jitter, y: cy + 35 + jitter },
        a: { x: cx + 95 + jitter, y: cy + 35 + jitter },
        b: { x: cx + 55 + jitter, y: cy - 75 + jitter }
      };
    }
    this.measureTools.push(tool);
    this.selectedMeasureId = tool.id;
    if (shouldRender) this.renderMeasureTool();
    return tool;
  }

  cloneSelectedMeasureTool() {
    const src = this.measureTools.find((t) => t.id === this.selectedMeasureId) || this.measureTools[this.measureTools.length - 1];
    if (!src) {
      this.addMeasureTool('ruler', true);
      return;
    }
    this.measureSeq += 1;
    const color = this.measurePalette[(this.measureSeq - 1) % this.measurePalette.length];
    const clone = JSON.parse(JSON.stringify(src));
    clone.id = `mt_${this.measureSeq}_${Date.now()}`;
    clone.num = this.measureSeq;
    clone.color = color;

    // Offset slightly perpendicular/diagonal while keeping EXACT angle & length so user can check parallel lines!
    const offX = 28;
    const offY = 34;
    if (clone.type === 'ruler') {
      clone.a.x += offX; clone.a.y += offY;
      clone.b.x += offX; clone.b.y += offY;
    } else if (clone.type === 'proportion') {
      clone.a1.x += offX; clone.a1.y += offY;
      clone.a2.x += offX; clone.a2.y += offY;
      clone.b1.x += offX; clone.b1.y += offY;
      clone.b2.x += offX; clone.b2.y += offY;
    } else {
      clone.v.x += offX; clone.v.y += offY;
      clone.a.x += offX; clone.a.y += offY;
      clone.b.x += offX; clone.b.y += offY;
    }

    this.measureTools.push(clone);
    this.selectedMeasureId = clone.id;
    this.renderMeasureTool();
  }

  deleteSelectedMeasureTool() {
    if (!this.measureTools.length) return;
    this.measureTools = this.measureTools.filter((t) => t.id !== this.selectedMeasureId);
    this.selectedMeasureId = this.measureTools[this.measureTools.length - 1]?.id || null;
    this.renderMeasureTool();
  }

  clearAllMeasureTools() {
    this.measureTools = [];
    this.selectedMeasureId = null;
    this.renderMeasureTool();
  }

  pointToSegmentDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-4) return Math.hypot(px - ax, py - ay);
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  bindMeasureEvents() {
    document.getElementById('m-add-ruler')?.addEventListener('click', () => this.addMeasureTool('ruler', true));
    document.getElementById('m-add-prop')?.addEventListener('click', () => this.addMeasureTool('proportion', true));
    document.getElementById('m-add-prot')?.addEventListener('click', () => this.addMeasureTool('protractor', true));
    document.getElementById('m-clone')?.addEventListener('click', () => this.cloneSelectedMeasureTool());
    document.getElementById('m-del-one')?.addEventListener('click', () => this.deleteSelectedMeasureTool());
    document.getElementById('m-del-all')?.addEventListener('click', () => this.clearAllMeasureTools());
    document.getElementById('m-keep-vis')?.addEventListener('click', (e) => {
      this.keepMeasureOverlay = !this.keepMeasureOverlay;
      e.currentTarget.classList.toggle('active-toggle', this.keepMeasureOverlay);
      this.renderMeasureTool();
    });

    const svg = this.measureSvg;
    svg.addEventListener('pointerdown', (e) => {
      if (this.getToolMode() !== 'measure') return;
      if (this.isPinchZooming || this.activePointers.size >= 2) return;

      const r = svg.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;

      // 1. Check all endpoints/vertices across ALL active tools (preferring topmost / selected)
      let hit = null;
      let bestDist = 34;

      const ordered = [...this.measureTools].sort((a, b) => (a.id === this.selectedMeasureId ? 1 : 0) - (b.id === this.selectedMeasureId ? 1 : 0));
      for (let i = ordered.length - 1; i >= 0; i--) {
        const t = ordered[i];
        const pts = t.type === 'ruler'
          ? [['a', t.a], ['b', t.b]]
          : t.type === 'proportion'
            ? (t.compareMode ? [['a1', t.a1], ['a2', t.a2], ['b1', t.b1], ['b2', t.b2]] : [['a1', t.a1], ['a2', t.a2]])
            : [['v', t.v], ['a', t.a], ['b', t.b]];

        for (const [key, pt] of pts) {
          const d = Math.hypot(x - pt.x, y - pt.y);
          if (d < bestDist) {
            bestDist = d;
            hit = { toolId: t.id, key, startX: x, startY: y, snapshot: JSON.parse(JSON.stringify(t)) };
          }
        }
      }

      // 2. If no handle hit, allow dragging the BODY of any ruler/proportion/protractor to slide it while keeping exact angle!
      if (!hit) {
        let bodyDist = 24;
        for (let i = ordered.length - 1; i >= 0; i--) {
          const t = ordered[i];
          let d = Infinity;
          if (t.type === 'ruler') {
            d = this.pointToSegmentDist(x, y, t.a.x, t.a.y, t.b.x, t.b.y);
          } else if (t.type === 'proportion') {
            d = this.pointToSegmentDist(x, y, t.a1.x, t.a1.y, t.a2.x, t.a2.y);
            if (t.compareMode) {
              d = Math.min(d, this.pointToSegmentDist(x, y, t.b1.x, t.b1.y, t.b2.x, t.b2.y));
            }
          } else if (t.type === 'protractor') {
            d = Math.min(
              this.pointToSegmentDist(x, y, t.v.x, t.v.y, t.a.x, t.a.y),
              this.pointToSegmentDist(x, y, t.v.x, t.v.y, t.b.x, t.b.y)
            );
          }
          if (d < bodyDist) {
            bodyDist = d;
            hit = { toolId: t.id, key: 'body', startX: x, startY: y, snapshot: JSON.parse(JSON.stringify(t)) };
          }
        }
      }

      if (hit) {
        this.selectedMeasureId = hit.toolId;
        this.draggingMeasure = hit;
        this.renderMeasureTool();
        try { svg.setPointerCapture(e.pointerId); } catch {}
      }
    });

    svg.addEventListener('pointermove', (e) => {
      if (!this.draggingMeasure || this.isPinchZooming || this.activePointers.size >= 2) return;
      const tool = this.measureTools.find((t) => t.id === this.draggingMeasure.toolId);
      if (!tool) return;

      const r = svg.getBoundingClientRect();
      const x = Math.max(12, Math.min(r.width - 12, e.clientX - r.left));
      const y = Math.max(54, Math.min(r.height - 76, e.clientY - r.top));
      const { key, startX, startY, snapshot } = this.draggingMeasure;
      const dx = x - startX;
      const dy = y - startY;

      if (key === 'body') {
        if (tool.type === 'ruler') {
          tool.a = { x: snapshot.a.x + dx, y: snapshot.a.y + dy };
          tool.b = { x: snapshot.b.x + dx, y: snapshot.b.y + dy };
        } else if (tool.type === 'proportion') {
          tool.a1 = { x: snapshot.a1.x + dx, y: snapshot.a1.y + dy };
          tool.a2 = { x: snapshot.a2.x + dx, y: snapshot.a2.y + dy };
          tool.b1 = { x: snapshot.b1.x + dx, y: snapshot.b1.y + dy };
          tool.b2 = { x: snapshot.b2.x + dx, y: snapshot.b2.y + dy };
        } else {
          tool.v = { x: snapshot.v.x + dx, y: snapshot.v.y + dy };
          tool.a = { x: snapshot.a.x + dx, y: snapshot.a.y + dy };
          tool.b = { x: snapshot.b.x + dx, y: snapshot.b.y + dy };
        }
      } else if (tool.type === 'protractor' && key === 'v') {
        tool.v = { x, y };
        tool.a = { x: snapshot.a.x + (x - snapshot.v.x), y: snapshot.a.y + (y - snapshot.v.y) };
        tool.b = { x: snapshot.b.x + (x - snapshot.v.x), y: snapshot.b.y + (y - snapshot.v.y) };
      } else {
        tool[key] = { x, y };
      }

      this.renderMeasureTool();
    });

    const endM = () => { this.draggingMeasure = null; };
    svg.addEventListener('pointerup', endM);
    svg.addEventListener('pointercancel', endM);
  }

  renderMeasureTool() {
    const svg = this.measureSvg;
    const readout = document.getElementById('measure-readout');
    const extra = document.getElementById('measure-extra-controls');
    const keepBtn = document.getElementById('m-keep-vis');
    if (keepBtn) keepBtn.classList.toggle('active-toggle', this.keepMeasureOverlay);

    const ns = 'http://www.w3.org/2000/svg';
    svg.innerHTML = '';
    if (extra) extra.innerHTML = '';

    const addLine = (x1, y1, x2, y2, stroke, width, dash = '', opacity = '1') => {
      const el = document.createElementNS(ns, 'line');
      el.setAttribute('x1', x1); el.setAttribute('y1', y1);
      el.setAttribute('x2', x2); el.setAttribute('y2', y2);
      el.setAttribute('stroke', stroke);
      el.setAttribute('stroke-width', width);
      if (dash) el.setAttribute('stroke-dasharray', dash);
      if (opacity !== '1') el.setAttribute('opacity', opacity);
      svg.appendChild(el);
    };

    const addBadge = (x, y, text, borderColor) => {
      const g = document.createElementNS(ns, 'g');
      const w = Math.max(44, text.length * 6.5 + 12);
      const rect = document.createElementNS(ns, 'rect');
      rect.setAttribute('x', x - w * 0.5);
      rect.setAttribute('y', y - 10);
      rect.setAttribute('width', w);
      rect.setAttribute('height', 18);
      rect.setAttribute('rx', '9');
      rect.setAttribute('fill', 'rgba(9,10,13,0.88)');
      rect.setAttribute('stroke', borderColor);
      rect.setAttribute('stroke-width', '1.2');
      const t = document.createElementNS(ns, 'text');
      t.setAttribute('x', x);
      t.setAttribute('y', y + 3);
      t.setAttribute('text-anchor', 'middle');
      t.setAttribute('font-size', '10');
      t.setAttribute('font-weight', '700');
      t.setAttribute('fill', '#ffffff');
      t.textContent = text;
      g.appendChild(rect); g.appendChild(t);
      svg.appendChild(g);
    };

    const addHandle = (pt, label, fill, isSelected) => {
      const g = document.createElementNS(ns, 'g');
      const c = document.createElementNS(ns, 'circle');
      c.setAttribute('cx', pt.x); c.setAttribute('cy', pt.y);
      c.setAttribute('r', isSelected ? '13' : '10');
      c.setAttribute('fill', fill);
      c.setAttribute('stroke', isSelected ? '#ffffff' : 'rgba(255,255,255,0.6)');
      c.setAttribute('stroke-width', isSelected ? '2' : '1.2');
      const t = document.createElementNS(ns, 'text');
      t.setAttribute('x', pt.x); t.setAttribute('y', pt.y + 3.5);
      t.setAttribute('text-anchor', 'middle');
      t.setAttribute('font-size', isSelected ? '10' : '9');
      t.setAttribute('font-weight', '800');
      t.setAttribute('fill', '#090a0d');
      t.textContent = label;
      g.appendChild(c); g.appendChild(t);
      svg.appendChild(g);
    };

    const isMeasureInteractive = this.getToolMode() === 'measure';

    for (const t of this.measureTools) {
      const isSel = t.id === this.selectedMeasureId;
      const col = t.color || '#38bdf8';
      const op = isSel ? '1' : '0.78';

      if (t.type === 'ruler') {
        const a = t.a, b = t.b;
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.max(1, Math.hypot(dx, dy));
        const ux = dx / len, uy = dy / len;
        const nx = -uy, ny = ux;
        const deg = (Math.atan2(dy, dx) * 180) / Math.PI;

        // Infinite subtle parallel guide extension
        addLine(a.x - ux * 1200, a.y - uy * 1200, b.x + ux * 1200, b.y + uy * 1200, col, '1', '4,4', isSel ? '0.32' : '0.2');
        addLine(a.x, a.y, b.x, b.y, col, isSel ? '3.2' : '2.2', '', op);

        for (let d = 0; d <= len; d += 10) {
          const px = a.x + ux * d;
          const py = a.y + uy * d;
          const isMajor = d % 50 === 0;
          const tick = isMajor ? 11 : 5;
          addLine(px, py, px + nx * tick, py + ny * tick, isMajor ? '#fde047' : 'rgba(255,255,255,0.72)', isMajor ? '1.5' : '1', '', op);
        }

        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5;
        addBadge(mx + nx * -18, my + ny * -18, `${Math.round(len)}px · ${deg.toFixed(1)}°`, col);

        if (isMeasureInteractive) {
          addHandle(a, 'A', col, isSel);
          addHandle(b, 'B', col, isSel);
        }
      } else if (t.type === 'proportion') {
        const a1 = t.a1, a2 = t.a2;
        const dx = a2.x - a1.x, dy = a2.y - a1.y;
        const lenA = Math.max(1, Math.hypot(dx, dy));
        const nx = -dy / lenA, ny = dx / lenA;

        if (!t.compareMode) {
          addLine(a1.x, a1.y, a1.x + dx * t.segments, a1.y + dy * t.segments, '#facc15', '1.6', '5,4', op);
          addLine(a1.x, a1.y, a2.x, a2.y, col, isSel ? '3' : '2.2', '', op);

          for (let i = 0; i <= t.segments; i++) {
            const px = a1.x + dx * i, py = a1.y + dy * i;
            const tLen = i <= 1 ? 13 : 8;
            addLine(px - nx * tLen, py - ny * tLen, px + nx * tLen, py + ny * tLen, i <= 1 ? col : '#facc15', '1.5', '', op);
            if (i >= 1) {
              const lbl = document.createElementNS(ns, 'text');
              lbl.setAttribute('x', px + nx * 17);
              lbl.setAttribute('y', py + ny * 17 + 3);
              lbl.setAttribute('text-anchor', 'middle');
              lbl.setAttribute('font-size', '10');
              lbl.setAttribute('font-weight', '700');
              lbl.setAttribute('fill', '#fde047');
              lbl.textContent = `${i}`;
              svg.appendChild(lbl);
            }
          }
          if (isMeasureInteractive) {
            addHandle(a1, '0', col, isSel);
            addHandle(a2, '1', '#facc15', isSel);
          }
        } else {
          const b1 = t.b1, b2 = t.b2;
          const lenB = Math.max(1, Math.hypot(b2.x - b1.x, b2.y - b1.y));
          const ratio = lenB / lenA;
          addLine(a1.x, a1.y, a2.x, a2.y, col, isSel ? '3' : '2.2', '', op);
          addLine(b1.x, b1.y, b2.x, b2.y, '#facc15', isSel ? '3' : '2.2', '', op);
          addBadge((b1.x + b2.x) * 0.5, (b1.y + b2.y) * 0.5 - 16, `1 : ${ratio.toFixed(2)}`, col);
          if (isMeasureInteractive) {
            addHandle(a1, 'A1', col, isSel);
            addHandle(a2, 'A2', col, isSel);
            addHandle(b1, 'B1', '#facc15', isSel);
            addHandle(b2, 'B2', '#facc15', isSel);
          }
        }
      } else {
        // Protractor
        const v = t.v, a = t.a, b = t.b;
        const angA = Math.atan2(a.y - v.y, a.x - v.x);
        const angB = Math.atan2(b.y - v.y, b.x - v.x);
        let diff = ((angB - angA) * 180) / Math.PI;
        while (diff < -180) diff += 360;
        while (diff > 180) diff -= 360;
        const absAngle = Math.abs(diff);

        const dialR = 54;
        const dial = document.createElementNS(ns, 'circle');
        dial.setAttribute('cx', v.x); dial.setAttribute('cy', v.y); dial.setAttribute('r', String(dialR));
        dial.setAttribute('fill', 'rgba(250,204,21,0.06)');
        dial.setAttribute('stroke', 'rgba(255,255,255,0.28)');
        dial.setAttribute('stroke-width', '1');
        svg.appendChild(dial);

        for (let deg = 0; deg < 360; deg += 15) {
          const rad = (deg * Math.PI) / 180;
          const inner = deg % 45 === 0 ? dialR - 8 : dialR - 4;
          addLine(
            v.x + Math.cos(rad) * inner,
            v.y + Math.sin(rad) * inner,
            v.x + Math.cos(rad) * dialR,
            v.y + Math.sin(rad) * dialR,
            deg % 90 === 0 ? '#fde047' : 'rgba(255,255,255,0.4)',
            deg % 45 === 0 ? '1.3' : '0.8',
            '',
            op
          );
        }

        const arcR = 38;
        const sweepFlag = diff >= 0 ? 1 : 0;
        const sx = v.x + Math.cos(angA) * arcR;
        const sy = v.y + Math.sin(angA) * arcR;
        const ex = v.x + Math.cos(angB) * arcR;
        const ey = v.y + Math.sin(angB) * arcR;
        const path = document.createElementNS(ns, 'path');
        path.setAttribute('d', `M ${v.x} ${v.y} L ${sx} ${sy} A ${arcR} ${arcR} 0 0 ${sweepFlag} ${ex} ${ey} Z`);
        path.setAttribute('fill', 'rgba(249, 115, 22, 0.25)');
        path.setAttribute('stroke', col);
        path.setAttribute('stroke-width', '1.6');
        svg.appendChild(path);

        addLine(v.x, v.y, a.x, a.y, col, isSel ? '2.8' : '2', '', op);
        addLine(v.x, v.y, b.x, b.y, '#fb923c', isSel ? '2.8' : '2', '', op);
        addBadge(v.x, v.y + 24, `${absAngle.toFixed(1)}°`, col);

        if (isMeasureInteractive) {
          addHandle(v, 'O', '#fde047', isSel);
          addHandle(a, 'A', col, isSel);
          addHandle(b, 'B', '#fb923c', isSel);
        }
      }
    }

    if (!readout || !extra) return;

    const sel = this.measureTools.find((t) => t.id === this.selectedMeasureId);
    if (!sel) {
      readout.textContent = '도구 없음 · 위 + 자 / + 비율 / + 각도기 버튼으로 추가하세요';
      return;
    }

    const totalTxt = `총 ${this.measureTools.length}개`;
    if (sel.type === 'ruler') {
      const dx = sel.b.x - sel.a.x, dy = sel.b.y - sel.a.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
      readout.textContent = `자 #${sel.num} · ${Math.round(len)}px · ${deg.toFixed(1)}° (${totalTxt})`;
      extra.innerHTML = `
        <button id="m-snap-h" class="mini-btn">수평 0°</button>
        <button id="m-snap-v" class="mini-btn">수직 90°</button>
      `;
      extra.querySelector('#m-snap-h').onclick = () => {
        sel.b = { x: sel.a.x + len, y: sel.a.y };
        this.renderMeasureTool();
      };
      extra.querySelector('#m-snap-v').onclick = () => {
        sel.b = { x: sel.a.x, y: sel.a.y + len };
        this.renderMeasureTool();
      };
    } else if (sel.type === 'proportion') {
      const lenA = Math.max(1, Math.hypot(sel.a2.x - sel.a1.x, sel.a2.y - sel.a1.y));
      if (!sel.compareMode) {
        readout.textContent = `비율 #${sel.num} · ${Math.round(lenA)}px × ${sel.segments}등신 (${totalTxt})`;
        extra.innerHTML = `
          <button id="m-seg-dec" class="mini-btn">-</button>
          <span>${sel.segments}</span>
          <button id="m-seg-inc" class="mini-btn">+</button>
          <button id="m-prop-mode" class="mini-btn">A:B 비교</button>
        `;
        extra.querySelector('#m-seg-dec').onclick = () => { sel.segments = Math.max(2, sel.segments - 1); this.renderMeasureTool(); };
        extra.querySelector('#m-seg-inc').onclick = () => { sel.segments = Math.min(12, sel.segments + 1); this.renderMeasureTool(); };
        extra.querySelector('#m-prop-mode').onclick = () => { sel.compareMode = true; this.renderMeasureTool(); };
      } else {
        const lenB = Math.max(1, Math.hypot(sel.b2.x - sel.b1.x, sel.b2.y - sel.b1.y));
        const ratio = lenB / lenA;
        readout.textContent = `비율 #${sel.num} · A:B = 1:${ratio.toFixed(2)} (${totalTxt})`;
        extra.innerHTML = `<button id="m-prop-mode" class="mini-btn">등신 눈금</button>`;
        extra.querySelector('#m-prop-mode').onclick = () => { sel.compareMode = false; this.renderMeasureTool(); };
      }
    } else {
      const angA = Math.atan2(sel.a.y - sel.v.y, sel.a.x - sel.v.x);
      const angB = Math.atan2(sel.b.y - sel.v.y, sel.b.x - sel.v.x);
      let diff = ((angB - angA) * 180) / Math.PI;
      while (diff < -180) diff += 360;
      while (diff > 180) diff -= 360;
      readout.textContent = `각도기 #${sel.num} · 사잇각 ${Math.abs(diff).toFixed(1)}° (${totalTxt})`;
      extra.innerHTML = `<button id="m-prot-90" class="mini-btn">90° 직각</button>`;
      extra.querySelector('#m-prot-90').onclick = () => {
        const rA = Math.max(80, Math.hypot(sel.a.x - sel.v.x, sel.a.y - sel.v.y));
        sel.a = { x: sel.v.x + rA, y: sel.v.y };
        sel.b = { x: sel.v.x, y: sel.v.y - rA };
        this.renderMeasureTool();
      };
    }
  }

  // --- External Drag & Drop Receiver ---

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
