// «اقرا لي»: قارئ للمستند كله. بيقرا سطر ورا سطر، بيلوّن السطر اللي بيتقرا، وكل سطر بيتقرا بلغته
// (عربي/ألماني/إنجليزي). الصوت بييجي من مسارنا الأول، وصوت الجهاز احتياطي بس.
import { textLang, langForText, pickVoice, speechSupported, accentLang } from './speechService.js';
import { stop as busStop, registerAudio } from './audioBus.js';
import { remoteLang, remoteSrc, stopRemote } from './ttsAudio.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let S = null;
const listeners = new Set();
export const onDocPlayer = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => { const s = state(); for (const f of listeners) { try { f(s); } catch { /* ignore */ } } };
export function state() { return S ? { active: true, paused: S.paused, i: S.i, n: S.segs.length, lang: S.segs[S.i]?.lang || '', skipped: S.skipped } : { active: false }; }
export const isDocReading = () => !!S;

const splitSentences = (text) => {
  const out = [];
  for (const para of String(text || '').split(/\r?\n+/)) {
    const t = para.replace(/\s+/g, ' ').trim(); if (!t) continue;
    const m = t.match(/[^.!?؟…؛]+(?:[.!?؟…؛]+["'”’)\]]*|$)/g) || [t];
    for (const x of m) { const y = x.trim(); if (/\p{L}/u.test(y)) out.push(y); }
  }
  return out;
};

// سطور المستند -> مقاطع: كل سطر بيتقسم جمل، وكل جملة بتاخد لغتها.
export function segmentsFromLines(lines) {
  const docHint = textLang(lines.map((l) => l.text).join(' ').slice(0, 4000));
  const out = [];
  for (const ln of lines) {
    for (const part of splitSentences(ln.text)) out.push({ el: ln.el, text: part, lang: textLang(part) || docHint || 'en' });
  }
  return out;
}

function setCurrent(st, seg) {
  if (st.cur && st.cur !== seg.el) st.cur.classList.remove('reading');
  st.cur = seg.el;
  if (seg.el && seg.el.isConnected) seg.el.classList.add('reading');
  ensureVisible(seg.el, st);
}
function ensureVisible(el, st) {
  if (!el || !el.isConnected) return;
  // لو المستخدم بيصفح بنفسه، مانسحبوش لتحت: بنلوّن بس.
  if (Date.now() - (st.lastUser || 0) < 5000) return;
  const r = el.getBoundingClientRect();
  if (r.top < 80 || r.bottom > window.innerHeight - 150) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
const markUserScroll = () => { if (S) S.lastUser = Date.now(); };

function playClip(src, st) {
  return new Promise((resolve) => {
    busStop();
    let a; try { a = registerAudio(new Audio(src)); } catch { return resolve('fail'); }
    st.audio = a;
    const done = (r) => { try { a.onended = a.onerror = null; a.pause(); } catch { /* ignore */ } if (st.audio === a) st.audio = null; resolve(st.stopped ? 'stopped' : r); };
    a.onended = () => done('ok');
    a.onerror = () => done('fail');
    a.play().catch(() => done('fail'));
  });
}

function deviceSpeak(text, lang, st) {
  return new Promise((resolve) => {
    if (!speechSupported()) return resolve('none');
    let voice = '';
    if (lang === 'ar') voice = (pickVoice('ar-EG') || pickVoice('ar'))?.lang || '';
    else if (lang === 'de') voice = (pickVoice('de-DE') || pickVoice('de'))?.lang || '';
    else voice = accentLang();
    if (!voice) return resolve('none');
    busStop();
    const u = new SpeechSynthesisUtterance(text); u.lang = voice.replace('_', '-');
    const v = pickVoice(u.lang); if (v) u.voice = v; u.rate = 0.95;
    u.onend = () => resolve(st.stopped ? 'stopped' : 'ok');
    u.onerror = () => resolve(st.stopped ? 'stopped' : 'fail');
    st.utt = u;
    try { speechSynthesis.speak(u); } catch { return resolve('fail'); }
  });
}

async function speakSeg(seg, st) {
  // خيار «صوت الجهاز»: بيتجرّب الأول لما المستخدم يختاره. غير كده السلوك القديم زي ما هو.
  if (st.device) {
    const d0 = await deviceSpeak(seg.text, seg.lang, st);
    if (d0 === 'ok' || d0 === 'stopped') return d0;
  }
  if (remoteLang(seg.lang)) {
    const src = await remoteSrc(seg.lang, seg.text);
    if (st.stopped) return 'stopped';
    if (src) {
      const r = await playClip(src, st);
      if (r === 'ok' || r === 'stopped') return r;
    }
    // المقطع مجاش (زحمة/أوفلاين): صوت الجهاز احتياطي.
  }
  return deviceSpeak(seg.text, seg.lang, st);
}

async function waitResume(st) { while (st.paused && !st.stopped) await sleep(120); }

async function run(st) {
  for (let i = 0; i < st.segs.length; i++) {
    if (st.stopped) return;
    st.i = i; setCurrent(st, st.segs[i]); emit();
    await waitResume(st); if (st.stopped) return;
    const res = await speakSeg(st.segs[i], st);
    if (st.stopped) return;
    if (res === 'none' || res === 'fail') st.skipped++;
  }
  finish();
}

function finish() {
  const st = S; if (!st) return;
  st.stopped = true; S = null;
  if (st.cur) st.cur.classList.remove('reading');
  try { stopRemote(); } catch { /* ignore */ }
  removeListeners();
  emit();
  st.onDone?.(st.skipped);
}

function addListeners() { ['touchmove', 'wheel', 'keydown', 'pointerdown'].forEach((ev) => window.addEventListener(ev, markUserScroll, { passive: true })); }
function removeListeners() { ['touchmove', 'wheel', 'keydown', 'pointerdown'].forEach((ev) => window.removeEventListener(ev, markUserScroll)); }

export function startDocRead(lines, opts = {}) {
  if (S) stopDocRead();
  const segs = segmentsFromLines(lines);
  if (!segs.length) return false;
  S = { segs, i: 0, paused: false, stopped: false, skipped: 0, cur: null, audio: null, onDone: opts.onDone, device: !!opts.device, lastUser: 0 };
  addListeners(); emit();
  run(S).catch(() => finish());
  return true;
}

export function pauseDocRead() { if (!S || S.paused) return; S.paused = true; try { S.audio?.pause(); } catch { /* ignore */ } if (speechSupported()) { try { speechSynthesis.pause(); } catch { /* ignore */ } } emit(); }
export function resumeDocRead() {
  if (!S || !S.paused) return; S.paused = false;
  try { S.audio?.play().catch(() => {}); } catch { /* ignore */ }
  if (speechSupported()) { try { speechSynthesis.resume(); } catch { /* ignore */ } }
  emit();
}
export function stopDocRead() {
  const st = S; if (!st) return;
  st.stopped = true; S = null;
  try { st.audio?.pause(); } catch { /* ignore */ }
  try { stopRemote(); } catch { /* ignore */ }
  if (speechSupported()) { try { speechSynthesis.cancel(); } catch { /* ignore */ } }
  if (st.cur) st.cur.classList.remove('reading');
  removeListeners(); emit();
}
