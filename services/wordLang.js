// لغة الكلمة نفسها للنطق: المخزّنة مع الكلمة الأول، وبعدين مطابقة القاموس للكلمات القديمة.
// القاعدة: في core-de بس → de، في core-fr بس → fr، في الاتنين → en (مش هنخمّن)، غير كده en.
import { getWL, setWL, isManualWL, allWL, markManualWL } from '../js/wlang.js';

let deSet = null, frSet = null, deP = null, frP = null;
async function pack(id) {
  try {
    const r = await fetch('data/packs/core-' + id + '.json', { cache: 'force-cache' });
    if (!r || !r.ok) return new Set();
    const d = await r.json(); const s = new Set();
    for (const e of (d && d.words) || []) if (e && e.w) s.add(String(e.w).toLowerCase());
    return s;
  } catch { return new Set(); }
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
  // مش بنخمّن ألماني/فرنساوي غير في عالمهم: أي كلمة في العالم الإنجليزي أو العربي = إنجليزي،
  // إلا لو المستخدم غيّرها بنفسه من الپيل. (كان أي كلمة في core-fr بتطلع فرنساوي، زي pain و table.)
  const world = await worldNow();
  if (world !== 'de' && world !== 'fr') return 'en';
  const k = w.toLowerCase();
  const inDe = await (await setOf('de')).has(k);
  const inFr = await (await setOf('fr')).has(k);
  if (world === 'de' && inDe) return 'de';
  if (world === 'fr' && inFr) return 'fr';
  return 'en';
}

// مسحة تصليح: القيم المخزّنة الغلط (de/fr في عالم مش ألماني/فرنساوي) بترجع إنجليزي،
// إلا اللي المستخدم اختاره بنفسه من الپيل.
export async function repairLangs() {
  const world = await worldNow();
  if (world === 'de' || world === 'fr') return 0;
  let n = 0;
  for (const [k, v] of Object.entries(allWL())) {
    if ((v === 'de' || v === 'fr') && !isManualWL(k)) { setWL(k, 'en'); n++; }
  }
  return n;
}

// لغة الكلمة: المخزّنة، وإلا نطابق ونخزّن (ترحيل مرة واحدة للكلمات القديمة).
export async function langOf(term) {
  const w = String(term || '').trim(); if (!w) return 'en';
  const known = getWL(w); if (known) return known;
  const l = await detectLang(w); setWL(w, l); return l;
}

export const accentOf = (lang) => (lang === 'de' ? 'de-DE' : lang === 'fr' ? 'fr-FR' : lang === 'ar' ? 'ar-EG' : 'en-US');

// ترحيل قايمات المستخدم القديمة مرة واحدة.
export async function migrateLangs() {
  try { await repairLangs(); } catch { /* ignore */ }
  try {
    const { getLists } = await import('../js/store.js');
    const lists = await getLists();
    for (const l of lists || []) for (const t of l.terms || []) if (!getWL(t)) setWL(t, await detectLang(t));
  } catch { /* ignore */ }
}
