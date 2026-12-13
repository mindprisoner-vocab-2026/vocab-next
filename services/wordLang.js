// لغة الكلمة نفسها للنطق: المخزّنة مع الكلمة الأول، وبعدين مطابقة القاموس للكلمات القديمة.
// القاعدة: في القاموس الألماني (core-de + big-de) بس → de، في core-fr بس → fr، في الاتنين → en (مش هنخمّن)، غير كده en.
// big-de لازم تتحسب: كلمات كتير من عالم الألماني موجودة فيها بس، وكانت بتتوسم إنجليزي.
import { getWL, setWL, isManualWL, allWL, markManualWL } from '../js/wlang.js';

let deSet = null, frSet = null, deP = null, frP = null;
async function packAt(path) {
  try {
    const r = await fetch(path, { cache: 'force-cache' });
    if (!r || !r.ok) return new Set();
    const d = await r.json(); const s = new Set();
    for (const e of (d && d.words) || []) { const w = Array.isArray(e) ? e[0] : (e && (e.w || e.word)); if (w) s.add(String(w).toLowerCase()); }
    return s;
  } catch { return new Set(); }
}
const pack = (id) => packAt('data/packs/core-' + id + '.json');
// القاموس الألماني الكبير: بيتحمّل بس لو الكلمة مش في core-de (يعني الحالة اللي كانت بتتوسم غلط).
let bigDeSet = null, bigDeP = null;
async function bigDeHas(k) {
  if (!bigDeSet) { bigDeP = bigDeP || packAt('data/packs/big-de.json'); bigDeSet = await bigDeP; }
  return bigDeSet.has(k);
}
const setOf = async (id) => {
  if (id === 'de') { deP = deP || pack('de'); deSet = deSet || await deP; return deSet; }
  frP = frP || pack('fr'); frSet = frSet || await frP; return frSet;
};

// عالم التطبيق الحالي: بنقراه بشكل مؤجل عشان مايحصلش استيراد دائري مع store.
async function worldNow() { try { const { getSettings, worldSettings } = await import('../js/store.js'); return worldSettings(await getSettings()).world || 'ar'; } catch { return 'ar'; } }

export async function detectLang(term) {
  const w = String(term || '').trim(); if (!w) return 'en';
  if (/[\u0600-\u06FF]/.test(w)) return 'ar';
  const k = w.toLowerCase();
  const world = await worldNow();
  const inDe = await (await setOf('de')).has(k);
  const inFr = await (await setOf('fr')).has(k);
  // دليل الإنجليزي = أول ٢٠٠٠ كلمة إنجليزي (اللي المتعلّم بيستعملها فعلاً)، مش باك الـ٢٠ ألف،
  // لأن باك الـ٢٠ ألف فيه كلمات أجنبية قليلة التكرار زي bonjour.
  // دليل الإنجليزي: الكلمة في أول ٢٠٠٠ كلمة إنجليزي، أو تكرارها في باك الـ٢٠ ألف عالي (٤٠٠٠+).
  // bonjour تكرارها ٢٥٧٤ فالفرنساوي بياخدها، وchat وimage وrelation تكرارهم عالي فبيفضلوا إنجليزي.
  const inEn = (await enCore()).has(k) || ((await enFreq()).get(k) || 0) >= 4000;
  // الألماني = core-de أو big-de. big-de بتتسأل بس لما الكلمة مش في core-de.
  const inBigDe = inDe ? false : await bigDeHas(k);
  const inDeAny = inDe || inBigDe;
  // قاموس العالم الأول: لو الكلمة في قاموس عالمك، هي بتاعته.
  if (world === 'de' && inDeAny) return 'de';
  if (world === 'fr' && inFr) return 'fr';
  if (inEn) return 'en';
  // مش إنجليزي شائع؟ يبقى قاموس اللغة هو اللي بيحددها: bonjour و maison فرنساوي، haus و wasser ألماني.
  if (inDeAny && inFr) return 'en';
  if (inFr) return 'fr';
  if (inDeAny) return 'de';
  return 'en';
}

// مسحة تصليح: القيم المخزّنة الغلط من الباج القديم بترجع إنجليزي.
// الباج كان بيحسب أي كلمة في core-fr إنها فرنساوي؛ فبنتعامل بس مع الكلمات اللي هي أصلًا
// كلمات إنجليزي شائعة (في باك الإنجليزي). كلمة زي haus أو maison (ألماني/فرنساوي حقيقي)
// بتفضل زي ما هي، وأي لغة المستخدم اختارها بإيده من الپيل عمرها ما بتتلمس.
let freqMap = null;
async function enFreq() {
  if (freqMap) return freqMap;
  try {
    const r = await fetch('data/packs/big-20k.json', { cache: 'force-cache' });
    const d = await r.json(); const arr = (d && d.words) || []; const m2 = new Map();
    for (const e of arr) {
      const w = Array.isArray(e) ? e[0] : (e && (e.w || e.word));
      const f = Array.isArray(e) ? e[1] : (e && e.f) || 0;
      if (w) m2.set(String(w).toLowerCase(), Number(f) || 0);
    }
    freqMap = m2;
  } catch { freqMap = new Map(); }
  return freqMap;
}

let enSet = null;
async function enCore() {
  if (enSet) return enSet;
  try {
    const r = await fetch('data/packs/core-2000.json', { cache: 'force-cache' });
    const d = await r.json(); const arr = (d && d.words) || []; const s = new Set();
    for (const e of arr) { const w = Array.isArray(e) ? e[0] : (e && (e.w || e.word)); if (w) s.add(String(w).toLowerCase()); }
    enSet = s;
  } catch { enSet = new Set(); }
  return enSet;
}

export async function repairLangs() {
  const en = await enFreq();
  if (!en.size) return 0; // لو الباك مش متاح، ما نلمسش حاجة بدل ما نمسح اختيارات صح
  let n = 0;
  // أي قيمة مخزّنة مش اختيار يدوي بتتراجع من القاموس، فالقيمة الافتراضية اللي اتخدت من العالم وقت الإضافة بتتصحح.
  for (const [k, v] of Object.entries(allWL())) {
    if (isManualWL(k)) continue;
    const l = await detectLang(k);
    if (l !== v) { setWL(k, l); n++; }
  }
  return n;
}

// لغة الكلمة: المخزّنة، وإلا نطابق ونخزّن (ترحيل مرة واحدة للكلمات القديمة).
export async function langOf(term) {
  const w = String(term || '').trim(); if (!w) return 'en';
  const known = getWL(w);
  // الاختيار اليدوي بس هو اللي بيثبت؛ أي قيمة تانية القاموس بيصحّحها.
  if (known && isManualWL(w)) return known;
  const l = await detectLang(w);
  if (l !== known) setWL(w, l);
  return l;
}

export const accentOf = (lang) => (lang === 'de' ? 'de-DE' : lang === 'fr' ? 'fr-FR' : lang === 'ar' ? 'ar-EG' : 'en-US');

// ترحيل قايمات المستخدم القديمة مرة واحدة.
// بيتخطّى لو المستخدم مش مختار ينزّل أي قاموس: الترحيل بينزّل باك الـ٢٠ ألف (٣٣٠ كيلو) في الخلفية،
// ومن غير القواميس بيسجّل لغة غلط للكلمات. الكلمات بتتوسم وقت الاستخدام بدل كده.
export async function migrateLangs() {
  try {
    const { wantsItem } = await import('./offlinePrefs.js');
    if (!(wantsItem('pack2000') || wantsItem('bigpack') || wantsItem('de'))) return;
  } catch { /* لو الإعدادات مش متاحة نكمل زي الأول */ }
  try { await repairLangs(); } catch { /* ignore */ }
  try {
    const { getLists } = await import('../js/store.js');
    const lists = await getLists();
    for (const l of lists || []) for (const t of l.terms || []) if (!getWL(t)) setWL(t, await detectLang(t));
  } catch { /* ignore */ }
}
