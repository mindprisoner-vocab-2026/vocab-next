// تعريف ومثالين بلغة العالم (ألماني/فرنسي) من Wiktionary عبر البروكسي — CC BY-SA.
// بيتحمّل عند فتح الكلمة بس، وبيتخزن على الجهاز، فالحزمة الأساسية ما بتكبرش.
import { kUrl } from './proxy.js';
import { kvGet, kvSet } from '../js/store.js';
import { isOnline } from './network.js';

const KEY = (lang) => 'wdef1:' + lang;
let mem = null;
async function load(lang) {
  if (mem && mem.lang === lang) return mem.map;
  try { const m = await kvGet(KEY(lang)); mem = { lang, map: m || {} }; } catch { mem = { lang, map: {} }; }
  return mem.map;
}
async function persist(lang) { try { await kvSet(KEY(lang), mem.map); } catch { /* الكاش مش حرج */ } }

// بيرجّع { defs:[..], exs:[..] } أو null.
export async function worldDefs(term, lang) {
  const w = String(term || '').trim().toLowerCase();
  if (!w || (lang !== 'de' && lang !== 'fr')) return null;
  const map = await load(lang);
  if (map[w]) return map[w];
  if (!isOnline()) return null;
  try {
    const r = await fetch(kUrl('wdef', { l: lang, q: w }));
    if (!r || !r.ok) return null;
    const d = await r.json();
    const out = { defs: (d.defs || []).slice(0, 2), exs: (d.exs || []).slice(0, 2) };
    if (!out.defs.length) return null;
    map[w] = out; persist(lang);
    return out;
  } catch { return null; }
}
export const worldDefsCacheSize = async (lang) => Object.keys(await load(lang)).length;
