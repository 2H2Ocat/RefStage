// Multi-Source Free Open Reference Search (No API Keys Required, CORS-enabled)
// Sources: Openverse (700M+ Flickr/Rawpixel/Stock CC photos), Art Institute of Chicago, Cleveland Museum of Art, Wikimedia Commons, The Met
import { hexToRgb, rgbToHsb } from './palette.js';

export const FANTASY_PRESETS = [
  { label: '절벽·협곡', query: 'dramatic cliff canyon rock landscape' },
  { label: '고딕 성·유적', query: 'medieval castle ruins gothic architecture' },
  { label: '안개 숲', query: 'misty ancient forest sunlight fog' },
  { label: '극적인 구름', query: 'dramatic storm clouds sunset sky' },
  { label: '폭포·계곡', query: 'waterfall valley river cliff' },
  { label: '설산·빙하', query: 'snowy mountain peak glacier' },
  { label: '사막·신전', query: 'desert canyon ancient temple ruins' },
  { label: '손·인체 포즈', query: 'human hand gesture anatomy sculpture' },
  { label: '갑옷·중세', query: 'medieval knight armor sword museum' },
  { label: '고전 풍경화', query: 'romanticism landscape oil painting mountain' }
];

// Helpful Korean -> English art reference keyword dictionary so Korean searches return tons of rich results
const KO_TO_EN = {
  '절벽': 'dramatic cliff rock',
  '협곡': 'canyon gorge cliff',
  '성': 'medieval castle fortress',
  '성채': 'medieval fortress citadel castle',
  '유적': 'ancient ruins temple',
  '폐허': 'abandoned ruins medieval',
  '신전': 'ancient stone temple columns',
  '숲': 'ancient forest trees mist',
  '안개': 'misty fog atmosphere landscape',
  '구름': 'dramatic clouds sky',
  '하늘': 'dramatic sky clouds',
  '노을': 'sunset golden hour dramatic sky',
  '밤하늘': 'night sky stars milky way',
  '바다': 'ocean waves stormy sea coast',
  '폭포': 'waterfall cliff river',
  '호수': 'mountain lake reflection mist',
  '산': 'mountain peak alpine landscape',
  '설산': 'snow mountain glacier peak',
  '사막': 'desert sand dunes sunlight',
  '동굴': 'cave cavern rock light',
  '바위': 'rock cliff boulder texture',
  '나무': 'ancient gnarled tree forest',
  '꽃': 'flowers botanical close up',
  '도시': 'cityscape architecture street',
  '골목': 'old alleyway architecture street',
  '건물': 'historic architecture building facade',
  '인테리어': 'historic hall interior lighting',
  '손': 'human hand fingers gesture',
  '얼굴': 'human portrait face lighting',
  '두상': 'head bust sculpture anatomy',
  '인체': 'human figure anatomy sculpture',
  '포즈': 'figure pose dance sculpture',
  '갑옷': 'medieval armor knight',
  '검': 'medieval sword blade',
  '옷': 'drapery fabric folds costume',
  '주름': 'cloth folds drapery fabric',
  '고양이': 'cat feline animal',
  '늑대': 'wolf wildlife animal',
  '말': 'horse galloping animal',
  '새': 'eagle bird wings flight',
  '불': 'fire flames embers dark',
  '물': 'water splash ripples surface',
  '번개': 'lightning storm sky',
  '빛': 'dramatic light rays chiaroscuro',
  '판타지': 'dramatic misty mountain castle landscape',
  '배경': 'epic landscape scenery nature'
};

export function normalizeSearchQuery(raw) {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (!/[가-힣]/.test(trimmed)) return trimmed;

  const words = trimmed.split(/[\s,·]+/).filter(Boolean);
  const mapped = [];
  for (const w of words) {
    if (KO_TO_EN[w]) {
      mapped.push(KO_TO_EN[w]);
    } else {
      // Partial substring check
      let matched = false;
      for (const [k, v] of Object.entries(KO_TO_EN)) {
        if (w.includes(k)) {
          mapped.push(v);
          matched = true;
          break;
        }
      }
      if (!matched) mapped.push(w);
    }
  }
  return mapped.join(' ');
}

export function suggestedQueryForColor(hex) {
  const { r, g, b } = hexToRgb(hex);
  const { h, s, b: v } = rgbToHsb(r, g, b);
  if (s < 0.14) return v > 0.65 ? 'misty snow mountain fog landscape' : 'dark basalt cliff storm clouds';
  if (h < 0.08 || h >= 0.92) return 'sunset canyon red rock dramatic sky';
  if (h < 0.17) return 'golden hour desert temple sunlight';
  if (h < 0.44) return 'ancient forest moss waterfall sunlight';
  if (h < 0.60) return 'glacier lagoon turquoise cliff ocean';
  if (h < 0.75) return 'twilight mountain castle blue mist';
  return 'purple twilight dramatic clouds fantasy landscape';
}

// 1. Openverse API v1 (700M+ Flickr, Rawpixel, Stock, Museum photos — zero API key, CORS enabled)
async function fetchOpenverse(query, page = 1) {
  const params = new URLSearchParams({
    q: query,
    page_size: '24',
    page: String(page),
    mature: 'false'
  });
  try {
    const res = await fetch(`https://api.openverse.org/v1/images/?${params.toString()}`);
    if (!res.ok) return [];
    const json = await res.json();
    const list = json?.results || [];
    return list
      .filter((r) => r && (r.thumbnail || r.url))
      .map((r) => ({
        id: `ov_${r.id}`,
        title: r.title || query,
        thumbUrl: r.thumbnail || r.url,
        fullUrl: r.url || r.thumbnail,
        source: r.source ? `Openverse (${r.source})` : 'Openverse',
        category: 'photo'
      }));
  } catch {
    return [];
  }
}

// 2. Art Institute of Chicago Open Access API (High-res paintings, architecture, sculpture)
async function fetchArtic(query, page = 1) {
  const params = new URLSearchParams({
    q: query,
    fields: 'id,title,image_id',
    limit: '12',
    page: String(page)
  });
  try {
    const res = await fetch(`https://api.artic.edu/api/v1/artworks/search?${params.toString()}`);
    if (!res.ok) return [];
    const json = await res.json();
    const iiif = json?.config?.iiif_url || 'https://www.artic.edu/iiif/2';
    return (json?.data || [])
      .filter((item) => item && item.image_id)
      .map((item) => ({
        id: `artic_${item.id}`,
        title: item.title || `Artic #${item.id}`,
        thumbUrl: `${iiif}/${item.image_id}/full/600,/0/default.jpg`,
        fullUrl: `${iiif}/${item.image_id}/full/1200,/0/default.jpg`,
        source: 'Chicago Art',
        category: 'museum'
      }));
  } catch {
    return [];
  }
}

// 3. Cleveland Museum of Art Open Access API
async function fetchCleveland(query, page = 1) {
  const skip = (page - 1) * 12;
  const params = new URLSearchParams({
    q: query,
    has_image: '1',
    limit: '12',
    skip: String(skip)
  });
  try {
    const res = await fetch(`https://openaccess-api.clevelandart.org/api/artworks/?${params.toString()}`);
    if (!res.ok) return [];
    const json = await res.json();
    return (json?.data || [])
      .filter((a) => a?.images?.web?.url)
      .map((a) => ({
        id: `cma_${a.id}`,
        title: a.title || `CMA #${a.id}`,
        thumbUrl: a.images.web.url,
        fullUrl: a.images.web.url,
        source: 'Cleveland Art',
        category: 'museum'
      }));
  } catch {
    return [];
  }
}

// 4. Wikimedia Commons API
async function fetchWikimedia(query, page = 1) {
  const offset = (page - 1) * 12;
  const params = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrsearch: `filetype:bitmap ${query}`,
    gsrnamespace: '6',
    gsrlimit: '12',
    gsroffset: String(offset),
    prop: 'imageinfo',
    iiprop: 'url',
    iiurlwidth: '720',
    format: 'json',
    origin: '*'
  });
  try {
    const res = await fetch(`https://commons.wikimedia.org/w/api.php?${params.toString()}`);
    if (!res.ok) return [];
    const json = await res.json();
    const pages = json?.query?.pages || {};
    const out = [];
    for (const p of Object.values(pages)) {
      const info = p.imageinfo?.[0];
      const thumb = info?.thumburl || info?.url;
      if (!thumb || /\.(svg|pdf|tif|tiff)$/i.test(info?.url || '')) continue;
      out.push({
        id: `wiki_${p.pageid}`,
        title: (p.title || '').replace(/^File:/, '').replace(/_/g, ' '),
        thumbUrl: thumb,
        fullUrl: info?.url || thumb,
        source: 'Wikimedia',
        category: 'wiki'
      });
    }
    return out;
  } catch {
    return [];
  }
}

// 5. The Met Museum Open Access API
async function fetchMetMuseum(query, page = 1) {
  try {
    const res = await fetch(`https://collectionapi.metmuseum.org/public/collection/v1/search?hasImages=true&q=${encodeURIComponent(query)}`);
    if (!res.ok) return [];
    const json = await res.json();
    const start = (page - 1) * 6;
    const ids = (json?.objectIDs || []).slice(start, start + 6);
    const objs = await Promise.all(
      ids.map((id) =>
        fetch(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`)
          .then((r) => r.json())
          .catch(() => null)
      )
    );
    return objs
      .filter((o) => o && o.primaryImageSmall)
      .map((o) => ({
        id: `met_${o.objectID}`,
        title: o.title || `Met #${o.objectID}`,
        thumbUrl: o.primaryImageSmall,
        fullUrl: o.primaryImage || o.primaryImageSmall,
        source: 'The Met',
        category: 'museum'
      }));
  } catch {
    return [];
  }
}

/** Interleave results from multiple sources so user gets rich variety right at the top */
function interleave(arrays) {
  const out = [];
  const maxLen = Math.max(0, ...arrays.map((a) => a.length));
  for (let i = 0; i < maxLen; i++) {
    for (const arr of arrays) {
      if (arr[i]) out.push(arr[i]);
    }
  }
  return out;
}

export async function searchOnlineReferences(rawQuery, sourceFilter = 'all', page = 1) {
  const query = normalizeSearchQuery(rawQuery);
  if (!query) return [];

  let buckets = [];
  if (sourceFilter === 'photo') {
    buckets = [await fetchOpenverse(query, page)];
  } else if (sourceFilter === 'museum') {
    buckets = await Promise.all([fetchArtic(query, page), fetchCleveland(query, page), fetchMetMuseum(query, page)]);
  } else if (sourceFilter === 'wiki') {
    buckets = [await fetchWikimedia(query, page)];
  } else {
    buckets = await Promise.all([
      fetchOpenverse(query, page),
      fetchArtic(query, page),
      fetchCleveland(query, page),
      fetchWikimedia(query, page),
      fetchMetMuseum(query, page)
    ]);
  }

  const mixed = interleave(buckets);
  const seen = new Set();
  return mixed.filter((item) => {
    if (seen.has(item.thumbUrl)) return false;
    seen.add(item.thumbUrl);
    return true;
  });
}

/** Downloads image into DataURL for offline IndexedDB + Palette/Eyedropper support, with safe fallback */
export async function fetchImageAsDataURL(url, fallbackUrl = null) {
  const tryFetch = async (target) => {
    const res = await fetch(target);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const blob = await res.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          // Downscale if huge so iPad RAM stays happy
          const maxSide = 1600;
          let w = img.naturalWidth;
          let h = img.naturalHeight;
          if (Math.max(w, h) > maxSide) {
            const ratio = maxSide / Math.max(w, h);
            w = Math.round(w * ratio);
            h = Math.round(h * ratio);
            const c = document.createElement('canvas');
            c.width = w;
            c.height = h;
            c.getContext('2d').drawImage(img, 0, 0, w, h);
            resolve({ dataUrl: c.toDataURL('image/jpeg', 0.9), width: w, height: h });
          } else {
            resolve({ dataUrl: reader.result, width: w, height: h });
          }
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  };

  try {
    return await tryFetch(url);
  } catch {
    if (fallbackUrl && fallbackUrl !== url) {
      try {
        return await tryFetch(fallbackUrl);
      } catch {
        // Fall through to direct image load
      }
    }
    // Last fallback: load URL directly as <img> source so it still displays even if CORS blocks fetch()
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve({ dataUrl: url, width: img.naturalWidth || 600, height: img.naturalHeight || 450 });
      img.onerror = reject;
      img.src = url;
    });
  }
}
