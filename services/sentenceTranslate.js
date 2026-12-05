// Whole-phrase and whole-sentence translation (Arabic <-> English).
// The dictionary lookup is word-level, so a phrase or a sentence needs its own path: one free keyless call, cached so it works offline afterwards.
import { fetchJson } from './config.js';
import { proxied } from './proxy.js';
const viaProxy = (url) => { const u = proxied(url); if (!u) throw new Error('blocked host'); return u; };
import { kvGet, kvSet } from '../js/store.js';
import { isOnline } from './network.js';

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();

// 500 chars max: the proxy caps one call at 500.
async function gtx(text, from, to) {
  const j = await fetchJson(viaProxy('https://translate.googleapis.com/translate_a/single?client=gtx&sl=' + from + '&tl=' + to + '&dt=t&q=' + encodeURIComponent(text.slice(0, 500))), { timeout: 10000 });
  return clean((j?.[0] || []).map((x) => x?.[0] || '').join(''));
}

// The proxy (and Google behind it) rate-limits bursts with a 429; a short backoff fixes almost all of them.
// True when the last failed translation failed because the translator was busy (429).
let lastBusy = false;
export function wasBusy() { return lastBusy; }

async function gtxRetry(text, from, to) {
  lastBusy = false;
  let lastErr = null;
  for (let i = 0; i < 4; i++) {
    try { const out = await gtx(text, from, to); if (out) return out; } catch (e) {
      lastErr = e;
      // 429 = the translator is throttling us: wait longer before the next try.
      const busy = /429/.test(String(e && e.message));
      await new Promise((r) => setTimeout(r, busy ? 1200 * (i + 1) : 400 * (i + 1)));
    }
  }
  lastBusy = /429/.test(String(lastErr && lastErr.message));
  return '';
}

// to = 'en' or 'ar'. Returns '' when there is no usable translation (offline, blocked, or the same text back).
export async function translateSentence(text, to) {
  const src = clean(text); if (!src) return '';
  const from = to === 'en' ? 'ar' : 'en';
  const key = 'snt:' + from + '>' + to + ':' + src.toLowerCase();
  const cached = await kvGet(key); if (cached) return cached;
  if (!isOnline()) return '';
  let out = '';
  out = await gtxRetry(src, from, to);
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

// to = 'en' or 'ar'. onProgress(done, total). Returns { text, done, total }: text keeps whatever
// translated successfully, so a rate-limited chunk does not throw away the rest of the article.
export async function translateLong(text, to, onProgress) {
  const list = chunks(text); if (!list.length) return { text: '', done: 0, total: 0 };
  const res = [];
  for (let i = 0; i < list.length; i++) {
    if (onProgress) onProgress(i, list.length);
    const t = await translateSentence(list[i], to);
    if (!t) return { text: res.join('\n\n'), done: i, total: list.length };
    res.push(t);
    if (i < list.length - 1) await new Promise((r) => setTimeout(r, 250)); // keep the proxy calm
  }
  if (onProgress) onProgress(list.length, list.length);
  return { text: res.join('\n\n'), done: list.length, total: list.length };
}
