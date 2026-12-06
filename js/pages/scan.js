import { icon } from '../../components/icons.js';
import { docThemeButton } from '../../components/docThemePicker.js';
import { eyeButton } from '../../components/eyeComfort.js';
import { t as tr, num, getLang } from '../i18n.js';
import { h, clear, spinner, notice } from '../dom.js';
import { confirmDialog } from '../../components/modal.js';
import { recognizeImage } from '../../services/ocrService.js';
import { lookupWord } from '../../services/dictionaryService.js';
import { openAddToList } from '../../components/addToList.js';
import { toast } from '../../components/toast.js';
import { isOnline } from '../../services/network.js';
import { kUrl } from '../../services/proxy.js';
import { loadFreq, rankOf, STOP as WP_STOP } from '../../services/wordPicker.js';
import { signedIn, accessToken } from '../../services/community.js';
import { normalizeTerm, arNum } from '../utils.js';
import { translateToArabic, translateToEnglish } from '../../services/translationService.js';
import { articleText } from '../../services/articleText.js';
import { lemmaCandidates } from '../../services/lemma.js';
import { speak, prewarm, speakSequence, stopSpeaking, accentFold, egSkel, langFor, isArabicText, textLang, langForText } from '../../services/speechService.js';
import { remoteLang } from '../../services/ttsAudio.js';
import { buildScript, play as playPodcast, stop as stopPodcast, estimateMinutes } from '../../services/podcast.js';
import { onTts, prefetchRemote } from '../../services/ttsAudio.js';
import { pickWords, toTerms } from '../../services/wordPicker.js';
import { generateQuestions, toRunner } from '../../services/quizGen.js';
import { runSession as runQuiz } from '../../components/quizRunner.js';
import { isBlocked, noteBlocked } from '../../services/dataSaver.js';
import { startDocRead, pauseDocRead, resumeDocRead, stopDocRead, isDocReading, onDocPlayer } from '../../services/docPlayer.js';
let docUnsub = null; // مشترك واحد بس لشريط القارئ مهما اتعاد رسم الصفحة
// Part-of-speech label for the word popup: a real translation when we have one, the raw tag otherwise.
const posLabel = (p) => { const k = 'pos.' + String(p || '').toLowerCase().trim().replace(/\s+/g, '_'); if (k === 'pos.') return p || ''; const v = tr(k); return v === k ? (p || '') : v; };

import { getSettings, saveSettings, addContext, addText, kvGet, kvSet, getAllStates, termsOfLists, isDueState } from '../store.js';
import { parseDocument, DOC_ACCEPT, docKind } from '../../services/docImport.js';

const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'is', 'it', 'on', 'at', 'for', 'be', 'as', 'by']);
export async function render(host, ctx = {}) {
  const selected = new Set(); const textHost = h('div', { class: 'ocr-text', 'aria-label': tr('scan.read_hint') }); const status = h('div', {});
  const counter = h('strong', {}, '0'); let hideShort = false;
  const camera = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'visually-hidden', id: 'cam-input' });
  const gallery = h('input', { type: 'file', accept: 'image/*', class: 'visually-hidden', id: 'file-input' });
  const paste = h('textarea', { class: 'input', rows: 8, dir: 'auto', placeholder: tr('scan.paste_ph'), 'aria-label': tr('scan.paste_pick_ph') });
  const preview = h('img', { class: 'scan-preview', alt: tr('scan.page_alt'), hidden: true });
  const chips = h('div', { class: 'sel-chips', 'aria-label': tr('scan.sel_words_aria') });
  const drawChips = () => { clear(chips); const acc = accentNow; for (const w of selected) chips.append(h('span', { class: 'sel-chip' }, h('span', {}, w), h('button', { type: 'button', class: 'icon-btn small', 'aria-label': tr('scan.listen_word_aria', { w }), onclick: () => speakMaybe(w) }, icon('volume')), h('button', { type: 'button', class: 'icon-btn small', 'aria-label': tr('scan.remove_word_aria', { w }), onclick: () => { const t = textHost.querySelector(`.tok[data-w="${CSS.escape(w)}"]`); if (t) toggle(t, false); else { selected.delete(w); update(); } } }, icon('x')))); };
  let accentNow = 'us'; getSettings().then((st) => { accentNow = st.accent || 'us'; });
  const hint = h('p', { class: 'muted small', hidden: true }, tr('scan.help_long'));
  const pickCount = h('strong', {}, '0');
  // نطق مع رسالة واضحة: لو الجهاز مفيهوش صوت للغة النص، بنقولها بدل ما نقرأ عربي أو ألماني بصوت إنجليزي.
  const docHint = () => textLang(String(lastText || '').slice(0, 4000));
  const noVoiceMsg = (text) => { const l = textLang(text) || docHint(); return l === 'ar' ? tr('tts.no_ar_voice') : l === 'de' ? tr('tts.no_de_voice') : tr('scan.tts_unavailable'); };
  // تنبيه الصوت جوه البوب-أب نفسه: توست عايم كان بيغطي تلت الكارت.
  const speakMaybe = (text, audio) => {
    const ok = speak(text, accentNow, audio || {}, docHint());
    if (!ok) {
      const m = noVoiceMsg(text);
      if (!pop.hidden) { let n = pop.querySelector('.wp-note'); if (!n) { n = h('div', { class: 'wp-note muted small', dir: 'rtl' }); pop.append(n); } n.textContent = m; placePop(activeTok); }
      else toast(m, 'info', 3400);
    }
    return ok;
  };
  // ملاحظة ثابتة فوق المستند: لو المستند بلغة مفيهاش صوت على الجهاز، بنقولها قبل ما يدوس.
  // لو مسار الصوت مردّش (الخدمة مزنوقة أو مفيش نت) بنقولها بدل ما الدوسة تبقى ميتة.
  onTts((ev) => { if (ev === 'blocked') toast(tr('tts.cooldown'), 'info', 3400); else if (ev === 'failed') toast(tr('tts.unavailable'), 'info', 3400); });
  const voiceNote = h('div', { class: 'doc-note muted small', id: 'doc-no-voice', hidden: true });
  // صوتنا (جوجل) بيقرا العربي والألماني على أي جهاز، فالتنبيه ما يظهرش إلا لو مفيش صوت جهاز ولا مسار صوت.
  const refreshVoiceNote = () => { const dl = docHint(); const need = dl === 'ar' || dl === 'de'; const ok = !need || !!langForText('', dl) || !!remoteLang(dl); voiceNote.hidden = ok; voiceNote.textContent = ok ? '' : tr(dl === 'ar' ? 'tts.no_ar_voice' : 'tts.no_de_voice'); };
  const clearSel = () => { selected.clear(); textHost.querySelectorAll('.tok.sel').forEach((t) => { t.classList.remove('sel'); t.setAttribute('aria-pressed', 'false'); }); update(); };
  const POS_AR = { noun: tr('pos.noun'), verb: tr('pos.verb'), adjective: tr('pos.adjective'), adverb: tr('pos.adverb'), pronoun: tr('pos.pronoun'), preposition: tr('pos.preposition'), conjunction: tr('pos.conjunction'), interjection: tr('pos.interjection'), determiner: tr('pos.determiner'), numeral: tr('pos.numeral'), phrase: tr('pos.phrase'), idiom: tr('pos.idiom'), word: tr('scan.pos_word') };
  async function copyText(t) { try { await navigator.clipboard.writeText(t); } catch { const ta = h('textarea', { style: 'position:fixed;opacity:0' }); ta.value = t; document.body.append(ta); ta.select(); try { document.execCommand('copy'); } catch { /* ignore */ } ta.remove(); } toast(tr('scan.copied'), 'success', 1500); }
  const pickBar = h('div', { class: 'pick-bar', hidden: true, role: 'region', 'aria-label': tr('scan.sel_words_aria') },
    h('span', { class: 'pick-count' }, pickCount, ' ' + tr('scan.selected_suffix')),
    h('button', { class: 'btn', type: 'button', onclick: async () => { for (const w of [...selected]) { if (!selected.size) break; speakMaybe(w); await new Promise((r) => setTimeout(r, 1800)); } } }, [icon('volume'), tr('wc.listen')]),
    h('button', { class: 'btn primary', type: 'button', onclick: () => { const terms = [...selected]; if (!terms.length) return; openAddToList(terms, { onDone: () => { clearSel(); markKnown(); toast(tr('scan.prefetching')); terms.reduce((pr, t) => pr.then(() => lookupWord(t).catch((e) => { if (e && e.name === 'OfflineError') toast(tr('scan.offline_details'), 'info'); })), Promise.resolve()); } }); } }, [icon('star'), tr('wc.add_to_list')]),
    h('button', { class: 'btn', type: 'button', onclick: () => { textHost.querySelectorAll('.tok').forEach((tk) => { if (!selected.has(tk.dataset.w)) toggle(tk, true); }); } }, tr('scan.select_all')),
    h('button', { class: 'btn', type: 'button', onclick: () => copyText([...selected].join(', ')) }, tr('scan.copy')),
    h('button', { class: 'btn', type: 'button', 'aria-label': tr('scan.clear_sel_aria'), onclick: () => clearSel() }, [icon('x'), tr('scan.delete')]));
  const syncBarPad = () => {
    if (pickBar.hidden) { textHost.style.paddingBottom = ''; return; }
    const nav = document.querySelector('.tabbar, nav.tabbar, .bottom-nav');
    const navH = nav ? nav.getBoundingClientRect().height : 0;
    textHost.style.paddingBottom = (pickBar.getBoundingClientRect().height + navH + 24) + 'px';
  };
  const update = () => { counter.textContent = arNum(selected.size); pickCount.textContent = arNum(selected.size); pickBar.hidden = !(readMode && !sentMode && selected.size); addBtn.disabled = !selected.size; drawChips(); syncBarPad(); requestAnimationFrame(syncBarPad); };
  window.addEventListener('resize', () => syncBarPad());
  const addBtn = h('button', { class: 'btn primary', disabled: true, onclick: async () => {
    const terms = [...selected]; openAddToList(terms, { onDone: () => { toast(tr('scan.prefetching')); terms.reduce((p, t) => p.then(() => lookupWord(t).catch((e) => { if (e && e.name === 'OfflineError') toast(tr('scan.offline_details'), 'info'); })), Promise.resolve()); } });
  } }, tr('scan.add_selected'));

  let dragMode = null, dragTok = null, dragMoved = false, readMode = false, activeTok = null;
  const toggle = (tok, force) => { const w = tok.dataset.w; const on = force ?? !selected.has(w);
      textHost.querySelectorAll(`.tok[data-w="${CSS.escape(w)}"]`).forEach((t) => { t.classList.toggle('sel', on); t.setAttribute('aria-pressed', on); }); on ? selected.add(w) : selected.delete(w); update(); };
    // Long press a word to start selecting; then a normal tap adds or removes other words.
    let lpTimer = null, lpFired = false, lpAt = 0, lpX = 0, lpY = 0, selDrag = null;
    // في وضع القراءة: دوسة قصيرة = تنطق الكلمة (زي الأول)، وضغطة مطولة أو سحب = تحديد.
    // أول ما يبقى فيه تحديد، الدوسات بعده بتزوّد أو تشيل من التحديد لحد ما يتمسح.
    const tokAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest ? el.closest('.tok') : null; };
    const startSel = (t) => { toggle(t, true); try { navigator.vibrate?.(25); } catch { /* ignore */ } selDrag = { last: t }; textHost.classList.add('sel-drag'); };
    textHost.addEventListener('pointerdown', (e) => {
      const t = e.target.closest('.tok'); if (!t || !readMode) return;
      lpFired = false; lpX = e.clientX; lpY = e.clientY; clearTimeout(lpTimer);
      lpTimer = setTimeout(() => {
        lpFired = true; lpAt = Date.now(); lpTimer = null;
        hidePop(); closeSheet(); try { window.getSelection?.().removeAllRanges(); } catch { /* ignore */ }
        startSel(t);
      }, 450);
    });
    textHost.addEventListener('pointermove', (e) => {
      if (selDrag) { // سحب بعد الضغطة المطولة: بحدد كل كلمة بيعدي عليها
        const t = tokAt(e.clientX, e.clientY);
        if (t && t !== selDrag.last) { selDrag.last = t; toggle(t, true); }
        if (e.cancelable) e.preventDefault();
        return;
      }
      if (lpTimer && Math.hypot(e.clientX - lpX, e.clientY - lpY) > 18) { clearTimeout(lpTimer); lpTimer = null; }
    });
    textHost.addEventListener('pointerup', () => { clearTimeout(lpTimer); lpTimer = null; selDrag = null; textHost.classList.remove('sel-drag'); });
    textHost.addEventListener('pointercancel', () => { clearTimeout(lpTimer); lpTimer = null; selDrag = null; textHost.classList.remove('sel-drag'); });
    textHost.addEventListener('touchmove', (e) => { if (selDrag && e.cancelable) e.preventDefault(); }, { passive: false });
    textHost.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { clearTimeout(lpTimer); lpTimer = null; } });
    textHost.addEventListener('contextmenu', (e) => { if (readMode && e.target.closest('.tok')) e.preventDefault(); });

    textHost.addEventListener('click', (e) => {
      const t = e.target.closest('.tok');
      if (t && readMode && (Date.now() - lpAt < 700)) { lpFired = false; return; } // الضغطة المطولة اتكفلت بالكلمة
      if (t && readMode && selected.size) { // التحديد شغال: الدوسة بتضيف أو تشيل
        try { window.getSelection?.().removeAllRanges(); } catch { /* ignore */ }
        const on = !selected.has(t.dataset.w); toggle(t); try { navigator.vibrate?.(12); } catch { /* ignore */ }
        toast(on ? tr('scan.selected_toast') : tr('scan.unselected_toast'), 'info', 1400);
        return;
      }
      if (t && readMode) { readWord(t); return; } // دوسة عادية: تنطق الكلمة وتفتح تفاصيلها
      if (t && dragMode === null) { toggle(t); openSheet(t.dataset.w, toggle, t); }
    });
    textHost.addEventListener('pointerdown', (e) => { const t = e.target.closest('.tok'); if (t && !readMode && e.pointerType === 'mouse') { dragMode = !selected.has(t.dataset.w); dragTok = t; dragMoved = false; toggle(t, dragMode); e.preventDefault(); } });
    textHost.addEventListener('pointerdown', (e) => { const t = e.target.closest('.tok'); if (t && readMode) prewarm(t.dataset.w, accentNow, {}); }, { passive: true });
    textHost.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList?.contains('tok')) { e.preventDefault(); e.target.click(); } });
    textHost.addEventListener('pointerover', (e) => { const t = e.target.closest('.tok'); if (t && dragMode !== null) { if (t !== dragTok) dragMoved = true; toggle(t, dragMode); } });
    window.addEventListener('pointerup', () => { if (dragTok && !dragMoved && textHost.isConnected) openSheet(dragTok.dataset.w, toggle, dragTok); dragTok = null; setTimeout(() => (dragMode = null), 0); });
  // The sentence a tapped word sits in (paragraph = consecutive non-empty lines).
  function sentenceFor(tok) {
    const line = tok.parentElement; const lines = [...textHost.children]; let a = lines.indexOf(line); if (a < 0) return '';
    let b = a; while (a > 0 && lines[a - 1].textContent.trim()) a--; while (b < lines.length - 1 && lines[b + 1].textContent.trim()) b++;
    let text = '', pos = 0;
    for (let i = a; i <= b; i++) { if (i === lines.indexOf(line)) { let off = 0; for (const n of line.childNodes) { if (n === tok) break; off += n.textContent.length; } pos = text.length + off; } text += lines[i].textContent + ' '; }
    const re = /[^.!?\u061f\u2026]+(?:[.!?\u061f\u2026]+["'\u201d\u2019)\]]*|$)/g; let m;
    while ((m = re.exec(text))) { if (pos >= m.index && pos < m.index + m[0].length) return m[0].replace(/\s+/g, ' ').trim(); if (m[0].length === 0) re.lastIndex++; }
    return '';
  }
  // Read mode (pasted text): tapping a word only pronounces it and shows its translation. Nothing is selected.
  // A small popover right above the tapped word: Arabic, one short English meaning, listen and add.
  const pop = h('div', { class: 'word-pop', role: 'status', hidden: true }); document.body.append(pop);
  const hidePop = () => { pop.hidden = true; clear(pop); activeTok?.classList.remove('active'); activeTok = null; };
  function placePop(tok) {
    if (pop.hidden || !tok.isConnected) return; const r = tok.getBoundingClientRect(); const sx = window.scrollX, sy = window.scrollY;
    pop.style.left = '0px'; pop.style.top = '0px'; const w = pop.offsetWidth, hgt = pop.offsetHeight; const vw = document.documentElement.clientWidth;
    let left = r.left + r.width / 2 - w / 2; left = Math.max(6, Math.min(left, vw - w - 6));
    const above = r.top > hgt + 70; pop.classList.toggle('below', !above);
    pop.style.left = (left + sx) + 'px'; pop.style.top = ((above ? r.top - hgt - 8 : r.bottom + 8) + sy) + 'px';
    pop.style.setProperty('--ax', Math.max(12, Math.min(w - 12, r.left + r.width / 2 - left)) + 'px');
  }
  document.addEventListener('pointerdown', (e) => { if (!pop.hidden && !pop.contains(e.target) && !e.target.closest?.('.tok')) hidePop(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hidePop(); });
  window.addEventListener('hashchange', () => { pop.remove(); if (ra) raStop(false); stopDocRead(); }, { once: true });
  const shortDef = (d) => { let t = String(d || '').trim(); const m = t.match(/^\([^)]*\)\s*(.+)$/); if (m && m[1].length > 8) t = m[1]; return t.length > 64 ? t.slice(0, 61).replace(/\s+\S*$/, '') + '…' : t; };
  // قاموس ألماني→عربي محلي: الباكدج بيتحمّل مرة واحدة ويفضل في الكاش.
  let deDictP = null;
  function deDict() {
    if (!deDictP) deDictP = fetch('data/packs/core-de.json', { cache: 'force-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { const m = new Map(); for (const e of (d && d.words) || []) if (e && e.ar) m.set(String(e.w).toLowerCase(), { ar: e.ar, mt: e.src === 'mt' }); return m; })
      .catch(() => { deDictP = null; return null; });
    return deDictP;
  }
  // الكلمة المصرّفة (schläft, beantwortet) مش موجودة زي ما هي: نشيل النهاية أو ge- ونجرب الجذر.
  function deLemma(dict, w) {
    const t = String(w || '').toLowerCase().replace(/[^a-zäöüß]/g, '');
    if (!t || !dict) return null;
    const tries = [];
    for (const suf of ['st', 'et', 'en', 'e', 't']) if (t.length > suf.length + 2 && t.endsWith(suf)) tries.push(t.slice(0, -suf.length) + 'en', t.slice(0, -suf.length));
    if (t.startsWith('ge') && t.length > 4) tries.push(t.slice(2));
    for (const x of tries) { const hit = dict.get(x); if (hit) return hit; }
    return null;
  }
  async function readWord(tok, opts = {}) {
    const w = tok.dataset.w; const sentence = sentenceFor(tok); let baseTerm = w; activeTok?.classList.remove('active'); activeTok = tok; tok.classList.add('active'); closeSheet();
    if (isDocReading()) stopDocRead();
    if (!opts.silent && !ra?.active && !isBlocked('audio')) speakMaybe(w);
    // كلمة عربي أو ألماني مش كلمة إنجليزي: مبنبعتهاش للقاموس الإنجليزي (كان بيرجّعها زي ما هي «ترجمة آلية»)
    // ومبنعرضش نضيفها لقوايم إنجليزي.
    const lineLang = textLang(sentence) || docHint(); // لغة السطر اللي فيه الكلمة، مش لغة المستند كله
    const wLang = /[\u0600-\u06FF\u0750-\u077F]/.test(w) ? 'ar' : ((tok.getAttribute('lang') === 'de' || lineLang === 'de') ? 'de' : '');
    if (wLang) {
      const gl = h('div', { class: 'wp-en', dir: wLang === 'ar' ? 'ltr' : 'rtl', lang: wLang === 'ar' ? 'en' : 'ar' }, '…');
      const say2 = () => { const ok = speak(w, accentNow, {}, wLang); if (!ok) toast(noVoiceMsg(w), 'info', 3400); };
      clear(pop); pop.hidden = false;
      if (wLang === 'ar') {
        // كلمة عربي: نفس popover الإنجليزي — الكلمة + «ضيف لقايمة» + المعنى الإنجليزي،
        // وسطر صغير جواه لو مفيش صوت عربي متثبت (مش banner برّه).
        const hasArVoice = !!langForText('', 'ar');
        const addAr = h('button', { class: 'wp-btn', type: 'button', 'aria-label': tr('scan.add_word_aria', { w }), onclick: () => openAddToList([w], { onDone: async () => { if (sentence) { await addContext(w, sentence, w); toast(tr('scan.saved_with_sentence'), 'success'); } markKnown(); if (isOnline()) lookupWord(w).catch(() => {}); } }) }, icon('plus'));
        pop.append(h('div', { class: 'wp-row' }, h('strong', { class: 'wp-word', dir: 'rtl', lang: 'ar' }, w), hasArVoice ? h('button', { class: 'wp-btn', type: 'button', 'aria-label': tr('scan.listen_again_aria', { w }), onclick: say2 }, icon('volume')) : null, addAr), gl);
        if (!hasArVoice) pop.append(h('div', { class: 'muted small', dir: 'rtl', style: 'margin-top:4px' }, tr('scan.no_ar_voice_note')));
      } else {
        pop.append(h('div', { class: 'wp-row' }, h('strong', { class: 'wp-word', dir: 'ltr', lang: 'de' }, w), h('button', { class: 'wp-btn', type: 'button', 'aria-label': tr('scan.listen_again_aria', { w }), onclick: say2 }, icon('volume'))), gl);
      }
      prefetchRemote(wLang, w); // نجهّز الصوت من دلوقتي عشان أول دوسة تبقى جاهزة
      placePop(tok);
      if (wLang === 'de') {
        const dict = await deDict();
        if (activeTok !== tok) return;
        const hit = dict && (dict.get(w.toLowerCase()) || dict.get(w) || deLemma(dict, w));
        if (hit) { gl.textContent = hit.mt ? hit.ar + ' · ' + tr('wc.mt_gloss') : hit.ar; placePop(tok); return; }
        // الكلمة مش في قاموس الأوفلاين: بنقول ده صريح. مفيش ترجمة أونلاين للكلمة (de|ar من MyMemory بترجّع كلام غلط).
        gl.textContent = dict ? tr('scan.de_miss') : tr('scan.de_no_dict');
        placePop(tok); return;
      }
      // وضع التوفير: مفيش ترجمة تلقائية للكلمة العربي، فبنحط زرار «ترجم» المستخدم بيدوسه بنفسه.
      if (wLang === 'ar' && isBlocked('translate')) {
        const tb = h('button', { class: 'btn small', type: 'button', 'aria-label': tr('scan.tr_btn'), onclick: async () => {
          tb.disabled = true; tb.textContent = '…'; let out = '';
          try { const r3 = await translateToEnglish(w, { force: true }); out = ((r3 && r3.words) || []).slice(0, 4).join(' · '); } catch { /* none */ }
          if (activeTok !== tok) return;
          if (out) { gl.textContent = out; tb.remove(); placePop(tok); return; }
          toast(tr('scan.no_translation'), 'info'); tb.textContent = tr('scan.tr_btn'); tb.disabled = false;
        } }, tr('scan.tr_btn'));
        gl.textContent = '';
        pop.querySelector('.wp-row')?.append(tb);
        placePop(tok); return;
      }
      if (!isOnline()) { gl.textContent = tr('scan.needs_net_tr'); placePop(tok); return; }
      try { const r2 = await translateToEnglish(w); const ws = (r2 && r2.words) || []; if (activeTok !== tok) return; gl.textContent = ws.length ? (ws.slice(0, 4).join(' · ') + (r2.approx ? ' · ' + tr('scan.near', { w: r2.approx }) : '')) : tr('scan.no_translation'); } catch { if (activeTok !== tok) return; gl.textContent = tr('scan.no_translation'); }
      placePop(tok); return;
    }
    const arEl = h('span', { class: 'wp-ar ar', dir: 'rtl', lang: 'ar' }, '…'); const enEl = h('div', { class: 'wp-en' });
    const addBtnP = h('button', { class: 'wp-btn', type: 'button', 'aria-label': tr('scan.add_word_aria', { w }), onclick: () => openAddToList([baseTerm], { onDone: async () => { if (sentence) { await addContext(baseTerm, sentence, w); toast(tr('scan.saved_with_sentence'), 'success'); } markKnown(); if (isOnline()) lookupWord(baseTerm).catch(() => {}); } }) }, icon('plus'));
    clear(pop); pop.hidden = false;
    // وضع توفير البيانات: مفيش ترجمة تلقائية، فبنجيب زر «ترجم» بدالها بدل مكان فاضي.
    const trNow = isBlocked('translate') ? h('button', { class: 'btn small', type: 'button', 'aria-label': tr('scan.tr_btn'), onclick: async () => { trNow.disabled = true; trNow.textContent = '…'; let out = ''; try { out = await translateToArabic(w, { force: true }); } catch { /* none */ } if (out) { arEl.textContent = out; arEl.hidden = false; trNow.remove(); return; } toast(tr('scan.no_translation'), 'info'); trNow.textContent = tr('scan.tr_btn'); trNow.disabled = false; } }, tr('scan.tr_btn')) : null;
    if (trNow) arEl.textContent = '';
    pop.append(h('div', { class: 'wp-row' }, h('strong', { class: 'wp-word' }, w), arEl, h('button', { class: 'wp-btn', type: 'button', 'aria-label': tr('scan.listen_again_aria', { w }), onclick: () => speakMaybe(w) }, icon('volume')), trNow, addBtnP), enEl);
    if (tok.dataset.heard && (tok.classList.contains('ra-bad') || tok.classList.contains('ra-unsure'))) pop.append(h('div', { class: 'wp-heard', dir: 'rtl' }, tr('scan.heard_line', { w: tok.dataset.heard }), h('span', { class: 'muted small' }, tr('scan.heard_note'))));
    placePop(tok);
    // زر «جرّب تاني»: بيعيد السؤال من الأول (force) بدل ما يسيب مكان المعنى فاضي من غير تفسير.
    const retryRow = () => h('button', { class: 'btn small wide', type: 'button', onclick: (ev) => { ev.stopPropagation(); readWord(tok, { force: true, silent: true }); } }, tr('scan.tr_retry'));
    if (!isOnline()) { arEl.textContent = ''; enEl.textContent = tr('scan.needs_net_tr'); placePop(tok); return; }
    let r = null; for (const c of [w, ...lemmaCandidates(w)]) { try { r = await lookupWord(c, { force: !!opts.force, light: true }); if (r) break; } catch { /* try next */ } }
    if (activeTok !== tok) return;
    const e = r && (r.entry || r); const ms = e?.meanings || []; if (e?.term) baseTerm = e.term;
    const arUI = getLang() === 'ar';
    // السطر العربي الكبير = معنى القاموس دايمًا. المترجم الآلي (MyMemory) بيسد مكانه بس لو القاموس مالوش معنى،
    // عشان مايحطّش ترجمة سياقية غلط فوق معنى صح (fox كانت بتطلع «خدع, أربك» بدل «ثعلب»).
    // نفس ترتيب صفحة الكلمة: أول معنى مرتّب (m0) هو اللي بيحدد النوع والمعنى، مش «أول معنى فيه ترجمة» (ده كان بيطلّع ضجة لـ storm).
    // الجملة اللي الكلمة فيها بتقدر تغيّر المعنى بس لو تعريف معنى تاني من الأربعة الأوائل بيتشارك معاها ٢ كلمة على الأقل وأكتر من m0.
    const STOP = new Set('the and for that with this from was were are but not you have had has his her its our they them their there then than into over some very will would could should been being what when where which while who whom'.split(' '));
    const toks = (x) => String(x || '').toLowerCase().match(/[a-z]{3,}/g)?.filter((y) => !STOP.has(y)) || [];
    const sent = new Set(toks(sentence).filter((y) => y !== w.toLowerCase() && y !== (e?.term || '').toLowerCase()));
    const overlap = (m) => { const bag = new Set(toks(m.def_en).concat((m.synonyms || []).flatMap(toks), (m.examples || []).flatMap((x) => toks(x.en)))); let n = 0; for (const y of sent) if (bag.has(y)) n++; return n; };
    const pickM = () => {
      let chosen = ms[0] || null;
      if (chosen && sent.size) { const o0 = overlap(chosen); const alt = ms.slice(1, 4).filter((m) => m.short_ar).map((m) => ({ m, o: overlap(m) })).sort((a, b) => b.o - a.o)[0]; if (alt && alt.o >= 2 && alt.o > o0) chosen = alt.m; }
      // لو المعنى المختار مالوش ترجمة: نجرّب معنى بنفس النوع بس، ولو مفيش نسيب الترجمة الآلية تسد المكان (معلّمة)، ما نستعيرش معنى من نوع تاني.
      if (chosen && !chosen.short_ar) chosen = ms.find((m) => m.short_ar && m.pos === chosen.pos) || chosen;
      return chosen;
    };
    let chosen = pickM();
    let bigAr = chosen && chosen.short_ar && chosen.arSrc === 'dict' ? chosen.short_ar : ''; // السطر الكبير: قاموس بس
    let mtAr = chosen && chosen.short_ar && chosen.arSrc !== 'dict' ? chosen.short_ar : '';   // الترجمة الآلية: تحت ومعلّمة
    const m0 = chosen || ms[0] || null;
    if (!bigAr && !mtAr && isOnline()) { try { const t = await translateToArabic(e?.term || w); if (t) mtAr = t; } catch { /* none */ } if (activeTok !== tok) return; }
    if (bigAr && !/[\u0600-\u06FF]/.test(bigAr)) bigAr = '';
    if (mtAr && !/[\u0600-\u06FF]/.test(mtAr)) mtAr = ''; // مخرجات المترجم الآلي مش عربية = بنرفضها
    const posTxt = m0?.pos ? posLabel(m0.pos) : '';
    const defTxt = (!arUI && m0?.def_en) ? shortDef(m0.def_en) : '';
    const paint = () => {
      clear(arEl);
      if (bigAr) arEl.textContent = bigAr;
      else if (mtAr) arEl.append(document.createTextNode(mtAr), h('span', { class: 'wp-mt' }, tr('wc.mt_gloss')));
      enEl.textContent = [posTxt, defTxt].filter(Boolean).join(' · ') + (m0 && e?.term && e.term !== w && !arUI ? `  (${e.term})` : '');
      // مفيش معنى قاموس ومفيش ترجمة آلية: الملاحظة النحوية لوحدها، ولو مفيش حاجة خالص نقولها ونعرض زر الإعادة.
      if (!bigAr && !mtAr && !enEl.textContent) { enEl.textContent = tr('scan.no_translation'); if (!pop.querySelector('.btn.small.wide')) pop.append(retryRow()); }
      placePop(tok);
    };
    paint();
    // معنى القاموس بيتعبّى في الخلفية بعد لحظة: أول ما يوصل بنشيل الترجمة الآلية من السطر الكبير.
    if (!bigAr && r?.enrich) {
      await Promise.race([r.enrich.catch(() => null), new Promise((res) => setTimeout(() => res(null), 5000))]);
      if (activeTok !== tok) return;
      const c2 = pickM(); const d = c2 && c2.short_ar && c2.arSrc === 'dict' ? c2.short_ar : '';
      if (d) { bigAr = d; mtAr = ''; paint(); }
    }
  }
  // Small action sheet for the last tapped word. It does not block more taps, so multi-select works as before.
  const sheet = h('div', { class: 'tok-sheet', hidden: true, role: 'region', 'aria-label': tr('scan.word_steps') });
  function closeSheet() { sheet.hidden = true; clear(sheet); }
  async function openSheet(w, toggle, tok) {
    clear(sheet); sheet.hidden = false; const on = selected.has(w); const info = h('div', { class: 'sheet-info muted small' });
    const accent = (await getSettings()).accent;
    sheet.append(h('div', { class: 'row between' }, h('strong', { class: 'sheet-word' }, w), h('button', { class: 'icon-btn', 'aria-label': tr('scan.close_steps_aria'), onclick: closeSheet }, tr('common.close'))),
      h('div', { class: 'row gap wrap' },
        h('button', { class: 'btn', onclick: () => speakMaybe(w) }, tr('wc.listen')),
        h('button', { class: 'btn', onclick: async () => {
          if (!isOnline()) { info.textContent = tr('scan.dict_needs_net'); return; }
          info.textContent = tr('scan.searching_dict');
          try { const r = await lookupWord(w); const e = r.entry || r; const m = e.meanings?.[0]; info.textContent = ''; info.append(h('div', {}, (m?.pos ? posLabel(m.pos) + ': ' : '') + (m?.short_ar || m?.def_ar || (getLang() === 'ar' ? '' : m?.def_en) || tr('scan.no_def'))));
            if (m?.short_ar) info.append(h('div', { class: 'short-ar', dir: 'rtl', lang: 'ar' }, m.short_ar));
            info.append(h('a', { href: '#/word/' + encodeURIComponent(w) }, tr('scan.open_full_card'))); } catch { info.textContent = tr('scan.word_not_found'); }
        } }, tr('scan.search_dict')),
        h('button', { class: 'btn', onclick: () => { const ts = selected.size ? [...selected] : [w]; openAddToList(ts, { onDone: () => { if (isOnline()) ts.reduce((pr, t) => pr.then(() => lookupWord(t).catch(() => {})), Promise.resolve()); } }); } }, selected.size > 1 ? tr('scan.add_n_selected', { n: arNum(selected.size) }) : tr('wc.add_to_list')),
        h('button', { class: 'btn' + (on ? ' primary' : ''), onclick: () => { toggle(tok); closeSheet(); } }, on ? tr('scan.clear_sel_aria') : tr('scan.choose'))), info);
  }
  // Words already in his lists are underlined (dotted = learning, solid green = learned).
  async function markKnown() {
    try {
      const terms = new Set(await termsOfLists(null)); if (!terms.size) return; const st = new Map((await getAllStates()).map((s) => [s.term, s]));
      // المستحق النهاردة بيبان بخط منقّط كهرماني، عشان تعرف من النص نفسه إيه اللي مستني مراجعة.
      textHost.querySelectorAll('.tok').forEach((t) => { const w = t.dataset.w; const hit = [w, ...lemmaCandidates(w)].find((c) => terms.has(c)); const s2 = hit ? st.get(hit) : null; t.classList.toggle('known', !!hit); t.classList.toggle('known-learned', !!hit && s2?.status === 'learned'); t.classList.toggle('due-tok', !!hit && isDueState(s2)); });
    } catch { /* marking is optional */ }
  }
  // Builds the tappable word tokens inside any element. Shared by the pasted text and the document reader,
  // so a word behaves the same wherever it came from.

  // اتجاه السطر من أول حرف قوي فيه. dir=auto مش بينفع هنا لأن كل كلمة span معزول، فال-auto بيرجع ltr.
  const dirOf = (t) => { const m = String(t || '').match(/[\p{L}]/u); if (!m) return 'ltr'; return /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.test(m[0]) ? 'rtl' : 'ltr'; };
  function tokensInto(parent, text) {
    let any = false;
    // لغة كل سطر لوحدها: نص فيه ألماني وإنجليزي وعربي ما يخدش لغة واحدة للكل.
    String(text).split('\n').forEach((line, li) => {
    if (li) parent.append('\n');
    const dh = textLang(line) || docHint();
    for (const part of line.split(/(\s+)/)) {
      if (!part) continue;
      // اللينكات بتفضل لينكات: بتتفتح في تاب جديد بدل ما تتحوّل كلمة عادية.
      const urlRaw = part.replace(/^[\s(\[<]+|[\s.,;:)\]>]+$/g, '');
      if (/^(https?:\/\/|www\.)/i.test(urlRaw)) { const href = /^www\./i.test(urlRaw) ? 'https://' + urlRaw : urlRaw; parent.append(h('a', { class: 'doc-link', href, target: '_blank', rel: 'noopener noreferrer', dir: 'ltr', lang: 'en' }, urlRaw)); continue; }
      const clean = normalizeTerm(part.replace(/^[^\p{L}]+|[^\p{L}'-]+$/gu, ''));
      if (/^\s+$/.test(part) || !clean || !/\p{L}/u.test(clean)) { parent.append(part); continue; }
      any = true;
      // اتجاه كل كلمة من حروفها هي: العربي rtl والإنجليزي ltr، فالسطر المخلوط ما يتكسرش.
      const isAr = /[\u0600-\u06FF\u0750-\u077F]/.test(part);
      const tl = isAr ? 'ar' : (dh === 'de' ? 'de' : 'en');
      parent.append(h('span', { role: 'button', tabindex: '0', class: 'tok', lang: tl, dir: isAr ? 'rtl' : 'ltr', 'aria-pressed': 'false', 'data-w': clean, 'data-short': clean.length < 3 || STOP.has(clean) ? '1' : '' }, part));
    }
    });
    return any;
  }

  // ---- Documents: a picked file is read into the same reader, with its own headings and paragraphs ----
  const docInput = h('input', { type: 'file', accept: DOC_ACCEPT, class: 'visually-hidden', id: 'doc-input' });
  let lastPdfFile = null; // ملف الـPDF الأصلي، عشان «الأصل» يرسم صفحاته الحقيقية
  // «الأصل» للوورد: نفس البلوكات المرسومة، بس على ورقة بعرضها الأصلي وهوامشها وخطها — تقريب مش نسخة حرفية.
  let lastDocMeta = null, origStage = null, origParent = null, origNext = null;
  // مقاسات المستند الأصلي على القارئ: هوامش، خط، وأحجام عناوين (تقريبية، مش نسخة حرفية).
  function applyDocMeta(meta) {
    lastDocMeta = meta || null;
    if (origStage) exitOriginal();
    const st = textHost.style;
    st.removeProperty('--doc-pad'); st.removeProperty('--doc-pad-m'); st.removeProperty('--doc-font'); st.removeProperty('--doc-fs');
    st.removeProperty('--doc-h1'); st.removeProperty('--doc-h2'); st.removeProperty('--doc-h3');
    if (!meta) return;
    if (meta.pad) {
      const cap = (n) => Math.min(16, Math.max(0, n)) + 'px';
      st.setProperty('--doc-pad', `${meta.pad.top}px ${Math.max(meta.pad.right, 12)}px ${meta.pad.bottom}px ${Math.max(meta.pad.left, 12)}px`);
      // على الموبايل الهوامش الأصلية بتاكل الشاشة (390px − 96 = 260 للقراية)، فبنحط سقف 16px من كل ناحية.
      st.setProperty('--doc-pad-m', `${cap(meta.pad.top)} ${cap(meta.pad.right)} ${cap(meta.pad.bottom)} ${cap(meta.pad.left)}`);
    }
    if (meta.font) st.setProperty('--doc-font', `"${String(meta.font).replace(/"/g, '')}", var(--app-font, inherit)`);
    if (meta.fsPt) st.setProperty('--doc-fs', (meta.fsPt / 12).toFixed(2) + 'rem');
    const h = meta.heads || {};
    if (h.h1) st.setProperty('--doc-h1', (h.h1 / 12).toFixed(2) + 'rem');
    if (h.h2) st.setProperty('--doc-h2', (h.h2 / 12).toFixed(2) + 'rem');
    if (h.h3) st.setProperty('--doc-h3', (h.h3 / 12).toFixed(2) + 'rem');
  }
  function origKey(e) { if (e.key === 'Escape') exitOriginal(); }
  function exitOriginal() {
    if (!origStage) return;
    textHost.classList.remove('doc-orig');
    textHost.style.removeProperty('width');
    try { if (origParent) origParent.insertBefore(textHost, origNext || null); } catch { /* ignore */ }
    try { origStage.remove(); } catch { /* ignore */ }
    origStage = null; origParent = null; origNext = null;
    document.removeEventListener('keydown', origKey);
    window.removeEventListener('hashchange', exitOriginal);
  }
  function enterOriginal() {
    if (origStage) return;
    if (!lastDocMeta) { toast(tr('orig.gone'), 'info', 2400); return; }
    const pad = lastDocMeta.pad || {};
    const contentPx = Math.max(240, Math.round(lastDocMeta.contentPx || 640));
    const pageW = contentPx + Math.max(0, pad.left || 0) + Math.max(0, pad.right || 0);
    origParent = textHost.parentNode; origNext = textHost.nextSibling;
    const bar = h('div', { class: 'doc-orig-bar' },
      h('strong', {}, tr('orig.title')),
      h('span', { class: 'doc-orig-note' }, tr('orig.approx_note')),
      h('button', { class: 'btn small', type: 'button', onclick: () => exitOriginal() }, tr('orig.back')));
    origStage = h('div', { class: 'doc-orig-stage', dir: 'rtl', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('orig.title') }, bar);
    textHost.style.setProperty('width', pageW + 'px');
    textHost.classList.add('doc-orig');
    origStage.append(textHost);
    document.body.append(origStage);
    origStage.scrollTop = 0; origStage.scrollLeft = 0;
    document.addEventListener('keydown', origKey);
    window.addEventListener('hashchange', exitOriginal);
  }
  async function openDoc(file) {
    if (!file) return;
    clear(status);
    status.append(h('div', { class: 'loading', role: 'status' }, h('span', { class: 'spin' }), tr('scan.doc_reading')));
    try {
      const { blocks, plain, meta } = await parseDocument(file);
      applyDocMeta(meta);
      clear(status);
      lastText = plain; addText(plain);
      lastPdfFile = /\.pdf$/i.test(file.name) ? file : null;
      showDoc(blocks);
      const fk = docKind(file);
      setSource(fk === 'pdf' ? 'pdf' : 'docx', file.name, blocks,
        fk === 'pdf' ? 'src.kind_pdf' : fk === 'docx' ? 'src.kind_docx' : 'src.kind_text');
      toast(tr('scan.doc_ready', { name: file.name }), 'success', 2200);
      textHost.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      clear(status);
      const code = e && e.code;
      const key = code === 'pdf_pending' ? 'scan.doc_pdf_pending' : code === 'doc_legacy' ? 'scan.doc_legacy' : code === 'too_big' ? 'scan.doc_too_big' : code === 'unsupported' ? 'scan.doc_unsupported' : 'scan.doc_failed';
      status.append(notice(tr(key), 'warn'));
    } finally { try { docInput.value = ''; } catch { /* ignore */ } }
  }
  docInput.addEventListener('change', () => openDoc(docInput.files && docInput.files[0]));
  // فتح مستند جاي من برّه التطبيق: «شارك إلى كلمة» أو «افتح بـ». بيتنادى من app.js بعد ما الصفحة تجهز.
  window.__kalimaOpenFile = (file) => { try { if (file) openDoc(file); } catch { /* ignore */ } };
  window.__kalimaFillText = (text) => { try { paste.value = String(text || ''); runPaste(); } catch { /* ignore */ } };
  function showDoc(blocks) {
    sentMode = false; readMode = true; activeTok = null;
    textHost.classList.add('read-mode', 'doc-mode'); textHost.setAttribute('aria-label', tr('scan.text_hint'));
    clear(textHost); selected.clear(); update(); clear(status); closeSheet(); hidePop();
    let any = false;
    for (let bi = 0; bi < blocks.length; bi++) {
      const b = blocks[bi];
      // صورة من المستند: بتتعرض زي ما هي، مش مربع فاضي.
      if (b.tag === 'img' && b.src) {
        const img = h('img', { class: 'doc-img', src: b.src, alt: b.alt || '', loading: 'lazy' });
        // عرض الصورة زي ما هو في الملف (نسبة من عرض نص الصفحة)، مش 100% ومش أيقونة.
        if (b.pct) img.style.width = b.pct + '%';
        if (b.alt) textHost.append(h('figure', { class: 'doc-fig' }, img, h('figcaption', { class: 'doc-cap' }, b.alt)));
        else textHost.append(img);
        continue;
      }
      // جدول: صفوف وخلايا حقيقية، والكلمات جواها لسه قابلة للضغط.
      if (b.tag === 'table' && b.rows) {
        const cellRuns = (c) => (c && c.runs) || (Array.isArray(c) ? c : []);
        const firstRow = (b.rows[0] || []).map((c) => cellRuns(c).map((r) => r.text).join(' ')).join(' ');
        const arTable = /[\u0600-\u06FF]/.test(firstRow);
        const tbl = h('table', { class: 'doc-table' + (b.plain ? ' doc-table-plain' : ''), dir: arTable ? 'rtl' : 'ltr' });
        // عروض الأعمدة الحقيقية من w:gridCol، بالسنتيمتر الحقيقي (twips → px) مش نسبة،
        // فالجدول الواسع بيتسحب أفقيًا جوه إطاره بدل ما النص يتقص أو الخط يصغر.
        const grid = Array.isArray(b.grid) ? b.grid : [];
        const px = grid.map((w) => Math.round((w / 1440) * 96));
        const totalPx = px.reduce((a, n) => a + n, 0);
        if (totalPx > 0) {
          tbl.style.tableLayout = 'fixed';
          tbl.style.width = Math.max(totalPx, 260) + 'px';
          tbl.append(h('colgroup', {}, ...px.map((w) => h('col', { style: `width:${w}px` }))));
        }
        // الدمج الرأسي (vMerge): الصفوف اللي بعدها بتزود rowSpan للخلية اللي فوق بدل ما تعمل خلية جديدة.
        let anchors = new Map();
        for (const row of b.rows) {
          const trEl = h('tr', {});
          const fresh = new Map();
          const carried = new Set();
          let col = 0;
          for (const cell of row) {
            const runs = cellRuns(cell);
            const span = Math.max(1, (cell && cell.span) || 1);
            if (cell && cell.vmerge === 'continue' && anchors.has(col)) {
              const a = anchors.get(col);
              a.rowSpan = (Number(a.rowSpan) || 1) + 1;
              carried.add(col);
              col += span;
              continue;
            }
            const td = h('td', {});
            if (span > 1) td.colSpan = span;
            if (cell && cell.fill) td.style.background = '#' + cell.fill;
            for (const run of runs) {
              const tagN = run.bold ? 'strong' : run.italic ? 'em' : (run.underline ? 'span' : '');
              const wrap = tagN ? h(tagN, run.underline ? { style: 'text-decoration:underline' } : {}) : td;
              if (tokensInto(wrap, run.text)) any = true;
              if (wrap !== td) td.append(wrap);
            }
            trEl.append(td);
            fresh.set(col, td);
            col += span;
          }
          const next = new Map();
          for (const [k, v] of anchors) if (carried.has(k)) next.set(k, v);
          for (const [k, v] of fresh) next.set(k, v);
          anchors = next;
          tbl.append(trEl);
        }
        textHost.append(h('div', { class: 'doc-table-wrap' }, tbl));
        continue;
      }
      if (b.tag === 'page') { const sep = h('div', { class: 'doc-page-sep' }, tr('scan.page_n', { n: arNum(b.n) })); sep.dataset.bi = bi; sep.dataset.pn = String(b.n); textHost.append(sep); continue; }
      const tag = ['h1', 'h2', 'h3', 'h4', 'p', 'li'].includes(b.tag) ? b.tag : 'p';
      const el = h(tag, { class: 'doc-block doc-' + (b.tag === 'caption' ? 'caption' : tag), dir: dirOf(b.runs.map((r) => r.text).join('')), 'data-bi': bi });
      for (const run of b.runs) {
        const tagN2 = run.bold ? 'strong' : run.italic ? 'em' : (run.underline ? 'span' : '');
        const wrap = tagN2 ? h(tagN2, run.underline ? { style: 'text-decoration:underline' } : {}) : el;
        if (tokensInto(wrap, run.text)) any = true;
        if (wrap !== el) el.append(wrap);
      }
      if (tag === 'li') {
        const last = textHost.lastElementChild;
        const ul = last && last.tagName === 'UL' ? last : h('ul', { class: 'doc-list' });
        if (!ul.parentNode) textHost.append(ul);
        ul.append(el);
      } else textHost.append(el);
    }
    // رقم الصفحة على كل بلوك: بيخلي قارئ الـPDF يعرض صفحة واحدة في المرة.
    let pg = 1;
    for (const child of textHost.children) { if (child.dataset && child.dataset.pn) pg = Number(child.dataset.pn) || pg; if (child.dataset) child.dataset.pg = String(pg); }
    markKnown(); tools.hidden = !any; hint.hidden = !any;
    if (!any) status.append(notice(tr('scan.no_words')));
    update();
  }

  function showText(text, opts = {}) {
    if (ra) raStop(false);
    stopDocRead();
    sentMode = false;
    readMode = !!opts.read; activeTok = null; textHost.classList.toggle('read-mode', readMode); textHost.setAttribute('aria-label', readMode ? tr('scan.text_hint') : tr('scan.read_hint'));
    clear(textHost); selected.clear(); update(); clear(status); closeSheet(); hidePop();
    const lines = text.split(/\r?\n/); let any = false;
    for (const line of lines) {
      const p = h('p', { class: 'ocr-line', dir: dirOf(line) });
      if (tokensInto(p, line)) any = true;
      textHost.append(p);
    }
    markKnown(); tools.hidden = readMode || !any; hint.hidden = !(readMode && any); if (!any) status.append(notice(tr('scan.no_words')));
    update();
  }

  // ---- Sentence mode: tap whole sentences (several at once) to listen, translate or save them ----
  let view = 'words', lastText = '', sentMode = false, player = null; const sentSel = new Set(); let sentences = [];
  const raBtn = h('button', { type: 'button', class: 'tb-btn tb-accent', id: 'read-aloud', onclick: () => { if (ra?.active) raStop(true); else raStart(); } }, [icon('mic'), tr('scan.read_aloud')]);
  const accentSel = h('select', { class: 'tb-select', 'aria-label': tr('scan.accent_aria'), title: tr('scan.accent_desc'), onchange: async (e) => { accentNow = e.target.value; await saveSettings({ accent: accentNow }); toast(tr('scan.accent_changed'), 'success', 1200); } },
    [['us', tr('accent.us')], ['uk', tr('accent.uk')], ['au', tr('accent.au')]].map(([v, l]) => h('option', { value: v, selected: v === 'us' }, l)));
  getSettings().then((st) => { accentSel.value = st.accent || 'us'; });
  // «اقرا لي»: التطبيق بيقرا المستند بصوته هو (مش المستخدم)، سطر ورا سطر وبلغة كل سطر.
  const docReadBtn = h('button', { type: 'button', class: 'tb-btn', id: 'doc-read', onclick: () => {
    if (isDocReading()) { stopDocRead(); return; }
    const lines = docLines();
    if (!lines.length) { toast(tr('doc.nothing'), 'info'); return; }
    if (ra) raStop(false); stopPlayer(); stopSpeaking();
    startDocRead(lines, { onDone: (skipped) => { if (skipped) toast(tr('doc.skipped'), 'info', 3000); else toast(tr('doc.done'), 'success', 1600); } });
  } }, [icon('volume'), tr('doc.read')]);
  const docBar = h('div', { class: 'doc-bar', dir: 'rtl', hidden: true });
  function docLines() { return [...textHost.children].map((el) => ({ el, text: el.textContent || '' })).filter((x) => x.text.trim()); }
  function drawDocBar(st) {
    if (!st || !st.active) { docBar.hidden = true; clear(docBar); return; }
    docBar.hidden = false; clear(docBar);
    const langName = st.lang === 'ar' ? tr('doc.lang_ar') : st.lang === 'de' ? tr('doc.lang_de') : tr('doc.lang_en');
    docBar.append(
      h('button', { type: 'button', class: 'btn small primary', onclick: () => { if (st.paused) resumeDocRead(); else pauseDocRead(); } }, st.paused ? tr('doc.resume') : tr('doc.pause')),
      h('button', { type: 'button', class: 'btn small', onclick: () => { stopDocRead(); toast(tr('doc.stopped'), 'info', 1400); } }, tr('doc.stop')),
      h('span', { class: 'db-label' }, tr('doc.pos', { i: num(st.i + 1), n: num(st.n) })),
      h('span', { class: 'db-chip' }, langName));
  }
  try { docUnsub?.(); } catch { /* ignore */ } docUnsub = onDocPlayer(drawDocBar);

  const modeBar = h('div', { class: 'mode-bar tb', hidden: true, role: 'toolbar', 'aria-label': tr('scan.text_tools') },
    h('div', { class: 'tb-seg', role: 'group', 'aria-label': tr('scan.tap_mode') },
      h('button', { type: 'button', id: 'mode-words', 'aria-pressed': 'true', onclick: () => setView('words') }, tr('scan.words')),
      h('button', { type: 'button', id: 'mode-sent', 'aria-pressed': 'false', onclick: () => setView('sentences') }, tr('scan.sentences'))),
    h('span', { class: 'tb-sep', 'aria-hidden': 'true' }),
    raBtn,
    docReadBtn,
    h('label', { class: 'tb-sel' }, accentSel, icon('chevron')),
    h('span', { class: 'tb-sep', 'aria-hidden': 'true' }),
    h('button', { type: 'button', class: 'tb-btn', id: 'write-mode', onclick: () => { if (ra?.active) raStop(true); stopPlayer(); stopSpeaking(); import('../../components/writingMode.js').then((m) => m.openWritingMode(lastText)); } }, [icon('edit'), tr('scan.writing')]),
    docThemeButton('tb-btn'), eyeButton('tb-btn'),
    h('button', { type: 'button', class: 'tb-btn tb-quiet', id: 'mute-all', title: tr('scan.mute_all_aria'), onclick: () => { stopPlayer(); setPlaying(false); try { stopSpeaking(); } catch { /* ignore */ } toast(tr('scan.muted_toast'), 'info', 1200); } }, [icon('x'), tr('scan.mute')]));
  // ---- Read-aloud practice: the learner reads the text out loud; the browser's speech recognition follows along and marks each word. ----
  const raOut = h('div', { class: 'ra-out', dir: 'rtl', hidden: true });
  let ra = null; // { rec, toks, slots, slotState, ptr, resIdx, active }
  const RA_CONTR = { "don't": ['do', 'not'], "doesn't": ['does', 'not'], "didn't": ['did', 'not'], "can't": ['can', 'not'], cannot: ['can', 'not'], "won't": ['will', 'not'], "isn't": ['is', 'not'], "aren't": ['are', 'not'], "wasn't": ['was', 'not'], "weren't": ['were', 'not'], "haven't": ['have', 'not'], "hasn't": ['has', 'not'], "hadn't": ['had', 'not'], "couldn't": ['could', 'not'], "shouldn't": ['should', 'not'], "wouldn't": ['would', 'not'], "mustn't": ['must', 'not'], "i'm": ['i', 'am'], "you're": ['you', 'are'], "we're": ['we', 'are'], "they're": ['they', 'are'], "he's": ['he', 'is'], "she's": ['she', 'is'], "it's": ['it', 'is'], "that's": ['that', 'is'], "there's": ['there', 'is'], "what's": ['what', 'is'], "who's": ['who', 'is'], "i've": ['i', 'have'], "we've": ['we', 'have'], "they've": ['they', 'have'], "you've": ['you', 'have'], "i'll": ['i', 'will'], "you'll": ['you', 'will'], "he'll": ['he', 'will'], "she'll": ['she', 'will'], "we'll": ['we', 'will'], "they'll": ['they', 'will'], "i'd": ['i', 'would'], "you'd": ['you', 'would'], "he'd": ['he', 'would'], "she'd": ['she', 'would'], "we'd": ['we', 'would'], "they'd": ['they', 'would'], "let's": ['let', 'us'], gonna: ['going', 'to'], wanna: ['want', 'to'], gotta: ['got', 'to'] };
  const RA_NUM = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000 };
  const RA_HOM_GROUPS = [['right', 'write', 'rite', 'wright'], ['their', 'there'], ['to', 'too', 'two'], ['hear', 'here'], ['no', 'know'], ['one', 'won'], ['for', 'four', 'fore'], ['see', 'sea'], ['son', 'sun'], ['week', 'weak'], ['peace', 'piece'], ['flour', 'flower'], ['hour', 'our'], ['buy', 'by', 'bye'], ['cell', 'sell'], ['wear', 'where'], ['wood', 'would'], ['blue', 'blew'], ['threw', 'through'], ['meat', 'meet'], ['whole', 'hole'], ['bare', 'bear'], ['brake', 'break'], ['ate', 'eight'], ['eye', 'i'], ['red', 'read'], ['be', 'bee'], ['way', 'weigh'], ['wait', 'weight'], ['sent', 'cent', 'scent'], ['pair', 'pear'], ['plain', 'plane'], ['rain', 'rein', 'reign'], ['road', 'rode'], ['sale', 'sail'], ['scene', 'seen'], ['so', 'sew'], ['some', 'sum'], ['tail', 'tale'], ['which', 'witch'], ['whether', 'weather'], ['knew', 'new'], ['night', 'knight'], ['not', 'knot'], ['heal', 'heel'], ['hi', 'high'], ['made', 'maid'], ['male', 'mail'], ['morning', 'mourning'], ['pail', 'pale'], ['pain', 'pane'], ['been', 'bin'], ['you', 'ewe'], ['you', 'u'], ['are', 'r'], ['why', 'y'], ['be', 'b'], ['see', 'c']];
  const RA_HOM = new Map(); RA_HOM_GROUPS.forEach((g, i) => g.forEach((w) => { if (!RA_HOM.has(w)) RA_HOM.set(w, i); }));
  function raNorm(w) { return String(w || '').toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9']/g, ''); }
  function raNumVal(w) { if (/^\d+$/.test(w)) return String(parseInt(w, 10)); if (w in RA_NUM) return String(RA_NUM[w]); return null; }
  function raLev(a, b) { const m = a.length, n = b.length; if (!m) return n; if (!n) return m; let prev = Array.from({ length: n + 1 }, (_, i) => i); for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; } return prev[n]; }
  // Core word equality: exact, simple plurals/stems, one-letter difference on longer words, known homophones,
  // accent spelling variants (colour~color), and a coarse sound skeleton that forgives Egyptian-accent confusions (th->s/z, p->b, v/w).
  function raWordEq(a, b) {
    if (!a || !b) return false; a = accentFold(a); b = accentFold(b);
    if (a === b) return true;
    if (a + 's' === b || a === b + 's' || a + 'es' === b || a === b + 'es' || a + "'s" === b || a === b + "'s") return true;
    if (a.length > 3 && b.length > 3 && (a.startsWith(b) || b.startsWith(a))) return true;
    if (Math.min(a.length, b.length) >= 4 && raLev(a, b) <= 1) return true;
    const ha = RA_HOM.get(a), hb = RA_HOM.get(b); if (ha !== undefined && ha === hb) return true;
    const sa = egSkel(a), sb = egSkel(b); if (sa && sa === sb) return true;
    if (Math.min(sa.length, sb.length) >= 3 && raLev(sa, sb) <= 1) return true;
    // Last resort: consonant skeleton (drop vowels). Vowels are what accented speakers and recognizers confuse most
    // (books~bucks, bad~bed), so this forgives a near-miss instead of flashing red.
    const ca = sa.replace(/[aeiou]/g, ''), cb = sb.replace(/[aeiou]/g, '');
    if (ca.length >= 2 && ca === cb) return true;
    if (Math.min(ca.length, cb.length) >= 3 && raLev(ca, cb) <= 1) return true;
    return false;
  }
  function raEntryEq(slotWord, hw) { return raWordEq(slotWord, hw.raw) || (hw.num !== null && (slotWord === hw.num || raWordEq(slotWord, hw.num) || raNumVal(slotWord) === hw.num)); }
  // Heard words: normalize, expand contractions, merge number runs ("twenty five" -> 25).
  function raHeardStream(transcript) {
    const words = String(transcript || '').split(/\s+/).map(raNorm).filter(Boolean);
    const out = [];
    for (let i = 0; i < words.length; i++) {
      const w = words[i]; const ex = RA_CONTR[w];
      if (ex) { for (const x of ex) out.push({ raw: x, num: raNumVal(x) }); continue; }
      if (w in RA_NUM) {
        // Merge only valid compound numbers ("twenty five" -> 25, "two hundred thirty" -> 230). A list like "one two three" stays separate.
        let j = i, cur = 0, lastScale = false;
        while (j < words.length && words[j] in RA_NUM) {
          const v = RA_NUM[words[j]];
          if (j === i) { cur = v; lastScale = v === 100 || v === 1000; j++; continue; }
          if ((v === 100 || v === 1000) && cur > 0 && cur < 100 && !lastScale) { cur *= v; lastScale = true; j++; continue; }
          if (lastScale && v < 100) { cur += v; lastScale = false; j++; continue; }
          if (cur >= 20 && cur < 100 && cur % 10 === 0 && v > 0 && v < 10) { cur += v; j++; continue; }
          break;
        }
        out.push({ raw: w, num: String(cur) }); i = j - 1; continue;
      }
      out.push({ raw: w, num: /^\d+$/.test(w) ? String(parseInt(w, 10)) : null });
    }
    return out;
  }
  // Target slots: one per word; a contraction token expands to its parts so both "don't" and "do not" are accepted.
  function raSlots(toks) { const out = []; toks.forEach((tok, ti) => { const w = raNorm(tok.dataset.w); const ex = RA_CONTR[w]; if (ex) ex.forEach((x) => out.push({ ti, word: x })); else out.push({ ti, word: w }); }); return out; }
  // Feed heard entries through the matcher. Mutates st { ptr, slotState }.
  // soft = recognition was not confident: skipped words become 'unsure' (orange) instead of 'bad' (red).
  function raFeed(st, entries, soft = false) {
    if (!st.pending) st.pending = [];
    for (const hw of entries) {
      // 1) real progress: the word appears just ahead
      let hit = -1;
      if (st.ptr < st.slots.length) {
        for (let k = st.ptr; k < Math.min(st.ptr + 5, st.slots.length); k++) if (st.slotState[k] === null && raEntryEq(st.slots[k].word, hw)) { hit = k; break; }
        if (hit >= 0) {
          for (let k = st.ptr; k < hit; k++) if (st.slotState[k] === null) { st.slotState[k] = soft ? 'unsure' : 'bad'; if (st.heard && st.pending.length) st.heard[k] = st.pending.shift(); }
          st.pending = [];
          st.slotState[hit] = 'ok'; if (st.heard) st.heard[hit] = hw.raw; st.ptr = hit + 1; continue;
        }
      }
      // 2) went back and read a missed word correctly: flip it to green (works even after the pointer reached the end)
      let retry = -1;
      for (let k = Math.max(0, st.ptr - 4); k < st.ptr; k++) if ((st.slotState[k] === 'bad' || st.slotState[k] === 'unsure') && raEntryEq(st.slots[k].word, hw)) { retry = k; break; }
      if (retry >= 0) { st.slotState[retry] = 'ok'; if (st.heard) st.heard[retry] = hw.raw; st.pending = []; continue; }
      // 3) re-read an already-correct word (stutter/self-correction): ignore
      // 4) a wrong word that matches nothing: remember it, so a skipped word can show what the recognizer heard instead
      if (st.pending.length < 6) st.pending.push(hw.raw);
    }
  }
  function raPaint(st) {
    for (let ti = 0; ti < st.toks.length; ti++) {
      let hasBad = false, hasNull = false, hasOk = false, hasUnsure = false;
      for (let i = 0; i < st.slots.length; i++) if (st.slots[i].ti === ti) { const x = st.slotState[i]; if (x === 'bad') hasBad = true; else if (x === 'ok') hasOk = true; else if (x === 'unsure') hasUnsure = true; else hasNull = true; }
      raMark(st.toks[ti], hasBad ? 'ra-bad' : (hasUnsure && !hasNull ? 'ra-unsure' : (hasOk && !hasNull ? 'ra-ok' : null)));
    }
    if (st.ptr < st.slots.length) st.toks[st.slots[st.ptr].ti].classList.add('ra-cur');
  }
  function raScore(st) {
    const n = st.toks.length; let ok = 0, bad = 0, unsure = 0;
    for (let ti = 0; ti < n; ti++) {
      const sl = []; for (let i = 0; i < st.slots.length; i++) if (st.slots[i].ti === ti) sl.push(st.slotState[i]);
      if (!sl.length || sl.every((x) => x === null)) continue;
      if (sl.every((x) => x === 'ok')) ok++; else if (sl.some((x) => x === 'bad')) bad++; else unsure++;
    }
    return { ok, bad, unsure };
  }
  function raDrawBtn() { clear(raBtn); raBtn.append(icon(ra?.active ? 'x' : 'mic'), ra?.active ? tr('scan.stop_rec') : tr('scan.read_aloud')); raBtn.classList.toggle('primary', !!ra?.active); }
  function raMark(tok, cls) { tok.classList.remove('ra-ok', 'ra-bad', 'ra-cur', 'ra-unsure'); if (cls) tok.classList.add(cls); }
  function raStop(finish) {
    if (!ra) return; const st = ra; ra = null; st.active = false; try { st.rec.onresult = st.rec.onend = st.rec.onerror = null; st.rec.stop(); } catch { /* ignore */ }
    raDrawBtn();
    if (!finish) { st.toks.forEach((t) => { raMark(t, null); delete t.dataset.heard; }); raOut.hidden = true; return; }
    if (st.heard) st.slots.forEach((sl, i) => { if (st.heard[i]) st.toks[sl.ti].dataset.heard = st.heard[i]; });
    st.toks.forEach((t) => t.classList.remove('ra-cur'));
    const { ok, bad, unsure } = raScore(st); const done = ok + bad;
    clear(raOut);
    if (!done && !unsure) { raOut.hidden = false; raOut.append(notice(tr('scan.no_speech'), 'warn')); return; }
    const pct = done ? Math.round((ok / done) * 100) : 0;
    const reachedEnd = st.ptr >= st.slots.length;
    raOut.hidden = false;
    raOut.append(h('div', { class: 'card ra-result' },
      h('strong', {}, tr('scan.acc_score', { p: num(pct) })),
      h('span', { class: 'muted small' }, ' (' + tr('scan.acc_ok', { ok: num(ok), done: num(done) }) + (unsure ? tr('scan.acc_unsure', { n: num(unsure) }) : '') + (reachedEnd ? '' : tr('scan.acc_stopped')) + ')'),
      h('p', { class: 'muted small' }, tr('scan.ra_help'))));
  }
  function raStart() {
    if (isDocReading()) stopDocRead();
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { raOut.hidden = false; clear(raOut); raOut.append(notice(tr('scan.no_sr'), 'warn')); return; }
    if (view !== 'words') setView('words');
    // silence anything that is talking: the word taps, the sentence player, any TTS
    try { stopSpeaking(); } catch { /* ignore */ }
    stopPlayer(); setPlaying(false); hidePop();
    const toks = [...textHost.querySelectorAll('.tok')];
    if (!toks.length) { toast(tr('scan.load_text_first'), 'info'); return; }
    toks.forEach((t) => raMark(t, null)); clear(raOut); raOut.hidden = true;
    const rec = new SR(); rec.lang = langFor(accentNow); rec.continuous = true; rec.interimResults = false; rec.maxAlternatives = 3;
    ra = { rec, toks, slots: raSlots(toks), slotState: null, ptr: 0, resIdx: 0, active: true };
    ra.slotState = new Array(ra.slots.length).fill(null);
    ra.heard = new Array(ra.slots.length).fill(null);
    toks.forEach((t) => { delete t.dataset.heard; });
    raDrawBtn(); raPaint(ra);
    rec.onresult = (e) => {
      const st = ra; if (!st) return;
      for (let i = st.resIdx; i < e.results.length; i++) {
        const res = e.results[i]; if (!res.isFinal) continue; st.resIdx = i + 1;
        // Pick the recognition alternative that fits the text best around the current position.
        let best = null;
        const alts = Math.min(res.length || 1, 3);
        for (let a = 0; a < alts; a++) {
          const alt = res[a]; if (!alt) continue;
          const sim = { ptr: st.ptr, slotState: st.slotState.slice(), slots: st.slots };
          raFeed(sim, raHeardStream(alt.transcript));
          let okD = 0, badD = 0; for (let k = 0; k < sim.slotState.length; k++) if (sim.slotState[k] !== st.slotState[k]) (sim.slotState[k] === 'ok' ? okD++ : badD++);
          const conf = typeof alt.confidence === 'number' ? alt.confidence : 0.8;
          const score = okD * 2 - badD + conf * 0.5;
          if (!best || score > best.score) best = { score, conf, entries: raHeardStream(alt.transcript) };
        }
        if (best) raFeed(st, best.entries, best.conf < 0.55);
        raPaint(st);
        if (st.ptr >= st.slots.length && !st.slotState.some((x) => x === 'unsure')) { raStop(true); toast(tr('scan.finished_text'), 'success'); return; }
      }
    };
    rec.onerror = (ev) => {
      if (!ra) return;
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') { raStop(false); raOut.hidden = false; clear(raOut); raOut.append(notice(tr('scan.mic_permission'), 'error')); }
    };
    rec.onend = () => { const st = ra; if (st?.active) { try { st.resIdx = 0; st.rec.start(); } catch { /* retry on next end */ } } };
    try { rec.start(); toast(tr('scan.ra_ready'), 'info', 2500); }
    catch { ra = null; raDrawBtn(); toast(tr('scan.mic_fail'), 'error'); }
  }
  const sentCount = h('strong', {}, '0'); const sentOut = h('div', { class: 'sent-out' });
  let autoRead = true; kvGet('sentAutoRead').then((v) => { if (v === false) { autoRead = false; autoChk.checked = false; } });
  const autoChk = h('input', { type: 'checkbox', checked: true, onchange: (e) => { autoRead = e.target.checked; kvSet('sentAutoRead', autoRead); } });
  const listenBtn = h('button', { class: 'btn primary', type: 'button', onclick: () => { if (ra?.active) { toast(tr('scan.stop_first'), 'info', 2200); return; } if (playing) { stopPlayer(); setPlaying(false); } else listenSent(); } }, [icon('volume'), tr('scan.read_aloud2')]);
  let playing = false; const setPlaying = (on) => { playing = on; clear(listenBtn); listenBtn.append(icon(on ? 'x' : 'volume'), on ? 'Stop' : tr('scan.read_aloud2')); };
  const sentBar = h('div', { class: 'sent-bar', hidden: true },
    h('div', { class: 'row between' }, h('span', {}, sentCount, ' ' + tr('scan.selected_suffix')), h('label', { class: 'check-inline' }, autoChk, tr('scan.read_on_tap')), h('button', { class: 'btn small', onclick: () => { sentSel.clear(); drawSent(); } }, tr('scan.delete'))),
    h('div', { class: 'sent-actions' },
      listenBtn,
      h('button', { class: 'btn', onclick: () => translateSent() }, [icon('refresh'), tr('scan.translate')]),
      h('button', { class: 'btn', onclick: () => copyText([...sentSel].sort((a, b) => a - b).map((i) => sentences[i]).join(' ')) }, tr('scan.copy')),
      h('button', { class: 'btn primary', onclick: () => { const ts = [...sentSel].sort((a, b) => a - b).map((i) => sentences[i]); if (ts.length) openAddToList(ts); } }, [icon('plus'), tr('wc.add_to_list')])));
  function load(text) { lastText = text; if (paste.value !== text) paste.value = text; kvSet('docDraft', { text, at: Date.now() }); addText(text).catch(() => {}); modeBar.hidden = false; refreshVoiceNote(); if (view === 'sentences') showSentences(text); else showWords(text); }
  function setView(v) { view = v; stopPlayer(); stopDocRead(); if (ra) raStop(false); selected.clear(); sentSel.clear(); update(); drawSent(); modeBar.querySelector('#mode-words').setAttribute('aria-pressed', v === 'words'); modeBar.querySelector('#mode-sent').setAttribute('aria-pressed', v === 'sentences'); if (lastText) load(lastText); }
  function stopPlayer() { player?.stop(); player = null; }
  const splitSentences = (text) => { const out = []; for (const para of text.split(/\r?\n+/)) { const t = para.replace(/\s+/g, ' ').trim(); if (!t) continue; const m = t.match(/[^.!?؟…]+(?:[.!?؟…]+["'”’)\]]*|$)/g) || [t]; for (const x of m) { const y = x.trim(); if (/\p{L}/u.test(y)) out.push(y); } } return out; };
  function showSentences(text) {
    sentMode = true; readMode = false; activeTok = null; selected.clear(); update(); closeSheet(); hidePop(); hint.hidden = true; clear(status); clear(textHost); clear(sentOut); sentSel.clear();
    textHost.classList.remove('read-mode'); textHost.classList.add('sent-mode'); textHost.setAttribute('aria-label', 'Your text. Tap a sentence to hear it. Press and hold to select.');
    sentences = splitSentences(text); tools.hidden = true;
    if (!sentences.length) { status.append(notice(tr('scan.no_sentences'))); sentBar.hidden = true; return; }
    const p = h('div', { class: 'sent-list' });
    sentences.forEach((t, i) => p.append(h('button', { type: 'button', class: 'sent', lang: 'en', dir: 'ltr', 'aria-pressed': 'false', 'data-i': i }, t), ' '));
    textHost.append(p); drawSent();
  }
  function showWords(text) { sentMode = false; textHost.classList.remove('sent-mode'); sentBar.hidden = true; clear(sentOut); stopPlayer(); showText(text, { read: true }); }
  function drawSent() { sentCount.textContent = arNum(sentSel.size); sentBar.hidden = true; textHost.querySelectorAll('.sent').forEach((b) => { const on = sentSel.has(+b.dataset.i); b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); }); if (!sentSel.size) clear(sentOut); }
  // Sentences behave like words: tap = hear it + small popover with the Arabic and an add button; long press = start selecting, then taps add or remove.
  let activeSent = null, slpTimer = null, slpFired = false, slpX = 0, slpY = 0;
  async function readSentence(btn) {
    const i = +btn.dataset.i; const text = sentences[i]; activeSent = btn; activeTok?.classList.remove('active'); activeTok = null; stopPlayer(); setPlaying(false);
    textHost.querySelectorAll('.sent.speaking').forEach((x) => x.classList.remove('speaking'));
    if (!ra?.active) { player = speakSequence([text], accentNow, (k) => textHost.querySelectorAll('.sent').forEach((x) => x.classList.toggle('speaking', k >= 0 && +x.dataset.i === i)), docHint()); if (!player.supported) toast(tr('scan.tts_unavailable'), 'info'); else if (player.skipped) toast(noVoiceMsg(text), 'info', 3400); }
    const arEl = h('div', { class: 'wp-en ar', dir: 'rtl', lang: 'ar' }, '…');
    clear(pop); pop.hidden = false;
    pop.append(h('div', { class: 'wp-row' }, h('strong', { class: 'wp-word' }, tr('scan.sentence')), h('span', { style: 'flex:1' }),
      h('button', { class: 'wp-btn', type: 'button', 'aria-label': tr('scan.listen_again'), onclick: () => { stopPlayer(); player = speakSequence([text], accentNow, () => {}, docHint()); } }, icon('volume')),
      h('button', { class: 'wp-btn', type: 'button', 'aria-label': tr('scan.add_sentence'), onclick: () => openAddToList([text]) }, icon('plus'))), arEl);
    placePop(btn);
    if (!isOnline()) { arEl.textContent = tr('scan.needs_net_tr'); arEl.removeAttribute('dir'); placePop(btn); return; }
    let ar = ''; try { ar = await translateToArabic(text); } catch { /* none */ }
    if (activeSent !== btn) return;
    if (ar) arEl.textContent = ar; else { arEl.textContent = tr('scan.no_translation'); arEl.removeAttribute('dir'); } placePop(btn);
  }
  textHost.addEventListener('pointerdown', (e) => { const b = e.target.closest('.sent'); if (!b || !sentMode) return; slpFired = false; slpX = e.clientX; slpY = e.clientY; clearTimeout(slpTimer);
    });
  textHost.addEventListener('pointermove', (e) => { if (slpTimer && Math.hypot(e.clientX - slpX, e.clientY - slpY) > 10) { clearTimeout(slpTimer); slpTimer = null; } });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) textHost.addEventListener(ev, () => { clearTimeout(slpTimer); slpTimer = null; });
  textHost.addEventListener('contextmenu', (e) => { if (sentMode && e.target.closest('.sent')) e.preventDefault(); });
  textHost.addEventListener('click', (e) => { const b = e.target.closest('.sent'); if (!b || !sentMode) return; if (slpFired) { slpFired = false; return; }
    const i = +b.dataset.i;
    readSentence(b); });
  const picked = () => [...sentSel].sort((a, b) => a - b);
  function listenSent() { const idx = picked(); if (!idx.length) return; stopPlayer(); player = speakSequence(idx.map((i) => sentences[i]), accentNow, (k) => { setPlaying(k >= 0); textHost.querySelectorAll('.sent').forEach((b) => b.classList.toggle('speaking', k >= 0 && +b.dataset.i === idx[k])); }, docHint()); setPlaying(true); if (!player.supported) toast(tr('scan.tts_unavailable'), 'info'); else if (player.skipped === idx.length) toast(noVoiceMsg(sentences[idx[0]]), 'info', 3400); }
  async function translateSent() {
    const idx = picked(); if (!idx.length) return; if (!isOnline()) { toast(tr('scan.needs_net_tr'), 'error'); return; }
    clear(sentOut); sentOut.append(spinner(tr('scan.translating'))); const rows = [];
    for (const i of idx) { let ar = ''; try { ar = await translateToArabic(sentences[i]); } catch { /* none */ } rows.push(h('div', { class: 'sent-row' }, h('div', {}, sentences[i]), ar ? h('div', { class: 'ar', dir: 'rtl', lang: 'ar' }, ar) : h('div', { class: 'muted small' }, tr('scan.no_tr_available')))); }
    clear(sentOut); sentOut.append(...rows);
  }
  const selectAll = () => textHost.querySelectorAll('.tok').forEach((t) => { if (!(hideShort && t.dataset.short)) { if (!selected.has(t.dataset.w)) { selected.add(t.dataset.w); } t.classList.add('sel'); t.setAttribute('aria-pressed', 'true'); } });
  const tools = h('div', { class: 'row gap wrap bar', hidden: true },
    h('button', { class: 'btn', onclick: () => { selectAll(); update(); } }, tr('scan.select_all')),
    h('button', { class: 'btn', onclick: () => { selected.clear(); textHost.querySelectorAll('.tok').forEach((t) => { t.classList.remove('sel'); t.setAttribute('aria-pressed', 'false'); }); update(); } }, tr('scan.delete')),
    h('label', { class: 'check-inline' }, h('input', { type: 'checkbox', onchange: (e) => { hideShort = e.target.checked; textHost.classList.toggle('hide-short', hideShort); } }), tr('scan.hide_short')),
    h('span', { class: 'muted' }, tr('scan.selected_label'), counter), h('button', { class: 'btn', onclick: async () => { for (const w of [...selected]) { speakMaybe(w); await new Promise((r) => setTimeout(r, 1800)); } } }, [icon('volume'), tr('scan.listen_selected')]), addBtn);

  // البريفيو: بنصغّر الصورة على canvas وبعدها بنحوّلها data URL.
  // ليه؟ لأن الصور الكبيرة (٤٠٠٠×٣٠٠٠) كانت بتفشل في التحميل أحيانًا (naturalWidth = 0) وساعتها
  // كان بيظهر مكان الصورة أيقونة مكسورة. وكمان الصور اللي المتصفح مش بيفكها (HEIC مثلًا) بقت
  // تتعامل بأدب: رسالة واضحة بدل الصورة المكسورة.
  async function previewFromFile(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
      if (!img.naturalWidth) return '';
      const max = 1400;
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * k)), hh = Math.max(1, Math.round(img.naturalHeight * k));
      const c = document.createElement('canvas'); c.width = w; c.height = hh;
      const ctx = c.getContext('2d'); if (!ctx) return '';
      ctx.drawImage(img, 0, 0, w, hh);
      return c.toDataURL('image/jpeg', 0.85);
    } catch { return ''; } finally { try { URL.revokeObjectURL(url); } catch { /* ignore */ } }
  }
  async function handleFile(file) {
    if (!file) return;
    preview.hidden = true; preview.removeAttribute('src');
    clear(status);
    const shot = await previewFromFile(file);
    if (shot) { preview.onerror = () => { preview.hidden = true; }; preview.src = shot; preview.hidden = false; setSource('image', file.name || '', null); }
    else status.append(notice(tr('scan.bad_image'), 'warn'));
    const msg = h('span', {}, tr('scan.reading_image')); status.append(h('div', { class: 'loading', role: 'status' }, h('span', { class: 'spin' }), msg));
    try { const text = await recognizeImage(file, (s, p) => { msg.textContent = tr('scan.reading_progress', { p: num(Math.round(p * 100)) }); }); clear(status); if (!text.trim()) status.append(notice(tr('scan.no_text_in_image'), 'warn')); else { lastText = ''; load(text); textHost.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }
    catch (e) { clear(status); status.append(notice(e.message, 'error')); }
  }
  // The same picture must be scannable twice in a row: clear the picker once it is read, otherwise the
// browser keeps the old value and never fires change again.
const onPick = (input) => { const f = input.files && input.files[0]; if (!f) return; Promise.resolve(handleFile(f)).finally(() => { try { input.value = ''; } catch { /* ignore */ } }); };
  camera.addEventListener('change', () => onPick(camera)); gallery.addEventListener('change', () => onPick(gallery));
  const pasteCard = h('section', { class: 'card paste-card' }, h('h2', {}, [icon('keyboard'), tr('scan.paste_or_type')]), h('p', { class: 'muted small' }, tr('scan.paste_lead')), paste,
      h('div', { class: 'row gap wrap bar' }, h('button', { class: 'btn primary', onclick: () => runPaste() }, [icon('search'), tr('scan.show_words')]), docThemeButton('btn'), eyeButton('btn'), h('button', { class: 'btn', type: 'button', onclick: () => docInput.click() }, [icon('doc'), tr('scan.open_doc')]), docInput, h('button', { class: 'btn', onclick: () => { paste.value = ''; lastText = ''; kvSet('docDraft', null); modeBar.hidden = true; clear(textHost); clear(status); clear(sentOut); sentBar.hidden = true; tools.hidden = true; preview.hidden = true; preview.removeAttribute('src'); selected.clear(); update(); paste.focus(); } }, tr('scan.clear_text'))));
  // Article by link: read the page text through a free reader service, then optionally pick the hard words.
  const linkIn = h('input', { class: 'input', type: 'url', dir: 'ltr', placeholder: tr('scan.link_ph'), 'aria-label': tr('scan.article_link'), inputmode: 'url' }); const linkOut = h('div', {});
  const stripMd = (t) => t.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, '').replace(/^\s{0,3}#{1,6}\s*/gm, '').replace(/[*_`>|]+/g, '').replace(/\n{3,}/g, '\n\n').trim();
  // النص الكامل للمقال/الكتاب بيتحفظ هنا، وأول تحميل بياخد جزء منه بس — والباقي بزر «حمّل الباقي».
  const ARTICLE_CHUNK = 20000; let articleFull = ''; let articleShown = 0;
  // شريط «النص اتقطع» بيتحط فوق النص نفسه: البلاغ اللي فوق مكان التحميل مش بيتشاف بعد ما الصفحة تنزل للنص.
  const cutHost = h('div', {});
  // ---- Workspace source bar: one reader, five entry types, each with its own view ----
  const sourceBar = h('div', { class: 'doc-source', hidden: true });
  let lastBlocks = null, sourceKind = '';
  const KIND_LABEL = { docx: 'src.kind_docx', pdf: 'src.kind_pdf', image: 'src.kind_image', text: 'src.kind_text', link: 'src.kind_link' };
  const jumpTo = (bi) => { const el = textHost.querySelector('[data-bi="' + bi + '"]'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  function setSource(kind, name, blocks, labelKey) {
    sourceKind = kind; lastBlocks = blocks || null;
    // كل نوع بياخد عرضه: PDF صفحة بصفحة، وورد بأقسام قابلة للطي، صورة بعارض، لينك/نص كصفحة نضيفة.
    textHost.classList.toggle('view-pdf', kind === 'pdf');
    textHost.classList.toggle('view-docx', kind === 'docx');
    textHost.classList.toggle('view-plain', kind === 'text' || kind === 'link');
    pager.hidden = kind !== 'pdf'; viewer.hidden = kind !== 'image';
    docZoom = 1; textHost.style.fontSize = '';
    if (kind === 'pdf') buildPager(); else { for (const el of textHost.children) el.hidden = false; }
    if (kind === 'image' && preview.getAttribute('src')) openViewer(preview.getAttribute('src'));
    clear(sourceBar); sourceBar.hidden = false;
    // الشارة بتقول نوع الملف الحقيقي: ملف txt أو md مش «وورد» حتى لو بنعرضه بنفس شكل المستند.
    const chip = h('span', { class: 'doc-kind' }, tr(labelKey || KIND_LABEL[kind] || 'src.kind_text'));
    const row = h('div', { class: 'row gap wrap' }, chip);
    if (name) row.append(h('span', { class: 'doc-name', dir: 'auto' }, String(name).slice(0, 42)));
    const acts = h('div', { class: 'row gap wrap' });
    if (kind === 'docx' && lastBlocks) {
      const heads = lastBlocks.map((b, i) => ({ b, i })).filter((x) => ['h1', 'h2', 'h3', 'h4'].includes(x.b.tag));
      if (heads.length) acts.append(h('button', { class: 'btn small', type: 'button', onclick: () => { clear(sourceBar); sourceBar.hidden = false; sourceBar.append(h('div', { class: 'doc-jump' }, h('strong', {}, tr('src.sections')), ...heads.map((x) => h('button', { class: 'doc-jump-item', type: 'button', onclick: () => { setSource('docx', name, lastBlocks); jumpTo(x.i); } }, x.b.runs.map((r) => r.text).join('').trim().slice(0, 48) || tr('src.none')))), h('button', { class: 'btn small', type: 'button', onclick: () => setSource('docx', name, lastBlocks) }, tr('common.cancel'))); } }, tr('src.sections')));
    }
    if (kind === 'pdf' && lastBlocks) {
      const pages = lastBlocks.map((b, i) => ({ b, i })).filter((x) => x.b.tag === 'page');
      acts.append(h('button', { class: 'btn small', type: 'button', onclick: () => { clear(sourceBar); sourceBar.hidden = false; sourceBar.append(h('div', { class: 'doc-jump' }, h('strong', {}, tr('src.pages', { n: arNum(pages.length) })), ...pages.map((x) => h('button', { class: 'doc-jump-item', type: 'button', onclick: () => { setSource('pdf', name, lastBlocks); jumpTo(x.i); } }, arNum(x.b.n)))), h('button', { class: 'btn small', type: 'button', onclick: () => setSource('pdf', name, lastBlocks) }, tr('common.cancel'))); } }, tr('src.pages', { n: arNum(pages.length) })));
    }
    if (kind === 'image') {
      acts.append(h('button', { class: 'btn small', type: 'button', onclick: () => { preview.hidden = !preview.hidden; } }, tr('src.original')));
    }
    if (kind === 'pdf') {
      acts.append(h('button', { class: 'btn small', type: 'button', title: tr('orig.hint'), onclick: () => { const f = lastPdfFile; if (!f) { toast(tr('orig.gone'), 'info', 2600); return; } import('../../components/pdfOriginal.js').then((m) => m.openPdfOriginal(f, { page: pdfPage })).catch(() => toast(tr('orig.failed'), 'error')); } }, [icon('doc'), tr('orig.title')]));
    }
    if (kind === 'docx' && lastDocMeta) {
      acts.append(h('button', { class: 'btn small', type: 'button', title: tr('orig.hint_doc'), onclick: () => enterOriginal() }, [icon('doc'), tr('orig.title')]));
    }
    if (kind === 'text') {
      acts.append(h('button', { class: 'btn small', type: 'button', onclick: () => { paste.scrollIntoView({ behavior: 'smooth', block: 'center' }); paste.focus(); } }, tr('src.edit')));
    }
    if (kind === 'link' && /^https?:/i.test(String(name || ''))) {
      acts.append(h('a', { class: 'btn small', href: String(name), target: '_blank', rel: 'noopener' }, tr('src.open')));
    }
    sourceBar.append(row, voiceNote, acts, docActions);
    refreshVoiceNote();
  }

  // ---- Document actions: explain, summarise, review questions, hard words. All from the document itself. ----
  const docPanel = h('div', { class: 'doc-panel', hidden: true });
  // ---- Each type gets its own reader, over the same rendered core ----
  const pager = h('div', { class: 'doc-pager', hidden: true });
  const pageLabel = h('span', { class: 'doc-pager-label' });
  let pdfPages = 0, pdfPage = 1, docZoom = 1;
  const applyZoom = (k) => { docZoom = Math.min(2.4, Math.max(0.7, k)); textHost.style.fontSize = (100 * docZoom) + '%'; };
  function applyPdfPage(n) {
    if (pdfPages < 1) return;
    pdfPage = Math.min(Math.max(1, n), pdfPages);
    for (const el of textHost.children) el.hidden = Number(el.dataset.pg || 1) !== pdfPage;
    pageLabel.textContent = tr('src.page_of', { n: arNum(pdfPage), t: arNum(pdfPages) });
    textHost.scrollIntoView({ block: 'start' });
  }
  function buildPager() {
    const els = [...textHost.children].filter((e) => e.dataset.pg);
    pdfPages = els.reduce((m, e) => Math.max(m, Number(e.dataset.pg) || 1), 1);
    clear(pager); pager.hidden = pdfPages < 2;
    if (pdfPages < 2) { for (const el of textHost.children) el.hidden = false; return; }
    pager.append(
      h('button', { class: 'btn small', type: 'button', 'aria-label': tr('src.prev'), onclick: () => applyPdfPage(pdfPage - 1) }, [icon('chevron'), tr('src.prev')]),
      pageLabel,
      h('button', { class: 'btn small', type: 'button', 'aria-label': tr('src.next'), onclick: () => applyPdfPage(pdfPage + 1) }, [tr('src.next'), icon('chevron')]),
      h('span', { class: 'doc-zoom' },
        h('button', { class: 'btn small', type: 'button', 'aria-label': tr('src.zoom_out'), onclick: () => applyZoom(docZoom - 0.15) }, '−'),
        h('button', { class: 'btn small', type: 'button', 'aria-label': tr('src.zoom_in'), onclick: () => applyZoom(docZoom + 0.15) }, '+')));
    applyPdfPage(1);
  }
  let pinch0 = 0, pinchZoom0 = 1;
  textHost.addEventListener('touchstart', (e) => { if (sourceKind !== 'pdf' || e.touches.length !== 2) return; pinch0 = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); pinchZoom0 = docZoom; }, { passive: true });
  textHost.addEventListener('touchmove', (e) => { if (sourceKind !== 'pdf' || e.touches.length !== 2 || !pinch0) return; const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); applyZoom(pinchZoom0 * (d / pinch0)); }, { passive: true });
  textHost.addEventListener('touchend', () => { pinch0 = 0; }, { passive: true });
  textHost.addEventListener('click', (e) => {
    if (sourceKind !== 'docx') return;
    if (origStage) return;
    const hd = e.target.closest('h1.doc-block, h2.doc-block, h3.doc-block, h4.doc-block'); if (!hd) return;
    const lvl = Number(hd.tagName[1]); const sibs = [...textHost.children]; const at = sibs.indexOf(hd.parentElement && hd.parentElement.tagName === 'UL' ? hd.parentElement : hd);
    if (at < 0) return;
    const fold = hd.dataset.fold === '1';
    for (let i = at + 1; i < sibs.length; i++) {
      const el = sibs[i]; const hh = el.matches('h1.doc-block,h2.doc-block,h3.doc-block,h4.doc-block') ? el : (el.querySelector ? el.querySelector('h1,h2,h3,h4') : null);
      if (hh && Number(hh.tagName[1]) <= lvl) break;
      el.hidden = !fold;
    }
    hd.dataset.fold = fold ? '' : '1';
    hd.classList.toggle('folded', !fold);
  });
  const viewer = h('div', { class: 'img-viewer', hidden: true }, h('div', { class: 'img-viewer-stage' }));
  const vStage = viewer.firstElementChild;
  let vs = 1, vx = 0, vy = 0; const vApply = () => { const img = vStage.firstElementChild; if (img) img.style.transform = 'translate(' + vx + 'px, ' + vy + 'px) scale(' + vs + ')'; };
  function openViewer(src) {
    clear(vStage); vStage.append(h('img', { src, alt: tr('scan.page_alt'), draggable: 'false' }));
    viewer.hidden = false; vs = 1; vx = 0; vy = 0; vApply();
  }
  const ptrs = new Map(); let d0 = 0, s0 = 1;
  vStage.addEventListener('pointerdown', (e) => { ptrs.set(e.pointerId, e); if (ptrs.size === 2) { const p = [...ptrs.values()]; d0 = Math.hypot(p[0].clientX - p[1].clientX, p[0].clientY - p[1].clientY); s0 = vs; } });
  vStage.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return; const prev = ptrs.get(e.pointerId); ptrs.set(e.pointerId, e);
    if (ptrs.size === 2 && d0) { const p = [...ptrs.values()]; vs = Math.min(4, Math.max(1, s0 * (Math.hypot(p[0].clientX - p[1].clientX, p[0].clientY - p[1].clientY) / d0))); }
    else if (ptrs.size === 1 && vs > 1) { vx += e.clientX - prev.clientX; vy += e.clientY - prev.clientY; }
    vApply();
  });
  const endPtr = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) d0 = 0; };
  vStage.addEventListener('pointerup', endPtr); vStage.addEventListener('pointercancel', endPtr);

  const esc = (w) => String(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // وحدات النص: سطر/فقرة/خلية جدول من المستند نفسه، مش نص ملزوق في بعضه.
  const docUnits = () => {
    if (lastBlocks && lastBlocks.length) {
      const out = [];
      for (const b of lastBlocks) {
        if (b.tag === 'table' && b.rows) { for (const row of b.rows) for (const cell of row) { const t = cell.map((r) => r.text).join(' ').trim(); if (t) out.push(t); } continue; }
        if (!b.runs) continue;
        const t = b.runs.map((r) => r.text).join('').trim();
        if (t) out.push(t);
      }
      return out;
    }
    return String(lastText || '').split(/\n+/).map((x) => x.trim()).filter(Boolean);
  };
  const docSentences = () => {
    const units = docUnits().flatMap((u) => String(u).split(/(?<=[.!?…؟])\s+/));
    return units.map((x) => x.trim()).filter((x) => (x.match(/[\p{L}]+/gu) || []).length >= 4);
  };
  const docWords = () => (String(lastText || '').toLowerCase().match(/[a-zäöüß']{3,}/g) || []);
  const sentenceOf = (w) => docSentences().find((x) => new RegExp('\\b' + esc(w) + '\\b', 'i').test(x)) || '';
  // الصعوبة من قوائم التكرار (FrequencyWords): الكلمة النادرة = صعبة، والمشتركة تتشال خالص.
  // لو القائمة مش متاحة (أول مرة أوفلاين) بنرجع للطريقة القديمة (طول + تكرار).
  async function pickHardWords(n) {
    const counts = new Map();
    for (const w of docWords()) counts.set(w, (counts.get(w) || 0) + 1);
    let freq = null; try { freq = await loadFreq(); } catch { freq = null; }
    if (!freq || !freq.size) {
      const scored = [...counts.entries()].filter(([w]) => w.length >= 5)
        .map(([w, c]) => ({ w, s: w.length * 1.6 - c * 1.2 })).sort((a, b) => b.s - a.s);
      return scored.slice(0, n).map((x) => x.w);
    }
    const out = [];
    for (const [w, c] of counts) {
      if (w.length < 5 || STOP.has(w) || WP_STOP.has(w)) continue; // حد أدنى للطول + كلمات وظيفية/شائعة
      if (c < 1) continue;
      const r = rankOf(freq, w);
      if (r && r <= 2000) continue;                        // من أشيع 2000 كلمة: مش صعبة، تتشال
      if (!r && w.length < 6) continue;                    // مش في القائمة وقصيرة: غالبًا تصريف عادي
      const rarity = r ? Math.log10(r) - 3 : 1.4;          // 2001 → 0.3 … 20000 → 1.3، ومش موجودة → 1.4
      out.push({ w, s: rarity * 10 + Math.min(5, w.length - 5) * 0.4 + Math.min(4, c - 1) * 0.15 });
    }
    out.sort((a, b) => b.s - a.s);
    const picked = []; const stems = new Set();
    for (const x of out) {
      const st = x.w.replace(/(ies|es|s|ed|ing|d)$/, '');
      if (stems.has(st)) continue;
      stems.add(st); picked.push(x.w);
      if (picked.length >= n) break;
    }
    return picked;
  }
  const closePanel = () => { clear(docPanel); docPanel.hidden = true; };
  const panelHead = (title) => { clear(docPanel); docPanel.hidden = false; docPanel.append(h('div', { class: 'doc-panel-head' }, h('strong', {}, title), h('button', { class: 'btn small', type: 'button', onclick: closePanel }, tr('common.cancel')))); return docPanel; };

  async function actExplain() {
    const words = selected.size ? [...selected] : await pickHardWords(6);
    if (!words.length) { toast(tr('doc.no_words'), 'info'); return; }
    panelHead(tr('doc.explain'));
    const box = h('div', { class: 'doc-list' }); docPanel.append(box);
    for (const w of words) {
      const row = h('div', { class: 'doc-item' }, h('div', { class: 'doc-item-word', dir: 'ltr', lang: 'en' }, w));
      box.append(row);
      let gloss = '';
      try { const r = await lookupWord(w); gloss = ((r?.entry?.meanings) || []).map((m) => m.short_ar).filter(Boolean)[0] || ''; } catch { /* offline */ }
      if (gloss) row.append(h('div', { class: 'doc-gloss' }, h('span', { class: 'doc-tag' }, tr('doc.meaning')), gloss));
      const sent = sentenceOf(w);
      if (sent) {
        row.append(h('div', { class: 'doc-sent', dir: 'ltr', lang: 'en' }, sent));
        let ar = '';
        try { ar = await translateToArabic(sent); } catch { /* offline */ }
        if (ar) row.append(h('div', { class: 'doc-ar' }, h('span', { class: 'doc-tag' }, tr('doc.explained')), ar));
      }
      if (!gloss && !sent) row.append(h('div', { class: 'muted small' }, tr('doc.nothing')));
    }
  }

  async function actSummary() {
    const sents = docSentences();
    if (sents.length < 3) { toast(tr('doc.too_short'), 'info'); return; }
    const freq = new Map(); for (const w of docWords()) freq.set(w, (freq.get(w) || 0) + 1);
    const score = (x) => { const ws = (x.toLowerCase().match(/[a-zäöüß']{3,}/g) || []); if (!ws.length) return 0; let t = 0; for (const w of ws) t += 1 / (freq.get(w) || 1); return t / Math.sqrt(ws.length); };
    const keep = Math.min(5, Math.max(3, Math.round(sents.length * 0.25)));
    const picked = sents.map((x, i) => ({ x, i, sc: score(x) })).sort((a, b) => b.sc - a.sc).slice(0, keep).sort((a, b) => a.i - b.i);
    panelHead(tr('doc.summary_n', { n: arNum(picked.length) }));
    const box = h('div', { class: 'doc-list' }); docPanel.append(box);
    for (const p of picked) box.append(h('div', { class: 'doc-sent', dir: 'ltr', lang: 'en' }, p.x));
    docPanel.append(h('div', { class: 'row gap wrap' },
      h('button', { class: 'btn small', type: 'button', onclick: () => { try { const pl = speakSequence(picked.map((p) => p.x), accentNow, () => {}, docHint()); if (pl.skipped === picked.length) toast(noVoiceMsg(picked[0].x), 'info', 3400); } catch { toast(tr('scan.tts_unavailable'), 'info'); } } }, [icon('volume'), tr('doc.listen')]),
      h('button', { class: 'btn small', type: 'button', onclick: () => { const ws = [...new Set(picked.flatMap((p) => (p.x.toLowerCase().match(/[a-zäöüß']{5,}/g) || [])))].slice(0, 12); if (ws.length) openAddToList(ws); } }, [icon('star'), tr('doc.add_words')])));
  }

  async function actQuestions() {
    const cands = await pickHardWords(14);
    const qs = [];
    for (const w of cands) {
      if (qs.length >= 5) break;
      const sent = sentenceOf(w); if (!sent) continue;
      const re = new RegExp('\\b' + esc(w) + '\\b', 'i');
      if (!re.test(sent)) continue;
      qs.push({ w, sent, blank: sent.replace(re, '▁▁▁▁') });
    }
    if (!qs.length) { toast(tr('doc.no_words'), 'info'); return; }
    const pool = [...new Set(docWords().filter((w) => w.length >= 4))];
    panelHead(tr('doc.questions'));
    const box = h('div', { class: 'doc-list' }); docPanel.append(box);
    const wrong = new Set(); let done = 0, right = 0;
    for (const [qi, q] of qs.entries()) {
      const opts = [q.w, ...pool.filter((x) => x !== q.w && Math.abs(x.length - q.w.length) <= 3).slice(0, 3)];
      if (opts.length < 2) continue;
      const shuffled = opts.sort(() => Math.random() - 0.5);
      const qEl = h('div', { class: 'doc-item' }, h('div', { class: 'doc-q', dir: 'ltr', lang: 'en' }, q.blank));
      const row = h('div', { class: 'row gap wrap' });
      for (const o of shuffled) {
        const btn = h('button', { class: 'btn small', type: 'button', 'data-o': o }, o);
        btn.addEventListener('click', () => {
          if (btn.disabled) return;
          const ok = o === q.w;
          btn.classList.add(ok ? 'ok' : 'bad');
          [...row.children].forEach((c) => { c.disabled = true; if (c.dataset.o === q.w) c.classList.add('ok'); });
          done += 1; if (ok) right += 1; else wrong.add(q.w);
          if (done === qs.length) {
            box.append(h('div', { class: 'doc-score' }, tr('doc.score', { r: arNum(right), n: arNum(done) })));
            if (wrong.size) box.append(h('button', { class: 'btn primary small', type: 'button', onclick: () => openAddToList([...wrong]) }, [icon('star'), tr('doc.add_wrong', { n: arNum(wrong.size) })]));
          }
        });
        row.append(btn);
      }
      qEl.append(row); box.append(qEl);
    }
  }

  async function actHardWords() {
    const ws = await pickHardWords(12);
    if (!ws.length) { toast(tr('doc.no_words'), 'info'); return; }
    clearSel();
    for (const w of ws) { const t = textHost.querySelector('.tok[data-w="' + CSS.escape(w) + '"]'); if (t) toggle(t, true); }
    if (selected.size) { closePanel(); toast(tr('doc.hard_ready', { n: arNum(selected.size) }), 'info', 2200); }
    else toast(tr('doc.no_words'), 'info');
  }

  const docActions = h('div', { class: 'row gap wrap doc-actions' },
    h('button', { class: 'btn small', type: 'button', onclick: () => actExplain().catch(() => {}) }, [icon('sparkles'), tr('doc.explain_btn')]),
    h('button', { class: 'btn small', type: 'button', onclick: () => actSummary().catch(() => {}) }, [icon('doc'), tr('doc.summary_btn')]),
    h('button', { class: 'btn small', type: 'button', onclick: () => actQuestions().catch(() => {}) }, [icon('quiz'), tr('doc.questions_btn')]),
    h('button', { class: 'btn small', type: 'button', onclick: () => actHardWords() }, [icon('star'), tr('doc.hard_btn')]));

  const wc = (t) => (String(t).match(/\S+/g) || []).length;
  async function fetchArticle(url) {
    // Read through our own server (needs an account, so it cannot be used as an open proxy). Third parties never see the user's IP.
    const tok = await accessToken(); const r = await fetch(kUrl('page', { url }), { headers: { Authorization: 'Bearer ' + tok } }); if (!r.ok) throw new Error('http');
    const full = articleText(await r.text()); // الكتاب بيبدأ من الفهرس، والمقال من أول فقرة حقيقية
    if (!full || full.length <= 200) return '';
    articleFull = full; return full.slice(0, ARTICLE_CHUNK);
  }
  const loadLink = async () => {
    const u = linkIn.value.trim(); clear(linkOut);
    if (!/^https?:\/\//i.test(u)) { linkOut.append(notice(tr('scan.link_full'), 'warn')); return; }
    if (!isOnline()) { linkOut.append(notice(tr('scan.offline_link'), 'warn')); return; }
    if (!signedIn()) { linkOut.append(notice(tr('scan.link_needs_account'), 'warn')); return; }
    linkOut.append(h('div', { class: 'loading', role: 'status' }, h('span', { class: 'spin' }), tr('scan.reading_article')));
    let text = ''; try { text = await fetchArticle(u); } catch { text = ''; }
    clear(linkOut);
    if (!text) { linkOut.append(notice(tr('scan.page_unreadable'), 'warn')); return; }
    articleShown = text.length;
    paste.value = text; load(text); setSource('link', u, null);
    // ننزل على الشريط مش على النص، وبإزاحة بمقدار الهيدر الثابت عشان التحذير ما يتخبّاش تحته.
    requestAnimationFrame(() => { const y = cutHost.getBoundingClientRect().top + window.scrollY - 150; window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' }); });
    // النص اتقطع؟ بنقولها بالأرقام وبندي زر يكمل — والشريط بيتحط مع النص مش بعيد عنه.
    const paintCut = () => {
      clear(cutHost);
      if (articleShown < articleFull.length) {
        const more = h('button', { class: 'btn', type: 'button', onclick: () => { const next = articleFull.slice(0, articleShown + ARTICLE_CHUNK); articleShown = next.length; paste.value = next; load(next); paintCut(); } }, tr('scan.load_more'));
        // الرقم اللي بيتكتب هو اللي متحمّل فعلاً دلوقتي، مش أول جزء — قبل كده الشريط كان بيفضل زي ما هو بعد «حمّل الباقي».
        cutHost.append(h('div', { class: 'notice warn cut-bar', role: 'status' }, h('span', {}, tr('scan.cut_notice', { shown: num(wc(paste.value)), total: num(wc(articleFull)) })), more));
      } else if (articleFull.length > ARTICLE_CHUNK) cutHost.append(notice(tr('scan.cut_done'), 'info'));
    };
    paintCut();
  };
  const hardBtn = h('button', { class: 'btn', type: 'button', onclick: async (e) => {
    if (!lastText) { toast(tr('scan.load_text_first'), 'info'); return; }
    if (view !== 'words') setView('words');
    const b = e.currentTarget; b.disabled = true; clear(linkOut);
    try {
      // wordPicker: الموديل يختار الكلمات اللي تستاهل الحفظ، ولو الـworker وقع بيختار محليًا (تكرار + طول + مش في core-2000).
      const res = await pickWords({ text: String(lastText || '').trim(), count: 10 });
      const seen = new Map(); for (const t of textHost.querySelectorAll('.tok')) if (!seen.has(t.dataset.w)) seen.set(t.dataset.w, t);
      clearSel(); let n = 0;
      for (const row of (res.words || [])) { const tok = seen.get(row.w); if (tok) { toggle(tok, true); n++; } }
      linkOut.append(notice(n ? tr('scan.hard_picked', { n: arNum(n) }) : tr('scan.hard_none'), 'info'));
    } catch { linkOut.append(notice(tr('scan.pick_hard_fail'), 'warn')); }
    b.disabled = false;
  } }, [icon('sparkles'), tr('scan.pick_hard')]);
  const quizBtn = h('button', { class: 'btn', type: 'button', onclick: async (e) => {
    const text = String(lastText || paste.value || '').trim();
    if (!text) { toast(tr('scan.load_text_first'), 'info'); return; }
    const b = e.currentTarget; b.disabled = true; clear(linkOut);
    linkOut.append(notice(tr('scan.quiz_making'), 'info'));
    try {
      const entries = [];
      const { questions } = await generateQuestions({ text, entries, count: 6 });
      const qs = (questions || []).map((q) => ({ ...q, why: q.why || q.example || '' }));
      if (!qs.length) { linkOut.replaceChildren(notice(tr('scan.quiz_none'), 'warn')); return; }
      const qHost = h('div', {});
      linkOut.replaceChildren(qHost);
      runQuiz(qHost, toRunner(qs), { kind: 'quiz', title: tr('scan.make_quiz'), listIds: [], onExit: () => { location.hash = '#/progress'; } });
    } catch { linkOut.replaceChildren(notice(tr('scan.quiz_fail'), 'warn')); }
    b.disabled = false;
  } }, [icon('help'), tr('scan.make_quiz')]);
  const shareBtn = h('button', { class: 'btn', type: 'button', onclick: async () => { const { shareText } = await import('./community.js'); shareText(lastText || paste.value); } }, [icon('users'), tr('scan.share_text')]);
  const linkCard = h('section', { class: 'card' }, h('h2', {}, [icon('share'), tr('scan.from_link')]), h('div', { class: 'row gap bar' }, linkIn, h('button', { class: 'btn primary', type: 'button', onclick: loadLink }, tr('scan.download'))), hardBtn, quizBtn, shareBtn, linkOut);
  // منيو «اعمل من النص ده»: أول حاجة البودكاست. بيتولد من النص نفسه، مفيش خدمة مدفوعة.
  const podOut = h('div', { class: 'muted small', 'aria-live': 'polite' });
  const podCard = h('section', { class: 'card' }, h('h2', {}, [icon('volume'), tr('pod.title')]), h('p', { class: 'muted small' }, tr('pod.lead')), podOut);
  const podText = () => String(lastText || paste.value || '').trim();
  const stopBtn = h('button', { class: 'btn', type: 'button', hidden: true, onclick: () => { stopPodcast(); stopBtn.hidden = true; podOut.textContent = ''; } }, tr('pod.stop'));
  const runPod = async (long) => {
    const text = podText();
    if (text.split(/\s+/).filter(Boolean).length < 12) { podOut.textContent = tr('pod.empty'); return; }
    const mins = estimateMinutes(text);
    if (long && mins > 6 && !(await confirmDialog(tr('pod.title'), tr('pod.est', { n: arNum(mins) }), tr('pod.long'), false))) return;
    podOut.textContent = tr('pod.build');
    const turns = await buildScript(text, { long, onProgress: (r) => { podOut.textContent = tr('pod.build') + ' ' + Math.round(r * 100) + '%'; } });
    stopBtn.hidden = false;
    podOut.textContent = tr('pod.playing');
    playPodcast(turns, {
      onTurn: (i) => { if (i < 0) { podOut.textContent = ''; stopBtn.hidden = true; return; } podOut.textContent = (turns[i].who === 'A' ? '🎙️ ' : '💬 ') + turns[i].say.slice(0, 70); },
      onEnd: (why) => { stopBtn.hidden = true; podOut.textContent = why === 'unsupported' ? tr('pod.unsupported') : ''; },
    });
  };
  podCard.append(h('div', { class: 'row gap wrap' }, h('button', { class: 'btn primary', type: 'button', onclick: () => runPod(false) }, tr('pod.short')), h('button', { class: 'btn', type: 'button', onclick: () => runPod(true) }, tr('pod.long')), stopBtn));

  host.append(h('h1', {}, [icon('doc'), tr('nav.text')]), h('p', { class: 'muted' }, tr('scan.scan_lead')),
    h('div', { class: 'row gap wrap' }, h('label', { class: 'btn primary', for: 'cam-input', tabindex: 0, role: 'button' }, [icon('camera'), tr('scan.open_camera')]), h('label', { class: 'btn', for: 'file-input', tabindex: 0, role: 'button' }, [icon('image'), tr('scan.choose_image')]), camera, gallery),
    pasteCard, linkCard, podCard,
    !isOnline() ? notice(tr('scan.ocr_needs_download'), 'warn') : null, status, preview, modeBar, raOut, tools, chips, hint, cutHost, sourceBar, docPanel, pager, viewer, docBar, textHost, pickBar, sentOut, sentBar, sheet);
  const runPaste = () => { clear(cutHost); articleFull = ''; setSource('text', '', null); const t = (paste.value || '').trim() ? paste.value : (lastText || ''); if (!t.trim()) { clear(status); status.append(notice(tr('scan.paste_first'), 'warn')); paste.focus(); return; } load(t); textHost.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  paste.addEventListener('paste', () => setTimeout(() => { if (paste.value.trim()) load(paste.value); }, 50));
  let draftTimer; paste.addEventListener('input', () => { clearTimeout(draftTimer); draftTimer = setTimeout(() => kvSet('docDraft', { text: paste.value, at: Date.now() }), 500); });
  if (ctx.doc) {
    pasteCard.hidden = true; linkCard.hidden = true; host.querySelector('h1+p').hidden = true; host.querySelector('.row.gap.wrap').hidden = true; host.prepend(h('div', { class: 'card', dir: 'rtl' }, h('strong', {}, tr('scan.shared_text')), h('p', { class: 'muted small' }, tr('scan.shared_lead'))));
    status.append(h('div', { class: 'loading' }, h('span', { class: 'spin' }), tr('scan.opening_text')));
    import('../../services/community.js').then(async (C) => { if (!C.signedIn()) { clear(status); status.append(notice(tr('scan.need_login'), 'warn'), h('a', { class: 'btn primary', href: '#/friends' }, tr('scan.signin'))); sessionStorage.setItem('kDoc', ctx.doc); return; }
      try { const d = await C.openDoc(ctx.doc); clear(status); if (!d) { status.append(notice(tr('scan.text_missing'), 'error')); return; } host.querySelector('h1').textContent = d.title; load(d.body);
        const mine = d.owner === C.myId(); let canEdit = mine || d.allow_edit; const bar = h('div', { class: 'row gap wrap', dir: 'rtl' }); host.querySelector('h1').after(bar);
        const draw = () => { clear(bar);
          if (mine) { const t = h('button', { class: 'btn', type: 'button' }, d.allow_edit ? tr('scan.edit_allow_off') : tr('scan.edit_locked_on')); t.addEventListener('click', async () => { try { await C.setDocEdit(d.id, !d.allow_edit); d.allow_edit = !d.allow_edit; toast(d.allow_edit ? tr('scan.friend_can_edit') : tr('scan.edit_locked_toast'), 'info', 2200); draw(); } catch { toast(tr('scan.change_failed'), 'error'); } }); bar.append(t); }
          else if (!d.allow_edit) bar.append(h('p', { class: 'muted small' }, tr('scan.owner_no_edit')));
          if (mine || d.allow_edit) { const e = h('button', { class: 'btn primary', type: 'button' }, tr('scan.edit_text')); e.addEventListener('click', () => { const ta = h('textarea', { rows: 10, dir: 'auto', style: 'width:100%' }); ta.value = d.body; const sv = h('button', { class: 'btn primary', type: 'button' }, tr('scan.save')); const cn = h('button', { class: 'btn', type: 'button' }, tr('common.cancel')); const box = h('div', { class: 'card' }, [ta, h('div', { class: 'row gap' }, [sv, cn])]); bar.after(box); cn.addEventListener('click', () => box.remove()); sv.addEventListener('click', async () => { try { const r = await C.saveDocBody(d.id, ta.value); d.body = ta.value; box.remove(); load(d.body); toast(tr('scan.saved'), 'info', 1500); } catch { toast(tr('scan.not_allowed_edit'), 'error'); } }); }); bar.append(e); } };
        draw(); } catch (e) { clear(status); status.append(notice(tr('scan.open_failed'), 'error')); } });
    return;
  }
  // جاي من الرئيسية: نص المثال الجاهز، أو زر «الصق نصك» اللي بيفوكس على المساحة.
  const sampleText = sessionStorage.getItem('kSampleText'); const wantPaste = sessionStorage.getItem('kFocusPaste');
  if (sampleText) { sessionStorage.removeItem('kSampleText'); paste.value = sampleText; load(sampleText); setTimeout(() => textHost.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150); }
  else if (wantPaste) { sessionStorage.removeItem('kFocusPaste'); setTimeout(() => { paste.scrollIntoView({ block: 'center' }); paste.focus(); }, 200); }
  else kvGet('docDraft').then((d) => { if (d?.text && !lastText && !paste.value) { paste.value = d.text; load(d.text); toast(tr('scan.last_text_back'), 'info', 1800); } });
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              }
