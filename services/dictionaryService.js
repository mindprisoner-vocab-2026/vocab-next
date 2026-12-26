// Dictionary lookup: provider CHAIN (primary -> fallbacks) + local cache (IndexedDB) + built-in phrase data.
// Rendering never waits for translation/examples: lookupWord returns the entry as soon as a provider answers and
// finishes Arabic/examples in `enrich` (a promise) so slow secondary services can never freeze a search.
import { fetchJson } from './config.js';
import { wlabUrl } from './proxy.js';
// نسخة الراوت في الرابط: أي رد قديم متكاش على الحافة (من غير عرض الترجمات) مايتستخدمش.
const wlabU = (t) => wlabUrl(t) + '&sv=4';
import { OfflineError, NotFoundError, isOnline } from './network.js';
import { classifyTerm } from './phraseClassifier.js';
import { fetchExamples } from './exampleService.js';
import { translateToArabic, arabicForMeanings, arabicGlossPicks, glossCandidates, translateBatch, serviceBusyMs, senses, setForceTranslate } from './translationService.js';
import { getWord, saveWord } from '../js/store.js';
import { normalizeTerm, rankMeanings } from '../js/utils.js';
import { isDatedSense } from '../js/quizSenses.js';
import { isBlocked } from './dataSaver.js';

/* Provider contract: { name, lookup(term) -> {phonetic, audio:{us,uk}, meanings:[{pos,def_en,examples:[{en}],synonyms}]} | null }.
   Throw on network failure (so the chain tries the next provider); return null when the word is simply not found.
   Add your own with registerDictionaryProvider(id, provider, {primary:true}). */
const providers = new Map();
let chain = ['freeDictionary', 'wiktionary'];
export function registerDictionaryProvider(id, provider, { primary = false } = {}) { providers.set(id, provider); chain = primary ? [id, ...chain.filter((c) => c !== id)] : [...chain.filter((c) => c !== id), id]; }

const strip = (html) => String(html || '').replace(/<ol[\s\S]*?<\/ol>/g, ' ').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

providers.set('freeDictionary', {
  name: 'dictionaryapi.dev',
  async lookup(term) {
    let data;
    try { data = await fetchJson('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(term), { timeout: 6000 }); }
    catch (e) { if (e.status === 404) return null; throw e; }
    if (!Array.isArray(data)) return null;
    const phonetics = data.flatMap((d) => d.phonetics || []);
    const audioFor = (re) => phonetics.find((p) => p.audio && re.test(p.audio))?.audio || '';
    const meanings = [];
    for (const d of data) for (const m of d.meanings || []) for (const def of m.definitions || []) {
      // The API returns synonyms twice: on the definition and on the meaning. Concatenating both duplicated them
      // («dozy, lethargic, dozy, lethargic»), so merge by lowercase key and keep the first spelling.
      const syn = []; const seenSyn = new Set();
      for (const raw of [...(def.synonyms || []), ...(m.synonyms || [])]) {
        const w = String(raw || '').trim(); const k = w.toLowerCase();
        if (!w || seenSyn.has(k)) continue; seenSyn.add(k); syn.push(w);
        if (syn.length === 4) break;
      }
      // المتضادات بنفس الطريقة (وبتيجي مكررة على التعريف وعلى المعنى زي المرادفات).
      const ant = []; const seenAnt = new Set();
      for (const raw of [...(def.antonyms || []), ...(m.antonyms || [])]) {
        const w = String(raw || '').trim(); const k = w.toLowerCase();
        if (!w || seenAnt.has(k) || seenSyn.has(k)) continue; seenAnt.add(k); ant.push(w);
        if (ant.length === 4) break;
      }
      meanings.push({ pos: m.partOfSpeech, def_en: def.definition, synonyms: syn, antonyms: ant, examples: def.example ? [{ en: def.example }] : [] });
    }
    return { source: 'dictionaryapi.dev', phonetic: data.find((d) => d.phonetic)?.phonetic || phonetics.find((p) => p.text)?.text || '',
      audio: { us: audioFor(/-us\.mp3/) || audioFor(/-au\.mp3/), uk: audioFor(/-uk\.mp3/) }, meanings };
  },
});
// Fallback source: Wiktionary REST (free, keyless, CORS-enabled).
providers.set('wiktionary', {
  name: 'Wiktionary',
  async lookup(term) {
    let json;
    try { json = await fetchJson('https://en.wiktionary.org/api/rest_v1/page/definition/' + encodeURIComponent(term.replace(/ /g, '_')), { timeout: 6000 }); }
    catch (e) { if (e.status === 404) return null; throw e; }
    const meanings = [];
    for (const g of json.en || []) for (const d of g.definitions || []) {
      const def = strip(d.definition); if (!def) continue;
      const ex = (d.parsedExamples || []).map((x) => strip(x.example)).concat((d.examples || []).map(strip)).filter(Boolean).slice(0, 2);
      meanings.push({ pos: g.partOfSpeech ? String(g.partOfSpeech).toLowerCase() : '', def_en: def, synonyms: [], antonyms: [], examples: ex.map((en) => ({ en })) });
    }
    return meanings.length ? { source: 'Wiktionary', phonetic: '', audio: { us: '', uk: '' }, meanings } : null;
  },
});

// Datamuse lists a word's parts of speech with the most prevalent first (free, keyless). Only used to order meanings.
const TAGS = { n: 'noun', v: 'verb', adj: 'adjective', adv: 'adverb' };
async function partOfSpeechOrder(term) {
  if (term.includes(' ')) return [];
  try { const j = await fetchJson('https://api.datamuse.com/words?md=p&max=1&sp=' + encodeURIComponent(term), { timeout: 2000 }); return (j[0]?.tags || []).map((t) => TAGS[t]).filter(Boolean); }
  catch { return []; }
}

// Rank by teaching value: the first sense of each part of speech (most prevalent POS first), then second senses...
// Datamuse has no tags for function-word classes (preposition, conjunction, pronoun...), so for the most common
// function words its tag order reflects rare homographs ('of' -> verb from 'ave). Pin those words to their real class.
const FUNCTION_POS = { of: 'preposition', the: 'determiner', a: 'determiner', an: 'determiner', and: 'conjunction', or: 'conjunction', but: 'conjunction', nor: 'conjunction', yet: 'conjunction', so: 'conjunction', if: 'conjunction', because: 'conjunction', although: 'conjunction', though: 'conjunction', unless: 'conjunction', whether: 'conjunction', while: 'conjunction', until: 'conjunction', since: 'conjunction', to: 'preposition', in: 'preposition', on: 'preposition', for: 'preposition', with: 'preposition', at: 'preposition', by: 'preposition', from: 'preposition', about: 'preposition', into: 'preposition', over: 'preposition', under: 'preposition', after: 'preposition', before: 'preposition', between: 'preposition', through: 'preposition', during: 'preposition', without: 'preposition', within: 'preposition', against: 'preposition', among: 'preposition', upon: 'preposition', towards: 'preposition', toward: 'preposition', onto: 'preposition', off: 'preposition', per: 'preposition', via: 'preposition', he: 'pronoun', she: 'pronoun', it: 'pronoun', they: 'pronoun', we: 'pronoun', i: 'pronoun', you: 'pronoun', who: 'pronoun', whom: 'pronoun', whose: 'pronoun', me: 'pronoun', him: 'pronoun', her: 'pronoun', us: 'pronoun', them: 'pronoun', my: 'determiner', your: 'determiner', his: 'determiner', its: 'determiner', our: 'determiner', their: 'determiner', this: 'determiner', that: 'determiner', these: 'determiner', those: 'determiner', each: 'determiner', every: 'determiner', all: 'determiner', both: 'determiner', either: 'determiner', neither: 'determiner', another: 'determiner', much: 'determiner', many: 'determiner' };
// Dictionaries list the oldest sense of a word first, so 'record' taught 'قرص فونوغراف' before the everyday
// meaning. Senses that name an old object, or that a dictionary itself marks as dated, go to the back.
const DATED_SENSE = /\b(phonograph|gramophone|obsolete|archaic|dated|now rare|historical)\b/i;
// ترتيب المعاني واختيار «المعنى الأساسي» في الكويز بيستخدموا نفس الحكم ده، عشان الصفحة والفلاش كاردز والكويز يتفقوا.
const isDated = (x) => (typeof x === 'string' ? isDatedSense({ def_en: x }) : isDatedSense(x));

// علامات الويكشنري (obsolete/archaic/dated/historical...) مش بتيجي في REST خالص، فمعنى زي «من الشخص: ماكر»
// كان بيطلع أول حاجة في quaint. الراوت wlab بيقرا صفحة الكلمة ويرجّع التعريفات المعلّمة بس.
const LABEL_STOP = new Set(['of','a','the','to','in','or','and','be','that','for','with','as','is','it','this','which','an','on','by','from','at','not','used','esp']);
const labelTokens = (s) => String(s || '').toLowerCase().replace(/\[[^\]]*\]/g, ' ').replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter((w) => w && !LABEL_STOP.has(w));
// طلب واحد لكل كلمة مهما اتنادى من كذا مكان: العلامات والمعاني المحتملة بيقروا نفس الرد،
// فكان الواحد بيطلع طلبين متطابقين لنفس الصفحة (توفير نت للمستخدم).
const wlabCache = new Map();
function wlabJson(term) {
  if (wlabCache.has(term)) return wlabCache.get(term);
  const p = (async () => {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 6000);
    try { const res = await fetch(wlabU(term), { signal: ctrl.signal }); if (!res.ok) return null; return await res.json(); }
    catch { return null; } finally { clearTimeout(t); }
  })();
  wlabCache.set(term, p);
  if (wlabCache.size > 60) wlabCache.delete(wlabCache.keys().next().value);
  return p;
}
async function wikitextLabels(term) {
  if (term.includes(' ')) return [];
  const j = await wlabJson(term);
  return Array.isArray(j && j.dated) ? j.dated.filter((x) => x && x.d && Array.isArray(x.l) && x.l.length) : [];
}
// نوصّل علامة التعريف المعلّم بالمعنى اللي في القاموس بتشابه الكلمات (الاثنين نفس مصدر ويكشنري، فالتشابه عالي).
// عرض الترجمات لكل معنى (من الويكي، مش من جوجل): أكتر معنى متترجم للغات هو المعنى المقصود.
const salCache = new Map();
async function wikitextSal(term) {
  if (term.includes(' ')) return [];
  if (salCache.has(term)) return salCache.get(term);
  const p = (async () => { const j = await wlabJson(term); return Array.isArray(j && j.sal) ? j.sal : []; })();
  salCache.set(term, p); return p;
}
const SAL_STOP = new Set(['the', 'and', 'for', 'from', 'with', 'used', 'act', 'one', 'that', 'this', 'into', 'its', 'his', 'her', 'something', 'someone', 'person', 'thing']);
// أشهر معنى (أكتر ترجمات) وبعدين نلاقي التعريف اللي بيوصفه.
function bestBySalience(meanings, sal) {
  if (!Array.isArray(sal) || !sal.length) return null;
  const stem = (w) => w.replace(/s$/, '');
  const toks = (x) => (String(x || '').toLowerCase().match(/[a-z]{3,}/g) || []).filter((w) => !SAL_STOP.has(w)).map(stem);
  for (const cand of sal.slice(0, 3)) {
    const ct = toks(cand.g); if (!ct.length) continue;
    let bi = -1, bh = 0;
    meanings.forEach((m, i) => {
      if (isDated(m)) return;
      const d = new Set(toks(m.def_en).concat((m.synonyms || []).flatMap(toks)));
      const hits = ct.filter((t) => d.has(t)).length;
      if (hits > bh) { bh = hits; bi = i; }
    });
    if (bi >= 0 && bh >= 1) return { i: bi, n: cand.n }; // أي تطابق واحد مع أشهر معنى كفاية: الترتيب مش بيخمّن
  }
  return null;
}
function attachLabels(meanings, dated) {
  if (!Array.isArray(meanings) || !Array.isArray(dated) || !dated.length) return 0;
  const sets = meanings.map((m) => new Set(labelTokens(m.def_en)));
  let hit = 0;
  for (const s of dated) {
    const st = labelTokens(s.d); if (!st.length) continue;
    let best = -1, bestScore = 0;
    sets.forEach((set, i) => { const n = st.filter((w) => set.has(w)).length / st.length; if (n > bestScore) { bestScore = n; best = i; } });
    if (best < 0 || bestScore < 0.6) continue;
    const m = meanings[best];
    m.labels = Array.from(new Set([...(m.labels || []), ...s.l.map((l) => String(l).toLowerCase())]));
    hit++;
  }
  return hit;
}
function pushDatedLast(meanings) {
  if (!Array.isArray(meanings)) return meanings;
  return meanings.map((m, i) => ({ m, i })).sort((a, b) => (isDated(a.m) ? 1 : 0) - (isDated(b.m) ? 1 : 0) || a.i - b.i).map((x) => x.m);
}
async function refreshLabels(entry) {
  try {
    const hits = attachLabels(entry.meanings, await wikitextLabels(entry.term));
    entry.wlabAt = Date.now();
    if (hits) { entry.meanings = pushDatedLast(entry.meanings); entry.meanings.forEach((m, i) => { m.common = i < 4; }); }
    await saveWord(entry);
  } catch { /* لو فشلت، الصفحة تفضل زي ما هي */ }
}
function buildEntry(term, raw, posOrder) {
  const seen = {}; const fp = FUNCTION_POS[String(term).toLowerCase()];
  const posRank = (pos) => { const p = String(pos).toLowerCase(); if (fp) return p === fp || (fp === 'determiner' && p === 'article') ? 0 : 5; const k = posOrder.indexOf(p); return k < 0 ? 5 : k; };
  const all = raw.meanings.map((m, i) => { seen[m.pos] = (seen[m.pos] || 0) + 1; return { m, i, n: seen[m.pos] }; });
  const ranked = all.map(({ m, i, n }) => ({ m: { pos: m.pos, def_en: m.def_en, def_ar: '', short_ar: '', synonyms: m.synonyms || [], antonyms: m.antonyms || [], labels: m.labels || [], examples: (m.examples || []).map((e) => ({ en: e.en, ar: '' })) },
    score: (n - 1) * 10 + posRank(m.pos) * 3 + i * 0.01 + (m.examples?.length ? 0 : 1) + (isDated(m) ? 40 : 0) })).sort((a, b) => a.score - b.score).map((x) => x.m);
  ranked.forEach((m, i) => { m.common = i < 4; });
  for (const m of ranked.slice(0, 4)) if (!m.examples.length) { const donor = ranked.slice(4).find((o) => o.pos === m.pos && o.examples.length); if (donor) m.examples.push({ ...donor.examples[0], donor: true }); }
  return { term, type: classifyTerm(term), phonetic: raw.phonetic || '', audio: raw.audio || { us: '', uk: '' }, meanings: ranked, source: raw.source, arabicPending: true };
}

let builtIn;
async function builtInEntry(term) {
  if (!builtIn) { try { builtIn = await (await fetch('./data/phrases.json')).json(); } catch { builtIn = {}; } }
  return builtIn[term] || null;
}
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

/* Returns { entry, fromCache, enrich }. `enrich` resolves to the same entry once Arabic + extra examples are filled (and saved). */
let overrides = null;
async function curatedEntry(term) {
  if (!overrides) { try { const m = await import('../data/wordOverrides.js'); overrides = m.WORD_OVERRIDES || {}; } catch { overrides = {}; } }
  return overrides[term] || null;
}
export async function lookupWord(rawTerm, { force = false, light = false } = {}) {
  const term = normalizeTerm(rawTerm);
  if (!term) throw new NotFoundError('Please type a word or phrase.');
  // تصحيح المحتوى اليدوي بيتقدّم على القاموس والترجمة الآلية. تعديل المستخدم بنفسه بيحترم ومش بيتلمس.
  const ov = await curatedEntry(term);
  if (ov) {
    const cached = await getWord(term).catch(() => null);
    const userEdited = (cached?.meanings || []).some((m) => m && m.arUser);
    if (!userEdited) {
      const e = { ...ov, term, type: ov.type || classifyTerm(term), cachedAt: Date.now(), curV: ov.v || 1 };
      if (!cached || cached.curV !== (ov.v || 1)) { try { await saveWord(e); } catch { /* ignore */ } }
      return { entry: e, fromCache: false, enrich: Promise.resolve(e) };
    }
  }
  if (!force) { const cached = await getWord(term); if (cached) {
    // مدخلات اتخزنت أيام ما فلتر الكلمات الحساسة كان بيشيل التعريف الإنجليزي كله: بنجيبها تاني بدل ما تفضل فاضية.
    if (isOnline() && !(cached.meanings || []).some((m) => String(m.def_en || '').trim())) return lookupWord(term, { force: true });
    // Older saved entries kept the dictionary's dated sense first: reorder it in place instead of re-downloading.
    if (cached.meanings?.some((m) => isDated(m))) { cached.meanings = pushDatedLast(cached.meanings); cached.meanings.forEach((m, i) => { m.common = i < 4; }); await saveWord(cached); }
    // لو الترتيب اتغيّر، المعاني اللي بقت في المقدمة ممكن تكون من غير معنى عربي كبير: نعيد التوزيع (من غير ما نلمس اختيار المستخدم).
    // إصلاح المتخزن على القراءة: جلوس ضاع (فاضي) والعربي موجود، أو معنى أساسي من غير جلوس → نعيد التوزيع.
    {
      const ms = cached.meanings || [];
      const noGloss = !ms.some((m) => String(m.short_ar || '').trim());
      const hasAr = ms.some((m) => String(m.def_ar || '').trim());
      if (isOnline() && !ms.some((m) => m.arUser) && ((noGloss && hasAr) || ms.some((m) => m.common && !String(m.short_ar || '').trim()) || ms.some((m) => m.arSrc === 'mt'))) cached.arV = 0;
    }
    // مدخلات اتخزنت قبل ما الراوت ده يتعمل: بنجيب علاماتها مرة واحدة في الخلفية ونعيد ترتيبها.
    if (!cached.wlabAt && (cached.meanings || []).length > 1 && isOnline()) refreshLabels(cached);
    // تنزيل دائم للمعاني القديمة اللي اتخزنت قبل قاعدة المصدر: أي معنى عربي مالوش مصدر معروف جاي من المترجم الآلي، فبيبقى 'mt' ويتحفظ كده.
    let demoted = false;
    for (const m of cached.meanings || []) { if (m.short_ar && !m.arSrc) { m.arSrc = 'mt'; demoted = true; } }
    if (demoted) { cached.arMig = 2; await saveWord(cached); }
    const fp = FUNCTION_POS[term]; const firstPos = String(cached.meanings?.[0]?.pos || '').toLowerCase();
    if (fp && firstPos && firstPos !== fp && !(fp === 'determiner' && firstPos === 'article') && isOnline()) return lookupWord(term, { force: true }); // stale sense order from before the function-word fix
    if ((cached.leadV || 0) !== LEAD_V && (cached.meanings || []).length > 1) { cached.leadGloss = ''; cached.leadTried = 0; cached.leadV = LEAD_V; await saveWord(cached); } // جلوس من نسخة قديمة: يتشال ويتحسب تاني
    const needLead = !cached.leadGloss && !cached.leadTried && (cached.meanings || []).length > 1;
    return { entry: cached, fromCache: true, enrich: (cached.arabicPending || cached.arV !== 2 || cached.exV !== 2 || needLead) && isOnline() ? enrichEntry(cached, { light }) : Promise.resolve(cached) };
  } }
  const local = await builtInEntry(term);
  if (local) { const e = { ...local, term, type: local.type || classifyTerm(term), cachedAt: Date.now() }; await saveWord(e); return { entry: e, fromCache: false, enrich: Promise.resolve(e) }; }
  if (!isOnline()) throw new OfflineError();
  const posP = partOfSpeechOrder(term);
  const labelsP = wikitextLabels(term); // طلب واحد للكلمة (مش لكل معنى)، وبيروح الكاش 7 أيام
  let raw = null, failures = 0, tried = 0;
  for (const id of chain) {
    const p = providers.get(id); if (!p) continue; tried++;
    try { raw = await p.lookup(term); if (raw && raw.meanings.length) break; raw = null; }
    catch (e) { failures++; console.warn('[dictionary]', p.name, 'failed:', e.message); }
  }
  if (!raw) {
    if (failures === tried) throw new Error('Could not reach the dictionary services. Check your connection and try again.');
    throw new NotFoundError('No results found.');
  }
  const dated = await labelsP;
  const hits = attachLabels(raw.meanings, dated);
  const entry = rankMeanings(buildEntry(term, raw, await posP));
  entry.wlabAt = hits ? Date.now() : 0;
  entry.cachedAt = Date.now(); await saveWord(entry);
  return { entry, fromCache: false, enrich: enrichEntry(entry, { light }) };
}

// A word or phrase no dictionary has (for example "dark vision"): keep it as a simple entry with the Arabic he searched for.
export async function entryFromTranslation(term, arabic) {
  term = normalizeTerm(term); const cached = await getWord(term); if (cached) return { entry: cached, fromCache: true, enrich: Promise.resolve(cached) };
  const entry = { term, type: classifyTerm(term), phonetic: '', audio: { us: '', uk: '' }, source: 'translation', arV: 2, exV: 2, cachedAt: Date.now(),
    meanings: [{ pos: '', def_en: 'No dictionary entry was found. This is the translation.', short_ar: arabic, arSrc: 'mt', def_ar: '', examples: [], synonyms: [], common: true }] };
  await saveWord(entry); return { entry, fromCache: false, enrich: Promise.resolve(entry) };
}

async function enrichEntry(entry, { light = false } = {}) {
  try {
    // light = ضغطة كلمة في نص: المعنى القاموسي بس (بدون أمثلة ولا ترجمة تعريفات)، والباقي بيكمل لما تتفتح صفحة الكلمة.
    if (!isBlocked('translate') && (!entry.leadGloss && !entry.leadTried || (entry.leadV || 0) !== LEAD_V) && entry.meanings.length > 1) { try { await withTimeout(leadByGloss(entry), 8000); } catch { /* الترتيب يفضل زي ما هو */ } await saveWord(entry); }
    if (light) { await withTimeout(fillArabic(entry, { onlyCommon: true, glossOnly: true }), 12000).catch(() => entry); await saveWord(entry); return entry; }
    const lacking = entry.meanings.filter((m) => m.common && !m.examples.length);
    const exP = lacking.length ? withTimeout(fetchExamples(entry.term), 5000).catch(() => []) : Promise.resolve([]);
    const arP = withTimeout(fillArabic(entry, { onlyCommon: true }), 12000).catch(() => entry);
    const exs = await exP;
    const used = new Set();
    for (const m of lacking) { const hit = exs.find((x) => !used.has(x) && x.pos === String(m.pos).toLowerCase()) || exs.find((x) => !used.has(x)); if (hit) { used.add(hit); m.examples.push({ en: hit.en, ar: '' }); } }
    await arP; await fillArabic(entry, { onlyCommon: true }).catch(() => {});
  } catch (e) { console.warn('[enrich]', e); }
  await saveWord(entry); return entry;
}

// Adds Arabic (short meaning + explanation + example translations). Cached; safe to call repeatedly.
// المعنى الأساسي مش أول تعريف في القاموس: بنجيب أشهر ترجمة للكلمة من القاموس (أعلى درجة)،
// وبعدين نقدّم المعنى اللي الترجمة دي بتخصه، فالجلوس الكبير والتعريف بيبقوا متطابقين بالبناء مش بقاعدة رفض.
const LEAD_V = 2; // نسخة خوارزمية اختيار الجلوس الكبير: لو اتغيرت، أي جلوس متخزن من نسخة قديمة يتحسب من جديد
// المعنى الأساسي مش أول تعريف في القاموس، وترتيب الويكي أصلاً اشتقاقي (تاريخي) فمش دليل على الاستخدام.
// الترتيب بقى من عرض الترجمات (بيشتغل من غير جوجل)، وجوجل بقى بيدّي الجلوس العربي بس.
async function leadByGloss(entry) {
  if (!entry || !Array.isArray(entry.meanings) || entry.meanings.length < 2) return null;
  if ((entry.leadV || 0) !== LEAD_V) { entry.leadGloss = ''; entry.leadTried = 0; entry.leadV = LEAD_V; }
  // ١) الترتيب: أشهر معنى حسب عدد اللغات اللي مترجمة المعنى ده في الويكي.
  let moved = false;
  if ((entry.salV || 0) !== LEAD_V) {
    try {
      const best = bestBySalience(entry.meanings, await wikitextSal(entry.term));
      entry.salV = LEAD_V;
      if (best && best.i > 0) { const m = entry.meanings.splice(best.i, 1)[0]; entry.meanings.unshift(m); moved = true; entry.meanings.forEach((x, i) => { x.common = i < 4; }); }
    } catch { /* مفيش بيانات عرض ترجمات: نسيب ترتيب القاموس */ }
  }
  // ٢) الجلوس العربي من جوجل (لو الراوت شغال). لو الترتيب اتحسب فوق، جوجل مش بيرجع يغيّره.
  let sn = null; try { sn = await senses(entry.term, 'ar'); } catch { sn = null; }
  if (!sn || !sn.pos) return null; // جوجل مقفول: الترتيب صح والجلوس بيفضل فاضي لحد ما يرجع (ولا ترجمة آلية في السطر الكبير)
  let domList = null, domScore = -1;
  for (const pos of Object.keys(sn.pos)) {
    const list = (sn.pos[pos] || []).filter((g) => g && g.gloss);
    if (!list.length) continue;
    const topScore = Math.max(...list.map((g) => g.score || 0));
    if (topScore > domScore) { domScore = topScore; domList = list; }
  }
  if (!domList) { if (!moved) entry.leadTried = 1; return null; }
  const words = (x) => String(x || '').toLowerCase().match(/[a-z]{3,}/g) || [];
  let best = -1, bestHits = 0, top = null;
  for (const cand of domList.slice(0, 3)) {
    entry.meanings.forEach((m, i) => {
      if (isDated(m)) return;
      if (moved && i > 0) return; // الترتيب محسوم من عرض الترجمات
      const def = new Set(words(m.def_en).concat((m.synonyms || []).flatMap(words)));
      const hits = (cand.rev || []).filter((r) => r !== entry.term.toLowerCase() && def.has(r)).length;
      if (hits > bestHits) { bestHits = hits; best = i; top = cand; }
    });
    if (best >= 0) break;
  }
  if (best < 0 || !bestHits) { if (!moved) entry.leadTried = 1; return null; }
  const m = best === 0 ? entry.meanings[0] : entry.meanings.splice(best, 1)[0];
  if (best > 0) entry.meanings.unshift(m);
  m.short_ar = top.gloss; m.arSrc = 'dict'; entry.leadGloss = top.gloss;
  entry.meanings.forEach((x, i) => { x.common = i < 4; });
  return top.gloss;
}
// عربي الويكي نفسه لكل معنى: بيتقرا من نفس رد wlab ({{t|ar|...}} جوه بلوك كل معنى)، فمش بيكلّف نداء زيادة
// وبيشتغل وجوجل وميمزوري واقفين. ده جلوس قاموسي (arSrc='dict') مش ترجمة آلية.
function bestSalForMeaning(m, sal) {
  const stem = (w) => w.replace(/s$/, '');
  const toks = (x) => (String(x || '').toLowerCase().match(/[a-z]{3,}/g) || []).filter((w) => !SAL_STOP.has(w)).map(stem);
  const d = new Set(toks(m.def_en).concat((m.synonyms || []).flatMap(toks)));
  let best = null, bh = 0;
  for (const cand of sal) {
    const ct = toks(cand.g); if (!ct.length) continue;
    const hits = ct.filter((x) => d.has(x)).length;
    if (hits > bh) { bh = hits; best = cand; }
  }
  return bh >= 1 ? best : null;
}
async function wiktArabicGlosses(entry) {
  let sal = [];
  try { sal = await wikitextSal(entry.term); } catch { return 0; }
  if (!Array.isArray(sal) || !sal.length) return 0;
  let n = 0;
  for (const m of entry.meanings) {
    if (m.arUser || String(m.short_ar || '').trim()) continue;
    const hit = bestSalForMeaning(m, sal);
    if (hit && Array.isArray(hit.ar) && hit.ar.length) { m.short_ar = hit.ar[0]; m.arSrc = 'dict'; n++; }
  }
  if (n && !entry.leadGloss) {
    const lead = entry.meanings[0];
    if (lead && lead.arSrc === 'dict' && String(lead.short_ar || '').trim()) entry.leadGloss = lead.short_ar;
  }
  return n;
}
export async function fillArabic(entry, opts = {}) {
  // وضع التوفير: مفيش تعريب تلقائي — الزر اليدوي بس هو اللي بيبعت force.
  if (!opts.force && isBlocked('translate')) return entry;
  if (opts.force) setForceTranslate(true);
  try { return await fillArabicRun(entry, opts); } finally { if (opts.force) setForceTranslate(false); }
}
async function fillArabicRun(entry, { onlyCommon = false, glossOnly = false } = {}) {
  if (!isOnline()) return entry;
  // الخدمة مشغولة (429 من البروكسي): مفيش فايدة من أي نداء دلوقتي، فبنرجع فورًا والشاشة بتقول «الخدمة مشغولة».
  // جوجل محجوب؟ بنكمل بالمزوّد البديل بدل ما نقف مكانا؛ «مشغولة» تظهر بس لو مفيش عربي جاي خالص.
  const googleDown = serviceBusyMs() > 0;
  entry.arBusy = false;
  // الترتيب بيتظبط قبل أي تعريب: المعنى اللي بيخص أشهر ترجمة يبقى الأول.
  if (entry.meanings.length > 1) { try { await leadByGloss(entry); } catch { /* الترتيب يفضل زي ما هو */ } }
  // عربي الويكي قبل أي مزوّد: معنى عنده ترجمة عربي في الويكي بياخدها كجلوس قاموسي، حتى لو الاتنين واقفين.
  try { await wiktArabicGlosses(entry); } catch { /* لو فشل، بنكمّل بالمزوّدين */ }
  if (entry.arV !== 2) { // new, sense-aware Arabic: replaces any older one-word-fits-all translation
    const multi = /\s/.test(entry.term.trim());
    const picks = multi ? entry.meanings.map((m, i) => ({ gloss: i === 0 ? m.short_ar : '', src: 'dict' })) : await arabicGlossPicks(entry.term, entry.meanings);
    const glosses = picks ? picks.map((x) => x.gloss) : null;
    let mtIdx = -1;
    if (multi && glosses[0] === '' && entry.meanings.length) { glosses[0] = await translateToArabic(entry.term); mtIdx = 0; } // phrases: one whole-phrase translation for the first meaning
    // arSrc = مصدر المعنى العربي: 'dict' قاموس، 'mt' ترجمة آلية (بتظهر بس وهي معلَّمة بشارة «آلية» في نفس السطر).
    // ممنوع نمسح جلوس متخزن بجلوس فاضي، وممنوع نعلّم المدخل إنه خلص وهو لسه من غير جلوس.
    let got = 0;
    if (glosses) {
      entry.meanings.forEach((m, i) => {
        if (m.arUser) return;
        if (picks && picks[i]) m.arMatch = picks[i].src;
        const g = String(glosses[i] || '').trim();
        if (!g) return;
        const src = multi ? (i === mtIdx ? 'mt' : '') : ((picks[i] && picks[i].src) === 'mt' ? 'mt' : 'dict');
        // جلوس القاموس ما بيتبدّلش بترجمة آلية؛ والآلي بيتبدّل بجلوس قاموس أول ما يجي.
        if (m.arSrc === 'dict' && src === 'mt') return;
        m.short_ar = g;
        m.arSrc = multi ? (i === mtIdx ? 'mt' : '') : ((picks[i] && picks[i].src) === 'mt' ? 'mt' : 'dict');
        got++;
      });
      const best = glosses.find(Boolean);
      if (best) entry.translation_ar = best;
    }
    // جوجل رجع فاضي (أو الراوت مقفول) والسطر الكبير لسه من غير جلوس: بنحط ترجمة MyMemory، معلَّمة 'mt'
    // عشان تتعرف على إنها آلية من أول نظرة، ومسموح لجلوس القاموس إنه يبدّلها بعدين.
    const lead = entry.meanings[0];
    if (lead && !lead.arUser && !String(lead.short_ar || '').trim() && isOnline()) {
      try {
        const mt = String((await translateToArabic(entry.term)) || '').trim();
        if (mt && mt.toLowerCase() !== String(entry.term).toLowerCase()) { lead.short_ar = mt; lead.arSrc = 'mt'; if (!entry.translation_ar) entry.translation_ar = mt; got++; }
      } catch { /* مفيش ترجمة آلية كمان: السطر بيفضل فاضي بدل ما نكتب حاجة غلط */ }
    }
    if (got) entry.arV = 2; // مفيش حاجة رجعت = يفضل مفتوح ويحاول تاني
    // مرشحين البيكر (٣ بحد أقصى) بيتخزنوا مع المعنى، وبعدها المستخدم بيختار بنفسه.
    if (!multi) { await Promise.all(entry.meanings.map(async (m) => { if (m.arUser || (m.arCands && m.arCands.length)) return; try { const c = await glossCandidates(entry.term, m, 'ar', 3); if (c.length) m.arCands = c; } catch { /* البيكر هيجيبهم وقت الحاجة */ } })); }
  }
  if (glossOnly) { entry.arabicPending = true; return entry; }
  if (entry.exV !== 2) { entry.meanings.forEach((m) => { m.def_ar = ''; m.examples.forEach((ex) => { ex.ar = ''; }); }); entry.exV = 2; } // older sentence translations were not reliable: redo them once
  const targets = entry.meanings.filter((m) => (!onlyCommon || m.common));
  // كل التعريفات والأمثلة بتتبعت في نداء واحد بدل نداء لكل معنى ونداء لكل مثال.
  const slots = []; const texts = [];
  for (const m of targets) {
    if (!m.def_ar && m.def_en) { slots.push({ m, kind: 'def' }); texts.push(m.def_en); }
    for (const ex of m.examples) if (!ex.ar && ex.en) { slots.push({ m, kind: 'ex', ex }); texts.push(ex.en); }
  }
  if (texts.length) {
    const ar = await translateBatch(texts, 'ar').catch(() => []);
    ar.forEach((v, i) => { const s = slots[i]; if (!v || !s) return; if (s.kind === 'def') s.m.def_ar = v; else s.ex.ar = v; });
  }
  // (٤)(٥) التعريف العربي المترجم هو المعنى: بيملأ الفراغ لما مفيش جلوس، وبيشيل ترجمة المزوّد للكلمة الواحدة.
  for (const m of entry.meanings) {
    if (m.arUser) continue; // اختيار المستخدم بنفسه ما بيتلمسش
    const da = String(m.def_ar || '').trim();
    if (!da) continue;
    const sh = String(m.short_ar || '').trim();
    if (!sh || m.arSrc === 'mt') { m.short_ar = da; m.arSrc = 'dict'; m.arFromDef = true; }
  }
  entry.arBusy = googleDown && entry.meanings.some((m) => m.common && !m.def_ar);
  // «ناقص عربي» يعني المعاني الظاهرة بس (الأربعة الأوائل). المعاني المطوية بتترجم لما المستخدم يفتحها،
  // فمينفعش وجودها من غير ترجمة يخلّي الصفحة تقول «ناقص» للأبد أو تعيد المحاولة كل فتحة.
  entry.arabicPending = entry.arV !== 2 || entry.meanings.some((m) => m.common && m.def_en && !m.def_ar);
  return entry;
}
// ترجمة المعاني اللي بتظهر لما يفتح «اعرض كل معاني القاموس»: دفعة محدودة كل مرة، مش الـ38 كلهم في ضغطة.
export async function fillMore(entry, { limit = 12 } = {}) {
  if (!isOnline() || !entry || !Array.isArray(entry.meanings)) return 0;
  const slots = []; const texts = [];
  for (const m of entry.meanings) {
    if (slots.length >= limit) break;
    if (!m.def_ar && m.def_en) { slots.push({ m, kind: 'def' }); texts.push(m.def_en); }
    for (const ex of m.examples) { if (slots.length >= limit) break; if (!ex.ar && ex.en) { slots.push({ m, kind: 'ex', ex }); texts.push(ex.en); } }
  }
  if (!texts.length) return 0;
  const ar = await translateBatch(texts, 'ar').catch(() => []);
  let n = 0;
  ar.forEach((v, i) => { const s = slots[i]; if (!v || !s) return; if (s.kind === 'def') s.m.def_ar = v; else s.ex.ar = v; n++; });
  if (n) await saveWord(entry);
  return n;
}
export async function saveEntry(entry) { await saveWord(entry); }
