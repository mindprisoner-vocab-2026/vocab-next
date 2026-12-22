import { icon } from '../../components/icons.js';
import { h, spinner, notice, clear } from '../dom.js';
import { lookupWord, entryFromTranslation } from '../../services/dictionaryService.js';
import { OfflineError, NotFoundError } from '../../services/network.js';
import { renderWordCard } from '../../components/wordCard.js';
import { searchForm } from './home.js';
import { parseTerms } from '../utils.js';
import { kvGet, kvSet, getSettings, worldSettings } from '../store.js';
import { deLookup, frLookup } from '../../services/dePivot.js';
import { langOf } from '../../services/wordLang.js';
import { saveMeaning } from '../../services/autoMeaning.js';
import { deDict, deLemma } from './scan/wordInfo.js';
import { openAddToList } from '../../components/addToList.js';
import { lemmaCandidates } from '../../services/lemma.js';
import { isArabic, translateToEnglish } from '../../services/translationService.js';
import { translateSentence, translateLong, wasBusy } from '../../services/sentenceTranslate.js';
import { countBusy } from '../../services/busyCount.js';
import { isOnline } from '../../services/network.js';
import { toast } from '../../components/toast.js';
import { speak } from '../../services/speechService.js';
import { t as tr, num } from '../i18n.js';

const MODE_KEY = 'kalima-search-mode';

// The long mode: paste a paragraph or a whole article and translate it all at once.
// عالم الألماني: القاموس الإنجليزي مش هيلاقي كلمة ألماني. الأوفلاين الأول (core-de على الجهاز) وبعدها الأونلاين de→ar.
async function deSearch(term) {
  const w = String(term || '').trim().toLowerCase();
  if (!w) return null;
  try {
    const dict = await deDict(); // null لو المستخدم ماوافقش على تنزيل باكدج الأوفلاين
    if (dict) { const hit = dict.get(w) || deLemma(dict, w); if (hit && hit.ar) return { ar: hit.ar, en: '', src: 'offline' }; }
  } catch { /* قاموس الجهاز وقع: نجرب الأونلاين */ }
  // البحث فعل صريح من المستخدم، فحاجز التوفير مايقفلوش (نفس قاعدة تعريف العربي في الكارت).
  try {
    const { setForceTranslate } = await import('../../services/translationService.js');
    setForceTranslate(true);
    try { const r = await deLookup(w); if (r && (r.ar || r.en)) return { ar: r.ar || '', en: r.en || '', src: 'online' }; }
    finally { setForceTranslate(false); }
  } catch { /* أوفلاين أو البروكسي وقع */ }
  return null;
}

function longBox(initial, autoRun) {
  const wrap = h('div', { class: 'card' });
  const ta = h('textarea', { class: 'input', rows: 8, dir: 'auto', placeholder: tr('search.long_ph'), 'aria-label': tr('search.long_ph') });
  ta.value = initial || '';
  const out = h('div', {});
  const status = h('p', { class: 'muted small', hidden: true, role: 'status', 'aria-live': 'polite' });
  const btn = h('button', { class: 'btn primary big', type: 'button', onclick: () => run() }, [icon('search'), tr('search.long_btn')]);
  async function run() {
    const text = ta.value.trim(); clear(out);
    if (!text) { status.hidden = true; out.append(notice(tr('search.long_empty'), 'info')); return; }
    if (!isOnline()) { status.hidden = true; out.append(notice(tr('search.long_offline'), 'warn')); return; }
    const to = isArabic(text) ? 'en' : 'ar';
    status.hidden = false; status.textContent = tr('search.long_translating'); btn.disabled = true;
    try {
      const r = await translateLong(text, to, (done, total) => { status.textContent = tr('search.long_progress', { done: num(done), total: num(total) }); });
      status.hidden = true;
      const res = r.text || '';
      if (!res) {
        // Say plainly whether the translator was busy (and count it) or the text just failed.
        const busy = wasBusy();
        if (busy) countBusy();
        out.append(notice(tr(busy ? 'search.long_fail' : 'search.long_fail_other'), 'warn'));
        out.append(h('button', { class: 'btn primary', type: 'button', onclick: () => run() }, [icon('retry'), tr('search.long_retry')]));
        return;
      }
      if (r.done < r.total) out.append(notice(tr('search.long_partial', { done: num(r.done), total: num(r.total) }), 'warn'));
      const srcDir = to === 'en' ? 'rtl' : 'ltr';
      out.append(h('div', { class: 'ar-banner' },
        h('div', { class: 'muted small' }, tr('search.long_orig')),
        h('div', { dir: srcDir, lang: to === 'en' ? 'ar' : 'en', style: 'white-space:pre-wrap' }, text),
        h('div', { class: 'muted small', style: 'margin-top:12px' }, tr('search.long_result')),
        h('div', { class: 'big', dir: to === 'en' ? 'ltr' : 'rtl', lang: to, style: 'white-space:pre-wrap;margin-top:4px' }, res),
        h('div', { class: 'row gap wrap', style: 'margin-top:12px' },
          h('button', { class: 'btn', type: 'button', onclick: () => { try { navigator.clipboard.writeText(res).then(() => toast(tr('search.long_copied'), 'success', 1500), () => {}); } catch { /* ignore */ } } }, [icon('copy'), tr('search.long_copy')]),
          h('button', { class: 'btn', type: 'button', onclick: () => speak(res, 'us', {}) }, [icon('volume'), tr('search.long_listen')]),
          h('button', { class: 'btn', type: 'button', onclick: async () => {
            // بنمرّر الفقرة الأصلية لصفحة «نص» زي مسار النص المثال، من غير ما نضيّع مسودة قديمة.
            try {
              const d = await kvGet('docDraft');
              if (d && d.text && d.text.trim() && d.text.trim() !== String(text).trim()) { await kvSet('docDraftBackup', d); toast(tr('search.draft_kept'), 'info', 3600); }
            } catch { /* المسودة مش حرجة */ }
            sessionStorage.setItem('kSampleText', text);
            location.hash = '#/scan';
          } }, [icon('type'), tr('search.long_pick')]))));
    } finally { btn.disabled = false; }
  }
  wrap.append(h('h3', {}, tr('search.long_title')), h('p', { class: 'muted small' }, tr('search.long_lead')), ta, h('div', { class: 'row gap wrap', style: 'margin-top:10px' }, btn), status, out);
  if (autoRun && initial) setTimeout(() => run(), 400);
  return wrap;
}


// عالم الفرنسي: قاموس fr على الجهاز الأول، وبعدها fr→ar أونلاين. نفس فكرة الألماني بالحرف.
let frMap = null;
async function frDict() {
  try { if (localStorage.getItem('kalima-offline-consent') !== 'yes') return null; } catch { return null; }
  if (frMap) return frMap;
  return null; // باكدج الفرنساوي (core-fr) اتشال من الموقع: مفيش طلب لملف مش موجود
}
async function frSearch(term) {
  const w = String(term || '').trim().toLowerCase();
  if (!w) return null;
  try { const dict = await frDict(); if (dict) { const hit = dict.get(w); if (hit && hit.ar) return { ar: hit.ar, en: '', src: 'offline' }; } } catch { /* نجرب الأونلاين */ }
  try { const r = await frLookup(w); if (r && (r.ar || r.en)) return { ar: r.ar || '', en: r.en || '', src: 'online' }; } catch { /* أوفلاين أو البروكسي وقع */ }
  return null;
}

// اقتراحات «مش الكلمة اللي تقصدها؟»: بنستثني الكلمة الإنجليزية اللي اتصلّح عليها، والنص العربي اللي المستخدم كتبه،
// وبنشيل التكرار (نفس الكلمة بحروف كبيرة/صغيرة أو متكررة من المترجم).
function altWords(list, primary, typed) {
  const seen = new Set();
  const skip = (v) => String(v || '').trim().toLowerCase();
  seen.add(skip(primary)); seen.add(skip(typed));
  const out = [];
  for (const w of list || []) {
    const k = skip(w);
    if (!k || seen.has(k)) continue;
    seen.add(k); out.push(String(w).trim());
  }
  return out;
}
export async function render(host, { arg }) {
  const raw = decodeURIComponent(arg || '').trim();
  const terms = parseTerms(raw);
  // الصفحة دي هي «صفحة كلمة» لما المسار word وكلمة واحدة: الكارت مش محتاج زرار «افتح» لنفسه.
  const onWordPage = /^#\/word\//.test(location.hash) && terms.length === 1;
  let stored = null; try { stored = localStorage.getItem(MODE_KEY); } catch { /* ignore */ }
  // A long paste goes straight to the long mode the first time; after that the chosen mode sticks.
  // القايمة المفصولة بفواصل/أسطر كلمات مش نص طويل: «nurse, pulse, ward, fever, intake» خمس كلمات
  // وكانت بتتحوّل لترجمة مقال. النص الطويل = جزء واحد طويل، مش أجزاء قصيرة كتير.
  const parts = String(raw).split(/[,،;\n\r]+/).map((x) => x.trim()).filter(Boolean);
  const listLike = parts.length > 1 && parts.every((x) => (x.match(/\S+/g) || []).length <= 4);
  const autoLong = !stored && !listLike && raw.length > 80;
  // A word or phrase search always opens in word mode; the long mode is for pasted text or an empty box.
  const mode = autoLong ? 'long' : (stored === 'long' && !raw ? 'long' : 'words');
  const setMode = (m) => { try { localStorage.setItem(MODE_KEY, m); } catch { /* ignore */ } clear(host); render(host, { arg: raw }); };
  // مفتاح «كلمات/جمل» بيظهر في البحث الفاضي، وكمان لما التطبيق يحوّل النص لوضع الجمل لوحده —
  // عشان المستخدم يقدر يرجّعه لكروت الكلمات بدل ما يتحبس في شاشة ترجمة.
  if (!terms.length || autoLong) host.append(h('div', { class: 'tb mode-toggle', role: 'toolbar', 'aria-label': tr('search.mode_aria') },
    h('div', { class: 'tb-seg', role: 'group' },
      h('button', { type: 'button', 'aria-pressed': String(mode === 'words'), onclick: () => setMode('words') }, tr('search.mode_words')),
      h('button', { type: 'button', 'aria-pressed': String(mode === 'long'), onclick: () => setMode('long') }, tr('search.mode_long')))));
  if (mode === 'long') { host.append(longBox(raw, autoLong)); return; }
  // صفحة كلمة واحدة: البحث يبقى سطر واحد فوق الكارت، ومفتاح «كلمات/جمل» بيتخفي — الكلمة مفتوحة خلاص.
  host.append(searchForm(terms.join(', '), { compact: terms.length > 0 }));
  if (!terms.length) { host.append(notice(tr('search.empty'))); return; }
  const grid = h('div', { class: 'cards-grid' + (terms.length === 1 ? ' single' : '') });
  const found = [];
  // عدّاد جانبي: لو بعض نتايج البحث فشلت، المستخدم لازم يعرف كام كلمة هتتحفظ فعلاً قبل ما يدوس.
  const addNote = h('span', { class: 'muted small' }, '');
  const syncAdd = () => { addNote.textContent = (found.length && found.length < terms.length) ? tr('search.add_partial', { n: found.length, m: terms.length }) : ''; };
  host.append(terms.length > 1 ? h('div', { class: 'row gap wrap bar' }, h('span', { class: 'muted' }, tr('counter.words', { n: terms.length })), h('button', { class: 'btn', onclick: () => found.length && openAddToList(found) }, [icon('star'), tr('search.add_all')]), addNote) : null, grid);
  const slots = terms.map(() => { const s = h('div', { class: 'card' }); grid.append(s); return s; });

  async function searchOne(t, i, pick = null) {
    const slot = slots[i]; clear(slot);
    const label = h('span', {}, terms.length > 1 ? tr('search.looking', { w: t }) : tr('search.looking_generic'));
    slot.append(h('div', { class: 'loading', role: 'status', 'aria-live': 'polite' }, h('span', { class: 'spin', 'aria-hidden': 'true' }), label));
    const t1 = setTimeout(() => (label.textContent = tr('search.fetching')), 1500);
    const t2 = setTimeout(() => (label.textContent = tr('search.slow')), 6000);
    // الألماني: مسار خاص قبل قاموس الإنجليزي.
    try {
      const st = await getSettings();
      const wd = worldSettings(st).world;
      const worldLang = (wd === 'de' || wd === 'fr') ? wd : '';
      // لغة الكلمة نفسها أهم من لغة العالم: كلمة ألماني بتتفتح من عالم عربي كانت بتروح للقاموس الإنجليزي
      // وترجع «مفيش نتايج»، مع إن مسار الألماني موجود وشغال.
      const wl = await langOf(t).catch(() => '');
      const wordLang = (wl === 'de' || wl === 'fr') ? wl : '';
      const target = wordLang || worldLang;
      if (target && !isArabic(t)) {
        const hit = target === 'de' ? await deSearch(t) : await frSearch(t);
        if (hit) {
          const entry = { term: t, phonetic: '', audio: {}, meanings: [{ pos: '', def_en: hit.en || '', short_ar: hit.ar || '', arSrc: 'dict', common: true }] };
          // المعنى اللي بيظهر في الصفحة بيتحفظ في الإدخال على الجهاز على طول، وإلا المكتبة والجلسة
          // مايشوفوهوش (كانت الكلمة تتعرض بمعناها وتفضل «محتاج معنى» في القايمة).
          await saveMeaning(t, hit.ar || '', hit.en || '').catch(() => {});
          // «ضيف الكل» بيقرا من found: المسار ده كان بيرسم الكارت ويرجع من غير ما يسجّل الكلمة،
          // فالكلمات الألماني كانت بتتعرض وزر «ضيف الكل» يتجاهلها.
          if (!found.includes(entry.term)) found.push(entry.term);
          syncAdd();
          const card = renderWordCard(entry, { page: onWordPage });
          slot.replaceWith(card); slots[i] = card; clearTimeout(t1); clearTimeout(t2); return;
        }
        // لغة الكلمة بس (مش لغة العالم): لو مسارها مالقاهاش، بنكمل القاموس الإنجليزي بدل ما نقول مش موجودة.
        if (worldLang === target) {
          const nf = h('div', { class: 'card' }, h('strong', {}, tr(target === 'de' ? 'search.de_nf' : 'search.fr_nf')), h('p', { class: 'muted small' }, tr(target === 'de' ? 'search.de_nf_hint' : 'search.fr_nf_hint')));
          slot.replaceWith(nf); slots[i] = nf; clearTimeout(t1); clearTimeout(t2); return;
        }
      }
    } catch { /* لو حصل خطأ نكمل المسار الإنجليزي العادي */ }
    try {
      let word = t, banner = null;
      // An Arabic phrase or sentence: translate it whole first, the word-level lookup is for single words.
      if (isArabic(t) && /\s/.test(t.trim())) {
        const whole = await translateSentence(t, 'en').catch(() => '');
        if (whole) {
          const card = h('div', { class: 'card' },
            h('div', { class: 'ar-banner', role: 'status' },
              h('div', { class: 'big', dir: 'rtl', lang: 'ar' }, t),
              h('div', { class: 'ar', dir: 'ltr', lang: 'en', style: 'margin-top:6px' }, whole)));
          slot.replaceWith(card); slots[i] = card; clearTimeout(t1); clearTimeout(t2); return;
        }
      }
      if (isArabic(t)) {
        label.textContent = tr('search.looking_en');
        const en = await translateToEnglish(t, { force: true }); word = pick || en.words[0];
        banner = h('div', { class: 'ar-banner', role: 'status' }, h('div', {}, h('span', { class: 'ar', dir: 'rtl', lang: 'ar' }, t), ' \u2192 ', h('strong', {}, word)),
          en.words.length > 1 ? (() => { const alts = altWords(en.words, word, t); return alts.length ? h('div', { class: 'row gap wrap' }, h('span', { class: 'muted small' }, tr('search.did_you_mean')), alts.slice(0, 4).map((w) => h('button', { class: 'badge link', type: 'button', onclick: () => searchOne(t, i, w) }, w))) : null; })() : null);
      }
      let normalised = null; let looked = null;
      if (!isArabic(t) && !pick && !/\s/.test(word)) { // inflected form: show the base word (searches -> search), with a way back
        for (const c of lemmaCandidates(word)) { try { looked = await lookupWord(c); normalised = word; word = c; break; } catch { /* not a word: try the next candidate */ } }
      }
      if (normalised) banner = h('div', { class: 'ar-banner', role: 'status' }, h('div', {}, tr('search.results_for') + ' ', h('strong', {}, word)), h('div', { class: 'row gap wrap' }, h('span', { class: 'muted small' }, tr('search.try') + ' '), h('button', { class: 'badge link', type: 'button', onclick: () => searchOne(normalised, i, normalised) }, normalised)));
      let res = looked; let arabicSrc = null;
      if (!res) {
        try { res = await lookupWord(word); }
        catch (err) {
          if (!(err instanceof NotFoundError) || !isArabic(t)) throw err;
          const alts = (banner && !pick) ? altWords((await translateToEnglish(t, { force: true })).words, word, t).slice(0, 3) : [];
          for (const w of alts) { try { res = await lookupWord(w); word = w; break; } catch { /* next */ } }
          if (!res) { res = await entryFromTranslation(word, t); arabicSrc = true; }
        }
      }
      const { entry, enrich } = res;
      clearTimeout(t1); clearTimeout(t2);
      if (!found.includes(entry.term)) found.push(entry.term);
      const card = renderWordCard(entry, { enrich, page: onWordPage });
      if (banner) { const wrap = h('div', { class: 'ar-wrap' }, banner, card); slot.replaceWith(wrap); slots[i] = wrap; } else { slot.replaceWith(card); slots[i] = grid.children[i]; }
    } catch (e) {
      clearTimeout(t1); clearTimeout(t2); console.error('[search]', t, e); clear(slot);
      // A phrase or a whole sentence has no dictionary entry: translate it whole instead of failing.
      if (/\s/.test(t.trim())) {
        const whole = await translateSentence(t, isArabic(t) ? 'en' : 'ar').catch(() => '');
        if (whole) {
          const srcDir = isArabic(t) ? 'rtl' : 'ltr', dstDir = isArabic(t) ? 'ltr' : 'rtl';
          const card = h('div', { class: 'card' },
            h('div', { class: 'ar-banner', role: 'status' },
              h('div', { class: 'big', dir: srcDir, lang: isArabic(t) ? 'ar' : 'en' }, t),
              h('div', { class: 'ar', dir: dstDir, lang: isArabic(t) ? 'en' : 'ar', style: 'margin-top:6px' }, whole)));
          slot.replaceWith(card); slots[i] = card; return;
        }
      }
      const busy = wasBusy();
      if (busy) countBusy();
      const kind = busy ? 'warn' : (e instanceof OfflineError ? 'warn' : (e instanceof NotFoundError ? 'info' : 'error'));
      const reason = busy ? tr('search.long_fail')
        : e instanceof NotFoundError ? tr('search.not_found')
        : e instanceof OfflineError ? tr('search.err_offline')
        : /reach|fetch|network|dictionary services|429|503/i.test(String(e && e.message)) ? tr('search.err_dict')
        : tr('search.error');
      slot.append(h('h3', {}, isArabic(t) ? h('span', { class: 'ar', dir: 'rtl', lang: 'ar' }, t) : t), notice(reason, kind));
      if (e instanceof NotFoundError) slot.append(h('p', { class: 'muted small' }, tr('search.spelling')));
      else slot.append(h('button', { class: 'btn primary', onclick: () => searchOne(t, i) }, [icon('retry'), tr('search.retry')]));
      if (isArabic(t)) { // لغة العالم مش الإنجليزي دايمًا
        const wd = (await getSettings().catch(() => null) || {}).world;
        const tlang = wd === 'de' ? 'de' : wd === 'fr' ? 'fr' : 'en';
        const en = h('input', { class: 'input', type: 'text', placeholder: tlang === 'en' ? tr('search.type_en') : tr('search.type_world', { lang: tr(tlang === 'de' ? 'accent.de' : 'accent.fr') }), 'aria-label': tlang === 'en' ? tr('search.en_word') : tr('search.word_world', { lang: tr(tlang === 'de' ? 'accent.de' : 'accent.fr') }), lang: tlang, dir: 'ltr', onkeydown: (ev) => { if (ev.key === 'Enter') go(); } }); const go = () => { const v = en.value.trim(); if (v) searchOne(v, i); };
        slot.append(h('div', { class: 'row gap', style: 'margin-top:.6rem' }, en, h('button', { class: 'btn', type: 'button', onclick: go }, [icon('search'), tr('search.go')]))); }
    }
  }
  await Promise.all(terms.map((t, i) => searchOne(t, i)));
  if (found.length) { const recent = ((await kvGet('recent')) || []).filter((r) => !found.includes(r)); await kvSet('recent', [...found, ...recent].slice(0, 20)); }
                                                 }
