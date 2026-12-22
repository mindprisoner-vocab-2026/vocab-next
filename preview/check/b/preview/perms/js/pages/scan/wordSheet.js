// js/pages/scan/wordSheet.js — شيت الخطوات اللي بيفتح على الكلمة (اسمع، القاموس، ضيف، اختار) + تعليم الكلمات اللي في القوايم.
export function createWordSheet(d) {
  const { h, clear, tr, getLang, isOnline, speakMaybe, lookupWord, posLabel, arNum, openAddToList, getSettings,
    selected, textHost, termsOfLists, getAllStates, isDueState, lemmaCandidates } = d;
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
  return { openSheet, closeSheet, markKnown, el: sheet };
}
