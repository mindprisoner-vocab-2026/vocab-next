// كروت من نتيجة المصحّح: كارت لكل كلمة اتصلحت + كارت للجملة كاملة، في نفس قوايمه ونفس جدولة المراجعة.
import { getLists, createList, addTermsToList, saveWord, getWord, addContext, kvGet, kvSet } from '../js/store.js';
import { normalizeTerm } from '../js/utils.js';
import { lookupWord } from './dictionaryService.js';
import { t as tr } from '../js/i18n.js';

// الاسم القديم الثابت — بنستخدمه كـfallback بس، للقوايم اللي اتعملت قبل ما نخزّن الـid.
export const SENTENCE_LIST = 'المصحّح';
const LIST_ID_KEY = 'proofreadListId';
const listName = () => tr('sc.list_name');

// بنخزّن id القايمة أول مرة تتعمل ونستخدمه بعد كده: الاسم بيتغيّر (المستخدم بيعيد التسمية، ولغة الواجهة
// بتتغيّر)، فالبحث بالاسم كان بيعمل قايمة جديدة كل مرة والكروت بتتفرّق بين اتنين.
async function targetList() {
  const lists = await getLists();
  const savedId = await kvGet(LIST_ID_KEY).catch(() => null);
  const byId = savedId ? lists.find((l) => l.id === savedId) : null;
  if (byId) return byId;
  const byName = lists.find((l) => l.name === SENTENCE_LIST) || lists.find((l) => l.name === listName());
  if (byName) { await kvSet(LIST_ID_KEY, byName.id).catch(() => {}); return byName; }
  const created = await createList(listName());
  await kvSet(LIST_ID_KEY, created.id).catch(() => {});
  return created;
}

// بيحفظ الكروت ويرجّع عدد اللي اتضاف فعلاً (الدوسة التانية على نفس الجملة = ٠).
export async function saveProofreadCards({ original, fixed, mistakes = [] }) {
  const sent = String(fixed || '').replace(/\s+/g, ' ').trim();
  if (!sent) return 0;
  const list = await targetList();
  const existing = new Set(list.terms);
  let added = 0;
  const words = [];
  for (const m of mistakes) {
    // أي حرف من أي لغة (Straße · café · منزل)، مع المسافات والشرطة والفواصل العليا. الفلتر القديم كان لاتيني بس فكان بيرمي الألماني/الفرنساوي/العربي.
    const right = String((m && m.right) || '').replace(/[^\p{L}\p{M}'’\- ]/gu, '').trim();
    const term = normalizeTerm(right);
    if (!term || term.includes(' ')) continue; // الكارت للكلمة الواحدة بس
    words.push({ term, right, wrong: String((m && m.wrong) || '') });
  }
  // (أ) كارت لكل كلمة: الجملة الصح كسياق ليها، والغلطة الأصلية معاها.
  for (const w of words) {
    if (!existing.has(w.term)) {
      if (!(await getWord(w.term))) { try { const r = await lookupWord(w.term); const e = r && (r.entry || r); if (e && e.term) await saveWord(e); } catch { /* بيفضل كارت من غير قاموس */ } }
      const n = await addTermsToList(list.id, [w.term]); added += n; existing.add(w.term);
    }
    await addContext(w.term, sent, w.right).catch(() => false);
    if (w.wrong && w.wrong.toLowerCase() !== w.right.toLowerCase()) await addContext(w.term, w.wrong, w.wrong).catch(() => false);
  }
  // (ب) كارت للجملة كاملة: قدامه الجملة الصح وفيها الكلمة الغلط معلّمة، ووراه الغلطة الأصلية.
  const term = normalizeTerm(sent);
  if (term && !existing.has(term)) {
    const first = words[0] || { right: '', wrong: '' };
    const entry = {
      term,
      type: 'word',
      sentenceCard: { fixed: sent, original: String(original || '').replace(/\s+/g, ' ').trim(), wrong: first.wrong, right: first.right },
      meanings: [{ pos: '', def_en: sent, def_ar: String(original || '').trim(), short_ar: String(original || '').trim(), arSrc: 'dict', common: true, examples: first.right && new RegExp('\\b' + first.right.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(sent) ? [{ en: sent, mine: true, hit: first.right }] : [], synonyms: [] }],
    };
    await saveWord(entry);
    added += await addTermsToList(list.id, [term]);
  }
  return added;
}
