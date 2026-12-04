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
// الصور المولّدة والمصادر الخارجية اتشالت للأبد: الدالة دي بترجّع محجوب دايمًا ومفيش أي طلب شبكة.
export async function generateAiImage() { return { ok: false, blocked: true, message: 'الصور المولّدة مش متاحة.' }; }
