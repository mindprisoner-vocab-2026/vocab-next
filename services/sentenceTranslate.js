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

// A paragraph, a sentence, or a whole article: split into chunks the proxy accepts, translate them in order.
function chunks(text) {
  const out = [];
  for (const para of String(text).split(/\r?\n+/)) {
    const p = clean(para); if (!p) continue;
    const parts = p.match(/[^.!?\u061F\u2026]+[.!?\u061F\u2026]*\s*/g) || [p];
    let buf = '';
    for (const piece of parts) {
      if (buf && (buf + piece).length > 450) { out.push(buf.trim()); buf = piece; } else { buf += piece; }
      while (buf.length > 450) { out.push(buf.slice(0, 450).trim()); buf = buf.slice(450); }
    }
    if (buf.trim()) out.push(buf.trim());
  }
  return out;
}

// to = 'en' or 'ar'. onProgress(done, total). Returns '' if any chunk fails (offline or blocked).
export async function translateLong(text, to, onProgress) {
  const list = chunks(text); if (!list.length) return '';
  const res = [];
  for (let i = 0; i < list.length; i++) {
    if (onProgress) onProgress(i, list.length);
    const t = await translateSentence(list[i], to);
    if (!t) return '';
    res.push(t);
  }
  if (onProgress) onProgress(list.length, list.length);
  return res.join('\n\n');
}
