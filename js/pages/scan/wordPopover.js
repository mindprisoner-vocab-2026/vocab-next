// js/pages/scan/wordPopover.js — البوب-أب اللي بيفتح على الكلمة: معنى عربي، معنى إنجليزي قصير، اسمع، ضيف لقايمة.
// مفيش أي حالة مخفية: كل حاجة بتيجي من برّه عبر deps، والموديول بيملك البوب-أب نفسه و activeTok بس.
export function createWordPopover(d) {
  const { h, clear, icon, tr, toast, getLang, isOnline, isBlocked, speak, getAccent, docHint, textLang, langForText,
    translateToArabic, translateToEnglish, lookupWord, lemmaCandidates, openAddToList, addContext,
    shortDef, deDict, deLemma, deParts, deLookup, deSentenceToAr, posLabel, sentenceFor, textHost, speakMaybe, noVoiceMsg, raStop, closeSheet, markKnown, isDocReading, stopDocRead, isReadAloudActive, getVoicePref } = d;
  let activeTok = null;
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
window.addEventListener('hashchange', () => { pop.remove(); if (isReadAloudActive()) raStop(false); stopDocRead(); }, { once: true });
async function readWord(tok, opts = {}) {
  const w = tok.dataset.w; const sentence = sentenceFor(tok, textHost); let baseTerm = w; activeTok?.classList.remove('active'); activeTok = tok; tok.classList.add('active'); closeSheet();
  if (isDocReading()) stopDocRead();
  if (!opts.silent && !isReadAloudActive() && !isBlocked('audio')) speakMaybe(w);
  // كلمة عربي أو ألماني مش كلمة إنجليزي: مبنبعتهاش للقاموس الإنجليزي (كان بيرجّعها زي ما هي «ترجمة آلية»)
  // ومبنعرضش نضيفها لقوايم إنجليزي.
  const lineLang = textLang(sentence) || docHint(); // لغة السطر اللي فيه الكلمة، مش لغة المستند كله
  const wLang = /[\u0600-\u06FF\u0750-\u077F]/.test(w) ? 'ar' : ((tok.getAttribute('lang') === 'de' || lineLang === 'de') ? 'de' : '');
  if (wLang) {
    const gl = h('div', { class: 'wp-en', dir: wLang === 'ar' ? 'ltr' : 'rtl', lang: wLang === 'ar' ? 'en' : 'ar' }, '…');
    const say2 = () => { const ok = speak(w, getAccent(), {}, wLang); if (!ok) toast(noVoiceMsg(w), 'info', 3400); };
    clear(pop); pop.hidden = false;
    if (wLang === 'ar') {
      // كلمة عربي: نفس popover الإنجليزي — الكلمة + «ضيف لقايمة» + المعنى الإنجليزي،
      // وسطر صغير جواه لو مفيش صوت عربي متثبت (مش banner برّه).
      // صوت العربي بقى جاي من السيرفر، فالملاحظة دي تظهر بس لو المستخدم مختار صوت الجهاز بنفسه.
      const hasArVoice = getVoicePref().src === 'device' ? !!langForText('', 'ar') : true;
      const addAr = h('button', { class: 'wp-btn', type: 'button', 'aria-label': tr('scan.add_word_aria', { w }), onclick: () => openAddToList([w], { onDone: async () => { if (sentence) { await addContext(w, sentence, w); toast(tr('scan.saved_with_sentence'), 'success'); } markKnown(); if (isOnline()) lookupWord(w).catch(() => {}); } }) }, icon('plus'));
      pop.append(h('div', { class: 'wp-row' }, h('strong', { class: 'wp-word', dir: 'rtl', lang: 'ar' }, w), hasArVoice ? h('button', { class: 'wp-btn', type: 'button', 'aria-label': tr('scan.listen_again_aria', { w }), onclick: say2 }, icon('volume')) : null, addAr), gl);
      if (!hasArVoice) pop.append(h('div', { class: 'muted small', dir: 'rtl', style: 'margin-top:4px' }, tr('scan.no_ar_voice_note')));
    } else {
      pop.append(h('div', { class: 'wp-row' }, h('strong', { class: 'wp-word', dir: 'ltr', lang: 'de' }, w), h('button', { class: 'wp-btn', type: 'button', 'aria-label': tr('scan.listen_again_aria', { w }), onclick: say2 }, icon('volume'))), gl);
    }
    // مبننزّلش الصوت غير لما المستخدم يدوس السماعة: التنزيل التلقائي كان بيسحب بيانات مع كل كلمة تتفتح.
    placePop(tok);
    if (wLang === 'de') {
      const dict = await deDict();
      if (activeTok !== tok) return;
      const hit = dict && (dict.get(w.toLowerCase()) || dict.get(w) || deLemma(dict, w));
      if (hit) { gl.textContent = hit.mt ? hit.ar + ' · ' + tr('wc.mt_gloss') : hit.ar; placePop(tok); return; }
      // مش في قاموس الأوفلاين: بنجيبها بالمسار المحوري ألماني→إنجليزي→عربي وبنخزّنها.
      if (!isOnline()) { gl.textContent = dict ? tr('scan.de_miss') : tr('scan.de_offline_no_dict'); placePop(tok); return; }
      gl.textContent = '…';
      let piv = null; try { piv = await deLookup(w); } catch { piv = null; }
      if (activeTok !== tok) return;
      if (piv && piv.ar) {
        const enPart = piv.en && piv.en.toLowerCase() !== w.toLowerCase() ? piv.en + ' · ' : '';
        gl.textContent = enPart + piv.ar;
        // كلمة مركبة: نعرض أجزاءها لو كلها معروفة (بتوضّح المعنى أكتر من ترجمة حرفية).
        const parts = deParts(dict, w);
        if (parts && parts.length >= 2) pop.append(h('div', { class: 'muted small', dir: 'rtl', lang: 'ar', style: 'margin-top:4px;display:flex;flex-direction:column;gap:2px' },
          parts.map((x) => h('div', { style: 'display:flex;align-items:baseline;gap:6px' },
            h('span', { dir: 'ltr', lang: 'de', style: 'font-weight:600' }, x.part),
            h('span', {}, x.ar)))));
        // زرار «ترجم الجملة»: الكلمة لوحدها بتغلط في المركبات والتصريفات، والجملة بتحل المعنى في سياقه.
        if (sentence && sentence.split(/\s+/).length > 2) {
          const sb = h('button', { class: 'btn small', type: 'button', onclick: async () => {
            sb.disabled = true; sb.textContent = '…';
            let out = ''; try { out = await deSentenceToAr(sentence); } catch { /* none */ }
            if (activeTok !== tok) return;
            if (out) { sb.remove(); pop.append(h('div', { class: 'muted small', dir: 'rtl', lang: 'ar', style: 'margin-top:4px' }, out)); placePop(tok); return; }
            sb.textContent = tr('scan.tr_btn'); sb.disabled = false;
          } }, tr('scan.tr_btn'));
          pop.append(h('div', { class: 'row gap wrap', style: 'margin-top:4px' }, sb));
        }
        placePop(tok); return;
      }
      if (piv && piv.en) { gl.textContent = piv.en; placePop(tok); return; }
      gl.textContent = dict ? tr('scan.de_miss') : (isOnline() ? tr('scan.de_no_dict') : tr('scan.de_offline_no_dict'));
      placePop(tok); return;
    }
    // وضع التوفير: مفيش ترجمة تلقائية للكلمة العربي، فبنحط زرار «ترجم» المستخدم بيدوسه بنفسه.
    if (wLang === 'ar' && isBlocked('translate')) {
      const tb = h('button', { class: 'btn small', type: 'button', 'aria-label': tr('scan.tr_btn'), onclick: async () => {
        tb.disabled = true; tb.textContent = '…'; note(tr('scan.tr_working')); let out = '';
        try { const r3 = await translateToEnglish(w, { force: true }); out = ((r3 && r3.words) || []).slice(0, 4).join(' · '); } catch (err) { console.warn('[pop] translate(en) failed:', (err && (err.message || err.name)) || err); }
        if (!out) console.warn('[pop] translate(en) came back empty for:', w);
        if (activeTok !== tok) return;
        if (out) { gl.textContent = out; tb.remove(); note(tr('scan.tr_done')); placePop(tok); return; }
        note(tr('scan.tr_failed')); tb.textContent = tr('scan.tr_btn'); tb.disabled = false; placePop(tok);
      } }, tr('scan.tr_btn'));
      gl.textContent = '';
      pop.querySelector('.wp-row')?.append(tb);
      placePop(tok); return;
    }
    if (!isOnline()) { gl.textContent = tr('scan.needs_net_tr'); placePop(tok); return; }
    try { const r2 = await translateToEnglish(w); const ws = (r2 && r2.words) || []; if (activeTok !== tok) return; gl.textContent = ws.length ? (ws.slice(0, 4).join(' · ') + (r2.approx ? ' · ' + tr('scan.near', { w: r2.approx }) : '')) : tr('scan.no_translation'); } catch (err) { console.warn('[pop] translate(en) failed:', (err && (err.message || err.name)) || err); if (activeTok !== tok) return; gl.textContent = tr('scan.no_translation'); }
    placePop(tok); return;
  }
  const arEl = h('span', { class: 'wp-ar ar', dir: 'rtl', lang: 'ar' }, '…'); const enEl = h('div', { class: 'wp-en' });
  const addBtnP = h('button', { class: 'wp-btn', type: 'button', 'aria-label': tr('scan.add_word_aria', { w }), onclick: () => openAddToList([baseTerm], { onDone: async () => { if (sentence) { await addContext(baseTerm, sentence, w); toast(tr('scan.saved_with_sentence'), 'success'); } markKnown(); if (isOnline()) lookupWord(baseTerm).catch(() => {}); } }) }, icon('plus'));
  clear(pop); pop.hidden = false;
  // وضع توفير البيانات: مفيش ترجمة تلقائية، فبنجيب زر «ترجم» بدالها بدل مكان فاضي.
  // «ترجم» لازم يدّي ردّ فعل ظاهر: جاري / تم / فشل — قبل كده كان بيسكت تمامًا لو الترجمة رجعت فاضية.
  let lookupErr = null;
  const trNow = isBlocked('translate') ? h('button', { class: 'btn small', type: 'button', 'aria-label': tr('scan.tr_btn'), onclick: async () => {
    trNow.disabled = true; trNow.textContent = '…'; note(tr('scan.tr_working'));
    let out = '';
    try { out = await translateToArabic(w, { force: true }); } catch (err) { console.warn('[pop] translate failed:', (err && (err.message || err.name)) || err); }
    if (!out) console.warn('[pop] translate came back empty for:', w);
    if (activeTok !== tok) return;
    if (out) { arEl.textContent = out; arEl.hidden = false; trNow.remove(); pop.querySelector('.wp-miss')?.remove(); note(tr('scan.tr_done')); placePop(tok); return; }
    trNow.textContent = tr('scan.tr_btn'); trNow.disabled = false;
    note(tr('scan.tr_failed'));
    missRow();
    placePop(tok);
  } }, tr('scan.tr_btn')) : null;
  if (trNow) arEl.textContent = '';
  pop.append(h('div', { class: 'wp-row' }, h('strong', { class: 'wp-word' }, w), arEl, h('button', { class: 'wp-btn', type: 'button', 'aria-label': tr('scan.listen_again_aria', { w }), onclick: () => speakMaybe(w) }, icon('volume')), trNow, addBtnP), enEl);
  if (tok.dataset.heard && (tok.classList.contains('ra-bad') || tok.classList.contains('ra-unsure'))) pop.append(h('div', { class: 'wp-heard', dir: 'rtl' }, tr('scan.heard_line', { w: tok.dataset.heard }), h('span', { class: 'muted small' }, tr('scan.heard_note'))));
  placePop(tok);
  // مفيش معنى: سطر واضح + زرار إعادة للكلمة دي بس — بدل مكان ترجمة فاضي من غير أي تفسير.
  // السبب الحقيقي بدل «المعنى مش جاي»: أوفلاين / وضع توفير البيانات / القاموس مش رد / مفيش ترجمة للكلمة.
  const missReason = () => {
    if (!isOnline()) return tr('scan.err_offline');
    if (isBlocked('translate')) return tr('scan.err_saver');
    if (lookupErr) return tr('scan.err_lookup');
    return tr('scan.err_notrans');
  };
  const missRow = () => {
    const old = pop.querySelector('.wp-miss'); if (old) return old;
    const row = h('div', { class: 'wp-miss', dir: 'rtl', lang: 'ar', style: 'display:flex;align-items:center;gap:8px;margin-top:6px;flex-wrap:wrap' },
      h('span', { class: 'muted small' }, missReason()),
      h('button', { class: 'btn small', type: 'button', onclick: (ev) => {
        ev.stopPropagation();
        pop.querySelector('.wp-miss')?.remove();
        // في وضع التوفير «الإعادة» معناها نجرب الترجمة نفسها تاني، مش نعيد بناء البوب-أب ونرجع لنفس المكان الفاضي.
        if (trNow && trNow.isConnected) { trNow.click(); return; }
        readWord(tok, { force: true, silent: true });
      } }, tr('net.retry')));
    pop.append(row); return row;
  };
  if (!isOnline()) { arEl.textContent = ''; enEl.textContent = tr('scan.needs_net_tr'); placePop(tok); return; }
  let r = null; lookupErr = null; for (const c of [w, ...lemmaCandidates(w)]) { try { r = await lookupWord(c, { force: !!opts.force, light: true }); if (r) break; } catch (err) { lookupErr = err; /* try next */ } }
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
    // مفيش معنى قاموس ومفيش ترجمة آلية: بنقولها بسطر واضح وزرار إعادة، حتى لو فيه نوع الكلمة ظاهر.
    // (في وضع التوفير الزرار «ترجم» هو الطريق، فالسطر بيظهر بعد ما الترجمة ترجع فاضية.)
    if (!bigAr && !mtAr && !trNow) { missRow(); if (!enEl.textContent) enEl.textContent = tr('scan.no_translation'); }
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
  // تنبيه الصوت جوه البوب-أب نفسه بدل توست عايم.
  function note(m) {
    let n = pop.querySelector('.wp-note');
    if (!n) { n = h('div', { class: 'wp-note muted small', dir: 'rtl' }); pop.append(n); }
    n.textContent = m;
    placePop(activeTok);
  }
  return { readWord, hidePop, placePop, note, el: pop,
    get active() { return activeTok; }, set active(v) { activeTok = v; } };
}
