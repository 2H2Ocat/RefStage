// Main RefStage PWA Controller (v2)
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
  analyzeColorProportionsFromDataURLs,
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
  normalizePerspectiveState,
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

// Register & auto-update Service Worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      reg.update().catch(() => {});
    }).catch(() => {});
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
  gizmoMode: 'translate', // 'translate' | 'scale' | 'rotate' | 'none'
  expanded3D: false,
  poseState: createDefaultPoseState('hand'),
  selectedJointId: 'index1',
  customPoseBones: null,
  poseLightMode: false,
  paletteSection: 'palettes', // 'palettes' | 'proportion' | 'harmony'
  extractCount: 8,
  proportionData: [],
  proportionClusterCount: 6,
  showSheetImagePicker: false,
  onlineQuery: '',
  onlineSourceFilter: 'all', // 'all' | 'photo' | 'museum' | 'wiki'
  onlinePage: 1,
  onlineHasMore: false,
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

function dataURLToPngBlob(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || 1;
      c.height = img.naturalHeight || 1;
      c.getContext('2d').drawImage(img, 0, 0);
      c.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('PNG 변환 실패'));
      }, 'image/png');
    };
    img.onerror = reject;
    img.src = dataUrl;
  });
}

async function copyImageBlobPromiseToClipboard(blobPromise) {
  if (!navigator.clipboard || typeof window.ClipboardItem === 'undefined') {
    return false;
  }
  try {
    // Passing Promise<Blob> directly keeps iPadOS Safari user-gesture activation alive
    const item = new ClipboardItem({ 'image/png': blobPromise });
    await navigator.clipboard.write([item]);
    return true;
  } catch {
    try {
      const blob = await blobPromise;
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return true;
    } catch {
      return false;
    }
  }
}

function copyImageDataURLToClipboard(dataUrl) {
  return copyImageBlobPromiseToClipboard(dataURLToPngBlob(dataUrl));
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
  }, 280);
}

// --- Initialize Sketch & Canvas Controllers ---
const sketchEngine = new SketchEngine(document.getElementById('sketch-layer'), () => {
  const board = getActiveBoard();
  canvasCtrl?.updateEmptyHint();
  if (board) saveSketchDataURL(board.id, sketchEngine.exportDataURL()).catch(() => {});
});

const canvasCtrl = new InfiniteCanvasController({
  viewportEl: document.getElementById('canvas-viewport'),
  dotGridCanvas: document.getElementById('dot-grid-bg'),
  worldLayer: document.getElementById('world-layer'),
  imagesLayer: document.getElementById('images-layer'),
  notesLayer: document.getElementById('notes-layer'),
  drawCaptureLayer: document.getElementById('draw-capture-layer'),
  measureSvg: document.getElementById('measure-overlay'),
  measureHud: document.getElementById('measure-hud'),
  loupeEl: document.getElementById('eyedropper-loupe'),
  emptyHintEl: document.getElementById('empty-hint'),
  sketch: sketchEngine,
  getBoard: getActiveBoard,
  getToolMode: () => state.toolMode,
  getMultiSelect: () => state.multiSelect,
  getSelectedIds: () => state.selectedIds,
  onSelectionChange: (newSet, skipFullRender = false) => {
    state.selectedIds = newSet;
    if (!skipFullRender) {
      canvasCtrl.renderAll();
    }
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
      state.perspectiveState = normalizePerspectiveState(JSON.parse(JSON.stringify(linked.state)));
      state.selectedBlockId = state.perspectiveState.blocks[0]?.id || null;
      openAuxSheet('perspective');
    } else {
      state.poseState = {
        ...createDefaultPoseState(linked.state?.modelKind || 'fullBody'),
        ...JSON.parse(JSON.stringify(linked.state))
      };
      openAuxSheet('pose');
    }
  },
  onExternalFilesDropped: async (files, worldPt) => {
    await importFilesToCanvas(files, worldPt);
  }
});

// --- Board Save / Load / Backup / Delete Management & Popovers ---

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
  state.proportionData = [];
  canvasCtrl.clearFilterCache();
  canvasCtrl.restoreCanvasLift();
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
  lbl.textContent = '저장된 캔버스 목록 (터치하여 불러오기)';
  pop.appendChild(lbl);

  for (const b of state.boards) {
    const btn = document.createElement('button');
    btn.className = 'pop-item';
    const countTxt = `${b.items?.length || 0}장`;
    btn.innerHTML = `<span>${escapeHtml(b.name)}</span><span class="panel-sub">${b.id === state.activeBoardId ? '현재' : countTxt}</span>`;
    btn.onclick = () => {
      closeAllPopovers();
      switchToBoard(b.id);
      showToast(`"${b.name}" 불러옴`);
    };
    pop.appendChild(btn);
  }

  const addSep = () => {
    const sep = document.createElement('div');
    sep.className = 'pop-sep';
    pop.appendChild(sep);
  };

  addSep();

  // 1. New Canvas
  const newBtn = document.createElement('button');
  newBtn.className = 'pop-item';
  newBtn.textContent = '+ 새 빈 캔버스 만들기';
  newBtn.onclick = async () => {
    closeAllPopovers();
    const name = prompt('새 캔버스 이름을 입력하세요:', `캔버스 ${state.boards.length + 1}`);
    if (!name || !name.trim()) return;
    const b = createEmptyBoard(name.trim());
    state.boards.unshift(b);
    await saveBoard(b);
    await switchToBoard(b.id);
    showToast(`"${b.name}" 생성됨`);
  };
  pop.appendChild(newBtn);

  // 2. Duplicate / Save As Current Canvas
  const dupBtn = document.createElement('button');
  dupBtn.className = 'pop-item';
  dupBtn.textContent = '현재 캔버스 사본 저장';
  dupBtn.onclick = async () => {
    closeAllPopovers();
    const cur = getActiveBoard();
    if (!cur) return;
    const name = prompt('저장할 캔버스 사본 이름:', `${cur.name} 사본`);
    if (!name || !name.trim()) return;
    const clone = JSON.parse(JSON.stringify(cur));
    clone.id = uid();
    clone.name = name.trim();
    clone.createdAt = Date.now();
    clone.updatedAt = Date.now();
    state.boards.unshift(clone);
    await saveBoard(clone);
    if (sketchEngine.hasInk) {
      await saveSketchDataURL(clone.id, sketchEngine.exportDataURL());
    }
    await switchToBoard(clone.id);
    showToast(`"${clone.name}" 저장 완료`);
  };
  pop.appendChild(dupBtn);

  // 3. Rename Current Canvas
  const renBtn = document.createElement('button');
  renBtn.className = 'pop-item';
  renBtn.textContent = '캔버스 이름 변경';
  renBtn.onclick = async () => {
    closeAllPopovers();
    const cur = getActiveBoard();
    if (!cur) return;
    const name = prompt('새 이름:', cur.name);
    if (!name || !name.trim()) return;
    cur.name = name.trim();
    document.getElementById('active-board-name').textContent = cur.name;
    await saveBoard(cur);
    showToast('이름을 변경했습니다.');
  };
  pop.appendChild(renBtn);

  addSep();

  // 4. Export Canvas to File (.refstage.json) & Import from File
  const expBtn = document.createElement('button');
  expBtn.className = 'pop-item';
  expBtn.textContent = '파일로 백업 내보내기 (.json)';
  expBtn.onclick = async () => {
    closeAllPopovers();
    const cur = getActiveBoard();
    if (!cur) return;
    await saveBoard(cur);
    const sketchUrl = sketchEngine.hasInk ? sketchEngine.exportDataURL() : null;
    const payload = JSON.stringify({ version: 2, board: cur, sketchDataUrl: sketchUrl });
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${cur.name.replace(/[^\w가-힣-]/g, '_')}.refstage.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast('캔버스 백업 파일을 다운로드했습니다.');
  };
  pop.appendChild(expBtn);

  const impBtn = document.createElement('button');
  impBtn.className = 'pop-item';
  impBtn.textContent = '백업 파일에서 캔버스 불러오기';
  impBtn.onclick = () => {
    closeAllPopovers();
    document.getElementById('input-board-json').click();
  };
  pop.appendChild(impBtn);

  addSep();

  // 5. Delete Current Canvas
  const delBtn = document.createElement('button');
  delBtn.className = 'pop-item danger';
  delBtn.textContent = '현재 캔버스 삭제';
  delBtn.onclick = async () => {
    closeAllPopovers();
    const cur = getActiveBoard();
    if (!cur || !confirm(`"${cur.name}" 캔버스를 완전히 삭제할까요?`)) return;
    state.boards = state.boards.filter((x) => x.id !== cur.id);
    await deleteBoardFromDB(cur.id);
    if (!state.boards.length) {
      const fresh = createEmptyBoard('메인 레퍼런스 보드');
      state.boards.push(fresh);
      await saveBoard(fresh);
    }
    await switchToBoard(state.boards[0].id);
    showToast('캔버스를 삭제했습니다.');
  };
  pop.appendChild(delBtn);

  openPopover('board-popover');
};

document.getElementById('input-board-json').onchange = async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    const txt = await file.text();
    const parsed = JSON.parse(txt);
    const importedBoard = parsed.board || parsed;
    if (!importedBoard || !Array.isArray(importedBoard.items)) {
      showToast('올바른 캔버스 파일이 아닙니다.');
      return;
    }
    importedBoard.id = uid();
    importedBoard.name = (importedBoard.name || '불러온 캔버스') + ' (불러옴)';
    importedBoard.updatedAt = Date.now();
    state.boards.unshift(importedBoard);
    await saveBoard(importedBoard);
    if (parsed.sketchDataUrl) {
      await saveSketchDataURL(importedBoard.id, parsed.sketchDataUrl);
    }
    await switchToBoard(importedBoard.id);
    showToast(`"${importedBoard.name}" 불러오기 완료!`);
  } catch {
    showToast('파일을 읽지 못했습니다.');
  }
};

// Quick Multi-Select Toggle on Top Bar
function setMultiSelectMode(on) {
  state.multiSelect = on;
  if (on && state.toolMode !== 'arrange') {
    setToolMode('arrange');
  }
  const btn = document.getElementById('btn-quick-multiselect');
  btn.classList.toggle('active-pill', on);
  btn.textContent = on ? '다중선택 중' : '다중선택';
  canvasCtrl.syncCardSelectionDOM();
  updateContextBars();
}

document.getElementById('btn-quick-multiselect').onclick = () => {
  setMultiSelectMode(!state.multiSelect);
  if (state.multiSelect) {
    showToast('사진들을 차례대로 터치해 여러 장 골라보세요.');
  }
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
  document.getElementById('act-toggle-global-flip').textContent = `전체 좌우 반전: ${board?.isGlobalFlipH ? '켜짐' : '꺼짐'}`;
  document.getElementById('act-toggle-annotations').textContent = `스케치·메모 표시: ${board?.showAnnotations ? '켜짐' : '꺼짐'}`;
  openPopover('more-popover');
};

document.getElementById('act-clear-board').onclick = async () => {
  closeAllPopovers();
  const board = getActiveBoard();
  if (!board || !confirm('현재 캔버스의 모든 사진, 메모, 스케치를 비울까요?')) return;
  board.items = [];
  board.notes = [];
  state.selectedIds = new Set();
  sketchEngine.clearAll();
  await saveSketchDataURL(board.id, sketchEngine.exportDataURL());
  scheduleBoardSave(true);
  showToast('캔버스를 비웠습니다.');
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
  let maxZ = Math.max(1, ...board.items.map((i) => i.zIndex || 1));
  const newIds = new Set();

  loaded.forEach((entry, idx) => {
    const col = idx % cols;
    const ratio = entry.width / Math.max(1, entry.height);
    const h = cellW / Math.max(0.15, ratio);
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

  state.selectedIds = new Set([board.items[board.items.length - 1].id]);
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

/** Places single image or 3D snapshot onto canvas preserving 100% exact aspect ratio (never squished!) */
function addSingleImageToCanvas(dataUrl, width, height, title, linked3DScene = null) {
  const board = getActiveBoard();
  if (!board) return;
  const center = canvasCtrl.screenToWorld(window.innerWidth * 0.5, window.innerHeight * 0.42);
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const aspectRatio = safeW / safeH;

  const targetW = 220;
  const targetH = targetW / aspectRatio;
  const maxZ = Math.max(1, ...board.items.map((i) => i.zIndex || 1)) + 1;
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

  const gap = 12;
  const stdW = 165;
  const ax = Math.min(...targets.map((t) => t.x));
  const ay = Math.min(...targets.map((t) => t.y));

  if (style === 'grid') {
    const cols = Math.max(2, Math.min(4, Math.ceil(Math.sqrt(targets.length))));
    const colY = Array(cols).fill(ay);
    targets.forEach((it, idx) => {
      const col = idx % cols;
      const ratio = it.width / Math.max(1, it.height);
      const h = stdW / Math.max(0.15, ratio);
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
      const w = h * ratio;
      it.width = w; it.height = h; it.rotation = 0;
      it.x = cx + w * 0.5; it.y = ay + h * 0.5;
      cx += w + gap;
    }
  } else {
    let cy = ay;
    for (const it of targets) {
      const ratio = it.width / Math.max(1, it.height);
      const h = stdW / Math.max(0.15, ratio);
      it.width = stdW; it.height = h; it.rotation = 0;
      it.x = ax + stdW * 0.5; it.y = cy + h * 0.5;
      cy += h + gap;
    }
  }
  scheduleBoardSave(true);
  showToast('정렬 완료');
}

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

document.getElementById('btn-close-focus').onclick = () => document.getElementById('focus-overlay').classList.add('hidden');
document.getElementById('focus-overlay').ondblclick = () => document.getElementById('focus-overlay').classList.add('hidden');

// --- Bottom Dock & Context Bars ---

function setToolMode(mode) {
  state.toolMode = mode;
  if (mode !== 'arrange' && state.multiSelect) {
    state.multiSelect = false;
    const mb = document.getElementById('btn-quick-multiselect');
    mb.classList.remove('active-pill');
    mb.textContent = '다중선택';
  }
  document.querySelectorAll('.dock-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tool === mode);
  });
  document.getElementById('brush-type-group').classList.toggle('hidden', mode === 'smudge');
  document.getElementById('brush-strength-label').textContent = mode === 'smudge' ? '혼색강도' : '농도';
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
  document.getElementById('context-bars').style.bottom = '38px';
};

document.getElementById('btn-expand-dock').onclick = () => {
  document.getElementById('dock-panel').classList.remove('hidden');
  document.getElementById('btn-expand-dock').classList.add('hidden');
  document.getElementById('context-bars').style.bottom = '78px';
};

function updateEyedropperBar(hex) {
  document.getElementById('eyedrop-swatch').style.background = hex;
  document.getElementById('eyedrop-info').textContent = `${hex} · 명도 ${luminancePercent(hex)}%`;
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
  if (state.multiSelect) {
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
      const lockBtn = document.getElementById('ctx-lock');
      lockBtn.textContent = item.isLocked ? '잠금해제' : '잠금';
      lockBtn.classList.toggle('warn-active', Boolean(item.isLocked));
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
    state.perspectiveState = normalizePerspectiveState(JSON.parse(JSON.stringify(item.linked3DScene.state)));
    state.selectedBlockId = state.perspectiveState.blocks[0]?.id || null;
    openAuxSheet('perspective');
  } else {
    state.poseState = {
      ...createDefaultPoseState(item.linked3DScene.state?.modelKind || 'fullBody'),
      ...JSON.parse(JSON.stringify(item.linked3DScene.state))
    };
    openAuxSheet('pose');
  }
};

document.getElementById('ctx-lock').onclick = () => {
  const item = getPrimarySelectedItem();
  if (!item) return;
  item.isLocked = !item.isLocked;
  scheduleBoardSave(true);
  showToast(item.isLocked ? '이미지 위치·순서 고정됨' : '잠금 해제됨');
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

document.getElementById('ctx-copy').onclick = () => {
  const board = getActiveBoard();
  const item = getPrimarySelectedItem();
  if (!board || !item) return;
  const blobPromise = canvasCtrl
    .getProcessedImageDataURL(item, board.isGlobalGrayscale)
    .then((res) => dataURLToPngBlob(res.dataUrl));
  copyImageBlobPromiseToClipboard(blobPromise).then((ok) => {
    if (ok) showToast('이미지 복사됨 · Procreate에서 세 손가락 쓸어내려 붙여넣기');
    else showToast('클립보드 제한 · 우측 썸네일을 꾹 눌러 Procreate로 드래그하세요');
  });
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

// Drawing Bar Controls (Hard/Soft Brush + Pressure ON/OFF)
document.getElementById('brush-color-input').oninput = (e) => {
  sketchEngine.color = e.target.value.toUpperCase();
};

document.querySelectorAll('[data-btype]').forEach((btn) => {
  btn.onclick = () => {
    sketchEngine.brushType = btn.dataset.btype;
    document.querySelectorAll('[data-btype]').forEach((b) => b.classList.toggle('active', b === btn));
  };
});

document.getElementById('btn-pressure-toggle').onclick = (e) => {
  sketchEngine.usePressure = !sketchEngine.usePressure;
  const btn = e.currentTarget;
  btn.textContent = sketchEngine.usePressure ? '필압 ON' : '필압 OFF';
  btn.classList.toggle('active-toggle', sketchEngine.usePressure);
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
document.getElementById('btn-multi-all').onclick = () => {
  const board = getActiveBoard();
  if (!board) return;
  state.selectedIds = new Set(board.items.map((i) => i.id));
  canvasCtrl.syncCardSelectionDOM();
  updateContextBars();
};
document.getElementById('btn-multi-clear').onclick = () => {
  state.selectedIds = new Set();
  canvasCtrl.syncCardSelectionDOM();
  updateContextBars();
};
document.getElementById('btn-multi-palette').onclick = async () => {
  const board = getActiveBoard();
  if (!board) return;
  const items = board.items.filter((i) => state.selectedIds.has(i.id));
  if (!items.length) { showToast('먼저 사진을 1장 이상 선택해 주세요.'); return; }
  await extractPaletteForItems(items);
  setMultiSelectMode(false);
  openAuxSheet('palette');
};
document.getElementById('btn-multi-done').onclick = () => {
  setMultiSelectMode(false);
};

// --- Image Inspector Sheet (Auto-lifts canvas so edited image stays visible above sheet!) ---

function closeInspectorSheet() {
  document.getElementById('inspector-sheet').classList.add('hidden');
  canvasCtrl.restoreCanvasLift();
}

function openInspectorSheet(item) {
  const sheet = document.getElementById('inspector-sheet');
  const body = document.getElementById('inspector-content');
  sheet.classList.remove('hidden');

  // Lift canvas up so the selected image is clearly centered above the 54% sheet!
  canvasCtrl.liftCanvasForItem(item, 0.54);

  const render = () => {
    const crop = item.crop || { x: 0, y: 0, w: 1, h: 1 };
    item.crop = crop;
    if (item.gridMode === 'thirds') item.gridMode = 'none';
    if (!item.vp1) item.vp1 = { x: 0.5, y: 0.5 };
    if (!item.vp2) item.vp2 = { x: 1.25, y: 0.5 };
    if (!item.vpRayCount) item.vpRayCount = 16;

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
          <div class="panel-title">그리드 · 투시선</div>
          <div class="seg-bar">
            ${[['none', '없음'], ['square', '모사선'], ['perspective', '투시선']].map(([m, label]) =>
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
          ${item.gridMode === 'perspective' ? `
            <div class="panel-sub">캔버스 위 주황(VP1)·하늘(VP2) 소실점을 직접 드래그하거나 아래 슬라이더로 조절하세요</div>
            <div class="panel-row">
              <button id="insp-vp2-tog" class="secondary-btn">${item.useVP2 ? '2점 투시(VP2): 켜짐' : '2점 투시(VP2): 꺼짐'}</button>
              <button id="insp-vp-reset" class="mini-btn">소실점 초기화</button>
            </div>
            ${sliderHtml('insp-vp-rays', '투시선 수', 8, 32, 2, item.vpRayCount, '줄')}
            ${sliderHtml('insp-vp1-x', 'VP1 가로 X', -80, 180, 1, Math.round(item.vp1.x * 100), '%')}
            ${sliderHtml('insp-vp1-y', 'VP1 세로 Y', -80, 180, 1, Math.round(item.vp1.y * 100), '%')}
            ${item.useVP2 ? `
              ${sliderHtml('insp-vp2-x', 'VP2 가로 X', -80, 180, 1, Math.round(item.vp2.x * 100), '%')}
              ${sliderHtml('insp-vp2-y', 'VP2 세로 Y', -80, 180, 1, Math.round(item.vp2.y * 100), '%')}
            ` : ''}
          ` : ''}
        </div>

        <div class="panel-card">
          <div class="panel-row">
            <span class="panel-title">자르기</span>
            <div class="ctx-actions">
              <span id="crop-size-readout" class="panel-sub mono-text">${Math.round(crop.w * 100)}% × ${Math.round(crop.h * 100)}%</span>
              <button id="insp-crop-reset" class="mini-btn">원본 복원</button>
            </div>
          </div>
          <div class="panel-sub">파란 테두리 모서리나 안쪽을 드래그해 원하는 영역만 자르세요</div>
          <div class="crop-stage">
            <div id="crop-img-wrap" class="crop-img-wrap">
              <img src="${item.src}" alt="자르기 미리보기" />
              <div id="crop-box" class="crop-box" style="left:${crop.x * 100}%;top:${crop.y * 100}%;width:${crop.w * 100}%;height:${crop.h * 100}%;">
                <div class="crop-corner tl" data-corner="tl"></div>
                <div class="crop-corner tr" data-corner="tr"></div>
                <div class="crop-corner bl" data-corner="bl"></div>
                <div class="crop-corner br" data-corner="br"></div>
              </div>
            </div>
          </div>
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

    // Vanishing point controls
    if (item.gridMode === 'perspective') {
      const updateVP = () => {
        canvasCtrl.renderAll();
        scheduleBoardSave(false);
      };
      body.querySelector('#insp-vp2-tog').onclick = () => {
        item.useVP2 = !item.useVP2;
        scheduleBoardSave(true);
        render();
      };
      body.querySelector('#insp-vp-reset').onclick = () => {
        item.vp1 = { x: 0.5, y: 0.5 };
        item.vp2 = { x: 1.25, y: 0.5 };
        item.vpRayCount = 16;
        scheduleBoardSave(true);
        render();
      };
      bindSlider(body, 'insp-vp-rays', (v) => { item.vpRayCount = v; updateVP(); }, '줄');
      bindSlider(body, 'insp-vp1-x', (v) => { item.vp1.x = v / 100; updateVP(); }, '%');
      bindSlider(body, 'insp-vp1-y', (v) => { item.vp1.y = v / 100; updateVP(); }, '%');
      if (item.useVP2) {
        bindSlider(body, 'insp-vp2-x', (v) => { item.vp2.x = v / 100; updateVP(); }, '%');
        bindSlider(body, 'insp-vp2-y', (v) => { item.vp2.y = v / 100; updateVP(); }, '%');
      }
    }

    // Visual Interactive Crop Box (Drag box to move, drag 4 corners to resize)
    const cropWrap = body.querySelector('#crop-img-wrap');
    const cropBox = body.querySelector('#crop-box');
    const cropReadout = body.querySelector('#crop-size-readout');

    const applyCropBoxStyle = () => {
      cropBox.style.left = (crop.x * 100) + '%';
      cropBox.style.top = (crop.y * 100) + '%';
      cropBox.style.width = (crop.w * 100) + '%';
      cropBox.style.height = (crop.h * 100) + '%';
      if (cropReadout) cropReadout.textContent = `${Math.round(crop.w * 100)}% × ${Math.round(crop.h * 100)}%`;
    };

    const startCropDrag = (e, mode) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = cropWrap.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      const pointerId = e.pointerId;
      const startX = e.clientX;
      const startY = e.clientY;
      const orig = { x: crop.x, y: crop.y, w: crop.w, h: crop.h };
      const minSize = 0.1;

      const onMove = (ev) => {
        if (ev.pointerId !== pointerId) return;
        const dx = (ev.clientX - startX) / rect.width;
        const dy = (ev.clientY - startY) / rect.height;

        if (mode === 'move') {
          crop.x = Math.max(0, Math.min(1 - orig.w, orig.x + dx));
          crop.y = Math.max(0, Math.min(1 - orig.h, orig.y + dy));
        } else {
          let left = orig.x;
          let top = orig.y;
          let right = orig.x + orig.w;
          let bottom = orig.y + orig.h;

          if (mode === 'tl' || mode === 'bl') {
            left = Math.max(0, Math.min(right - minSize, orig.x + dx));
          }
          if (mode === 'tr' || mode === 'br') {
            right = Math.min(1, Math.max(left + minSize, orig.x + orig.w + dx));
          }
          if (mode === 'tl' || mode === 'tr') {
            top = Math.max(0, Math.min(bottom - minSize, orig.y + dy));
          }
          if (mode === 'bl' || mode === 'br') {
            bottom = Math.min(1, Math.max(top + minSize, orig.y + orig.h + dy));
          }
          crop.x = left;
          crop.y = top;
          crop.w = right - left;
          crop.h = bottom - top;
        }
        applyCropBoxStyle();
      };

      const onUp = (ev) => {
        if (ev.pointerId !== pointerId) return;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        scheduleBoardSave(true);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    };

    cropBox.addEventListener('pointerdown', (e) => {
      const corner = e.target.dataset?.corner;
      startCropDrag(e, corner || 'move');
    });

    body.querySelector('#insp-crop-reset').onclick = () => {
      item.crop = { x: 0, y: 0, w: 1, h: 1 };
      scheduleBoardSave(true);
      render();
    };

    body.querySelector('#insp-rot').oninput = (e) => { item.rotation = Number(e.target.value); scheduleBoardSave(true); body.querySelector('#insp-rot').nextElementSibling.textContent = `${item.rotation}°`; };
    body.querySelector('#insp-rot-reset').onclick = () => { item.rotation = 0; scheduleBoardSave(true); render(); };
    body.querySelector('#insp-lock').onclick = () => { item.isLocked = !item.isLocked; scheduleBoardSave(true); render(); };
  };
  render();
}

document.getElementById('btn-close-inspector').onclick = closeInspectorSheet;

// --- Auxiliary Studio Sheet (3D Perspective, 3D Pose, Palette, Online Ref, Croquis) ---

function disposeActiveAux() {
  if (activeViewport3D) {
    activeViewport3D.dispose();
    activeViewport3D = null;
  }
  croquis.stop();
}

function closeAuxSheet() {
  disposeActiveAux();
  state.editing3DItemId = null;
  state.expanded3D = false;
  const sheet = document.getElementById('aux-sheet');
  sheet.classList.remove('expanded-3d');
  sheet.classList.add('hidden');
  canvasCtrl.restoreCanvasLift();
}

function openAuxSheet(tab) {
  closeInspectorSheet();
  disposeActiveAux();
  state.activeAuxTab = tab;
  const sheet = document.getElementById('aux-sheet');
  if (tab !== 'perspective' && tab !== 'pose') {
    state.expanded3D = false;
  }
  sheet.classList.toggle('expanded-3d', state.expanded3D);
  sheet.classList.remove('hidden');
  document.querySelectorAll('.sheet-tab').forEach((b) => {
    b.classList.toggle('active', b.dataset.aux === tab);
  });

  // Also gently lift selected item if user opens palette or re-edits a 3D card
  const selItem = getPrimarySelectedItem();
  if (selItem && (tab === 'palette' || state.editing3DItemId)) {
    canvasCtrl.liftCanvasForItem(selItem, 0.76);
  }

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

document.getElementById('btn-close-aux').onclick = closeAuxSheet;

// 1. 3D Perspective & Landscape Blockout Sheet
function renderPerspectiveSheet() {
  const body = document.getElementById('aux-content');
  state.perspectiveState = normalizePerspectiveState(state.perspectiveState);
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
        <div class="ctx-actions">
          <button id="p3d-copy-img" class="secondary-btn">이미지 복사</button>
          <button id="p3d-send-canvas" class="primary-btn">${state.editing3DItemId ? '3D 카드 업데이트' : '캔버스에 올리기'}</button>
        </div>
      </div>

      <div id="p3d-viewport" class="viewport-3d ${state.expanded3D ? 'expanded' : ''}">
        <div class="viewport-3d-toolbar">
          <div class="vp-tool-group">
            <button class="vp-btn ${state.gizmoMode === 'translate' ? 'active' : ''}" data-gmode="translate">이동</button>
            <button class="vp-btn ${state.gizmoMode === 'scale' ? 'active' : ''}" data-gmode="scale">크기</button>
            <button class="vp-btn ${state.gizmoMode === 'rotate' ? 'active' : ''}" data-gmode="rotate">회전</button>
            <button class="vp-btn ${state.gizmoMode === 'none' ? 'active' : ''}" data-gmode="none">숨김</button>
          </div>
          <div class="vp-tool-group">
            <button id="p3d-light-gizmo" class="vp-btn ${ps.showLightGizmo ? 'active' : ''}">광원</button>
            <button id="p3d-expand-btn" class="vp-btn ${state.expanded3D ? 'active' : ''}">${state.expanded3D ? '기본크기' : '크게보기'}</button>
          </div>
        </div>
        <div class="viewport-3d-bottombar">
          <div class="vp-tool-group">
            <button class="vp-btn ${(ps.bgMode || 'black') === 'black' ? 'active' : ''}" data-pbg="black">검정</button>
            <button class="vp-btn ${ps.bgMode === 'white' ? 'active' : ''}" data-pbg="white">흰색</button>
            <button class="vp-btn ${ps.bgMode === 'transparent' ? 'active' : ''}" data-pbg="transparent">투명</button>
            <button class="vp-btn ${ps.bgMode === 'sky' ? 'active' : ''}" data-pbg="sky">하늘</button>
          </div>
          <span class="viewport-3d-hint">도형 탭: 이동·크기 · 배경 드래그: 시점</span>
        </div>
      </div>

      <div id="p3d-snap-bar" class="snap-drag-bar hidden"></div>

      <div class="seg-bar">
        <button class="seg-btn ${state.perspectiveSection === 'blocks' ? 'active' : ''}" data-psec="blocks">도형·색상</button>
        <button class="seg-btn ${state.perspectiveSection === 'camera' ? 'active' : ''}" data-psec="camera">화각·어안</button>
        <button class="seg-btn ${state.perspectiveSection === 'light' ? 'active' : ''}" data-psec="light">광원·하늘·바닥</button>
      </div>
      <div id="p3d-controls"></div>
    </div>
  `;

  activeViewport3D = new PerspectiveViewport3D(body.querySelector('#p3d-viewport'), {
    onSelectBlock: (blockId) => {
      state.selectedBlockId = blockId;
      activeViewport3D.sync(state.perspectiveState, state.selectedBlockId);
      renderPerspectiveControls();
    },
    onBlockTransformed: (blk) => {
      syncSliderDisplay(body, 'blk-px', blk.posX, '');
      syncSliderDisplay(body, 'blk-py', blk.posY, '');
      syncSliderDisplay(body, 'blk-pz', blk.posZ, '');
      syncSliderDisplay(body, 'blk-sx', blk.scaleX, '');
      syncSliderDisplay(body, 'blk-sy', blk.scaleY, '');
      syncSliderDisplay(body, 'blk-sz', blk.scaleZ, '');
      syncSliderDisplay(body, 'blk-ry', blk.rotY, '°');
    }
  });
  activeViewport3D.setGizmoMode(state.gizmoMode);
  activeViewport3D.sync(ps, state.selectedBlockId);

  // Viewport overlay buttons (Direct Gizmo mode + Light position indicator toggle)
  body.querySelectorAll('[data-gmode]').forEach((btn) => {
    btn.onclick = () => {
      state.gizmoMode = btn.dataset.gmode;
      body.querySelectorAll('[data-gmode]').forEach((x) => x.classList.toggle('active', x === btn));
      activeViewport3D.setGizmoMode(state.gizmoMode);
    };
  });

  body.querySelector('#p3d-light-gizmo').onclick = (e) => {
    ps.showLightGizmo = !ps.showLightGizmo;
    e.currentTarget.classList.toggle('active', ps.showLightGizmo);
    activeViewport3D.sync(ps, state.selectedBlockId);
  };

  body.querySelector('#p3d-expand-btn').onclick = (e) => {
    state.expanded3D = !state.expanded3D;
    document.getElementById('aux-sheet').classList.toggle('expanded-3d', state.expanded3D);
    body.querySelector('#p3d-viewport').classList.toggle('expanded', state.expanded3D);
    e.currentTarget.classList.toggle('active', state.expanded3D);
    e.currentTarget.textContent = state.expanded3D ? '기본크기' : '크게보기';
  };

  body.querySelectorAll('[data-pbg]').forEach((btn) => {
    btn.onclick = () => {
      ps.bgMode = btn.dataset.pbg;
      body.querySelectorAll('[data-pbg]').forEach((x) => x.classList.toggle('active', x === btn));
      activeViewport3D.sync(ps, state.selectedBlockId);
    };
  });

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

  body.querySelector('#p3d-copy-img').onclick = () => {
    const snap = activeViewport3D.snapshot();
    const bar = body.querySelector('#p3d-snap-bar');
    bar.innerHTML = `
      <img src="${snap.dataUrl}" draggable="true" alt="3D 투시 복사 이미지" />
      <div class="panel-sub" style="flex:1;">복사됨 · Procreate에서 붙여넣기하거나 왼쪽 이미지를 꾹 눌러 드래그하세요</div>
      <button id="p3d-snap-close" class="mini-btn">닫기</button>
    `;
    bar.classList.remove('hidden');
    bar.querySelector('#p3d-snap-close').onclick = () => bar.classList.add('hidden');
    copyImageDataURLToClipboard(snap.dataUrl).then((ok) => {
      if (ok) showToast('3D 투시 이미지 복사됨 · Procreate에 바로 붙여넣기하세요');
      else showToast('아래 썸네일을 꾹 눌러 Procreate로 드래그하세요');
    });
  };

  body.querySelector('#p3d-send-canvas').onclick = () => {
    const snap = activeViewport3D.snapshot();
    const copyState = JSON.parse(JSON.stringify(state.perspectiveState));
    const linked = { type: 'perspective', state: copyState };
    const board = getActiveBoard();

    if (state.editing3DItemId && board) {
      const target = board.items.find((i) => i.id === state.editing3DItemId);
      if (target) {
        target.src = snap.dataUrl;
        const aspect = Math.max(0.2, snap.width / Math.max(1, snap.height));
        target.height = target.width / aspect;
        target.linked3DScene = linked;
        canvasCtrl.clearFilterCache();
        scheduleBoardSave(true);
        showToast('3D 투시 카드를 업데이트했습니다.');
      }
    } else {
      const label = copyState.fisheyeEnabled ? `3D 어안 투시` : `3D 투시 (${copyState.focalLengthMM}mm)`;
      addSingleImageToCanvas(snap.dataUrl, snap.width, snap.height, label, linked);
      showToast('3D 투시 장면을 정비율로 캔버스에 올렸습니다.');
    }
    closeAuxSheet();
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
          <div class="panel-row">
            <span class="panel-sub">도형 추가 (${cur.blocks.length}/${MAX_BLOCKS})</span>
          </div>
          <div class="seg-bar">
            <button class="secondary-btn" data-add-shape="box">+ 직육면체</button>
            <button class="secondary-btn" data-add-shape="cylinder">+ 원기둥</button>
            <button class="secondary-btn" data-add-shape="cone">+ 원뿔</button>
          </div>
          <div class="chip-scroll">
            ${cur.blocks.map((b) => `<button class="chip-sel ${b.id === state.selectedBlockId ? 'active' : ''}" data-sel-block="${b.id}">${escapeHtml(b.name)}</button>`).join('')}
          </div>
          ${sel ? `
            <div class="panel-row">
              <div style="display:flex;align-items:center;gap:8px;">
                <input id="blk-color" type="color" class="color-well" value="${sel.color || '#c5ccd6'}" title="도형 색상" />
                <span class="panel-title">${escapeHtml(sel.name)}</span>
              </div>
              <div class="ctx-actions">
                <button id="blk-ground" class="mini-btn">바닥 맞춤</button>
                <button id="blk-dup" class="mini-btn">복제</button>
                <button id="blk-del" class="mini-btn danger">삭제</button>
              </div>
            </div>
            ${sliderHtml('blk-px', '위치 X', -25, 25, 0.2, sel.posX, '')}
            ${sliderHtml('blk-py', '위치 Y', 0, 22, 0.2, sel.posY, '')}
            ${sliderHtml('blk-pz', '위치 Z', -28, 18, 0.2, sel.posZ, '')}
            ${sliderHtml('blk-sx', '가로 W', 0.3, 20, 0.2, sel.scaleX, '')}
            ${sliderHtml('blk-sy', '높이 H', 0.3, 24, 0.2, sel.scaleY, '')}
            ${sliderHtml('blk-sz', '깊이 D', 0.3, 20, 0.2, sel.scaleZ, '')}
            ${sliderHtml('blk-ry', '회전 Y', -180, 180, 1, sel.rotY, '°')}
          ` : '<div class="panel-sub">위 버튼으로 직육면체·원기둥·원뿔을 추가하세요.</div>'}
        </div>
      `;

      ctrl.querySelectorAll('[data-add-shape]').forEach((b) => {
        b.onclick = () => {
          if (cur.blocks.length >= MAX_BLOCKS) { showToast(`최대 ${MAX_BLOCKS}개까지 배치할 수 있습니다.`); return; }
          const shape = b.dataset.addShape;
          const names = { box: '직육면체', cylinder: '원기둥', cone: '원뿔' };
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
        ctrl.querySelector('#blk-color').oninput = (e) => {
          sel.color = e.target.value;
          activeViewport3D.sync(cur, sel.id);
        };
        bindSlider(ctrl, 'blk-px', (v) => { sel.posX = v; activeViewport3D.sync(cur, sel.id); }, '');
        bindSlider(ctrl, 'blk-py', (v) => { sel.posY = v; activeViewport3D.sync(cur, sel.id); }, '');
        bindSlider(ctrl, 'blk-pz', (v) => { sel.posZ = v; activeViewport3D.sync(cur, sel.id); }, '');
        bindSlider(ctrl, 'blk-sx', (v) => { sel.scaleX = v; activeViewport3D.sync(cur, sel.id); }, '');
        bindSlider(ctrl, 'blk-sy', (v) => { sel.scaleY = v; activeViewport3D.sync(cur, sel.id); }, '');
        bindSlider(ctrl, 'blk-sz', (v) => { sel.scaleZ = v; activeViewport3D.sync(cur, sel.id); }, '');
        bindSlider(ctrl, 'blk-ry', (v) => { sel.rotY = v; activeViewport3D.sync(cur, sel.id); }, '°');

        ctrl.querySelector('#blk-ground').onclick = () => { sel.posY = Number((sel.scaleY * 0.5).toFixed(2)); activeViewport3D.sync(cur, sel.id); renderPerspectiveControls(); };
        ctrl.querySelector('#blk-dup').onclick = () => {
          if (cur.blocks.length >= MAX_BLOCKS) return;
          const dup = { ...sel, id: uid(), name: sel.name + ' 복사', posX: Number((sel.posX + 2).toFixed(2)) };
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
          <div class="panel-title">렌즈 화각 (초광각 ~ 망원)</div>
          <div class="seg-bar">
            ${[10, 14, 24, 35, 50, 85].map((mm) => `<button class="seg-btn ${Math.abs(cur.focalLengthMM - mm) < 1 ? 'active' : ''}" data-mm="${mm}">${mm}mm</button>`).join('')}
          </div>
          ${sliderHtml('cam-fov', '화각 미세', 8, 100, 1, cur.focalLengthMM, 'mm')}
          <div class="panel-row">
            <span class="panel-title">어안렌즈 (곡선 광각 왜곡)</span>
            <button id="tog-fisheye" class="secondary-btn">${cur.fisheyeEnabled ? '어안: 켜짐' : '어안: 꺼짐'}</button>
          </div>
          ${cur.fisheyeEnabled ? sliderHtml('cam-fish', '어안 곡률', 0.15, 1.4, 0.05, cur.fisheyeStrength, '') : ''}
          <div class="pop-sep"></div>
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
      ctrl.querySelector('#tog-fisheye').onclick = () => {
        cur.fisheyeEnabled = !cur.fisheyeEnabled;
        if (cur.fisheyeEnabled && cur.focalLengthMM > 18) cur.focalLengthMM = 14;
        activeViewport3D.sync(cur, state.selectedBlockId);
        renderPerspectiveControls();
      };
      if (cur.fisheyeEnabled) {
        bindSlider(ctrl, 'cam-fish', (v) => { cur.fisheyeStrength = v; activeViewport3D.sync(cur, state.selectedBlockId); }, '');
      }
      bindSlider(ctrl, 'cam-gsp', (v) => { cur.gridSpacing = v; activeViewport3D.sync(cur, state.selectedBlockId); }, 'm');
      ctrl.querySelector('#tog-grid').onclick = () => { cur.showGrid = !cur.showGrid; activeViewport3D.sync(cur, state.selectedBlockId); renderPerspectiveControls(); };
      ctrl.querySelector('#tog-hor').onclick = () => { cur.showHorizon = !cur.showHorizon; activeViewport3D.sync(cur, state.selectedBlockId); renderPerspectiveControls(); };
      ctrl.querySelector('#tog-vp').onclick = () => { cur.showVanishingLines = !cur.showVanishingLines; activeViewport3D.sync(cur, state.selectedBlockId); renderPerspectiveControls(); };
      ctrl.querySelector('#tog-human').onclick = () => { cur.showHumanScale = !cur.showHumanScale; activeViewport3D.sync(cur, state.selectedBlockId); renderPerspectiveControls(); };
    } else {
      ctrl.innerHTML = `
        <div class="panel-card">
          <div class="panel-title">하늘 · 바닥 색상</div>
          <div class="panel-row">
            <label style="display:flex;align-items:center;gap:6px;font-size:11px;">
              <input id="col-sky" type="color" class="color-well" value="${cur.skyColor || '#232d3b'}" />
              <span>하늘·배경 색</span>
            </label>
            <label style="display:flex;align-items:center;gap:6px;font-size:11px;">
              <input id="col-ground" type="color" class="color-well" value="${cur.groundColor || '#2b2f38'}" />
              <span>바닥 색</span>
            </label>
          </div>
          <div class="pop-sep"></div>
          <div class="panel-row">
            <span class="panel-title">태양 광원 & 대기 안개</span>
            <button id="tog-lgizmo" class="secondary-btn">${cur.showLightGizmo ? '광원표시: ON' : '광원표시: OFF'}</button>
          </div>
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
      ctrl.querySelector('#col-sky').oninput = (e) => {
        cur.skyColor = e.target.value;
        cur.bgMode = 'sky';
        body.querySelectorAll('[data-pbg]').forEach((x) => x.classList.toggle('active', x.dataset.pbg === 'sky'));
        activeViewport3D.sync(cur, state.selectedBlockId);
      };
      ctrl.querySelector('#col-ground').oninput = (e) => { cur.groundColor = e.target.value; activeViewport3D.sync(cur, state.selectedBlockId); };
      ctrl.querySelector('#tog-lgizmo').onclick = () => {
        cur.showLightGizmo = !cur.showLightGizmo;
        body.querySelector('#p3d-light-gizmo').classList.toggle('active', cur.showLightGizmo);
        activeViewport3D.sync(cur, state.selectedBlockId);
        renderPerspectiveControls();
      };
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

// 2. Articulated Real 3D Pose Studio Sheet (WebXR Hand L/R, LeePerrySmith Head, Mixamo Xbot Body + Direct Joint Drag + Bg Mode + Expand)
function renderPoseSheet() {
  const body = document.getElementById('aux-content');
  const ps = state.poseState;
  if (typeof ps.showLightGizmo !== 'boolean') ps.showLightGizmo = true;
  if (typeof ps.showJointDots !== 'boolean') ps.showJointDots = true;
  if (typeof ps.showWireframe !== 'boolean') ps.showWireframe = false;
  if (!ps.bgMode) ps.bgMode = 'black';
  if (!ps.controlMode) ps.controlMode = 'ring';

  const descs = getJointDescriptors(ps.modelKind, state.customPoseBones);
  if (!descs.some((d) => d.id === state.selectedJointId)) {
    state.selectedJointId = descs[0].id;
  }

  const getPoseHint = () => (
    ps.controlMode === 'drag'
      ? '노란 끝점·관절점을 끌어 포즈 조절 · 배경: 시점'
      : '관절점 탭: 3축 링 회전 · 배경 드래그: 시점'
  );

  body.innerHTML = `
    <div class="panel-stack">
      <div class="panel-row">
        <div class="seg-bar" style="flex:1;">
          <button class="seg-btn ${ps.modelKind === 'hand' ? 'active' : ''}" data-mk="hand">오른손</button>
          <button class="seg-btn ${ps.modelKind === 'handLeft' ? 'active' : ''}" data-mk="handLeft">왼손</button>
          <button class="seg-btn ${ps.modelKind === 'head' ? 'active' : ''}" data-mk="head">두상</button>
          <button class="seg-btn ${ps.modelKind === 'fullBody' ? 'active' : ''}" data-mk="fullBody">몸 전체</button>
        </div>
        <button id="pose-load-glb" class="secondary-btn" title="내 .glb/.gltf 3D 모델 불러오기">+ .glb</button>
      </div>
      <div class="panel-row">
        <button id="pose-copy-img" class="secondary-btn" style="flex:1;">이미지 복사</button>
        <button id="pose-send-canvas" class="primary-btn" style="flex:1;">${state.editing3DItemId ? '3D 카드 업데이트' : '캔버스에 올리기'}</button>
      </div>
      <div id="pose-viewport" class="viewport-3d ${state.expanded3D ? 'expanded' : ''}">
        <div class="viewport-3d-toolbar">
          <div class="vp-tool-group">
            <button class="vp-btn ${ps.controlMode === 'ring' ? 'active' : ''}" data-pose-cm="ring">링조작</button>
            <button class="vp-btn ${ps.controlMode === 'drag' ? 'active' : ''}" data-pose-cm="drag">드래그</button>
          </div>
          <div class="vp-tool-group">
            <button id="pose-dots-tog" class="vp-btn ${ps.showJointDots ? 'active' : ''}">점</button>
            <button id="pose-wire-tog" class="vp-btn ${ps.showWireframe ? 'active' : ''}">와이어</button>
            <button id="pose-light-gizmo" class="vp-btn ${ps.showLightGizmo ? 'active' : ''}">광원</button>
            <button id="pose-expand-btn" class="vp-btn ${state.expanded3D ? 'active' : ''}">${state.expanded3D ? '기본크기' : '크게보기'}</button>
          </div>
        </div>
        <div id="pose-load-status" class="viewport-3d-status hidden"></div>
        <div class="viewport-3d-bottombar">
          <div class="vp-tool-group">
            <button class="vp-btn ${ps.bgMode === 'black' ? 'active' : ''}" data-pose-bg="black">검정</button>
            <button class="vp-btn ${ps.bgMode === 'white' ? 'active' : ''}" data-pose-bg="white">흰색</button>
            <button class="vp-btn ${ps.bgMode === 'transparent' ? 'active' : ''}" data-pose-bg="transparent">투명</button>
          </div>
          <span id="pose-vp-hint" class="viewport-3d-hint">${getPoseHint()}</span>
        </div>
      </div>
      <div id="pose-snap-bar" class="snap-drag-bar hidden"></div>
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

  const statusEl = body.querySelector('#pose-load-status');
  activeViewport3D = new PoseViewport3D(body.querySelector('#pose-viewport'), {
    onJointTapped: (jointId) => {
      state.selectedJointId = jointId;
      state.poseLightMode = false;
      renderPoseControls();
    },
    onJointRotated: (jointId, angles) => {
      if (jointId !== state.selectedJointId) return;
      syncSliderDisplay(body, 'j-x', angles.x, '°');
      syncSliderDisplay(body, 'j-y', angles.y, '°');
      syncSliderDisplay(body, 'j-z', angles.z, '°');
    },
    onStatusChange: (msg) => {
      if (!statusEl) return;
      if (msg) {
        statusEl.textContent = msg;
        statusEl.classList.remove('hidden');
      } else {
        statusEl.classList.add('hidden');
      }
    },
    onCustomBonesDiscovered: (bones) => {
      state.customPoseBones = bones;
      state.selectedJointId = bones[0]?.id || 'root';
      renderPoseControls();
      showToast(`커스텀 3D 모델 로드됨 (관절 ${Math.max(0, bones.length - 1)}개 감지)`);
    }
  });
  activeViewport3D.sync(ps, state.selectedJointId);

  body.querySelectorAll('[data-pose-cm]').forEach((btn) => {
    btn.onclick = () => {
      ps.controlMode = btn.dataset.poseCm;
      if (ps.controlMode === 'drag') ps.showJointDots = true;
      body.querySelectorAll('[data-pose-cm]').forEach((x) => x.classList.toggle('active', x === btn));
      body.querySelector('#pose-dots-tog').classList.toggle('active', ps.showJointDots);
      const hintEl = body.querySelector('#pose-vp-hint');
      if (hintEl) hintEl.textContent = getPoseHint();
      activeViewport3D.sync(ps, state.selectedJointId);
      showToast(ps.controlMode === 'drag' ? '드래그 모드: 노란 끝점·관절을 끌어 포즈를 잡으세요' : '링조작 모드: 관절점을 눌러 3축 링으로 정밀 회전하세요');
    };
  });

  body.querySelector('#pose-dots-tog').onclick = (e) => {
    ps.showJointDots = !ps.showJointDots;
    e.currentTarget.classList.toggle('active', ps.showJointDots);
    activeViewport3D.sync(ps, state.selectedJointId);
  };

  body.querySelector('#pose-wire-tog').onclick = (e) => {
    ps.showWireframe = !ps.showWireframe;
    e.currentTarget.classList.toggle('active', ps.showWireframe);
    activeViewport3D.sync(ps, state.selectedJointId);
  };

  body.querySelector('#pose-light-gizmo').onclick = (e) => {
    ps.showLightGizmo = !ps.showLightGizmo;
    e.currentTarget.classList.toggle('active', ps.showLightGizmo);
    activeViewport3D.sync(ps, state.selectedJointId);
    if (state.poseLightMode) renderPoseControls();
  };

  body.querySelector('#pose-expand-btn').onclick = (e) => {
    state.expanded3D = !state.expanded3D;
    document.getElementById('aux-sheet').classList.toggle('expanded-3d', state.expanded3D);
    body.querySelector('#pose-viewport').classList.toggle('expanded', state.expanded3D);
    e.currentTarget.classList.toggle('active', state.expanded3D);
    e.currentTarget.textContent = state.expanded3D ? '기본크기' : '크게보기';
  };

  body.querySelectorAll('[data-pose-bg]').forEach((btn) => {
    btn.onclick = () => {
      ps.bgMode = btn.dataset.poseBg;
      body.querySelectorAll('[data-pose-bg]').forEach((x) => x.classList.toggle('active', x === btn));
      activeViewport3D.sync(ps, state.selectedJointId);
    };
  });

  body.querySelector('#pose-load-glb').onclick = () => {
    const inp = document.getElementById('input-custom-glb');
    inp.value = '';
    inp.onchange = async (ev) => {
      const file = ev.target.files?.[0];
      if (!file || !activeViewport3D) return;
      body.querySelectorAll('[data-mk]').forEach((x) => x.classList.remove('active'));
      state.customPoseBones = null;
      await activeViewport3D.loadCustomGLBFile(file, state.poseState, 'root');
    };
    inp.click();
  };

  body.querySelectorAll('[data-mk]').forEach((b) => {
    b.onclick = () => {
      const keepGizmo = ps.showLightGizmo;
      const keepDots = ps.showJointDots;
      const keepWire = ps.showWireframe;
      const keepBg = ps.bgMode;
      const keepCm = ps.controlMode;
      state.customPoseBones = null;
      state.poseState = createDefaultPoseState(b.dataset.mk);
      state.poseState.showLightGizmo = keepGizmo;
      state.poseState.showJointDots = keepDots;
      state.poseState.showWireframe = keepWire;
      state.poseState.bgMode = keepBg;
      state.poseState.controlMode = keepCm;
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

  body.querySelector('#pose-copy-img').onclick = () => {
    const snap = activeViewport3D.snapshot();
    const bar = body.querySelector('#pose-snap-bar');
    bar.innerHTML = `
      <img src="${snap.dataUrl}" draggable="true" alt="3D 모델 복사 이미지" />
      <div class="panel-sub" style="flex:1;">복사됨 · Procreate에서 붙여넣기하거나 왼쪽 이미지를 꾹 눌러 드래그하세요</div>
      <button id="pose-snap-close" class="mini-btn">닫기</button>
    `;
    bar.classList.remove('hidden');
    bar.querySelector('#pose-snap-close').onclick = () => bar.classList.add('hidden');
    copyImageDataURLToClipboard(snap.dataUrl).then((ok) => {
      if (ok) showToast('3D 모델 이미지 복사됨 · Procreate에 바로 붙여넣기하세요');
      else showToast('아래 썸네일을 꾹 눌러 Procreate로 드래그하세요');
    });
  };

  body.querySelector('#pose-send-canvas').onclick = () => {
    const snap = activeViewport3D.snapshot();
    const copyState = JSON.parse(JSON.stringify(state.poseState));
    const linked = { type: 'pose', state: copyState };
    const board = getActiveBoard();
    const labels = { head: '두상', fullBody: '몸 전체', hand: '오른손', handLeft: '왼손', custom: '커스텀 3D' };
    const lbl = labels[copyState.modelKind] || '3D 모델';

    if (state.editing3DItemId && board) {
      const target = board.items.find((i) => i.id === state.editing3DItemId);
      if (target) {
        target.src = snap.dataUrl;
        const aspect = Math.max(0.2, snap.width / Math.max(1, snap.height));
        target.height = target.width / aspect;
        target.linked3DScene = linked;
        canvasCtrl.clearFilterCache();
        scheduleBoardSave(true);
        showToast('3D 포즈 카드를 업데이트했습니다.');
      }
    } else {
      addSingleImageToCanvas(snap.dataUrl, snap.width, snap.height, `3D ${lbl}`, linked);
      showToast(`3D ${lbl} 장면을 정비율로 올렸습니다.`);
    }
    closeAuxSheet();
  };

  function renderPoseControls() {
    const ctrl = body.querySelector('#pose-controls');
    const cur = state.poseState;
    body.querySelector('#pose-tab-joint').classList.toggle('active', !state.poseLightMode);
    body.querySelector('#pose-tab-light').classList.toggle('active', state.poseLightMode);

    if (state.poseLightMode) {
      ctrl.innerHTML = `
        <div class="panel-card">
          <div class="panel-row">
            <span class="panel-title">3D 조명 위치 조절</span>
            <button id="pose-tog-lg" class="secondary-btn">${cur.showLightGizmo ? '광원표시: ON' : '광원표시: OFF'}</button>
          </div>
          ${sliderHtml('pl-az', '광원 수평', -180, 180, 1, cur.light.azimuth, '°')}
          ${sliderHtml('pl-el', '광원 높이', -30, 85, 1, cur.light.elevation, '°')}
          ${sliderHtml('pl-int', '주광 강도', 0.4, 4.0, 0.1, cur.light.intensity, '')}
          ${sliderHtml('pl-amb', '환경광', 0.1, 1.5, 0.05, cur.light.ambient, '')}
        </div>
      `;
      ctrl.querySelector('#pose-tog-lg').onclick = () => {
        cur.showLightGizmo = !cur.showLightGizmo;
        body.querySelector('#pose-light-gizmo').classList.toggle('active', cur.showLightGizmo);
        activeViewport3D.sync(cur, state.selectedJointId);
        renderPoseControls();
      };
      bindSlider(ctrl, 'pl-az', (v) => { cur.light.azimuth = v; activeViewport3D.sync(cur, state.selectedJointId); }, '°');
      bindSlider(ctrl, 'pl-el', (v) => { cur.light.elevation = v; activeViewport3D.sync(cur, state.selectedJointId); }, '°');
      bindSlider(ctrl, 'pl-int', (v) => { cur.light.intensity = v; activeViewport3D.sync(cur, state.selectedJointId); }, '');
      bindSlider(ctrl, 'pl-amb', (v) => { cur.light.ambient = v; activeViewport3D.sync(cur, state.selectedJointId); }, '');
      return;
    }

    const list = getJointDescriptors(cur.modelKind, state.customPoseBones);
    const active = list.find((d) => d.id === state.selectedJointId) || list[0];
    const ang = cur.joints[active.id] || { x: 0, y: 0, z: 0 };

    ctrl.innerHTML = `
      <div class="panel-card">
        <div class="chip-scroll">
          ${list.map((d) => `<button class="chip-sel ${d.id === active.id ? 'active' : ''}" data-jid="${d.id}">${escapeHtml(d.name)}</button>`).join('')}
        </div>
        <div class="panel-row">
          <span class="panel-title">선택 관절: ${escapeHtml(active.name)}</span>
          <div class="ctx-actions">
            <button id="j-reset" class="mini-btn">이 관절 초기화</button>
            <button id="j-reset-all" class="mini-btn">전체 초기화</button>
          </div>
        </div>
        ${active.x[0] < active.x[1] ? sliderHtml('j-x', '굽힘 X', active.x[0], active.x[1], 1, ang.x, '°') : ''}
        ${active.y[0] < active.y[1] ? sliderHtml('j-y', '비틀기 Y', active.y[0], active.y[1], 1, ang.y, '°') : ''}
        ${active.z[0] < active.z[1] ? sliderHtml('j-z', '벌림·기울임 Z', active.z[0], active.z[1], 1, ang.z, '°') : ''}
      </div>
    `;

    ctrl.querySelectorAll('[data-jid]').forEach((b) => {
      b.onclick = () => {
        state.selectedJointId = b.dataset.jid;
        activeViewport3D.sync(cur, state.selectedJointId);
        if (cur.showJointDots !== false) {
          activeViewport3D.attachJointGizmo(state.selectedJointId);
        }
        renderPoseControls();
      };
    });
    ctrl.querySelector('#j-reset').onclick = () => {
      cur.joints[active.id] = { x: 0, y: 0, z: 0 };
      activeViewport3D.sync(cur, active.id);
      renderPoseControls();
    };
    ctrl.querySelector('#j-reset-all').onclick = () => {
      cur.joints = {};
      activeViewport3D.sync(cur, active.id);
      renderPoseControls();
      showToast('모든 관절을 기본 자세로 되돌렸습니다.');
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
      { label: '3/4 측면 (로우앵글)', j: { head: { x: -12, y: -36, z: -5 } } },
      { label: '내려다보기 (하이앵글)', j: { head: { x: 22, y: 24, z: 6 } } },
      { label: '완전 측면 프로필', j: { head: { x: 0, y: 80, z: 0 } } }
    ];
    const p = presets[posePresetCounter % presets.length];
    state.poseState.joints = JSON.parse(JSON.stringify(p.j));
    showToast(`두상 포즈: ${p.label}`);
  } else if (k === 'hand' || k === 'handLeft') {
    const s = k === 'handLeft' ? -1 : 1;
    const presets = [
      { label: '손 펼치기', j: {} },
      {
        label: '자연스럽게 쥔 손',
        j: {
          index1: { x: -35, y: 0, z: 0 }, index2: { x: -45, y: 0, z: 0 }, index3: { x: -30, y: 0, z: 0 },
          middle1: { x: -42, y: 0, z: 0 }, middle2: { x: -52, y: 0, z: 0 }, middle3: { x: -35, y: 0, z: 0 },
          ring1: { x: -50, y: 0, z: 0 }, ring2: { x: -58, y: 0, z: 0 }, ring3: { x: -40, y: 0, z: 0 },
          pinky1: { x: -58, y: 0, z: 0 }, pinky2: { x: -64, y: 0, z: 0 }, pinky3: { x: -42, y: 0, z: 0 },
          thumb1: { x: -25, y: 25 * s, z: -12 * s }, thumb2: { x: -28, y: 0, z: 0 }
        }
      },
      {
        label: '주먹 쥐기',
        j: {
          index1: { x: -85, y: 0, z: 0 }, index2: { x: -100, y: 0, z: 0 }, index3: { x: -70, y: 0, z: 0 },
          middle1: { x: -88, y: 0, z: 0 }, middle2: { x: -102, y: 0, z: 0 }, middle3: { x: -70, y: 0, z: 0 },
          ring1: { x: -88, y: 0, z: 0 }, ring2: { x: -102, y: 0, z: 0 }, ring3: { x: -70, y: 0, z: 0 },
          pinky1: { x: -88, y: 0, z: 0 }, pinky2: { x: -102, y: 0, z: 0 }, pinky3: { x: -70, y: 0, z: 0 },
          thumb1: { x: -42, y: 38 * s, z: -20 * s }, thumb2: { x: -55, y: 0, z: 0 }
        }
      },
      {
        label: '검지 가리키기',
        j: {
          middle1: { x: -85, y: 0, z: 0 }, middle2: { x: -100, y: 0, z: 0 }, middle3: { x: -65, y: 0, z: 0 },
          ring1: { x: -85, y: 0, z: 0 }, ring2: { x: -100, y: 0, z: 0 }, ring3: { x: -65, y: 0, z: 0 },
          pinky1: { x: -85, y: 0, z: 0 }, pinky2: { x: -100, y: 0, z: 0 }, pinky3: { x: -65, y: 0, z: 0 },
          thumb1: { x: -35, y: 30 * s, z: -15 * s }, thumb2: { x: -45, y: 0, z: 0 }
        }
      },
      {
        label: '브이 (V) 포즈',
        j: {
          index1: { x: 0, y: 14 * s, z: 0 },
          middle1: { x: 0, y: -14 * s, z: 0 },
          ring1: { x: -88, y: 0, z: 0 }, ring2: { x: -100, y: 0, z: 0 }, ring3: { x: -65, y: 0, z: 0 },
          pinky1: { x: -88, y: 0, z: 0 }, pinky2: { x: -100, y: 0, z: 0 }, pinky3: { x: -65, y: 0, z: 0 },
          thumb1: { x: -38, y: 34 * s, z: -15 * s }, thumb2: { x: -45, y: 0, z: 0 }
        }
      }
    ];
    const p = presets[posePresetCounter % presets.length];
    state.poseState.joints = JSON.parse(JSON.stringify(p.j));
    showToast(`손 포즈: ${p.label}`);
  } else if (k === 'custom') {
    state.poseState.joints = {};
    showToast('커스텀 모델 관절을 초기화했습니다.');
  } else {
    const presets = [
      { label: '기본 T/A 포즈', j: {} },
      {
        label: '자연스러운 차렷',
        j: {
          lShoulder: { x: 5, y: 0, z: -65 }, rShoulder: { x: 5, y: 0, z: 65 },
          lElbow: { x: 0, y: 12, z: 0 }, rElbow: { x: 0, y: -12, z: 0 }
        }
      },
      {
        label: '역동적 액션',
        j: {
          spine: { x: 12, y: -18, z: -6 },
          lShoulder: { x: -45, y: 15, z: -40 }, lElbow: { x: 0, y: 75, z: 0 },
          rShoulder: { x: 25, y: -15, z: 50 }, rElbow: { x: 0, y: -55, z: 0 },
          lHip: { x: -38, y: 0, z: -10 }, lKnee: { x: 45, y: 0, z: 0 },
          rHip: { x: 24, y: 0, z: 8 }, rKnee: { x: 28, y: 0, z: 0 }
        }
      },
      {
        label: '앉기 포즈',
        j: {
          spine: { x: 10, y: 0, z: 0 },
          lHip: { x: -86, y: 0, z: -6 }, lKnee: { x: 88, y: 0, z: 0 },
          rHip: { x: -86, y: 0, z: 6 }, rKnee: { x: 88, y: 0, z: 0 },
          lShoulder: { x: 15, y: 0, z: -62 }, lElbow: { x: 0, y: 45, z: 0 },
          rShoulder: { x: 15, y: 0, z: 62 }, rElbow: { x: 0, y: -45, z: 0 }
        }
      }
    ];
    const p = presets[posePresetCounter % presets.length];
    state.poseState.joints = JSON.parse(JSON.stringify(p.j));
    showToast(`전신 포즈: ${p.label}`);
  }
}

// 3. Palette Diversity Extraction, Color Proportion (%) Bar, Multi-Photo Picker & OKLCH Harmonies
async function extractPaletteForItems(items) {
  const board = getActiveBoard();
  if (!board || !items.length) return;
  const urls = items.map((i) => i.src);
  const colors = await extractPaletteFromDataURLs(urls, state.extractCount);
  const title = items.length === 1 ? (items[0].title || '특징 팔레트') : `선택 ${items.length}장 팔레트`;
  board.palettes.unshift({ id: uid(), name: title, colors });
  scheduleBoardSave(false);
  showToast(`다양한 특징 색 ${colors.length}개를 추출했습니다.`);
}

function renderPaletteSheet() {
  const body = document.getElementById('aux-content');
  const board = getActiveBoard();
  if (!board) return;

  body.innerHTML = `
    <div class="panel-stack">
      <div class="seg-bar">
        <button class="seg-btn ${state.paletteSection === 'palettes' ? 'active' : ''}" id="pal-sec-list">특징 팔레트</button>
        <button class="seg-btn ${state.paletteSection === 'proportion' ? 'active' : ''}" id="pal-sec-prop">색상 비중(%)</button>
        <button class="seg-btn ${state.paletteSection === 'harmony' ? 'active' : ''}" id="pal-sec-harm">조화·그림자</button>
      </div>
      <div id="pal-body" class="panel-stack"></div>
    </div>
  `;

  body.querySelector('#pal-sec-list').onclick = () => { state.paletteSection = 'palettes'; renderPaletteSheet(); };
  body.querySelector('#pal-sec-prop').onclick = () => { state.paletteSection = 'proportion'; renderPaletteSheet(); };
  body.querySelector('#pal-sec-harm').onclick = () => { state.paletteSection = 'harmony'; renderPaletteSheet(); };

  const palBody = body.querySelector('#pal-body');
  const selCount = state.selectedIds.size;

  // Shared Multi-Image Picker Card helper
  const renderMultiPickerHtml = () => {
    if (!board.items.length) return '';
    return `
      <div class="panel-row">
        <span class="panel-sub">${selCount > 0 ? `선택된 사진 ${selCount}장 기준` : `전체 사진 ${board.items.length}장 기준`}</span>
        <button id="tog-sheet-picker" class="mini-btn">${state.showSheetImagePicker ? '사진 선택 접기' : '여러 사진 직접 고르기'}</button>
      </div>
      ${state.showSheetImagePicker ? `
        <div class="thumb-pick-grid">
          ${board.items.map((it) => {
            const picked = state.selectedIds.has(it.id);
            return `
              <div class="thumb-pick-item ${picked ? 'picked' : ''}" data-tpick="${it.id}">
                <img src="${it.src}" alt="" />
                ${picked ? '<span class="thumb-pick-check">✓</span>' : ''}
              </div>
            `;
          }).join('')}
        </div>
      ` : ''}
    `;
  };

  const bindMultiPickerEvents = (container) => {
    const tog = container.querySelector('#tog-sheet-picker');
    if (tog) {
      tog.onclick = () => {
        state.showSheetImagePicker = !state.showSheetImagePicker;
        renderPaletteSheet();
      };
    }
    container.querySelectorAll('[data-tpick]').forEach((el) => {
      el.onclick = () => {
        const id = el.dataset.tpick;
        if (state.selectedIds.has(id)) state.selectedIds.delete(id);
        else state.selectedIds.add(id);
        canvasCtrl.syncCardSelectionDOM();
        updateContextBars();
        renderPaletteSheet();
      };
    });
  };

  if (state.paletteSection === 'palettes') {
    palBody.innerHTML = `
      <div class="panel-card">
        <div class="panel-title">특이·포인트 색 중심 다양한 팔레트 추출</div>
        ${renderMultiPickerHtml()}
        ${sliderHtml('pal-cnt', '추출 색상 수', 4, 15, 1, state.extractCount, '색')}
        <div class="panel-row">
          <button id="btn-do-extract" class="primary-btn" style="flex:1;" ${board.items.length ? '' : 'disabled'}>${selCount > 0 ? `선택 ${selCount}장 팔레트 추출` : '전체 보드 팔레트 추출'}</button>
          <button id="btn-add-cur-col" class="secondary-btn">현재 색 추가</button>
        </div>
      </div>
      <div id="pal-cards" class="panel-stack"></div>
    `;

    bindMultiPickerEvents(palBody);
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
      listEl.innerHTML = '<div class="panel-sub" style="padding:8px;">아직 저장된 팔레트가 없습니다. 위 버튼으로 사진 속 다양한 색을 추출해 보세요.</div>';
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
          showToast('.swatches 다운로드 완료');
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
  } else if (state.paletteSection === 'proportion') {
    // Color Dominance Percentage (%) Analyzer
    palBody.innerHTML = `
      <div class="panel-card">
        <div class="panel-title">사진 속 색상 면적 비중(%) 분석</div>
        <div class="panel-sub">주조색 · 보조색 · 강조색이 실제로 몇 %씩 차지하는지 확인합니다.</div>
        ${renderMultiPickerHtml()}
        ${sliderHtml('prop-k', '분류 색상 수', 3, 8, 1, state.proportionClusterCount, '색')}
        <button id="btn-run-prop" class="primary-btn" ${board.items.length ? '' : 'disabled'}>${selCount > 0 ? `선택 ${selCount}장 비중 계산` : '전체 사진 비중 계산'}</button>
      </div>
      <div id="prop-result-box"></div>
    `;

    bindMultiPickerEvents(palBody);
    bindSlider(palBody, 'prop-k', (v) => { state.proportionClusterCount = Math.round(v); }, '색');

    const renderPropResults = () => {
      const box = palBody.querySelector('#prop-result-box');
      if (!state.proportionData.length) {
        box.innerHTML = '<div class="panel-sub" style="padding:8px;">위 버튼을 누르면 색상 점유율 바가 표시됩니다.</div>';
        return;
      }
      box.innerHTML = `
        <div class="panel-card">
          <div class="panel-row">
            <span class="panel-title">색상 구성 비율</span>
            <button id="btn-save-prop-pal" class="mini-btn">팔레트로 저장</button>
          </div>
          <div class="ratio-bar-track">
            ${state.proportionData.map((d) => `<div class="ratio-bar-seg" data-hex="${d.hex}" style="width:${d.percent}%;background:${d.hex};" title="${d.hex} (${d.percent}%)"></div>`).join('')}
          </div>
          <div class="ratio-legend">
            ${state.proportionData.map((d) => `
              <div class="ratio-legend-item" data-hex="${d.hex}">
                <span class="ratio-dot" style="background:${d.hex};"></span>
                <span class="mono-text">${d.percent}%</span>
                <span class="panel-sub">${d.hex}</span>
              </div>
            `).join('')}
          </div>
        </div>
      `;
      box.querySelector('#btn-save-prop-pal').onclick = () => {
        board.palettes.unshift({
          id: uid(),
          name: `색상 비중 팔레트`,
          colors: state.proportionData.map((d) => d.hex)
        });
        scheduleBoardSave(false);
        state.paletteSection = 'palettes';
        renderPaletteSheet();
        showToast('비중 팔레트를 저장했습니다.');
      };
      box.querySelectorAll('[data-hex]').forEach((el) => {
        el.onclick = () => {
          sketchEngine.color = el.dataset.hex;
          document.getElementById('brush-color-input').value = el.dataset.hex;
          navigator.clipboard?.writeText(el.dataset.hex).catch(() => {});
          showToast(`${el.dataset.hex} 선택 & HEX 복사됨`);
        };
      });
    };

    palBody.querySelector('#btn-run-prop').onclick = async () => {
      const targets = state.selectedIds.size > 0
        ? board.items.filter((i) => state.selectedIds.has(i.id))
        : board.items;
      if (!targets.length) return;
      state.proportionData = await analyzeColorProportionsFromDataURLs(targets.map((t) => t.src), state.proportionClusterCount);
      renderPropResults();
    };

    renderPropResults();
  } else {
    // Perceptual OKLCH Harmonies & 5-Step Painterly Light/Shadow Ramps
    const base = sketchEngine.color;
    const lum = luminancePercent(base);
    const h = computeHarmonies(base);

    const ramps = [
      ['자연 태양광 (따뜻한 빛 · 푸른 하늘 그림자)', h.sunlightRamp],
      ['달빛 · 흐린 날 (차가운 광원 · 차분한 그림자)', h.moonlightRamp],
      ['노을 · 판타지 역광 (황금빛 · 자줏빛 어둠)', h.sunsetRamp]
    ];

    const harmonies = [
      ['보색 (Complementary)', h.complementary],
      ['유사색 (Analogous)', h.analogous],
      ['삼원색 (Triadic)', h.triadic],
      ['분할 보색 (Split Complementary)', h.splitComp]
    ];

    palBody.innerHTML = `
      <div class="panel-card">
        <div class="panel-row">
          <div style="display:flex;align-items:center;gap:10px;">
            <input id="harm-base-picker" type="color" class="color-well" style="width:42px;height:42px;" value="${base}" />
            <div>
              <div class="mono-text">${base}</div>
              <div class="panel-sub">지각 명도(L*): ${lum}% · 색상을 눌러 기준색 변경 가능</div>
            </div>
          </div>
          <button id="harm-copy" class="secondary-btn">HEX 복사</button>
        </div>
      </div>

      ${ramps.map(([title, steps], idx) => `
        <div class="panel-card">
          <div class="panel-row">
            <span class="panel-title">${title}</span>
            <button class="mini-btn" data-save-ramp="${idx}">팔레트 저장</button>
          </div>
          <div class="harmony-ramp">
            ${steps.map((st) => `
              <div class="ramp-step">
                <button class="ramp-swatch" data-hex="${st.hex}" style="background:${st.hex};">${luminancePercent(st.hex)}%</button>
                <span class="ramp-label">${st.label}</span>
              </div>
            `).join('')}
          </div>
        </div>
      `).join('')}

      ${harmonies.map(([title, cols], idx) => `
        <div class="panel-card">
          <div class="panel-row">
            <span class="panel-title">${title}</span>
            <button class="mini-btn" data-save-harm="${idx}">팔레트 저장</button>
          </div>
          <div class="swatch-grid">
            ${cols.map((hex) => `<button class="swatch-tile" data-hex="${hex}" style="background:${hex};">${hex}<br/>L${luminancePercent(hex)}%</button>`).join('')}
          </div>
        </div>
      `).join('')}
    `;

    palBody.querySelector('#harm-base-picker').oninput = (e) => {
      sketchEngine.color = e.target.value.toUpperCase();
      document.getElementById('brush-color-input').value = sketchEngine.color;
      renderPaletteSheet();
    };
    palBody.querySelector('#harm-copy').onclick = () => {
      navigator.clipboard?.writeText(base).catch(() => {});
      showToast(`${base} 복사됨`);
    };
    palBody.querySelectorAll('[data-save-ramp]').forEach((b) => {
      b.onclick = () => {
        const [title, steps] = ramps[Number(b.dataset.saveRamp)];
        board.palettes.unshift({ id: uid(), name: title, colors: steps.map((s) => s.hex) });
        scheduleBoardSave(false);
        showToast('명암·그림자 팔레트를 저장했습니다.');
      };
    });
    palBody.querySelectorAll('[data-save-harm]').forEach((b) => {
      b.onclick = () => {
        const [title, cols] = harmonies[Number(b.dataset.saveHarm)];
        board.palettes.unshift({ id: uid(), name: title, colors: cols });
        scheduleBoardSave(false);
        showToast('색채 조화 팔레트를 저장했습니다.');
      };
    });
    palBody.querySelectorAll('[data-hex]').forEach((sb) => {
      sb.onclick = () => {
        sketchEngine.color = sb.dataset.hex;
        document.getElementById('brush-color-input').value = sb.dataset.hex;
        navigator.clipboard?.writeText(sb.dataset.hex).catch(() => {});
        showToast(`${sb.dataset.hex} 브러시 적용 & HEX 복사됨`);
      };
    });
  }
}

// 4. Multi-Source Online Reference Recommender + Direct Internet Web Search Hub
function renderOnlineSheet() {
  const body = document.getElementById('aux-content');
  if (!navigator.onLine) {
    body.innerHTML = '<div class="panel-card"><div class="panel-title">현재 오프라인 상태입니다</div><div class="panel-sub">인터넷에 연결되면 Openverse · 미술관 · Wikimedia · 웹 검색을 사용할 수 있습니다.</div></div>';
    return;
  }

  const isWebTab = state.onlineSourceFilter === 'web';

  body.innerHTML = `
    <div class="panel-stack">
      <div class="panel-row">
        <input id="online-q" class="text-input" value="${escapeHtml(state.onlineQuery)}" placeholder="한글·영어 검색 (예: 절벽, 손, 성, misty forest)" />
        <button id="online-go" class="primary-btn">${isWebTab ? '구글검색' : '검색'}</button>
      </div>
      <div class="seg-bar">
        ${[['all', '전체'], ['photo', '사진'], ['museum', '미술관'], ['wiki', '위키'], ['web', '인터넷 검색']].map(([k, lbl]) =>
          `<button class="seg-btn ${state.onlineSourceFilter === k ? 'active' : ''}" data-src-filter="${k}">${lbl}</button>`
        ).join('')}
      </div>
      ${isWebTab ? `
        <div class="panel-card">
          <div class="panel-title">바로 인터넷 이미지 검색</div>
          <div class="panel-sub">위 검색창에 키워드를 입력하고 원하는 사이트를 누르세요. 찾은 이미지를 꾹 눌러 '복사'한 뒤 아래 버튼으로 캔버스에 바로 올릴 수 있습니다.</div>
          <div class="web-search-grid">
            <button class="web-engine-btn" data-web-engine="google">Google 이미지<span>가장 방대한 자료 검색</span></button>
            <button class="web-engine-btn" data-web-engine="pinterest">Pinterest<span>일러스트·배경 컨셉</span></button>
            <button class="web-engine-btn" data-web-engine="artstation">ArtStation<span>판타지·배경 원화</span></button>
            <button class="web-engine-btn" data-web-engine="unsplash">Unsplash<span>고화질 무료 실사</span></button>
            <button class="web-engine-btn" data-web-engine="pixabay">Pixabay<span>무료 풍경·인물 사진</span></button>
            <button class="web-engine-btn" data-web-engine="ddg">DuckDuckGo 이미지<span>빠른 웹 이미지 검색</span></button>
          </div>
        </div>
        <div class="panel-card">
          <div class="panel-title">웹에서 찾은 이미지 캔버스에 바로 올리기</div>
          <button id="web-paste-clipboard" class="primary-btn" style="width:100%;">복사한 이미지 바로 붙여넣기 (클립보드)</button>
          <div class="panel-sub">또는 이미지 주소(URL)를 붙여넣어 바로 추가할 수 있습니다.</div>
          <div class="panel-row">
            <input id="web-img-url" class="text-input" placeholder="https://... 이미지 주소 붙여넣기" />
            <button id="web-img-url-add" class="secondary-btn">추가</button>
          </div>
        </div>
      ` : `
        <button id="online-mood" class="secondary-btn">현재 색감(${sketchEngine.color}) 분위기 자료 추천</button>
        <div class="chip-scroll">
          ${FANTASY_PRESETS.map((p) => `<button class="chip-sel" data-preset-q="${escapeHtml(p.query)}">${p.label}</button>`).join('')}
        </div>
        <div id="online-results">
          ${state.onlineLoading && !state.onlineResults.length ? '<div class="panel-sub" style="padding:16px;text-align:center;">5개 오픈소스 라이브러리에서 레퍼런스 찾는 중...</div>' : ''}
          ${!state.onlineLoading && !state.onlineResults.length ? '<div class="panel-sub" style="padding:16px;text-align:center;">위 테마를 누르거나 한글·영어 키워드로 검색하세요. 원하는 이미지가 없으면 [인터넷 검색] 탭에서 구글·핀터레스트로 바로 찾을 수 있습니다.</div>' : ''}
          ${state.onlineResults.length ? `
            <div class="panel-sub" style="margin-bottom:6px;">검색 결과 ${state.onlineResults.length}장 · 탭하면 캔버스에 바로 올라갑니다</div>
            <div class="ref-grid">
              ${state.onlineResults.map((r, i) => `
                <div class="ref-result" data-ref-idx="${i}">
                  <img src="${r.thumbUrl}" loading="lazy" alt="${escapeHtml(r.title)}" />
                  <div class="ref-result-title">${escapeHtml(r.title)}</div>
                  <div class="ref-result-src">${escapeHtml(r.source)} · 탭하여 추가</div>
                </div>
              `).join('')}
            </div>
            ${state.onlineHasMore ? `
              <button id="online-more" class="secondary-btn" style="width:100%;margin-top:10px;" ${state.onlineLoading ? 'disabled' : ''}>
                ${state.onlineLoading ? '불러오는 중...' : '더 불러오기'}
              </button>
            ` : ''}
          ` : ''}
        </div>
      `}
    </div>
  `;

  const openWebEngine = (engine, rawQ) => {
    const q = (rawQ || '').trim() || 'fantasy landscape concept art';
    state.onlineQuery = (rawQ || '').trim();
    const enc = encodeURIComponent(q);
    const urls = {
      google: `https://www.google.com/search?tbm=isch&q=${enc}`,
      pinterest: `https://www.pinterest.com/search/pins/?q=${enc}`,
      artstation: `https://www.artstation.com/search?sort_by=relevance&query=${enc}`,
      unsplash: `https://unsplash.com/s/photos/${encodeURIComponent(q.replace(/\s+/g, '-'))}`,
      pixabay: `https://pixabay.com/images/search/${enc}/`,
      ddg: `https://duckduckgo.com/?q=${enc}&iax=images&ia=images`
    };
    window.open(urls[engine] || urls.google, '_blank', 'noopener');
  };

  const runSearch = async (q, append = false) => {
    const trimmed = (q || '').trim();
    if (!trimmed) return;
    if (state.onlineSourceFilter === 'web') {
      openWebEngine('google', trimmed);
      return;
    }
    state.onlineQuery = trimmed;
    if (!append) {
      state.onlinePage = 1;
      state.onlineResults = [];
    } else {
      state.onlinePage += 1;
    }
    state.onlineLoading = true;
    renderOnlineSheet();

    const batch = await searchOnlineReferences(trimmed, state.onlineSourceFilter, state.onlinePage);
    if (append) {
      const seen = new Set(state.onlineResults.map((x) => x.thumbUrl));
      const fresh = batch.filter((x) => !seen.has(x.thumbUrl));
      state.onlineResults = [...state.onlineResults, ...fresh];
      state.onlineHasMore = fresh.length > 0;
    } else {
      state.onlineResults = batch;
      state.onlineHasMore = batch.length >= 6;
    }
    state.onlineLoading = false;
    renderOnlineSheet();
  };

  body.querySelector('#online-go').onclick = () => runSearch(body.querySelector('#online-q').value, false);
  body.querySelector('#online-q').onkeydown = (e) => { if (e.key === 'Enter') runSearch(e.target.value, false); };

  body.querySelectorAll('[data-src-filter]').forEach((b) => {
    b.onclick = () => {
      state.onlineSourceFilter = b.dataset.srcFilter;
      if (state.onlineSourceFilter !== 'web' && state.onlineQuery.trim()) {
        runSearch(state.onlineQuery, false);
      } else {
        renderOnlineSheet();
      }
    };
  });

  if (isWebTab) {
    body.querySelectorAll('[data-web-engine]').forEach((b) => {
      b.onclick = () => openWebEngine(b.dataset.webEngine, body.querySelector('#online-q').value);
    });

    body.querySelector('#web-paste-clipboard').onclick = async () => {
      if (!navigator.clipboard || !navigator.clipboard.read) {
        showToast('브라우저에서 클립보드 읽기를 지원하지 않습니다. 아래 URL 입력을 사용해 주세요.');
        return;
      }
      try {
        const items = await navigator.clipboard.read();
        for (const clipItem of items) {
          const imgType = clipItem.types.find((t) => t.startsWith('image/'));
          if (imgType) {
            const blob = await clipItem.getType(imgType);
            const file = new File([blob], 'clipboard.png', { type: imgType });
            const res = await fileToResizedDataURL(file);
            addSingleImageToCanvas(res.dataUrl, res.width, res.height, '웹 복사 이미지');
            showToast('클립보드 이미지를 캔버스에 추가했습니다.');
            return;
          }
        }
        // Fallback: check if clipboard holds an image URL string
        const txt = await navigator.clipboard.readText().catch(() => '');
        if (txt && /^https?:\/\//i.test(txt.trim())) {
          const res = await fetchImageAsDataURL(txt.trim());
          addSingleImageToCanvas(res.dataUrl, res.width, res.height, '웹 이미지');
          showToast('클립보드 URL 이미지를 캔버스에 추가했습니다.');
          return;
        }
        showToast('클립보드에 복사된 이미지가 없습니다.');
      } catch {
        showToast('클립보드 접근이 거부되었습니다. 사파리에서 허용하거나 URL을 붙여넣어 주세요.');
      }
    };

    body.querySelector('#web-img-url-add').onclick = async () => {
      const rawUrl = body.querySelector('#web-img-url').value.trim();
      if (!/^https?:\/\//i.test(rawUrl)) {
        showToast('http:// 또는 https:// 로 시작하는 이미지 주소를 입력해 주세요.');
        return;
      }
      showToast('웹 이미지를 불러오는 중...');
      try {
        const res = await fetchImageAsDataURL(rawUrl);
        addSingleImageToCanvas(res.dataUrl, res.width, res.height, '웹 이미지');
        body.querySelector('#web-img-url').value = '';
        showToast('웹 이미지를 캔버스에 추가했습니다.');
      } catch {
        showToast('이미지를 불러올 수 없는 주소입니다. 이미지를 직접 복사해서 붙여넣어 주세요.');
      }
    };
    return;
  }

  body.querySelector('#online-mood').onclick = () => runSearch(suggestedQueryForColor(sketchEngine.color), false);
  body.querySelectorAll('[data-preset-q]').forEach((b) => {
    b.onclick = () => runSearch(b.dataset.presetQ, false);
  });

  const moreBtn = body.querySelector('#online-more');
  if (moreBtn) {
    moreBtn.onclick = () => runSearch(state.onlineQuery, true);
  }

  body.querySelectorAll('[data-ref-idx]').forEach((tile) => {
    tile.onclick = async () => {
      const item = state.onlineResults[Number(tile.dataset.refIdx)];
      showToast('캔버스에 추가하는 중...');
      try {
        const res = await fetchImageAsDataURL(item.fullUrl || item.thumbUrl, item.thumbUrl);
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

function syncSliderDisplay(container, id, val, unit) {
  const input = container.querySelector('#' + id);
  const readout = container.querySelector('#' + id + '-val');
  if (!input) return;
  input.value = val;
  const step = Number(input.step) || 1;
  if (readout) readout.textContent = (step < 1 ? Number(val).toFixed(1) : Math.round(val)) + unit;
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
