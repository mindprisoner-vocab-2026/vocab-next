// نظام الترجمة: مفتاح لكل نص، جمع صحيح، تنسيق أرقام وتواريخ لكل لغة. اللغة محفوظة على الجهاز.
export const LANGS = [
  { id: 'ar', name: 'العربية', dir: 'rtl', locale: 'ar-EG' },
  { id: 'en', name: 'English', dir: 'ltr', locale: 'en-GB' },
];
const KEY = 'kalima-ui-lang';
let lang = 'ar'; let dict = {}; let base = {}; let plural = new Intl.PluralRules('ar');
let loaded = false; let pending = null; const readyFns = [];
// مفتاح اتطلب ومكانش موجود = الصفحة دي محتاجة القاموس الكامل، فبعد ما يوصل بنعيد رسمها.
let missedKeys = false;
export const hadMissedKeys = () => missedKeys;
export function clearMissedKeys() { missedKeys = false; }
// القاموس وصل فعلاً؟ أي ترجمة بتستنى دي بدل ما تكتب المفتاح الخام في الشاشة.
export const i18nLoaded = () => loaded;
// اللي عايز يعرف إن القاموس وصل (ويرسم تاني لو راسم قبل كده).
export function onI18nReady(fn) { if (loaded) { try { fn(); } catch { /* ignore */ } return; } readyFns.push(fn); }
const info = () => LANGS.find((l) => l.id === lang) || LANGS[0];
export const getLang = () => lang;
export const isRtl = () => info().dir === 'rtl';
export const uiDir = () => info().dir; // اتجاه الواجهة الحالية: أي صفحة نصها مترجم تاخده من هنا مش 'rtl' ثابت
export const uiLang = () => lang;
export const locale = () => info().locale;
function detect() {
  try { const s = localStorage.getItem(KEY); if (LANGS.some((l) => l.id === s)) return s; } catch { /* ignore */ }
  return 'ar'; // التطبيق عربي أولا. اللغة الافتراضية مش بتتخمّن من المتصفح.
}
async function load(id) { return (await import(`../i18n/${id}.js`)).default; }
// الحزمة الأساسية: مفاتيح الهيدر والقايمة السفلية والرئيسية بس، عشان أول رسم ما يستناش القاموس كله (١٤٠ كيلو خام).
async function loadCore(id) { try { return (await import(`../i18n/core-${id}.js`)).default; } catch { return null; } }
let fullLoaded = false; let fullDone = false;
// الباقي بيوصل في الخلفية وبيترجم نفسه لما يوصل (حدث i18n:full)، فالصفحات التانية بتلاقي مفاتيحها.
async function loadFull() {
  if (fullLoaded) return; fullLoaded = true;
  try {
    // العربي واللغة التانية مع بعض. ولو واحدة فشلت التانية بتكمّل (allSettled مش all).
    const [ra, rl] = await Promise.allSettled([load('ar'), lang === 'ar' ? Promise.resolve(null) : load(lang)]);
    const fullAr = ra.status === 'fulfilled' ? ra.value : null;
    const fullLang = rl.status === 'fulfilled' ? rl.value : null;
    if (fullAr) { Object.assign(base, fullAr); if (lang === 'ar') Object.assign(dict, fullAr); }
    if (fullLang) Object.assign(dict, fullLang);
    if (fullAr || fullLang) { try { document.dispatchEvent(new CustomEvent('i18n:full')); } catch { /* ignore */ } }
  } catch { /* الحزمة الأساسية كفاية لحد ما النت يرجع */ }
  fullDone = true;
}
function apply() {
  const el = document.documentElement; el.lang = lang; el.dir = info().dir;
  try { document.title = t('app.name'); } catch { /* ignore */ }
}
export async function initI18n() {
  if (loaded) return;
  if (pending) { await pending; return; }
  pending = (async () => {
    lang = detect();
    // الحزمتين مع بعض مش ورا بعض: على نت بطيء كل طلب لوحده بيكلّف وقت، والاتنين مش محتاجين بعض.
    const [coreAr, coreLang] = await Promise.all([loadCore('ar'), lang === 'ar' ? Promise.resolve(null) : loadCore(lang)]);
    base = coreAr || await load('ar');
    if (lang === 'ar') dict = base;
    else dict = coreLang || await load(lang);
    plural = new Intl.PluralRules(info().locale); apply(); loaded = true;
  })();
  try { await pending; } catch (e) { pending = null; throw e; } // فشل تحميل: نسيب الباب مفتوح لمحاولة تانية
  pending = null;
  for (const fn of readyFns.splice(0)) { try { fn(); } catch { /* ignore */ } }
  try { document.dispatchEvent(new CustomEvent('i18n:ready')); } catch { /* ignore */ }
}
// صفحة فيها نصوص من القاموس الكامل (زي الدخول) بتستنى دي قبل ما ترسم، عشان مفيش مفاتيح خام تلمع في الشاشة.
// لو القاموس الكامل لسه ما بدأش، بنبدأه هنا على طول. السقف موجود عشان شبكة ميتة ما تقفلش الصفحة.
export function fullTranslationsReady(ms = 2000) {
  if (fullDone) return Promise.resolve();
  if (!fullLoaded) { loadFull(); }
  return new Promise((res) => {
    let done = false; const fin = () => { if (done) return; done = true; res(); };
    try { document.addEventListener('i18n:full', fin, { once: true }); } catch { /* ignore */ }
    setTimeout(fin, ms);
  });
}
// بينده بعد أول رسم (من app.js): بيجيب باقي القاموس في الخلفية ويترجم النصوص الثابتة تاني.
export function loadFullTranslations() { return loadFull(); }
let switching = false;
export async function setLang(id) {
  if (!LANGS.some((l) => l.id === id)) return;
  try { localStorage.setItem(KEY, id); } catch { /* ignore */ }
  if (switching) return; // دوسة تانية أثناء التبديل ما تعملش reload تاني
  switching = true;
  // حالة ظاهرة على الشاشة قبل الـreload: من غيرها الصفحة تبان معلّقة لحد ما الصفحة الجديدة تفتح.
  // النص بلغة الواجهة الحالية، والتحميل الفعلي بيعمله الـreload نفسه (مفيش تحميل مسبق ولا سقف زمني).
  try {
    const box = document.createElement('div');
    box.id = 'lang-switching';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    box.textContent = lang === 'ar' ? 'بنغيّر اللغة…' : 'Switching language…';
    box.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.94);font:600 16px/1.4 system-ui,sans-serif;color:#111;' + (lang === 'ar' ? 'direction:rtl' : 'direction:ltr');
    document.body.appendChild(box);
  } catch { /* ignore */ }
  // فريم واحد عشان الحالة تترسم فعلًا قبل ما الصفحة تتغيّر.
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 60)));
  location.reload(); // أبسط وأضمن: كل الصفحات بتتبني من الأول باللغة الجديدة
}
const fmtParams = (s, p) => s.replace(/\{(\w+)\}/g, (m, k) => (p && p[k] !== undefined ? String(p[k]) : m));
// t('key', { n: 3 }) — لو القيمة كائن فيه one/other.. بنختار حسب p.n
export function t(key, p) {
  let v = dict[key]; if (v === undefined) v = base[key];
  if (v === undefined) { missedKeys = true; if (!fullLoaded) loadFull(); if (typeof console !== 'undefined') console.warn('i18n missing', key); return key; }
  // n: a real number gets formatted here; a string the caller already formatted (e.g. "٥") is used as is. Plural form comes from the numeric value of either.
  let q = p;
  if (p && p.n !== undefined) {
    const raw = p.n; const isNum = typeof raw === 'number';
    const latin = isNum ? raw : Number(String(raw).replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[,\u066c\s]/g, ''));
    if (v && typeof v === 'object') { const cat = Number.isFinite(latin) ? plural.select(latin) : 'other'; v = v[cat] ?? v.other ?? ''; }
    q = { ...p, n: isNum ? num(raw) : String(raw) };
  } else if (v && typeof v === 'object') v = v.other ?? '';
  return fmtParams(v, q);
}
const DIG = '٠١٢٣٤٥٦٧٨٩';
export const num = (n) => { const s = new Intl.NumberFormat(info().locale === 'ar-EG' ? 'en-US' : info().locale).format(+n); return lang === 'ar' ? s.replace(/[0-9]/g, (d) => DIG[+d]).replace(/,/g, '٬') : s; };
export const fmtDate = (d, opts = { day: 'numeric', month: 'short' }) => new Date(d).toLocaleDateString(info().locale, opts);
export const fmtDateTime = (d, opts = { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) => new Date(d).toLocaleString(info().locale, opts);
// الساعة بالشكل المختصر ٢٤ ساعة: ١٤:٣٠ (الأرقام بلغة الواجهة).
export const fmtTime = (d) => new Date(d).toLocaleTimeString(info().locale, { hour: '2-digit', minute: '2-digit', hour12: false });
