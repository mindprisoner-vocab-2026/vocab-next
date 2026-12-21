// صوت من عندنا: الكلمة أو السطر بيتقرا من مقطع MP3 بيعدي على بروكسي kproxy، مش من صوت الجهاز.
// المقطع بيتحفظ على الجهاز أول مرة (base64 صغير) فبعد كده بيشتغل من غير نت، ومش بيتحمّل تاني.
import { kUrl } from './proxy.js';
import { isBlocked, noteBlocked } from './dataSaver.js';

const PREFIX = 'tts3:';
const CAP = 120; // أقصى عدد مقاطع محفوظة على الجهاز (المقطع ≈ ١٥ كيلوبايت)
const MEM = new Map();
const OK = { ar: 'ar', de: 'de', en: 'en', fr: 'fr' }; // الفرنسي كمان: البروكسي بيرجّع مقطع fr (اتأكد بطلب حقيقي)
// كود اللغة لوحده (en) أو مع لهجة (en-GB): دي أصوات جوجل المتاحة. أي حاجة تانية بترجع ''.
export const remoteLang = (lang) => {
  const m = /^([a-z]{2})(?:-([a-z]{2}))?$/i.exec(String(lang || '').trim());
  if (!m) return '';
  const b = m[1].toLowerCase(); if (!OK[b]) return '';
  return m[2] ? b + '-' + m[2].toUpperCase() : b;
};
const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 200);
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36) + '-' + s.length.toString(36); };
const keyOf = (l, t) => PREFIX + l + ':' + hash(t);

const listeners = new Set();
export const onTts = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = (ev, d) => { for (const f of listeners) { try { f(ev, d); } catch { /* ignore */ } } };

function index() { try { return JSON.parse(localStorage.getItem(PREFIX + 'idx') || '[]'); } catch { return []; } }
function remember(k) {
  try {
    const idx = index().filter((x) => x !== k); idx.push(k);
    while (idx.length > CAP) { const old = idx.shift(); localStorage.removeItem(old); }
    localStorage.setItem(PREFIX + 'idx', JSON.stringify(idx));
  } catch { /* المخزن اتملى: بنكمل من غير كاش */ }
}

// المقطع المحفوظ (لو موجود) من غير أي طلب شبكة.
export function cachedSrc(lang, text) {
  const l = remoteLang(lang), t = norm(text); if (!l || !t) return '';
  const k = keyOf(l, t);
  const hit = MEM.get(k); if (hit) return hit;
  try { const v = localStorage.getItem(k); if (v) { MEM.set(k, v); return v; } } catch { /* ignore */ }
  return '';
}

async function download(lang, text) {
  const l = remoteLang(lang), t = norm(text); if (!l || !t) return '';
  const k = keyOf(l, t);
  try {
    // سويتش 24kbps: مقفول افتراضيًا، بيتفتح بكلمة مننا (kalima:tts24=1) لما السيرفر يدعمه.
    let br24 = false; try { br24 = localStorage.getItem('kalima:tts24') === '1'; } catch { /* ignore */ }
    // محاولة تانية بتأخير متزايد: 429 أو خطأ شبكة بياخد فرصة تانية قبل ما نقول مش متاح.
    let r = null;
    for (const wait of [0, 600, 1600]) {
      if (wait) await new Promise((res) => setTimeout(res, wait));
      try { r = await fetch(kUrl('tts', br24 ? { l, q: t, br: '24' } : { l, q: t })); } catch { r = null; }
      if (r && r.ok) break;
      if (r && r.status !== 429 && r.status < 500) break; // خطأ ثابت: مفيش فايدة من التكرار
    }
    if (!r || !r.ok) { emit(r && r.status === 429 ? 'blocked' : 'failed', { lang: l, status: r ? r.status : 0 }); return ''; }
    const blob = await r.blob();
    if (!blob.size || !/^audio\//.test(blob.type || 'audio/mpeg')) { emit('failed', { lang: l }); return ''; }
    const data = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result || '')); fr.onerror = () => res(''); fr.readAsDataURL(blob); });
    if (!data) return '';
    try { localStorage.setItem(k, data); remember(k); } catch { /* quota */ }
    MEM.set(k, data);
    return data;
  } catch { emit('failed', { lang: l }); return ''; }
}


// هل المسار متاح على السيرفر؟ بنسأل مرة واحدة وبنحفظ الجواب ٦ ساعات، عشان لو المسار لسه مش منشور
// التطبيق يفضل شغال زي ما هو بدل ما كل دوسة تطلع رسالة فشل.
const ROUTE_KEY = PREFIX + 'route';
let routeOk = null;
// النجاح بيتكاش طويل (٦ ساعات)، والفشل ٦٠ ثانية بس — عشان 429 لحظي ما يقفلش الصوت نص يوم.
function routeCached() {
  try {
    const v = JSON.parse(localStorage.getItem(ROUTE_KEY) || 'null');
    if (!v) return null;
    const ttl = v.ok ? 21600000 : 60000;
    if (Date.now() - v.at < ttl) return !!v.ok;
  } catch { /* ignore */ }
  return null;
}
export function remoteReady() { if (routeOk !== null) return routeOk; const c = routeCached(); routeOk = c === null ? false : c; if (c === null) probeRoute(); return routeOk; }
export async function probeRoute() {
  const c = routeCached(); if (c !== null) { routeOk = c; return c; }
  try {
    // فحص خفيف: HEAD بيرجّع نفس الهيدرز من غير ما ينزّل مقطع صوت كامل.
    let r = await fetch(kUrl('tts', { l: 'ar', q: 'أ' }), { method: 'HEAD' });
    if (!r.ok) r = await fetch(kUrl('tts', { l: 'ar', q: 'أ' }), { method: 'GET' }); // لو الراوت مش بيقبل HEAD
    routeOk = r.ok;
  } catch { routeOk = false; }
  try { localStorage.setItem(ROUTE_KEY, JSON.stringify({ ok: routeOk, at: Date.now() })); } catch { /* ignore */ }
  return routeOk;
}

// تحميل مسبق: بيتنادى وقت عرض الكلمة عشان أول دوسة تبقى جاهزة.
export async function prefetchRemote(lang, text) { if (isBlocked('audio')) { noteBlocked('audio'); return ''; } if (!remoteReady()) return ''; return cachedSrc(lang, text) || download(lang, text); }

// المقطع جاهز للتشغيل (من الكاش أو من الشبكة) — بيرجّع data URL أو '' لو مش متاح.
export async function remoteSrc(lang, text) {
  const l = remoteLang(lang); if (!l) return '';
  const hit = cachedSrc(l, text); if (hit) return hit;
  // مش بنستنى نتيجة فحص المسار: الطلب نفسه هو الاختبار. لو نجح بنعلّم المسار إنه شغال.
  const data = await download(l, text);
  if (data) { routeOk = true; try { localStorage.setItem(ROUTE_KEY, JSON.stringify({ ok: true, at: Date.now() })); } catch { /* ignore */ } }
  return data;
}

import { registerAudio } from './audioBus.js';

let playing = null;
export const stopRemote = () => { try { playing?.pause(); } catch { /* ignore */ } playing = null; };
// iOS/Safari: التشغيل بعد انتظار الشبكة بيتقفل لو مفيش عنصر صوت اتفتح جوه دوسة المستخدم.
// بنفتح عنصر واحد صامت أول دوسة وبعدها بنعيد استخدامه، فالتشغيل يبقى مسموح.
const SILENT = 'data:audio/mp3;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjYyLjEyLjEwMwAAAAAAAAAAAAAA//NwwAAAAAAAAAAAAEluZm8AAAAPAAAABgAAAykAWlpaWlpaWlpaWlpaWlpaWnt7e3t7e3t7e3t7e3t7e3t7nJycnJycnJycnJycnJycnL29vb29vb29vb29vb29vb293t7e3t7e3t7e';
let playerEl = null;
export function unlockAudio() {
  if (playerEl) return;
  try { playerEl = new Audio(SILENT); playerEl.preload = 'auto'; playerEl.play().catch(() => {}); } catch { playerEl = null; }
}
if (typeof document !== 'undefined') document.addEventListener('pointerdown', unlockAudio, { once: true, passive: true });

// بيشغّل المقطع ويورجّع true لو الصوت بدأ فعلًا.
export async function playRemote(text, lang) {
  const src = await remoteSrc(lang, text);
  if (!src) return false;
  try {
    stopRemote();
    const a = playerEl || new Audio(); playerEl = a;
    try { a.src = src; a.currentTime = 0; } catch { /* ignore */ }
    registerAudio(a); playing = a;
    await a.play();
    return true;
  } catch { emit('failed', { lang: l }); return false; }
}
