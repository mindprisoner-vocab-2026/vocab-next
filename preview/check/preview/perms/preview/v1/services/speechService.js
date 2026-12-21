// Pronunciation. Order: (1) real recorded audio (from the saved word, else fetched from dictionaryapi.dev, US/UK where available),
// played through a normal audio element; (2) only if no recording exists, the best available local browser voice.
// The chosen accent ('us' | 'uk') applies to every spoken word and sentence in the app.
let pref = 'us';
export const setAccent = (a) => { pref = a === 'uk' ? 'uk' : 'us'; };
export const getAccent = () => pref;
export const speechSupported = () => 'speechSynthesis' in window;
let voices = [];
function loadVoices() { voices = speechSynthesis.getVoices(); }
if (speechSupported()) { loadVoices(); speechSynthesis.addEventListener?.('voiceschanged', loadVoices); }
const GOOD = /(google|natural|neural|enhanced|premium|siri|samantha|daniel|serena|karen|arthur|aaron|libby|sonia|jenny|guy|ava|zira)/i;
const BAD = /(espeak|compact|novelty|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|pipe organ|trinoids|whisper|zarvox|albert|fred|junior|kathy|ralph)/i;
export function pickVoice(lang) {
  if (!voices.length && speechSupported()) loadVoices();
  const l = lang.toLowerCase(); const cand = voices.filter((v) => v.lang.replace('_', '-').toLowerCase() === l && !BAD.test(v.name));
  const pool = cand.length ? cand : voices.filter((v) => v.lang.toLowerCase().startsWith('en') && !BAD.test(v.name));
  const score = (v) => (GOOD.test(v.name) ? 4 : 0) + (v.lang.replace('_', '-').toLowerCase() === l ? 2 : 0) + (/online|neural|natural/i.test(v.name) ? 2 : 0) + (v.localService ? 0.5 : 0);
  return pool.sort((a, b) => score(b) - score(a))[0];
}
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
    const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 3500); let r; try { r = await fetch('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(w), { signal: ac.signal }); } finally { clearTimeout(tm); }
    if (r.ok) {
      const j = await r.json(); const urls = j.flatMap((e) => (e.phonetics || []).map((p) => p.audio)).filter(Boolean).map((u) => (u.startsWith('//') ? 'https:' + u : u));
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
  a = new Audio(); a.preload = 'auto'; a.src = src; ready.set(src, a); if (ready.size > 40) ready.delete(ready.keys().next().value); return a;
}
// Call when a word is shown: makes its next tap instant.
export function prewarm(word, _accent, audio = {}) {
  const accent = pref;
  const src = audio?.[accent] || audio?.us || audio?.uk; if (src) { warmAudio(src); return; }
  recordedAudio(word).then((a) => { const s = a && (a[accent] || a.any || a.us || a.uk); if (s) warmAudio(s); }).catch(() => {});
}
// Unlock speech on the first touch (phones block audio until a tap happened).
let unlocked = false;
function unlock() { if (unlocked || !speechSupported()) return; unlocked = true; try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch { /* ignore */ } }
if (typeof document !== 'undefined') { document.addEventListener('pointerdown', unlock, { once: true, passive: true }); document.addEventListener('keydown', unlock, { once: true }); }

export function stopSpeaking() { token++; try { current?.pause(); } catch { /* ignore */ } if (speechSupported()) speechSynthesis.cancel(); }
function ttsNow(text, lang, rate = 0.92) {
  if (!speechSupported()) return false;
  try { speechSynthesis.cancel(); if (speechSynthesis.paused) speechSynthesis.resume(); } catch { /* ignore */ }
  const u = new SpeechSynthesisUtterance(text); u.lang = lang; const v = pickVoice(lang); if (v) u.voice = v; u.rate = rate;
  // Chrome drops an utterance queued in the same tick as cancel(): wait one beat.
  setTimeout(() => { try { speechSynthesis.speak(u); } catch { /* ignore */ } }, 30); return true;
}
const tts = ttsNow;
// Speak one utterance and resolve when it ends (or after a safe timeout). Used by listen mode.
export function say(text, lang = 'en-US', rate = 0.9) {
  if (lang.toLowerCase().startsWith('en')) lang = pref === 'uk' ? 'en-GB' : 'en-US';
  return new Promise((res) => {
    if (!speechSupported()) return res();
    const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = rate;
    const vs = speechSynthesis.getVoices(); const v = lang.startsWith('en') ? pickVoice(lang) : (vs.find((x) => x.lang.replace('_', '-').toLowerCase() === lang.toLowerCase()) || vs.find((x) => x.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()))); if (v) u.voice = v;
    const t = setTimeout(res, Math.min(9000, 1800 + text.length * 110)); const done = () => { clearTimeout(t); res(); }; u.onend = done; u.onerror = done; try { speechSynthesis.resume(); } catch { /* ignore */ } speechSynthesis.speak(u);
  });
}
// Play a recording. If it has not started within ~0.8 s, switch to the local voice so the tap never feels dead.
function play(src, onFail) {
  try { current?.pause(); } catch { /* ignore */ } const my = ++token;
  const a = warmAudio(src); current = a; let started = false;
  const fail = () => { if (!started && my === token) { started = true; onFail(); } };
  const guard = setTimeout(() => { if (!started && a.paused !== false || (!started && a.readyState < 3)) { try { a.pause(); } catch { /* ignore */ } fail(); } }, 800);
  a.onplaying = () => { started = true; clearTimeout(guard); }; a.onerror = () => { clearTimeout(guard); fail(); };
  try { a.currentTime = 0; } catch { /* not seekable yet */ }
  const pr = a.play(); if (pr?.catch) pr.catch(() => { clearTimeout(guard); fail(); }); return true;
}
export function speak(text, _accent, audio = {}) {
  const accent = pref;
  const lang = accent === 'uk' ? 'en-GB' : 'en-US'; const isWord = !/\s/.test(String(text).trim());
  if (!isWord) { token++; try { current?.pause(); } catch { /* ignore */ } return tts(text, lang); }
  const w = String(text).trim().toLowerCase(); const known = audio?.[accent] || audio?.us || audio?.uk || (() => { const a = audioCache.get(w) || stored(w); return a && (a[accent] || a.any || a.us || a.uk); })();
  if (known && navigator.onLine !== false) return play(known, () => tts(text, lang));
  // Nothing ready yet: answer instantly with the local voice, and fetch the real recording for next time.
  token++; try { current?.pause(); } catch { /* ignore */ }
  prewarm(w, accent, audio); return tts(text, lang);
}

// Read several sentences one after another with the best local voice. Returns { stop }.
export function speakSequence(texts, _accent, onStep) {
  const accent = pref; let stopped = false; const lang = accent === 'uk' ? 'en-GB' : 'en-US';
  if (!speechSupported()) return { stop() {}, supported: false };
  speechSynthesis.cancel();
  const items = [...texts];
  setTimeout(() => items.forEach((t, i) => { const u = new SpeechSynthesisUtterance(t); u.lang = lang; const v = pickVoice(lang); if (v) u.voice = v; u.rate = 0.92; u.onstart = () => { if (!stopped) onStep?.(i); }; u.onend = () => { if (i === items.length - 1) onStep?.(-1); }; if (!stopped) speechSynthesis.speak(u); }), 30);
  return { stop() { stopped = true; speechSynthesis.cancel(); onStep?.(-1); }, supported: true };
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
  const t = normSpoken(target); if (!t || !alts?.length) return 0;
  const tWords = t.split(' ');
  let best = 0;
  for (const a of alts) {
    const s = normSpoken(a.transcript); if (!s) continue;
    const sim = 1 - levDist(t, s) / Math.max(t.length, s.length);
    let sc = sim;
    if (s === t) sc = 1;
    else if (s.split(' ').some((w) => w === t)) sc = Math.max(sc, 0.92);
    else if (tWords.length === 1 && s.includes(t)) sc = Math.max(sc, 0.85);
    best = Math.max(best, sc * (0.7 + 0.3 * (a.confidence ?? 0.8)));
  }
  return Math.round(Math.max(0, Math.min(1, best)) * 100);
}
