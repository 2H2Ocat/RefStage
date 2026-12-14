// Online Reference Recommender (Wikimedia Commons + The Met Open Access API, CORS-safe, zero API keys)
import { hexToRgb, rgbToHsb } from './palette.js';

export const FANTASY_PRESETS = [
  { label: '절벽·협곡', query: 'dramatic cliff canyon landscape' },
  { label: '고딕 성·유적', query: 'medieval castle ruins gothic' },
  { label: '안개 숲', query: 'misty ancient forest fog' },
  { label: '극적인 구름', query: 'dramatic storm clouds sunset' },
  { label: '폭포·계곡', query: 'giant waterfall valley rock' },
  { label: '설산·빙하', query: 'snow mountain glacier dramatic' },
  { label: '사막·신전', query: 'desert temple ruins sandstone' },
  { label: '고전 풍경화', query: 'romanticism landscape oil painting mountain' }
];

export function suggestedQueryForColor(hex) {
  const { r, g, b } = hexToRgb(hex);
  const { h, s, b: v } = rgbToHsb(r, g, b);
  if (s < 0.14) return v > 0.65 ? 'misty snow mountain fog' : 'dark basalt cliff storm';
  if (h < 0.08 || h >= 0.92) return 'sunset canyon red rock dramatic sky';
  if (h < 0.17) return 'golden hour desert temple sunlight';
  if (h < 0.44) return 'ancient forest moss waterfall';
  if (h < 0.60) return 'glacier lagoon turquoise cliff';
  if (h < 0.75) return 'twilight mountain castle blue mist';
  return 'purple twilight dramatic clouds landscape';
}

async function fetchWikimedia(query) {
  const params = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrsearch: `filetype:bitmap ${query}`,
    gsrnamespace: '6',
    gsrlimit: '14',
    prop: 'imageinfo',
    iiprop: 'url',
    iiurlwidth: '720',
    format: 'json',
    origin: '*'
  });
  try {
    const res = await fetch(`https://commons.wikimedia.org/w/api.php?${params.toString()}`);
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
        source: 'Wikimedia'
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchMetMuseum(query) {
  try {
    const res = await fetch(`https://collectionapi.metmuseum.org/public/collection/v1/search?hasImages=true&q=${encodeURIComponent(query)}`);
    const json = await res.json();
    const ids = (json?.objectIDs || []).slice(0, 6);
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
        source: 'The Met'
      }));
  } catch {
    return [];
  }
}

export async function searchOnlineReferences(query) {
  const [wiki, met] = await Promise.all([fetchWikimedia(query), fetchMetMuseum(query)]);
  const seen = new Set();
  return [...wiki, ...met].filter((item) => {
    if (seen.has(item.thumbUrl)) return false;
    seen.add(item.thumbUrl);
    return true;
  });
}

export async function fetchImageAsDataURL(url) {
  const res = await fetch(url);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve({ dataUrl: reader.result, width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
