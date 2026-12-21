// معاني الكلمات اللي اتضافت من نص: كلمة من غير معنى عمرها ما هتتسأل في التمرين،
// فبنجيب لها معناها العربي في الخلفية. القواعد:
//  • وضع توفير البيانات شغال والجهاز مش على واي فاي → مفيش طلبات (تستنى لحد ما الكلمة تتفتح).
//  • سقف ٢٠ كلمة في المرة، بالتتابع، وكل طلب لوحده — مفيش دفعة كبيرة ولا تعليق للواجهة.
//  • الكلمة اللي فشلت بتتسيب زي ما هي، ومحاولة تانية بتحصل في فتحة التطبيق اللي بعدها.
import { getWord, saveWord } from '../js/store.js';
import { isOnline } from './network.js';
import { isBlocked } from './dataSaver.js';
import { langOf } from './wordLang.js';
import { lookupWord, entryFromTranslation } from './dictionaryService.js';
import { deLookup, frLookup } from './dePivot.js';
import { realDef, NO_DEF } from '../js/quizSenses.js';
import { classifyTerm } from './phraseClassifier.js';

const CAP = 20;
const GAP_MS = 350; // فاصل صغير بين الطلبات
const SEEN_KEY = 'kalima-meaning-sweep'; // مرة واحدة في فتحة التطبيق

const arOf = (e) => (e && Array.isArray(e.meanings) ? e.meanings.map((m) => String(m.short_ar || '').trim()).filter(Boolean)[0] || '' : '');
const hasMeaning = (e) => !!(e && Array.isArray(e.meanings) && e.meanings.some((m) => realDef(m) || String(m.short_ar || '').trim()));

// وضع التوفير + مش واي فاي = مفيش طلبات. (navigator.connection مش موجود في كل المتصفحات،
// ولو مش عارفين نوع الشبكة بنعتبرها مش واي فاي — الأمان أهم من السرعة هنا.)
export function canFetchNow() {
  if (!isOnline()) return false;
  if (!isBlocked('translate')) return true;
  const c = (typeof navigator !== 'undefined' && navigator.connection) || {};
  return c.type === 'wifi';
}

let running = false;

// بنكتب المعنى في الإدخال الموجود نفسه. entryFromTranslation بترجّع الكاش لو الكلمة لها إدخال
// (ولو الإدخال ده فاضي من المعاني)، فكان الجلب بينجح والكلمة تفضل من غير معنى.
export async function saveMeaning(term, ar, en) {
  const cur = await getWord(term).catch(() => null);
  const entry = cur
    ? { ...cur, meanings: (cur.meanings || []).map((m) => ({ ...m })) }
    : { term, type: classifyTerm(term), phonetic: '', audio: { us: '', uk: '' }, source: 'translation', arV: 2, exV: 2, cachedAt: Date.now(), meanings: [] };
  if (!entry.meanings.length) entry.meanings = [{ pos: '', def_en: en || NO_DEF, short_ar: ar, arSrc: ar ? 'mt' : '', def_ar: '', examples: [], synonyms: [], common: true }];
  else {
    const m = entry.meanings[0];
    if (ar && !String(m.short_ar || '').trim()) { m.short_ar = ar; if (!m.arSrc) m.arSrc = 'mt'; }
    if (en && !String(m.def_en || '').trim()) m.def_en = en;
  }
  entry.cachedAt = Date.now();
  await saveWord(entry);
}

// بيرجّع عدد الكلمات اللي اتجاب لها معنى.
export async function fillMeanings(terms, { cap = CAP } = {}) {
  if (running) return 0;
  const list = [...new Set((terms || []).map((t) => String(t || '').trim()).filter(Boolean))].slice(0, cap);
  if (!list.length || !canFetchNow()) return 0;
  running = true;
  let done = 0;
  try {
    for (const t of list) {
      try {
        const e = await getWord(t);
        if (hasMeaning(e)) continue;
        const lang = await langOf(t).catch(() => 'en');
        if (lang === 'de' || lang === 'fr') {
          const r = lang === 'de' ? await deLookup(t).catch(() => null) : await frLookup(t).catch(() => null);
          if (r && (r.ar || r.en)) { await saveMeaning(t, r.ar || '', r.en || ''); done += 1; }
        } else {
          const res = await lookupWord(t).catch(() => null);
          if (res && hasMeaning(res.entry)) done += 1;
        }
      } catch { /* الكلمة دي تتسيب، ومحاولة تانية بعدين */ }
      await new Promise((r) => setTimeout(r, GAP_MS));
    }
  } finally { running = false; }
  return done;
}

// كنسة خفيفة بعد فتح التطبيق: بتدوّر على الكلمات اللي لسه من غير معنى (سقف ٢٠) وبتجيب لهم معنى.
export async function sweepMissingMeanings(terms) {
  try { if (sessionStorage.getItem(SEEN_KEY)) return 0; sessionStorage.setItem(SEEN_KEY, '1'); } catch { /* ignore */ }
  const missing = [];
  for (const t of terms || []) {
    if (missing.length >= CAP) break;
    const e = await getWord(String(t || '').trim()).catch(() => null);
    if (!hasMeaning(e)) missing.push(t);
  }
  return fillMeanings(missing);
}

export const meaningArOf = arOf;
