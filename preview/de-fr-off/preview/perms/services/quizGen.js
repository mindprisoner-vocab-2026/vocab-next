// services/quizGen.js — توليد أسئلة مراجعة من نص أو من قائمة كلمات.
// الموديل (عبر الـWorker بتاعنا) بيرد سطور بصيغة ثابتة، والملف ده بيحوّلها أسئلة بشكل
// js/quizEngine.js بالظبط (نفس الشكل اللي runSession في components/quizRunner.js بياكله).
// لو الـWorker وقع أو رجّع رد مش صالح، بيبني الأسئلة محليًا من قاموس التطبيق + data/distractors.json.
// مفيش DOM هنا خالص: كله دوال بترجّع بيانات، والواجهة هي اللي بترسم.
//
// الاستخدام:
//   import { generateQuestions, toRunner } from '../services/quizGen.js';
//   const { questions, source, ms } = await generateQuestions({ text, entries, count: 6 });
//   runSession(host, toRunner(questions), { kind: 'quiz', title: 'مراجعة' });

/* ------------------------------- إعدادات ------------------------------- */

let cfgPromise = null;
const loadCfg = (url = new URL('../data/ai-config.json', import.meta.url)) => {
  cfgPromise = cfgPromise || fetch(url, { cache: 'no-cache' }).then((r) => r.json());
  return cfgPromise;
};

const fill = (tpl, vars) => String(tpl || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? '' : vars[k]));
const AR = /[\u0600-\u06FF]/;
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9' ]/g, '').trim();

// اختيار الموديل من roles، والرجوع لموديل مسموح لو الـrole مش موجود.
export function modelFor(cfg, role, override) {
  const m = (cfg && cfg.ask && cfg.ask.models) || {};
  const key = override || (m.roles && m.roles[role]) || 'llama-70b';
  return (m.allow && m.allow[key]) || key;
}

// نداء الـWorker ونجمع الـSSE في نص واحد. بيرمي error لو الـHTTP مش 200.
export async function callModelLines({ messages, model, max_tokens = 700, signal, config, fetchImpl }) {
  const doFetch = fetchImpl || fetch;
  const cfg = config || await loadCfg();
  const url = (cfg.ask && cfg.ask.worker_url) || '';
  if (!url || url.includes('REPLACE_ME')) throw new Error('worker_url مش متظبط في ai-config.json');
  const res = await doFetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages, model, max_tokens }),
    signal,
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  if (!res.body || !res.body.getReader) return String(await res.text());   // بعض البيئات مش بترجع stream
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '', full = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() || '';
    for (const line of lines) {
      const t = line.trim();
      if (!t.startsWith('data:')) continue;
      const data = t.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      try {
        const j = JSON.parse(data);
        const piece = j.response || (j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content) || '';
        if (piece) full += piece;
      } catch { /* heartbeat */ }
    }
  }
  return full;
}

/* ------------------------------- السطور ------------------------------- */

export const TYPE_LABELS = { mcq: 'اختيار من متعدد', tf: 'صح / غلط', fill: 'كمّل الفراغ' };

// mcq | سؤال | اخ1;اخ2;اخ3;اخ4 | الإجابة الصح | السبب
// tf  | جملة | true أو false | السبب
// fill| جملة فيها ___ | الكلمة | السبب
export function parseQuestionLines(text) {
  const out = [];
  for (const raw of String(text || '').split('\n')) {
    const line = raw.replace(/^[\s\-*•>]+/, '').trim();
    if (!line) continue;
    const p = line.split('|').map((s) => s.trim());
    const type = (p[0] || '').toLowerCase().replace(/[^a-z]/g, '');
    if (type === 'mcq' && p.length >= 5) {
      out.push({ type, q: p[1], options: p[2].split(';').map((s) => s.trim()).filter(Boolean), answer: p[3], why: p.slice(4).join(' | ') });
    } else if (type === 'tf' && p.length >= 4) {
      const v = p[2].toLowerCase();
      if (v === 'true' || v === 'false') out.push({ type, q: p[1], options: [], answer: v === 'true', why: p.slice(3).join(' | ') });
    } else if (type === 'fill' && p.length >= 4) {
      out.push({ type, q: p[1], options: [], answer: p[2], why: p.slice(3).join(' | ') });
    }
  }
  return out;
}

// التحقق: بيرجّع الأسئلة الصالحة + سبب رفض كل واحد اتشال.
export function validateQuestions(list, { max = 8 } = {}) {
  const ok = [], dropped = [], seen = new Set();
  for (const q of list || []) {
    const why = [];
    if (q.type === 'mcq') {
      const opts = (q.options || []).map((s) => String(s).trim()).filter(Boolean);
      if (opts.length !== 4) why.push('عدد الاختيارات مش 4');
      if (new Set(opts.map((o) => o.toLowerCase())).size !== opts.length) why.push('اختيارات مكررة');
      if (!opts.some((o) => norm(o) === norm(q.answer))) why.push('الإجابة مش من الاختيارات');
      if (AR.test(q.q || '')) why.push('عربي جوه السؤال الإنجليزي');
      if (why.length === 0) q.options = opts;
    } else if (q.type === 'tf') {
      if (typeof q.answer !== 'boolean') why.push('tf من غير true/false');
      if (AR.test(q.q || '')) why.push('عربي جوه السؤال الإنجليزي');
    } else if (q.type === 'fill') {
      if (!/_{2,}/.test(q.q || '')) why.push('مفيش ___ في السؤال');
      if (String(q.answer || '').trim().split(/\s+/).length !== 1) why.push('الإجابة أكتر من كلمة');
    } else why.push('نوع مش معروف');
    if (!String(q.q || '').trim()) why.push('سؤال فاضي');
    const key = (q.type + '|' + norm(q.q) + '|' + norm(q.answer)).slice(0, 160);
    if (!why.length && seen.has(key)) why.push('سؤال مكرر');
    if (why.length) { dropped.push({ ...q, rejected: why.join('، ') }); continue; }
    seen.add(key); ok.push(q);
    if (ok.length >= max) break;
  }
  return { ok, dropped };
}

/* --------------------------- بناء محلي (قاموس) --------------------------- */

const INLINE_POOL = [
  { w: 'table', ar: 'طاولة', def: 'a piece of furniture with a flat top' },
  { w: 'river', ar: 'نهر', def: 'a large natural stream of water' },
  { w: 'happy', ar: 'سعيد', def: 'feeling pleasure or joy' },
  { w: 'window', ar: 'نافذة', def: 'an opening in a wall with glass' },
  { w: 'teacher', ar: 'معلم', def: 'a person who helps others learn' },
  { w: 'borrow', ar: 'يستعير', def: 'to take something and give it back later' },
  { w: 'journey', ar: 'رحلة', def: 'traveling from one place to another' },
  { w: 'strong', ar: 'قوي', def: 'having great physical power' },
];

let poolCache = null;
export async function loadDistractors({ fetchImpl } = {}) {
  if (poolCache) return poolCache;
  const doFetch = fetchImpl || fetch;
  try {
    const r = await doFetch(new URL('../data/distractors.json', import.meta.url));
    const j = await r.json();
    poolCache = Array.isArray(j) && j.length ? j : INLINE_POOL;
  } catch { poolCache = INLINE_POOL; }
  return poolCache;
}

const shuffle = (a) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const cut = (s, n = 95) => (String(s || '').length > n ? String(s).slice(0, n - 1).trim() + '…' : String(s || ''));

// MCQ حتمي من قاموس التطبيق: «إيه معنى X؟» باختيارات عربية من كلمات تانية.
// ده المسار الصح لقائمة كلمات (الموديل بيسأل «What is X» وبيغلط في المعنى).
export function buildMcqFromEntries(entries = [], { count = 3, pool = [] } = {}) {
  const withAr = entries.filter((e) => e && e.term && ((e.meanings || []).some((m) => m && m.short_ar) || e.translation_ar));
  const arOf = (e) => { const m = (e.meanings || []).find((x) => x && x.short_ar); return (m && m.short_ar) || e.translation_ar || ''; };
  const others = shuffle(withAr).map(arOf).filter(Boolean).concat(pool.map((d) => d.ar).filter(Boolean));
  const out = [];
  for (const e of shuffle(withAr)) {
    const right = arOf(e);
    const wrong = [];
    for (const o of others) if (o && o !== right && !wrong.includes(o)) wrong.push(o);
    if (wrong.length < 3) continue;
    out.push({ type: 'mcq', term: e.term, q: `إيه معنى «${e.term}»؟`, options: shuffle([right, ...wrong.slice(0, 3)]), answer: right, why: 'من قاموس التطبيق' });
    if (out.length >= count) break;
  }
  return out;
}

// fill من مثال حقيقي عند المستخدم أو من القاموس: «The ___ is on the table» ← table
export function buildClozeFromEntries(entries = [], { count = 2 } = {}) {
  const out = [];
  for (const e of shuffle(entries)) {
    const ex = ((e.meanings || []).flatMap((m) => (m && m.examples) || [])[0]) || null;
    const s = ex && ex.en;
    if (!s || !e.term) continue;
    const re = new RegExp('\\b' + e.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\w*\\b', 'i');
    if (!re.test(s)) continue;
    out.push({ type: 'fill', term: e.term, q: s.replace(re, '_____'), options: [], answer: e.term, why: 'من أمثلة الكلمة' });
    if (out.length >= count) break;
  }
  return out;
}

// أسئلة محلية كاملة لما الـWorker يقع: MCQ من القاموس + cloze من الأمثلة.
export function localQuestions(entries = [], { count = 6, pool = [] } = {}) {
  const mcq = buildMcqFromEntries(entries, { count: Math.max(3, count - 2), pool });
  const cloze = buildClozeFromEntries(entries, { count: 2 });
  return [...mcq, ...cloze].slice(0, count);
}

/* --------------------- بناء محلي من نص المستخدم نفسه --------------------- */

// كلمات وظيفية إنجليزي — مش بنسأل عليها.
const TEXT_STOP = new Set(('that with this from have were been they their which would there about after before these those because while into than then when what your shall should could other every still much many some such only also over very more most just like upon does did was are the and for but not you his her its our who him she has had will can may one two all any out get got make made said says use used them also both each few own same too yet').split(/\s+/));

// أسئلة «كمّل الفراغ» من جمل النص: بنختار أطول كلمة معنى في الجملة ونشيلها.
// ده اللي بيخلّي زر «اعمل أسئلة» يشتغل على نص قصير ومن غير نت.
export function localQuestionsFromText(text = '', { count = 6 } = {}) {
  const src = String(text || '').replace(/\s+/g, ' ').trim();
  if (src.length < 60) return [];
  const sents = src.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length >= 34 && s.length <= 240);
  if (!sents.length) return [];
  const out = [];
  const used = new Set();
  for (const s of sents) {
    if (out.length >= count) break;
    const cands = (s.match(/[A-Za-z][A-Za-z'-]{4,}/g) || []).filter((w) => !TEXT_STOP.has(w.toLowerCase()));
    if (!cands.length) continue;
    cands.sort((a, b) => b.length - a.length);
    const pick = cands.find((w) => !used.has(w.toLowerCase()));
    if (!pick) continue;
    const re = new RegExp('\\b' + pick.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b');
    if (!re.test(s)) continue;
    used.add(pick.toLowerCase());
    out.push({ type: 'fill', term: pick, q: s.replace(re, '_____'), options: [], answer: pick, why: 'من النص نفسه' });
  }
  return out;
}

/* --------------------------- تحويل لشكل runSession --------------------------- */

const hintOf = (w) => { const s = String(w || ''); return s ? s[0] + ' ' + '_ '.repeat(Math.max(0, s.length - 1)).trim() : ''; };

export function toRunner(questions = []) {
  return questions.map((q) => {
    const label = TYPE_LABELS[q.type] || '';
    if (q.type === 'mcq') {
      return { type: 'mcq', term: q.term || '', label, prompt: q.q, why: q.why,
        options: q.options.map((t) => ({ text: t, correct: norm(t) === norm(q.answer) })), answerText: q.answer };
    }
    if (q.type === 'tf') {
      return { type: 'tf', term: q.term || '', label, prompt: q.q, why: q.why,
        options: [{ text: 'صح', correct: q.answer === true }, { text: 'غلط', correct: q.answer === false }],
        answerText: q.answer ? 'صح' : 'غلط' };
    }
    return { type: 'fill', term: q.term || '', label, prompt: 'كمّل الفراغ', sentence: q.q, why: q.why,
      free: true, hint: hintOf(q.answer), answerText: q.answer };
  });
}

/* ------------------------------- الواجهة ------------------------------- */

// بيعمل الأسئلة: الأول الموديل، ولو فشل بيرجع للمحلي. بيرجّع دايمًا أسئلة صالحة.
export async function generateQuestions({ text = '', entries = [], count = 6, config, fetchImpl, signal, model, max_tokens = 700 } = {}) {
  const t0 = Date.now();
  const cfg = config || await loadCfg();
  const task = ((cfg.ask && cfg.ask.tasks) || {}).questions || {};
  try {
    if (!text.trim() && entries.length) return { questions: localQuestions(entries, { count, pool: await loadDistractors({ fetchImpl }) }), dropped: [], source: 'local', ms: Date.now() - t0 };
    if (!text.trim()) throw new Error('مفيش نص');
    const messages = [
      { role: 'system', content: fill(task.system, {}) },
      { role: 'user', content: fill(task.user, { text }) },
    ];
    const raw = await callModelLines({ messages, model: model || modelFor(cfg, 'questions'), max_tokens, config: cfg, fetchImpl, signal });
    const { ok, dropped } = validateQuestions(parseQuestionLines(raw), { max: count });
    // نص قصير = الموديل بيرجّع أقل من ٤ أسئلة. قبل كده كنا بنرفضها كلها ونرجع للمحلي،
    // والمحلي فاضي (مفيش كلمات)، فالزر كان بيفشل على أي نص قصير. ٣ أسئلة كفاية.
    if (ok.length >= Math.min(3, count)) return { questions: ok, dropped, source: 'ai', ms: Date.now() - t0, raw };
    throw new Error('رد الموديل مش صالح (' + ok.length + ' سؤال)');
  } catch (e) {
    const pool = await loadDistractors({ fetchImpl });
    let questions = localQuestions(entries, { count, pool });
    // مفيش كلمات؟ يبقى نعمل الأسئلة من جمل النص نفسه (زي تاب «أسئلة» في القارئ).
    if (!questions.length && text.trim()) questions = localQuestionsFromText(text, { count });
    return { questions, dropped: [], source: questions.length ? 'local' : 'none', ms: Date.now() - t0, error: String((e && e.message) || e) };
  }
}
