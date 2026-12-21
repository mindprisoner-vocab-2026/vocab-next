// خطوط العناوين: لكل عالم قايمة خطوط يختار منها، والاختيار بيتحفظ لكل عالم لوحده.
// الخطوط ملفات محفوظة جوه التطبيق (رخصة OFL معاها في fonts/theme) — مفيش تحميل من النت وقت التشغيل.
// مفتاح واحد في services/flags.js: premiumLook:false بيقفل القايمة والشكل الفخم مع بعض.
import { FLAGS } from '../services/flags.js';

const KKEY = (lang) => 'kalima-head-font-' + lang;

// label بلغة العالم نفسه، لأنه هو اللي بيشوفها في إعداداته.
export const FONTS = {
  ar: [
    { key: 'ruqaa', label: 'رقعة', family: 'KArRuqaa', path: 'fonts/theme/k-ruqaa.ttf', stack: "'KArRuqaa','Aref Ruqaa',Georgia,serif" },
    { key: 'naskh', label: 'نسخ', family: 'KArNaskh', path: 'fonts/theme/k-naskh.ttf', stack: "'KArNaskh','Noto Naskh Arabic',Georgia,serif" },
    { key: 'kufi', label: 'كوفي', family: 'KArKufi', path: 'fonts/theme/k-kufi.ttf', stack: "'KArKufi','Reem Kufi',Georgia,serif" },
    { key: 'amiri', label: 'أميري', family: 'KArAmiri', path: 'fonts/theme/k-amiri.ttf', stack: "'KArAmiri','Amiri',Georgia,serif" },
    { key: 'nastaliq', label: 'نستعليق', family: 'KArNastaliq', path: 'fonts/theme/k-nastaliq.ttf', stack: "'KArNastaliq','Noto Nastaliq Urdu',Georgia,serif" },
  ],
  en: [
    { key: 'serif', label: 'Serif', family: 'KEnSerif', path: 'fonts/theme/k-serif_en.ttf', stack: "'KEnSerif','Crimson Text',Georgia,serif" },
    { key: 'sans', label: 'Sans', family: 'KEnSans', path: 'fonts/theme/k-sans_en.ttf', stack: "'KEnSans','Lato',system-ui,sans-serif" },
    { key: 'slab', label: 'Slab', family: 'KEnSlab', path: 'fonts/theme/k-slab_en.ttf', stack: "'KEnSlab','Bitter',Georgia,serif" },
  ],
  de: [
    { key: 'gothic', label: 'Gotisch', family: 'KDeGothic', path: 'fonts/theme/k-gothic_de.ttf', stack: "'KDeGothic','UnifrakturMaguntia',Georgia,serif" },
    { key: 'modern', label: 'Modern', family: 'KDeModern', path: 'fonts/theme/k-modern_de.ttf', stack: "'KDeModern','Playfair Display',Georgia,serif" },
    { key: 'sans', label: 'Sans', family: 'KDeSans', path: 'fonts/theme/k-sans_de.ttf', stack: "'KDeSans','Jost',system-ui,sans-serif" },
  ],
  fr: [
    { key: 'script', label: 'Script', family: 'KFrScript', path: 'fonts/theme/k-script_fr.ttf', stack: "'KFrScript','Parisienne',Georgia,serif" },
    { key: 'serif', label: 'Serif', family: 'KFrSerif', path: 'fonts/theme/k-serif_fr.ttf', stack: "'KFrSerif','EB Garamond',Georgia,serif" },
    { key: 'sans', label: 'Sans', family: 'KFrSans', path: 'fonts/theme/k-sans_fr.ttf', stack: "'KFrSans',system-ui,sans-serif" },
  ],
};

// الافتراضي = خط عادي مريح للقراءة (نسخ عربي، Sans لاتيني). الخطوط الزخرفية (رقعة/فراكتور/سكريبت)
// لسه في القايمة وبيختارها اللي عايزها، والاختيار المحفوظ لكل عالم مش بيتلمس.
const DEFAULT = { ar: 'naskh', en: 'sans', de: 'sans', fr: 'sans' };

export const fontList = (lang) => (FONTS[lang] || []).slice();
export const fontDefault = (lang) => DEFAULT[lang] || '';
export const fontByKey = (lang, key) => (FONTS[lang] || []).find((f) => f.key === key) || null;

export function currentFont(lang) {
  try { const v = localStorage.getItem(KKEY(lang)); if (v && fontByKey(lang, v)) return v; } catch { /* ignore */ }
  return fontDefault(lang);
}

export function setFont(lang, key) {
  try {
    if (key && fontByKey(lang, key)) localStorage.setItem(KKEY(lang), key);
    else localStorage.removeItem(KKEY(lang));
  } catch { /* ignore */ }
  return applyHeadFont();
}
export const resetFont = (lang) => setFont(lang, '');

let lastCss = '';
// بيحطّ الخط على العناوين والكلمة بس. الشرح والأمثلة بيفضلوا بخط النص العادي.
export function applyHeadFont() {
  if (!FLAGS.premiumLook) return false;
  const lang = document.documentElement.lang || 'ar';
  const list = FONTS[lang] || [];
  const cur = fontByKey(lang, currentFont(lang)) || list[0];
  if (!cur) return false;
  const faces = list.map((f) => "@font-face{font-family:'" + f.family + "';src:url('" + f.path + "') format('truetype');font-display:swap;font-weight:400;font-style:normal}").join('\n');
  const css = faces + '\nhtml h1,html h2,html h3,html .word-title{font-family:' + cur.stack + '!important}';
  let s = document.getElementById('premium-fonts');
  if (!s) { s = document.createElement('style'); s.id = 'premium-fonts'; document.head.append(s); }
  if (lastCss !== css) { s.textContent = css; lastCss = css; }
  document.documentElement.dataset.premium = '1';
  return true;
}

export function mountPremiumLook() { return applyHeadFont(); }
