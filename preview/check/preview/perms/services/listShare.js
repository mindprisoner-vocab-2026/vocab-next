// أساس مشاركة القوايم: تحويل القايمة لنص عادي والعكس.
// النص ده هو اللي بيتخزن في المستند المشترك (أو في عمود النص)، فمحتاج يبقى بسيط
// ومقروء لو حد فتحه، وما يضيّعش أي كلمة فيها مسافات أو تاب.
//
// الشكل: كل كلمة في سطر، الكلمة والترجمة بينهم تاب. السطور اللي بتبدأ بـ# بتتجاهل (تعليقات).

const SEP = '\t';

export const PERMS = { read: 'read', add: 'add' };

export function cleanTerms(terms) {
  const out = [];
  const seen = new Set();
  for (const it of terms || []) {
    const isObj = it && typeof it === 'object';
    const en = String(isObj ? (it.en || '') : (it || '')).trim();
    if (!en) continue;
    const key = en.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ en, ar: String((isObj && it.ar) || '').trim() });
    if (out.length >= 300) break;
  }
  return out;
}

export function toText(terms) {
  return cleanTerms(terms).map((t) => (t.ar ? t.en + SEP + t.ar : t.en)).join('\n');
}

export function fromText(text) {
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const s = line.trim();
    if (!s || s.startsWith('#')) continue;
    const i = s.indexOf(SEP);
    out.push(i === -1 ? { en: s, ar: '' } : { en: s.slice(0, i).trim(), ar: s.slice(i + 1).trim() });
  }
  return cleanTerms(out);
}

export const canAdd = (perm) => perm === PERMS.add;
