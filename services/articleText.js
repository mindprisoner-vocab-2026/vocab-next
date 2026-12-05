// تنظيف صفحة مقال أو كتاب: بيشيل القوائم والحقوق وكلام المقدمة، ويبدأ من أول فقرة حقيقية في الحكاية.
// مستخدم في صفحة النص لما حد يلزق لينك (js/pages/scan.js).
const FRONT = /^(contents|table of contents|copyright|transcriber|produced by|prepared by|preface|dedication|illustrations?|list of illustrations|title page|index|by the same author|note\b)/i;
const START = /\*\*\*\s*START OF (THE|THIS) PROJECT GUTENBERG/i;
const END = /\*\*\*\s*END OF (THE|THIS) PROJECT GUTENBERG/i;
const words = (t) => (String(t).match(/[A-Za-z'’-]+/g) || []).length;

export function articleText(html) {
  const d = new DOMParser().parseFromString(String(html || ''), 'text/html');
  d.querySelectorAll('script,style,nav,footer,header,aside,form,noscript').forEach((n) => n.remove());
  let paras = [...d.querySelectorAll('article p, main p, p')]
    .map((p) => p.textContent.replace(/\s+/g, ' ').trim())
    .filter((x) => x.length > 40);
  // كتب Project Gutenberg: النص الحقيقي محصور بين علامتي البداية والنهاية
  const s = paras.findIndex((t) => START.test(t));
  const e = paras.findIndex((t) => END.test(t));
  if (s >= 0) paras = paras.slice(s + 1, e > s ? e : undefined);
  // أول فقرة حقيقية: 25 كلمة على الأقل، فيها جملة كاملة، ومش عنوان ولا سطر حقوق
  const isFrontish = (t) => (FRONT.test(t) && words(t) < 60) || /^[A-Z0-9\s.,;:'"“”’()-]{0,60}$/.test(t);
  const isReal = (t) => words(t) >= 25 && /[.!?]["'”’)]?(\s|$)/.test(t) && !isFrontish(t);
  const i = paras.findIndex(isReal);
  if (i > 0) paras = paras.slice(i);
  return paras
    .filter((t) => !/^(\*\*\*|contents$|chapter\s+[ivxlcdm\d]+\.?$|book\s+[ivxlcdm\d]+\.?$)/i.test(t))
    .join('\n\n');
}
