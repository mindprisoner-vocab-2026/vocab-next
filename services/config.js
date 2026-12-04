// Central service configuration. NO secret keys belong in this file or anywhere in the frontend.
// Providers that need keys are reached through your own proxy URL (see README + server/proxy-example).
export const SERVICE_CONFIG = {
  dictionary: 'freeDictionary',   // swap provider here (see services/dictionaryService.js)
  translation: 'myMemory',        // free, keyless, rate-limited
  requestTimeoutMs: 7000,
};
export async function fetchJson(url, opts = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), opts.timeout || SERVICE_CONFIG.requestTimeoutMs);
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal });
    if (!res.ok) { const e = new Error('HTTP ' + res.status); e.status = res.status; throw e; }
    return await res.json();
  } finally { clearTimeout(t); }
}

