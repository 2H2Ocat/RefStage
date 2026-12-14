// IndexedDB local storage for boards, image blobs/dataURLs, and sketch PNGs

const DB_NAME = 'RefStageDB_v1';
const DB_VERSION = 1;

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('boards')) {
        db.createObjectStore('boards', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('sketches')) {
        db.createObjectStore('sketches', { keyPath: 'boardId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function uid() {
  if (crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9);
}

export function createEmptyBoard(name = '메인 레퍼런스 보드') {
  return {
    id: uid(),
    name,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    items: [],
    notes: [],
    palettes: [],
    isGlobalGrayscale: false,
    isGlobalFlipH: false,
    showAnnotations: true,
    viewport: { x: 0, y: 0, scale: 1 }
  };
}

export async function loadAllBoards() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('boards', 'readonly');
    const store = tx.objectStore('boards');
    const req = store.getAll();
    req.onsuccess = () => {
      const list = req.result || [];
      list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveBoard(board) {
  board.updatedAt = Date.now();
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('boards', 'readwrite');
    tx.objectStore('boards').put(board);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteBoardFromDB(boardId) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['boards', 'sketches'], 'readwrite');
    tx.objectStore('boards').delete(boardId);
    tx.objectStore('sketches').delete(boardId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadSketchDataURL(boardId) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('sketches', 'readonly');
    const req = tx.objectStore('sketches').get(boardId);
    req.onsuccess = () => resolve(req.result ? req.result.dataUrl : null);
    req.onerror = () => reject(req.error);
  });
}

export async function saveSketchDataURL(boardId, dataUrl) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('sketches', 'readwrite');
    tx.objectStore('sketches').put({ boardId, dataUrl, updatedAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Downsample an uploaded File or Image to keep iPad Split View RAM low while preserving clarity */
export function fileToResizedDataURL(file, maxSide = 1600) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        let tw = w;
        let th = h;
        if (Math.max(w, h) > maxSide) {
          const ratio = maxSide / Math.max(w, h);
          tw = Math.round(w * ratio);
          th = Math.round(h * ratio);
        }
        const c = document.createElement('canvas');
        c.width = tw;
        c.height = th;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, tw, th);
        resolve({ dataUrl: c.toDataURL('image/jpeg', 0.88), width: tw, height: th });
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
