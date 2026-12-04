// Whole-phrase and whole-sentence translation (Arabic <-> English).
// The dictionary lookup is word-level, so a phrase or a sentence needs its own path: one free keyless call, cached so it works offline afterwards.
import { fetchJson } from './config.js';
import { kvGet, kvSet } from '../js/store.js';
import { isOnline } from './network.js';

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();

// 500 chars max: the proxy caps one call at 500.
async function gtx(text, from, to) {
  const j = await fetchJson('https://translate.googleapis.com/translate_a/single?client=gtx&sl=' + from + '&tl=' + to + '&dt=t&q=' + encodeURIComponent(text.slice(0, 500)), { timeout: 7000 });
  return clean((j?.[0] || []).map((x) => x?.[0] || '').join(''));
}

// to = 'en' or 'ar'. Returns '' when there is no usable translation (offline, blocked, or the same text back).
export async function translateSentence(text, to) {
  const src = clean(text); if (!src) return '';
  const from = to === 'en' ? 'ar' : 'en';
  const key = 'snt:' + from + '>' + to + ':' + src.toLowerCase();
  const cached = await kvGet(key); if (cached) return cached;
  if (!isOnline()) return '';
  let out = '';
  try { out = await gtx(src, from, to); } catch { out = ''; }
  const want = to === 'en' ? /[a-z]/i : /[\u0600-\u06FF]/;
  if (!out || !want.test(out) || out.toLowerCase() === src.toLowerCase()) return '';
  await kvSet(key, out);
  return out;
}
