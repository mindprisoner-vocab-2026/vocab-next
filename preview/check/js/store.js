import { setAccent, setAccentDe } from '../services/speechService.js';
import { orderDue, smartSessionSize, modelBoost } from '../services/reviewOrder.js';
import { getWL, setWL } from './wlang.js';
import { detectLang } from '../services/wordLang.js';
// Domain logic on top of IndexedDB: lists, learning states, notes, settings, activity, stats, backup.
import { dbGet, dbAll, dbPut, dbDelete, dbClear, storeNames } from './db.js';
import { isSensitiveTerm, hasSensitive } from '../data/sensitive.js';
import { uid, todayKey, normalizeTerm, rankMeanings, arDays } from './utils.js';
import { t, fmtDate } from './i18n.js';

export const bus = new EventTarget();
export const notifyChange = () => bus.dispatchEvent(new Event('change'));

/* ---------- settings ---------- */
export const DEFAULT_SETTINGS = {
  accent: 'us', palette: 'blue', learnThreshold: 3, theme: 'auto', font: 'system', fontAr: 'system', fs: 100, custom: null,
  preset: '', fontSet: 'system', icons: 'line', bg: 'none', tx: 'smooth', myThemes: [], myId: '',
  radius: 'balanced', density: 'cozy', motion: 'on', knownWordsInText: false,
  reviewSchedules: [], notifications: false, wotd: { on: false, time: '09:00' }, dailyGoalWords: 5, dayOff: null,
  docTheme: 'default', eye: { dim: 0, warm: 0, paper: false, lh: 'normal', tx: 0 }, meaningLang: 'ui',
  // العالم: كل لغة ليها إعداداتها لوحدها. 'ar' | 'en' | 'de'
  world: 'ar', accentDe: 'de-DE', docThemeDe: 'default', meaningLangDe: 'ui', worldThemeDe: '', accentFr: 'fr-FR', docThemeFr: 'default', meaningLangFr: 'ui', worldThemeFr: '', // 'ui' = لغة المعاني تتبع لغة الواجهة، 'ar' = عربي دائمًا
};
let settingsCache = null;
export async function getSettings() {
  if (!settingsCache) { const row = await dbGet('kv', 'settings'); settingsCache = { ...DEFAULT_SETTINGS, ...(row?.value || {}) }; if (settingsCache.accent === 'in') { settingsCache.accent = 'us'; dbPut('kv', { key: 'settings', value: settingsCache }).catch(() => {}); } setAccent(settingsCache.accent); setAccentDe(settingsCache.accentDe || 'de-DE'); }
  return settingsCache;
}
// تاب تاني ممكن يكون لسه شايل إعدادات قديمة في الذاكرة ويكتبها فوق الجديدة،
// فبنقرا المحفوظ الحقيقي قبل الدمج، وبنبلّغ التابات التانية تسيب الكاش.
const SC = (typeof BroadcastChannel === 'function') ? new BroadcastChannel('kalima-settings') : null;
if (SC) SC.onmessage = (e) => { if (e.data === 'settings') settingsCache = null; };
export async function saveSettings(patch) {
  const stored = (await dbGet('kv', 'settings'))?.value || {};
  const s = { ...DEFAULT_SETTINGS, ...stored, ...patch };
  settingsCache = s; if (patch.accent) setAccent(patch.accent); if (patch.accentDe) setAccentDe(patch.accentDe); await dbPut('kv', { key: 'settings', value: s }); try { SC && SC.postMessage('settings'); } catch { /* ignore */ } notifyChange(); return s;
}
// إعدادات العالم الحالي: الألماني ليه مفاتيحه، والباقي زي ما هو.
export const worldOf = (s) => (s && s.world === 'en' ? 'en' : 'ar'); // العالم دلوقتي: عربي (الواجهة) أو إنجليزي (عالم التعلّم)
export function worldSettings(s) {
  if (worldOf(s) === 'de') return { world: 'de', accent: s.accentDe || 'de-DE', docTheme: s.docThemeDe || 'default', meaningLang: s.meaningLangDe || 'ui', worldTheme: s.worldThemeDe || '' };
  if (worldOf(s) === 'fr') return { world: 'fr', accent: s.accentFr || 'fr-FR', docTheme: s.docThemeFr || 'default', meaningLang: s.meaningLangFr || 'ui', worldTheme: s.worldThemeFr || '' };
  return { world: worldOf(s), accent: s.accent, docTheme: s.docTheme, meaningLang: s.meaningLang, worldTheme: s.worldTheme || '' };
}
export const kvGet = async (key) => (await dbGet('kv', key))?.value;
export const kvSet = (key, value) => dbPut('kv', { key, value });
// Sentences the user met a word in (from Document). { s: sentence, w: the word as written }. Kept in the kv store, so backup/restore includes them.
const ctxKey = (term) => 'ctx:' + String(term).toLowerCase().trim();
export async function getContexts(term) { const v = await kvGet(ctxKey(term)); return Array.isArray(v) ? v : []; }
export async function addContext(term, sentence, word) {
  const s = String(sentence || '').replace(/\s+/g, ' ').trim().slice(0, 300); if (!s) return false;
  const list = await getContexts(term); if (list.some((x) => x.s === s)) return false;
  list.unshift({ s, w: String(word || term), at: Date.now() }); await kvSet(ctxKey(term), list.slice(0, 5)); return true;
}
export async function removeContext(term, sentence) {
  const list = (await getContexts(term)).filter((x) => x.s !== sentence); await kvSet(ctxKey(term), list);
  // بنسجل الشيل، عشان استرجاع جمل السياق ما يرجّعش جملة شالها المستخدم بنفسه
  try { const t = String(term).toLowerCase().trim() + '||' + String(sentence || '').toLowerCase().trim();
    const r = (await kvGet('ctx:removed')) || []; if (Array.isArray(r) && !r.includes(t)) { r.push(t); await kvSet('ctx:removed', r.slice(-300)); } } catch { /* ignore */ }
}

/* ---------- my texts: every text he pastes or scans, so a word can show where he met it ---------- */
// Kept small and local: the last 40 texts, 6000 characters each. Nothing leaves the device.
const TEXTS_KEY = 'texts:v1';
const TEXT_CAP = 40;
const TEXT_MAX = 6000;
// ذيل المستند: آخر ٢٠٠٠ حرف بتتحفظ مع النص كمان، عشان كلمة في آخر مستند طويل تلاقي جملتها
// بدل ما تتقص عند ٦٠٠٠ حرف. السقف (٤٠ سجل) زي ما هو.
const TEXT_TAIL = 2000;
const sentenceParts = (t) => String(t).match(/[^.!?؟\n]+[.!?؟]*/g) || [];
const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// key = مفتاح المستند (اللينك أو اسم الملف). نفس المستند بيستبدل سجله بدل ما يضيف سجل جديد كل مرة،
// وإلا «حمّل الباقي» في مستند طويل كان بياكل ٣-٤ أماكن من الـ٤٠ ويطرد نصوص قديمة.
export async function addText(text, key = '') {
  const full = String(text || '').replace(/\s+/g, ' ').trim();
  if (full.length < 12) return false;
  const t = full.slice(0, TEXT_MAX);
  const tail = full.length > TEXT_MAX ? full.slice(-TEXT_TAIL) : '';
  const k = String(key || '').trim().slice(0, 300);
  const list = (await kvGet(TEXTS_KEY)) || [];
  const same = (x) => x && x.t === t && (x.tail || '') === tail;
  const i = k ? list.findIndex((x) => x && x.k === k) : -1;
  if (i >= 0) {
    if (same(list[i])) return false; // نفس المستند ونفس المحتوى: مفيش حاجة تتغير
    list.splice(i, 1);
  } else if (list.some(same)) return false;
  list.unshift({ t, ...(tail ? { tail } : {}), ...(k ? { k } : {}), at: Date.now() });
  await kvSet(TEXTS_KEY, list.slice(0, TEXT_CAP));
  return true;
}
// Sentences from his own texts that contain the word (any simple form: -s, -ed, -ing).
export async function sentencesWith(term, limit = 3) {
  const key = String(term || '').toLowerCase().trim();
  if (key.length < 2) return [];
  let re; try { re = new RegExp('(^|[^\\p{L}])' + escRe(key) + '[\\p{L}]*', 'iu'); } catch { return []; }
  const list = (await kvGet(TEXTS_KEY)) || [];
  const out = []; const seen = new Set();
  for (const item of list) {
    // بنقرا الصدر والذيل: النص الطويل بيتخزن أول ٦٠٠٠ حرف + آخر ٢٠٠٠ حرف.
    for (const part of [item.t, item.tail]) {
      if (!part) continue;
      for (const raw of sentenceParts(part)) {
        const sent = raw.trim(); if (!sent || sent.length > 300) continue;
        if (!re.test(sent)) continue;
        const k = sent.toLowerCase(); if (seen.has(k)) continue;
        seen.add(k); out.push({ s: sent, at: item.at });
        if (out.length >= limit) return out;
      }
    }
  }
  return out;
}
export async function textCount() { return ((await kvGet(TEXTS_KEY)) || []).length; }

/* ---------- words (cached dictionary entries) ---------- */
// أمثلة فيها كلمات حساسة بتتشال من أي كلمة، والكلمة الحساسة نفسها ملهاش صورة.
export function cleanEntry(e) {
  if (!e || !Array.isArray(e.meanings)) return e;
  // Synonyms come deduped from the provider now, but entries cached before that fix still hold repeats.
  // Normalize here (read + save path) so the stored row is fixed, not just what the card draws.
  for (const m of e.meanings) if (Array.isArray(m.synonyms)) {
    const seen = new Set();
    m.synonyms = m.synonyms.map((x) => String(x || '').trim()).filter((x) => { const k = x.toLowerCase(); if (!x || seen.has(k)) return false; seen.add(k); return true; });
  }
  for (const m of e.meanings) if (Array.isArray(m.examples)) m.examples = m.examples.filter((x) => !hasSensitive((x && (x.en || x.ar)) || (typeof x === 'string' ? x : '')) && !hasSensitive(x && x.en) && !hasSensitive(x && x.ar));
  const bad = isSensitiveTerm(e.term);
  // الكلمة الحساسة: الكلمة ومعناها بيظهروا (زي ما data/sensitive.js بيقول)، اللي بيتشال الأمثلة والمترادفات والصور.
  // زمان كان التعريف الإنجليزي كله بيتشال كمان، فالكلمة كانت تطلع معاني فاضية وترجمة آلية لوحدها (arse / areola).
  for (const m of e.meanings) {
    if (!bad && hasSensitive(m.def_en)) m.def_en = '';
    const hasDef = !!String(m.def_en || '').trim();
    if (bad || !hasDef || hasSensitive(m.def_en)) { m.examples = []; m.synonyms = (m.synonyms || []).filter((x) => !hasSensitive(x)); }
    // ترجمة آلية من غير تعريف أصلي مالهاش لازمة: مبتتعرضش لوحدها.
    if (!hasDef && m.arSrc === 'mt' && !m.arUser) { m.short_ar = ''; m.def_ar = ''; }
  }
  // صف مش فيه أي حاجة تتعرض (تعريف اتشال أو عربي اتشال): بيتشال والقايمة بتترقّم من جديد.
  const keep = e.meanings.filter((m) => String(m.def_en || '').trim() || String(m.def_ar || m.short_ar || '').trim());
  if (keep.length && keep.length !== e.meanings.length) { e.meanings = keep; e.meanings.forEach((m, i) => { m.common = i < 4; }); }
  if (bad) e.mainImage = null;
  return e;
}
export const getWord = async (term) => cleanEntry(rankMeanings(await dbGet('words', normalizeTerm(term))));
// كلمة فاضية أو بلا حروف خالص مش كلمة: ممنوع تدخل المخزن أصلاً.
const usableTerm = (t) => { const v = String(t || '').trim(); return !!v && /[A-Za-z\u0600-\u06FF]/.test(v); };
export const isUsableTerm = usableTerm;
export const saveWord = (entry) => (usableTerm(entry && entry.term) ? dbPut('words', rankMeanings(cleanEntry(entry))) : Promise.resolve(null));
// تنضيف الكلمات البايظة اللي دخلت قبل الحماية: كلمة فاضية أو بلا حروف + حالتها.
export async function purgeBadTerms() {
  const done = await kvGet('badTermsPurgeV'); if (done === 1) return 0;
  const words = await dbAll('words').catch(() => []); const states = await dbAll('states').catch(() => []);
  let n = 0;
  for (const w of words) { if (!usableTerm(w && w.term)) { await dbDelete('words', w.term).catch(() => {}); n++; } }
  for (const st of states) { if (!usableTerm(st && st.term)) await dbDelete('states', st.term).catch(() => {}); }
  await kvSet('badTermsPurgeV', 1);
  return n;
}
// تنضيف مرة واحدة: صور محفوظة وصور مولّدة وصور المستخدم لأي كلمة حساسة بتتشال من القاموس والكاش.
export async function purgeSensitive() {
  const done = await kvGet('sensitivePurgeV'); if (done === 1) return { words: 0, images: 0, own: 0, examples: 0 };
  let words = 0, images = 0, own = 0, examples = 0;
  for (const w of await dbAll('words')) {
    let ch = false;
    if (isSensitiveTerm(w.term) && w.mainImage) { w.mainImage = null; ch = true; }
    for (const m of w.meanings || []) { const b = (m.examples || []).length; if (b) { m.examples = m.examples.filter((x) => !hasSensitive(x && x.en) && !hasSensitive(x && x.ar) && !(typeof x === 'string' && hasSensitive(x))); if (m.examples.length !== b) { examples += b - m.examples.length; ch = true; } } }
    if (ch) { await dbPut('words', w); words++; }
  }
  for (const r of await dbAll('images')) if (isSensitiveTerm(r.term)) { await dbDelete('images', r.key); images++; }
  for (const w of await dbAll('words')) if (isSensitiveTerm(w.term) && await kvGet('photo:' + w.term)) { await dbDelete('kv', 'photo:' + w.term); own++; }
  const dc = (await kvGet('distractorImages')) || {}; for (const k of Object.keys(dc)) if (isSensitiveTerm(k)) delete dc[k];
  await kvSet('distractorImages', dc); await kvSet('sensitivePurgeV', 1);
  return { words, images, own, examples };
}
export const getAllWords = () => dbAll('words');

/* ---------- lists ---------- */
// Lists keep a manual order (l.order). Older lists without one get it assigned once, oldest first.
export async function getLists() {
  const rows = await dbAll('lists');
  if (!rows.length) return [];
  if (rows.some((l) => !Number.isFinite(l.order))) {
    rows.sort((a, b) => a.createdAt - b.createdAt).forEach((l, i) => { l.order = i; });
    for (const l of rows) await dbPut('lists', l);
  }
  return rows.sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
}
export const getList = (id) => dbGet('lists', id);
export async function nextListOrder() { return (await getLists()).reduce((m, l) => Math.max(m, l.order ?? -1), -1) + 1; }
export async function createList(name) {
  name = String(name || '').trim();
  if (!name) throw new Error('Please enter a list name.');
  const list = { id: uid(), name, terms: [], createdAt: Date.now(), order: await nextListOrder() };
  await dbPut('lists', list); notifyChange(); return list;
}
export async function renameList(id, name) {
  const l = await dbGet('lists', id); name = String(name || '').trim();
  if (!l || !name) return; l.name = name; await dbPut('lists', l); notifyChange();
}
export async function deleteList(id) { await dbDelete('lists', id); notifyChange(); }
export async function setListOrder(ids) {
  for (let i = 0; i < ids.length; i++) { const l = await dbGet('lists', ids[i]); if (l) { l.order = i; await dbPut('lists', l); } }
  notifyChange();
}
// Move one list one place up (-1) or down (+1). Returns false when it is already at the edge.
export async function moveList(id, dir) {
  const ls = await getLists(); const i = ls.findIndex((l) => l.id === id); const j = i + dir;
  if (i < 0 || j < 0 || j >= ls.length) return false;
  const ids = ls.map((l) => l.id); [ids[i], ids[j]] = [ids[j], ids[i]]; await setListOrder(ids); return true;
}
export async function sortListsByName() {
  const ls = (await getLists()).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  await setListOrder(ls.map((l) => l.id));
}
export async function duplicateList(id) {
  const l = await dbGet('lists', id); if (!l) return null;
  const copy = { id: uid(), name: l.name + ' (copy)', terms: [...l.terms], createdAt: Date.now(), order: await nextListOrder() };
  for (const t of copy.terms) await ensureState(t);
  await dbPut('lists', copy); notifyChange(); return copy;
}
export async function addTermsToList(id, terms) {
  const l = await dbGet('lists', id); if (!l) return 0; let added = 0;
  for (const raw of terms) {
    const t = normalizeTerm(raw); if (!t) continue;
    if (!l.terms.includes(t)) { l.terms.push(t); added++; }
    try { if (!getWL(t)) setWL(t, await detectLang(t)); } catch { /* لغة الكلمة مش حرجة: بنكمّل */ } // لغة الكلمة تتخزن معاها وقت الإضافة
    await ensureState(t);
  }
  await dbPut('lists', l);
  // سجل النشاط مش جزء من حفظ الكلمات: لو فشل لوحده، الكلمات اتحفظت خلاص وما ينفعش نبلّغ المستخدم بفشل.
  if (added) { try { await logActivity(0, added); } catch { /* الكلمات محفوظة */ } }
  notifyChange(); return added;
}
export async function removeTermFromList(id, term) {
  const l = await dbGet('lists', id); if (!l) return;
  l.terms = l.terms.filter((t) => t !== term); await dbPut('lists', l); notifyChange();
}
export async function removeTermsFromList(id, terms) {
  const l = await dbGet('lists', id); if (!l) return 0;
  const drop = new Set(terms.map(normalizeTerm)); const before = l.terms.length;
  l.terms = l.terms.filter((t) => !drop.has(t)); await dbPut('lists', l); notifyChange(); return before - l.terms.length;
}
// Swap a word with its neighbour inside one list. dir: -1 up, +1 down.
export async function moveTerm(id, term, dir) {
  const l = await dbGet('lists', id); if (!l) return false;
  const i = l.terms.indexOf(term); const j = i + dir;
  if (i < 0 || j < 0 || j >= l.terms.length) return false;
  [l.terms[i], l.terms[j]] = [l.terms[j], l.terms[i]]; await dbPut('lists', l); notifyChange(); return true;
}
export async function sortListTerms(id, mode) {
  const l = await dbGet('lists', id); if (!l) return;
  if (mode === 'az' || mode === 'za') {
    l.terms.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    if (mode === 'za') l.terms.reverse();
  } else if (mode === 'status') {
    const rank = async (t) => { const s = await ensureState(t); return s.status === 'learned' ? 2 : (s.lastReviewed ? 1 : 0); };
    const pairs = []; for (const t of l.terms) pairs.push([t, await rank(t)]);
    pairs.sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])); l.terms = pairs.map((p) => p[0]);
  } else return;
  await dbPut('lists', l); notifyChange();
}
// نقل كلمات بين قايمتين. بيرجع نتيجة مفصّلة بدل رقم، لأن «صفر» ممكن يعني حاجتين مختلفتين:
// الوجهة مش موجودة (ما ينفعش نمسح من المصدر) أو الكلمات كانت موجودة فيها أصلاً (المسح تمام).
export async function moveTermsToList(fromId, toId, terms) {
  if (!toId || fromId === toId) return { ok: false, reason: 'same', moved: 0 };
  const to = await dbGet('lists', toId);
  if (!to) return { ok: false, reason: 'missing', moved: 0 }; // الوجهة اتمسحت في تبويب تاني: المصدر يفضل زي ما هو
  const from = await dbGet('lists', fromId);
  if (!from) return { ok: false, reason: 'no_source', moved: 0 };
  const want = terms.map(normalizeTerm).filter(Boolean);
  if (!want.length) return { ok: false, reason: 'empty', moved: 0 };
  const alreadyThere = want.filter((t) => to.terms.includes(t)).length;
  await addTermsToList(toId, want);
  // ما نمسحش من المصدر غير لما نتأكد إن الكلمات فعلاً في الوجهة.
  const after = await dbGet('lists', toId);
  const landed = after ? want.filter((t) => after.terms.includes(t)) : [];
  if (landed.length !== want.length) return { ok: false, reason: 'verify_failed', moved: 0, alreadyThere };
  await removeTermsFromList(fromId, want);
  return { ok: true, moved: landed.length, alreadyThere, total: want.length };
}
// Rename/fix the spelling of a saved word: carries its schedule, note and sentences over to the new spelling.
export async function editTerm(listId, oldTerm, newTerm) {
  const from = normalizeTerm(oldTerm); const to = normalizeTerm(newTerm);
  const l = await dbGet('lists', listId); if (!l || !to) return false;
  const i = l.terms.indexOf(from); if (i < 0) return false;
  if (to !== from && l.terms.includes(to)) l.terms.splice(i, 1); else l.terms[i] = to;
  await dbPut('lists', l);
  if (to !== from) {
    // التهجئة القديمة لو لسه موجودة في قايمة تانية، ما ينفعش ننقل حالتها ونمسحها: القايمة التانية
    // كانت الكلمة تظهر فيها كأنها جديدة وتقدّمها وملاحظتها يختفوا. بننسخ للتهجئة الجديدة ونسيب الأصل،
    // والنقل والمسح بس لما التهجئة القديمة تبقى مش مستخدمة في أي قايمة.
    const stillUsed = (await listsContaining(from)).length > 0;
    const carry = async (store) => {
      const src = await dbGet(store, from); if (!src) return;
      if (await dbGet(store, to)) return; // التهجئة الجديدة عندها حالتها خلاص: مش بنكتب فوقها
      await dbPut(store, { ...src, term: to });
      if (!stillUsed) await dbDelete(store, from);
    };
    await carry('states');
    await carry('notes');
    const ctx = await kvGet(ctxKey(from)); if (ctx) await kvSet(ctxKey(to), ctx);
  }
  await ensureState(to); notifyChange(); return true;
}
export async function listsContaining(term) { return (await getLists()).filter((l) => l.terms.includes(term)); }
export async function termsOfLists(ids) {
  const lists = await getLists(); const set = new Set();
  for (const l of lists) if (!ids || ids.includes(l.id)) l.terms.forEach((t) => set.add(t));
  // أي طابور تمرين بيستبعد الكلمات البايظة (فاضية أو بلا حروف) من غير ما نلمس القايمة نفسها.
  return [...set].filter((t) => /[A-Za-z\u0600-\u06FF]/.test(String(t || '')));
}

/* ---------- learning state + spaced repetition (SM-2 style) ---------- */
// One memory state per word, shared by Review and Quiz: ease, interval (days), due (timestamp), reps, lapses.
const DAY = 864e5;
export const endOfToday = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d.getTime(); };
export async function ensureState(term) {
  let s = await dbGet('states', term);
  if (!s) { s = { term, status: 'learning', streak: 0, right: 0, wrong: 0, addedAt: Date.now(), lastReviewed: 0, learnedAt: 0, ease: 2.5, interval: 0, due: Date.now(), reps: 0, lapses: 0 }; await dbPut('states', s); }
  else if (s.ease === undefined) { // older saved word: start its schedule from what it already knows
    s.ease = 2.5; s.reps = s.status === 'learned' ? 3 : Math.min(s.streak || 0, 2); s.lapses = 0;
    s.interval = s.status === 'learned' ? 7 : 0; s.due = s.lastReviewed ? s.lastReviewed + Math.max(s.interval, 1) * DAY : Date.now(); await dbPut('states', s);
  }
  return s;
}
export const getState = (term) => dbGet('states', term);
export const getAllStates = () => dbAll('states');
export const isNewState = (s) => !s || (!s.lastReviewed && !s.reps);
export const isDueState = (s, end = endOfToday()) => !!s && !isNewState(s) && (s.due ?? 0) <= end;
export function fmtDue(s) {
  if (!s || isNewState(s)) return t('due.new');
  const d = new Date(s.due); const days = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / DAY);
  if (days <= 0) return t('due.today'); if (days === 1) return t('due.tomorrow');
  return t('due.on', { date: fmtDate(d), n: days });
}
export async function setStatus(term, status) {
  const s = await ensureState(term); s.status = status; s.streak = 0;
  s.learnedAt = status === 'learned' ? Date.now() : 0;
  if (status === 'learned') { s.reps = Math.max(s.reps, 3); s.interval = Math.max(s.interval, 21); s.due = Date.now() + s.interval * DAY; s.lastReviewed = s.lastReviewed || Date.now(); }
  else { s.interval = 0; s.due = Date.now(); }
  await dbPut('states', s);
  // سجل النشاط مش جزء من حفظ حالة الكلمة: بيتكتب بعدها، ولو فشل ما بيرجّعش الخطأ للفوق
  // (قبل كده كان بيتكتب قبل الحفظ، وفشله كان بيمنع تحديث موعد المراجعة خالص).
  try { await logTerm(term); } catch { /* حالة الكلمة اتحفظت خلاص */ }
  notifyChange(); return s;
}
// Called after every quiz/review answer (the single place the schedule changes).
// Right: interval 1d -> 3d -> x ease; ease +0.05. Wrong: lapse, ease -0.2, back to 10 minutes from now. A quick (same-day) repeat right answer does not stack growth.
export async function recordAnswer(term, correct, grade) {
  const settings = await getSettings(); const s = await ensureState(term); const now = Date.now();
  const early = s.reps > 0 && s.due > endOfToday(); // answered before it was due: counts, but grows more gently
  s.lastReviewed = now;
  if (correct) {
    s.right++; s.streak++; s.reps++;
    let iv = s.reps === 1 ? 1 : s.reps === 2 ? 3 : Math.round((s.interval || 1) * s.ease * (grade === 'easy' ? 1.3 : 1));
    if (early) iv = Math.max(s.interval, Math.round(iv * 0.5)); if (iv < s.interval) iv = s.interval;
    s.ease = Math.min(3, +(s.ease + 0.05).toFixed(2)); s.interval = iv; s.due = now + iv * DAY;
    if (s.status === 'learning' && s.streak >= settings.learnThreshold) { s.status = 'learned'; s.learnedAt = now; s.streak = 0; }
  } else {
    s.wrong++; s.streak = 0; s.lapses++; s.reps = 0; s.ease = Math.max(1.3, +(s.ease - 0.2).toFixed(2)); s.interval = 0; s.due = now + 10 * 60e3;
    if (s.status === 'learned') { s.status = 'learning'; s.learnedAt = 0; }
  }
  await dbPut('states', s); notifyChange(); return s;
}
// Due queue: due words first (most overdue first), then new words, limited to `count`. listIds null = all lists.
export async function dueQueue(listIds, count = 1e9) {
  const terms = await termsOfLists(listIds && listIds.length ? listIds : null); const end = endOfToday();
  const rows = await Promise.all(terms.map(async (t) => ({ t, s: await ensureState(t).catch(() => null) })));
  const due = rows.filter((r) => isDueState(r.s, end)).sort((a, b) => a.s.due - b.s.due).map((r) => r.t);
  const fresh = rows.filter((r) => isNewState(r.s)).map((r) => r.t);
  return { due, fresh, queue: due.concat(fresh).slice(0, count) };
}
export async function dueCounts(listIds) { const q = await dueQueue(listIds); return { due: q.due.length, fresh: q.fresh.length }; }
// ترتيب مذاكرة المستحق النهاردة: نفس حساب المستحق بالظبط، لكن الترتيب بيبدأ بالكلمات اللي عليها غلطات
// واللي متأخرة أكتر. الموديل اختياري — لو ما ردش، الترتيب المحلي بيكمّل عادي.
export async function smartDueQueue(listIds, count = 0, { model = true } = {}) {
  const [lists, states] = await Promise.all([getLists(), getAllStates()]);
  const want = listIds && listIds.length ? new Set(listIds) : null;
  const use = want ? lists.filter((l) => want.has(l.id)) : lists;
  const byTerm = new Map(states.map((s) => [s.term, s]));
  const end = endOfToday(); const seen = new Set(); const rows = []; const fresh = [];
  for (const l of use) for (const t of l.terms) {
    if (seen.has(t)) continue; seen.add(t);
    const s = byTerm.get(t);
    if (isNewState(s)) fresh.push({ t, s });
    else if (isDueState(s, end)) rows.push({ t, s });
  }
  let boost = null;
  if (model && rows.length >= 3) boost = await modelBoost(rows.slice(0, 40).map((r) => r.t)).catch(() => null);
  // الكلمات الجديدة بتدخل الجلسة بعد المستحق: المصدر اسمه «مستحقة النهاردة وجديدة»، وقبل كده الجديدة كانت
  // بتتشال خالص فالجلسة تبقى فاضية أول ما المستحق يوصل صفر (زي dueQueue اللي بيجمع due.concat(fresh)).
  const ordered = orderDue(rows, { boost }).concat(fresh.map((r) => r.t)); // orderDue بيرجّع أسماء كلمات
  const size = smartSessionSize(ordered.length);
  return { due: ordered, size, queue: ordered.slice(0, count > 0 ? count : (size || ordered.length)) };
}
export async function setListFlag(id, key, value) {
  const l = await dbGet('lists', id); if (!l) return false;
  l[key] = value; await dbPut('lists', l); notifyChange(); return true;
}
// صورة «المستحق» بنفس حساب صفحة القوايم بالظبط: كل القوايم مع بعض، المستحق النهاردة بس،
// والكلمات اللي المستخدم وقّفها (اتعلمت أو خرجت من القوايم) مش بتتحسب. بتروح للسيرفر للتذكير اليومي.
export async function dueSnapshot() {
  const [lists, states] = await Promise.all([getLists(), getAllStates()]);
  const byTerm = new Map(states.map((s) => [s.term, s])); const end = endOfToday();
  const seen = new Set(); const per = [];
  for (const l of lists) {
    let due = 0;
    for (const t of l.terms) { if (seen.has(t)) continue; seen.add(t); if (isDueState(byTerm.get(t), end)) due++; }
    if (due) per.push({ id: l.id, name: l.name, n: due });
  }
  per.sort((a, b) => b.n - a.n);
  return { n: per.reduce((a, x) => a + x.n, 0), lists: per };
}

/* ---------- notes ---------- */
export const getNote = async (term) => (await dbGet('notes', term))?.text || '';
export async function saveNote(term, text) {
  if (!text.trim()) await dbDelete('notes', term); else await dbPut('notes', { term, text, updatedAt: Date.now() });
}

/* ---------- activity / streak ---------- */
export async function logActivity(seconds = 0, events = 1) {
  const day = todayKey(); const a = (await dbGet('activity', day)) || { day, seconds: 0, events: 0 };
  a.seconds += seconds; a.events += events; await dbPut('activity', a);
}
// كلمات اتمرّنت النهارده (مرة واحدة لكل كلمة): مراجعة أو اختبار أو تدريب، مش بس اللي اتحفظت.
export async function logTerm(term) {
  const day = todayKey(); const a = (await dbGet('activity', day)) || { day, seconds: 0, events: 0 };
  const terms = a.terms || []; if (terms.includes(term)) return; terms.push(term); a.terms = terms; await dbPut('activity', a);
}
export async function saveResult(r) { await dbPut('results', { ts: Date.now(), ...r }); await logActivity(r.durationSec || 0, 1); notifyChange(); }

// الستريك: يوم الراحة المختار ويوم مسترجع ما بيكسروش السلسلة، بس ما بيحسبوش يوم مذاكرة.
export function computeStreak(activityDays, opts = {}) {
  const set = new Set(activityDays); const rest = new Set(opts.restores || []);
  const off = opts.dayOff === 0 || opts.dayOff ? Number(opts.dayOff) : null;
  const kept = (d) => set.has(todayKey(d)) || rest.has(todayKey(d)) || (off !== null && d.getDay() === off);
  let d = new Date(); let n = 0;
  if (!kept(d)) d.setDate(d.getDate() - 1); // today not yet done: streak still alive from yesterday
  let guard = 0;
  while (kept(d) && guard++ < 4000) { if (set.has(todayKey(d))) n++; d.setDate(d.getDate() - 1); }
  return n;
}
// استرجاع الستريك: مرة واحدة في الشهر، بيسد الفراغ لحد آخر يوم مذاكرة (بحد أقصى أسبوع).
export async function restoreStreak() {
  const [activity, restores, used, settings] = await Promise.all([dbAll('activity'), kvGet('streakRestores'), kvGet('streakRestoreMonth'), getSettings()]);
  const set = new Set(activity.filter((a) => a.events > 0).map((a) => a.day));
  const rest = new Set(restores || []);
  const off = settings.dayOff === 0 || settings.dayOff ? Number(settings.dayOff) : null;
  const kept = (d) => set.has(todayKey(d)) || rest.has(todayKey(d)) || (off !== null && d.getDay() === off);
  const month = todayKey().slice(0, 7);
  const today = new Date(); const missing = [];
  const d = new Date(); d.setDate(d.getDate() - 1);
  while (!kept(d) && missing.length <= 8) { missing.push(todayKey(d)); d.setDate(d.getDate() - 1); }
  if (!missing.length) return { ok: false, reason: 'none' };
  if (!kept(d)) return { ok: false, reason: 'long' };
  if (used === month) return { ok: false, reason: 'used' };
  if (missing.length > 7) return { ok: false, reason: 'long' };
  await kvSet('streakRestores', [...rest, ...missing]); await kvSet('streakRestoreMonth', month);
  notifyChange(); return { ok: true, days: missing.length };
}
export async function getCounts() {
  const [lists, states] = await Promise.all([getLists(), getAllStates()]);
  const inList = new Set(lists.flatMap((l) => l.terms)); const byTerm = new Map(states.map((s) => [s.term, s]));
  let learning = 0, learned = 0;
  for (const t of inList) (byTerm.get(t)?.status === 'learned') ? learned++ : learning++;
  const perList = lists.map((l) => ({ id: l.id, name: l.name, count: l.terms.length,
    learned: l.terms.filter((t) => byTerm.get(t)?.status === 'learned').length,
    learning: l.terms.filter((t) => byTerm.get(t)?.status !== 'learned').length,
    due: l.terms.filter((t) => isDueState(byTerm.get(t))).length, fresh: l.terms.filter((t) => isNewState(byTerm.get(t))).length }));
  const end = endOfToday(); const due = [...inList].filter((t) => isDueState(byTerm.get(t), end)).length;
  // dueToday = المستحق + الجديد: ده اللي بيتعرض في الرئيسية وفي جلسة «مستحقة النهاردة وجديدة»،
  // عشان رقم الرئيسية ورقم زر التمرين ما يتناقضوش (قبل كده الرئيسية كانت بتعدّ المستحق بس).
  const freshN = [...inList].filter((t) => isNewState(byTerm.get(t))).length;
  return { learning, learned, perList, due, dueToday: due + freshN };
}
// صندوق الأخطاء: الكلمات اللي بيغلط فيها أكتر من صح، بترجع تتذاكر قبل الكلمات الجديدة.
export async function mistakeTerms() {
  const [states, inLists] = await Promise.all([getAllStates(), termsOfLists(null)]);
  const inSet = new Set(inLists);
  return states.filter((s) => inSet.has(s.term) && (s.wrong || 0) > 0 && (s.wrong || 0) >= (s.right || 0))
    .sort((a, b) => ((b.wrong - b.right) - (a.wrong - a.right)) || (b.lapses || 0) - (a.lapses || 0)).map((s) => s.term);
}
export async function getStats() {
  const [counts, results, activity, states] = await Promise.all([getCounts(), dbAll('results'), dbAll('activity'), getAllStates()]);
  const quizzes = results.filter((r) => r.kind === 'quiz'); const reviews = results.filter((r) => r.kind === 'review');
  const tot = results.reduce((a, r) => a + (r.total || 0), 0); const ok = results.reduce((a, r) => a + (r.correct || 0), 0);
  const byDay = {}; for (const s of states) if (s.status === 'learned' && s.learnedAt) { const k = todayKey(new Date(s.learnedAt)); byDay[k] = (byDay[k] || 0) + 1; }
  const [settings, restores] = await Promise.all([getSettings(), kvGet('streakRestores')]);
  return { ...counts, quizzes: quizzes.length, reviews: reviews.length, accuracy: tot ? Math.round((ok / tot) * 100) : 0,
    streak: computeStreak(activity.filter((a) => a.events > 0).map((a) => a.day), { dayOff: settings.dayOff, restores }),
    studySeconds: activity.reduce((a, d) => a + d.seconds, 0), results, activity, learnedByDay: byDay, practicedByDay: (() => {
      const m = {}; for (const a of activity) m[a.day] = (a.terms || []).length;
      const tk = todayKey(); const seen = new Set((activity.find((a) => a.day === tk)?.terms) || []);
      for (const s of states) if (s.lastReviewed && todayKey(new Date(s.lastReviewed)) === tk) seen.add(s.term);
      m[tk] = seen.size; return m; })() };
}

/* ---------- backup / restore ---------- */
export async function exportAll() {
  const data = { app: 'vocab-app', version: 1, exportedAt: new Date().toISOString(), stores: {} };
  for (const name of storeNames()) {
    if (name === 'images') {
      // images are blobs: store as data URLs so the JSON is self-contained
      const rows = await dbAll('images'); data.stores.images = await Promise.all(rows.map(async (r) => ({ ...r, blob: r.blob ? await blobToDataUrl(r.blob) : null })));
    } else data.stores[name] = await dbAll(name);
  }
  return JSON.stringify(data);
}
export function validateBackup(obj) {
  if (!obj || obj.app !== 'vocab-app' || typeof obj.stores !== 'object') throw new Error('الملف ده مش نسخة احتياطية بتاعة كلمة.');
  for (const k of ['words', 'lists', 'states']) if (!Array.isArray(obj.stores[k])) throw new Error('نسخة احتياطية ناقصة: مفيش قسم "' + k + '".');
  // عدد كلمات المستخدم الحقيقية = صفوف states (كلمة اتضافت/اتعرفت). stores.words ده كاش القاموس
  // (كل كلمة اتفتحت مرة)، وكان بيطلع رقم أكبر بكتير في نافذة قرار خطر.
  return { words: obj.stores.states.length, lists: obj.stores.lists.length, results: (obj.stores.results || []).length, at: obj.exportedAt || null };
}
export async function importAll(obj) {
  validateBackup(obj);
  for (const name of storeNames()) {
    await dbClear(name);
    for (const row of obj.stores[name] || []) {
      if (name === 'images' && row.blob) row.blob = await (await fetch(row.blob)).blob();
      await dbPut(name, row);
    }
  }
  settingsCache = null; notifyChange();
}
export async function resetAll() { for (const n of storeNames()) await dbClear(n); settingsCache = null; notifyChange(); }
export const blobToDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });

// تنضيف إجباري مرة واحدة: كل صورة مش من الخريطة المنسّقة (كاش قديم، صور مولّدة، صور بحث، صور المستخدم) بتتمسح من الجهاز.
export async function purgeExternalImages() {
  if ((await kvGet('extImgPurgeV')) === 2) return 0;
  const cur = () => false; let n = 0; // الصور دلوقتي محلية بالكامل: أي صورة متخزنة قديمة (حتى من ويكيميديا) بتتمسح مرة واحدة
  for (const r of await dbAll('images')) if (!cur(r.url)) { await dbDelete('images', r.key); n++; }
  for (const w of await dbAll('words')) if (w.mainImage && !cur(w.mainImage.url)) { w.mainImage = null; await dbPut('words', w); n++; }
  for (const r of await dbAll('kv')) if (typeof r.key === 'string' && (r.key.startsWith('photo:') || r.key.startsWith('pq:') || r.key === 'distractorImages')) { await dbDelete('kv', r.key); n++; }
  await kvSet('extImgPurgeV', 2); return n;
}
