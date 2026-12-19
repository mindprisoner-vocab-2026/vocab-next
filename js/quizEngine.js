// Builds quiz / review questions from cached word entries. Pure logic, no DOM.
import { getWord, saveWord, getState, getContexts } from './store.js';
import { getMainImageUrl, getDistractorImages } from '../services/imageService.js';
import { shuffle, sample, escapeRegExp, iso } from './utils.js';
import { realDef, primarySense, quizSenses, primaryOnlyKind } from './quizSenses.js';
import { t as tr } from './i18n.js';
import { hasSensitive } from '../data/sensitive.js';
import { cleanArGloss, pickGlosses } from './gloss.js';

export const QUIZ_KINDS = ['meaning', 'cloze', 'picture', 'word', 'listen', 'translation', 'context'];
export const REVIEW_KINDS = ['word', 'meaning', 'cloze', 'picture', 'listen', 'context', 'recall'];
// الترجمة بتتقرا وقت الاستخدام (getter) مش وقت تحميل الموديول: قبل كده لو الملف اتحمّل قبل ملف الترجمة،
// الليبل كان بيفضل المفتاح الخام «qe.5» ويظهر للمستخدم كده في شاشة التمرين.
const KIND_KEYS = { meaning: 'qe.1', cloze: 'qe.2', picture: 'qe.3', word: 'qe.4',
  listen: 'qe.5', translation: 'qe.6', context: 'qe.7', recall: 'qe.8' };
export const KIND_LABELS = new Proxy({}, { get: (_t, k) => (KIND_KEYS[k] ? tr(KIND_KEYS[k]) : '') });
export const kindLabel = (k) => (KIND_KEYS[k] ? tr(KIND_KEYS[k]) : '');

// حاجز المحتوى الحساس (مستوى الموديول): بيستخدمه مولّد الأسئلة قبل أي اختيار خيارات.
const SENSITIVE_RE = new RegExp([
  // عرق / إثنية / لون بشرة
  '(dark|light|fair|brown|black|white)[- ]skinn?ed',
  '(person|people|man|woman|child|boy|girl|individual)[^.]{0,28}\\bskin\\b',
  'skin (colou?r|tone)',
  '\\b(racial|racist|ethnic|ethnicity|tribal)\\b',
  'of (african|asian|european|hispanic|native) (descent|origin)',
  // دين
  '\\b(muslim|islam|islamic|christian|christianity|jew|jewish|judaism|hindu|sikh|buddhist|catholic|protestant|religion|religious)\\b',
  // جنس / هوية / محتوى جنسي
  '\\b(gay|lesbian|homosexual|bisexual|transgender|transsexual|queer)\\b',
  '\\b(sexual|intercourse|hymen|virginity|reproductive|genitals?|vagina\\w*|penis|womb|uterus|puberty)\\b',
  '\\b(female|male)\\s+(body|anatomy|organ)s?\\b',
  // إساءة / عنصرية
  '\\b(nigger|negro|colou?red people|retard|retarded|midget|cripple|whore|slut|rape|rapist|nazi|hitler)\\b',
  'prostitut',
].join('|'), 'i');
const sensitive = (x) => SENSITIVE_RE.test(String(x || '')) || hasSensitive(x);
// معنى آمن: مفيش أي نص فيه (إنجليزي أو عربي) بيدخل فلتر المحتوى الحساس.
// الحاجز بيتحسب على مستوى المعنى مش الكلمة: apple عندها ١٢ معنى وواحد منهم بس بيلمس «الجلد»،
// وكانت بتتشال بالكامل فتستحيل تتذاكر. دلوقتي المعنى الحساس بيتشال والكلمة بتفضل بمعناها النضيف.
// النص العربي القاموسي (def_ar/ar) بيتفحص وقت ما بيتعرض فعلًا، مش هنا: «من جنس فالكو» (جنس = genus)
// كانت بتشيل falcon وapple، و«قشرة/جلد» في شرح تفاحة كانت بتشيل apple.
const cleanSense = (m) => !!m && !sensitive(m.def_en) && !sensitive(m.short_ar);
// كلمات نفسها حساسة (مش تعريفها بس): بتتشال من الأسئلة ومن بدائل الكلمات.
const SENSITIVE_TERM_RE = /^(nigger|negro|mulatto|hymen|prostitut\w*|whore|slut|rape|rapist|nazi|hitler|jew|jews|muslim|christian|hindu|sikh|pagan|atheist|gay|lesbian|transgender|tranny|fag\w*|retard|midget|cripple|semen|penis|vagina)$/i;
const sensitiveTerm = (w) => SENSITIVE_TERM_RE.test(String(w || '').trim());
// فحص «صريح» بيتحسب على مستوى الكلمة كلها (مش المعنى اللي بيتسأل عنه): جنس/أعضاء/إساءة/أصل عرقي.
// مش بنستخدم الفحص الواسع هنا: «religious hierarchy» و«fruit of the Tree of Knowledge» كانوا بيشيلوا
// hierarchy وapple وهما كلمات عادية. الكلمة بتتشال بالكامل بس لو فيها معنى صريح فعلاً.
const HARD_RE = /\b(sexual|intercourse|hymen|virginity|reproductive|genitals?|vagina\w*|penis|womb|uterus|puberty|nigger|negro|retard\w*|whore|slut|rape|rapist|nazi|hitler)\b|of (african|asian|european|hispanic|native) (descent|origin)|prostitut/i;
const hardSensitive = (x) => HARD_RE.test(String(x || '')) || hasSensitive(x);
let distractorPool;
async function pool() { if (!distractorPool) { try { distractorPool = await (await fetch('./data/distractors.json')).json(); } catch { distractorPool = []; } } return distractorPool; }
// سؤال احتياطي آمن لما كل المسارات العادية تطلع صفر: المعنى العربي ← اختار الكلمة (البدائل من بول القاموس).
// الغرض إن الجلسة ما تفضلش فاضية أبداً لو الطابور فيه كلمات فعلاً.
async function emergencyQuestions(terms, count = 10) {
  const dp = await pool().catch(() => []);
  // كلمات آمنة ثابتة كخط أخير: البول ممكن يكون مش محمّل (أوفلاين) وساعتها البدائل لازم تيجي من هنا.
  const SAFE = ['table', 'window', 'river', 'letter', 'orange', 'teacher', 'market', 'garden', 'silver', 'engine'];
  const words = [...new Set([...dp.map((d) => d && d.w), ...SAFE])].filter((w) => w && !sensitiveTerm(w));
  const out = [];
  for (const t of terms || []) {
    try {
      const e = await getWord(t); if (!e) continue;
      const m = primarySense(e) || {};
      const ar = String(m.def_ar || m.short_ar || m.ar || '').trim();
      if (!/[\u0600-\u06FF]/.test(ar)) continue;
      if (sensitive(ar) || sensitive(m.def_en)) continue;
      const wrongs = sample(words.filter((w) => w !== e.term && !w.includes(e.term) && !e.term.includes(w)), 3).map((w) => ({ text: w }));
      if (wrongs.length < 2) continue;
      out.push({ type: 'translation', term: e.term, label: kindLabel('translation'), prompt: tr('qe.pick_word_ar'), sentence: ar,
        options: shuffle([{ text: e.term, correct: true }, ...wrongs.map((w) => ({ ...w, correct: false }))]), answerText: e.term });
    } catch { /* كلمة مش متاحة */ }
  }
  return out.slice(0, Math.max(1, count));
}
// قص عند آخر كلمة كاملة، حد أقصى ١٢٠ حرف.
const cut = (s, n = 120) => {
  s = String(s || '').trim(); if (s.length <= n) return s;
  const head = s.slice(0, n); const sp = head.lastIndexOf(' ');
  return (sp > n * 0.5 ? head.slice(0, sp) : head).replace(/[\s,;:.\-–]+$/, '') + '…';
};
// مطابقة الكلمة نفسها بس (مش تصريف ولا جمع ولا جزء من كلمة تانية): الفراغ لازم يحل محل الكلمة المستهدفة زي ما هي
// في المثال الأصلي. «lemon» جوه «lemoning» مش سؤال، والفراغ اللي بيتحط مكان حاجة تانية بيطلع سؤال مش منطقي.
const wholeRe = (term) => new RegExp('\\b' + escapeRegExp(String(term || '').trim()) + '\\b', 'i');
const stemRe = (term) => {
  const words = term.split(' '); const w = words[0];
  const stem = words.length === 1 ? (w.length > 4 ? w.slice(0, w.length - 2) : w) : (w.length > 4 ? w.slice(0, w.length - 2) : w);
  return new RegExp('\\b' + escapeRegExp(stem) + '\\w*' + (words.length > 1 ? '(\\s+\\w+){0,' + (words.length - 1) + '}' : ''), 'i');
};

// كلمات من غير معنى حقيقي (ترجمة بس): بتتساب بره الجلسات وبتتعلّم إنها محتاجة معنى.
export const hasRealMeaning = (e) => !!(e && Array.isArray(e.meanings) && e.meanings.some(realDef));
// كلمة ليها معنى عربي بس (من غير تعريف إنجليزي) بتتحسب كلمة لها معنى: الكويز بيسأل عنها بترجمة/سماع،
// وكانت بتتشال من الجلسة كأنها فاضية فما كانتش بتتذاكر أبدًا.
// الكلمة «ليها معنى» لو فيها أي محتوى عربي (gloss قصير أو شرح عربي) أو تعريف إنجليزي حقيقي —
// نفس اللي كارت الكلمة بيعرضه للمستخدم. قبل كده كان الشرح العربي لوحده بيتحسب «مفيش معنى»،
// فكلمة زي nurse (شرحها «يرضع…») كانت بتقفل التمرين كله.
const arText = (m) => [m && m.short_ar, m && m.def_ar, m && m.ar].map((x) => String(x || '').trim()).find((x) => /[\u0600-\u06FF]/.test(x)) || '';
export const canQuiz = (e) => !!(e && Array.isArray(e.meanings) && e.meanings.some((m) => realDef(m) || arText(m)));
// معنى الكلمة ممكن يكون موجود في القاموس/كاش الترجمة ومش متخزّن على كلمة الجهاز (اتضافت قبل ما معناها يوصل).
// بنقرأ من نفس مصدر الكارت (arabicSenses / lookupWord) ونحدّث المخزن، بدل ما نحكم من نسخة قديمة.
const arFromSenses = (sn) => {
  if (!sn) return '';
  const whole = String(sn.whole || '').trim();
  if (/[\u0600-\u06FF]/.test(whole)) return whole;
  const first = Object.values(sn.pos || {}).flat().map((g) => (g && g.gloss) || '').find((x) => /[\u0600-\u06FF]/.test(x)) || '';
  return first;
};
export async function ensureMeaning(term) {
  const e = await getWord(term);
  const hasAr = !!(e && Array.isArray(e.meanings) && e.meanings.some((m) => arText(m)));
  // لو الكلمة عندها عربي متخزن خلاص، مفيش حاجة نعملها. لو لأ، بنجيب المعنى من الكاش/القاموس ونخزنه.
  if (hasAr && canQuiz(e)) return e;
  let ar = '';
  try { const { arabicSenses } = await import('../services/translationService.js'); ar = arFromSenses(await arabicSenses(term)); } catch { /* الكاش مش متاح */ }
  if (!ar) {
    try { const { lookupWord } = await import('../services/dictionaryService.js'); const r = await lookupWord(term); const fr = (r && (r.entry || r)) || null; if (canQuiz(fr)) { await saveWord({ ...(e || {}), ...fr, term }); return fr; } } catch { /* مش متاح */ }
  }
  if (ar) {
    const ms = Array.isArray(e && e.meanings) ? e.meanings : [];
    const next = ms.length ? ms.map((m, i) => (i === 0 ? { ...m, short_ar: String((m && m.short_ar) || '').trim() || ar } : m)) : [{ pos: '', def_en: '', short_ar: ar, examples: [] }];
    const upd = { ...(e || {}), term, meanings: next };
    await saveWord(upd);
    return upd;
  }
  return e;
}
export async function termsWithoutMeaning(terms) {
  const out = [];
  for (const t of terms) { const e = await ensureMeaning(t); if (!canQuiz(e)) out.push(t); }
  return out;
}

export async function buildQuestions({ terms, count = 10, kinds = QUIZ_KINDS, oneEach = false, hasAudio = true, firstTerms = [] }) {
  const entries = (await Promise.all(terms.map(async (t) => {
    const e = await getWord(t); if (!e) return e;
    const means = Array.isArray(e.meanings) ? e.meanings : []; // a word can be saved with no dictionary entry at all
    const ctx = await getContexts(e.term); if (!ctx.length) return { ...e, meanings: means };
    const mine = ctx.map((c) => ({ en: c.s, ar: '', mine: true, hit: c.w })); // the user's own sentences, used for fill-in-the-blank
    return { ...e, meanings: means.map((m) => ({ ...(m || {}), examples: [...mine, ...((m && m.examples) || [])] })) };
  }))).filter(Boolean).filter((e) => !sensitiveTerm(e.term));
  if (!entries.length) return (kinds.length > 1 || kinds.includes('translation')) ? emergencyQuestions(terms, count) : [];
  const dp = await pool();
  const imgMap = new Map(); for (const e of entries) { const u = await getMainImageUrl(e); if (u) imgMap.set(e.term, u); }
  const distImgs = imgMap.size && imgMap.size < 3 ? await getDistractorImages(3 - imgMap.size + 1, entries.map((e) => e.term)) : [];
  const allDefs = entries.flatMap((e) => (e.meanings || []).filter((m) => realDef(m) && cleanSense(m)).map((m) => ({ term: e.term, text: m.def_en, pos: m.pos }))).concat(dp.map((d) => ({ term: d.w, text: d.def, pos: d.pos || d.p })));
  // أي كلمة تعريفها نفسه حساس بتتشال من الجلسة ومن بدائل الكلمات (مش بس تعريفها).
  // الحاجز بيتحسب من كل تعريفات الكلمة (مش بس اللي بتصلح كسؤال): كلمة تعريفها حساس بتتشال بالكامل.
  // الكلمة بتتشال بس لو اسمها حساس أو لو مفيش ولا معنى نضيف من اللي الكويز مسموح يسأل عنها.
  // قبل كده كانت بتتشال لو أي معنى من ١٢–١٨ معنى فيه كلمة حساسة، فكلمات شائعة زي apple وgrape
  // وumbrella وnurse ما كانتش بتطلّع أي سؤال خالص.
  // وكلمة فيها معنى حساس بالإنجليزي (cherry: virginity، arse: buttocks/anus) بتتشال بالكامل زي الأول.
  const sensitiveEnglishSense = (e) => (e.meanings || []).some((m) => hardSensitive(m.def_en));
  const badTerms = new Set(entries.filter((e) => sensitive(e.term) || sensitiveEnglishSense(e) || !quizSenses(e).some(cleanSense)).map((e) => e.term));
  for (let i = entries.length - 1; i >= 0; i--) if (badTerms.has(entries[i].term)) entries.splice(i, 1);
  // البدائل كمان بتتفلتر بقايمة المحتوى الحساس الكاملة: كانت «areola» بتظهر كخيار غلط في أسئلة تانية.
  const allWords = [...new Set(entries.map((e) => e.term).concat(dp.map((d) => d.w)))].filter((w) => !sensitive(w) && !badTerms.has(w));
  const mkOptions = (correct, wrongs) => shuffle([{ ...correct, correct: true }, ...wrongs.map((w) => ({ ...w, correct: false }))]);
  // خيارات التمرين: نص كامل ومفهوم — ممنوع تعريف مقطوع بـ«…»، وممنوع ملاحظات قاموس زي «(archaic)» أو «See also»،
  // وممنوع أي محتوى فيه وصف عرقي/إثني/بشرة/دين/جنس أو إساءة. القايمة دي حاجز أول، مش بديل عن مراجعة عيّنة.

  // مجال دلالي تقريبي من كلمات التعريف نفسها: بيخلّي البدائل من نفس العالَم بدل عشوائي من القاموس كله.
  const CATS = [
    ['food', /\b(fruit|vegetable|food|meal|eat|edible|drink|cook|cooking|dish|bread|meat|sweet|sour|taste|flavou?r|kitchen|recipe|ripe|seed|juicy|dessert|snack)\b/i],
    ['health', /\b(medicine|medical|disease|illness|symptom|patient|nurse|doctor|hospital|treatment|dose|dosage|infection|health|hygiene|therapy|pain|injury|wound|drug)\b/i],
    ['body', /\b(body|head|hand|foot|eye|ear|skin|hair|bone|blood|heart|brain|muscle|organ|face|arm|leg)\b/i],
    ['furniture', /\b(furniture|table|chair|bed|sofa|couch|shelf|cupboard|desk|lamp|cabinet)\b/i],
    ['nature', /\b(river|water|sea|ocean|lake|rain|wind|sky|sun|moon|tree|plant|flower|forest|mountain|stone|earth|weather|animal|bird|fish|insect|fire|air)\b/i],
    ['place', /\b(building|house|room|city|town|street|road|village|country|school|shop|store|office|garden|park|market|station|airport)\b/i],
    ['person', /\b(person|people|man|woman|child|friend|family|worker|student|teacher|leader|group|member|team)\b/i],
    ['feeling', /\b(feeling|emotion|happy|sad|angry|afraid|fear|joy|love|hate|worried|calm|proud|shame|hope|anxious)\b/i],
    ['time', /\b(time|day|night|year|month|week|hour|minute|morning|evening|season|past|future|period|moment)\b/i],
    ['money', /\b(money|price|cost|pay|paid|buy|sell|business|trade|bank|profit|tax|salary|debt|loan|cheap|expensive)\b/i],
    ['movement', /\b(move|walk|run|travel|leave|arrive|carry|push|pull|throw|jump|drive|fly|climb)\b/i],
    ['speech', /\b(say|speak|talk|word|language|write|read|tell|ask|answer|story|book|letter|name)\b/i],
    ['mind', /\b(think|idea|mind|know|understand|learn|remember|decide|reason|logic|belief|opinion|plan)\b/i],
    ['work', /\b(work|job|task|project|tool|machine|build|make|fix|use|equipment|device)\b/i],
  ];
  const fieldOf = (x) => { const v = String(x || ''); for (const [k, re] of CATS) if (re.test(v)) return k; return ''; };
  const NOTE_RE = /^(see|cf\.|compare|synonym|antonym|plural of|past tense|past participle|present participle|misspelling|variant of|archaic|obsolete|dated|historical|informal|slang|vulgar|chiefly|mainly|british|american|also)\b/i;
  const cleanOpt = (raw, max = 120) => {
    let x = String(raw || '').replace(/\s+/g, ' ').trim();
    x = x.replace(/^\([^)]{1,26}\)\s*/, '').replace(/\s*\[[^\]]{1,26}\]/g, '').trim(); // «(transitive)» / «[obs.]»
    if (!x || /…|\.\.\./.test(x)) return '';                     // مقطوع: بنستبعده
    if (NOTE_RE.test(x)) return '';                                 // ملاحظة قاموس مش معنى
    if (sensitive(x)) return '';                                    // محتوى حساس/مسيء: ممنوع في الخيارات وفي نص السؤال
    if (!/[A-Za-z\u0600-\u06FF]/.test(x)) return '';
    if (x.split(' ').length > 18) return '';                        // جملة طويلة = مش خيار
    if (x.length > max) return '';                                  // بدل ما نقصّه بـ«…»، بنشيله
    return x.replace(/\s*[;:,]+$/, '').trim();
  };
  const sameBand = (a, b) => Math.abs(String(a).length - String(b).length) <= Math.max(24, String(b).length * 0.7);
  // البدائل الغلط: نفس المجال الدلالي الأول، وبعده نفس نوع الكلمة، وبعده الأقرب في الطول.
  const wrongDefs = (entry, correctText, pos) => {
    const correct = String(correctText || '');
    const p = String(pos || '').toLowerCase();
    const field = fieldOf(correct);
    const cands = allDefs
      .filter((d) => d.term !== entry.term && d.text !== correct)
      .map((d) => ({ text: cleanOpt(d.text), pos: String(d.pos || '').toLowerCase(), field: fieldOf(d.text) }))
      .filter((d) => d.text && d.text !== correct && !d.text.toLowerCase().startsWith(correct.slice(0, 16).toLowerCase()));
    // «قريب في المعنى»: كلمات محتوى مشتركة مع التعريف الصح (بعد شيل كلمات الوصل) بترفع الترتيب.
    const STOPW = new Set('the a an of to in on for with and or is are was were be been being that this it its as at by from you your they their his her he she we our not no if then than so such very more most other another same own only just also can could would should may might will shall do does did done have has had who whom which what when where why how one ones'.split(' '));
    const toksOf = (x) => new Set(String(x || '').toLowerCase().match(/[a-z]{3,}/g)?.filter((w) => !STOPW.has(w)) || []);
    const ct = toksOf(correct);
    const shares = (x) => { const t = toksOf(x); let n = 0; for (const w of t) if (ct.has(w)) n++; return n; };
    const rank = (d) => (shares(d.text) ? 0 : 2) + (field && d.field === field ? 0 : 4) + (p && d.pos === p ? 0 : p && d.pos ? 2 : 1) + (sameBand(d.text, correct) ? 0 : 1);
    const ranked = cands.map((d) => ({ d, r: rank(d) })).sort((a, b) => a.r - b.r).map((x) => x.d);
    // لو فيه بدائل كفاية من نفس المجال، بنستخدمهم بس؛ غير كده بنكمّل بالمرتّب.
    const sameField = field ? ranked.filter((d) => d.field === field) : [];
    const pick = (sameField.length >= 3 ? sameField : ranked);
    const seen = new Set(); const out = [];
    for (const d of pick) { const k = d.text.toLowerCase(); if (seen.has(k)) continue; seen.add(k); out.push({ text: d.text }); if (out.length === 3) break; }
    return out;
  };
  const wordField = new Map(allDefs.map((d) => [d.term, fieldOf(d.text)]));
  // نوع الكلمة (اسم/فعل/صفة) من المعاني المحفوظة أو من القاموس — بنستخدمه في اختيار البدائل
  const posOf = (t) => {
    const e = entries.find((x) => x && x.term === t);
    const m = e && primarySense(e);
    if (m && m.pos) return String(m.pos).toLowerCase();
    const d = dp.find((x) => x && x.w === t);
    return (d && d.pos) ? String(d.pos).toLowerCase() : '';
  };
  const wrongWords = (entry) => {
    const t = entry.term; const field = wordField.get(t) || ''; const wantPos = posOf(t);
    const pool = allWords.filter((w) => w && w !== t && !w.includes(t) && !t.includes(w));
    // نفس النوع الأول، وبعده نفس المجال الدلالي، وبعده الطول. البديل الغريب بيخلّي السؤال سهل أو غلط.
    const rank = (w) => (wantPos && posOf(w) === wantPos ? 0 : 2) + (field && wordField.get(w) === field ? 0 : 4) + Math.min(3, Math.abs(w.length - t.length) / 3);
    // أفضل ١٠ حسب الترتيب، وبعدين عشوائي بينهم: الترتيب يبان، والسؤال ما يتكررش بنفس البدائل كل مرة.
    const ranked = pool.slice().sort((a, b) => rank(a) - rank(b)).slice(0, 10);
    return sample(ranked.length >= 3 ? ranked : pool, 3).map((w) => ({ text: w }));
  };
  // معاني عربية قصيرة للخيارات: كلمة أو كلمتين. أي تعريف قاموس طويل أو وصف جملة بيطلع بره.
  // الأساس: معاني كلمات المستخدم نفسه (short_ar) — دي معاني حقيقية لكلمات بيدرسها.
  const arGlosses = [];
  for (const e of entries) {
    const sm = quizSenses(e).find(cleanSense);
    if (!sm) continue;
    const g = cleanArGloss(sm && sm.short_ar);
    if (g) arGlosses.push({ text: g, field: fieldOf((sm && sm.def_en) || '') || fieldOf(g) });
  }
  // احتياطي لما كلمات المستخدم قليلة: قاموس المعاني القصيرة، ومن نفس النوع بس.
  const arDictGlosses = [];
  for (const d of dp) {
    const g = cleanArGloss(d.ar);
    if (g) arDictGlosses.push({ text: g, field: fieldOf(d.def || '') });
  }
  // خيارات عربية لسؤال: كلمات المستخدم الأول (نفس النوع مقدّم)، وبعدها القاموس القصير من نفس النوع.
  const arOptions = (entry, correct, need) => {
    const field = wordField.get(entry.term) || '';
    const out = pickGlosses({ correct, pool: arGlosses, field, n: need });
    if (out.length < need) {
      for (const extra of pickGlosses({ correct, pool: arDictGlosses, field, n: need, strict: true })) {
        if (out.length >= need) break;
        if (!out.includes(extra)) out.push(extra);
      }
    }
    return out;
  };
  // جملة السياق لازم تبقى جملة حقيقية للكلمة (من نفس مصدر «أمثلة»: أمثلة القاموس أو جمل المستخدم)،
  // فيها الكلمة فعلًا، ٥ كلمات على الأقل، ومفيهاش محتوى حساس. مفيش جملة مناسبة = مفيش سؤال، مش جملة مولّدة.
  // جملة «كمّل الجملة» لازم تبقى جملة طبيعية بسيطة: ممنوع سنة/تاريخ، اقتباس أو عنوان في علامات تنصيص،
  // اسم صحيفة أو شركة، أو أكتر من اسم علم — دي اقتباسات قاموس (تاريخ + مؤلف + مصدر) مستحيل الطالب يستنتجها.
  const cleanSentence = (s) => {
    const t = String(s || '').trim();
    const words = t.split(/\s+/).filter(Boolean);
    if (words.length < 4 || words.length > 12) return false;
    if (/\b(1[5-9]\d{2}|20\d{2})\b/.test(t)) return false;                       // سنة
    if (/["“”«»‘’]/.test(t)) return false;                                            // اقتباس
    if (/'[^']{2,40}'/.test(t)) return false;                                         // عنوان بين علامتي تنصيص
    if (/\b\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.test(t)) return false; // تاريخ
    if (/\b(Independent|Times|Guardian|Telegraph|Post|Reuters|BBC|CNN|AP)\b/.test(t)) return false;      // صحيفة
    if (/\b(Inc|Ltd|Corp|Co)\./.test(t)) return false;                               // شركة
    if (words.slice(1).some((w) => /^[A-Z][a-z]/.test(w) && w !== 'I')) return false;      // اسم علم جوه الجملة
    if (/;/.test(t)) return false;                                                    // قايمة تراكيب مش جملة
    if (!/[.?!]$/.test(t)) return false;                                              // مقطوعة مش جملة كاملة
    return true;
  };
  const realExample = (e, m, onlyMine = false, clean = false) => {
    const re = stemRe(e.term);
    for (const x of (m.examples || [])) {
      const en = String((x && x.en) || '').trim();
      if (!en || sensitive(en)) continue;
      if (onlyMine && !x.mine) continue;
      if (!re.test(en)) continue;
      if (en.split(/\s+/).length < 5) continue;
      if (clean && !cleanSentence(en)) continue;
      return x;
    }
    return null;
  };

  // تعريف «اختار الكلمة الصح» بييجي من قاموس قديم: قوايم معاني متلزقة بفاصلة منقوطة،
  // وإحالات زي «compare …»، وتعريفات موسوعية طويلة. بننضّفه قبل ما يبقى نص سؤال،
  // وبنشيل السؤال بس لو مفيش معنى صالح بعد التنضيف (الشيل آخر حل).
  const cleanDef = (raw, term) => {
    let t = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!t) return '';
    t = t.replace(/[,;]?\s*\b(compare|see also|cf\.)\b[^.;]*/gi, ' ');       // إحالة قاموس
    t = t.replace(/\s*\((?:archaic|obsolete|dated|rare)\)\s*/gi, ' ');
    const wc = (x) => x.split(/\s+/).filter(Boolean).length;
    const clauses = t.split(';').map((x) => x.trim().replace(/[,.]$/, '')).filter(Boolean);
    if (!clauses.length) return '';
    // القايمة المتلزقة بفاصلة منقوطة: بناخد أول معنى كامل، وبنضم اللي بعده بس لو الأول قصير أوي.
    let out = clauses[0];
    for (let i = 1; i < clauses.length && wc(out) < 4; i++) out += ', ' + clauses[i];
    // الطويل بيتقصّر عند فاصلة على المستوى الأعلى بس (مش جوه قوسين) وبحد ٢٨ كلمة؛
    // ومفيش فاصلة مناسبة → التعريف يفضل كامل، لأن التعريف المقطوع أسوأ من الطويل.
    if (wc(out) > 28) {
      let depth = 0, cut = -1;
      for (let i = 0; i < out.length; i++) {
        const ch = out[i];
        if (ch === '(' || ch === '[') depth++;
        else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
        else if (ch === ',' && depth === 0 && wc(out.slice(0, i)) <= 28) cut = i;
      }
      if (cut > 0) out = out.slice(0, cut);
    }
    out = out.trim().replace(/[\s,;:.]+$/, '');
    if (wc(out) < 2) return '';
    if (/\b(plural of|past tense of|past participle of|synonym of)\b/i.test(out)) return '';
    if (String(term || '').toLowerCase() === out.toLowerCase()) return '';
    return out.charAt(0).toUpperCase() + out.slice(1) + '.';
  };

  // جملة السياق: بنجرّب المثال النضيف، ولو مفيش بنصلّح الأمثلة الطويلة بتقسيمها جمل
  // (مثال من جملتين: التانية فيها الكلمة وممكن تبقى سؤال نضيف لوحدها).
  // الكلمة لازم تكون ظاهرة مرة واحدة بالظبط، عشان الفراغ يبان ومفيش نسخة تانية مكشوفة.
  // الجملة لازم يكون فيها فعل: «On the _____ of maturity.» خمس كلمات بس ومفيش فعل، فالسؤال شكله مكسور.
  // (فلتر الطول كان بيقبلها لأن الحد ٥ كلمات.)
  const VERB_RE = /\b(am|is|are|was|were|be|been|being|has|have|had|do|does|did|can|could|will|would|shall|should|may|might|must|let|make|makes|made|get|gets|got|go|goes|going|went|take|takes|took|given?|gives|gave|seem|seems|seemed|become|becomes|became|feel|feels|felt|keep|keeps|kept|put|puts|say|says|said|know|knows|knew|think|thinks|thought|find|finds|found|use|uses|used|need|needs|needed|want|wants|wanted|come|comes|came|look|looks|looked|show|shows|showed|shown|help|helps|helped|begin|began|begun|start|starts|started|turn|turns|turned|bring|brings|brought|hold|holds|held|write|writes|wrote|written|stand|stands|stood|hear|hears|heard|set|sets|run|runs|ran|move|moves|moved|live|lives|lived|believe|believes|believed|happen|happens|happened|face|faces|faced|remain|remains|remained|follow|follows|followed|lead|leads|led|grow|grows|grew|grown|win|wins|won|lose|loses|lost|pay|pays|paid|sell|sells|sold|buy|buys|bought|send|sends|sent|build|builds|built|break|breaks|broke|broken|cut|cuts|drive|drives|drove|eat|eats|ate|eaten|fall|falls|fell|fallen|fight|fights|fought|hit|hits|join|joins|joined|learn|learns|learned|leave|leaves|left|meet|meets|met|offer|offers|offered|open|opens|opened|pass|passes|passed|play|plays|played|pull|pulls|pulled|push|pushes|pushed|read|reads|reach|reaches|reached|remember|remembers|remembered|return|returns|returned|rise|rises|rose|risen|sit|sits|sat|sleep|sleeps|slept|speak|speaks|spoke|spoken|spend|spends|spent|stay|stays|stayed|stop|stops|stopped|teach|teaches|taught|tell|tells|told|throw|throws|threw|thrown|try|tries|tried|wait|waits|waited|walk|walks|walked|wash|washes|washed|watch|watches|watched|wear|wears|wore|worn|wish|wishes|wished|work|works|worked)\b/i;
  const NOT_VERB_ING = /^(during|morning|evening|nothing|something|anything|everything|wedding|ceiling|string|king|ring|spring|thing|wing|building|clothing|feeling|meeting|opening|ending|beginning|meaning|painting|reading|writing|setting|saying)$/i;
  const hasVerb = (sentence) => {
    if (VERB_RE.test(sentence)) return true;
    // كلمة على وزن الماضي/المضارع المستمر مش كلمة اسمية معروفة = فعل.
    return (sentence.match(/[A-Za-z]{3,}(?:ed|ing)\b/g) || []).some((w) => !NOT_VERB_ING.test(w) && !/^(need|seed|speed|bed|red|shed|feed|breed|weed|hundred|kindred|sacred|naked|wicked|learned|aged|beloved|blessed|dogged|crooked|ragged|rugged|jagged)$/i.test(w));
  };

  const contextSentence = (e, m) => {
    const one = new RegExp('\\b' + escapeRegExp(e.term) + '\\b', 'gi');
    const pick = (onlyMine) => {
      for (const x of (m.examples || [])) {
        const en = String((x && x.en) || '').trim();
        if (!en || sensitive(en)) continue;
        if (onlyMine && !x.mine) continue;
        for (const part of en.split(/(?<=[.!?])\s+/)) {
          let p = part.trim();
          if (!p) continue;
          if (!/[.!?]$/.test(p)) p += '.';        // إصلاح: أمثلة كتير من غير نقطة في الآخر
          if (!cleanSentence(p)) continue;
          if (!hasVerb(p)) continue;                                   // شبه جملة من غير فعل = سؤال مكسور
          if ((p.match(one) || []).length !== 1) continue;
          return p.charAt(0).toUpperCase() + p.slice(1);   // الجملة تبدأ بحرف كبير زي الجمل العادية

        }
      }
      return '';
    };
    return pick(true) || pick(false) || '';
  };

  // وضع «اكتب الكلمة» هو الجلسة اللي أنواعها سؤال واحد بس: recall.
  const recallArOnly = kinds.length === 1 && kinds[0] === 'recall';
  const makers = {
    // «يعني إيه X؟»: الخيارات معاني عربية قصيرة من كلمات المستخدم — ممنوع تعريف قاموس إنجليزي كخيار.
    // مفيش ٣ معاني نضيفة = مفيش سؤال.
    meaning: (e, m) => {
      const correct = cleanArGloss(m.short_ar);
      if (!correct || sensitive(correct)) return null;
      const wr = arOptions(e, correct, 3);
      if (wr.length < 3) return null;
      return { prompt: tr('qe.what_is', { term: iso(e.term) }), speak: e.term, options: mkOptions({ text: correct, ar: true }, wr.map((t) => ({ text: t, ar: true }))), answerText: correct };
    },
    word: (e, m) => {
      if (!realDef(m) || sensitive(m.def_en)) return null;
      const def = cleanDef(m.def_en, e.term);            // التعريف بيتنضّف قبل ما يبقى نص السؤال
      if (!def) return null;
      return { prompt: tr('qe.9'), sentence: def, options: mkOptions({ text: e.term }, wrongWords(e)), answerText: e.term };
    },
    cloze: (e, m) => {
      // مفيش جملة نضيمة للكلمة = مفيش سؤال «كمّل الجملة» (زي «اختار المعنى»).
      const ex = realExample(e, m, true, true) || realExample(e, m, false, true); if (!ex) return null;
      // الكلمة المستهدفة لازم تكون موجودة بنفسها في الجملة (مش تصريف ولا جزء من كلمة تانية).
      const re = ex.mine && ex.hit ? new RegExp('\\b' + escapeRegExp(ex.hit) + '\\b', 'i') : wholeRe(e.term);
      if (!re.test(ex.en)) return null;
      return { prompt: ex.mine ? tr('qe.10') : tr('qe.11'), sentence: ex.en.replace(re, '_____'), options: mkOptions({ text: e.term }, wrongWords(e)), answerText: e.term, reveal: ex.en };
    },
    translation: (e, m) => {
      // الخيار الصح نفسه لازم يكون معنى قصير؛ لو المعنى المحفوظ طويل أو مقطوع مفيش سؤال ترجمة.
      const correct = cleanArGloss(m.short_ar);
      // كلمة عندها شرح عربي بس (من غير gloss): السؤال بيبقى بالشرح العربي كمقدمة والخيارات كلمات —
      // بدل ما الكلمة تتحسب «مفيهاش سؤال» وتقفل الجلسة. (الشرح هنا نص السؤال مش خيار، فطوله مش مشكلة.)
      const arDef = String((m && (m.def_ar || m.ar)) || '').trim();
      if (sensitive(arDef)) return null;
      if (!correct && /[\u0600-\u06FF]/.test(arDef)) {
        // البدائل بتتضمن بول القاموس (allWords)، فالطابور الصغير كفاية عشان السؤال يتعمل.
        const wrongs = wrongWords(e);
        // النص العربي بيتحط في sentence مش arabic: فلتر التكرار بيستخدم نص السؤال، ولو النص كان ثابت
        // (prompt بس) كل أسئلة الكلمات دي بتتحسب سؤال واحد فبتتشال كلها وتفضل الصفحة فاضية.
        if (wrongs.length >= 2) return { prompt: tr('qe.pick_word_ar'), sentence: arDef, options: mkOptions({ text: e.term }, wrongs.slice(0, 3)), answerText: e.term };
      }
      if (!correct) return null;
      if (Math.random() < 0.5) return { prompt: tr('qe.12'), arabic: correct, options: mkOptions({ text: e.term }, wrongWords(e)), answerText: e.term };
      // البدائل من نفس المجال الدلالي الأول، وكلها معاني قصيرة — ومفيش تعريف قاموس ولا وصف.
      // بدائل من نفس نوع الكلمة بس (أكل مع أكل…). لو مفيش، السؤال ما يتعملش بدل خيار ملهوش علاقة.
      const wr = arOptions(e, correct, 3);
      if (wr.length < 2) return null; // مش هنحط خيار وحش عشان نكمّل العدد
      return { prompt: tr('qe.pick_ar', { term: iso(e.term) }), speak: e.term, options: mkOptions({ text: correct, ar: true }, wr.map((t) => ({ text: t, ar: true }))), answerText: correct };
    },
    listen: (e) => (hasAudio ? { prompt: tr('qe.13'), audio: e.term, options: mkOptions({ text: e.term }, wrongWords(e)), answerText: e.term } : null),
    // «المعنى في السياق»: الجملة حقيقية والخيارات كلمات — مش تعريفات كلمات تانية (كانت بتبيّن الإجابة).
    // لو للكلمة مرادف محفوظ: السؤال عن المرادف؛ غير كده: اختار الكلمة اللي تنفع مكانها في نفس الجملة.
    context: (e, m) => {
      if (!realDef(m)) return null;
      // جملة نضيفة (نفس فلتر «كمّل الجملة»)، وبإصلاح قبل الشيل: مثال من جملتين بناخد منه الجملة النضيفة.
      const sent = contextSentence(e, m); if (!sent) return null;
      // فرع المرادف اتشال: كان بيسأل عن مرادف مالوش علاقة بالجملة (relation ← recount، balloon ← fumetto).
      // القاعدة: الجملة بتاعة الكلمة نفسها، والفراغ بيحل محل الكلمة، مش مرادف مجهول المصدر.
      const blanked = sent.replace(wholeRe(e.term), '_____');
      if (blanked === sent) return null;
      // نص السؤال ما يسمّيش الكلمة: كانت مكتوبة في السؤال ونفسها من الخيارات، فالطالب يجاوب
      // من غير ما يعرف معناها. الفراغ في الجملة هو السؤال.
      return { prompt: tr('qe.fit_blank'), sentence: blanked, options: mkOptions({ text: e.term }, wrongWords(e)), answerText: e.term };
    },
    picture: (e) => {
      if (!imgMap.has(e.term)) return null;
      const others = [...imgMap.entries()].filter(([t]) => t !== e.term).map(([t, url]) => ({ img: url, text: t })).concat(distImgs.map((d) => ({ img: d.url, text: d.term })));
      if (others.length < 2) return null;
      return { prompt: tr('qe.pick_image', { term: iso(e.term) }), speak: e.term, options: mkOptions({ img: imgMap.get(e.term), text: e.term }, sample(others, 2)), answerText: e.term };
    },
    // «اكتب الكلمة» كان بيطلب تعريف إنجليزي (realDef) وخلاص: كلمة ألماني معناها العربي محفوظ من قاموس
    // الجهاز ومافيش لها تعريف إنجليزي كانت بتتشال، والوضع كله يقول «مفيش سؤال جاهز» والمعنى قدام المستخدم
    // في الكارت. المعنى العربي المحفوظ كفاية يسأل عليه: السؤال هو المعنى العربي والإجابة الكلمة نفسها.
    // الشرط مقصور على وضع الكتابة (recallArOnly): جلسات المراجعة المخلوطة زي ما هي، ما ينفعش تتحول
    // لسؤال كتابة من غير ما المستخدم يطلبه.
    recall: (e, m) => {
      const ar = recallArOnly ? arText(m) : '';
      if (!realDef(m) && !ar) return null;
      // دفاع إضافي: نص السؤال (التعريف أو الشرح العربي) ما يوصلش لو فيه محتوى حساس.
      if (sensitive(m.def_en) || sensitive(ar)) return null;
      const hint = e.term[0] + ' ' + '_ '.repeat(Math.max(0, e.term.length - 1)).trim();
      // نص السؤال هو نفس التعريف النضيف اللي سؤال «اختار الكلمة» بيستخدمه (cleanDef)، مش النص الخام.
      // QA 70: التعريف الخام بيوصل بفاصلة منقوطة وبقايا زي «accountableness; responsible for; answerable for».
      // لو التنضيف رجّع فاضي (تعريف كلمة واحدة زي «Bare.») بنسيب الخام بدل ما السؤال يختفي.
      const clean = realDef(m) ? cleanDef(m.def_en, e.term) : '';
      return realDef(m)
        ? { prompt: tr('qe.14'), sentence: clean || m.def_en, arabic: m.short_ar, hint, answerText: e.term, free: true }
        : { prompt: tr('qe.14'), sentence: '', arabic: ar, hint, answerText: e.term, free: true };
    },
  };
  // سطر المثال تحت الإجابة: لازم يخص المعنى اللي السؤال بيسأل عليه، وميكونش أقل من ٤ كلمات.
  // قبل كده كان بياخد أول مثال من أي معنى (desert كانت بتعرض «just deserts» — كلمتين، ومعنى تاني خالص).
  const wordsIn = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;
  const firstExample = (e, m) => {
    const pick = (meaning) => {
      let fallback = '';
      for (const ex of (meaning && meaning.examples) || []) {
        const en = String((ex && ex.en) || '').trim();
        if (!en || wordsIn(en) < 4) continue;
        if (ex.mine) return en;
        if (!fallback) fallback = en;
      }
      return fallback;
    };
    return pick(m || (e && e.meanings && e.meanings[0]));
  };
  // سؤال واحد بيرمي استثناء ما يقفلش الجلسة: بيتخطى ويكمّل بالباقي.
  const build = (e, kind, m) => {
    try {
      const mm = m || primarySense(e); const q = makers[kind]?.(e, mm);
      if (q && Array.isArray(q.options) && q.options.length < 2) return null;
      return q ? { type: kind, term: e.term, label: kindLabel(kind), example: firstExample(e, mm), ...q } : null;
    } catch { return null; }
  };
  const usable = (e) => quizSenses(e).filter(cleanSense);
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
    // نفس شبكة الأمان للمسار ده كمان: مفيش ولا سؤال → سؤال احتياطي بدل جلسة فاضية.
    if (!out.length && (kinds.length > 1 || kinds.includes('translation'))) { const fb = await emergencyQuestions(terms, count); if (fb.length) return fb; }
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
  // شبكة أمان أخيرة: لو كل الفلاتر سابت صفر أسئلة والطابور فيه كلمات فعلاً، بنعمل سؤال بسيط وآمن
  // (المعنى العربي ← اختار الكلمة) من بول القاموس، بدل ما الجلسة تفضل فاضية.
  // الاحتياطي للجلسات العامة بس (أكتر من نوع). طلب نوع واحد بعينه (cloze مثلاً) مايتلخبطش بسؤال نوع تاني.
  const generalKinds = kinds.length > 1 || kinds.includes('translation');
  if (!ordered.length && terms.length && generalKinds) {
    const fb = await emergencyQuestions(terms, count);
    if (fb.length) return fb;
  }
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
