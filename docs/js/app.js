// Main RefStage PWA Controller
import {
  uid,
  createEmptyBoard,
  loadAllBoards,
  saveBoard,
  deleteBoardFromDB,
  loadSketchDataURL,
  saveSketchDataURL,
  fileToResizedDataURL
} from './storage.js';
import {
  luminancePercent,
  extractPaletteFromDataURLs,
  downloadProcreateSwatches,
  renderPaletteStripDataURL,
  computeHarmonies
} from './palette.js';
import { SketchEngine } from './sketch.js';
import { InfiniteCanvasController } from './canvas.js';
import {
  MAX_BLOCKS,
  createFantasyCastlePreset,
  createEmptyPerspectivePreset,
  createDefaultPoseState,
  getJointDescriptors,
  PerspectiveViewport3D,
  PoseViewport3D
} from './studio3d.js';
import {
  FANTASY_PRESETS,
  suggestedQueryForColor,
  searchOnlineReferences,
  fetchImageAsDataURL
} from './onlineRef.js';
import { CroquisController } from './croquis.js';

// Register Service Worker for offline PWA support
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// --- Application State ---
const state = {
  boards: [],
  activeBoardId: null,
  selectedIds: new Set(),
  toolMode: 'arrange',
  multiSelect: false,
  activeAuxTab: 'perspective',
  editing3DItemId: null,
  perspectiveState: createFantasyCastlePreset(),
  selectedBlockId: null,
  perspectiveSection: 'blocks',
  poseState: createDefaultPoseState('fullBody'),
  selectedJointId: 'lShoulder',
  poseLightMode: false,
  paletteSection: 'palettes',
  extractCount: 8,
  onlineQuery: '',
  onlineResults: [],
  onlineLoading: false
};

let saveTimer = null;
let toastTimer = null;
let activeViewport3D = null;
const croquis = new CroquisController();

function getActiveBoard() {
  return state.boards.find((b) => b.id === state.activeBoardId) || null;
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
}

function scheduleBoardSave(rerender = false) {
  const board = getActiveBoard();
  if (!board) return;
  if (rerender) {
    canvasCtrl.renderAll();
    updateContextBars();
  }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveBoard(board).catch(() => {});
  }, 300);
}

// --- Initialize Sketch & Canvas Controllers ---
const sketchEngine = new SketchEngine(document.getElementById('sketch-layer'), () => {
  const board = getActiveBoard();
  if (board) saveSketchDataURL(board.id, sketchEngine.exportDataURL()).catch(() => {});
});

const canvasCtrl = new InfiniteCanvasController({
  viewportEl: document.getElementById('canvas-viewport'),
  dotGridCanvas: document.getElementById('dot-grid-bg'),
  worldLayer: document.getElementById('world-layer'),
  imagesLayer: document.getElementById('images-layer'),
  notesLayer: document.getElementById('notes-layer'),
  drawCaptureLayer: document.getElementById('draw-capture-layer'),
  rulerSvg: document.getElementById('ruler-overlay'),
  rulerHud: document.getElementById('ruler-hud'),
  loupeEl: document.getElementById('eyedropper-loupe'),
  emptyHintEl: document.getElementById('empty-hint'),
  sketch: sketchEngine,
  getBoard: getActiveBoard,
  getToolMode: () => state.toolMode,
  getMultiSelect: () => state.multiSelect,
  getSelectedIds: () => state.selectedIds,
  onSelectionChange: (newSet) => {
    state.selectedIds = newSet;
    canvasCtrl.renderAll();
    updateContextBars();
  },
  onBoardMutated: (rerender) => scheduleBoardSave(rerender),
  onSketchEnded: () => {
    const board = getActiveBoard();
    if (board) saveSketchDataURL(board.id, sketchEngine.exportDataURL()).catch(() => {});
  },
  onColorPicked: (hex) => {
    sketchEngine.color = hex;
    document.getElementById('brush-color-input').value = hex;
    updateEyedropperBar(hex);
  },
  onFocusItem: async (item) => {
    const board = getActiveBoard();
    if (!board) return;
    const processed = await canvasCtrl.getProcessedImageDataURL(item, board.isGlobalGrayscale);
    document.getElementById('focus-img').src = processed.dataUrl;
    document.getElementById('focus-overlay').classList.remove('hidden');
  },
  onEditLinked3D: (item, linked) => {
    state.editing3DItemId = item.id;
    if (linked.type === 'perspective') {
      state.perspectiveState = JSON.parse(JSON.stringify(linked.state));
      state.selectedBlockId = state.perspectiveState.blocks[0]?.id || null;
      openAuxSheet('perspective');
    } else {
      state.poseState = JSON.parse(JSON.stringify(linked.state));
      openAuxSheet('pose');
    }
  },
  onExternalFilesDropped: async (files, worldPt) => {
    await importFilesToCanvas(files, worldPt);
  }
});

// --- Board Switching & Popovers ---

function closeAllPopovers() {
  document.getElementById('popover-backdrop').classList.add('hidden');
  document.getElementById('board-popover').classList.add('hidden');
  document.getElementById('add-popover').classList.add('hidden');
  document.getElementById('more-popover').classList.add('hidden');
}

function openPopover(id) {
  closeAllPopovers();
  document.getElementById('popover-backdrop').classList.remove('hidden');
  document.getElementById(id).classList.remove('hidden');
}

document.getElementById('popover-backdrop').onclick = closeAllPopovers;

async function switchToBoard(boardId) {
  state.activeBoardId = boardId;
  state.selectedIds = new Set();
  canvasCtrl.clearFilterCache();
  const board = getActiveBoard();
  if (!board) return;

  document.getElementById('active-board-name').textContent = board.name;
  document.getElementById('btn-global-gray').classList.toggle('active-warn', Boolean(board.isGlobalGrayscale));
  const sketchUrl = await loadSketchDataURL(board.id);
  await sketchEngine.loadFromDataURL(sketchUrl);
  canvasCtrl.renderAll();
  updateContextBars();
}

document.getElementById('btn-board-menu').onclick = () => {
  const pop = document.getElementById('board-popover');
  pop.innerHTML = '';

  const lbl = document.createElement('div');
  lbl.className = 'pop-label';
  lbl.textContent = '레퍼런스 보드';
  pop.appendChild(lbl);

  for (const b of state.boards) {
    const btn = document.createElement('button');
    btn.className = 'pop-item';
    btn.innerHTML = `<span>${escapeHtml(b.name)}</span><span>${b.id === state.activeBoardId ? '선택됨' : ''}</span>`;
    btn.onclick = () => {
      closeAllPopovers();
      switchToBoard(b.id);
    };
    pop.appendChild(btn);
  }

  const sep = document.createElement('div');
  sep.className = 'pop-sep';
  pop.appendChild(sep);

  const newBtn = document.createElement('button');
  newBtn.className = 'pop-item';
  newBtn.textContent = '+ 새 보드 만들기';
  newBtn.onclick = async () => {
    closeAllPopovers();
    const name = prompt('새 보드 이름을 입력하세요:', `보드 ${state.boards.length + 1}`);
    if (!name || !name.trim()) return;
    const b = createEmptyBoard(name.trim());
    state.boards.unshift(b);
    await saveBoard(b);
    await switchToBoard(b.id);
    showToast(`"${b.name}" 보드를 생성했습니다.`);
  };
  pop.appendChild(newBtn);

  if (state.boards.length > 1) {
    const delBtn = document.createElement('button');
    delBtn.className = 'pop-item danger';
    delBtn.textContent = '현재 보드 삭제';
    delBtn.onclick = async () => {
      closeAllPopovers();
      const cur = getActiveBoard();
      if (!cur || !confirm(`"${cur.name}" 보드를 삭제할까요?`)) return;
      state.boards = state.boards.filter((x) => x.id !== cur.id);
      await deleteBoardFromDB(cur.id);
      await switchToBoard(state.boards[0].id);
      showToast('보드를 삭제했습니다.');
    };
    pop.appendChild(delBtn);
  }

  openPopover('board-popover');
};

document.getElementById('btn-global-gray').onclick = () => {
  const board = getActiveBoard();
  if (!board) return;
  board.isGlobalGrayscale = !board.isGlobalGrayscale;
  document.getElementById('btn-global-gray').classList.toggle('active-warn', board.isGlobalGrayscale);
  scheduleBoardSave(true);
  showToast(board.isGlobalGrayscale ? '전체 명도(흑백) 체크 켜짐' : '전체 명도 체크 꺼짐');
};

document.getElementById('btn-add-menu').onclick = () => openPopover('add-popover');
document.getElementById('btn-more-menu').onclick = () => {
  const board = getActiveBoard();
  document.getElementById('act-toggle-multiselect').textContent = `다중 선택 모드: ${state.multiSelect ? '켜짐' : '꺼짐'}`;
  document.getElementById('act-toggle-global-flip').textContent = `전체 좌우 반전: ${board?.isGlobalFlipH ? '켜짐' : '꺼짐'}`;
  document.getElementById('act-toggle-annotations').textContent = `스케치·메모 표시: ${board?.showAnnotations ? '켜짐' : '꺼짐'}`;
  openPopover('more-popover');
};

// --- Import Folder / Photos / Sticky Note ---
document.getElementById('act-import-folder').onclick = () => {
  closeAllPopovers();
  document.getElementById('input-folder').click();
};
document.getElementById('act-import-photos').onclick = () => {
  closeAllPopovers();
  document.getElementById('input-photos').click();
};
document.getElementById('act-add-note').onclick = () => {
  closeAllPopovers();
  const board = getActiveBoard();
  if (!board) return;
  const center = canvasCtrl.screenToWorld(window.innerWidth * 0.5, window.innerHeight * 0.4);
  board.notes.push({ id: uid(), text: '빛 방향 / 재질 메모', x: center.x, y: center.y });
  scheduleBoardSave(true);
};

async function importFilesToCanvas(fileList, dropPoint = null) {
  const board = getActiveBoard();
  if (!board) return;
  const files = [...fileList]
    .filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|heic|gif)$/i.test(f.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    .slice(0, 60);

  if (!files.length) {
    showToast('불러올 이미지 파일이 없습니다.');
    return;
  }
  showToast(`${files.length}장 불러오는 중...`);

  const loaded = [];
  for (const f of files) {
    try {
      const res = await fileToResizedDataURL(f, 1600);
      loaded.push({ ...res, title: f.name.replace(/\.[^.]+$/, '') });
    } catch {
      // skip unreadable
    }
  }
  if (!loaded.length) return;

  const cols = Math.max(2, Math.min(4, Math.ceil(Math.sqrt(loaded.length))));
  const cellW = 165;
  const gap = 14;
  const start = dropPoint || canvasCtrl.screenToWorld(30, 80);
  const colY = Array(cols).fill(start.y);
  let maxZ = Math.max(0, ...board.items.map((i) => i.zIndex || 0));
  const newIds = new Set();

  loaded.forEach((entry, idx) => {
    const col = idx % cols;
    const ratio = entry.width / Math.max(1, entry.height);
    const h = Math.max(68, Math.min(300, cellW / Math.max(0.25, ratio)));
    maxZ += 1;
    const item = {
      id: uid(),
      title: entry.title,
      src: entry.dataUrl,
      x: start.x + col * (cellW + gap) + cellW * 0.5,
      y: colY[col] + h * 0.5,
      width: cellW,
      height: h,
      rotation: 0,
      flipH: false,
      flipV: false,
      isGrayscale: false,
      posterize: 0,
      gridMode: 'none',
      gridDivisions: 4,
      isLocked: false,
      crop: { x: 0, y: 0, w: 1, h: 1 },
      zIndex: maxZ,
      linked3DScene: null
    };
    colY[col] += h + gap;
    board.items.push(item);
    newIds.add(item.id);
  });

  state.selectedIds = newIds;
  scheduleBoardSave(true);
  showToast(`${loaded.length}장을 캔버스에 정렬했습니다.`);
}

document.getElementById('input-folder').onchange = async (e) => {
  await importFilesToCanvas(e.target.files);
  e.target.value = '';
};
document.getElementById('input-photos').onchange = async (e) => {
  await importFilesToCanvas(e.target.files);
  e.target.value = '';
};

function addSingleImageToCanvas(dataUrl, width, height, title, linked3DScene = null) {
  const board = getActiveBoard();
  if (!board) return;
  const center = canvasCtrl.screenToWorld(window.innerWidth * 0.5, window.innerHeight * 0.42);
  const ratio = width / Math.max(1, height);
  const targetW = 195;
  const targetH = Math.max(75, Math.min(340, targetW / Math.max(0.25, ratio)));
  const maxZ = Math.max(0, ...board.items.map((i) => i.zIndex || 0)) + 1;
  const cascade = (board.items.length % 5) * 14;

  const item = {
    id: uid(),
    title,
    src: dataUrl,
    x: center.x + cascade,
    y: center.y + cascade,
    width: targetW,
    height: targetH,
    rotation: 0,
    flipH: false,
    flipV: false,
    isGrayscale: false,
    posterize: 0,
    gridMode: 'none',
    gridDivisions: 4,
    isLocked: false,
    crop: { x: 0, y: 0, w: 1, h: 1 },
    zIndex: maxZ,
    linked3DScene
  };
  board.items.push(item);
  state.selectedIds = new Set([item.id]);
  scheduleBoardSave(true);
}

// --- Auto Arrange & Global View Actions ---
document.querySelectorAll('[data-arrange]').forEach((btn) => {
  btn.onclick = () => {
    closeAllPopovers();
    autoArrange(btn.dataset.arrange);
  };
});

function autoArrange(style) {
  const board = getActiveBoard();
  if (!board || !board.items.length) return;
  const targets = state.selectedIds.size >= 2
    ? board.items.filter((i) => state.selectedIds.has(i.id) && !i.isLocked)
    : board.items.filter((i) => !i.isLocked);
  if (!targets.length) return;

  const gap = 14;
  const stdW = 165;
  const ax = Math.min(...targets.map((t) => t.x));
  const ay = Math.min(...targets.map((t) => t.y));

  if (style === 'grid') {
    const cols = Math.max(2, Math.min(4, Math.ceil(Math.sqrt(targets.length))));
    const colY = Array(cols).fill(ay);
    targets.forEach((it, idx) => {
      const col = idx % cols;
      const ratio = it.width / Math.max(1, it.height);
      const h = Math.max(68, stdW / Math.max(0.25, ratio));
      it.width = stdW; it.height = h; it.rotation = 0;
      it.x = ax + col * (stdW + gap) + stdW * 0.5;
      it.y = colY[col] + h * 0.5;
      colY[col] += h + gap;
    });
  } else if (style === 'row') {
    let cx = ax;
    for (const it of targets) {
      const ratio = it.width / Math.max(1, it.height);
      const h = 155;
      const w = Math.max(70, h * ratio);
      it.width = w; it.height = h; it.rotation = 0;
      it.x = cx + w * 0.5; it.y = ay + h * 0.5;
      cx += w + gap;
    }
  } else {
    let cy = ay;
    for (const it of targets) {
      const ratio = it.width / Math.max(1, it.height);
      const h = Math.max(68, stdW / Math.max(0.25, ratio));
      it.width = stdW; it.height = h; it.rotation = 0;
      it.x = ax + stdW * 0.5; it.y = cy + h * 0.5;
      cy += h + gap;
    }
  }
  scheduleBoardSave(true);
  showToast('정렬 완료');
}

document.getElementById('act-toggle-multiselect').onclick = () => {
  closeAllPopovers();
  state.multiSelect = !state.multiSelect;
  updateContextBars();
  showToast(state.multiSelect ? '다중 선택 모드 켜짐' : '다중 선택 모드 꺼짐');
};

document.getElementById('act-toggle-global-flip').onclick = () => {
  closeAllPopovers();
  const b = getActiveBoard();
  if (!b) return;
  b.isGlobalFlipH = !b.isGlobalFlipH;
  scheduleBoardSave(true);
};

document.getElementById('act-toggle-annotations').onclick = () => {
  closeAllPopovers();
  const b = getActiveBoard();
  if (!b) return;
  b.showAnnotations = !b.showAnnotations;
  scheduleBoardSave(true);
};

document.getElementById('act-reset-view').onclick = () => {
  closeAllPopovers();
  const b = getActiveBoard();
  if (!b) return;
  b.viewport = { x: 0, y: 0, scale: 1 };
  scheduleBoardSave(true);
};

// Focus Overlay Close
document.getElementById('btn-close-focus').onclick = () => document.getElementById('focus-overlay').classList.add('hidden');
document.getElementById('focus-overlay').ondblclick = () => document.getElementById('focus-overlay').classList.add('hidden');

// --- Bottom Dock & Context Bars ---

function setToolMode(mode) {
  state.toolMode = mode;
  document.querySelectorAll('.dock-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tool === mode);
  });
  document.getElementById('brush-strength-label').textContent = mode === 'smudge' ? '흐림' : '농도';
  document.getElementById('brush-strength-slider').value = mode === 'smudge'
    ? Math.round(sketchEngine.smudgeStrength * 100)
    : Math.round(sketchEngine.opacity * 100);
  document.getElementById('brush-opacity-wrap').classList.toggle('hidden', mode === 'eraser');
  canvasCtrl.renderAll();
  updateContextBars();
}

document.querySelectorAll('.dock-btn').forEach((btn) => {
  btn.onclick = () => setToolMode(btn.dataset.tool);
});

document.getElementById('btn-collapse-dock').onclick = () => {
  document.getElementById('dock-panel').classList.add('hidden');
  document.getElementById('btn-expand-dock').classList.remove('hidden');
  document.getElementById('context-bars').style.bottom = 'calc(env(safe-area-inset-bottom, 0px) + 46px)';
};

document.getElementById('btn-expand-dock').onclick = () => {
  document.getElementById('dock-panel').classList.remove('hidden');
  document.getElementById('btn-expand-dock').classList.add('hidden');
  document.getElementById('context-bars').style.bottom = 'calc(env(safe-area-inset-bottom, 0px) + 92px)';
};

function updateEyedropperBar(hex) {
  document.getElementById('eyedrop-swatch').style.background = hex;
  document.getElementById('eyedrop-info').textContent = `${hex} · ${luminancePercent(hex)}%`;
}

async function updateContextBars() {
  const barSel = document.getElementById('bar-selected-card');
  const barDraw = document.getElementById('bar-drawing');
  const barEye = document.getElementById('bar-eyedropper');
  const barMulti = document.getElementById('bar-multiselect');

  barSel.classList.add('hidden');
  barDraw.classList.add('hidden');
  barEye.classList.add('hidden');
  barMulti.classList.add('hidden');

  if (state.toolMode === 'brush' || state.toolMode === 'smudge' || state.toolMode === 'eraser') {
    barDraw.classList.remove('hidden');
    return;
  }
  if (state.toolMode === 'eyedropper') {
    updateEyedropperBar(sketchEngine.color);
    barEye.classList.remove('hidden');
    return;
  }
  if (state.multiSelect && state.selectedIds.size > 0) {
    document.getElementById('multi-count-label').textContent = `${state.selectedIds.size}장 선택됨`;
    barMulti.classList.remove('hidden');
    return;
  }

  const board = getActiveBoard();
  if (state.toolMode === 'arrange' && board && state.selectedIds.size === 1) {
    const id = [...state.selectedIds][0];
    const item = board.items.find((i) => i.id === id);
    if (item) {
      barSel.classList.remove('hidden');
      document.getElementById('ctx-edit-3d').classList.toggle('hidden', !item.linked3DScene);
      const processed = await canvasCtrl.getProcessedImageDataURL(item, board.isGlobalGrayscale);
      document.getElementById('procreate-drag-thumb').src = processed.dataUrl;
    }
  }
}

// Selected Card Quick Actions
function getPrimarySelectedItem() {
  const b = getActiveBoard();
  if (!b || state.selectedIds.size === 0) return null;
  const id = [...state.selectedIds][0];
  return b.items.find((i) => i.id === id) || null;
}

document.getElementById('ctx-edit-3d').onclick = () => {
  const item = getPrimarySelectedItem();
  if (!item?.linked3DScene) return;
  state.editing3DItemId = item.id;
  if (item.linked3DScene.type === 'perspective') {
    state.perspectiveState = JSON.parse(JSON.stringify(item.linked3DScene.state));
    state.selectedBlockId = state.perspectiveState.blocks[0]?.id || null;
    openAuxSheet('perspective');
  } else {
    state.poseState = JSON.parse(JSON.stringify(item.linked3DScene.state));
    openAuxSheet('pose');
  }
};

document.getElementById('ctx-flip').onclick = () => {
  const item = getPrimarySelectedItem();
  if (!item) return;
  item.flipH = !item.flipH;
  scheduleBoardSave(true);
};

document.getElementById('ctx-gray').onclick = () => {
  const item = getPrimarySelectedItem();
  if (!item) return;
  item.isGrayscale = !item.isGrayscale;
  scheduleBoardSave(true);
};

document.getElementById('ctx-palette').onclick = async () => {
  const item = getPrimarySelectedItem();
  if (!item) return;
  await extractPaletteForItems([item]);
  openAuxSheet('palette');
};

document.getElementById('ctx-delete').onclick = () => {
  const board = getActiveBoard();
  if (!board || !state.selectedIds.size) return;
  board.items = board.items.filter((i) => !state.selectedIds.has(i.id));
  state.selectedIds = new Set();
  scheduleBoardSave(true);
};

document.getElementById('ctx-inspect').onclick = () => {
  const item = getPrimarySelectedItem();
  if (item) openInspectorSheet(item);
};

// Drawing Bar Controls
document.getElementById('brush-color-input').oninput = (e) => {
  sketchEngine.color = e.target.value.toUpperCase();
};
document.getElementById('brush-size-slider').oninput = (e) => {
  sketchEngine.brushSize = Number(e.target.value);
};
document.getElementById('brush-strength-slider').oninput = (e) => {
  const v = Number(e.target.value) / 100;
  if (state.toolMode === 'smudge') sketchEngine.smudgeStrength = v;
  else sketchEngine.opacity = v;
};
document.getElementById('btn-undo').onclick = () => { if (!sketchEngine.undo()) showToast('되돌릴 내역이 없습니다.'); };
document.getElementById('btn-redo').onclick = () => { if (!sketchEngine.redo()) showToast('복구할 내역이 없습니다.'); };
document.getElementById('btn-clear-sketch').onclick = () => {
  if (confirm('캔버스의 스케치와 조색 내용을 모두 지울까요?')) sketchEngine.clearAll();
};

// Eyedropper Bar Controls
document.getElementById('btn-copy-hex').onclick = () => {
  navigator.clipboard?.writeText(sketchEngine.color).catch(() => {});
  showToast(`${sketchEngine.color} 복사됨`);
};
document.getElementById('btn-save-color').onclick = () => {
  const board = getActiveBoard();
  if (!board) return;
  if (!board.palettes.length) {
    board.palettes.unshift({ id: uid(), name: '스포이드 팔레트', colors: [sketchEngine.color] });
  } else if (board.palettes[0].colors.length < 30) {
    board.palettes[0].colors.push(sketchEngine.color);
  }
  scheduleBoardSave(false);
  showToast(`${sketchEngine.color} 팔레트에 저장됨`);
};
document.getElementById('btn-use-brush').onclick = () => setToolMode('brush');

// Multi-Select Controls
document.getElementById('btn-multi-palette').onclick = async () => {
  const board = getActiveBoard();
  if (!board) return;
  const items = board.items.filter((i) => state.selectedIds.has(i.id));
  await extractPaletteForItems(items);
  state.multiSelect = false;
  updateContextBars();
  openAuxSheet('palette');
};
document.getElementById('btn-multi-done').onclick = () => {
  state.multiSelect = false;
  updateContextBars();
};

// --- Image Inspector Sheet (Grayscale, Posterize, Flip, Grid, Non-destructive Crop, Lock, Rotation) ---

function openInspectorSheet(item) {
  const sheet = document.getElementById('inspector-sheet');
  const body = document.getElementById('inspector-content');
  sheet.classList.remove('hidden');

  const render = () => {
    const crop = item.crop || { x: 0, y: 0, w: 1, h: 1 };
    item.crop = crop;
    body.innerHTML = `
      <div class="panel-stack">
        <div class="panel-card">
          <div class="panel-title">명도 체크 & 반전</div>
          <div class="panel-row">
            <button id="insp-gray" class="secondary-btn">${item.isGrayscale ? '흑백: 켜짐' : '흑백: 꺼짐'}</button>
            <button id="insp-fliph" class="secondary-btn">${item.flipH ? '좌우반전: 켜짐' : '좌우반전'}</button>
            <button id="insp-flipv" class="secondary-btn">${item.flipV ? '상하반전: 켜짐' : '상하반전'}</button>
          </div>
          <div class="panel-sub">명도 단계화 (포스터라이즈)</div>
          <div class="seg-bar">
            ${[0, 3, 4, 5, 6].map((lv) => `<button class="seg-btn ${item.posterize === lv ? 'active' : ''}" data-post="${lv}">${lv === 0 ? '끄기' : lv + '단계'}</button>`).join('')}
          </div>
        </div>

        <div class="panel-card">
          <div class="panel-title">그리드 오버레이</div>
          <div class="seg-bar">
            ${[['none', '없음'], ['square', '모사선'], ['thirds', '삼분법'], ['perspective', '투시선']].map(([m, label]) =>
              `<button class="seg-btn ${item.gridMode === m ? 'active' : ''}" data-grid="${m}">${label}</button>`
            ).join('')}
          </div>
          ${item.gridMode === 'square' ? `
            <div class="slider-row">
              <span>분할 수</span>
              <input id="insp-div" type="range" min="2" max="12" value="${item.gridDivisions || 4}" />
              <span class="slider-val">${item.gridDivisions || 4}x${item.gridDivisions || 4}</span>
            </div>
          ` : ''}
        </div>

        <div class="panel-card">
          <div class="panel-row">
            <span class="panel-title">비파괴 크롭 (부분 확대)</span>
            <button id="insp-crop-reset" class="mini-btn">원본 복원</button>
          </div>
          <div class="slider-row"><span>좌측</span><input id="crop-x" type="range" min="0" max="80" value="${Math.round(crop.x * 100)}" /><span class="slider-val">${Math.round(crop.x * 100)}%</span></div>
          <div class="slider-row"><span>상단</span><input id="crop-y" type="range" min="0" max="80" value="${Math.round(crop.y * 100)}" /><span class="slider-val">${Math.round(crop.y * 100)}%</span></div>
          <div class="slider-row"><span>너비</span><input id="crop-w" type="range" min="15" max="${Math.round((1 - crop.x) * 100)}" value="${Math.round(crop.w * 100)}" /><span class="slider-val">${Math.round(crop.w * 100)}%</span></div>
          <div class="slider-row"><span>높이</span><input id="crop-h" type="range" min="15" max="${Math.round((1 - crop.y) * 100)}" value="${Math.round(crop.h * 100)}" /><span class="slider-val">${Math.round(crop.h * 100)}%</span></div>
        </div>

        <div class="panel-card">
          <div class="panel-title">회전 & 잠금</div>
          <div class="slider-row"><span>회전 각도</span><input id="insp-rot" type="range" min="-180" max="180" value="${Math.round(item.rotation || 0)}" /><span class="slider-val">${Math.round(item.rotation || 0)}°</span></div>
          <div class="panel-row">
            <button id="insp-rot-reset" class="secondary-btn">회전 0°</button>
            <button id="insp-lock" class="secondary-btn">${item.isLocked ? '위치 잠금: 켜짐' : '위치 잠금: 꺼짐'}</button>
          </div>
        </div>
      </div>
    `;

    body.querySelector('#insp-gray').onclick = () => { item.isGrayscale = !item.isGrayscale; scheduleBoardSave(true); render(); };
    body.querySelector('#insp-fliph').onclick = () => { item.flipH = !item.flipH; scheduleBoardSave(true); render(); };
    body.querySelector('#insp-flipv').onclick = () => { item.flipV = !item.flipV; scheduleBoardSave(true); render(); };
    body.querySelectorAll('[data-post]').forEach((b) => {
      b.onclick = () => { item.posterize = Number(b.dataset.post); scheduleBoardSave(true); render(); };
    });
    body.querySelectorAll('[data-grid]').forEach((b) => {
      b.onclick = () => { item.gridMode = b.dataset.grid; scheduleBoardSave(true); render(); };
    });
    const divSlider = body.querySelector('#insp-div');
    if (divSlider) divSlider.oninput = (e) => { item.gridDivisions = Number(e.target.value); scheduleBoardSave(true); render(); };

    body.querySelector('#crop-x').oninput = (e) => {
      crop.x = Number(e.target.value) / 100;
      if (crop.x + crop.w > 1) crop.w = Math.max(0.15, 1 - crop.x);
      scheduleBoardSave(true); render();
    };
    body.querySelector('#crop-y').oninput = (e) => {
      crop.y = Number(e.target.value) / 100;
      if (crop.y + crop.h > 1) crop.h = Math.max(0.15, 1 - crop.y);
      scheduleBoardSave(true); render();
    };
    body.querySelector('#crop-w').oninput = (e) => { crop.w = Number(e.target.value) / 100; scheduleBoardSave(true); render(); };
    body.querySelector('#crop-h').oninput = (e) => { crop.h = Number(e.target.value) / 100; scheduleBoardSave(true); render(); };
    body.querySelector('#insp-crop-reset').onclick = () => { item.crop = { x: 0, y: 0, w: 1, h: 1 }; scheduleBoardSave(true); render(); };

    body.querySelector('#insp-rot').oninput = (e) => { item.rotation = Number(e.target.value); scheduleBoardSave(true); body.querySelector('#insp-rot').nextElementSibling.textContent = `${item.rotation}°`; };
    body.querySelector('#insp-rot-reset').onclick = () => { item.rotation = 0; scheduleBoardSave(true); render(); };
    body.querySelector('#insp-lock').onclick = () => { item.isLocked = !item.isLocked; scheduleBoardSave(true); render(); };
  };
  render();
}

document.getElementById('btn-close-inspector').onclick = () => {
  document.getElementById('inspector-sheet').classList.add('hidden');
};

// --- Auxiliary Studio Sheet (3D Perspective, 3D Pose, Palette, Online Ref, Croquis) ---

function disposeActiveAux() {
  if (activeViewport3D) {
    activeViewport3D.dispose();
    activeViewport3D = null;
  }
  croquis.stop();
}

function openAuxSheet(tab) {
  disposeActiveAux();
  state.activeAuxTab = tab;
  document.getElementById('aux-sheet').classList.remove('hidden');
  document.querySelectorAll('.sheet-tab').forEach((b) => {
    b.classList.toggle('active', b.dataset.aux === tab);
  });

  if (tab === 'perspective') renderPerspectiveSheet();
  else if (tab === 'pose') renderPoseSheet();
  else if (tab === 'palette') renderPaletteSheet();
  else if (tab === 'online') renderOnlineSheet();
  else if (tab === 'croquis') renderCroquisSheet();
}

document.querySelectorAll('.aux-btn, .sheet-tab').forEach((btn) => {
  btn.onclick = () => {
    if (btn.classList.contains('aux-btn')) state.editing3DItemId = null;
    openAuxSheet(btn.dataset.aux);
  };
});

document.getElementById('btn-close-aux').onclick = () => {
  disposeActiveAux();
  state.editing3DItemId = null;
  document.getElementById('aux-sheet').classList.add('hidden');
};

// 1. 3D Perspective & Landscape Blockout Sheet
function renderPerspectiveSheet() {
  const body = document.getElementById('aux-content');
  const ps = state.perspectiveState;
  if (!state.selectedBlockId || !ps.blocks.some((b) => b.id === state.selectedBlockId)) {
    state.selectedBlockId = ps.blocks[0]?.id || null;
  }

  body.innerHTML = `
    <div class="panel-stack">
      <div class="panel-row">
        <div class="ctx-actions">
          <button id="p3d-preset-castle" class="secondary-btn">판타지 성채</button>
          <button id="p3d-preset-empty" class="secondary-btn">빈 스테이지</button>
        </div>
        <button id="p3d-send-canvas" class="primary-btn">${state.editing3DItemId ? '3D 카드 업데이트' : '캔버스에 올리기'}</button>
      </div>
      <div id="p3d-viewport" class="viewport-3d">
        <span class="viewport-3d-hint">드래그: 회전 · 두 손가락: 이동/줌 · 탭: 도형 선택</span>
      </div>
      <div class="seg-bar">
        <button class="seg-btn ${state.perspectiveSection === 'blocks' ? 'active' : ''}" data-psec="blocks">도형 (${ps.blocks.length}/${MAX_BLOCKS})</button>
        <button class="seg-btn ${state.perspectiveSection === 'camera' ? 'active' : ''}" data-psec="camera">화각·투시 (${ps.focalLengthMM}mm)</button>
        <button class="seg-btn ${state.perspectiveSection === 'light' ? 'active' : ''}" data-psec="light">광원·안개</button>
      </div>
      <div id="p3d-controls"></div>
    </div>
  `;

  activeViewport3D = new PerspectiveViewport3D(body.querySelector('#p3d-viewport'), (blockId) => {
    state.selectedBlockId = blockId;
    activeViewport3D.sync(state.perspectiveState, state.selectedBlockId);
    renderPerspectiveControls();
  });
  activeViewport3D.sync(ps, state.selectedBlockId);

  body.querySelector('#p3d-preset-castle').onclick = () => {
    state.perspectiveState = createFantasyCastlePreset();
    state.selectedBlockId = state.perspectiveState.blocks[0]?.id || null;
    renderPerspectiveSheet();
  };
  body.querySelector('#p3d-preset-empty').onclick = () => {
    state.perspectiveState = createEmptyPerspectivePreset();
    state.selectedBlockId = state.perspectiveState.blocks[0]?.id || null;
    renderPerspectiveSheet();
  };
  body.querySelector('#p3d-send-canvas').onclick = () => {
    const snap = activeViewport3D.snapshotDataURL();
    const copyState = JSON.parse(JSON.stringify(state.perspectiveState));
    const linked = { type: 'perspective', state: copyState };
    const board = getActiveBoard();

    if (state.editing3DItemId && board) {
      const target = board.items.find((i) => i.id === state.editing3DItemId);
      if (target) {
        target.src = snap;
        target.linked3DScene = linked;
        canvasCtrl.clearFilterCache();
        scheduleBoardSave(true);
        showToast('3D 투시 카드를 업데이트했습니다.');
      }
    } else {
      addSingleImageToCanvas(snap, 640, 490, `3D 투시 (${copyState.focalLengthMM}mm)`, linked);
      showToast('3D 투시 장면을 캔버스에 올렸습니다. 위에서 스케치도 가능합니다.');
    }
    disposeActiveAux();
    state.editing3DItemId = null;
    document.getElementById('aux-sheet').classList.add('hidden');
  };

  body.querySelectorAll('[data-psec]').forEach((b) => {
    b.onclick = () => {
      state.perspectiveSection = b.dataset.psec;
      body.querySelectorAll('[data-psec]').forEach((x) => x.classList.toggle('active', x === b));
      renderPerspectiveControls();
    };
  });

  function renderPerspectiveControls() {
    const ctrl = body.querySelector('#p3d-controls');
    const cur = state.perspectiveState;

    if (state.perspectiveSection === 'blocks') {
      const sel = cur.blocks.find((b) => b.id === state.selectedBlockId);
      ctrl.innerHTML = `
        <div class="panel-card">
          <div class="seg-bar">
            <button class="secondary-btn" data-add-shape="box">+ 직육면체</button>
            <button class="secondary-btn" data-add-shape="cylinder">+ 원기둥</button>
            <button class="secondary-btn" data-add-shape="cone">+ 봉우리</button>
            <button class="secondary-btn" data-add-shape="ramp">+ 경사</button>
          </div>
          <div class="chip-scroll">
            ${cur.blocks.map((b) => `<button class="chip-sel ${b.id === state.selectedBlockId ? 'active' : ''}" data-sel-block="${b.id}">${escapeHtml(b.name)}</button>`).join('')}
          </div>
          ${sel ? `
            <div class="panel-row">
              <span class="panel-title">${escapeHtml(sel.name)}</span>
              <div class="ctx-actions">
                <button id="blk-ground" class="mini-btn">바닥 맞춤</button>
                <button id="blk-dup" class="mini-btn">복제</button>
                <button id="blk-del" class="mini-btn danger">삭제</button>
              </div>
            </div>
            ${sliderHtml('blk-px', '위치 X', -20, 20, 0.2, sel.posX, '')}
            ${sliderHtml('blk-py', '위치 Y', 0, 20, 0.2, sel.posY, '')}
            ${sliderHtml('blk-pz', '위치 Z', -25, 15, 0.2, sel.posZ, '')}
            ${sliderHtml('blk-sx', '가로 W', 0.4, 18, 0.2, sel.scaleX, '')}
            ${sliderHtml('blk-sy', '높이 H', 0.4, 22, 0.2, sel.scaleY, '')}
            ${sliderHtml('blk-sz', '깊이 D', 0.4, 18, 0.2, sel.scaleZ, '')}
            ${sliderHtml('blk-ry', '회전 Y', -180, 180, 1, sel.rotY, '°')}
          ` : '<div class="panel-sub">위 버튼으로 도형을 추가하세요.</div>'}
        </div>
      `;

      ctrl.querySelectorAll('[data-add-shape]').forEach((b) => {
        b.onclick = () => {
          if (cur.blocks.length >= MAX_BLOCKS) { showToast(`최대 ${MAX_BLOCKS}개까지 배치할 수 있습니다.`); return; }
          const shape = b.dataset.addShape;
          const names = { box: '직육면체', cylinder: '원기둥', cone: '봉우리', ramp: '경사면' };
          const idx = cur.blocks.length + 1;
          const nb = { id: uid(), name: `${names[shape]} ${idx}`, shape, posX: ((idx % 5) - 2) * 2.2, posY: 1.5, posZ: -Math.floor(idx / 5) * 3, scaleX: 2.2, scaleY: 3.0, scaleZ: 2.2, rotY: 0, color: '#c5ccd6' };
          cur.blocks.push(nb);
          state.selectedBlockId = nb.id;
          activeViewport3D.sync(cur, state.selectedBlockId);
          renderPerspectiveControls();
        };
      });

      ctrl.querySelectorAll('[data-sel-block]').forEach((b) => {
        b.onclick = () => {
          state.selectedBlockId = b.dataset.selBlock;
          activeViewport3D.sync(cur, state.selectedBlockId);
          renderPerspectiveControls();
        };
      });

      if (sel) {
        bindSlider(ctrl, 'blk-px', (v) => { sel.posX = v; activeViewport3D.sync(cur, sel.id); }, '');
        bindSlider(ctrl, 'blk-py', (v) => { sel.posY = v; activeViewport3D.sync(cur, sel.id); }, '');
        bindSlider(ctrl, 'blk-pz', (v) => { sel.posZ = v; activeViewport3D.sync(cur, sel.id); }, '');
        bindSlider(ctrl, 'blk-sx', (v) => { sel.scaleX = v; activeViewport3D.sync(cur, sel.id); }, '');
        bindSlider(ctrl, 'blk-sy', (v) => { sel.scaleY = v; activeViewport3D.sync(cur, sel.id); }, '');
        bindSlider(ctrl, 'blk-sz', (v) => { sel.scaleZ = v; activeViewport3D.sync(cur, sel.id); }, '');
        bindSlider(ctrl, 'blk-ry', (v) => { sel.rotY = v; activeViewport3D.sync(cur, sel.id); }, '°');

        ctrl.querySelector('#blk-ground').onclick = () => { sel.posY = sel.scaleY * 0.5; activeViewport3D.sync(cur, sel.id); renderPerspectiveControls(); };
        ctrl.querySelector('#blk-dup').onclick = () => {
          if (cur.blocks.length >= MAX_BLOCKS) return;
          const dup = { ...sel, id: uid(), name: sel.name + ' 복사', posX: sel.posX + 2 };
          cur.blocks.push(dup);
          state.selectedBlockId = dup.id;
          activeViewport3D.sync(cur, dup.id);
          renderPerspectiveControls();
        };
        ctrl.querySelector('#blk-del').onclick = () => {
          cur.blocks = cur.blocks.filter((x) => x.id !== sel.id);
          state.selectedBlockId = cur.blocks[0]?.id || null;
          activeViewport3D.sync(cur, state.selectedBlockId);
          renderPerspectiveControls();
        };
      }
    } else if (state.perspectiveSection === 'camera') {
      ctrl.innerHTML = `
        <div class="panel-card">
          <div class="panel-title">렌즈 화각 (35mm 환산 초점거리)</div>
          <div class="seg-bar">
            ${[14, 24, 35, 50, 85].map((mm) => `<button class="seg-btn ${Math.abs(cur.focalLengthMM - mm) < 1 ? 'active' : ''}" data-mm="${mm}">${mm}mm</button>`).join('')}
          </div>
          ${sliderHtml('cam-fov', '화각 미세', 12, 100, 1, cur.focalLengthMM, 'mm')}
          <div class="panel-row"><span class="panel-sub">원근 바닥 그리드</span><button id="tog-grid" class="secondary-btn">${cur.showGrid ? '켜짐' : '꺼짐'}</button></div>
          ${sliderHtml('cam-gsp', '그리드 간격', 1, 6, 0.5, cur.gridSpacing, 'm')}
          <div class="panel-row"><span class="panel-sub">지평선 (Eye Level)</span><button id="tog-hor" class="secondary-btn">${cur.showHorizon ? '켜짐' : '꺼짐'}</button></div>
          <div class="panel-row"><span class="panel-sub">선택 도형 소실점 연장선</span><button id="tog-vp" class="secondary-btn">${cur.showVanishingLines ? '켜짐' : '꺼짐'}</button></div>
          <div class="panel-row"><span class="panel-sub">1.7m 사람 스케일 기준</span><button id="tog-human" class="secondary-btn">${cur.showHumanScale ? '켜짐' : '꺼짐'}</button></div>
        </div>
      `;
      ctrl.querySelectorAll('[data-mm]').forEach((b) => {
        b.onclick = () => { cur.focalLengthMM = Number(b.dataset.mm); activeViewport3D.sync(cur, state.selectedBlockId); renderPerspectiveControls(); };
      });
      bindSlider(ctrl, 'cam-fov', (v) => { cur.focalLengthMM = v; activeViewport3D.sync(cur, state.selectedBlockId); }, 'mm');
      bindSlider(ctrl, 'cam-gsp', (v) => { cur.gridSpacing = v; activeViewport3D.sync(cur, state.selectedBlockId); }, 'm');
      ctrl.querySelector('#tog-grid').onclick = () => { cur.showGrid = !cur.showGrid; activeViewport3D.sync(cur, state.selectedBlockId); renderPerspectiveControls(); };
      ctrl.querySelector('#tog-hor').onclick = () => { cur.showHorizon = !cur.showHorizon; activeViewport3D.sync(cur, state.selectedBlockId); renderPerspectiveControls(); };
      ctrl.querySelector('#tog-vp').onclick = () => { cur.showVanishingLines = !cur.showVanishingLines; activeViewport3D.sync(cur, state.selectedBlockId); renderPerspectiveControls(); };
      ctrl.querySelector('#tog-human').onclick = () => { cur.showHumanScale = !cur.showHumanScale; activeViewport3D.sync(cur, state.selectedBlockId); renderPerspectiveControls(); };
    } else {
      ctrl.innerHTML = `
        <div class="panel-card">
          <div class="panel-title">태양 광원 & 대기 원근(안개)</div>
          ${sliderHtml('l-az', '광원 방위', -180, 180, 1, cur.light.azimuth, '°')}
          ${sliderHtml('l-el', '태양 고도', 5, 85, 1, cur.light.elevation, '°')}
          ${sliderHtml('l-int', '주광 강도', 0.4, 4.0, 0.1, cur.light.intensity, '')}
          ${sliderHtml('l-amb', '환경광', 0.1, 1.5, 0.05, cur.light.ambient, '')}
          <div class="panel-row"><span class="panel-sub">대기 원근 안개 (근·중·원경)</span><button id="tog-fog" class="secondary-btn">${cur.light.fogEnabled ? '켜짐' : '꺼짐'}</button></div>
          ${cur.light.fogEnabled ? `
            ${sliderHtml('l-fs', '안개 시작', 5, 45, 1, cur.light.fogStart, 'm')}
            ${sliderHtml('l-fe', '안개 최대', 20, 100, 1, cur.light.fogEnd, 'm')}
          ` : ''}
        </div>
      `;
      bindSlider(ctrl, 'l-az', (v) => { cur.light.azimuth = v; activeViewport3D.sync(cur, state.selectedBlockId); }, '°');
      bindSlider(ctrl, 'l-el', (v) => { cur.light.elevation = v; activeViewport3D.sync(cur, state.selectedBlockId); }, '°');
      bindSlider(ctrl, 'l-int', (v) => { cur.light.intensity = v; activeViewport3D.sync(cur, state.selectedBlockId); }, '');
      bindSlider(ctrl, 'l-amb', (v) => { cur.light.ambient = v; activeViewport3D.sync(cur, state.selectedBlockId); }, '');
      ctrl.querySelector('#tog-fog').onclick = () => { cur.light.fogEnabled = !cur.light.fogEnabled; activeViewport3D.sync(cur, state.selectedBlockId); renderPerspectiveControls(); };
      if (cur.light.fogEnabled) {
        bindSlider(ctrl, 'l-fs', (v) => { cur.light.fogStart = v; activeViewport3D.sync(cur, state.selectedBlockId); }, 'm');
        bindSlider(ctrl, 'l-fe', (v) => { cur.light.fogEnd = v; activeViewport3D.sync(cur, state.selectedBlockId); }, 'm');
      }
    }
  }
  renderPerspectiveControls();
}

// 2. Articulated 3D Pose Studio Sheet (Head, Full Body, Hand)
function renderPoseSheet() {
  const body = document.getElementById('aux-content');
  const ps = state.poseState;
  const descs = getJointDescriptors(ps.modelKind);
  if (!descs.some((d) => d.id === state.selectedJointId)) {
    state.selectedJointId = descs[0].id;
  }

  body.innerHTML = `
    <div class="panel-stack">
      <div class="panel-row">
        <div class="seg-bar" style="flex:1;">
          <button class="seg-btn ${ps.modelKind === 'head' ? 'active' : ''}" data-mk="head">두상</button>
          <button class="seg-btn ${ps.modelKind === 'fullBody' ? 'active' : ''}" data-mk="fullBody">몸 전체</button>
          <button class="seg-btn ${ps.modelKind === 'hand' ? 'active' : ''}" data-mk="hand">손</button>
        </div>
        <button id="pose-send-canvas" class="primary-btn">${state.editing3DItemId ? '업데이트' : '캔버스에 올리기'}</button>
      </div>
      <div id="pose-viewport" class="viewport-3d">
        <span class="viewport-3d-hint">관절 부위 탭: 선택 · 드래그: 카메라 회전</span>
      </div>
      <div class="panel-row">
        <div class="seg-bar" style="flex:1;">
          <button class="seg-btn ${!state.poseLightMode ? 'active' : ''}" id="pose-tab-joint">관절 조작</button>
          <button class="seg-btn ${state.poseLightMode ? 'active' : ''}" id="pose-tab-light">광원 조절</button>
        </div>
        <button id="pose-preset-btn" class="secondary-btn">포즈 프리셋</button>
      </div>
      <div id="pose-controls"></div>
    </div>
  `;

  activeViewport3D = new PoseViewport3D(body.querySelector('#pose-viewport'), (jointId) => {
    state.selectedJointId = jointId;
    state.poseLightMode = false;
    activeViewport3D.sync(state.poseState, state.selectedJointId);
    renderPoseControls();
  });
  activeViewport3D.sync(ps, state.selectedJointId);

  body.querySelectorAll('[data-mk]').forEach((b) => {
    b.onclick = () => {
      state.poseState = createDefaultPoseState(b.dataset.mk);
      state.selectedJointId = getJointDescriptors(b.dataset.mk)[0].id;
      renderPoseSheet();
    };
  });

  body.querySelector('#pose-tab-joint').onclick = () => { state.poseLightMode = false; renderPoseControls(); };
  body.querySelector('#pose-tab-light').onclick = () => { state.poseLightMode = true; renderPoseControls(); };

  body.querySelector('#pose-preset-btn').onclick = () => {
    applyNextPosePreset();
    activeViewport3D.sync(state.poseState, state.selectedJointId);
    renderPoseControls();
  };

  body.querySelector('#pose-send-canvas').onclick = () => {
    const snap = activeViewport3D.snapshotDataURL();
    const copyState = JSON.parse(JSON.stringify(state.poseState));
    const linked = { type: 'pose', state: copyState };
    const board = getActiveBoard();
    const labels = { head: '두상', fullBody: '몸 전체', hand: '손' };

    if (state.editing3DItemId && board) {
      const target = board.items.find((i) => i.id === state.editing3DItemId);
      if (target) {
        target.src = snap;
        target.linked3DScene = linked;
        canvasCtrl.clearFilterCache();
        scheduleBoardSave(true);
        showToast('3D 포즈 카드를 업데이트했습니다.');
      }
    } else {
      addSingleImageToCanvas(snap, 640, 490, `3D ${labels[copyState.modelKind]} 포즈`, linked);
      showToast(`3D ${labels[copyState.modelKind]} 장면을 캔버스에 올렸습니다.`);
    }
    disposeActiveAux();
    state.editing3DItemId = null;
    document.getElementById('aux-sheet').classList.add('hidden');
  };

  function renderPoseControls() {
    const ctrl = body.querySelector('#pose-controls');
    const cur = state.poseState;
    body.querySelector('#pose-tab-joint').classList.toggle('active', !state.poseLightMode);
    body.querySelector('#pose-tab-light').classList.toggle('active', state.poseLightMode);

    if (state.poseLightMode) {
      ctrl.innerHTML = `
        <div class="panel-card">
          <div class="panel-title">3D 조명 위치 조절</div>
          ${sliderHtml('pl-az', '광원 수평', -180, 180, 1, cur.light.azimuth, '°')}
          ${sliderHtml('pl-el', '광원 높이', -30, 85, 1, cur.light.elevation, '°')}
          ${sliderHtml('pl-int', '주광 강도', 0.4, 4.0, 0.1, cur.light.intensity, '')}
          ${sliderHtml('pl-amb', '환경광', 0.1, 1.5, 0.05, cur.light.ambient, '')}
        </div>
      `;
      bindSlider(ctrl, 'pl-az', (v) => { cur.light.azimuth = v; activeViewport3D.sync(cur, state.selectedJointId); }, '°');
      bindSlider(ctrl, 'pl-el', (v) => { cur.light.elevation = v; activeViewport3D.sync(cur, state.selectedJointId); }, '°');
      bindSlider(ctrl, 'pl-int', (v) => { cur.light.intensity = v; activeViewport3D.sync(cur, state.selectedJointId); }, '');
      bindSlider(ctrl, 'pl-amb', (v) => { cur.light.ambient = v; activeViewport3D.sync(cur, state.selectedJointId); }, '');
      return;
    }

    const list = getJointDescriptors(cur.modelKind);
    const active = list.find((d) => d.id === state.selectedJointId) || list[0];
    const ang = cur.joints[active.id] || { x: 0, y: 0, z: 0 };

    ctrl.innerHTML = `
      <div class="panel-card">
        <div class="chip-scroll">
          ${list.map((d) => `<button class="chip-sel ${d.id === active.id ? 'active' : ''}" data-jid="${d.id}">${d.name}</button>`).join('')}
        </div>
        <div class="panel-row">
          <span class="panel-title">선택 관절: ${active.name}</span>
          <button id="j-reset" class="mini-btn">관절 초기화</button>
        </div>
        ${active.x[0] < active.x[1] ? sliderHtml('j-x', '앞뒤 굽힘 X', active.x[0], active.x[1], 1, ang.x, '°') : ''}
        ${active.y[0] < active.y[1] ? sliderHtml('j-y', '좌우 비틀기 Y', active.y[0], active.y[1], 1, ang.y, '°') : ''}
        ${active.z[0] < active.z[1] ? sliderHtml('j-z', '기울임·벌림 Z', active.z[0], active.z[1], 1, ang.z, '°') : ''}
      </div>
    `;

    ctrl.querySelectorAll('[data-jid]').forEach((b) => {
      b.onclick = () => {
        state.selectedJointId = b.dataset.jid;
        activeViewport3D.sync(cur, state.selectedJointId);
        renderPoseControls();
      };
    });
    ctrl.querySelector('#j-reset').onclick = () => {
      cur.joints[active.id] = { x: 0, y: 0, z: 0 };
      activeViewport3D.sync(cur, active.id);
      renderPoseControls();
    };
    const setAxis = (axis, v) => {
      const a = cur.joints[active.id] || { x: 0, y: 0, z: 0 };
      a[axis] = v;
      cur.joints[active.id] = a;
      activeViewport3D.sync(cur, active.id);
    };
    if (active.x[0] < active.x[1]) bindSlider(ctrl, 'j-x', (v) => setAxis('x', v), '°');
    if (active.y[0] < active.y[1]) bindSlider(ctrl, 'j-y', (v) => setAxis('y', v), '°');
    if (active.z[0] < active.z[1]) bindSlider(ctrl, 'j-z', (v) => setAxis('z', v), '°');
  }
  renderPoseControls();
}

let posePresetCounter = 0;
function applyNextPosePreset() {
  posePresetCounter++;
  const k = state.poseState.modelKind;
  if (k === 'head') {
    const presets = [
      { label: '정면 초기화', j: {} },
      { label: '3/4 각도', j: { neck: { x: 8, y: -28, z: -6 }, head: { x: 6, y: -10, z: 5 } } },
      { label: '위 올려다보기', j: { neck: { x: -22, y: 12, z: 0 }, head: { x: -16, y: 0, z: 0 } } }
    ];
    const p = presets[posePresetCounter % presets.length];
    state.poseState.joints = JSON.parse(JSON.stringify(p.j));
    showToast(`포즈: ${p.label}`);
  } else if (k === 'hand') {
    const presets = [
      { label: '손 펼치기', j: {} },
      {
        label: '주먹 쥐기',
        j: {
          index1: { x: 82, y: 0, z: 0 }, index2: { x: 95, y: 0, z: 0 }, index3: { x: 70, y: 0, z: 0 },
          middle1: { x: 82, y: 0, z: 0 }, middle2: { x: 95, y: 0, z: 0 }, middle3: { x: 70, y: 0, z: 0 },
          ring1: { x: 82, y: 0, z: 0 }, ring2: { x: 95, y: 0, z: 0 }, ring3: { x: 70, y: 0, z: 0 },
          pinky1: { x: 82, y: 0, z: 0 }, pinky2: { x: 95, y: 0, z: 0 }, pinky3: { x: 70, y: 0, z: 0 },
          thumb1: { x: 45, y: 40, z: -20 }, thumb2: { x: 55, y: 0, z: 0 }
        }
      },
      {
        label: '검지 가리키기',
        j: {
          middle1: { x: 82, y: 0, z: 0 }, middle2: { x: 95, y: 0, z: 0 }, middle3: { x: 65, y: 0, z: 0 },
          ring1: { x: 82, y: 0, z: 0 }, ring2: { x: 95, y: 0, z: 0 }, ring3: { x: 65, y: 0, z: 0 },
          pinky1: { x: 82, y: 0, z: 0 }, pinky2: { x: 95, y: 0, z: 0 }, pinky3: { x: 65, y: 0, z: 0 },
          thumb1: { x: 35, y: 32, z: -15 }, thumb2: { x: 40, y: 0, z: 0 }
        }
      }
    ];
    const p = presets[posePresetCounter % presets.length];
    state.poseState.joints = JSON.parse(JSON.stringify(p.j));
    showToast(`손 포즈: ${p.label}`);
  } else {
    const presets = [
      { label: '기본 서기', j: { lShoulder: { x: 0, y: 0, z: -12 }, rShoulder: { x: 0, y: 0, z: 12 } } },
      {
        label: '역동적 액션',
        j: {
          spine: { x: 15, y: -18, z: -6 },
          lShoulder: { x: -85, y: 20, z: -35 }, lElbow: { x: -75, y: 0, z: 0 },
          rShoulder: { x: 35, y: -15, z: 25 }, rElbow: { x: -55, y: 0, z: 0 },
          lHip: { x: -45, y: 0, z: -12 }, lKnee: { x: 55, y: 0, z: 0 },
          rHip: { x: 28, y: 0, z: 10 }, rKnee: { x: 35, y: 0, z: 0 }
        }
      },
      {
        label: '앉기 포즈',
        j: {
          spine: { x: 10, y: 0, z: 0 },
          lHip: { x: -88, y: 0, z: -6 }, lKnee: { x: 90, y: 0, z: 0 },
          rHip: { x: -88, y: 0, z: 6 }, rKnee: { x: 90, y: 0, z: 0 },
          lShoulder: { x: -25, y: 0, z: -10 }, lElbow: { x: -60, y: 0, z: 0 },
          rShoulder: { x: -25, y: 0, z: 10 }, rElbow: { x: -60, y: 0, z: 0 }
        }
      }
    ];
    const p = presets[posePresetCounter % presets.length];
    state.poseState.joints = JSON.parse(JSON.stringify(p.j));
    showToast(`전신 포즈: ${p.label}`);
  }
}

// 3. Palette Extraction, Procreate .swatches & Color Harmony Sheet
async function extractPaletteForItems(items) {
  const board = getActiveBoard();
  if (!board || !items.length) return;
  const urls = items.map((i) => i.src);
  const colors = await extractPaletteFromDataURLs(urls, state.extractCount);
  const title = items.length === 1 ? (items[0].title || '사진 팔레트') : `선택 ${items.length}장 팔레트`;
  board.palettes.unshift({ id: uid(), name: title, colors });
  scheduleBoardSave(false);
  showToast(`${colors.length}색 팔레트를 추출했습니다.`);
}

function renderPaletteSheet() {
  const body = document.getElementById('aux-content');
  const board = getActiveBoard();
  if (!board) return;

  body.innerHTML = `
    <div class="panel-stack">
      <div class="seg-bar">
        <button class="seg-btn ${state.paletteSection === 'palettes' ? 'active' : ''}" id="pal-sec-list">팔레트 · Procreate 내보내기</button>
        <button class="seg-btn ${state.paletteSection === 'harmony' ? 'active' : ''}" id="pal-sec-harm">색채 조화 · 그림자 추천</button>
      </div>
      <div id="pal-body" class="panel-stack"></div>
    </div>
  `;

  body.querySelector('#pal-sec-list').onclick = () => { state.paletteSection = 'palettes'; renderPaletteSheet(); };
  body.querySelector('#pal-sec-harm').onclick = () => { state.paletteSection = 'harmony'; renderPaletteSheet(); };

  const palBody = body.querySelector('#pal-body');
  if (state.paletteSection === 'palettes') {
    const selCount = state.selectedIds.size;
    palBody.innerHTML = `
      <div class="panel-card">
        <div class="panel-row">
          <span class="panel-title">사진에서 색상 팔레트 추출</span>
          <span class="panel-sub">${selCount > 0 ? `선택 ${selCount}장` : `전체 ${board.items.length}장`}</span>
        </div>
        ${sliderHtml('pal-cnt', '추출 색상 수', 3, 15, 1, state.extractCount, '색')}
        <div class="panel-row">
          <button id="btn-do-extract" class="primary-btn" style="flex:1;" ${board.items.length ? '' : 'disabled'}>${selCount > 0 ? '선택 사진 추출' : '전체 보드 추출'}</button>
          <button id="btn-add-cur-col" class="secondary-btn">현재 색 추가</button>
        </div>
      </div>
      <div id="pal-cards" class="panel-stack"></div>
    `;

    bindSlider(palBody, 'pal-cnt', (v) => { state.extractCount = Math.round(v); }, '색');
    palBody.querySelector('#btn-do-extract').onclick = async () => {
      const targets = state.selectedIds.size > 0
        ? board.items.filter((i) => state.selectedIds.has(i.id))
        : board.items;
      await extractPaletteForItems(targets);
      renderPaletteSheet();
    };
    palBody.querySelector('#btn-add-cur-col').onclick = () => {
      if (!board.palettes.length) board.palettes.unshift({ id: uid(), name: '스포이드 팔레트', colors: [sketchEngine.color] });
      else if (board.palettes[0].colors.length < 30) board.palettes[0].colors.push(sketchEngine.color);
      scheduleBoardSave(false);
      renderPaletteSheet();
    };

    const listEl = palBody.querySelector('#pal-cards');
    if (!board.palettes.length) {
      listEl.innerHTML = '<div class="panel-sub" style="padding:8px;">아직 저장된 팔레트가 없습니다. 위 버튼으로 추출해 보세요.</div>';
    } else {
      for (const pal of board.palettes) {
        const card = document.createElement('div');
        card.className = 'panel-card';
        const stripUrl = renderPaletteStripDataURL(pal.colors);
        card.innerHTML = `
          <div class="panel-row">
            <span class="panel-title">${escapeHtml(pal.name)}</span>
            <div class="ctx-actions">
              <button class="mini-btn" data-dl="${pal.id}">.swatches 저장</button>
              <button class="mini-btn danger" data-del="${pal.id}">삭제</button>
            </div>
          </div>
          <div class="panel-sub">아래 색상 바를 꾹 눌러 Procreate 팔레트 창으로 드래그하세요</div>
          <img class="palette-drag-strip" src="${stripUrl}" draggable="true" alt="팔레트 드래그" />
          <div class="swatch-grid">
            ${pal.colors.map((hex) => `<button class="swatch-tile" data-hex="${hex}" style="background:${hex};">${hex}</button>`).join('')}
          </div>
        `;
        card.querySelector(`[data-dl="${pal.id}"]`).onclick = () => {
          downloadProcreateSwatches(pal);
          showToast('.swatches 파일 다운로드됨 (Procreate에서 열기 가능)');
        };
        card.querySelector(`[data-del="${pal.id}"]`).onclick = () => {
          board.palettes = board.palettes.filter((p) => p.id !== pal.id);
          scheduleBoardSave(false);
          renderPaletteSheet();
        };
        card.querySelectorAll('[data-hex]').forEach((sb) => {
          sb.onclick = () => {
            sketchEngine.color = sb.dataset.hex;
            document.getElementById('brush-color-input').value = sb.dataset.hex;
            navigator.clipboard?.writeText(sb.dataset.hex).catch(() => {});
            showToast(`${sb.dataset.hex} 브러시 적용 & HEX 복사됨`);
          };
        });
        listEl.appendChild(card);
      }
    }
  } else {
    const base = sketchEngine.color;
    const lum = luminancePercent(base);
    const h = computeHarmonies(base);
    const rows = [
      ['따뜻한 빛 → 차가운 그림자 (햇빛·야외)', h.warmLight],
      ['차가운 빛 → 따뜻한 그림자 (달빛·실내)', h.coolLight],
      ['보색 (Complementary)', h.complementary],
      ['유사색 (Analogous)', h.analogous],
      ['삼원색 (Triadic)', h.triadic],
      ['분할 보색 (Split Complementary)', h.splitComp]
    ];

    palBody.innerHTML = `
      <div class="panel-card">
        <div class="panel-row">
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="width:44px;height:44px;border-radius:10px;background:${base};border:1px solid rgba(255,255,255,0.35);"></div>
            <div>
              <div class="mono-text">${base}</div>
              <div class="panel-sub">인지 명도(Value): ${lum}%</div>
            </div>
          </div>
          <button id="harm-copy" class="secondary-btn">HEX 복사</button>
        </div>
      </div>
      ${rows.map(([title, cols], idx) => `
        <div class="panel-card">
          <div class="panel-row">
            <span class="panel-title">${title}</span>
            <button class="mini-btn" data-save-harm="${idx}">팔레트 저장</button>
          </div>
          <div class="swatch-grid">
            ${cols.map((hex) => `<button class="swatch-tile" data-hex="${hex}" style="background:${hex};">${luminancePercent(hex)}%</button>`).join('')}
          </div>
        </div>
      `).join('')}
    `;

    palBody.querySelector('#harm-copy').onclick = () => {
      navigator.clipboard?.writeText(base).catch(() => {});
      showToast(`${base} 복사됨`);
    };
    palBody.querySelectorAll('[data-save-harm]').forEach((b) => {
      b.onclick = () => {
        const [title, cols] = rows[Number(b.dataset.saveHarm)];
        board.palettes.unshift({ id: uid(), name: title, colors: cols });
        scheduleBoardSave(false);
        showToast('조화 팔레트를 저장했습니다.');
      };
    });
    palBody.querySelectorAll('[data-hex]').forEach((sb) => {
      sb.onclick = () => {
        sketchEngine.color = sb.dataset.hex;
        document.getElementById('brush-color-input').value = sb.dataset.hex;
        showToast(`${sb.dataset.hex} 선택됨`);
        renderPaletteSheet();
      };
    });
  }
}

// 4. Online Reference Recommender Sheet
function renderOnlineSheet() {
  const body = document.getElementById('aux-content');
  if (!navigator.onLine) {
    body.innerHTML = '<div class="panel-card"><div class="panel-title">현재 오프라인 상태입니다</div><div class="panel-sub">인터넷에 연결되면 Wikimedia · The Met 공개 레퍼런스를 추천받을 수 있습니다.</div></div>';
    return;
  }

  body.innerHTML = `
    <div class="panel-stack">
      <div class="panel-row">
        <input id="online-q" class="text-input" value="${escapeHtml(state.onlineQuery)}" placeholder="영어 키워드 (예: misty cliff, gothic castle)" />
        <button id="online-go" class="primary-btn">검색</button>
      </div>
      <button id="online-mood" class="secondary-btn">현재 색감(${sketchEngine.color}) 분위기 자료 추천</button>
      <div class="chip-scroll">
        ${FANTASY_PRESETS.map((p) => `<button class="chip-sel" data-preset-q="${escapeHtml(p.query)}">${p.label}</button>`).join('')}
      </div>
      <div id="online-results">
        ${state.onlineLoading ? '<div class="panel-sub" style="padding:16px;text-align:center;">레퍼런스 찾는 중...</div>' : ''}
        ${!state.onlineLoading && !state.onlineResults.length ? '<div class="panel-sub" style="padding:16px;text-align:center;">위 테마를 누르거나 키워드를 검색하면 캔버스에 바로 올릴 수 있는 자료를 찾습니다.</div>' : ''}
        ${!state.onlineLoading && state.onlineResults.length ? `
          <div class="ref-grid">
            ${state.onlineResults.map((r, i) => `
              <div class="ref-result" data-ref-idx="${i}">
                <img src="${r.thumbUrl}" loading="lazy" alt="${escapeHtml(r.title)}" />
                <div class="ref-result-title">${escapeHtml(r.title)}</div>
                <div class="ref-result-src">${r.source} · 탭하여 캔버스 추가</div>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>
    </div>
  `;

  const runSearch = async (q) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    state.onlineQuery = trimmed;
    state.onlineLoading = true;
    renderOnlineSheet();
    state.onlineResults = await searchOnlineReferences(trimmed);
    state.onlineLoading = false;
    renderOnlineSheet();
  };

  body.querySelector('#online-go').onclick = () => runSearch(body.querySelector('#online-q').value);
  body.querySelector('#online-q').onkeydown = (e) => { if (e.key === 'Enter') runSearch(e.target.value); };
  body.querySelector('#online-mood').onclick = () => runSearch(suggestedQueryForColor(sketchEngine.color));
  body.querySelectorAll('[data-preset-q]').forEach((b) => {
    b.onclick = () => runSearch(b.dataset.presetQ);
  });

  body.querySelectorAll('[data-ref-idx]').forEach((tile) => {
    tile.onclick = async () => {
      const item = state.onlineResults[Number(tile.dataset.refIdx)];
      showToast('캔버스에 추가하는 중...');
      try {
        const res = await fetchImageAsDataURL(item.thumbUrl);
        addSingleImageToCanvas(res.dataUrl, res.width, res.height, item.title);
        showToast('추천 자료를 캔버스에 추가했습니다.');
      } catch {
        showToast('이미지 로드에 실패했습니다.');
      }
    };
  });
}

// 5. Croquis Timer Sheet
function renderCroquisSheet() {
  const body = document.getElementById('aux-content');
  const board = getActiveBoard();
  const items = croquis.getOrderedItems(board?.items || []);

  if (!items.length) {
    body.innerHTML = '<div class="panel-card"><div class="panel-title">크로키 타이머</div><div class="panel-sub">먼저 캔버스에 폴더나 사진을 불러와 주세요.</div></div>';
    return;
  }

  const curItem = items[croquis.index % items.length];
  const pct = Math.round((croquis.remaining / Math.max(1, croquis.duration)) * 100);

  body.innerHTML = `
    <div class="panel-stack">
      <div class="seg-bar">
        ${[30, 60, 120, 180, 300].map((s) => `<button class="seg-btn ${croquis.duration === s ? 'active' : ''}" data-csec="${s}">${s < 60 ? s + '초' : (s / 60) + '분'}</button>`).join('')}
      </div>
      <div class="panel-row">
        <span class="panel-sub">${(croquis.index % items.length) + 1} / ${items.length}</span>
        <span class="mono-text" style="font-size:18px;color:${croquis.remaining <= 5 ? '#f87171' : '#fff'};">${croquis.formatTime()}</span>
      </div>
      <div class="progress-track"><div class="progress-fill" style="width:${pct}%;background:${croquis.remaining <= 5 ? '#ef4444' : '#3b82f6'};"></div></div>
      <img class="croquis-img" src="${curItem.src}" style="filter:${croquis.gray ? 'grayscale(100%)' : 'none'};transform:${croquis.flip ? 'scaleX(-1)' : 'none'};" />
      <div class="panel-row">
        <button id="cr-prev" class="secondary-btn">이전</button>
        <button id="cr-play" class="primary-btn" style="flex:1;">${croquis.running ? '일시정지' : '시작'}</button>
        <button id="cr-next" class="secondary-btn">다음</button>
      </div>
      <div class="panel-row">
        <button id="cr-shuf" class="secondary-btn">셔플</button>
        <button id="cr-gray" class="secondary-btn">${croquis.gray ? '흑백: 켜짐' : '흑백'}</button>
        <button id="cr-flip" class="secondary-btn">${croquis.flip ? '좌우반전: 켜짐' : '좌우반전'}</button>
      </div>
    </div>
  `;

  croquis.onTick = () => {
    if (state.activeAuxTab === 'croquis') renderCroquisSheet();
  };
  body.querySelectorAll('[data-csec]').forEach((b) => {
    b.onclick = () => { croquis.setDuration(Number(b.dataset.csec)); renderCroquisSheet(); };
  });
  body.querySelector('#cr-prev').onclick = () => { croquis.move(-1, items.length); renderCroquisSheet(); };
  body.querySelector('#cr-next').onclick = () => { croquis.move(1, items.length); renderCroquisSheet(); };
  body.querySelector('#cr-play').onclick = () => { croquis.toggle(items.length); renderCroquisSheet(); };
  body.querySelector('#cr-shuf').onclick = () => { croquis.shuffle(board.items); renderCroquisSheet(); };
  body.querySelector('#cr-gray').onclick = () => { croquis.gray = !croquis.gray; renderCroquisSheet(); };
  body.querySelector('#cr-flip').onclick = () => { croquis.flip = !croquis.flip; renderCroquisSheet(); };
}

// --- Shared Small UI Helpers ---

function sliderHtml(id, label, min, max, step, val, unit) {
  const formatted = step < 1 ? Number(val).toFixed(1) : Math.round(val);
  return `
    <div class="slider-row">
      <span>${label}</span>
      <input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${val}" />
      <span class="slider-val" id="${id}-val">${formatted}${unit}</span>
    </div>
  `;
}

function bindSlider(container, id, onChange, unit) {
  const input = container.querySelector('#' + id);
  const readout = container.querySelector('#' + id + '-val');
  if (!input) return;
  input.oninput = (e) => {
    const v = Number(e.target.value);
    const step = Number(input.step) || 1;
    if (readout) readout.textContent = (step < 1 ? v.toFixed(1) : Math.round(v)) + unit;
    onChange(v);
  };
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// --- Boot App ---
async function init() {
  state.boards = await loadAllBoards();
  if (!state.boards.length) {
    const b = createEmptyBoard('메인 레퍼런스 보드');
    state.boards.push(b);
    await saveBoard(b);
  }
  await switchToBoard(state.boards[0].id);
}

init();
