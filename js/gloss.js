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
