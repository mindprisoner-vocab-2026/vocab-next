// services/wordPicker.js — يختار من نص الكلمات اللي تستاهل الحفظ (كلمات صعبة/مهمة، مش كلمات أساسية).
// الموديل بيرشّح، والملف ده بيفلتر: استوب-ليست + قائمة الـ2000 كلمة الشائعة (data/packs/core-2000.json)
// + الكلمة لازم تكون موجودة حرفيًا في النص. لو الـWorker وقع، بيختار محليًا بقواعد
// (تكرار في النص + طول الكلمة + شكل الكلمة + إنها مش في الـ2000).
// مفيش DOM هنا: بترجّع بيانات بس، والواجهة هي اللي بترسم.
//
// الاستخدام:
//   import { pickWords, toTerms } from '../services/wordPicker.js';
//   const { words, source } = await pickWords({ text, count: 8 });
//   await addToList(listId, toTerms(words));   // [{term, level, note}]

import { callModelLines, modelFor } from './quizGen.js';

let cfgPromise = null;
const loadCfg = (url = new URL('../data/ai-config.json', import.meta.url)) => {
  cfgPromise = cfgPromise || fetch(url, { cache: 'no-cache' }).then((r) => r.json());
  return cfgPromise;
};
const fill = (tpl, vars) => String(tpl || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? '' : vars[k]));

// كلمات وظيفية + كلمات التطبيق نفسها: مش هدف حفظ.
export const STOP = new Set(('a an the and or but if then than that this these those there here of to in on at for from with by as is are was were be been being am do does did done have has had not no nor so such very too also just only more most much many some any each every both all own same other another what which who whom whose when where why how can could should would will shall may might must about into over under again further once out up down off above below between during before after while because through against upon within without across behind beyond toward towards per via etc ie eg ' +
  'patient nurse doctor medicine hospital today tomorrow yesterday day days time times thing things people person man woman boy girl year years one two three first last next new old good bad big small long short high low right left yes ok okay well now then').split(/\s+/).filter(Boolean));

export const CORE_URL = new URL('../data/packs/core-2000.json', import.meta.url);

let coreCache = null;
export async function loadCore({ fetchImpl, url = CORE_URL } = {}) {
  if (coreCache) return coreCache;
  const doFetch = fetchImpl || fetch;
  try {
    const j = await (await doFetch(url)).json();
    const map = new Map();
    (j.words || []).forEach((row, i) => { const w = Array.isArray(row) ? row[0] : row; if (w) map.set(String(w).toLowerCase(), i + 1); });
    coreCache = map;
  } catch { coreCache = new Map(); }
  return coreCache;
}

// قائمة التكرار الكبيرة (20 ألف كلمة، نفس مصدر core-2000): ترتيب الصعوبة بقى منها
export const BIG_URL = new URL('../data/packs/big-20k.json', import.meta.url);
let freqCache = null;
export function loadFreq({ fetchImpl, url = BIG_URL } = {}) {
  if (freqCache) return Promise.resolve(freqCache);
  const doFetch = fetchImpl || fetch;
  return (async () => {
    try {
      const j = await (await doFetch(url, { cache: 'force-cache' })).json();
      const m = new Map();
      (j.words || []).forEach((row, i) => { const w = Array.isArray(row) ? row[0] : row; if (w) m.set(String(w).toLowerCase(), i + 1); });
      if (m.size > 5000) { freqCache = m; return m; }
    } catch { /* بنقع على قائمة الـ2000 */ }
    const core = await loadCore({ fetchImpl });
    if (core && core.size) freqCache = core;
    return freqCache || new Map();
  })();
}
// ترتيب الكلمة في قائمة التكرار (1 = الأشيع)، و0 معناها مش موجودة في القائمة
// الاختصارات بتتكتب بالعلامة المستقيمة (can't) والقوايم اتخزنت من غير علامة (cant): بنجرّب الشكلين قبل الجذر.
export const rankOf = (freq, w) => { if (!freq || !w) return 0; const k = String(w).toLowerCase(); return freq.get(k) || freq.get(k.replace(/'/g, '')) || freq.get(stem(k)) || 0; };

const POS = (w) => {
  if (/ly$/.test(w)) return 'adv';
  if (/(tion|sion|ment|ity|ness|ance|ence|ship|ology|emia|itis|ure)$/.test(w)) return 'noun';
  if (/(ous|ful|less|able|ible|ive|al|ic|ary)$/.test(w)) return 'adj';
  if (/(ate|ify|ise|ize|ed|ing)$/.test(w)) return 'verb';
  return '—';
};
const LEVEL = (w) => (w.length >= 10 ? 'B2' : w.length >= 7 ? 'B1' : 'A2');
const inCore = (core, w, maxRank) => { if (!core) return false; const r = core.get(w) || core.get(stem(w)); return !!(r && r <= maxRank); };
const tokenize = (text) => String(text || '').toLowerCase().replace(/[^a-z' ]+/g, ' ').split(/\s+/).filter(Boolean);
const clean = (w) => String(w || '').toLowerCase().replace(/[^a-z'\- ]/g, '').replace(/\s+/g, ' ').trim();
// جذر بسيط: عشان «checks» تتحسب زي «check» في قائمة الـ2000
const stem = (w) => w.replace(/(ies|es|s|ed|ing|d)$/, '');

/* ------------------------------- السطور ------------------------------- */
// الكلمة | النوع | المستوى | سبب قصير
export function parseWordLines(text) {
  const out = [];
  for (const raw of String(text || '').split('\n')) {
    const line = raw.replace(/^[\s\-*•>]+/, '').trim();
    if (!line) continue;
    const p = line.split('|').map((s) => s.trim());
    if (p.length < 2) continue;
    const w = clean(p[0]);
    if (!w || !/^[a-z][a-z'\- ]*$/.test(w)) continue;
    const pos = (p[1] || '').toLowerCase().replace(/[^a-z]/g, '');
    const lvl = (p[2] || '').toUpperCase();
    out.push({ w, pos: ['noun', 'verb', 'adj', 'adv', 'phrase'].includes(pos) ? pos : POS(w), level: /^(A2|B1|B2)$/.test(lvl) ? lvl : LEVEL(w), why: (p[3] || '').trim() });
  }
  return out;
}

/* ------------------------------- الفلترة ------------------------------- */

// بيرجّع اللي عدّى + اللي اتشال وليه.
export function filterWords(rows = [], { text = '', core, count = 8, maxRank = 2000 } = {}) {
  const hay = ' ' + tokenize(text).join(' ') + ' ';
  const kept = [], dropped = [], seen = new Set();
  for (const r of rows) {
    const w = clean(r.w);
    const why = [];
    if (!w || w.length < 3) why.push('قصيرة');
    if (STOP.has(w)) why.push('كلمة أساسية');
    if (inCore(core, w, maxRank)) why.push('في الـ2000');
    if (text && !hay.includes(' ' + w + ' ') && !hay.includes(' ' + w)) why.push('مش في النص');
    if (seen.has(w)) why.push('مكررة');
    if (why.length) { dropped.push({ ...r, w, rejected: why.join('، ') }); continue; }
    seen.add(w);
    kept.push({ ...r, w });
    if (kept.length >= count) break;
  }
  return { kept, dropped };
}

/* --------------------------- الاختيار المحلي --------------------------- */

// لما الـWorker يقع: تكرار في النص + طول + شكل الكلمة + مش في الـ2000.
export function localPickWords(text, { core, count = 8, maxRank = 2000 } = {}) {
  const toks = tokenize(text);
  const freq = new Map();
  for (const t of toks) { const w = clean(t); if (w) freq.set(w, (freq.get(w) || 0) + 1); }
  const scored = [];
  for (const [w, n] of freq) {
    if (w.length < 4 || STOP.has(w)) continue;
    if (inCore(core, w, maxRank)) continue;
    let score = w.length / 3;
    if (n >= 2) score += 3;                                        // تكرار = الكلمة مهمة في النص
    if (/(tion|sion|ment|ity|ness|ance|ence|ous|ive|able|ical|ology|emia|itis|ure)$/.test(w)) score += 2;
    if (w.length >= 8) score += 1;
    scored.push({ w, score, n });
  }
  scored.sort((a, b) => b.score - a.score || b.w.length - a.w.length);
  return scored.slice(0, count).map(({ w, n }) => ({
    w, pos: POS(w), level: LEVEL(w),
    why: n >= 2 ? 'اتكررت في النص' : w.length >= 8 ? 'كلمة طويلة ونادرة' : 'مش من الكلمات الأساسية',
  }));
}

/* ------------------------------- الواجهة ------------------------------- */

export async function pickWords({ text = '', count = 8, config, fetchImpl, signal, model, core, max_tokens = 500 } = {}) {
  const t0 = Date.now();
  const cfg = config || await loadCfg();
  const coreMap = core || await loadCore({ fetchImpl });
  const task = ((cfg.ask && cfg.ask.tasks) || {}).difficulty || {};
  try {
    if (!text.trim()) throw new Error('مفيش نص');
    const messages = [
      { role: 'system', content: fill(task.system, {}) },
      { role: 'user', content: fill(task.user, { text }) },
    ];
    const raw = await callModelLines({ messages, model: model || modelFor(cfg, 'difficulty'), max_tokens, config: cfg, fetchImpl, signal });
    const rows = parseWordLines(raw);
    const { kept, dropped } = filterWords(rows, { text, core: coreMap, count });
    if (kept.length >= Math.min(4, count)) return { words: kept, dropped, source: 'ai', ms: Date.now() - t0, raw };
    throw new Error('الموديل رجّع ' + kept.length + ' كلمة صالحة');
  } catch (e) {
    const words = localPickWords(text, { core: coreMap, count });
    return { words, dropped: [], source: 'local', ms: Date.now() - t0, error: String((e && e.message) || e) };
  }
}

// شكل جاهز للإضافة لقائمة في التطبيق.
export function toTerms(words = []) {
  return words.map((x) => ({ term: x.w, level: x.level || 'A2', note: x.why || '' }));
}
