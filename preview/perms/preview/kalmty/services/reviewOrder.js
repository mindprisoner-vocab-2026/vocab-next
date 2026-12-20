// ترتيب المذاكرة فوق الـSRS — الطبقة دي مش بتغيّر أي معاد في الـSRS:
// due و interval و ease بيفضلوا زي ما store.js بيحسبهم. اللي بيتغيّر هنا: ترتيب المستحق النهاردة، وحجم الجلسة.
// الإشارات: عدد مرات الغلط (lapses)، قد إيه الكلمة متأخرة، صعوبتها من الـease نفسه، وهل جاية من مادة التمريض.
// الموديل اختياري تمامًا: لو اتأخر أو وقع، بنكمّل بالمعادلة المحلية من غير ما الجلسة تقف.
const DAY = 864e5;
export const MIN_SESSION = 15;
export const MAX_SESSION = 30;
const MODEL_BUDGET_MS = 3500;
const CACHE_DAYS = 7;

// مادة التمريض: إما المستخدم علّم القايمة، أو اسمها باين منه إنها محاضرة/تمريض.
export const nursingList = (l) => !!l && (l.nursing === true || /تمريض|nursing|nurse|medical|محاضر|lecture/i.test(String(l.name || '')));

// درجة أولوية الكلمة في مذاكرة النهاردة (مش معاد الـSRS — ده ترتيب بس).
export function dueScore(s, now = Date.now(), nursing = false) {
  const overdue = Math.max(0, (now - (s?.due || now)) / DAY);
  const lapses = s?.lapses || 0;
  const ease = typeof s?.ease === 'number' ? s.ease : 2.5;
  const hard = Math.max(0, 2.5 - ease);
  const streak = s?.streak || 0;
  return overdue * 2.2 + lapses * 3 + hard * 4 + (nursing ? 6 : 0) - streak * 0.3;
}

// rows: [{t, s}] — بيرجّع الترتيب النهائي (الأهم الأول). boost: Map(term -> رقم مضاف).
export function orderDue(rows, { now = Date.now(), nursing = new Set(), boost = null } = {}) {
  return rows
    .map((r) => ({ t: r.t, s: r.s, score: dueScore(r.s, now, nursing.has(r.t)) + (boost && boost.get(r.t) ? boost.get(r.t) : 0) }))
    .sort((a, b) => b.score - a.score || (a.s?.due || 0) - (b.s?.due || 0) || String(a.t).localeCompare(String(b.t)))
    .map((r) => r.t);
}

// حجم الجلسة اليومية: كل المستحق لو أقل من ٣٠، وإلا ٣٠. (١٥ هو المدى اللي الكلام عنه — مش سقف ناقص)
export function smartSessionSize(dueN) {
  const n = Math.max(0, Math.round(Number(dueN) || 0));
  return n <= MAX_SESSION ? n : MAX_SESSION;
}

const key = (t) => 'orderDiff:' + String(t).toLowerCase();
const AR = '٠١٢٣٤٥٦٧٨٩';
const toLatin = (s) => String(s).replace(/[٠-٩]/g, (d) => String(AR.indexOf(d)));

// قراءة رد الموديل: كل سطر «الكلمة | 1-5 | سبب». بترجع Map(term -> مضاف).
export function parseDifficulty(text, terms) {
  const boost = new Map();
  const ask = terms || [];
  for (const line of String(text || '').split('\n')) {
    if (!line.includes('|')) continue;
    const parts = line.split('|').map((x) => x.trim());
    if (parts.length < 2) continue;
    const w = parts[0].replace(/^[-*\d.\s]+/, '').toLowerCase();
    const hit = ask.find((x) => x.toLowerCase() === w) || ask.find((x) => w && x.toLowerCase().startsWith(w));
    const num = Number((toLatin(parts[1]).match(/[0-5](?:[.,]\d)?/) || [])[0]);
    if (!hit || !Number.isFinite(num) || num <= 0) continue;
    boost.set(hit, Math.min(5, Math.max(1, num)) * 1.5);
  }
  return boost;
}

// صعوبة الكلمات من الموديل (اختياري). بيرجّع Map(term -> مضاف للدرجة) أو null لو مش متاح.
export async function modelBoost(terms, { timeoutMs = MODEL_BUDGET_MS } = {}) {
  if (!Array.isArray(terms) || terms.length < 3) return null;
  let kvGet = null, kvSet = null;
  try { const st = await import('../js/store.js'); kvGet = st.kvGet; kvSet = st.kvSet; } catch { return null; }
  if (!kvGet) return null;
  const boost = new Map(); const missing = [];
  for (const t of terms) {
    const hit = await kvGet(key(t)).catch(() => null);
    if (hit && typeof hit.d === 'number' && hit.at && Date.now() - hit.at < CACHE_DAYS * DAY) boost.set(t, hit.d * 1.5);
    else missing.push(t);
  }
  if (!missing.length) return boost.size ? boost : null;
  const ask = missing.slice(0, 12);
  const ac = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => { try { ac?.abort(); } catch { /* ignore */ } }, Math.max(1200, timeoutMs));
  try {
    const { askFree } = await import('./askAI.js');
    const q = 'الكلمات دي من مراجعة متعلم مصري مستوى A2-B1 في التمريض:\n' + ask.join('\n') +
      '\n\nاكتب لكل كلمة سطر واحد بالشكل: الكلمة | درجة الصعوبة من 1 لـ5 | سبب قصير بالمصري. مفيش كلام تاني.';
    const text = await askFree(q, { signal: ac?.signal, context: 'ترتيب صعوبة كلمات مراجعة' });
    const parsed = parseDifficulty(text, ask);
    for (const [term, add] of parsed) { boost.set(term, add); kvSet(key(term), { d: add / 1.5, at: Date.now() }).catch(() => {}); }
    return boost.size ? boost : null;
  } catch { return boost.size ? boost : null; }
  finally { clearTimeout(timer); }
}
