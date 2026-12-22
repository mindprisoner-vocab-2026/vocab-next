import { fetchJson } from './config.js';
import { kUrl, audioUrl } from './proxy.js';
import { remoteLang, playRemote, stopRemote, remoteSrc, remoteReady, prefetchRemote } from './ttsAudio.js';
import { isBlocked, noteBlocked } from './dataSaver.js';
import { claim, stop as busStop, done as busDone, registerAudio, estimateMs } from './audioBus.js';
// Pronunciation. Order: (1) real recorded audio (from the saved word, else fetched from dictionaryapi.dev, US/UK where available),
// played through a normal audio element; (2) only if no recording exists, the best available local browser voice.
// The chosen accent ('us' | 'uk' | 'au' | 'in') applies to every spoken word and sentence in the app.
let pref = 'us';
const ACCENT_LANGS = { us: 'en-US', uk: 'en-GB', au: 'en-AU' };
export const setAccent = (a) => { pref = a in ACCENT_LANGS ? a : 'us'; };
export const getAccent = () => pref;
export const langFor = (a) => ACCENT_LANGS[a] || DE_ACCENTS[a] || 'en-US';
// لهجات الألماني: مفيش قايمة لسه. المستخدم رفض صوت الجهاز، فالمسألة مستنية مزود TTS عنده أصوات
// للنمساوي والسويسري. لحد ساعتها الألماني بيمشي على لغته الافتراضية بس (de-DE).
export const DE_ACCENTS = { 'de-DE': 'de-DE' }; // هتتزود بقايمة المزود
let prefDe = 'de-DE';
export const setAccentDe = (a) => { prefDe = a in DE_ACCENTS ? a : 'de-DE'; };
export const getAccentDe = () => prefDe;
export const accentLang = () => langFor(pref);
// Spelling differences between accents fold to one form, so reading "colour" with an American setting still counts.
const VARIANT_PAIRS = [['colour','color'],['colours','colors'],['colouring','coloring'],['coloured','colored'],['favourite','favorite'],['favourites','favorites'],['honour','honor'],['honours','honors'],['honoured','honored'],['behaviour','behavior'],['neighbour','neighbor'],['neighbours','neighbors'],['flavour','flavor'],['favour','favor'],['labour','labor'],['centre','center'],['centres','centers'],['theatre','theater'],['theatres','theaters'],['metre','meter'],['metres','meters'],['litre','liter'],['litres','liters'],['fibre','fiber'],['grey','gray'],['defence','defense'],['offence','offense'],['licence','license'],['practise','practice'],['travelled','traveled'],['travelling','traveling'],['traveller','traveler'],['cancelled','canceled'],['labelled','labeled'],['organise','organize'],['organised','organized'],['organisation','organization'],['realise','realize'],['realised','realized'],['recognise','recognize'],['recognised','recognized'],['apologise','apologize'],['analyse','analyze'],['paralyse','paralyze'],['catalogue','catalog'],['dialogue','dialog'],['programme','program'],['cheque','check'],['mum','mom'],['mummy','mommy']];
const VARIANT_MAP = new Map(VARIANT_PAIRS);
export function accentFold(s) { return String(s || '').toLowerCase().split(/(\s+)/).map((w) => VARIANT_MAP.get(w) || w).join(''); }
// Coarse sound skeleton: folds the confusions Egyptian speakers and recognizers mix up most
// (th->s/z, p->b, v/w, ph->f, z->s) so a near-pronunciation still counts.
export function egSkel(s) { return String(s || '').toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z']/g, '').replace(/th/g, 's').replace(/ph/g, 'f').replace(/v/g, 'w').replace(/p/g, 'b').replace(/z/g, 's'); }
export const speechSupported = () => 'speechSynthesis' in window;
let voices = [];
function loadVoices() { voices = speechSynthesis.getVoices(); }
if (speechSupported()) { loadVoices(); speechSynthesis.addEventListener?.('voiceschanged', loadVoices); }
const GOOD = /(google|natural|neural|enhanced|premium|siri|samantha|daniel|serena|karen|arthur|aaron|libby|sonia|jenny|guy|ava|zira)/i;
const BAD = /(espeak|compact|novelty|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|pipe organ|trinoids|whisper|zarvox|albert|fred|junior|kathy|ralph)/i;
export function pickVoice(lang) {
  if (!voices.length && speechSupported()) loadVoices();
  const l = lang.toLowerCase().replace('_', '-');
  const cand = voices.filter((v) => v.lang.replace('_', '-').toLowerCase() === l && !BAD.test(v.name));
  // لغة تانية غير الإنجليزي ما تاخدش صوت إنجليزي بالغلط: لو مفيش صوت ليها، بنقولها بصراحة.
  const same = voices.filter((v) => v.lang.toLowerCase().startsWith(l.slice(0, 2)) && !BAD.test(v.name));
  const pool = cand.length ? cand : same.length ? same : (l.startsWith('en') ? voices.filter((v) => v.lang.toLowerCase().startsWith('en') && !BAD.test(v.name)) : []);
  const score = (v) => (GOOD.test(v.name) ? 4 : 0) + (v.lang.replace('_', '-').toLowerCase() === l ? 2 : 0) + (/online|neural|natural/i.test(v.name) ? 2 : 0) + (v.localService ? 3 : 0);
  return pool.sort((a, b) => score(b) - score(a))[0];
}

// ---- مصدر الصوت والصوت المختار (بيتحفظ في المتصفح، فبيفضل بعد الريفريش وبعد التثبيت) ----
const VKEY = 'kalima:voice1';
export const GOOGLE_VOICES = { en: ['en-US', 'en-GB', 'en-AU', 'en-IN'], ar: ['ar'], de: ['de'] };
const baseLang = (l) => String(l || '').split('-')[0].toLowerCase();
let vpref = { src: 'google', voice: '' };
try { const o = JSON.parse(localStorage.getItem(VKEY) || 'null'); if (o && (o.src === 'device' || o.src === 'google')) vpref = { src: o.src, voice: String(o.voice || '') }; } catch { /* ignore */ }
export const getVoicePref = () => ({ ...vpref });
export function setVoicePref(p = {}) {
  vpref = { src: p.src === 'device' ? 'device' : 'google', voice: String(p.voice || '') };
  try { localStorage.setItem(VKEY, JSON.stringify(vpref)); } catch { /* ignore */ }
}
export const googleVoices = (lang) => GOOGLE_VOICES[baseLang(lang)] || [];
// أصوات الجهاز المتاحة للغة (أو كلها لو مفيش لغة).
export function deviceVoices(lang = '') {
  if (!voices.length && speechSupported()) loadVoices();
  const b = baseLang(lang);
  return voices.filter((v) => !BAD.test(v.name) && (!b || baseLang(v.lang) === b));
}
const findDeviceVoice = (id) => { if (!id) return null; if (!voices.length && speechSupported()) loadVoices(); return voices.find((v) => v.voiceURI === id || v.name === id) || null; };

// ---- اتجاه/لغة النص: العربي يتقرأ بصوت عربي، والإنجليزي بصوت إنجليزي ----
export const isArabicText = (t) => /[\u0600-\u06FF\u0750-\u077F]/.test(String(t || ''));
export const hasVoiceFor = (lang) => !!pickVoice(lang);
// ---- كشف لغة النص: عربي / ألماني / إنجليزي، كل سطر لوحده ----
// الكلمات الشائعة اللي مش بتتشارك بين اللغتين هي الدليل، والحروف الألمانية (ä ö ü ß) بتقوّي الترجيح.
const DE_STOP = new Set(('der die das den dem des ein eine einen einem einer eines und oder aber ist sind war waren wird werden wurde wurden nicht kein keine mit sich auf für von vom zum zur beim bei nach aus durch gegen ohne unter über zwischen wie wenn dass weil denn doch auch nur noch schon sehr mehr kann können muss müssen soll sollen hat haben hatte ich du er sie es wir ihr mich dich uns euch mein dein sein ihre dieser diese dieses hier dort jetzt heute immer alle alles etwas nichts viele').split(' '));
const EN_STOP = new Set(('the and of to in is that with for it as was be this from at by or an are which you we they he she his her their its not have has had will would can could should there what when who how all but if then than them these those some more most other into about over such only own same too very just do does did been being my your our out up down no nor off on').split(' '));
export function textLang(text) {
  const s = String(text || '');
  if (!s.trim()) return '';
  if (/[\u0600-\u06FF\u0750-\u077F]/.test(s)) return 'ar';
  const ws = s.toLowerCase().replace(/[^a-zäöüß'\s-]/g, ' ').split(/[\s-]+/).filter(Boolean);
  if (!ws.length) return '';
  let de = 0, en = 0;
  for (const w of ws) { if (DE_STOP.has(w)) de++; if (EN_STOP.has(w)) en++; }
  if (/[äöüß]/i.test(s)) de += 2;
  if (de >= 2 && de > en) return 'de';
  if (en >= 2 || (en >= 1 && de === 0)) return 'en';
  return ''; // مش واضحة: بناخد لغة المستند، وإلا الإنجليزي
}
// بيرجّع لغة الصوت اللي هتتقرأ بيها فعلًا، أو '' لو الجهاز مفيهوش صوت للغة دي.
// مفيش رجوع للإنجليزي لأي لغة تانية: عربي يتقرأ عربي، وألماني يتقرأ ألماني.
export function langForText(text, hint = '') {
  const l = textLang(text) || hint || 'en';
  if (l === 'ar') { const v = pickVoice('ar-EG') || pickVoice('ar'); return v ? v.lang.replace('_', '-') : ''; }
  if (l === 'de') { const v = pickVoice(prefDe) || pickVoice('de-DE') || pickVoice('de'); return v ? v.lang.replace('_', '-') : ''; }
  return accentLang();
}
export const voiceReport = () => {
  if (!voices.length && speechSupported()) loadVoices();
  return voices.map((v) => v.lang + ':' + v.name).slice(0, 12);
};
const audioCache = new Map(); let current = null; let token = 0;
const LS = 'kaud1:';
function stored(w) { try { const v = localStorage.getItem(LS + w); return v ? JSON.parse(v) : undefined; } catch { return undefined; } }
function store(w, out) { try { if (out) localStorage.setItem(LS + w, JSON.stringify(out)); } catch { /* storage full */ } }
// Tiny helper: resolves audio links for a word (memory, then saved on this phone, then dictionaryapi.dev with a short timeout).
export async function recordedAudio(word) {
  const w = String(word || '').trim().toLowerCase(); if (!w || /\s/.test(w)) return null;
  if (audioCache.has(w)) return audioCache.get(w);
  const saved = stored(w); if (saved) { audioCache.set(w, saved); return saved; }
  if (navigator.onLine === false) return null;
  let out = null; let failed = false;
  try {
    const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 3500); let j; try { j = await fetchJson(kUrl('dict', { q: w }), { signal: ac.signal }); } finally { clearTimeout(tm); }
    if (Array.isArray(j)) {
      const urls = j.flatMap((e) => (e.phonetics || []).map((p) => p.audio)).filter(Boolean).map((u) => (u.startsWith('//') ? 'https:' + u : u));
      out = { us: urls.find((u) => /-us\b|-us\./i.test(u)) || '', uk: urls.find((u) => /-uk\b|-uk\./i.test(u)) || '', any: urls[0] || '' };
      if (!out.us && !out.uk && !out.any) out = null;
    }
  } catch { failed = true; }
  if (!failed) audioCache.set(w, out); store(w, out); return out;
}
// Audio elements kept ready so a tap plays at once.
const ready = new Map();
function warmAudio(src) {
  let a = ready.get(src); if (a) return a;
  a = new Audio(); a.preload = 'auto'; a.src = audioUrl(src); ready.set(src, a); if (ready.size > 40) ready.delete(ready.keys().next().value); return a;
}
// Call when a word is shown: makes its next tap instant.
export function prewarm(word, _accent, audio = {}) {
  // وضع توفير البيانات: مفيش تحميل صوت ولا تجهيز مسبق. الصوت بيشتغل بس لما المستخدم يدوس «اسمع».
  if (isBlocked('audio')) { noteBlocked('audio'); return; }
  const accent = pref; const recKey = accent === 'us' ? 'us' : 'uk';
  const src = audio?.[recKey] || audio?.us || audio?.uk;
  // لما يبقى المصدر جوجل ومفيش صوت متختار، التسجيل البشري هو اللي هيشتغل.
  if (src && vpref.src === 'google' && !vpref.voice) { warmAudio(src); return; }
  // غير كده بنجهّز مقطع جوجل بالصوت المختار.
  if (remoteReady()) prefetchRemote(googleCodeFor('en'), word).catch(() => {});
}

// Unlock speech on the first touch (phones block audio until a tap happened).
let unlocked = false;
function unlock() { if (unlocked || !speechSupported()) return; unlocked = true; try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch { /* ignore */ } }
if (typeof document !== 'undefined') { document.addEventListener('pointerdown', unlock, { once: true, passive: true }); document.addEventListener('keydown', unlock, { once: true }); }

export function stopSpeaking() { token++; try { current?.pause(); } catch { /* ignore */ } stopRemote(); busStop(); }

// صوت الجهاز اللي هيتكلم: المختار لو موجود، وإلا الأفضل للغة. null = مفيش صوت مناسب (وقتها بنروح لجوجل).
function deviceVoiceFor(lang) {
  const b = baseLang(lang);
  if (vpref.src === 'device' && vpref.voice) { const v = findDeviceVoice(vpref.voice); return v && baseLang(v.lang) === b ? v : null; }
  return pickVoice(lang) || pickVoice(b) || null;
}
// كود جوجل: الاختيار لو من نفس لغة النص، وإلا الافتراضي للغة (اللهجة بتحكم الإنجليزي).
function googleCodeFor(lang) {
  const b = baseLang(lang);
  if (vpref.src === 'google' && vpref.voice && baseLang(vpref.voice) === b && (GOOGLE_VOICES[b] || []).includes(vpref.voice)) return vpref.voice;
  if (b === 'en') return accentLang();
  return b;
}
// تشغيل مقطع MP3 وانتظار نهايته. بيرجّع false لو ما اشتغلش.
function playEl(src, rate = 0.92, key = '') {
  return new Promise((res) => {
    let a; try { a = new Audio(src); } catch { return res(false); }
    current = a; registerAudio(a); let done = false;
    const fin = (ok) => { if (done) return; done = true; busDone(key); try { a.onended = null; a.onerror = null; } catch { /* ignore */ } res(ok); };
    a.onended = () => fin(true); a.onerror = () => fin(false);
    try { a.playbackRate = Math.max(0.7, Math.min(1.1, rate / 0.92)); } catch { /* ignore */ }
    const pr = a.play(); if (pr?.catch) pr.catch(() => fin(false));
    setTimeout(() => fin(true), 25000);
  });
}
// صوت الجهاز وانتظار نهايته.
function utter(text, lang, rate, v, key = '') {
  return new Promise((res) => {
    if (!speechSupported()) return res(false);
    const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = rate; if (v) u.voice = v;
    let done = false; const fin = () => { if (done) return; done = true; busDone(key); res(true); };
    u.onend = fin; u.onerror = fin;
    try { speechSynthesis.resume(); } catch { /* ignore */ }
    try { speechSynthesis.speak(u); } catch { return res(false); }
    setTimeout(fin, Math.min(20000, 2500 + text.length * 130));
  });
}
// نطق واحد حسب الإعدادات: جوجل (المقطع بتاعنا) أو صوت الجهاز. بيرجّع Promise بيتحل لما الصوت يخلص.
async function sayOnce(text, lang, rate = 0.92, key = '') {
  const tl = textLang(text); if (tl === 'ar') lang = tl; else if (tl === 'de') lang = prefDe;
  const l = lang || 'en';
  const dev = deviceVoiceFor(l);
  // جوجل، أو مفيش صوت جهاز مناسب (زي ما المستخدم اختار صوت مش متسطّب): بنروح لجوجل من غير أي رسالة خطأ.
  // صوت الجهاز بس لو المستخدم اختاره بنفسه من الإعدادات.
  if (vpref.src === 'device') return dev ? utter(text, dev.lang.replace('_', '-'), rate, dev, key) : false;
  // المسار العادي: مقطع من السيرفر. لو فشل مفيش رجوع لصوت الجهاز (المستخدم رافضه) — بنرجع false والواجهة بتقول الصوت مش متاح.
  try { const src = await remoteSrc(googleCodeFor(l), text); if (src && await playEl(src, rate, key)) return true; } catch { /* ignore */ }
  return false;
}
export const speechStats = { started: 0 };
export function say(text, lang = 'en-US', rate = 0.9) {
  if (baseLang(lang) === 'en') lang = accentLang();
  if (claim(text, estimateMs(text)) === 'stop') return Promise.resolve(true);
  return sayOnce(text, lang, rate, text).catch(() => false);
}
// Play a recording. If it has not started within ~0.8 s, switch to the app voice so the tap never feels dead.
function play(src, onFail, key = '') {
  const my = token;
  const a = warmAudio(src); current = a; registerAudio(a); let started = false;
  a.onended = () => busDone(key);
  const fail = () => { if (!started && my === token) { started = true; onFail(); } };
  const guard = setTimeout(() => { if (!started && a.paused !== false || (!started && a.readyState < 3)) { try { a.pause(); } catch { /* ignore */ } fail(); } }, 800);
  a.onplaying = () => { started = true; clearTimeout(guard); }; a.onerror = () => { clearTimeout(guard); fail(); };
  try { a.currentTime = 0; } catch { /* not seekable yet */ }
  const pr = a.play(); if (pr?.catch) pr.catch(() => { clearTimeout(guard); fail(); }); return true;
}
export function speak(text, _accent, audio = {}, hint = '') {
  const accent = pref;
  const recKey = accent === 'us' ? 'us' : 'uk'; // recordings exist in US/UK only; AU/IN take the UK one
  const base = textLang(text) || hint || 'en';
  const isWord = !/\s/.test(String(text).trim());
  if (claim(text, estimateMs(text)) === 'stop') { token++; return true; } // دوسة تانية على نفس النص = وقف بدل تكرار
  token++;
  // التسجيل البشري أعلى جودة، فبيفضل الأول طالما المصدر جوجل ومفيش صوت جوجل متختار بالإيد.
  if (base === 'en' && isWord && vpref.src === 'google' && !vpref.voice) {
    const w = String(text).trim().toLowerCase();
    const known = audio?.[recKey] || audio?.us || audio?.uk || (() => { const a = audioCache.get(w) || stored(w); return a && (a[recKey] || a.any || a.us || a.uk); })();
    if (known && navigator.onLine !== false) return play(known, () => { sayOnce(text, accentLang(), 0.92, text).catch(() => {}); }, text);
  }
  sayOnce(text, base === 'en' ? accentLang() : base, 0.92, text).catch(() => {});
  return true;
}
// Read several sentences one after another with the chosen voice. Returns { stop }.
export function speakSequence(texts, _accent, onStep, hint = '') {
  busStop(); // أي صوت شغال بيتلغى قبل ما نبدأ السلسلة
  const my = ++token;
  const items = [...texts];
  const docHint = hint || textLang(items.join(' '));
  const langs = items.map((t) => textLang(t) || docHint || 'en');
  let stopped = false;
  (async () => {
    for (let i = 0; i < items.length; i++) {
      if (stopped || my !== token) return;
      onStep?.(i);
      await sayOnce(items[i], langs[i], 0.92, items[i]).catch(() => false);
    }
    if (!stopped && my === token) onStep?.(-1);
  })();
  return { stop() { stopped = true; onStep?.(-1); }, supported: speechSupported() || !!remoteLang('en'), skipped: langs.filter((x) => !x).length, langs };
}

// --- Pronunciation check: listen to the learner and score how close they were to the target word. ---
export const listenSupported = () => typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
// One short listening session. Resolves with [{transcript, confidence}], rejects with Error('no_sr' | 'not-allowed' | 'no-speech' | 'sr_error').
export function listenOnce(lang = 'en-US', timeoutMs = 9000) {
  return new Promise((resolve, reject) => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return reject(new Error('no_sr'));
    const rec = new SR(); rec.lang = lang; rec.interimResults = false; rec.maxAlternatives = 5;
    let settled = false;
    const t = setTimeout(() => { if (!settled) { settled = true; try { rec.stop(); } catch { /* ignore */ } reject(new Error('no-speech')); } }, timeoutMs);
    rec.onresult = (e) => { if (settled) return; settled = true; clearTimeout(t);
      const alts = []; for (const r of e.results) for (const a of r) alts.push({ transcript: a.transcript, confidence: typeof a.confidence === 'number' ? a.confidence : 0.8 });
      resolve(alts); };
    rec.onerror = (e) => { if (settled) return; settled = true; clearTimeout(t); reject(new Error(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'not-allowed' : (e.error || 'sr_error'))); };
    rec.onend = () => { if (!settled) { settled = true; clearTimeout(t); reject(new Error('no-speech')); } };
    try { rec.start(); } catch { clearTimeout(t); reject(new Error('sr_error')); }
  });
}
function levDist(a, b) {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[n];
}
const normSpoken = (s) => String(s || '').toLowerCase().replace(/[^a-z'\s]/g, ' ').replace(/\s+/g, ' ').trim();
// Score 0-100: how close the best heard alternative is to the target.
export function pronScore(target, alts) {
  const t = accentFold(normSpoken(target)); if (!t || !alts?.length) return 0;
  const tWords = t.split(' '); const tSkel = egSkel(t);
  let best = 0;
  for (const a of alts) {
    const s = accentFold(normSpoken(a.transcript)); if (!s) continue;
    const sim = 1 - levDist(t, s) / Math.max(t.length, s.length);
    let sc = sim;
    if (s === t) sc = 1;
    else if (s.split(' ').some((w) => w === t)) sc = Math.max(sc, 0.92);
    else if (tWords.length === 1 && s.includes(t)) sc = Math.max(sc, 0.85);
    // Egyptian-ear tier: same coarse sound skeleton counts as near-perfect.
    const sSkel = egSkel(s);
    if (sSkel && sSkel === tSkel) sc = Math.max(sc, 0.94);
    else if (tWords.length === 1 && sSkel && levDist(sSkel, tSkel) <= 1) sc = Math.max(sc, 0.8);
    best = Math.max(best, sc * (0.7 + 0.3 * (a.confidence ?? 0.8)));
  }
  return Math.round(Math.max(0, Math.min(1, best)) * 100);
}

// أي حرف في الكلمة اتسمع غلط: بنعمل محاذاة بين الكلمة واللي اتسمع، والحرف اللي مالوش مقابل بنعلّمه.
// بيرجّع { chars: [{ch, ok}], heard } — الحروف بتظهر زي ما هي عشان الشاشة ترسمها.
export function pronDiff(target, heard) {
  const clean = (s) => String(s || '').toLowerCase().replace(/[^a-z']/g, '');
  const t = clean(target); const h = clean(heard);
  const chars = [...t].map((ch) => ({ ch, ok: false }));
  if (!t) return { chars, heard: h };
  if (!h) return { chars, heard: h };
  if (h === t) return { chars: chars.map((c) => ({ ...c, ok: true })), heard: h };
  // محاذاة Levenshtein مع تتبّع الخطوات، والحرف اللي اتطابق في المحاذاة بيتعلّم صح.
  const m = t.length, n = h.length;
  const d = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) d[i][0] = i;
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (t[i - 1] === h[j - 1] ? 0 : 1));
  let i = m, j = n;
  while (i > 0 && j > 0) {
    if (t[i - 1] === h[j - 1] && d[i][j] === d[i - 1][j - 1]) { chars[i - 1].ok = true; i--; j--; }
    else if (d[i][j] === d[i - 1][j - 1] + 1) { i--; j--; }
    else if (d[i][j] === d[i - 1][j] + 1) { i--; }
    else { j--; }
  }
  return { chars, heard: h };
}
