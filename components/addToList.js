import { h, clear } from '../js/dom.js';
import { openModal } from './modal.js';
import { toast } from './toast.js';
import { getLists, createList, addTermsToList } from '../js/store.js';

// Add to List dialog: pick one or more lists and/or create a new one. terms: string[]
export async function openAddToList(terms, { onDone } = {}) {
  const selected = new Set(); const box = h('div', { class: 'list-picker' });
  const newName = h('input', { class: 'input', type: 'text', placeholder: 'New list name', 'aria-label': 'New list name' });
  async function render() {
    clear(box); const lists = await getLists();
    if (!lists.length) box.append(h('p', { class: 'muted' }, 'You have no lists yet. Create your first one below.'));
    for (const l of lists) {
      const already = terms.length === 1 && l.terms.includes(terms[0]);
      const cb = h('input', { type: 'checkbox', checked: selected.has(l.id) || already, disabled: already, onchange: (e) => (e.target.checked ? selected.add(l.id) : selected.delete(l.id)) });
      box.append(h('label', { class: 'check-row' }, cb, h('span', {}, l.name), h('span', { class: 'muted' }, `${l.terms.length} words${already ? ' · already added' : ''}`)));
    }
  }
  const createBtn = h('button', { class: 'btn', onclick: async () => {
    try { const l = await createList(newName.value); selected.add(l.id); newName.value = ''; await render(); } catch (e) { toast(e.message, 'error'); }
  } }, '＋ Create New List');
  await render();
  const body = h('div', {}, h('p', { class: 'muted' }, terms.length === 1 ? `Add “${terms[0]}” to:` : `Add ${terms.length} words to:`), box, h('div', { class: 'row gap' }, newName, createBtn));
  const m = openModal({ title: 'Add to List', body, actions: [h('button', { class: 'btn', onclick: () => m.close() }, 'Cancel'),
    h('button', { class: 'btn primary', onclick: async () => {
      if (newName.value.trim()) { try { selected.add((await createList(newName.value)).id); } catch (e) { toast(e.message, 'error'); return; } }
      if (!selected.size) { toast('Choose at least one list, or type a new list name.', 'error'); return; }
      const all = await getLists(); const names = [...selected].map((id) => all.find((l) => l.id === id)?.name).filter(Boolean);
      let n = 0; for (const id of selected) n += await addTermsToList(id, terms);
      m.close(); toast(`Saved to ${names.map((x) => `“${x}”`).join(' + ') || 'your list'}.`, 'success'); onDone?.([...selected]);
    } }, 'Add')] });
}
