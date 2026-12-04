// Central service configuration. NO secret keys belong in this file or anywhere in the frontend.
// Providers that need keys are reached through your own proxy URL (see README + server/proxy-example).
export const SERVICE_CONFIG = {
  dictionary: 'freeDictionary',   // swap provider here (see services/dictionaryService.js)
  translation: 'myMemory',        // free, keyless, rate-limited
  requestTimeoutMs: 7000,
};
import { proxied } from './proxy.js';
export async function fetchJson(url, opts = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), opts.timeout || SERVICE_CONFIG.requestTimeoutMs);
  try {
    const px = proxied(url); if (!px && /^https?:\/\//.test(url) && new URL(url).origin !== location.origin) throw new Error('blocked host'); // fail closed: nothing leaves except through our proxy
    const res = await fetch(px || url, { ...opts, signal: ctrl.signal });
    if (!res.ok) { const e = new Error('HTTP ' + res.status); e.status = res.status; throw e; }
    return await res.json();
  } finally { clearTimeout(t); }
}

