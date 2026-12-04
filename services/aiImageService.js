import { hasSensitive } from '../data/sensitive.js';
// AI image generation behind a service layer. NO key in the browser.
// Disabled until you deploy a proxy (see server/proxy-example/worker.js) and paste its URL in Settings.
// Contract: POST {proxy}/ai-image  body {"prompt": "..."}  ->  {"image": "https://..." | "data:image/png;base64,..."}
import { getSettings } from '../js/store.js';
import { requireOnline } from './network.js';
import { fetchJson } from './config.js';

export async function isAiEnabled() { return true; }
// Keyless default: Pollinations (no account, no key). A keyed proxy in Settings, when set, takes priority. Returns {ok, image: url, blob}.
const PROMPT_VERSION = 'v3';
const hash = (s) => { let h = 5381; for (const c of s) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0; return h % 1000000; };
// Explicit prompt: names the word, its part of speech and the target meaning. Fixed seed per word + meaning + prompt version, so the same
// request always maps to the same picture and a different word can never reuse another word's URL (the URL itself is the cache key).
export function buildAiPrompt(term, pos = 'noun', def = '') {
  const p = String(pos || 'noun').toLowerCase(); const d = String(def || '').replace(/\s+/g, ' ').trim().slice(0, 140);
  const how = p.startsWith('verb') || p === 'phrasal verb' ? `a person clearly doing the action "${term}"`
    : p.startsWith('adj') ? `a simple scene where the quality "${term}" is obvious`
    : p.startsWith('adv') ? `a simple scene that shows doing something "${term}"`
    : /^(noun)$/.test(p) ? `the thing called "${term}"` : `the meaning of "${term}"`;
  return `Simple photographic illustration of ${how}. Word: "${term}" (${p}). Meaning: ${d}. One clear subject, plain background, realistic photo style, family friendly, fully clothed people only, no nudity, no violence, no text, no letters, no watermark.`;
}
export function aiSeed(term, pos, def) { return 1 + hash([term, pos, String(def).slice(0, 80), PROMPT_VERSION].join('|')); }
async function pollinations(prompt, signal, onStatus, tries = 0, seed = 1) {
  const url = 'https://image.pollinations.ai/prompt/' + encodeURIComponent(prompt) + '?width=640&height=640&nologo=true&safe=true&model=flux&seed=' + seed;
  console.info('[ai-image] url:', url);
  const res = await fetch(url, { signal });
  if (res.status === 402 && tries < 2) { // free tier: 1 image per 45 s per device. Wait the time it asks for, then retry.
    let wait = 30; try { wait = +(((await res.json()).error?.message || '').match(/after (\d+)s/) || [])[1] || 30; } catch { /* default */ }
    for (let s = Math.min(wait, 50) + 1; s > 0; s--) { onStatus?.(`The free service allows one picture every 45 seconds. Waiting ${s}s…`); await new Promise((r) => setTimeout(r, 1000)); if (signal?.aborted) throw new Error('aborted'); }
    onStatus?.('Generating…'); return pollinations(prompt, signal, onStatus, tries + 1, seed);
  }
  if (!res.ok) throw new Error('http ' + res.status);
  const blob = await res.blob(); if (!/^image\//.test(blob.type) || blob.size < 3000) throw new Error('bad image');
  return { ok: true, image: url, blob };
}
export async function generateAiImage(prompt, onStatus, seed = 1) {
  return { ok: false, blocked: true, message: 'الصور المولّدة موقوفة مؤقتًا.' }; // قفل طارئ لحد مراجعة المصادر
  // الفحص على الكلمة والمعنى بس، مش على جملة الأمان اللي في آخر البرومبت (فيها no nudity)
  if (hasSensitive(String(prompt).replace(/,?\s*family friendly.*$/is, ''))) return { ok: false, blocked: true };
  requireOnline('AI image generation');
  const { aiProxyUrl } = await getSettings();
  if (!aiProxyUrl) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 130000);
    try { return await pollinations(prompt, ctl.signal, onStatus, 0, seed); }
    catch { return { ok: false, message: 'The free AI image service is busy or did not answer. Please try again in a moment.' }; }
    finally { clearTimeout(t); }
  }
  try {
    const json = await fetchJson(aiProxyUrl.replace(/\/$/, '') + '/ai-image', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt }), timeout: 60000 });
    if (!json.image) throw new Error('empty');
    return { ok: true, image: json.image };
  } catch { return { ok: false, message: 'The AI image service did not respond. Please try again later.' }; }
}
