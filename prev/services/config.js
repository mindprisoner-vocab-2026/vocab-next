// Central service configuration. NO secret keys belong in this file or anywhere in the frontend.
// Providers that need keys are reached through your own proxy URL (see README + server/proxy-example).
export const SERVICE_CONFIG = {
  dictionary: 'freeDictionary',   // swap provider here (see services/dictionaryService.js)
  translation: 'myMemory',        // free, keyless, rate-limited
  requestTimeoutMs: 7000,
};
import { proxied } from './proxy.js';
// حاجز واحد على مستوى الشبكة: أي نداء ترجمة (جوجل gt أو MyMemory mm) بيتقفل هنا لما وضع التوفير يمنع الترجمة،
// مهما كان المسار اللي طلبه — صفحة الكلمة، المسح، البطاقة، أي حاجة.
const TRANSLATE_HOSTS = ['translate.googleapis.com', 'api.mymemory.translated.net'];
// الحاجز لازم يشوف النداء قبل ما يتحوّل للبروكسي كمان: الترجمة بتروح على kproxy بـ k=gt أو k=mm،
// فلو بصّينا على الدومين بس (جوجل/ميمزوري) النداء بيعدّي من غير ما يتشاف.
const PROXY_TRANSLATE_K = ['gt', 'mm'];
const isTranslateCall = (u) => { try {
  const url = new URL(u);
  if (TRANSLATE_HOSTS.includes(url.hostname)) return true;
  if (url.pathname.includes('/functions/v1/kproxy')) return PROXY_TRANSLATE_K.includes(url.searchParams.get('k') || '');
  return false;
} catch { return false; } };
let netForce = 0;
export const setNetForce = (on) => { netForce = on ? netForce + 1 : Math.max(0, netForce - 1); };
export async function fetchJson(url, opts = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), opts.timeout || SERVICE_CONFIG.requestTimeoutMs);
  try {
    if (netForce === 0 && isTranslateCall(url)) {
      let blocked = false;
      try { const ds = await import('./dataSaver.js'); await ds.ensureSaver(); blocked = ds.isBlocked('translate'); } catch { /* مقفول */ }
      if (blocked) { const e = new Error('translate blocked by saver'); e.code = 'blocked_saver'; throw e; }
    }
    const px = proxied(url); if (!px && /^https?:\/\//.test(url) && new URL(url).origin !== location.origin) throw new Error('blocked host'); // fail closed: nothing leaves except through our proxy
    const res = await fetch(px || url, { ...opts, signal: ctrl.signal });
    if (!res.ok) { const e = new Error('HTTP ' + res.status); e.status = res.status; throw e; }
    return await res.json();
  } finally { clearTimeout(t); }
}

