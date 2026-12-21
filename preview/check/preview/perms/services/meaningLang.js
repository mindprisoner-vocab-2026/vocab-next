// لغة المعاني: تتبع لغة الواجهة (الافتراضي) أو «عربي دائمًا» لو المستخدم اختار كده.
// العربي هو الاحتياطي في كل الحالات: لو الترجمة مش موجودة أو فشلت، بيظهر المعنى العربي زي ما هو.
// ومفيش كتابة فوق العربي المحفوظ: كل لغة ليها مكانها (bundle) وبتتحفظ لوحدها.
import { getLang, LANGS } from '../js/i18n.js';
import { kvGet, kvSet, getSettings } from '../js/store.js';
import { glossesFor, translateToLang } from './translationService.js';
import { isOnline } from './network.js';

export const langName = (id) => (LANGS.find((l) => l.id === id) || {}).name || id;
const sig = (list) => { let h = 0; for (const m of list) { const t = String((m && m.def_en) || ''); for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; } return (h >>> 0).toString(36); };
// المفتاح بيشيل توقيع التعريفات: نفس الكلمة بمعنيين مختلفين (light فعل / light صفة) مكانتش بتاخد كاش واحد.
const ck = (lang, term, list) => 'mn:v2:' + lang + ':' + String(term || '').toLowerCase().trim() + ':' + sig(list || []);

// اللغة اللي المفروض تظهر بيها المعاني دلوقتي. 'ar' = العربي زي ما هو.
export async function meaningTarget() {
  try { const s = await getSettings(); if (s && worldSettings(s).meaningLang === 'ar') return 'ar'; } catch { /* settings مش متاحة: نمشي بلغة الواجهة */ }
  return getLang();
}

// bundle = { s: [gloss لكل معنى], d: [تعريف مترجم لكل معنى] }. null = استخدم العربي زي ما هو.
export async function meaningBundle(term, meanings, lang) {
  if (!lang || lang === 'ar') return null;
  const list = Array.isArray(meanings) ? meanings : [];
  if (!list.length) return null;
  // الهدف إنجليزي والمصدر إنجليزي: مفيش ترجمة تتعمل، وممنوع نكرر التعريف الإنجليزي في بلوك «ترجمة التعريف».
  if (lang === 'en') return { s: list.map(() => ''), d: list.map(() => '') };
  const key = ck(lang, term, list);
  const hit = await kvGet(key).catch(() => null);
  if (hit && Array.isArray(hit.s) && hit.s.length === list.length) return hit;
  if (!isOnline()) return null;
  let shorts = null;
  try { shorts = await glossesFor(term, list, lang); } catch { shorts = null; }
  // التعريفات على التوازي: كل معنى كان نداء ترجمة لوحده بالترتيب، فكلمة بمعنيين بتستنى ضعف الوقت.
  const defs = await Promise.all(list.map(async (m) => {
    if (!m || !m.def_en) return '';
    try { return (await translateToLang(m.def_en, lang)) || ''; } catch { return ''; }
  }));
  // مفيش معنى قصير (قوائم المعاني مش متاحة للغة دي): التعريف المترجم بياخد السطر الكبير —
  // معنى صح وطويل أفضل من كلمة واحدة بمعنى غلط.
  const short = (shorts && shorts.length === list.length ? shorts : list.map(() => '')).map((x) => x || '');
  const bundle = { s: short.map((x, i) => x || defs[i] || ''), d: defs };
  const any = bundle.s.some(Boolean) || bundle.d.some(Boolean);
  if (!any) return null; // فشل كامل: العربي أحسن من صندوق فاضي
  await kvSet(key, bundle).catch(() => {});
  return bundle;
}

// المعنى القصير اللي يتحط في مكان العربي: لغة الواجهة، وإلا العربي. مفيش فراغ.
export const glossAt = (bundle, m, idx) => (bundle && bundle.s ? bundle.s[idx] : '') || (m && m.short_ar) || '';
export const defAt = (bundle, m, idx) => (bundle && bundle.d ? bundle.d[idx] : '') || (m && m.def_ar) || '';
export const isArabicText = (x) => /[\u0600-\u06FF]/.test(String(x || ''));
