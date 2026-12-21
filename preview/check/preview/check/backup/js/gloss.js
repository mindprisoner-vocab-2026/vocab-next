// خيارات المعنى العربي في التمرين: كلمة أو كلمتين قصيرين، مش تعريف قاموس ولا وصف جملة.
// الموديول ده نقي (مفيش أي استيراد) عشان يتختبر لوحده.
// ملاحظات القاموس العربية: \b مش بيشتغل مع الحروف العربية، فبنقفل على مسافة أو نهاية النص.
const NOTE_RE = /^(نوع|وصف|شخص|شيء|مادة|عملية|حالة|صفة|فعل|اسم|جمع|مفرد|اختصار|كلمة|عبارة|تعبير|مصطلح)(\s|$)/;
const SENS_RE = /(بشرة|الجلد|عرق|إثني|إثنية|دين|مسلم|مسيحي|يهودي|مثلي|جنسي|عاهرة|اغتصاب|عنصري)/;

// بيرجّع المعنى لو صالح كخيار، أو '' لو مش صالح.
export function cleanArGloss(raw, { maxWords = 3, maxLen = 26 } = {}) {
  let x = String(raw || '').replace(/\s+/g, ' ').trim();
  x = x.replace(/^[-–—•*]\s*/, '').trim();
  x = x.replace(/^\([^)]{1,26}\)\s*/, '').replace(/\s*\[[^\]]{1,26}\]/g, '').trim();
  if (!x) return '';
  if (/…|\.\.\./.test(x)) return '';                    // مقطوع
  if (/[،,؛;:()"«»]/.test(x)) return '';                // قايمة أو شرح
  if (/[.!?]$/.test(x)) return '';                      // جملة
  if (!/[\u0600-\u06FF]/.test(x)) return '';
  if (x.split(' ').length > maxWords) return '';        // وصف مش معنى
  if (x.length > maxLen) return '';
  if (NOTE_RE.test(x)) return '';
  if (SENS_RE.test(x)) return '';
  return x;
}

// اختيار بدائل غلط نضيفة: نفس المجال الأول، وبعدين أي معنى قصير تاني، بدون تكرار.
export function pickGlosses({ correct, pool = [], field = '', n = 3, strict = false }) {
  const key = (s) => String(s || '').trim().toLowerCase();
  const bad = key(correct);
  const seen = new Set([bad]);
  const out = [];
  const take = (list) => { for (const it of list) { const k = key(it.text); if (!k || seen.has(k)) continue; seen.add(k); out.push(it.text); if (out.length >= n) return true; } return false; };
  // بننضّف كل مرشّح تاني هنا كمان: أي حد يبعت بركة مش نضيفة ما يقدرش يوصّل خيار وحش.
  const clean = pool
    .map((p) => (p && p.text ? { text: cleanArGloss(p.text), field: p.field || '' } : null))
    .filter((p) => p && p.text);
  if (field && take(clean.filter((p) => p.field === field))) return out;
  // strict: بدائل من نفس النوع بس. مفيش بديل من نوع تاني «قريب» — السؤال يتشال أحسن.
  if (strict) return out;
  take(clean);
  return out;
}

// شرح عربي نضيف للكارت: القاموس بيسيب «عمل/فعل/عملية» في أول شرح الاسم («عمل التعاون» ← «التعاون»).
// بنشيلها بس لما اللي بعدها اسم واضح، عشان ما نكسرش الجملة.
const ACT_PREFIX_RE = /^(?:عمل|فعل|عملية)\s+([\s\S]+)$/;
// بيشيل «عمل/فعل/عملية» من أول الشرح بس لما اللي بعدها اسم واضح، عشان ما نكسرش الجملة.
function stripActPrefix(x) {
  const m = String(x || '').match(ACT_PREFIX_RE);
  if (!m) return x;
  const rest = m[1].trim();
  const head = (rest.split(/\s+/)[0] || '').replace(/[.۔,،]+$/, '');
  const definite = /^ال/.test(rest);
  const bareNoun = rest.split(/\s+/).length <= 2 && !/ي$/.test(head) && !/^(أو|و|ب|ل|في|من|عن)\b/.test(rest);
  if (!definite && !bareNoun) return x;                             // «إنتاجي أو إبداعي…» مش اسم واضح
  if (/(^|\s)(التي|الذي|الذين|اللاتي)(\s|$)/.test(rest)) return x;  // «صنع القرار التي تسعى…» هتتكسر
  return rest;
}
export function tidyArDef(raw, pos = '') {
  const x = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
  if (!x) return x;
  if (String(pos || '').toLowerCase() !== 'noun') return x;
  return stripActPrefix(x);
}

// الشرح القصير: ممنوع نقطة في الآخر، وممنوع يبدأ بـ«والـ» (زي «والأفكار»)،
// وممنوع «عمل التعاون» لأن الشرح القصير في الكارت اسم مش جملة.
export function tidyShortGloss(raw) {
  let x = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
  if (!x) return '';
  x = stripActPrefix(x);
  x = x.replace(/[.۔]+$/, '').trim();
  if (/^و(?:ال|أ|إ)/.test(x) && x.split(/\s+/).length <= 2) return '';
  return x;
}
