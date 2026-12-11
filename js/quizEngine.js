// Builds quiz / review questions from cached word entries. Pure logic, no DOM.
import { getWord, getState, getContexts } from './store.js';
import { getMainImageUrl, getDistractorImages } from '../services/imageService.js';
import { shuffle, sample, escapeRegExp, iso } from './utils.js';
import { realDef, primarySense, quizSenses, primaryOnlyKind } from './quizSenses.js';
import { t as tr } from './i18n.js';

export const QUIZ_KINDS = ['meaning', 'cloze', 'picture', 'word', 'listen', 'translation', 'context'];
export const REVIEW_KINDS = ['word', 'meaning', 'cloze', 'picture', 'listen', 'context', 'recall'];
export const KIND_LABELS = { meaning: tr('qe.1'), cloze: tr('qe.2'), picture: tr('qe.3'), word: tr('qe.4'),
  listen: tr('qe.5'), translation: tr('qe.6'), context: tr('qe.7'), recall: tr('qe.8') };
let distractorPool;
async function pool() { if (!distractorPool) { try { distractorPool = await (await fetch('./data/distractors.json')).json(); } catch { distractorPool = []; } } return distractorPool; }
// قص عند آخر كلمة كاملة، حد أقصى ١٢٠ حرف.
const cut = (s, n = 120) => {
  s = String(s || '').trim(); if (s.length <= n) return s;
  const head = s.slice(0, n); const sp = head.lastIndexOf(' ');
  return (sp > n * 0.5 ? head.slice(0, sp) : head).replace(/[\s,;:.\-–]+$/, '') + '…';
};
const stemRe = (term) => {
  const words = term.split(' '); const w = words[0];
  const stem = words.length === 1 ? (w.length > 4 ? w.slice(0, w.length - 2) : w) : (w.length > 4 ? w.slice(0, w.length - 2) : w);
  return new RegExp('\\b' + escapeRegExp(stem) + '\\w*' + (words.length > 1 ? '(\\s+\\w+){0,' + (words.length - 1) + '}' : ''), 'i');
};

// كلمات من غير معنى حقيقي (ترجمة بس): بتتساب بره الجلسات وبتتعلّم إنها محتاجة معنى.
export const hasRealMeaning = (e) => !!(e && Array.isArray(e.meanings) && e.meanings.some(realDef));
// كلمة ليها معنى عربي بس (من غير تعريف إنجليزي) بتتحسب كلمة لها معنى: الكويز بيسأل عنها بترجمة/سماع،
// وكانت بتتشال من الجلسة كأنها فاضية فما كانتش بتتذاكر أبدًا.
export const canQuiz = (e) => !!(e && Array.isArray(e.meanings) && e.meanings.some((m) => realDef(m) || String((m && m.short_ar) || '').trim()));
export async function termsWithoutMeaning(terms) {
  const out = [];
  for (const t of terms) { const e = await getWord(t); if (!canQuiz(e)) out.push(t); }
  return out;
}

export async function buildQuestions({ terms, count = 10, kinds = QUIZ_KINDS, oneEach = false, hasAudio = true, firstTerms = [] }) {
  const entries = (await Promise.all(terms.map(async (t) => {
    const e = await getWord(t); if (!e) return e;
    const means = Array.isArray(e.meanings) ? e.meanings : []; // a word can be saved with no dictionary entry at all
    const ctx = await getContexts(e.term); if (!ctx.length) return { ...e, meanings: means };
    const mine = ctx.map((c) => ({ en: c.s, ar: '', mine: true, hit: c.w })); // the user's own sentences, used for fill-in-the-blank
    return { ...e, meanings: means.map((m) => ({ ...(m || {}), examples: [...mine, ...((m && m.examples) || [])] })) };
  }))).filter(Boolean);
  if (!entries.length) return [];
  const dp = await pool();
  const imgMap = new Map(); for (const e of entries) { const u = await getMainImageUrl(e); if (u) imgMap.set(e.term, u); }
  const distImgs = imgMap.size && imgMap.size < 3 ? await getDistractorImages(3 - imgMap.size + 1, entries.map((e) => e.term)) : [];
  const allDefs = entries.flatMap((e) => (e.meanings || []).filter(realDef).map((m) => ({ term: e.term, text: m.def_en }))).concat(dp.map((d) => ({ term: d.w, text: d.def })));
  const allWords = [...new Set(entries.map((e) => e.term).concat(dp.map((d) => d.w)))];
  const mkOptions = (correct, wrongs) => shuffle([{ ...correct, correct: true }, ...wrongs.map((w) => ({ ...w, correct: false }))]);
  const wrongDefs = (entry, correctText) => sample(allDefs.filter((d) => d.term !== entry.term && d.text !== correctText), 3).map((d) => ({ text: cut(d.text) }));
  const wrongWords = (entry) => sample(allWords.filter((w) => w !== entry.term), 3).map((w) => ({ text: w }));
  const arPool = dp.map((d) => d.ar).concat(entries.map((e) => e.translation_ar).filter(Boolean));

  const makers = {
    meaning: (e, m) => (realDef(m) ? { prompt: tr('qe.what_is', { term: iso(e.term) }), speak: e.term, options: mkOptions({ text: cut(m.def_en) }, wrongDefs(e, m.def_en)), answerText: m.def_en } : null),
    word: (e, m) => (realDef(m) ? { prompt: tr('qe.9'), sentence: m.def_en, options: mkOptions({ text: e.term }, wrongWords(e)), answerText: e.term } : null),
    cloze: (e, m) => {
      const re0 = stemRe(e.term); const ex = (m.examples || []).find((x) => x.mine || re0.test(x.en)); if (!ex) return null;
      const re = ex.mine ? new RegExp('\\b' + escapeRegExp(ex.hit) + '\\b', 'i') : re0; if (ex.mine && !re.test(ex.en)) return null;
      return { prompt: ex.mine ? tr('qe.10') : tr('qe.11'), sentence: ex.en.replace(re, '_____'), options: mkOptions({ text: e.term }, wrongWords(e)), answerText: e.term, reveal: ex.en };
    },
    translation: (e, m) => {
      if (!m.short_ar) return null;
      if (Math.random() < 0.5) return { prompt: tr('qe.12'), arabic: m.short_ar, options: mkOptions({ text: e.term }, wrongWords(e)), answerText: e.term };
      const wr = sample(arPool.filter((a) => a !== m.short_ar), 3); if (wr.length < 3) return null;
      return { prompt: tr('qe.pick_ar', { term: iso(e.term) }), speak: e.term, options: mkOptions({ text: m.short_ar, ar: true }, wr.map((t) => ({ text: t, ar: true }))), answerText: m.short_ar };
    },
    listen: (e) => (hasAudio ? { prompt: tr('qe.13'), audio: e.term, options: mkOptions({ text: e.term }, wrongWords(e)), answerText: e.term } : null),
    context: (e, m) => {
      if (!realDef(m)) return null;
      const ex = (m.examples || []).find((x) => !x.mine); if (!ex) return null; const re = stemRe(e.term);
      // البدائل من كلمات تانية بس: معنى تاني لنفس الكلمة مش بديل غلط، ممكن يكون صح في نفس الجملة.
      return { prompt: tr('qe.what_in_sentence', { term: iso(e.term) }), sentence: ex.en.replace(re, (x) => `«${x}»`), options: mkOptions({ text: cut(m.def_en) }, wrongDefs(e, m.def_en)), answerText: m.def_en };
    },
    picture: (e) => {
      if (!imgMap.has(e.term)) return null;
      const others = [...imgMap.entries()].filter(([t]) => t !== e.term).map(([t, url]) => ({ img: url, text: t })).concat(distImgs.map((d) => ({ img: d.url, text: d.term })));
      if (others.length < 2) return null;
      return { prompt: tr('qe.pick_image', { term: iso(e.term) }), speak: e.term, options: mkOptions({ img: imgMap.get(e.term), text: e.term }, sample(others, 2)), answerText: e.term };
    },
    recall: (e, m) => (realDef(m) ? { prompt: tr('qe.14'), sentence: m.def_en, arabic: m.short_ar, hint: e.term[0] + ' ' + '_ '.repeat(Math.max(0, e.term.length - 1)).trim(), answerText: e.term, free: true } : null),
  };
  const firstExample = (e) => {
    let fallback = '';
    for (const m of e.meanings || []) for (const ex of m.examples || []) { if (ex.mine) return ex.en; if (!fallback) fallback = ex.en; }
    return fallback;
  };
  const build = (e, kind, m) => { const mm = m || primarySense(e); const q = makers[kind]?.(e, mm); if (q && Array.isArray(q.options) && q.options.length < 3) return null; return q ? { type: kind, term: e.term, label: KIND_LABELS[kind], example: firstExample(e), ...q } : null; };
  const usable = (e) => quizSenses(e);
  const kindsFor = (e) => ((e && e.sentenceCard) ? ['cloze'] : kinds); // كارت الجملة: سؤال واحد بس، كمّل الجملة

  if (oneEach) { // review: exactly one question per word, varied types, never two identical in a row
    const out = []; let last = '';
    const prio = new Set(firstTerms);
    const revEntries = prio.size ? [...entries.filter((e) => prio.has(e.term)), ...entries.filter((e) => !prio.has(e.term))] : entries;
    for (const e of revEntries) {
      const ms = usable(e); const order = shuffle(kindsFor(e)).sort((a, b) => (a === last) - (b === last)); let q = null;
      for (const k of order) { const pick = primaryOnlyKind(k) ? primarySense(e) : ms[Math.floor(Math.random() * ms.length)]; q = build(e, k, pick); if (q) break; }
      if (q) { out.push(q); last = q.type; }
    }
    return out;
  }
  // صندوق الأخطاء: كلمات غلط فيها بتاخد الأولوية، فبتدخل الجلسة مهما كان عدد الأسئلة صغير.
  const prio = new Set(firstTerms);
  const orderedEntries = prio.size ? [...entries.filter((e) => prio.has(e.term)), ...entries.filter((e) => !prio.has(e.term))] : entries;
  const perWord = orderedEntries.map((e) => {
    const cands = []; const prim = primarySense(e);
    usable(e).forEach((m) => kindsFor(e).forEach((k) => { if (!primaryOnlyKind(k) || m === prim) cands.push([k, m]); }));
    const qs = shuffle(cands).map(([k, m]) => build(e, k, m)).filter(Boolean);
    const seen = new Set(); const uniq = qs.filter((q) => (seen.has(q.type + q.sentence + q.answerText) ? false : seen.add(q.type + q.sentence + q.answerText)));
    // prefer variety: first one of each kind, then the rest
    const firstOfKind = new Set(); const a = [], b = [];
    for (const q of uniq) (firstOfKind.has(q.type) ? b : (firstOfKind.add(q.type), a)).push(q);
    return [...a, ...b];
  });
  const out = []; let i = 0;
  const limit = entries.length === 1 ? Math.min(count, 8) : count;
  while (out.length < limit && perWord.some((l) => l.length)) { const l = perWord[i++ % perWord.length]; if (l.length) out.push(l.shift()); }
  const ordered = shuffle(out);
  // صندوق الأخطاء: أسئلة الكلمات اللي بيغلط فيها بتيجي الأول في الجلسة.
  if (!firstTerms.length) return ordered;
  const first = new Set(firstTerms);
  return [...ordered.filter((q) => first.has(q.term)), ...ordered.filter((q) => !first.has(q.term))];
}

// صندوق الأخطاء: كلمات غلط بتتقدم على غيرها، فبتاخد أسئلة الأول مهما كان عدد الأسئلة صغير.
export const withFirst = (terms, firstTerms = []) => (firstTerms.length ? [...new Set([...firstTerms, ...terms])] : terms);

// Smart focus for review: words you miss more often are more likely to be picked.
export async function pickReviewTerms(terms, n) {
  const rows = await Promise.all(terms.map(async (t) => ({ t, s: await getState(t) })));
  const now = Date.now(); const items = rows.map(({ t, s }) => ({ t, w: 1 + (s?.wrong || 0) * 2 + (s && s.streak === 0 && s.wrong ? 2 : 0) + (s?.lastReviewed ? Math.min(5, (now - s.lastReviewed) / 864e5) * 0.5 : 2) }));
  const out = [];
  while (out.length < n && items.length) {
    const total = items.reduce((a, x) => a + x.w, 0); let r = Math.random() * total; let idx = 0;
    for (; idx < items.length - 1; idx++) { r -= items[idx].w; if (r <= 0) break; }
    out.push(items.splice(idx, 1)[0].t);
  }
  return out;
}
