// ترجمة الكلمة الألمانية بالمسار المحوري: ألماني → إنجليزي (جوجل) → عربي (جوجل).
// ليه مش de|ar مباشرة؟ لأن MyMemory في الاتجاه ده بيرجّع كلام غلط (اتأكدنا قبل كده)، وجوجل المباشر de→ar
// بيطلع معنى الجملة مش الكلمة. المحور بيدي كلمة إنجليزي واضحة، وبعدها ترجمتها العربي.
// كل نتيجة بتتخزن على الجهاز، فالكلمة اللي اتفتحت مرة تبقى شغالة أوفلاين بعد كده.
import { fetchJson } from './config.js';
import { kvGet, kvSet } from '../js/store.js';
import { isOnline } from './network.js';

const CK = 'dePivotCache';
let cache = null;
async function load() { if (cache) return cache; try { cache = (await kvGet(CK)) || {}; } catch { cache = {}; } return cache; }
async function persist() { try { await kvSet(CK, cache); } catch { /* الكاش مش حرج */ } }

// نداء ترجمة واحد عبر البروكسي (k=gt بيسمح بـ de/en/ar/fr).
async function gt(text, sl, tl, timeout = 8000) {
  const q = String(text || '').trim().slice(0, 120);
  if (!q) return '';
  const url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=' + sl + '&tl=' + tl + '&dt=t&q=' + encodeURIComponent(q);
  const j = await fetchJson(url, { timeout });
  const seg = Array.isArray(j) ? j[0] : null;
  if (!Array.isArray(seg)) return '';
  return seg.map((x) => (Array.isArray(x) ? x[0] || '' : '')).join('').trim();
}

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();

// بيرجّع { en, ar, src:'pivot'|'cache' } أو null.
export async function deLookup(word) {
  const w = clean(word).toLowerCase();
  if (!w) return null;
  const c = await load();
  if (c[w] && (c[w].ar || c[w].en)) return { ...c[w], src: 'cache' };
  if (!isOnline()) return null;
  let en = '';
  try { en = clean(await gt(w, 'de', 'en')); } catch { en = ''; }
  let ar = '';
  if (en) { try { ar = clean(await gt(en, 'en', 'ar')); } catch { ar = ''; } }
  if (!ar) { try { ar = clean(await gt(w, 'de', 'ar')); } catch { ar = ''; } } // احتياطي: مباشر
  if (!ar && !en) return null;
  c[w] = { en, ar, at: Date.now() };
  persist();
  return { en, ar, src: 'pivot' };
}

export const dePivotCacheSize = async () => Object.keys(await load()).length;
