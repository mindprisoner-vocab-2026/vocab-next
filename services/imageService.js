// Photos. Provider chain; each provider: { name, needsKey, search(term, {limit}) -> [{url,thumb,credit,source}] }.
// Wikimedia works with no key. Unsplash/Pexels must go through YOUR proxy (keys stay server-side) - see server/proxy-example.
import { fetchJson, SERVICE_CONFIG, DEFAULT_PHOTO_PROXY } from './config.js';
import { requireOnline } from './network.js';
import { getSettings, kvGet } from '../js/store.js';
import { dbGet, dbPut } from '../js/db.js';
import { PHOTO_MAP } from '../data/photoMap.js';
import { isSensitiveTerm, hasSensitive, isRiskyBodyTerm, hasRiskyPhotoText } from '../data/sensitive.js';

const IMG_RE = /\.(jpe?g|png)(\?|$)/i;
const stripTags = (x) => String(x || '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ');
const tokens = (x) => stripTags(x).toLowerCase().replace(/\.[a-z]{3,4}$/, '').split(/[^a-z0-9]+/).filter(Boolean);
const forms = (term) => { const w = term.toLowerCase().trim(); return [w, w + 's', w + 'es', w.replace(/y$/, 'ies')]; };

/* How well does a candidate photo depict `term`? Title/tags/categories must actually contain the word; loose keyword hits score 0. */
const UNSAFE = /\b(nude|naked|nsfw|sexy|sex|erotic|lingerie|underwear|bikini|topless|boudoir|fetish|porn|adult|escort|stripper|crossdress|satin|glamou?r|seductive|hot girls?|babe|breasts?|nipple|corpse|gore|blood|dead|murder|weapon)\b/i;
export function scorePhoto(term, c) {
  if (hasRiskyPhotoText(stripTags(c.title) + ' ' + (c.tags || []).join(' ') + ' ' + (c.categories || '') + ' ' + (c.url || ''))) return -100;
  if (isSensitiveTerm(term) || hasSensitive(stripTags(c.title) + ' ' + (c.tags || []).join(' ') + ' ' + (c.categories || '') + ' ' + (c.url || ''))) return -100;
  if (UNSAFE.test(stripTags(c.title) + ' ' + (c.tags || []).join(' ') + ' ' + (c.categories || ''))) return -100;
  const fs = forms(term); const multi = term.includes(' ');
  const title = tokens(c.title).join(' '); const tt = tokens(c.title);
  let s = 0;
  if (multi ? title.includes(term.toLowerCase()) : tt.some((t) => fs.includes(t))) s += 50;
  if ((c.tags || []).some((t) => fs.includes(String(t).toLowerCase()))) s += 30;
  if ((c.categories || '').toLowerCase().split(/[|;]/).some((cat) => tokens(cat).some((t) => fs.includes(t)))) s += 30;
  if (c.photo) s += 5;
  if (s && tt.length <= 3 && tt.filter((t) => !fs.includes(t)).length <= 1) s += 15; // title is essentially just the word
  if (s) s -= 2 * Math.max(0, tt.length - 6);
  return s;
}

// مفيش مصادر صور خارجية خالص (قرار دايم): الصور من الخريطة المنسّقة بس.
const providers = {};

export function placeholderImage() { // quiet neutral placeholder: no word, no poster
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"><rect width="640" height="400" fill="#eef0f3"/><g fill="none" stroke="#b7bdc7" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"><rect x="260" y="150" width="120" height="100" rx="12"/><circle cx="295" cy="185" r="10"/><path d="M268 240l30-32 22 22 14-14 38 24"/></g></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
// قفل طارئ: أي صورة مش من الخريطة المنسّقة (Wikimedia FilePath) متتعرضش ولا تتجاب، لحد ما نراجع كل مصدر لوحده.
const EXTERNAL_IMAGES = false; // ثابت، مش feature flag
export const isCuratedUrl = (u) => typeof u === 'string' && u.startsWith('https://commons.wikimedia.org/wiki/Special:FilePath/');
export async function searchPhotos(term, opts = {}) {
  if (!EXTERNAL_IMAGES) return [];
  if (isSensitiveTerm(term) || hasSensitive(opts.hint)) return [];
  requireOnline('Finding new photos');
  const ids = SERVICE_CONFIG.photos.concat((await proxyUrl()) && !SERVICE_CONFIG.photos.includes('proxy') ? ['proxy'] : []);
  const q = opts.hint ? term + ' ' + opts.hint : term;
  const ck = 'pq:' + term.toLowerCase() + '|' + (opts.hint || ''); const { kvGet, kvSet } = await import('../js/store.js');
  const hit = await kvGet(ck).catch(() => null); if (hit && Date.now() - hit.at < 3 * 24 * 3600 * 1000 && hit.items?.length) return hit.items.filter((x) => !hasSensitive((x.title || '') + ' ' + (x.tags || []).join(' ')));
  const found = await searchPhotosFresh(term, q, ids, opts);
  if (found.length) kvSet(ck, { at: Date.now(), items: found }).catch(() => {});
  return found;
}
async function searchPhotosFresh(term, q, ids, opts) {
  const r1 = await searchPhotosRaw(term, q, ids, opts);
  if (opts.hint && r1.length < 3) { const r2 = await searchPhotosRaw(term, term, ids, opts).catch(() => []); return r1.concat(r2.filter((x) => !r1.some((y) => y.url === x.url))).slice(0, opts.limit || 12); }
  return r1;
}
// Hint = up to 2 meaningful words from the meaning, e.g. bank -> "financial institution".
const HSTOP = new Set('a an the of or and to in on at for with by from that which who whom whose is are be being been as it its this these those one any some something someone where when what while there their they them have has had does done made make makes holds hold especially usually typically often used use using very more most than into over under about'.split(' '));
export function meaningHint(term, def) {
  const t = String(term || '').toLowerCase();
  return String(def || '').toLowerCase().replace(/\([^)]*\)/g, ' ').split(/[^a-z]+/).filter((w) => w.length > 3 && !HSTOP.has(w) && !t.includes(w)).slice(0, 2).join(' ');
}
async function searchPhotosRaw(term, query, ids, opts) {
  let lastErr; const settled = await Promise.all(ids.map((id) => providers[id].search(query, opts).catch((e) => { lastErr = e; return []; })));
  const all = []; const seen = new Set();
  for (const c of settled.flat()) { if (!c.url || seen.has(c.url)) continue; seen.add(c.url); c.score = scorePhoto(term, c); if (c.score > -100) all.push(c); }
  if (!all.length && lastErr) throw new Error(lastErr.status === 429 || proxyLimited() ? 'خدمة الصور وصلت للحد المسموح دلوقتي. جرّب بعد شوية، أو ارفع صورة من جهازك.' : 'خدمة الصور مش بتردّ دلوقتي. جرّب تاني بعد شوية.');
  const good = all.filter((c) => c.score >= 30).sort((a, b) => b.score - a.score);
  // كلمات اللبس/الجسم الحساسة: صورة واحدة بس، مفيش معرض
  return (good.length ? good : all).slice(0, isRiskyBodyTerm(term) ? 1 : (opts.limit || 12));
}
const baseForms = (t) => { const w = t.toLowerCase().trim(); const o = [w]; if (/ies$/.test(w)) o.push(w.slice(0, -3) + 'y'); if (/(ses|xes|ches|shes)$/.test(w)) o.push(w.slice(0, -2)); if (/s$/.test(w)) o.push(w.slice(0, -1)); return o; };
export function curatedPhoto(term) {
  if (isSensitiveTerm(term)) return null;
  for (const f of baseForms(term)) { const file = PHOTO_MAP[f]; if (file) return { url: 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(file) + '?width=600', credit: 'Wikimedia Commons: ' + decodeURIComponent(file).replace(/_/g, ' ').slice(0, 60), source: 'Wikimedia Commons (curated)' }; }
  return null;
}
// Strict: only a verified photo from the curated map. Otherwise null (neutral placeholder + More Photos).
export async function findMainImage(term, firstPos = 'noun') {
  if (isSensitiveTerm(term)) return null;
  const cur = curatedPhoto(term); if (cur) return cur;
  return null; // not in the verified map: neutral placeholder, the user can pick from More Photos
}
export async function wikipediaPhoto(term) { return null; }

/* ---- local image store (offline) ---- */
export async function saveImageLocally(term, remoteUrl, meta = {}) {
  const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 20000); let blob; try { const res = await fetch(remoteUrl, { signal: ac.signal }); if (!res.ok) throw new Error('image download failed'); blob = await res.blob(); } finally { clearTimeout(tm); }
  await dbPut('images', { key: term + '|' + remoteUrl, term, url: remoteUrl, blob, savedAt: Date.now(), ...meta });
  return blob;
}
export async function saveBlobLocally(term, url, blob, meta = {}) { await dbPut('images', { key: term + '|' + url, term, url, blob, savedAt: Date.now(), ...meta }); }
export async function getMainImageUrl(entry) {
  if (!entry?.mainImage || isSensitiveTerm(entry.term) || !isCuratedUrl(entry.mainImage.url)) return null;
  const row = await dbGet('images', entry.term + '|' + entry.mainImage.url);
  if (row?.blob) return URL.createObjectURL(row.blob);
  return navigator.onLine !== false ? entry.mainImage.url : null;
}
export async function getSavedImageBlobUrl(term, url) {
  if (!isCuratedUrl(url)) return null;
  const row = await dbGet('images', term + '|' + url); return row?.blob ? URL.createObjectURL(row.blob) : null;
}

/* ---- picture-quiz distractors: a few concrete nouns whose photos are saved locally once, so picture questions work for a single word and offline ---- */
const CONCRETE = ['table', 'bridge', 'mountain', 'window', 'river', 'forest', 'market', 'village'];
export async function getDistractorImages(n, exclude = []) {
  if (!EXTERNAL_IMAGES) return [];
  const { kvGet, kvSet } = await import('../js/store.js');
  const cache = (await kvGet('distractorImages')) || {}; const out = [];
  for (const w of CONCRETE.filter((x) => !exclude.includes(x))) {
    if (out.length >= n) break;
    let url = cache[w] && (await getSavedImageBlobUrl(w, cache[w]));
    if (!url && navigator.onLine !== false) {
      try { const f = await providers.wikimedia.main(w); if (f) { await saveImageLocally(w, f.url, { distractor: true }); cache[w] = f.url; await kvSet('distractorImages', cache); url = await getSavedImageBlobUrl(w, f.url); } } catch { /* skip */ }
    }
    if (url) out.push({ term: w, url });
  }
  return out;
}

async function proxyUrl() { const u = ((await getSettings()).photoProxyUrl || '').trim(); return u || DEFAULT_PHOTO_PROXY; }
