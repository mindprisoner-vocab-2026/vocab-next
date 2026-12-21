import { h, clear } from '../js/dom.js';
import { openModal } from './modal.js';
import { toast } from './toast.js';
import { getLists, createList, addTermsToList } from '../js/store.js';
import { t as tr } from '../js/i18n.js';
import { iso } from '../js/utils.js';

// Add to List dialog: pick one or more lists and/or create a new one. terms: string[]
export async function openAddToList(terms, { onDone } = {}) {
  const selected = new Set(); const box = h('div', { class: 'list-picker' });
  // الكلمة اللي موجودة أصلاً في كل القوايم: مفيش حاجة تتضاف، والسبب ده اللي لازم يبان للمستخدم
  // (قبل كده كان بياخد «اختار قايمة واحدة على الأقل» وهي رسالة غلط).
  const noteEl = h('p', { class: 'muted small atl-already', role: 'status', hidden: true }, '');
  const alreadyNames = (lists) => lists.map((l) => `«${iso(l.name)}»`).join(' + ');
  const newName = h('input', { class: 'input', type: 'text', placeholder: tr('atl.new_name'), 'aria-label': tr('atl.new_name') });
  async function render() {
    clear(box); const lists = await getLists();
    if (!lists.length) box.append(h('p', { class: 'muted' }, tr('atl.empty')));
    const inAll = lists.filter((l) => terms.every((t) => l.terms.includes(t)));
    const nothingToAdd = lists.length > 0 && inAll.length === lists.length;
    noteEl.hidden = !nothingToAdd;
    if (nothingToAdd) noteEl.textContent = tr('atl.already_in', { names: alreadyNames(inAll) });
    for (const l of lists) {
      const already = terms.length === 1 && l.terms.includes(terms[0]);
      const cb = h('input', { type: 'checkbox', checked: selected.has(l.id) || already, disabled: already, onchange: (e) => (e.target.checked ? selected.add(l.id) : selected.delete(l.id)) });
      box.append(h('label', { class: 'check-row' }, cb, h('span', {}, l.name), h('span', { class: 'muted' }, `${tr('counter.words', { n: l.terms.length })}${already ? ' · ' + tr('atl.already') : ''}`)));
    }
  }
  const createBtn = h('button', { class: 'btn', onclick: async () => {
    try { const l = await createList(newName.value); selected.add(l.id); newName.value = ''; await render(); } catch (e) { toast(e.message, 'error'); }
  } }, tr('atl.new_list_btn'));
  await render();
  const body = h('div', {}, h('p', { class: 'muted' }, terms.length === 1 ? tr('atl.add_one', { w: iso(terms[0]) }) : tr('atl.add_many', { n: terms.length })), noteEl, box, h('div', { class: 'row gap atl-new' }, newName, createBtn));
  const m = openModal({ title: tr('wc.add_to_list'), body, actions: [h('button', { class: 'btn', onclick: () => m.close() }, tr('common.cancel')),
    h('button', { class: 'btn primary', onclick: async () => {
      if (newName.value.trim()) { try { selected.add((await createList(newName.value)).id); } catch (e) { toast(e.message, 'error'); return; } }
      if (!selected.size) {
        // لو الكلمة موجودة أصلاً في القوايم المعروضة، الرسالة الصح هي كده — والنافذة تتقفل.
        const all0 = await getLists();
        const inLists = all0.filter((l) => terms.every((t) => l.terms.includes(t)));
        if (inLists.length) { m.close(); toast(tr('atl.already_in', { names: alreadyNames(inLists) }), 'info'); return; }
        toast(tr('atl.pick_one'), 'error'); return;
      }
      const all = await getLists(); const names = [...selected].map((id) => all.find((l) => l.id === id)?.name).filter(Boolean);
      let n = 0; for (const id of selected) n += await addTermsToList(id, terms);
      m.close(); toast(tr('atl.saved', { names: names.map((x) => `«${iso(x)}»`).join(' + ') || tr('atl.your_list') }), 'success'); onDone?.([...selected]);
    } }, tr('atl.add'))] });
  // Leaving the page closes the dialog: it used to float over the next screen.
  const closeOnNav = () => { window.removeEventListener('hashchange', closeOnNav); try { m.close(); } catch { /* already closed */ } };
  window.addEventListener('hashchange', closeOnNav);
}
