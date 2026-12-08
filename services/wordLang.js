// لغة الكلمة نفسها للنطق: المخزّنة مع الكلمة الأول، وبعدين مطابقة القاموس للكلمات القديمة.
// القاعدة: في core-de بس → de، في core-fr بس → fr، في الاتنين → en (مش هنخمّن)، غير كده en.
import { getWL, setWL } from '../js/wlang.js';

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

export async function detectLang(term) {
  const w = String(term || '').trim(); if (!w) return 'en';
  if (/[\u0600-\u06FF]/.test(w)) return 'ar';
  const k = w.toLowerCase();
  const [inDe, inFr] = [await (await setOf('de')).has(k), await (await setOf('fr')).has(k)];
  if (inDe && !inFr) return 'de';
  if (inFr && !inDe) return 'fr';
  return 'en';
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
  try {
    const { getLists } = await import('../js/store.js');
    const lists = await getLists();
    for (const l of lists || []) for (const t of l.terms || []) if (!getWL(t)) setWL(t, await detectLang(t));
  } catch { /* ignore */ }
}
