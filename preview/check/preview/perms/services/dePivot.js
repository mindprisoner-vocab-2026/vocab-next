// ترجمة الكلمة الألمانية بالمسار المحوري: ألماني → إنجليزي (جوجل) → عربي (جوجل).
// ليه مش de|ar مباشرة؟ لأن MyMemory في الاتجاه ده بيرجّع كلام غلط (اتأكدنا قبل كده)، وجوجل المباشر de→ar
// بيطلع معنى الجملة مش الكلمة. المحور بيدي كلمة إنجليزي واضحة، وبعدها ترجمتها العربي.
// كل نتيجة بتتخزن على الجهاز، فالكلمة اللي اتفتحت مرة تبقى شغالة أوفلاين بعد كده.
import { fetchJson } from './config.js';
import { kvGet, kvSet } from '../js/store.js';
import { isOnline } from './network.js';

const CK = 'dePivotCache2'; // نسخة جديدة: المسار المباشر بدل المحوري، فالكاش القديم ما يغطيش النتيجة
let cache = null;
async function load() { if (cache) return cache; try { cache = (await kvGet(CK)) || {}; } catch { cache = {}; } return cache; }
async function persist() { try { await kvSet(CK, cache); } catch { /* الكاش مش حرج */ } }

// نداء ترجمة واحد عبر البروكسي (k=gt بيسمح بـ de/en/ar/fr).
// dt=bd بيجيب كمان معاني القاموس، فبنعرض أكتر من معنى بدل ما نختار واحد غلط
// (iron لوحدها بترجّع «حديد»؛ القاموس فيه «حديد · مكواة»).
async function gt(text, sl, tl, timeout = 8000) {
  const q = String(text || '').trim().slice(0, 120);
  if (!q) return { main: '', alts: [] };
  const url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=' + sl + '&tl=' + tl + '&dt=t&dt=bd&q=' + encodeURIComponent(q);
  const j = await fetchJson(url, { timeout });
  const seg = Array.isArray(j) ? j[0] : null;
  const main = Array.isArray(seg) ? seg.map((x) => (Array.isArray(x) ? x[0] || '' : '')).join('').trim() : '';
  const alts = [];
  const bd = Array.isArray(j) ? j[1] : null;
  if (Array.isArray(bd)) {
    for (const grp of bd) {
      const terms = grp && Array.isArray(grp[1]) ? grp[1] : null;
      if (!terms) continue;
      for (const t of terms) {
        const s = clean(t);
        if (!s || s.length > 24 || s === main) continue;
        if (!alts.includes(s)) alts.push(s);
        if (alts.length >= 1) break; // معنى واحد زيادة بس: التالت بيبقى ضوضاء
      }
      break; // أول نوع كلمة بس (اسم/فعل) — مش بنخلط الأنواع
    }
  }
  return { main, alts };
}

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();

// بيرجّع { en, ar, src:'pivot'|'cache' } أو null.
export async function deLookup(word) {
  const w = clean(word).toLowerCase();
  if (!w) return null;
  const c = await load();
  if (c[w] && (c[w].ar || c[w].en)) return { ...c[w], src: 'cache' };
  if (!isOnline()) return null;
  let en = ''; let ar = '';
  // المباشر الأول: جوجل بيدعم de→ar، والمسار المحوري (de→en→ar) بيفقد معنى الكلمة.
  try { const r0 = await gt(w, 'de', 'ar'); ar = [r0.main, ...r0.alts].filter(Boolean).join(' · '); } catch { ar = ''; }
  if (!ar) { // احتياطي: المحور
    try { const r1 = await gt(w, 'de', 'en'); en = r1.main; } catch { en = ''; }
    if (en) {
      try { const r2 = await gt(en, 'en', 'ar'); ar = [r2.main, ...r2.alts].filter(Boolean).join(' · '); } catch { ar = ''; }
    }
  }
  if (!ar && !en) return null;
  c[w] = { en, ar, at: Date.now() };
  persist();
  return { en, ar, src: 'pivot' };
}

// ترجمة جملة ألمانية كاملة للعربي — بتحل المركبات والتصريفات اللي الكلمة لوحدها بتغلط فيها.
export async function deSentenceToAr(text) {
  const s = clean(text);
  if (!s) return '';
  const key = 's:' + s.slice(0, 160);
  const c = await load();
  if (c[key] && c[key].ar) return c[key].ar;
  if (!isOnline()) return '';
  let ar = '';
  try { const r = await gt(s, 'de', 'ar'); ar = r.main; } catch { ar = ''; }
  if (!ar) return '';
  c[key] = { ar, at: Date.now() };
  persist();
  return ar;
}

export const dePivotCacheSize = async () => Object.keys(await load()).length;

// نفس المسار للفرنساوي: fr→ar مباشرة، وبعدها fr→en→ar احتياطي. كاش مستقل.
const CK_FR = 'frPivotCache1';
let cacheFr = null;
async function loadFr() { if (cacheFr) return cacheFr; try { cacheFr = (await kvGet(CK_FR)) || {}; } catch { cacheFr = {}; } return cacheFr; }
async function persistFr() { try { await kvSet(CK_FR, cacheFr); } catch { /* الكاش مش حرج */ } }
export async function frLookup(word) {
  const w = clean(word).toLowerCase();
  if (!w) return null;
  const c = await loadFr();
  if (c[w] && (c[w].ar || c[w].en)) return { ...c[w], src: 'cache' };
  if (!isOnline()) return null;
  let en = ''; let ar = '';
  try { const r0 = await gt(w, 'fr', 'ar'); ar = [r0.main, ...r0.alts].filter(Boolean).join(' · '); } catch { ar = ''; }
  if (!ar) {
    try { const r1 = await gt(w, 'fr', 'en'); en = r1.main; } catch { en = ''; }
    if (en) { try { const r2 = await gt(en, 'en', 'ar'); ar = [r2.main, ...r2.alts].filter(Boolean).join(' · '); } catch { ar = ''; } }
  }
  if (!ar && !en) return null;
  c[w] = { en, ar, at: Date.now() };
  persistFr();
  return { en, ar, src: 'pivot' };
}
