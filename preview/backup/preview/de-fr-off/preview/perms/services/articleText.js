// تنظيف صفحة مقال أو كتاب: بيشيل القوائم والحقوق وكلام المقدمة، ويبدأ من الفهرس لو الكتاب فيه فهرس،
// وإلا من أول فقرة حقيقية في الحكاية. مستخدم في صفحة النص لما حد يلزق لينك (js/pages/scan.js).
const FRONT = /^(contents|table of contents|copyright|transcriber|produced by|prepared by|preface|dedication|illustrations?|list of illustrations|title page|index|by the same author|note\b)/i;
const START = /\*\*\*\s*START OF (THE|THIS) PROJECT GUTENBERG/i;
const END = /\*\*\*\s*END OF (THE|THIS) PROJECT GUTENBERG/i;
// فهرس المحتويات: سطر عنوان لوحده. الكتب بتبدأ بيه ومانشيلهوش — القارئ عايز يشوف الفصول قبل ما يقرا.
const TOC = /^(table of )?contents\b|^contents$|^فهرس(\s+المحتويات)?$|^المحتويات$/i;
const words = (t) => (String(t).match(/[A-Za-z'’-]+/g) || []).length;
// علامات المصادر في المقالات: [٢٥] و[٢٥]:٩ و[بحاجة لمصدر] و[عدل] بتتسرب من صفحات الويب (ويكيبيديا قبل كل حاجة)
// وتتلخبط مع الكلام — وخصوصًا في واجهة عربي/إنجليزي مختلطة الأرقام بتقفز مكانها. بنشيلها من الـHTML الأول
// (عناصر المراجع نفسها) وبعدين شبكة أمان على النص نفسه لو المصدر حطّها كنص عادي.
const REF_HTML = 'sup.reference, sup.mw-ref, .mw-ref, sup.Inline-Template, sup.noprint, .reference, .mw-editsection, .mw-cite-backlink';
const stripRefs = (t) => String(t)
  .replace(/\[\s*\d{1,3}\s*\](?:\s*:\s*\d{1,4})?/g, '') // [25] و[25]:9
  .replace(/\[\s*:\s*\d{1,4}\s*\]/g, '') // [:9]
  .replace(/\[\s*(?:بحاجة لمصدر(?: موثوق)?|بحاجة إلى مصدر|citation needed|عدل|تعديل|edit)\s*\]/gi, '')
  // ماركب ويكي بيوصل كنص جاهز: [[xx:عنوان|الظاهر]] و[[عنوان]] — بنسيب الظاهر بس. الأقواس المفردة
  // زي [lˁ] (نطق) مش بنلمسها لأنها ممكن تكون جزء من كلام حقيقي.
  .replace(/\[\[[^\]]*\|([^\]]*?)\]\]/g, '$1')
  .replace(/\[\[([^\]]*?)\]\]/g, '$1')
  .replace(/\s{2,}/g, ' ')
  .replace(/\s+([،,.!?؛:])/g, '$1')
  .trim();

export function articleText(html) {
  const raw = String(html || '');
  const d = new DOMParser().parseFromString(raw, 'text/html');
  d.querySelectorAll('script,style,nav,footer,header,aside,form,noscript').forEach((n) => n.remove());
  // العناوين وسطور الجدول داخلة مع الفقرات: فهرس الكتاب في Gutenberg عنوان h2 وجدول تحته، ومش هيبان
  // لو قريت الفقرات لوحدها. في المقالات العناوين القصيرة بتتشال بعدين زي أي سطر قصير.
  // <br> معناه سطر جديد: فهرس مكتوب بسطور <br> كان بيطلع كل الفصول على سطر واحد.
  d.querySelectorAll(REF_HTML).forEach((n) => n.remove()); // عناصر المراجع نفسها قبل ما نقرا أي نص
  d.querySelectorAll('br').forEach((b) => b.replaceWith(d.createTextNode('\n')));
  let paras = [...d.querySelectorAll('p, h1, h2, h3, h4, tr')].flatMap((p) => {
    if (p.tagName === 'TR') {
      const row = [...p.cells].map((c) => c.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' — ');
      return row ? [row] : [];
    }
    return p.textContent.split('\n').map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean);
  });
  paras = paras.map(stripRefs).filter(Boolean); // شبكة أمان: أي علامة مرجع اتسربت كنص
  // كتاب نصّي (.txt) مالوش وسوم: الصفحة كلها بتبقى فقرة واحدة طويلة، فبنقسّمها بسطر فاضي عشان الفهرس والفصول يتشافوا.
  if (!/<(p|h[1-4]|div)[\s>]/i.test(raw) && raw.length > 2000) {
    // نص خام: السطر الفاضي بيفصل فقرات، بس الفهرس/العناوين سطورها قصيرة وورا بعضها من غير سطر فاضي.
    // فالسطر القصير اللي قبله سطر قصير أو بعده سطر فاضي = سطر لوحده؛ غير كده بيكمّل الفقرة (Gutenberg بيلف السطور عند ٧٠ حرف).
    const lines = raw.replace(/\r/g, '').split('\n').map((t) => t.replace(/\s+/g, ' ').trim());
    const HEAD = /^(chapter|part|book|section|contents|preface|prologue|epilogue|appendix|فصل|باب|مقدمة|فهرس)\b/i;
    const out = []; let buf = ''; let prevShort = false;
    for (let k = 0; k < lines.length; k++) {
      const t = lines[k];
      if (!t) { if (buf) { out.push(buf); buf = ''; } prevShort = false; continue; }
      const short = t.length < 60;
      const nextBlank = k + 1 >= lines.length || !lines[k + 1];
      if (short && (HEAD.test(t) || prevShort || nextBlank)) { if (buf) { out.push(buf); buf = ''; } out.push(t); prevShort = true; }
      else { buf = buf ? buf + ' ' + t : t; prevShort = false; }
    }
    if (buf) out.push(buf);
    paras = out;
  }
  // كتب Project Gutenberg: النص الحقيقي محصور بين علامتي البداية والنهاية
  const s = paras.findIndex((t) => START.test(t));
  const e = paras.findIndex((t) => END.test(t));
  if (s >= 0) paras = paras.slice(s + 1, e > s ? e : undefined);
  // أول فقرة حقيقية: 25 كلمة على الأقل، فيها جملة كاملة، ومش عنوان ولا سطر حقوق
  const isFrontish = (t) => (FRONT.test(t) && words(t) < 60) || /^[A-Z0-9\s.,;:'"“”’()-]{0,60}$/.test(t);
  const isReal = (t) => words(t) >= 25 && /[.!?]["'”’)]?(\s|$)/.test(t) && !isFrontish(t);
  const i = paras.findIndex(isReal);
  const toc = paras.findIndex((t) => TOC.test(t));
  const keepToc = toc >= 0 && (i < 0 || toc < i);
  const from = keepToc ? toc : (i > 0 ? i : 0);
  let out = paras.slice(from).filter((t) => !/^\*{3,}$/.test(t));
  if (keepToc) return out.join('\n\n'); // الفهرس بيفضل زي ما هو، بسطر الفصل وعنوانه
  out = out.filter((t) => t.length > 40);
  return out.filter((t) => !/^(contents$|chapter\s+[ivxlcdm\d]+\.?$|book\s+[ivxlcdm\d]+\.?$)/i.test(t)).join('\n\n');
}
