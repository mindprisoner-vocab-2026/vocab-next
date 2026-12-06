// الصور: مكتبة منسّقة محفوظة جوه التطبيق (assets/words). مفيش أي طلب صورة لبره، ومفيش بحث ولا AI ولا رفع.
// الكلمة اللي مش في المكتبة بتظهر من غير صورة.
import { PHOTO_MAP, IMAGE_MANIFEST } from '../data/photoMap.js';
import { isSensitiveTerm, isBodyPartTerm } from '../data/sensitive.js';
import { isImageHidden, loadImagePrefs } from './imagePrefs.js';
loadImagePrefs();

export function placeholderImage() { // quiet neutral placeholder: no word, no poster
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"><rect width="640" height="400" fill="#eef0f3"/><g fill="none" stroke="#b7bdc7" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"><rect x="260" y="150" width="120" height="100" rx="12"/><circle cx="295" cy="185" r="10"/><path d="M268 240l30-32 22 22 14-14 38 24"/></g></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
const baseForms = (t) => { const w = String(t || '').toLowerCase().trim(); const o = [w]; if (/ies$/.test(w)) o.push(w.slice(0, -3) + 'y'); if (/(ses|xes|ches|shes)$/.test(w)) o.push(w.slice(0, -2)); if (/s$/.test(w)) o.push(w.slice(0, -1)); return o; };
const BY_WORD = new Map(IMAGE_MANIFEST.map((e) => [e.word, e]));
import { isBlocked, noteBlocked } from './dataSaver.js';
const localUrl = (file) => new URL('../assets/words/' + file, import.meta.url).href;
export function curatedPhoto(term) {
  if (isSensitiveTerm(term) || isBodyPartTerm(term)) return null;
  for (const f of baseForms(term)) { const e = BY_WORD.get(f); if (e && PHOTO_MAP[f] && !isImageHidden(f)) return { url: localUrl(e.file), word: f, credit: (e.author_clean || '') + (e.license ? ' · ' + e.license : '') }; }
  return null;
}
export const imageCredit = (term) => curatedPhoto(term)?.credit || '';
export async function findMainImage(term) { if (isBlocked('images')) { noteBlocked('images'); return null; } await loadImagePrefs(); return curatedPhoto(term); }
export async function getMainImageUrl(entry) { if (isBlocked('images')) { noteBlocked('images'); return null; } await loadImagePrefs(); return entry && entry.term ? (curatedPhoto(entry.term)?.url || null) : null; }

// Picture-quiz distractors: random words from the local library (no network).
export async function getDistractorImages(n, exclude = []) {
  await loadImagePrefs();
  const ex = new Set(exclude.map((x) => String(x).toLowerCase()));
  const pool = IMAGE_MANIFEST.filter((e) => !ex.has(e.word) && !isSensitiveTerm(e.word) && !isBodyPartTerm(e.word) && !isImageHidden(e.word));
  const seen = new Set(); const out = [];
  for (let i = pool.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [pool[i], pool[j]] = [pool[j], pool[i]]; }
  for (const e of pool) { if (out.length >= n) break; if (seen.has(e.file)) continue; seen.add(e.file); out.push({ term: e.word, url: localUrl(e.file) }); }
  return out;
}
