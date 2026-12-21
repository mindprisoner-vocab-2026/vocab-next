// My dictionary: every saved word with the sentences it appeared in.
import { icon } from '../../components/icons.js';
import { h, ar, clear } from '../dom.js';
import { termsOfLists, getWord, getContexts } from '../store.js';
import { clip } from '../utils.js';
import { shownDef } from '../quizSenses.js';
import { t as tr } from '../i18n.js';
import { speak } from '../../services/speechService.js';

// تطبيع البحث: بيشيل التشكيل والتطويل ويوحّد الهمزات والتاء/الياء، عشان «تفاحة» تلاقي «تفاحه» و«اِسْم» تلاقي «اسم».
const normQ = (x) => String(x || '').toLowerCase()
  .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[\u200c\u200d]/g, '')
  .replace(/\s+/g, ' ').trim();
// كل نص بيدور عليه البحث: الكلمة نفسها + كل ترجماتها وتعريفاتها العربية.
const rowHay = (r) => normQ([r.t, ...(r.w?.meanings || []).flatMap((m) => [m.short_ar, m.def_ar])].filter(Boolean).join(' | '));

export async function render(host) {
  const input = h('input', { class: 'input', type: 'search', placeholder: tr('dict.search_ph'), 'aria-label': tr('dict.search_ph') }); const box = h('div', {});
  host.append(h('a', { href: '#/lists', class: 'muted' }, tr('dict.back_lists')), h('h1', {}, [icon('book'), tr('dict.title')]), input, box);
  const terms = (await termsOfLists(null)).sort((a, b) => a.localeCompare(b)); const rows = [];
  for (const t of terms) { const w = await getWord(t); const ctx = await getContexts(t); rows.push({ t, w, ctx, hay: '' }); }
  for (const r of rows) r.hay = rowHay(r);
  const draw = () => {
    clear(box); const q = normQ(input.value); const list = rows.filter((r) => !q || r.hay.includes(q));
    if (!list.length) { box.append(h('p', { class: 'muted' }, rows.length ? tr('dict.no_results') : tr('dict.empty'))); return; }
    let letter = '';
    for (const r of list) {
      const L = r.t[0].toUpperCase(); if (L !== letter) { letter = L; box.append(h('h3', { class: 'dict-letter' }, L)); }
      const m = r.w?.meanings?.[0];
      box.append(h('div', { class: 'card word-row' }, h('div', { class: 'grow' },
        h('div', {}, h('a', { class: 'word-link', href: '#/word/' + encodeURIComponent(r.t) }, r.t), m?.short_ar ? h('span', {}, ' · ', ar(m.short_ar)) : null),
        shownDef(m) ? h('div', { class: 'muted small' }, clip(shownDef(m), 90)) : null,
        r.ctx.length ? h('ul', { class: 'dict-ctx' }, r.ctx.map((c) => h('li', {}, c.s))) : null),
        h('button', { class: 'icon-btn', 'aria-label': tr('wc.listen') + ' ' + r.t, onclick: () => speak(r.t, 'us', r.w?.audio || {}) }, icon('volume'))));
    }
  };
  input.addEventListener('input', draw); draw();
}
