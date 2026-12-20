// علامة الاقتباس اللي جوه الكلمة جزء من الكلمة نفسها: can’t هي can't، مش cant (cant كلمة تانية خالص).
// اللي حوالين النص (زخرفة اقتباس) بتتشال زي الأول.
export const normalizeTerm = (s) => String(s || '').toLowerCase()
  .replace(/([\p{L}\p{N}])[’‘](?=[\p{L}\p{N}])/gu, "$1'")
  .replace(/[“”"‘’]/g, '')
  .replace(/\s+/g, ' ').trim();
export function parseTerms(input) {
  const seen = new Set();
  return String(input || '').split(/[,،;\n\r]+/).map(normalizeTerm).filter((t) => {
    if (!t || seen.has(t)) return false; seen.add(t); return true;
  });
}
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const todayKey = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export const sample = (arr, n) => shuffle(arr).slice(0, n);
export const fmtDuration = (sec) => {
  sec = Math.round(sec || 0);
  const j = t('dur.join');
  if (sec < 60) return t('dur.sec', { n: sec });
  const m = Math.floor(sec / 60);
  if (m < 60) return sec % 60 ? t('dur.min', { n: m }) + j + t('dur.sec', { n: sec % 60 }) : t('dur.min', { n: m });
  const h = Math.floor(m / 60);
  return m % 60 ? t('dur.hour', { n: h }) + j + t('dur.min', { n: m % 60 }) : t('dur.hour', { n: h });
};
// Cut text at a word boundary so a definition never ends mid-word ("…incaut").
// عنوان نص مشترك: العناوين القديمة اتخزنت مقصوصة في نص كلمة من غير «…» (٤٠ حرف بالظبط)،
// فبنقص وقت العرض عند آخر كلمة كاملة ونحط «…». أي عنوان فيه «…» أصلاً بنسيبه زي ما هو.
export function docTitle(s, n = 40) {
  const t = String(s || '').trim();
  if (!t || /…$/.test(t) || t.length < n) return t;
  const cut = t.slice(0, n); const sp = cut.lastIndexOf(' ');
  return (sp > n * 0.5 ? cut.slice(0, sp) : cut).replace(/[,;:.\-]$/, '') + '…';
}
export function clip(text, n = 90) {
  const t = String(text || '').trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n);
  const sp = cut.lastIndexOf(' ');
  return (sp > n * 0.5 ? cut.slice(0, sp) : cut).replace(/[,;:.\-]$/, '') + '…';
}
export const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function downloadText(filename, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.append(a); a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 500);
  // تأكيد مرئي: قبل كده كان التنزيل صامت تمامًا فالمستخدم ما كانش يعرف حصل إيه.
  try { import('../components/toast.js').then((m) => m.toast('نزّلنا الملف: ' + filename, 'success', 4000)).catch(() => {}); } catch { /* مش مشكلة */ }
}
export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

// Put the everyday meaning first and push rare, dialect or archaic senses down.
const WEAK_SENSE = /eye dialect|archaic|obsolete|dialect|nonstandard|non-standard|rare\b|misspelling|alternative (form|spelling)|abbreviation of|initialism|proscribed|\bdated\b|slang|vulgar|colloquial|informal|pronunciation spelling/i;
export function rankMeanings(entry) {
  if (!entry || !Array.isArray(entry.meanings) || entry.meanings.length < 2) return entry;
  // The no-example penalty applies only within the non-common senses; common senses keep buildEntry's POS-aware order.
  const weak = (m) => WEAK_SENSE.test(m.def_en || '') || (Array.isArray(m.labels) && m.labels.some((l) => WEAK_SENSE.test(String(l))));
  const score = (m) => (m.common ? 0 : 2) + (weak(m) ? 4 : 0) + (m.common || m.examples?.length ? 0 : 1);
  entry.meanings.forEach((m) => { if (m.common && weak(m)) m.common = false; });
  entry.meanings = entry.meanings.map((m, i) => [m, i]).sort((a, b) => score(a[0]) - score(b[0]) || a[1] - b[1]).map((x) => x[0]);
  if (!entry.meanings.some((m) => m.common)) entry.meanings[0].common = true;
  return entry;
}

// Arabic-Indic digits and Egyptian plural forms, so a screen never mixes 5 أسئلة with 21 يوم.
import { getLang } from './i18n.js';
import { t } from './i18n.js';
export const arNum = (n) => (getLang() === 'ar' ? String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]) : String(n)); // الأرقام عربي بس في الواجهة العربية
export function arCount(n, one, two, few, many) {
  const v = Number(n) || 0;
  const word = v === 1 ? one : v === 2 ? two : v >= 3 && v <= 10 ? few : many;
  return `${arNum(v)} ${word}`;
}
export const arDays = (n) => (Number(n) === 2 ? 'يومين' : arCount(n, 'يوم', 'يومين', 'أيام', 'يوم'));
export const arWords = (n) => (Number(n) === 2 ? 'كلمتين' : arCount(n, 'كلمة', 'كلمتين', 'كلمات', 'كلمة'));

// عزل نص لاتيني جوه جملة عربي (FSI…PDI): الأقواس والنقطة بتتنقل مكانها من غير العزل ده.
export const iso = (s) => (s === undefined || s === null || s === '' ? s : '\u2068' + s + '\u2069');

// معنى عربي مكرر («ماكر، ماكر») بيتشال: نفس الكلمة مرتين مش معنى تاني.
// معنى عربي مكرر بيتشال: «ماكر، ماكر» أو «من الشخص: ماكر، ماكر.» — الجزء اللي كلمة واحدة وزي آخر كلمة في اللي قبله بيتشال.
export const dedupeGloss = (s) => {
  const t = String(s == null ? '' : s); if (!t || !/[,،;؛]/.test(t)) return t;
  const norm = (x) => String(x).replace(/[.۔!?؟\u060C،;؛:"'«»()\[\]]/g, ' ').trim();
  const seen = new Set(); const out = [];
  for (const raw of t.split(/\s*[,،;؛]\s*/)) {
    const k = raw.trim(); if (!k) continue;
    const nk = norm(k); if (!nk || seen.has(nk)) continue;
    const words = nk.split(/\s+/); const prev = out.length ? norm(out[out.length - 1]).split(/\s+/) : [];
    if (words.length === 1 && prev.length && prev[prev.length - 1] === words[0]) continue;
    seen.add(nk); out.push(k);
  }
  return out.length ? out.join('، ') : t;
};

// أي طلب شبكة ممكن يعلّق من غير ما يرجع خطأ. بنقصّه بعد مدة عشان الشاشة ما تفضلش فاضية.
export function withTimeout(p, ms = 10000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { const e = new Error('net.timeout'); e.code = 'timeout'; reject(e); }, ms);
    Promise.resolve(p).then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
}
export const isTimeout = (e) => !!e && (e.code === 'timeout' || e.message === 'net.timeout');
