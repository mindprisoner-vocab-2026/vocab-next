// Extra example sentences from the Wiktionary REST API (free, keyless, CORS-enabled), used when the main dictionary
// gives no example for a common meaning. Sentences are matched by part of speech, then attached in order.
import { fetchJson } from './config.js';
import { isBlocked, noteBlocked } from './dataSaver.js';
const strip = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
export async function fetchExamples(term) {
  // وضع توفير البيانات: مفيش طلب أمثلة من الشبكة.
  if (isBlocked('examples')) { noteBlocked('examples'); return []; }
  try {
    const json = await fetchJson('https://en.wiktionary.org/api/rest_v1/page/definition/' + encodeURIComponent(term.replace(/ /g, '_')));
    const out = [];
    for (const group of json.en || []) for (const d of group.definitions || []) {
      const raw = (d.parsedExamples || []).map((x) => x.example).concat(d.examples || []);
      for (const r of raw) { const en = strip(r); if (en && en.length <= 140) out.push({ pos: group.partOfSpeech.toLowerCase(), en, ar: '' }); }
    }
    return out;
  } catch { return []; }
}
