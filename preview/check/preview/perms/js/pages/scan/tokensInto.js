// js/pages/scan/tokensInto.js — بيحوّل نص لكلمات قابلة للدوس (مع لينكات حقيقية واتجاه لكل كلمة).
export function createTokenizer(d) {
  const { h, textLang, docHint, normalizeTerm, STOP } = d;
function tokensInto(parent, text) {
  let any = false;
  // لغة كل سطر لوحدها: نص فيه ألماني وإنجليزي وعربي ما يخدش لغة واحدة للكل.
  String(text).split('\n').forEach((line, li) => {
  if (li) parent.append('\n');
  const dh = textLang(line) || docHint();
  for (const part of line.split(/(\s+)/)) {
    if (!part) continue;
    // اللينكات بتفضل لينكات: بتتفتح في تاب جديد بدل ما تتحوّل كلمة عادية.
    const urlRaw = part.replace(/^[\s(\[<]+|[\s.,;:)\]>]+$/g, '');
    if (/^(https?:\/\/|www\.)/i.test(urlRaw)) { const href = /^www\./i.test(urlRaw) ? 'https://' + urlRaw : urlRaw; parent.append(h('a', { class: 'doc-link', href, target: '_blank', rel: 'noopener noreferrer', dir: 'ltr', lang: 'en' }, urlRaw)); continue; }
    const clean = normalizeTerm(part.replace(/^[^\p{L}]+|[^\p{L}'-]+$/gu, ''));
    if (/^\s+$/.test(part) || !clean || !/\p{L}/u.test(clean)) { parent.append(part); continue; }
    any = true;
    // اتجاه كل كلمة من حروفها هي: العربي rtl والإنجليزي ltr، فالسطر المخلوط ما يتكسرش.
    const isAr = /[\u0600-\u06FF\u0750-\u077F]/.test(part);
    const tl = isAr ? 'ar' : (dh === 'de' ? 'de' : 'en');
    parent.append(h('span', { role: 'button', tabindex: '0', class: 'tok', lang: tl, dir: isAr ? 'rtl' : 'ltr', 'aria-pressed': 'false', 'data-w': clean, 'data-short': clean.length < 3 || STOP.has(clean) ? '1' : '' }, part));
  }
  });
  return any;
}
  return { tokensInto };
}
