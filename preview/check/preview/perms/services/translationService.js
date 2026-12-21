// English -> Arabic translation. Provider is swappable; results are cached in IndexedDB so they work offline afterwards.
import { isBlocked, noteBlocked, ensureSaver } from './dataSaver.js';
import { fetchJson, SERVICE_CONFIG, setNetForce } from './config.js';
import { kvGet, kvSet } from '../js/store.js';
import { isOnline } from './network.js';

// وضع التوفير: مفيش أي نداء ترجمة تلقائي على مستوى الشبكة. البوابة دي بتتقفل بس لما المستخدم يدوس «ترجم» بنفسه.
let trForce = 0;
export function setForceTranslate(on) { trForce = on ? trForce + 1 : Math.max(0, trForce - 1); setNetForce(on); }
const trBlocked = (force) => !force && trForce === 0 && isBlocked('translate');
// نفس البوابة بس بتتأكد إن حالة وضع التوفير متحمّلة قبل ما تقرر: قبل كده كانت أول لحظة في الصفحة
// (الإعدادات لسه ما وصلتش) بتعدّي كأن وضع التوفير مقفول، فالترجمة بتتصرف من غير طلب.
const blockedNow = async (force) => { if (force || trForce > 0) return false; await ensureSaver(); return isBlocked('translate'); };
// طلب يدوي صريح (زرار «ترجم») لازم يعدّي من حاجز الشبكة كمان، مش من الفحص المحلي بس:
// setForceTranslate بيرفع العدّاد اللي fetchJson بيقراه. من غير كده الطلب اليدوي كان بيترفض
// ويرجع فاضي، والمستخدم يشوف رسالة بتقوله دوس الزرار اللي داسه.
const withForce = async (force, fn) => {
  if (!force) return fn();
  setForceTranslate(true);
  try { return await fn(); } finally { setForceTranslate(false); }
};
// سبب منع الترجمة دلوقتي، للشاشة اللي لازم تفرّق بين الحالات بدل رسالة واحدة لكل فشل:
// 'saver' = وضع التوفير قافل الترجمة (إعادة المحاولة لوحدها مش هتنفع)، 'offline' = مفيش نت،
// 'busy' = المزوّد مشغول/واقف مؤقتًا (استنى)، 'ok' = البوابة مفتوحة.
export async function translateGate() {
  await ensureSaver();
  if (isBlocked('translate')) return 'saver';
  if (!isOnline()) return 'offline';
  if (serviceBusyMs() > 0 || mmPaused()) return 'busy';
  return 'ok';
}

const providers = {
  // Free, no key, rate limited (~5000 chars/day anonymous). Replace via your proxy for production volume.
  myMemory: {
    name: 'MyMemory',
    async translate(text) {
      const url = 'https://api.mymemory.translated.net/get?langpair=en%7Car&q=' + encodeURIComponent(text.slice(0, 480));
      const json = await fetchJson(url, { timeout: 5000 });
      const out = json?.responseData?.translatedText;
      if (!out || json.responseStatus !== 200 || /MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(out)) throw new Error('translation unavailable');
      // نفس قاعدة mmToArabic: أول مرشح مش بادئ بـ«و» (قصاصة جملة)، وإلا الأول زي ما هو.
      const cands = (Array.isArray(json?.matches) ? json.matches : [])
        .map((m) => String(m?.translation || '').normalize('NFKC').trim())
        .filter((x) => x && x.length <= 60 && /[\u0600-\u06FF]/.test(x));
      const base = out.normalize('NFKC').trim();
      if (cands.length && !cands.includes(base)) cands.unshift(base);
      return cands.length ? (cands.find((x) => !/^و/.test(x)) || base) : base;
    },
  },
};
export function registerTranslationProvider(id, provider) { providers[id] = provider; }
/* ---- Whole-sentence English -> Arabic.
   الترتيب: MyMemory الأول (حد يومي أكبر وثابت، وبيوصل عبر kproxy زي أي نداء تاني)، وجوجل محاولة تانية بس.
   أي فشل (429، مهلة، نص مش عربي) بيرجع فاضي بدل ما يرمي خطأ للمستخدم، والشاشة بتقول «المعنى مش جاي» بزر إعادة.
   كل نجاح بيتخزن على الجهاز بمفتاح فيه اتجاه الترجمة، فالكلمة اللي اتشافت مرة مش بتحتاج نت تاني. ---- */
// حد MyMemory اليومي (بتاع kproxy كله، مش جهاز واحد): أول ما يرد 429 أو رسالة «استخدمت كل الترجمات» نوقف النداء له ساعتين ونحفظ الوقفة على الجهاز، فمفيش إعادة محاولة ولا صرف حروف.
let mmUntil = 0;
kvGet('mmPause').then((v) => { if (Number(v) > mmUntil) mmUntil = Number(v); }).catch(() => {});
// وقفة المزوّد لوحده وبمدة قصيرة: ١٠ دقايق وبعدها بنجرب تاني. مش وقفة للاتنين ومش لحد ما الصفحة تتعاد.
const pauseMM = () => { mmUntil = Date.now() + 10 * 60e3; kvSet('mmPause', mmUntil).catch(() => {}); };
export const mmPaused = () => Date.now() < mmUntil;
/* الخدمة مشغولة: البروكسي بيرجّع 429 لما حد الترجمة يخلص (ونافذة جوجل قصيرة، حوالي ٢٠ ثانية).
   بنعلّم الحالة فورًا وبنوقف النداءات لـ٦٠ ثانية، بدل ما الشاشة تستنى ١٥-٣٠ ثانية على محاولات فاشلة. */
let busyUntil = 0;
export const serviceBusyMs = () => Math.max(0, busyUntil - Date.now());
const markBusy = (ms = 60000) => { busyUntil = Math.max(busyUntil, Date.now() + ms); };
const busyErr = () => { const e = new Error('service busy'); e.busy = true; return e; };
// نداء واحد لجوجل عبر البروكسي: 429 = مشغولة دلوقتي، فبنرمي خطأ busy من غير إعادة محاولة.
async function gtxJson(url, timeout = 9000) {
  if (serviceBusyMs()) throw busyErr();
  try { return await fetchJson(url, { timeout }); }
  catch (e) { if (e?.status === 429) { markBusy(); throw busyErr(); } throw e; }
}
async function mmToArabic(text, pair = 'en|ar', pos = '') {
  const url = 'https://api.mymemory.translated.net/get?langpair=' + encodeURIComponent(pair) + '&q=' + encodeURIComponent(text.slice(0, 480));
  if (mmPaused()) throw new Error('mm paused');
  let json; try { json = await fetchJson(url, { timeout: 9000 }); } catch (e) { if (e?.status === 429) pauseMM(); throw e; }
  const t = json?.responseData?.translatedText;
  if (/USED ALL AVAILABLE FREE TRANSLATIONS|MYMEMORY WARNING/i.test(String(t))) pauseMM();
  if (!t || json.responseStatus !== 200 || /MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID LANGUAGE/i.test(t)) throw new Error('mm unavailable');
  // ميمزوري بيرجّع بدائل ورا بعض («ثمرة الجهد, حصاد, غلة, محصول…»). للمدخل القصير (كلمة أو جملة قصيرة)
  // بناخد أول بديل بس، عشان السطر الكبير ما يبقاش لستة معاني مفصولة بفواصل.
  // ميمزوري بيرجّع مرشحين كتير وأول واحد مش دايمًا الصح («collaboration» رجّع «والأفكار» والتاني «تعاون»).
  // بنفضّل أول مرشح مش بادئ بـ«و» (قصاصة جملة غالبًا)، ولو كلهم كده نرجع للأول زي ما كان.
  const cands = (Array.isArray(json?.matches) ? json.matches : [])
    .map((m) => String(m?.translation || '').normalize('NFKC').trim())
    .filter((x) => x && x.length <= 60 && /[\u0600-\u06FF]/.test(x));
  const base0 = t.normalize('NFKC').trim();
  if (cands.length && !cands.includes(base0)) cands.unshift(base0);
  const t2 = cands.length ? (cands.find((x) => !/^و/.test(x)) || base0) : base0;
  const out0 = t2;
  const out = text.trim().split(/\s+/).length <= 4 ? pickAlt(out0, pos) : out0;
  return pair === 'en|ar' ? (/[\u0600-\u06FF]/.test(out) ? out : '') : out; // فحص الحروف العربي للعربي بس
}
// جوجل بيرد أحيانًا 429 أو 502 لدقائق قصيرة (نافذة حوالي ٢٠ ثانية). نعيد المحاولة مرتين بفاصل بدل ما نعتبرها فشل نهائي.
async function retryTransient(fn, delays = [1500, 3500]) {
  for (let i = 0; ; i++) {
    try { return await fn(); }
    catch (e) { const st = e?.status; if (e?.busy || i >= delays.length || !(st === 502 || st === 503 || st === 504)) throw e; await new Promise((r) => setTimeout(r, delays[i])); }
  }
}
// جوجل محجوب (429 من شبكته، مش من عندنا): بنكمّل بنفس النصوص على ميمزوري، سطر سطر لأن ميمزوري مالوش دفعات.
// بحد أقصى ١٢ سطر للكلمة عشان حصة اليوم المجانية ما تخلصش في كلمة واحدة.
async function mmFill(idxs, list, out, tl) {
  if (mmPaused()) return;
  // البوابة هنا كمان: أي نداء ميمزوري بيتأكد إن الترجمة مسموحة دلوقتي، مش وقت ما الدفعة بدأت.
  if (await blockedNow()) return;
  const pair = 'en|' + tl;
  for (const i of idxs.slice(0, 12)) {
    if (await blockedNow()) return;
    try { const v = await mmToArabic(list[i], pair); if (v) { out[i] = v; await kvSet('tr3:en|' + tl + ':' + list[i].toLowerCase(), v).catch(() => {}); } }
    catch { return; }
  }
}
async function googleToArabic(text, tl = 'ar') {
  const j = await retryTransient(() => gtxJson('https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=' + encodeURIComponent(tl) + '&dt=t&dt=bd&q=' + encodeURIComponent(text.slice(0, 500))));
  return (j?.[0] || []).map((x) => x?.[0] || '').join('').normalize('NFKC').trim();
}

/* ---- دفعة واحدة لكل الكلمة: كل التعريفات والأمثلة بتتبعت في نداء واحد (أو نداءين لو النص أطول من حد البروكسي).
   البروكسي بيرفض أي q أطول من ٥٠٠ حرف، وجوجل بيرجّع سطر لكل جزء مع النص الأصلي بتاعه، فبنطابق بالنص الأصلي مش بالترتيب. ---- */
const BATCH_MAX = 470;
const normTxt = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
async function gtxChunk(idxs, list, out, tl) {
  const q = idxs.map((i) => list[i]).join('\n').slice(0, 499);
  const j = await retryTransient(() => gtxJson('https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=' + encodeURIComponent(tl) + '&dt=t&q=' + encodeURIComponent(q)));
  const segs = (j?.[0] || []).map((s) => ({ tr: String(s?.[0] || '').normalize('NFKC').trim(), en: normTxt(s?.[1]) }));
  const used = new Set(); const saves = [];
  for (const i of idxs) {
    // التطابق بالنص الأصلي بس. التخمين بالترتيب كان بيزحّ المعنى العربي على التعريف اللي جنبه
    // (harvest: «خريف» اتحطّ على تعريف الفعل)، فمفيش تطابق = مفيش ترجمة، والمزوّد البديل بياخدها لوحدها.
    const want = normTxt(list[i]);
    const k = segs.findIndex((s, k2) => {
      if (used.has(k2) || !s.en) return false;
      if (s.en === want) return true;
      const a = s.en.length <= want.length ? s.en : want; const b = s.en.length <= want.length ? want : s.en;
      return b.startsWith(a) && a.length >= b.length * 0.6;
    });
    if (k < 0) continue;
    used.add(k);
    const v = segs[k].tr;
    if (!v) continue;
    if (tl === 'ar' && !/[\u0600-\u06FF]/.test(v)) continue; // مفيش عربي = مش ترجمة
    out[i] = v; saves.push([i, v]);
  }
  await Promise.all(saves.map(([i, v]) => kvSet('tr3:en|' + tl + ':' + list[i].toLowerCase(), v).catch(() => {})));
}
// بيرجّع مصفوفة بنفس ترتيب المدخلات ('' = مش جاي). نداء واحد لكل ~٤٧٠ حرف، وبحد أقصى نداءين للكلمة الواحدة.
// النداءات بتتمشي واحدة ورا التانية: لو الكلمة بتتحمّل من مكانين في نفس اللحظة، التاني بيلاقي الترجمة في الكاش مش يبعتها تاني.
let batchQueue = Promise.resolve();
export async function translateBatch(texts, tl = 'ar') {
  if (await blockedNow()) { noteBlocked('translate'); return []; }
  const list = (texts || []).map((t) => String(t || '').trim());
  const out = new Array(list.length).fill('');
  const work = async () => {
    const need = [];
    for (let i = 0; i < list.length; i++) {
      if (!list[i]) continue;
      const c = await kvGet('tr3:en|' + tl + ':' + list[i].toLowerCase());
      if (c) out[i] = c; else need.push(i);
    }
    if (!need.length || !isOnline()) return;
    const chunks = []; let cur = []; let len = 0;
    for (const i of need) {
      const add = (cur.length ? 1 : 0) + list[i].length;
      if (cur.length && len + add > BATCH_MAX) { chunks.push(cur); cur = []; len = 0; }
      cur.push(i); len += (cur.length > 1 ? 1 : 0) + list[i].length;
    }
    if (cur.length) chunks.push(cur);
    for (const ch of chunks.slice(0, 2)) {
      if (await blockedNow()) return;
      try { await gtxChunk(ch, list, out, tl); } catch { break; }
      if (serviceBusyMs()) break;
    }
    // اللي جوجل ما جابوش: بنجربه على ميمزوري قبل ما نعتبر الخدمة مشغولة.
    const still = need.filter((i) => !out[i]);
    if (still.length && !(await blockedNow())) await mmFill(still, list, out, tl);
  };
  const p = batchQueue.then(work, work);
  batchQueue = p.catch(() => {});
  await p;
  return out;
}
export async function translateToArabic(text, opts = {}) {
  text = String(text || '').trim(); if (!text) return '';
  // وضع توفير البيانات: مفيش ترجمة تلقائية أول ما الكلمة تتفتح. اللي بيتنادى من زر «ترجم» بيعدّي بـ force.
  if (await blockedNow(opts.force)) { noteBlocked('translate'); return ''; }
  if (opts.force) return withForce(true, () => translateToArabicRun(text, opts));
  return translateToArabicRun(text, opts);
}
async function translateToArabicRun(text, opts = {}) {
  const key = 'tr3:en|ar:' + text.toLowerCase(); const cached = await kvGet(key); if (cached) return cached;
  if (!isOnline()) return '';
  // كلمة واحدة: جوجل الأول لأنه بيرجّع ترجمة واحدة ونوعها أدق، وميمزوري احتياطي.
  // جملة: ميمزوري الأول (أرخص) وجوجل احتياطي — زي ما كان.
  const single = !/\s/.test(text);
  const tryM = async () => { try { return await mmToArabic(text, 'en|ar') || ''; } catch { return ''; } };
  const tryG = async () => { try { return await googleToArabic(text) || ''; } catch { return ''; } };
  // جوجل الأول للكل (بيعيد المحاولة على 429)، وMyMemory احتياطي بس: حده اليومي صغير ومشترك بين كل المستخدمين.
  let out = (await tryG()) || (await tryM());
  if (!/[\u0600-\u06FF]/.test(out)) out = '';
  // جملة رجعت كلمة أو كلمتين = مقتطف من ذاكرة المزوّد، مش ترجمة: نرفضها.
  if (!single && out.split(/\s+/).filter(Boolean).length <= 2) out = '';
  if (out) await kvSet(key, out);
  return out;
}

/* ---- Word-level English -> Arabic, per part of speech and sense. Keyless Google dictionary endpoint (gtx) gives Arabic words grouped by part of speech,
   each with the English words it comes back to. A gloss is used only when its part of speech and sense match; otherwise the meaning has no reliable Arabic. ---- */
const POS_MAP = { noun: 'noun', verb: 'verb', adjective: 'adjective', adverb: 'adverb', 'phrasal verb': 'verb', phrasal_verb: 'verb', preposition: 'preposition', pronoun: 'pronoun', conjunction: 'conjunction', interjection: 'interjection' };
// لستة بدائل من ميمزوري («ثمرة الجهد, حصاد, غلة, …»): بنختار اللي نوعه يطابق نوع المدخل،
// وبعده الأقصر. «الأول على طول» كان بيدي معنى مجازي («ثمرة الجهد» لـ harvest).
const VERBISH = /^[يتنأ]/;
export function pickAlt(list, pos = '') {
  const alts = String(list || '').split(/[,،\/;؛]+/).map((x) => x.trim()).filter(Boolean);
  if (!alts.length) return '';
  if (alts.length === 1) return alts[0];
  const p = String(pos || '').toLowerCase();
  let pool = alts;
  if (p.includes('verb')) pool = alts.filter((a) => VERBISH.test(a));
  else if (p.includes('noun') || p.includes('adjective')) pool = alts.filter((a) => !VERBISH.test(a));
  if (!pool.length) pool = alts;
  return pool.slice().sort((a, b) => a.length - b.length)[0];
}

// نفس النداء بس لأي لغة هدف (de, fr, ar). مفتاح الكاش بيشيل اللغة، فكل لغة بتتحفظ لوحدها.
const sensesInflight = new Map();
export async function senses(term, tl = 'ar') {
  // وضع التوفير: مفيش أي نداء ترجمة — ولا من الكاش — عشان الصفحة تحترم السويتش وتوري «ترجم».
  if (await blockedNow()) { noteBlocked('translate'); return null; }
  const key = (tl === 'ar' ? 'gtx2:' : 'gtx2:' + tl + ':') + term.toLowerCase();
  const cached = await kvGet(key); if (cached) return cached;
  if (!isOnline()) return null;
  // الكلمة بتتحمّل من مكانين في نفس اللحظة (البطاقة + التغذية): نداء واحد بس والاتنين ياخدوا نفس النتيجة.
  if (sensesInflight.has(key)) return sensesInflight.get(key);
  const p = (async () => {
    try {
      const j = await retryTransient(() => gtxJson('https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=' + encodeURIComponent(tl) + '&dt=t&dt=bd&q=' + encodeURIComponent(term)));
      const out = { whole: (j[0] || []).map((x) => x?.[0]).join('').trim(), pos: {} };
      for (const g of j[1] || []) { const pos = POS_MAP[g[0]] || g[0]; out.pos[pos] = (g[2] || []).map((x) => ({ gloss: x[0], rev: (x[1] || []).map((r) => String(r).toLowerCase()), score: x[3] || 0 })); }
      await kvSet(key, out); return out;
    } catch { return null; }
  })();
  sensesInflight.set(key, p);
  try { return await p; } finally { sensesInflight.delete(key); }
}
export const arabicSenses = (term) => senses(term, 'ar');
const toks = (s) => String(s || '').toLowerCase().match(/[a-z]{3,}/g) || [];
// Returns one gloss per meaning in the target language ('' = nothing reliable).
export async function glossPick(term, meanings, tl = 'ar') {
  const sn = await senses(term, tl);
  // مفيش قوائم معاني (مزوّد اللغة دي مش متاح): بنرجع null، وmeaningBundle هيستخدم التعريف المترجم.
  if (!sn) return null;
  const single = !/\s/.test(term.trim()); const used = new Set(); const seenPos = {};
  return meanings.map((m, idx) => {
    const p = POS_MAP[String(m.pos || '').toLowerCase()] || String(m.pos || '').toLowerCase();
    const k = seenPos[p] = (seenPos[p] ?? -1) + 1;
    if (!single) return { gloss: idx === 0 && sn.whole ? sn.whole : '', src: 'dict' };
    const list = (sn.pos[p] || []).filter((x) => x.score > 0.0001 || k === 0);
    if (!list.length) return { gloss: '', src: 'dict' };
    const text = new Set(toks(m.def_en).concat((m.synonyms || []).flatMap(toks)));
    // ترتيب ثابت (درجة المزوّد، وبعدها نص المعنى): نفس الكلمة بتاخد نفس المعنى في كل نداء وفي كل جهاز.
    const scored = list.map((x) => ({ ...x, m: x.rev.filter((r) => r !== term.toLowerCase() && text.has(r)).length }))
      .sort((a, b) => (b.score - a.score) || (Number(b.rev[0] === term.toLowerCase()) - Number(a.rev[0] === term.toLowerCase())) || (a.gloss < b.gloss ? -1 : a.gloss > b.gloss ? 1 : 0));
    if (!scored.length) return { gloss: '', src: 'dict' };
    let pick = null;
    if (k === 0) {
      // الأولوية لدرجة المزوّد (بتعكس الاستخدام الشائع: light صفة ← خفيف مش هين)،
      // وتطابق المعنى بياخد الأولوية بس لو درجته قريبة (١٠٠×) من الأعلى.
      pick = scored[0];
      // لو أعلى درجة مش هي اللي ترجمتها العكسية الأولى هي الكلمة نفسها (run ← «شغل» بترجع fill/run)، وفيه بديل ترجمته العكسية الأولى الكلمة نفسها ودرجته مش أقل من عُشر الأعلى (ركض)، نختاره.
      const exact = scored.find((x) => x.rev[0] === term.toLowerCase() && x.score * 10 >= pick.score); if (exact) pick = exact;
      const best = scored.filter((x) => x.m > 0).sort((a, b) => (b.m - a.m) || (b.score - a.score) || (a.gloss < b.gloss ? -1 : 1))[0];
      if (best && best.score * 100 >= pick.score) pick = best;
      // الجلوس الكبير بياخد أعلى درجة من المزوّد، وده مش معناه إنه بيخص المعنى اللي مكتوب.
      // الشرط: الترجمة العكسية للجلوس لازم تكون في نص التعريف نفسه (مش في المرادفات). مفيش = نسيب الجلوس فاضي.
      const defSet = new Set(toks(m.def_en));
      if (pick && !pick.rev.some((r) => r !== term.toLowerCase() && defSet.has(r))) pick = null;
    } else {
      pick = scored.find((x) => x.m > 0 && !used.has(x.gloss)) || null;
    }
    // الجلوس الكبير لازم ترجمته العكسية تظهر في نص التعريف؛ لو مش موجودة يبقى مش متأكدين منه، ونسيبه فاضي أهون من كلمة غلط.
    if (pick && !(pick.m > 0)) return { gloss: '', src: 'dict' };
    if (!pick) return { gloss: '', src: 'dict' };
    used.add(pick.gloss);
    // مش متطابق مع التعريف = مش متأكدين من المعنى: بنعرضه بشارة «معنى غير مؤكد» بدل ما يبان مضبوط.
    return { gloss: pick.gloss, src: pick.m > 0 ? 'dict' : 'unsure' };
  });
}
// مرشحين المعنى للبيكر: نفس ترتيب glossPick، بس بنرجّع لحد ٣ بدائل مع ترجمتهم العكسية الإنجليزية
// (مفيش مثال إنجليزي لكل معنى في البيانات، فالمترجم العكسي هو اللي بيفرّق بينهم).
export async function glossCandidates(term, meaning, tl = 'ar', n = 3) {
  if (await blockedNow()) return [];
  const sn = await senses(term, tl).catch(() => null);
  if (!sn) return [];
  const p = POS_MAP[String(meaning?.pos || '').toLowerCase()] || String(meaning?.pos || '').toLowerCase();
  const text = new Set(toks(meaning?.def_en).concat((meaning?.synonyms || []).flatMap(toks)));
  const list = (sn.pos[p] || []).slice()
    .sort((a, b) => (b.score - a.score) || (Number(b.rev[0] === term.toLowerCase()) - Number(a.rev[0] === term.toLowerCase())) || (a.gloss < b.gloss ? -1 : a.gloss > b.gloss ? 1 : 0));
  const seen = new Set(); const out = [];
  for (const x of list) { if (seen.has(x.gloss)) continue; seen.add(x.gloss); out.push({ g: x.gloss, rev: (x.rev || []).slice(0, 3), m: x.rev.filter((r) => r !== term.toLowerCase() && text.has(r)).length }); if (out.length >= n) break; }
  return out;
}
export async function glossesFor(term, meanings, tl = 'ar') {
  const picks = await glossPick(term, meanings, tl);
  return picks ? picks.map((x) => x.gloss) : null;
}
export const arabicForMeanings = (term, meanings) => glossesFor(term, meanings, 'ar');
export const arabicGlossPicks = (term, meanings) => glossPick(term, meanings, 'ar');

/* ---- German word -> Arabic, for words outside the offline pack. User-tapped only (force), cached, never silent. ---- */
export async function deWordToArabic(term, opts = {}) {
  term = String(term || '').trim(); if (!term) return '';
  if (await blockedNow(opts.force)) return '';
  const key = 'de3:' + term.toLowerCase(); const cached = await kvGet(key); if (cached) return cached;
  if (!isOnline()) return '';
  let out = ''; try { out = await mmToArabic(term, 'de|ar'); } catch { out = ''; }
  if (out && /[\u0600-\u06FF]/.test(out)) { await kvSet(key, out); return out; }
  return '';
}
/* ---- English -> any target language, sentence level (used for definitions in a German/French UI). ---- */
export async function translateToLang(text, tl = 'ar') {
  if (await blockedNow()) { noteBlocked('translate'); return ''; }
  text = String(text || '').trim(); if (!text || !tl || tl === 'ar') return translateToArabic(text);
  const key = 'tr3:en|' + tl + ':' + text.toLowerCase(); const cached = await kvGet(key); if (cached) return cached;
  if (!isOnline()) return '';
  let out = '';
  try { out = await googleToArabic(text, tl); } catch { out = ''; }
  if (!out) { try { out = await mmToArabic(text, 'en|' + tl); } catch { out = ''; } }
  if (out) {
    const norm = (x) => String(x).toLowerCase().replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(Boolean);
    const a = norm(out), b2 = norm(text);
    if (!a.length || (b2.length && a.filter((w) => b2.includes(w)).length / b2.length > 0.8)) out = ''; // رجعت زي ما هي = مش ترجمة
    if (b2.length >= 5 && a.length <= 2) out = ''; // مقتطف قصير من ذاكرة المزوّد (sleeve ← Muffe) مش ترجمة للجملة
  }
  if (out) await kvSet(key, out);
  return out;
}

/* ---- Arabic -> English. Providers return candidate English words; the app merges and ranks them. ---- */
import { OfflineError, NotFoundError } from './network.js';
export const isArabic = (s) => /[\u0600-\u06FF]/.test(String(s || ''));
const stripTashkeel = (s) => String(s || '').replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآ]/g, 'ا').trim();
function cleanGloss(g) {
  g = String(g || '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase().replace(/^(to|a|an|the)\s+/, '');
  if (/\b(ejaculat|semen|sperm|penis|vagina|sex|nude|vulgar|slang)/.test(g)) return '';
  return /^[a-z][a-z' -]{1,27}$/.test(g) && g.split(' ').length <= 3 ? g : '';
}
const arProviders = {
  wiktionary: { name: 'Wiktionary', async candidates(text) {
    const j = await fetchJson('https://en.wiktionary.org/api/rest_v1/page/definition/' + encodeURIComponent(stripTashkeel(text)), { timeout: 5000 });
    const out = [];
    for (const d of j.ar || []) {
      if (/proper/i.test(d.partOfSpeech)) continue;
      for (const def of d.definitions || []) {
        let t = String(def.definition || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').trim();
        if (/^(plural|singulative|verbal noun|masculine|feminine|dual|alternative|[a-z ]*form|[a-z ]*of )\b/i.test(t)) { const m = t.match(/:\s*([^:]+)$/); if (!m) continue; t = m[1]; }
        for (const part of t.split(/[;,\n]/)) { const c = cleanGloss(part); if (c) out.push(c); }
      }
    }
    return out.slice(0, 8);
  } },
  myMemory: { name: 'MyMemory', async candidates(text) {
    if (mmPaused()) return [];
    let j; try { j = await fetchJson('https://api.mymemory.translated.net/get?langpair=ar%7Cen&q=' + encodeURIComponent(text.slice(0, 200)), { timeout: 5000 }); } catch (e) { if (e?.status === 429) pauseMM(); throw e; }
    const out = [j?.responseData?.translatedText, ...(j?.matches || []).filter((m) => +m.quality >= 50 && !/^-/.test(m.translation)).map((m) => m.translation)];
    return out.map(cleanGloss).filter(Boolean).slice(0, 8);
  }, needsCheck: true },
};
arProviders.google = { name: 'Google', async candidates(text) {
  const j = await fetchJson('https://translate.googleapis.com/translate_a/single?client=gtx&sl=ar&tl=en&dt=t&dt=at&dt=bd&q=' + encodeURIComponent(text.slice(0, 200)), { timeout: 9000 });
  const out = [(j?.[0] || []).map((x) => x?.[0] || '').join('').trim()];
  for (const a of j?.[5]?.[0]?.[2] || []) out.push(a?.[0]); // alternative translations
  for (const g of j?.[1] || []) for (const t of g?.[1] || []) out.push(t); // dictionary entries by part of speech
  return [...new Set(out.map(cleanGloss).filter(Boolean))].slice(0, 8);
} };
export function registerArabicProvider(id, p) { arProviders[id] = p; }
const freqCache = new Map();
async function wordFreq(w) { // occurrences per million words (Datamuse); null if unknown
  if (w.includes(' ')) return null; if (freqCache.has(w)) return freqCache.get(w);
  let f = null; try { const j = await fetchJson('https://api.datamuse.com/words?max=1&md=f&sp=' + encodeURIComponent(w), { timeout: 3000 }); if (j[0]?.word === w) { const t = (j[0].tags || []).find((x) => x.startsWith('f:')); f = t ? parseFloat(t.slice(2)) : 0; } } catch { /* no bonus */ }
  freqCache.set(w, f); return f;
}
async function isRealWord(w) { if (w.includes(' ')) return true; try { const j = await fetchJson('https://api.datamuse.com/words?max=1&sp=' + encodeURIComponent(w), { timeout: 3000 }); return j[0]?.word === w; } catch { return true; } }

// -> { arabic, words: [english candidates, best first] }. Throws OfflineError / NotFoundError with a clear message.
export async function translateToEnglish(arabicText, opts = {}) {
  if (await blockedNow(opts.force)) return { arabic: String(arabicText || ''), words: [] };
  if (opts.force) return withForce(true, () => translateToEnglishRun(arabicText, opts));
  return translateToEnglishRun(arabicText, opts);
}
async function translateToEnglishRun(arabicText, opts = {}) {
  const text = String(arabicText || '').replace(/\s+/g, ' ').trim(); const key = 'ar2en:' + text;
  const cached = await kvGet(key); if (cached?.length) return { arabic: text, words: cached };
  if (!isOnline()) throw new OfflineError('Arabic search needs an internet connection to find the English word. Type the English word, or open a word you saved earlier.');
  const results = await Promise.all(Object.entries(arProviders).map(async ([id, p]) => {
    try { let c; try { c = await p.candidates(text); } catch (e) { if (e?.status === 404) c = []; else throw e; } if (p.needsCheck) { const ok = await Promise.all(c.map(isRealWord)); c = c.filter((_, i) => ok[i]); } return [id, c]; } catch { return [id, null]; }
  }));
  if (results.every(([, c]) => c === null)) throw new Error('The Arabic lookup is not available right now. Try again in a moment, or type the English word instead.');
  const lists = results.map(([, c]) => c || []); const score = new Map();
  lists.forEach((l, li) => l.forEach((w, i) => score.set(w, (score.get(w) || 0) + (10 - i) + (li === 0 ? 3 : 0))));
  await Promise.all([...score.keys()].map(async (w) => { const f = await wordFreq(w); if (f !== null) score.set(w, score.get(w) + 4 * Math.log10(f + 0.1) + 4); }));
  const words = [...score.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => w).slice(0, 6);
  if (!words.length && !opts.__noStem) {
    // fallback عربي بسيط: نشيل السوابق واللواحق الشائعة ونجرّب الجذر (ذهبت → ذهب، الكتاب → كتاب).
    const roots = arabicRoots(text);
    for (const root of roots) {
      try {
        const r = await translateToEnglish(root, { ...opts, force: true, __noStem: true });
        const w = (r && r.words) || [];
        if (w.length) { await kvSet(key, w); return { arabic: text, words: w, approx: root, approxOf: root }; }
      } catch { /* جرّب الجذر اللي بعده */ }
    }
    throw new NotFoundError('Could not find an English word for “' + text + '”. Check the spelling or try the base form of the word.');
  }
  await kvSet(key, words); return { arabic: text, words };
}

// سوابق ولواحق عربي شائعة: بنشيلها ونجرّب الجذر. مش صرف كامل، بس بيغطي الحالات اللي بتقع كتير.
const AR_PREFIX = ['وال', 'بال', 'كال', 'فال', 'لل', 'ال', 'و', 'ف', 'ب', 'ك', 'ل', 'ات'];
const AR_SUFFIX = ['ها', 'هما', 'كما', 'هم', 'هن', 'كم', 'نا', 'ني', 'ون', 'ين', 'ات', 'ان', 'وا', 'ت', 'ه', 'ي'];
export function arabicRoots(text) {
  const out = [];
  for (const raw of String(text || '').split(/\s+/)) {
    const w = raw.replace(/[^\u0600-\u06FF]/g, '');
    if (w.length < 3) continue;
    const bases = new Set([w]);
    for (const pre of AR_PREFIX) if (w.startsWith(pre) && w.length - pre.length >= 3) bases.add(w.slice(pre.length));
    for (const b of [...bases]) for (const suf of AR_SUFFIX) if (b.endsWith(suf) && b.length - suf.length >= 3) bases.add(b.slice(0, -suf.length));
    for (const b of bases) if (b !== w && b.length >= 3 && !out.includes(b)) out.push(b);
  }
  return out.slice(0, 4);
}
