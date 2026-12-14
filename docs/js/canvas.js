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

    // Measurement Tool Suite State ('ruler' | 'proportion' | 'protractor')
    this.measureMode = 'ruler';
    this.proportionCompareMode = false; // false = 등신 눈금, true = A:B 두 선분 비교
    this.rulerA = { x: 70, y: 200 };
    this.rulerB = { x: 250, y: 200 };
    this.propA1 = { x: 90, y: 150 };
    this.propA2 = { x: 90, y: 220 };
    this.propB1 = { x: 190, y: 150 };
    this.propB2 = { x: 190, y: 263 };
    this.propSegments = 8;
    this.protVertex = { x: 160, y: 270 };
    this.protArmA = { x: 275, y: 270 };
    this.protArmB = { x: 235, y: 155 };
    this.draggingMeasureHandle = null;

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
    this.measureSvg.classList.toggle('hidden', !measureOn);
    this.measureHud.classList.toggle('hidden', !measureOn);
    if (measureOn) this.renderMeasureTool();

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

  // --- Measurement Tool Suite: 1) Straight Ruler, 2) Proportion / Head-Units & A:B Ratio, 3) 3-Point Protractor ---

  bindMeasureEvents() {
    document.querySelectorAll('[data-mtool]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.measureMode = btn.dataset.mtool;
        document.querySelectorAll('[data-mtool]').forEach((b) => b.classList.toggle('active', b === btn));
        this.renderMeasureTool();
      });
    });

    const svg = this.measureSvg;
    svg.addEventListener('pointerdown', (e) => {
      const r = svg.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;

      const candidates = this.getActiveMeasureHandles();
      let bestKey = null;
      let bestDist = 36;
      for (const [key, pt] of candidates) {
        const d = Math.hypot(x - pt.x, y - pt.y);
        if (d < bestDist) {
          bestDist = d;
          bestKey = key;
        }
      }

      // Also allow dragging the whole ruler body if grabbed near midpoint
      if (!bestKey && this.measureMode === 'ruler') {
        const midX = (this.rulerA.x + this.rulerB.x) * 0.5;
        const midY = (this.rulerA.y + this.rulerB.y) * 0.5;
        if (Math.hypot(x - midX, y - midY) < 36) {
          bestKey = 'rulerBody';
          this._rulerBodyStart = { x, y, ax: this.rulerA.x, ay: this.rulerA.y, bx: this.rulerB.x, by: this.rulerB.y };
        }
      }

      this.draggingMeasureHandle = bestKey;
      if (bestKey) {
        try { svg.setPointerCapture(e.pointerId); } catch {}
      }
    });

    svg.addEventListener('pointermove', (e) => {
      if (!this.draggingMeasureHandle) return;
      const r = svg.getBoundingClientRect();
      const x = Math.max(12, Math.min(r.width - 12, e.clientX - r.left));
      const y = Math.max(54, Math.min(r.height - 90, e.clientY - r.top));
      const k = this.draggingMeasureHandle;

      if (k === 'rulerA') this.rulerA = { x, y };
      else if (k === 'rulerB') this.rulerB = { x, y };
      else if (k === 'rulerBody' && this._rulerBodyStart) {
        const dx = x - this._rulerBodyStart.x;
        const dy = y - this._rulerBodyStart.y;
        this.rulerA = { x: this._rulerBodyStart.ax + dx, y: this._rulerBodyStart.ay + dy };
        this.rulerB = { x: this._rulerBodyStart.bx + dx, y: this._rulerBodyStart.by + dy };
      } else if (k === 'propA1') this.propA1 = { x, y };
      else if (k === 'propA2') this.propA2 = { x, y };
      else if (k === 'propB1') this.propB1 = { x, y };
      else if (k === 'propB2') this.propB2 = { x, y };
      else if (k === 'protV') {
        const dx = x - this.protVertex.x;
        const dy = y - this.protVertex.y;
        this.protVertex = { x, y };
        this.protArmA = { x: this.protArmA.x + dx, y: this.protArmA.y + dy };
        this.protArmB = { x: this.protArmB.x + dx, y: this.protArmB.y + dy };
      } else if (k === 'protA') this.protArmA = { x, y };
      else if (k === 'protB') this.protArmB = { x, y };

      this.renderMeasureTool();
    });

    const endM = () => { this.draggingMeasureHandle = null; };
    svg.addEventListener('pointerup', endM);
    svg.addEventListener('pointercancel', endM);
  }

  getActiveMeasureHandles() {
    if (this.measureMode === 'ruler') {
      return [['rulerA', this.rulerA], ['rulerB', this.rulerB]];
    }
    if (this.measureMode === 'proportion') {
      const list = [['propA1', this.propA1], ['propA2', this.propA2]];
      if (this.proportionCompareMode) {
        list.push(['propB1', this.propB1], ['propB2', this.propB2]);
      }
      return list;
    }
    return [['protV', this.protVertex], ['protA', this.protArmA], ['protB', this.protArmB]];
  }

  renderMeasureTool() {
    const svg = this.measureSvg;
    const readout = document.getElementById('measure-readout');
    const extra = document.getElementById('measure-extra-controls');
    const ns = 'http://www.w3.org/2000/svg';
    svg.innerHTML = '';
    extra.innerHTML = '';

    const addLine = (x1, y1, x2, y2, stroke, width, dash = '') => {
      const el = document.createElementNS(ns, 'line');
      el.setAttribute('x1', x1); el.setAttribute('y1', y1);
      el.setAttribute('x2', x2); el.setAttribute('y2', y2);
      el.setAttribute('stroke', stroke);
      el.setAttribute('stroke-width', width);
      if (dash) el.setAttribute('stroke-dasharray', dash);
      svg.appendChild(el);
    };

    const addHandle = (pt, label, fill) => {
      const g = document.createElementNS(ns, 'g');
      const c = document.createElementNS(ns, 'circle');
      c.setAttribute('cx', pt.x); c.setAttribute('cy', pt.y); c.setAttribute('r', '13');
      c.setAttribute('fill', fill);
      c.setAttribute('stroke', '#ffffff');
      c.setAttribute('stroke-width', '1.5');
      const t = document.createElementNS(ns, 'text');
      t.setAttribute('x', pt.x); t.setAttribute('y', pt.y + 4);
      t.setAttribute('text-anchor', 'middle');
      t.setAttribute('font-size', '10');
      t.setAttribute('font-weight', '800');
      t.setAttribute('fill', '#090a0d');
      t.textContent = label;
      g.appendChild(c); g.appendChild(t);
      svg.appendChild(g);
    };

    if (this.measureMode === 'ruler') {
      // 1. Graduated Straight Ruler
      const a = this.rulerA, b = this.rulerB;
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const ux = dx / len, uy = dy / len;
      const nx = -uy, ny = ux;
      const deg = (Math.atan2(dy, dx) * 180) / Math.PI;

      // Infinite subtle guide line
      addLine(a.x - ux * 1000, a.y - uy * 1000, b.x + ux * 1000, b.y + uy * 1000, 'rgba(56,189,248,0.22)', '1', '4,4');
      // Main ruler bar
      addLine(a.x, a.y, b.x, b.y, '#38bdf8', '3');

      // Graduations every 10px, major every 50px
      for (let d = 0; d <= len; d += 10) {
        const px = a.x + ux * d;
        const py = a.y + uy * d;
        const isMajor = d % 50 === 0;
        const tick = isMajor ? 12 : 6;
        addLine(px, py, px + nx * tick, py + ny * tick, isMajor ? '#fde047' : 'rgba(255,255,255,0.75)', isMajor ? '1.6' : '1');
      }

      // Midpoint marker
      const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
      const midDot = document.createElementNS(ns, 'circle');
      midDot.setAttribute('cx', mx); midDot.setAttribute('cy', my); midDot.setAttribute('r', '5');
      midDot.setAttribute('fill', '#fde047');
      svg.appendChild(midDot);

      addHandle(a, 'A', '#38bdf8');
      addHandle(b, 'B', '#38bdf8');

      readout.textContent = `길이 ${Math.round(len)}px | 기울기 ${deg.toFixed(1)}°`;
      extra.innerHTML = `
        <button id="m-snap-h" class="mini-btn">수평 0°</button>
        <button id="m-snap-v" class="mini-btn">수직 90°</button>
      `;
      extra.querySelector('#m-snap-h').onclick = () => {
        this.rulerB = { x: this.rulerA.x + len, y: this.rulerA.y };
        this.renderMeasureTool();
      };
      extra.querySelector('#m-snap-v').onclick = () => {
        this.rulerB = { x: this.rulerA.x, y: this.rulerA.y + len };
        this.renderMeasureTool();
      };
    } else if (this.measureMode === 'proportion') {
      // 2. Proportion / Head-Count & A:B Ratio Comparator
      const a1 = this.propA1, a2 = this.propA2;
      const dx = a2.x - a1.x, dy = a2.y - a1.y;
      const lenA = Math.max(1, Math.hypot(dx, dy));
      const nx = -dy / lenA, ny = dx / lenA;

      if (!this.proportionCompareMode) {
        addLine(a1.x, a1.y, a1.x + dx * this.propSegments, a1.y + dy * this.propSegments, 'rgba(250,204,21,0.85)', '1.6', '5,4');
        addLine(a1.x, a1.y, a2.x, a2.y, '#f97316', '2.8');

        for (let i = 0; i <= this.propSegments; i++) {
          const px = a1.x + dx * i, py = a1.y + dy * i;
          const tLen = i <= 1 ? 14 : 9;
          addLine(px - nx * tLen, py - ny * tLen, px + nx * tLen, py + ny * tLen, i <= 1 ? '#f97316' : '#facc15', '1.6');
          if (i >= 1) {
            const lbl = document.createElementNS(ns, 'text');
            lbl.setAttribute('x', px + nx * 18);
            lbl.setAttribute('y', py + ny * 18 + 3);
            lbl.setAttribute('text-anchor', 'middle');
            lbl.setAttribute('font-size', '10');
            lbl.setAttribute('font-weight', '700');
            lbl.setAttribute('fill', '#fde047');
            lbl.textContent = `${i}`;
            svg.appendChild(lbl);
          }
        }
        addHandle(a1, '0', '#f97316');
        addHandle(a2, '1', '#facc15');

        readout.textContent = `1기준 ${Math.round(lenA)}px × ${this.propSegments}등신`;
        extra.innerHTML = `
          <button id="m-seg-dec" class="mini-btn">-</button>
          <span>${this.propSegments}</span>
          <button id="m-seg-inc" class="mini-btn">+</button>
          <button id="m-prop-mode" class="mini-btn">A:B 비교로 전환</button>
        `;
        extra.querySelector('#m-seg-dec').onclick = () => { this.propSegments = Math.max(2, this.propSegments - 1); this.renderMeasureTool(); };
        extra.querySelector('#m-seg-inc').onclick = () => { this.propSegments = Math.min(12, this.propSegments + 1); this.renderMeasureTool(); };
        extra.querySelector('#m-prop-mode').onclick = () => { this.proportionCompareMode = true; this.renderMeasureTool(); };
      } else {
        // A : B Two-segment direct ratio comparison
        const b1 = this.propB1, b2 = this.propB2;
        const lenB = Math.max(1, Math.hypot(b2.x - b1.x, b2.y - b1.y));
        const ratio = lenB / lenA;

        addLine(a1.x, a1.y, a2.x, a2.y, '#f97316', '3');
        addLine(b1.x, b1.y, b2.x, b2.y, '#38bdf8', '3');
        addHandle(a1, 'A1', '#f97316');
        addHandle(a2, 'A2', '#f97316');
        addHandle(b1, 'B1', '#38bdf8');
        addHandle(b2, 'B2', '#38bdf8');

        readout.textContent = `A : B = 1 : ${ratio.toFixed(2)} (${Math.round(ratio * 100)}%)`;
        extra.innerHTML = `<button id="m-prop-mode" class="mini-btn">등신 눈금으로 전환</button>`;
        extra.querySelector('#m-prop-mode').onclick = () => { this.proportionCompareMode = false; this.renderMeasureTool(); };
      }
    } else {
      // 3. 3-Point Protractor (Vertex O + Arm A + Arm B)
      const v = this.protVertex;
      const a = this.protArmA;
      const b = this.protArmB;

      const angA = Math.atan2(a.y - v.y, a.x - v.x);
      const angB = Math.atan2(b.y - v.y, b.x - v.x);
      let diff = ((angB - angA) * 180) / Math.PI;
      while (diff < -180) diff += 360;
      while (diff > 180) diff -= 360;
      const absAngle = Math.abs(diff);

      // Protractor dial circle & degree ticks
      const dialR = 62;
      const dial = document.createElementNS(ns, 'circle');
      dial.setAttribute('cx', v.x); dial.setAttribute('cy', v.y); dial.setAttribute('r', String(dialR));
      dial.setAttribute('fill', 'rgba(250,204,21,0.08)');
      dial.setAttribute('stroke', 'rgba(255,255,255,0.28)');
      dial.setAttribute('stroke-width', '1');
      svg.appendChild(dial);

      for (let deg = 0; deg < 360; deg += 15) {
        const rad = (deg * Math.PI) / 180;
        const inner = deg % 45 === 0 ? dialR - 9 : dialR - 4;
        addLine(
          v.x + Math.cos(rad) * inner,
          v.y + Math.sin(rad) * inner,
          v.x + Math.cos(rad) * dialR,
          v.y + Math.sin(rad) * dialR,
          deg % 90 === 0 ? '#fde047' : 'rgba(255,255,255,0.45)',
          deg % 45 === 0 ? '1.4' : '0.9'
        );
      }

      // Highlighted angle sector arc
      const arcR = 42;
      const sweepFlag = diff >= 0 ? 1 : 0;
      const sx = v.x + Math.cos(angA) * arcR;
      const sy = v.y + Math.sin(angA) * arcR;
      const ex = v.x + Math.cos(angB) * arcR;
      const ey = v.y + Math.sin(angB) * arcR;
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', `M ${v.x} ${v.y} L ${sx} ${sy} A ${arcR} ${arcR} 0 0 ${sweepFlag} ${ex} ${ey} Z`);
      path.setAttribute('fill', 'rgba(249, 115, 22, 0.28)');
      path.setAttribute('stroke', '#fb923c');
      path.setAttribute('stroke-width', '1.8');
      svg.appendChild(path);

      // Arms
      addLine(v.x, v.y, a.x, a.y, '#38bdf8', '2.6');
      addLine(v.x, v.y, b.x, b.y, '#f97316', '2.6');

      addHandle(v, 'O', '#fde047');
      addHandle(a, 'A', '#38bdf8');
      addHandle(b, 'B', '#f97316');

      const degA = -((angA * 180) / Math.PI);
      readout.textContent = `사잇각 ${absAngle.toFixed(1)}° | 기준선 ${degA.toFixed(1)}°`;
      extra.innerHTML = `<button id="m-prot-90" class="mini-btn">90° 직각</button>`;
      extra.querySelector('#m-prot-90').onclick = () => {
        const rA = Math.max(80, Math.hypot(a.x - v.x, a.y - v.y));
        this.protArmA = { x: v.x + rA, y: v.y };
        this.protArmB = { x: v.x, y: v.y - rA };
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
