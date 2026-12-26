import { icon, dot } from './icons.js';
import { h, ar, clear, spinner, notice } from '../js/dom.js';
import { speak, prewarm, listenSupported, listenOnce, pronScore, pronDiff, langFor } from '../services/speechService.js';
import { TYPE_LABELS } from '../services/phraseClassifier.js';
import { t as tr, num, getLang } from '../js/i18n.js';
import { fillArabic, fillMore, saveEntry, lookupWord } from '../services/dictionaryService.js';
import { setForceTranslate } from '../services/translationService.js';
import { getMainImageUrl, imageCredit } from '../services/imageService.js';
import { isOnline } from '../services/network.js';
import { meaningTarget, meaningBundle, glossAt, defAt, isArabicText, langName } from '../services/meaningLang.js';
import { shownDef } from '../js/quizSenses.js';
import { glossCandidates, mmPaused, serviceBusyMs } from '../services/translationService.js';
import { isBlocked, ensureSaver } from '../services/dataSaver.js';
import { worldSettings, getSettings, saveSettings, getNote, saveNote, getContexts, removeContext, sentencesWith, listsContaining, getState, setStatus, bus, fmtDue, kvGet, kvSet } from '../js/store.js';
import { dbAll } from '../js/db.js';
import { openAddToList } from './addToList.js';
import { isSensitiveTerm } from '../data/sensitive.js';
import { worldDefs } from '../services/worldDefs.js';
import { langOf, accentOf } from '../services/wordLang.js';
import { setWL, markManualWL } from '../js/wlang.js';
import { openModal } from './modal.js';
import { toast } from './toast.js';
import { practiceBlock } from './practice.js';
import { iso, dedupeGloss } from '../js/utils.js';
import { tidyArDef, tidyShortGloss } from '../js/gloss.js';

// Parts of speech come from the dictionary data in English.
const POS_KEY = { noun: 'pos.noun', verb: 'pos.verb', adjective: 'pos.adjective', adverb: 'pos.adverb', pronoun: 'pos.pronoun', preposition: 'pos.preposition', conjunction: 'pos.conjunction', interjection: 'pos.interjection', determiner: 'pos.determiner', article: 'pos.article', numeral: 'pos.numeral', phrase: 'pos.phrase', idiom: 'pos.idiom', 'phrasal verb': 'pos.phrasal_verb', 'auxiliary verb': 'pos.auxiliary_verb' };
const posAr = (p) => { const k = POS_KEY[String(p || '').toLowerCase().trim()]; return k ? tr(k) : (p || ''); };

// مدخل «إملاء غلط» في القاموس (recieve ← receive) مش كلمة لوحدها: بنقرا التعريف اللي القاموس نفسه بيقول فيه
// «Misspelling of receive» ونرجّع الإملاء الصح، عشان الكارت ما يخليش المستخدم يحفظ الغلط ويتمرّن عليه.
export function misspellingOf(entry) {
  for (const m of (entry && entry.meanings) || []) {
    const x = String(m && m.def_en || '').match(/\bmiss(?:pelling|spelling|spelt|spelled)\s+of\s+([A-Za-z][A-Za-z'\u2019-]*(?:\s+[A-Za-z][A-Za-z'\u2019-]*){0,2})/i);
    if (x) return x[1].replace(/[.,;:!?)\s]+$/, '').trim().toLowerCase();
  }
  return '';
}

// Some stored definitions were saved cut off ("…without being incaut"). When one shows up, fetch the
// word again and replace the clipped text with the full sentence.
async function repairClipped(entry) {
  if (!isOnline()) return false;
  const clipped = entry.meanings.filter((m) => m.def_en && m.def_en.trim().length >= 80 && !/[.!?;:»"')]$/.test(m.def_en.trim()));
  if (!clipped.length) return false;
  try {
    const fresh = await lookupWord(entry.term);
    if (!fresh || !fresh.meanings || !fresh.meanings.length) return false;
    let changed = false;
    for (const bad of clipped) {
      const same = fresh.meanings.find((m) => m.pos === bad.pos && m.def_en && m.def_en.length > bad.def_en.length);
      const any = same || fresh.meanings.find((m) => m.def_en && m.def_en.length > bad.def_en.length);
      if (any) { bad.def_en = any.def_en; changed = true; }
    }
    if (changed) await saveEntry(entry);
    return changed;
  } catch { return false; }
}
// كريدت الصورة: لو المؤلف مجهول منعرضش كلمة «Unknown» للمستخدم — ملك عام بس.
function creditText(raw) {
  const s = String(raw || '')
    .replace(/\bunknown\b/gi, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\s*·\s*·/g, ' · ')
    .replace(/^[\s·,]+|[\s·,]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  // فاضي أو كله «public domain»؟ نعرض «ملك عام» بلغة الواجهة بدل قوسين فاضيين وتكرار.
  if (!s || /^[(\s·,]*public domain[)\s·,]*(·\s*public domain)?$/i.test(s)) return tr('wc.public_domain');
  return s;
}
export function renderWordCard(entry, { compact = false, enrich = null, page = false } = {}) {
  const root = h('article', { class: 'card word-card', 'aria-label': tr('wc.card_aria', { w: entry.term }) });
  let showAll = false; let accent = 'us'; let world = 'ar';
  let wdef = null; // تعريف ومثالين بلغة العالم // عالم الألماني/الفرنسي بينطق بلغته، مش بالإنجليزي
  let wl = ''; // لغة الكلمة نفسها، للنطق
  const wAccent = () => (wl ? accentOf(wl) : accent);
  let explainLang = 'en'; // لغة الشرح والأمثلة (تتبع لغة الكلمة)
  const spHint = () => (wl === 'de' ? 'de' : wl === 'fr' ? 'fr' : ''); let imgUrl = null; let translated = false; let arBusy = false; let arFailed = false; let practiceEl = null; let credit = '';
  // لغة المعاني: 'ar' = العربي زي ما هو. غير كده بنجيب ترجمة الكلمة للغة دي مرة واحدة ونحفظها.
  let ml = 'ar'; let gb = null;
  const mIdx = (m) => entry.meanings.indexOf(m);
  // حماية: ترجمة الكلمة لو طلعت قصاصة جملة (بادئة بـ«و» أو فيها مسافة) لازم تشترك في جذر مع ترجمة التعريف،
  // وإلا منعرضهاش — معنى غلط أسوأ من مفيش معنى. الكلمة المفردة بتعدي زي ما هي.
  const arStems = (v) => String(v || '').replace(/[\u064B-\u0652\u0640]/g, '').split(/[^\u0621-\u064A]+/).map((w) => w.replace(/^(و|ال|بال|لل)/, '')).filter((w) => w.length >= 3);
  const glossTrusted = (gloss, def) => {
    const g = String(gloss || '').trim(); if (!g) return false;
    const d = String(def || '').trim(); if (!d) return true;
    if (!/^و/.test(g) && !/\s/.test(g)) return true;
    const ds = arStems(d);
    return arStems(g).some((x) => ds.some((y) => x.includes(y) || y.includes(x)));
  };
  const mShort = (m) => { const g0 = glossAt(gb, m, mIdx(m)); return glossTrusted(g0, defAt(gb, m, mIdx(m))) ? g0 : ''; };
  const mDef = (m) => defAt(gb, m, mIdx(m));
  // شرح عربي متاح؟ (تعريف مترجم غير الترجمية القصيرة) — لو مفيش، بنسيب الشرح الإنجليزي ما يختفيش.
  const hasArDef = (m) => { const d = mDef(m); return !!(d && String(d).trim() && String(d).trim() !== String(mShort(m) || '').trim()); };
  // الكارت ما يفضلش من غير شرح أبدًا: لو مفيش تعريف عربي، الشرح الإنجليزي بيفضل ظاهر.
  const showEnDef = (m) => !!shownDef(m) && (explainLang === 'en' || (explainLang === 'ar' && !hasArDef(m)));
  // سطر فشل العربي بيظهر بس لو مفيش أي معنى عربي في الكارت كله
  const anyAr = () => (entry.meanings || []).some((x) => x && x.short_ar);
  // فيه تعريف أصلي في الكارت كله؟ لو مفيش، بلوك واحد بدل صفوف معاني فاضية.
  const anyDef = () => (entry.meanings || []).some((x) => !!shownDef(x));
  const arText = (x) => { if (typeof x !== 'string') return x; return isArabicText(x) ? ar(dedupeGloss(x)) : x; };
  // نضيفين قبل العرض: «عمل التعاون» ← «التعاون»، والنقطة الأخيرة في الشرح القصير تتشال.
  const defText = (x, pos) => (typeof x === 'string' ? arText(tidyArDef(x, pos)) : x);
  const shortText = (x) => (typeof x === 'string' ? arText(tidyShortGloss(x)) : x);
  meaningTarget().then(async (lang) => { ml = lang; if (lang === 'ar') return; const b = await meaningBundle(entry.term, entry.meanings, lang).catch(() => null); if (b) { gb = b; if (root.isConnected) draw(); } }).catch(() => {});
  langOf(entry.term).then((l) => { if (l && l !== wl) { wl = l; if (root.isConnected) draw(); } }).catch(() => {});
  // لغة الشرح = لغة الكلمة، والاستثناء الوحيد: كلمة إنجليزي + واجهة عربي ← الشرح عربي.
  const explainOf = (l) => ((l === 'en' || !l) && getLang() === 'ar') ? 'ar' : (l || 'en');
  getSettings().then((s) => { world = worldSettings(s).world; accent = world === 'de' ? 'de-DE' : world === 'fr' ? 'fr-FR' : s.accent; draw();
    langOf(entry.term).then((l) => {
      explainLang = explainOf(l);
      if (explainLang === 'en') prewarm(entry.term, accent, entry.audio || {});
      if (explainLang === 'de' || explainLang === 'fr') worldDefs(entry.term, explainLang).then((d) => { if (!d) return; wdef = d; if (root.isConnected) draw(); }).catch(() => {});
      if (root.isConnected) draw();
      ensureArDef();
    }).catch(() => {});
  });
  // الشرح العربي: كلمة إنجليزي في واجهة عربي لازم شرحها عربي. لو مفيش تعريف مترجم، بنترجمه مرة واحدة
  // بنفس نداء الأمثلة (طلب واحد، بيتخزن مع الكلمة)، ولو فشل بنسيب الشرح الإنجليزي ونسجّل السبب.
  let arDefBusy = false; let arDefTried = false; let arDefDone = false; // خلص المحاولة (نجحت أو فشلت)
  async function ensureArDef() {
    if (arDefBusy || arDefDone || explainLang !== 'ar' || !isOnline()) return;
    const m0 = entry.meanings.find((x) => x.common) || entry.meanings[0];
    if (!m0 || !shownDef(m0) || hasArDef(m0)) return;
    arDefBusy = true; arDefTried = true;
    try {
      // توفير البيانات بيقلل الصور والصوت، مش نص ترجمة بكايلوبايتات: شرح الكلمة بييجي حتى في وضع التوفير.
      setForceTranslate(true);
      let n = 0;
      try { n = await fillMore(entry, { limit: 6 }); } finally { setForceTranslate(false); }
      if (n) { await saveEntry(entry); if (root.isConnected) draw(); }
      else console.warn('[wc] تعريف عربي فاضي', entry.term);
    } catch (e) { console.warn('[wc] فشل ترجمة التعريف', entry.term, e && e.message); }
    finally { arDefBusy = false; arDefDone = true; if (root.isConnected) draw(); }
  }
  const onSet = () => { if (!root.isConnected) return bus.removeEventListener('change', onSet); getSettings().then((s) => { if (s.accent !== accent) { accent = s.accent; draw(); } }); }; bus.addEventListener('change', onSet);

  // مدخل إملاء غلط: مفيش إضافة لقايمة ولا تمرين عليه، وفيه لينك للإملاء الصح.
  const wrong = misspellingOf(entry);
  const rightHref = wrong ? '#/word/' + encodeURIComponent(wrong) : '';
  const blockedImg = isSensitiveTerm(entry.term);
  async function ensureImage() {
    if (blockedImg) { imgUrl = null; return; }
    imgUrl = (await getMainImageUrl(entry)) || null; credit = imageCredit(entry.term); draw();
  }

  // لغة الكلمة: أربع لغات، والاختيار بيتخزن مع الكلمة نفسها وبيغيّر لغة النطق فورًا.
  function langButton() {
    const names = { de: tr('accent.de'), fr: tr('accent.fr'), en: tr('accent.en'), ar: tr('accent.ar') };
    const btn = h('button', { class: 'btn pill wc-lang', type: 'button', 'aria-label': tr('wc.word_lang'), title: tr('wc.word_lang') },
      tr('wc.word_lang') + ': ' + (names[wl] || names.en));
    btn.onclick = () => {
      const body = h('div', { class: 'row gap wrap', role: 'group', 'aria-label': tr('wc.word_lang') });
      const m = openModal({ title: tr('wc.word_lang'), body });
      for (const code of ['de', 'fr', 'en', 'ar']) {
        body.append(h('button', { type: 'button', class: 'btn pick-opt' + (code === wl ? ' primary' : ''), 'aria-pressed': code === wl ? 'true' : 'false', onclick: () => { setWL(entry.term, code); markManualWL(entry.term); wl = code; m.close(); toast(names[code], 'success'); draw(); } }, names[code]));
      }
    };
    return btn;
  }

  // الترجمة العربية القصيرة مكانها تحت الكلمة على طول: قبل النطق والصور والشرح.
  // (قبل كده كانت جوه بلوك الشرح، فكانت بتختفي تحت شاشة كاملة من أزرار الصوت.)
  function glossBlock(first) {
    if (!first) return null;
    const showGloss = mShort(first) && (anyDef() || first.arUser || first.arSrc === 'dict');
    const mt = mShort(first) && first.arSrc === 'mt';
    const mine = first.arUser && first.short_ar;
    if (!showGloss && !mt && !mine) return null;
    return h('div', { class: 'wc-gloss' },
      showGloss ? h('div', { class: 'short-ar big pickable', role: 'button', tabindex: '0', 'aria-label': tr('wc.pick_title'), dir: isArabicText(mShort(first)) ? 'rtl' : 'ltr', onclick: () => openPicker(first), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPicker(first); } } }, shortText(mShort(first)), first.arSrc === 'mt' ? h('span', { class: 'badge mt' }, tr('wc.mt_gloss')) : (first.arCands && first.arCands.length <= 1 && first.arSrc !== 'dict') ? h('span', { class: 'badge dot', 'aria-hidden': 'true' }) : null) : null,
      mt ? h('button', { class: 'link-btn small', type: 'button', onclick: async (ev) => { ev.stopPropagation(); try { const C = await import('../services/community.js'); const me = await C.myProfile(); if (!me) { toast(tr('wc.tr_report_signin'), 'error'); return; } await C.report(me.username, 'ترجمة: ' + entry.term + ' | ' + mShort(first) + ' | ' + (first.arSrc || 'auto')); toast(tr('wc.tr_reported'), 'success'); } catch (e) { toast(tr('wc.tr_report_fail'), 'error'); } } }, tr('wc.tr_wrong')) : null,
      mine ? h('p', { class: 'pick-mine', dir: 'auto' }, tr('wc.pick_yours', { w: first.short_ar })) : null);
  }

  function listenButtons() {
    const set = async (a) => { accent = a; await saveSettings({ accent: a }); speak(entry.term, a, entry.audio, spHint()); draw(); };
    const listen = h('button', { class: 'btn primary', 'aria-label': tr('wc.listen_aria'), onclick: () => { if (!speak(entry.term, wAccent(), entry.audio, spHint())) toast(tr('wc.no_speech_api'), 'error'); } }, [icon('volume'), tr('wc.listen')]);
    // عالم الألماني/الفرنسي: لهجة واحدة بس — لغة العالم نفسها. لهجات الإنجليزي مالهاش لازمة هنا.
    if (wl === 'de' || wl === 'fr') {
      return h('div', { class: 'row gap wrap wc-pron', role: 'group', 'aria-label': tr('wc.pron_aria') },
        listen, sayItButton(), langButton());
    }
    return h('div', { class: 'row gap wrap wc-pron', role: 'group', 'aria-label': tr('wc.pron_aria') },
      listen, sayItButton(), langButton(),
      h('button', { class: 'btn pill', 'aria-pressed': accent === 'us', onclick: () => set('us') }, tr('accent.us')),
      h('button', { class: 'btn pill', 'aria-pressed': accent === 'uk', onclick: () => set('uk') }, tr('accent.uk')),
      h('button', { class: 'btn pill', 'aria-pressed': accent === 'au', onclick: () => set('au') }, tr('accent.au')));
  }

  function sayItButton() {
    if (!listenSupported()) return null; // no speech recognition in this browser: hide rather than show a dead button
    let busy = false;
    const panel = h('div', { class: 'pron-panel', hidden: true, 'aria-live': 'polite' });
    const btn = h('button', { class: 'btn', 'aria-label': tr('wc.say_aria'), onclick: async (e) => {
      if (busy) return; busy = true; const old = btn.textContent; btn.textContent = tr('wc.listening'); btn.disabled = true;
      try {
        const alts = await listenOnce(wl ? accentOf(wl) : langFor(accent));
        const score = pronScore(entry.term, alts);
        const heardText = alts[0]?.transcript || '';
        const heard = heardText ? ` (heard: "${heardText}")` : '';
        if (score >= 85) toast(tr('wc.pron_excellent', { s: num(score), h: heard }), 'success');
        else if (score >= 60) toast(tr('wc.pron_good', { s: num(score), h: heard }), 'success');
        else if (score >= 40) toast(tr('wc.pron_near', { s: num(score), h: heard }), 'warn');
        else toast(tr('wc.pron_low', { s: num(score), h: heard }), 'warn');
        // اللوحة: بتوريه الحروف اللي متسمعتش صح، مش درجة بس.
        const { chars } = pronDiff(entry.term, heardText);
        const bad = chars.filter((c) => !c.ok).length;
        clear(panel); panel.hidden = false;
        panel.append(
          h('div', { class: 'pron-score' }, tr('wc.pron_panel_score', { s: num(score) })),
          h('div', { class: 'pron-word', dir: 'ltr' }, chars.map((c) => (c.ok ? c.ch : h('span', { class: 'bad' }, c.ch)))),
          heardText ? h('div', { class: 'pron-heard' }, tr('wc.pron_heard', { h: iso(heardText) })) : null,
          h('div', { class: 'pron-note' }, bad ? tr('wc.pron_off') : tr('wc.pron_perfect')));
      } catch (err) {
        if (err.message === 'not-allowed') toast(tr('wc.mic_blocked'), 'error');
        else if (err.message === 'no-speech') toast(tr('wc.mic_nospeech'), 'warn');
        else toast(tr('wc.pron_na'), 'error');
      } finally { busy = false; btn.disabled = false; btn.textContent = old; }
    } }, [icon('mic'), tr('wc.say')]);
    return h('div', { class: 'pron-wrap' }, btn, panel);
  }

  // لو الترجمة الآلية للتعريف فيها نفس الكلمة العربية اللي في السطر الكبير (drought ← «فترة الجفاف»)، التعريف بيبان متناقض:
// الإنجليزي بيفضل الأول ومعاه التعريف العربي تحته بشارة «ترجمة آلية»، مش بيتقدّم كأنه مضبوط.
const stemAr = (x) => String(x || '').replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/^ال/, '').trim();
const selfRef = (def, short) => { const sh = stemAr(short); if (!def || !short || sh.length < 3 || !/[\u0600-\u06FF]/.test(sh) || /\s/.test(sh)) return false; return String(def).split(/[\s،,.؛:()«»"]+/).map(stemAr).some((w) => w === sh || w.replace(/^[وبلكف]/, '') === sh || (sh.length >= 4 && w.includes(sh))); };
  const CRUDE = /f+u+c+k|shit|cunt|\bdick|\bcock|pussy|bitch|bastard|\bass(hole)?\b|\barse|piss|whore|slut|prick|twat|wank|bollock|nigg|\bfag|retard|bugger/i;
  // تعريف ومثالين بلغة العالم — صغير، بيتحمّل عند الفتح، ومخزّن على الجهاز.
  function wdefBlock() {
    if (!wdef || !wdef.defs.length) return null;
    const st = { fontSize: '.85rem', lineHeight: '1.5', opacity: '.85', margin: '2px 0' };
    return h('section', { class: 'wdef', style: 'margin-top:10px;padding-top:8px;border-top:1px solid rgba(128,128,128,.25)' },
      h('h3', { style: 'font-size:.8rem;margin:0 0 6px;opacity:.7;font-weight:600' }, explainLang === 'de' ? 'Erklärung auf Deutsch' : 'Explication en français'),
      ...wdef.defs.map((x) => h('p', { dir: 'ltr', lang: explainLang, style: st }, x)),
      wdef.exs.length ? h('ul', { style: 'margin:6px 0 0;padding-inline-start:18px' }, wdef.exs.map((x) => h('li', { dir: 'ltr', lang: explainLang, style: { fontSize: '.8rem', lineHeight: '1.45', opacity: '.75' } }, x))) : null,
      h('a', { href: 'https://' + explainLang + '.wiktionary.org/wiki/' + encodeURIComponent(entry.term), target: '_blank', rel: 'noopener', style: 'display:inline-block;margin-top:6px;font-size:.7rem;opacity:.6' }, 'Wiktionary · CC BY-SA'));
  }

  function meaningBlock(m, i) {
    const isFirst = m === (entry.meanings.find((x) => x.common) || entry.meanings[0]); // its Arabic + English are already in the summary above
    // الرقم بيدل على إن فيه معاني تانية؛ لما يبقى فيه معنى واحد مفيش رقم بيوعد بحاجة مش موجودة
    const multi = entry.meanings.length > 1;
    const mTitle = multi ? tr('wc.meaning_n', { n: i + 1 }) : tr('wc.meaning');
    return h('section', { class: 'meaning', 'aria-label': mTitle },
      h('div', { class: 'meaning-head' }, h('h3', {}, mTitle), (m.pos && posAr(m.pos)) ? h('span', { class: 'badge' }, posAr(m.pos)) : null, i > 0 ? h('span', { class: 'badge diff' }, tr('wc.other_meaning')) : null),
      isFirst ? null : (mShort(m) ? h('div', { class: 'short-ar', dir: isArabicText(mShort(m)) ? 'rtl' : 'ltr' }, shortText(mShort(m)), m.arSrc && m.arSrc !== 'dict' ? h('span', { class: 'badge mt' }, tr(m.arSrc === 'unsure' ? 'wc.unsure_gloss' : 'wc.mt_gloss')) : null) : (ml !== 'ar' || anyAr() || serviceBusyMs() > 0 || isBlocked('translate') ? null : h('div', { class: 'muted small' }, entry.arV === 2 ? tr('wc.no_ar_reliable') : (arFailed ? tr('wc.ar_failed') : tr('wc.ar_loading'))))),
      ((isFirst && !(ml === 'ar' && selfRef(mDef(m), mShort(m)))) || !shownDef(m) || !showEnDef(m)) ? null : h('p', { class: 'en-def', dir: 'ltr', lang: 'en' }, h('span', { class: 'lbl' }, tr('wc.en')), shownDef(m)),
      // الليبل بيتبع النص اللي بيتعرض فعلاً، مش لغة الواجهة: لو رجعنا للعربي يبان «عربي» مش «DEUTSCH».
      (!isFirst && mDef(m) && mDef(m) !== mShort(m) && String(mDef(m)).trim() !== String(m.def_en || '').trim()) ? h('p', { class: 'ar-def', dir: isArabicText(mDef(m)) ? 'rtl' : 'ltr' }, h('span', { class: 'lbl' }, (ml === 'ar' || isArabicText(mDef(m))) ? tr('wc.ar') : langName(ml)), defText(mDef(m), m.pos), (ml === 'ar' && selfRef(mDef(m), mShort(m))) ? h('span', { class: 'badge mt' }, tr('wc.mt_gloss')) : null) : null,
      // الأمثلة الفاضية (نص إنجليزي وعربي فاضيين) ما تتعرضش: هيدر «أمثلة (١)» من غير نص عيب ظاهر.
      (() => { const exs = (m.examples || []).filter((ex) => String((ex && ex.en) || '').trim() || String((ex && ex.ar) || '').trim());
      // مثال المعنى الأساسي مفتوح افتراضياً: المثال هو اللي بيثبّت المعنى، ومكانه مش مخفي ورا ضغطة.
      return exs.length ? h('details', { class: 'examples fold', ...(isFirst ? { open: '' } : {}) }, h('summary', {}, tr('wc.examples', { n: exs.length })), exs.map((ex) => h('div', { class: 'example' },
        h('button', { class: 'icon-btn', 'aria-label': tr('wc.listen_example'), onclick: () => speak(ex.en, accent, {}) }, icon('volume')),
        h('div', {}, h('div', { class: 'ex-en' }, ex.en), ex.ar ? h('div', { class: 'ex-ar' }, ar(ex.ar)) : null)))) : (ctxSent ? h('div', { class: 'example' }, h('div', { class: 'ex-en', dir: 'ltr', lang: 'en' }, ctxSent), h('p', { class: 'muted small' }, tr('wc.from_your_sentence'))) : (isFirst ? null : h('p', { class: 'muted small' }, tr('wc.no_example')))); })(),
      (() => { const syn = (m.synonyms || []).filter((x) => !CRUDE.test(x)); if (!syn.length) return null;
        // كل كلمة في عزل اتجاه لوحدها والفاصلة بره العزل، عشان الفاصلة ما تطلعش قبل الكلمة في سطر عربي.
        const parts = [];
        syn.forEach((x, i) => { if (i) parts.push(h('span', { dir: 'rtl' }, tr('wc.list_sep'))); parts.push(h('span', { dir: 'ltr', lang: 'en' }, x)); });
        return h('p', { class: 'muted small' }, [tr('wc.synonyms', { list: '' }).replace('{list}', '').trim() + ' ', ...parts]); })(),
      (() => { const ant = (m.antonyms || []).filter((x) => !CRUDE.test(x)); if (!ant.length) return null;
        // نفس معالجة المرادفات: كل كلمة معزولة لوحدها والفاصلة بينهم بره العزل.
        const parts = [];
        ant.forEach((x, i) => { if (i) parts.push(h('span', { dir: 'rtl' }, tr('wc.list_sep'))); parts.push(h('span', { dir: 'ltr', lang: 'en' }, x)); });
        return h('p', { class: 'muted small' }, [tr('wc.antonyms', { list: '' }).replace('{list}', '').trim() + ' ', ...parts]); })());
  }

  let repaired = false;
  let ctxSent = ''; let ctxLoaded = false;
  const pickHost = h('div', { class: 'pick-host' });
  // بيكر المعنى: بيفتح كنافذة لوحده (مش جوه الكارت) عشان ما يتقطعش تحت شريط التابات،
  // وفيه لحد ٤ بدائل وزرار «المزيد» لو القايمة أطول، والجملة اللي الكلمة اتخدت منها فوقهم.
  // اختياره بيتحفظ (arUser) ومفيش أي حاجة آلية بتكتب فوقه، لكن يقدر يغيّره بنفسه في أي وقت.
  async function openPicker(m) {
    let cands = [];
    try { cands = await glossCandidates(entry.term, m, 'ar', 12); } catch { cands = []; }
    if (!cands.length) cands = (m.arCands && m.arCands.length) ? m.arCands : [];
    if (cands.length) { m.arCands = cands.slice(0, 12); saveEntry(entry).catch(() => {}); }
    const ctx = await getContexts(entry.term).catch(() => []);
    const body = h('div', { class: 'pick-body' });
    if (ctx.length && ctx[0] && ctx[0].s) body.append(h('p', { class: 'pick-sentence', dir: 'ltr', lang: 'en' }, ctx[0].s));
    if (!cands.length) { body.append(h('p', { class: 'muted small' }, tr('wc.pick_none'))); openModal({ title: tr('wc.pick_title'), body }); return; }
    const list = h('div', { class: 'pick-list' });
    const more = h('button', { type: 'button', class: 'btn wide' }, tr('wc.pick_more'));
    let modal = null;
    const paint = (n) => {
      clear(list);
      for (const c of cands.slice(0, n)) {
        const sel = c.g === m.short_ar;
        list.append(h('button', { type: 'button', class: 'btn pick-opt' + (sel ? ' primary' : ''), 'aria-pressed': sel ? 'true' : 'false', onclick: async () => {
          m.short_ar = c.g; m.arSrc = 'user'; m.arUser = 1;
          await saveEntry(entry).catch(() => {});
          if (modal) modal.close();
          toast(tr('wc.pick_saved'));
          draw();
        } }, [h('span', { class: 'pick-g', dir: 'rtl', lang: 'ar' }, c.g), h('span', { class: 'pick-meta' }, posAr(m.pos) + ((c.rev && c.rev.length) ? ' · ' + c.rev.slice(0, 3).join(', ') : ''))]));
      }
      more.hidden = cands.length <= n;
    };
    paint(4);
    more.onclick = () => paint(cands.length);
    body.append(list, more);
    modal = openModal({ title: tr('wc.pick_title'), body });
  }
  function draw() {
    clear(root); clear(pickHost);
    const common = entry.meanings.filter((m) => m.common); const rest = entry.meanings.filter((m) => !m.common);
    const first = common[0] || entry.meanings[0];
    const pos = [...new Set(entry.meanings.map((m) => m.pos))].slice(0, 4);
    root.append(
      h('header', { class: 'wc-head' }, h('div', {}, h('h2', { class: 'word-title', role: 'button', tabindex: '0', 'aria-label': tr('wc.listen_aria'), title: tr('wc.listen'), onclick: () => { if (!speak(entry.term, wAccent(), entry.audio, spHint())) toast(tr('wc.no_speech_api'), 'error'); }, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); speak(entry.term, wAccent(), entry.audio, spHint()); } } }, entry.term),
        h('div', { class: 'row gap wrap' }, h('span', { class: 'badge type-' + entry.type }, tr(TYPE_LABELS[entry.type] || 'wc.word')),
          entry.type === 'word' ? pos.filter((p) => p && posAr(p)).map((p) => h('span', { class: 'badge' }, posAr(p))) : null,
          entry.phonetic ? h('span', { class: 'phonetic', 'aria-label': tr('wc.phonetic_aria') }, entry.phonetic) : null)),
        page ? null : h('a', { class: 'btn small', href: '#/word/' + encodeURIComponent(entry.term) }, tr('common.open'))),
      wrong ? h('div', { class: 'notice warn misspell', role: 'note' },
        h('div', { class: 'row gap wrap' }, h('span', {}, tr('wc.misspell_title')), h('a', { class: 'btn small primary', href: rightHref, dir: 'ltr', lang: 'en' }, wrong)),
        h('div', { class: 'muted small' }, tr('wc.misspell_note'))) : null,
      glossBlock(first),
      listenButtons(),
      // مفيش صورة = مفيش صندوق خالص (الصندوق الرمادي الفاضي كان بيبان كأنه صورة مكسورة).
      blockedImg ? h('p', { class: 'muted small no-img' }, tr('wc.no_image')) : imgUrl ? h('figure', { class: 'hero-img' }, h('img', { src: imgUrl, alt: tr('wc.image_alt', { w: entry.term }), class: 'zoomable', title: tr('wc.zoom_hint'), onclick: () => openLightbox(imgUrl, entry.term, credit) }),
        h('figcaption', { class: 'muted small img-credit', title: creditText(credit) }, tr('wc.image_credit', { c: creditText(credit) }))) : null,
      first ? h('div', { class: 'summary' },
        (showEnDef(first)) ? h('div', { class: 'def-pair' }, h('p', { class: 'en-def', dir: 'ltr', lang: 'en' }, h('span', { class: 'lbl' }, tr('wc.def_en')), shownDef(first)), (mDef(first) && mDef(first) !== mShort(first) && String(mDef(first)).trim() !== String(first.def_en || '').trim()) ? h('p', { class: 'ar-def def-tr', dir: isArabicText(mDef(first)) ? 'rtl' : 'ltr' }, h('span', { class: 'lbl' }, tr('wc.def_tr')), defText(mDef(first), first.pos)) : null) : null,
        (explainLang === 'ar' && hasArDef(first)) ? h('p', { class: 'ar-def def-tr', dir: isArabicText(mDef(first)) ? 'rtl' : 'ltr' }, h('span', { class: 'lbl' }, tr('wc.def_ar')), defText(mDef(first), first.pos)) : null,
        // الترجمة مش جاية (داتا سيفر أو المزوّدين فشلوا): الشرح الإنجليزي بيفضل ظاهر، وبنقول للمستخدم ليه.
        (explainLang === 'ar' && !hasArDef(first) && arDefDone && !arDefBusy && !mShort(first)) ? h('p', { class: 'muted small', role: 'status' }, tr('wc.ar_def_na')) : null,
        null) : null, pickHost,
      entry.arabicPending && isOnline() ? (entry.meanings.some((m) => m.def_ar || m.short_ar) ? null : isBlocked('translate') ? h('p', { class: 'muted small' }, h('button', { class: 'link-btn', type: 'button', onclick: () => startFill() }, tr('scan.tr_btn'))) : serviceBusyMs() > 0 ? h('p', { class: 'muted small', role: 'status' }, tr('wc.ar_missing')) : arFailed && mmPaused() ? h('p', { class: 'muted small', role: 'status' }, tr('wc.defs_paused')) : arFailed ? h('p', { class: 'muted small' }, tr('wc.ar_failed') + ' ', h('button', { class: 'link-btn', type: 'button', onclick: () => startFill() }, tr('wc.retry'))) : h('p', { class: 'muted small', role: 'status' }, tr('wc.ar_loading'))) : null,
      // مفيش تعريف أصلي خالص (ولا ترجمة تعريف): بلوك واحد واضح بدل صفوف معاني فاضية.
      !anyDef() ? h('p', { class: 'notice', role: 'note' }, tr('wc.no_def')) : [
        common.map((m, i) => meaningBlock(m, i)),
        showAll ? rest.map((m, i) => meaningBlock(m, common.length + i)) : null,
        rest.length ? h('button', { class: 'btn wide', 'aria-expanded': showAll, onclick: async () => {
          showAll = !showAll; draw();
          if (showAll && isOnline() && rest.some((m) => !m.def_ar)) { await fillMore(entry); await saveEntry(entry); draw(); }
        } }, showAll ? tr('wc.show_less') : tr('wc.show_more', { n: rest.length })) : null,
      ],
      wrong ? null : h('div', { class: 'actions-row' }, actionsBlock()),
      contextBlock(), seenBlock(), (wrong ? null : (practiceEl ||= practiceBlock(entry, accent))), wdefBlock(), noteBlock());
  }

  const statusHost = h('span', { class: 'row gap status-host' });
  let statusSeq = 0;
  async function refreshStatus() {
    const my = ++statusSeq; const inLists = await listsContaining(entry.term);
    const st = inLists.length ? await getState(entry.term) : null;
    if (my !== statusSeq) return; // a newer refresh is in flight: only the latest one may draw (concurrent calls used to append duplicates)
    clear(statusHost); if (!inLists.length) return; const learned = st?.status === 'learned';
    let threshold = 3; try { threshold = (await getSettings()).learnThreshold ?? 3; } catch { /* الافتراضي */ }
    statusHost.append(h('span', { class: 'badge due-badge', id: 'due-badge' }, fmtDue(st)),
      // ليه الكلمة لسه «بتتعلم»؟ عدّاد صغير بيقول باقي كام إجابة صح، بدل ما الحالة تبان كأنها مش محسوبة.
      (!learned && st && (st.streak || 0) >= 0 && threshold > 0) ? h('span', { class: 'muted small learn-hint', id: 'learn-hint' }, tr('wc.left_to_learn', { n: num(Math.max(0, threshold - (st.streak || 0))) })) : null,
      h('button', { class: 'btn pill status ' + (learned ? 'learned' : 'learning'), 'aria-label': tr('wc.status_aria', { s: learned ? tr('counter.learned') : tr('counter.learning') }),
      onclick: async () => { await setStatus(entry.term, learned ? 'learning' : 'learned'); } }, learned ? [dot('learned'), tr('counter.learned')] : [dot('learning'), tr('counter.learning')]));
  }
  const onBus = () => { if (root.isConnected) refreshStatus(); else bus.removeEventListener('change', onBus); };
  bus.addEventListener('change', onBus);

  function actionsBlock() {
    refreshStatus();
    return [h('button', { class: 'btn primary', onclick: () => openAddToList([entry.term]) }, [icon('star'), tr('wc.add_to_list')]),
      h('a', { class: 'btn', href: '#/quiz?term=' + encodeURIComponent(entry.term) }, [icon('quiz'), tr('wc.practice_word')]), statusHost];
  }
  function contextBlock() {
    const host = h('details', { class: 'card ctx-card fold', hidden: true, 'aria-label': tr('wc.contexts_aria') });
    async function draw() {
      const list = await getContexts(entry.term); clear(host); host.hidden = !list.length; if (!list.length) return;
      host.append(h('summary', {}, tr('wc.my_sentences', { n: list.length })));
      for (const c of list) {
        const i = c.s.toLowerCase().indexOf(String(c.w).toLowerCase()); const line = i < 0 ? [c.s] : [c.s.slice(0, i), h('mark', {}, c.s.slice(i, i + c.w.length)), c.s.slice(i + c.w.length)];
        host.append(h('div', { class: 'example' }, h('button', { class: 'icon-btn', 'aria-label': tr('wc.listen_sentence'), onclick: () => speak(c.s, accent, {}) }, icon('volume')), h('div', { class: 'ex-en grow' }, line),
          h('button', { class: 'icon-btn', 'aria-label': tr('wc.remove_sentence'), onclick: async () => { await removeContext(entry.term, c.s); draw(); } }, icon('x'))));
      }
    }
    draw(); return host;
  }
  // Where else he met this word: every sentence from his own texts that contains it.
  function seenBlock() {
    const host = h('details', { class: 'card ctx-card fold', hidden: true, 'aria-label': tr('wc.seen_aria') });
    async function draw() {
      const list = await sentencesWith(entry.term, 3); clear(host); host.hidden = !list.length; if (!list.length) return;
      host.append(h('summary', {}, tr('wc.seen_title', { n: list.length })));
      host.append(h('p', { class: 'muted small' }, tr('wc.seen_note')));
      for (const c of list) {
        const i = c.s.toLowerCase().indexOf(String(entry.term).toLowerCase());
        const line = i < 0 ? [c.s] : [c.s.slice(0, i), h('mark', {}, c.s.slice(i, i + entry.term.length)), c.s.slice(i + entry.term.length)];
        host.append(h('div', { class: 'example' }, h('button', { class: 'icon-btn', 'aria-label': tr('wc.listen_sentence'), onclick: () => speak(c.s, accent, {}) }, icon('volume')), h('div', { class: 'ex-en grow', dir: 'ltr', lang: 'en' }, line)));
      }
    }
    draw().catch(() => {});
    return host;
  }
  let noteDraft = null; // اللي المستخدم كتبه ولسه ما اتحفظش
  function noteBlock() {
    const ta = h('textarea', { class: 'input', rows: 3, placeholder: tr('wc.note_ph'), 'aria-label': tr('wc.note_aria', { w: entry.term }) });
    const wrap = h('details', { class: 'notes' }, h('summary', {}, [icon('edit'), tr('wc.notes')]), ta);
    // المسودة بتفضل في الذاكرة: الكارت بيتعاد رسمه أحيانًا (تعبئة العربي، إصلاح تعريف، تحديث حالة)،
    // ولو الحفظ فشل كان النص بيضيع من الخانة مع إن الرسالة بتقول «النص لسه في الخانة».
    if (noteDraft != null) { ta.value = noteDraft; wrap.open = true; }
    getNote(entry.term).then((t) => { if (noteDraft != null) return; ta.value = t; if (t) wrap.open = true; });
    // الحفظ التلقائي بيتأكد من النتيجة: لو الكتابة على الجهاز فشلت بنقول للمستخدم على طول،
    // وممنوع يفضل فاكر إن الملاحظة اتحفظت وهي لأ. رسالة واحدة بس لحد ما تنجح مرة.
    let timer; let noteFailed = false;
    const saveNow = async () => {
      clearTimeout(timer);
      try { await saveNote(entry.term, ta.value); noteFailed = false; if (noteDraft === ta.value) noteDraft = null; }
      catch { if (!noteFailed) { noteFailed = true; toast(tr('err.note_failed'), 'error', 6000); } }
    };
    ta.addEventListener('input', () => { noteDraft = ta.value; clearTimeout(timer); timer = setTimeout(() => { saveNow(); }, 400); });
    ta.addEventListener('blur', () => { saveNow(); });
    return wrap;
  }
  // الجملة اللي الكلمة اتخدت منها بتتحمّل مرة واحدة، وبتتحل مكان «مفيش مثال» لأنها أقرب حاجة لمثال حقيقي عنده
  getContexts(entry.term).then((l) => { ctxSent = (l && l[0] && l[0].s) || ''; ctxLoaded = true; if (root.isConnected) draw(); }).catch(() => { ctxLoaded = true; });
  draw(); ensureImage();
  // One repair pass for definitions that were stored cut off.
  repairClipped(entry).then((ok) => { if (ok) draw(); }).catch(() => {});
  // تعبئة العربي: بنعلّم الحالة صح (جاري التحميل / فشل بعد كل المحاولات)، ومحاولة تانية تلقائية مرة واحدة بعد ٦ ثواني.
  let autoRetried = false;
  // محاولة تانية تلقائية مرة واحدة: فورًا بعد ما تنتهي فترة «الخدمة مشغولة»، أو بعد ٦ ثواني لو الفشل مش بسبب الزحمة.
  // ومفيش زرار إعادة بيعرض نفسه وقت الزحمة، لأن الضغط عليه مش هينجح.
  const settle = async () => { arBusy = false; arFailed = !!entry.arabicPending; try { await saveEntry(entry); } catch { /* ignore */ } if (root.isConnected) draw();
    const wait = serviceBusyMs() > 0 ? serviceBusyMs() + 500 : (mmPaused() ? 0 : 6000);
    if (arFailed && wait && !autoRetried && root.isConnected && isOnline() && !isBlocked('translate')) { autoRetried = true; setTimeout(() => { if (root.isConnected && isOnline() && !isBlocked('translate')) startFill(); }, wait); } };
  function startFill() { arFailed = false; arBusy = true; translated = true; if (root.isConnected) draw(); Promise.race([fillArabic(entry, { force: true }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 20000))]).then(settle).catch(() => { entry.arabicPending = true; settle(); }); }
  if (enrich) enrich.then(settle).catch(settle);
  else if ((entry.arabicPending || entry.arV !== 2) && isOnline() && !translated) {
    // أول لحظة في الصفحة الإعدادات ممكن تكون لسه ما وصلتش: بنقرر بعد ما توصل، وبعدها بنعيد الرسم
    // عشان زرار «ترجم» يظهر في نفس اللحظة اللي الترجمة فيها محجوبة، ومفيش ترجمة تلقائية من غير إذن.
    ensureSaver().then(() => {
      if (!root.isConnected) return;
      if (isBlocked('translate')) { draw(); return; }
      startFill();
    }).catch(() => {});
  }
  return root;
}

function openLightbox(src, title, credit) {
  const prev = document.activeElement;
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const btn = h('button', { class: 'lb-close', type: 'button', 'aria-label': tr('wc.close_image'), onclick: (e) => { e.stopPropagation(); close(); } }, '\u2715');
  const overlay = h('div', { class: 'lightbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('wc.image_alt', { w: title }), onclick: close },
    btn, h('img', { src, alt: tr('wc.image_alt', { w: title }) }), h('div', { class: 'lb-cap' }, title + (credit ? ' \u00b7 ' + credit : '')));
  document.body.append(overlay); document.addEventListener('keydown', onKey); btn.focus();

}
