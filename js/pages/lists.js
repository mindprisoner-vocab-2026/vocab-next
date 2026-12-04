import { icon, dot } from '../../components/icons.js';
import { h, ar, clear, notice } from '../dom.js';
import {
  getLists, getList, createList, renameList, deleteList, duplicateList, moveList, sortListsByName,
  addTermsToList, removeTermFromList, removeTermsFromList, moveTerm, moveTermsToList, sortListTerms, editTerm,
  getCounts, setStatus, getAllWords, getAllStates, getNote, saveNote, getContexts,
  isDueState, isNewState, fmtDue,
} from '../store.js';
import { dbAll } from '../db.js';
import { lookupWord } from '../../services/dictionaryService.js';
import { openModal, promptDialog, confirmDialog } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { parseTerms, normalizeTerm, downloadText, todayKey } from '../utils.js';
import { speak } from '../../services/speechService.js';
import { isOnline } from '../../services/network.js';
import { listenMode } from '../../components/practice.js';
import { buildAnkiDeck } from '../../services/features.js';
import { shareListLink } from './importlist.js';
import { publishListById } from './community.js';

const pl = (n, w = 'word') => `${n} ${w}${n === 1 ? '' : 's'}`;
const pctOf = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const ring = (pct, small = false) => h('div', { class: 'lc-ring' + (small ? ' small' : ''), style: `--pct:${pct}` }, h('span', {}, pct + '%'));
function emptyState(iconName, title, text, action) {
  return h('div', { class: 'card empty-state' },
    h('div', { class: 'empty-ico' }, icon(iconName)),
    h('h3', {}, title),
    h('p', { class: 'muted' }, text),
    action || null);
}

/* ============================ list index ============================ */
export async function render(host) {
  const head = h('header', { class: 'page-head' });
  const tools = h('div', { class: 'page-tools' });
  const grid = h('div', { class: 'lists-grid' });
  const filter = h('input', { class: 'input search-inline', type: 'search', placeholder: 'Search my lists…', 'aria-label': 'Search my lists' });
  filter.addEventListener('input', () => paint());
  host.append(head, tools, grid);

  let rows = [];
  async function draw() {
    const counts = await getCounts();
    rows = counts.perList;
    clear(head);
    head.append(
      h('div', { class: 'grow' },
        h('h1', {}, [icon('star'), 'My Lists']),
        h('p', { class: 'muted' }, rows.length ? `${pl(rows.length, 'list')} · ${pl(counts.learning + counts.learned)} · ${counts.learned} learned` : 'Your words, grouped the way you like.')),
      h('button', { class: 'btn primary', onclick: newList }, [icon('plus'), 'New list']));
    clear(tools);
    tools.append(filter,
      h('button', { class: 'btn small', onclick: async () => { await sortListsByName(); await draw(); toast('Sorted A to Z.', 'success'); } }, [icon('sort'), 'Sort A-Z']),
      h('a', { class: 'btn small', href: '#/dictionary' }, [icon('book'), 'My dictionary']),
      h('button', { class: 'btn small', onclick: () => exportAnki(null) }, [icon('download'), 'Anki']));
    paint();
  }
  function paint() {
    clear(grid);
    const q = filter.value.trim().toLowerCase();
    const shown = q ? rows.filter((l) => l.name.toLowerCase().includes(q)) : rows;
    if (!rows.length) {
      grid.append(emptyState('star', 'No lists yet', 'A list is where words live. Make one for a book, a film, or anything you are reading.',
        h('button', { class: 'btn primary', onclick: newList }, [icon('plus'), 'Create my first list'])));
      return;
    }
    if (!shown.length) { grid.append(emptyState('search', 'Nothing matches', 'No list has that name.')); return; }
    for (const l of shown) grid.append(card(l));
  }
  function card(l) {
    const pct = pctOf(l.learned, l.count);
    const i = rows.findIndex((x) => x.id === l.id);
    return h('article', { class: 'card list-card2' },
      h('div', { class: 'lc-head' },
        h('div', { class: 'grow' }, h('h3', { class: 'lc-name' }, h('a', { href: '#/list/' + l.id }, l.name)),
          h('p', { class: 'muted small' }, `${pl(l.count)} · ${l.learned} learned`)),
        ring(pct)),
      h('div', { class: 'progress-bar' }, h('div', { style: `width:${pct}%` })),
      h('div', { class: 'row gap wrap lc-chips' },
        l.due ? h('span', { class: 'chip due' }, l.due + ' due') : null,
        l.fresh ? h('span', { class: 'chip new' }, l.fresh + ' new') : null,
        h('span', { class: 'chip' }, l.learning + ' learning')),
      h('div', { class: 'row gap wrap lc-actions' },
        h('a', { class: 'btn primary small', href: '#/list/' + l.id }, [icon('list'), 'Open']),
        h('a', { class: 'btn small', href: '#/quiz?list=' + l.id }, [icon('quiz'), 'Practice']),
        h('button', { class: 'icon-btn small', title: 'Rename', 'aria-label': 'Rename ' + l.name, onclick: () => rename(l) }, icon('edit')),
        h('button', { class: 'icon-btn small', title: 'Move up', 'aria-label': 'Move ' + l.name + ' up', disabled: i <= 0, onclick: async () => { if (await moveList(l.id, -1)) draw(); } }, icon('up')),
        h('button', { class: 'icon-btn small', title: 'Move down', 'aria-label': 'Move ' + l.name + ' down', disabled: i < 0 || i >= rows.length - 1, onclick: async () => { if (await moveList(l.id, 1)) draw(); } }, icon('down')),
        moreMenu([
          ['Share link', 'share', () => shareListLink(l.id)],
          ['Publish to friends', 'users', () => publishListById(l.id)],
          ['Duplicate list', 'copy', async () => { await duplicateList(l.id); await draw(); toast('List duplicated.', 'success'); }],
          ['Delete list', 'trash', async () => { if (await confirmDialog('Delete list?', `Delete “${l.name}”? The words stay in your dictionary, but leave this list.`, 'Delete', true)) { await deleteList(l.id); await draw(); } }, true],
        ])));
  }
  async function rename(l) { const n = await promptDialog('Rename list', 'List name', l.name); if (n) { await renameList(l.id, n); await draw(); } }
  async function newList() { const name = await promptDialog('New list', 'List name'); if (!name) return; const l = await createList(name); location.hash = '#/list/' + l.id; }
  await draw();
}

/* ============================ one list: the editor ============================ */
export async function renderDetail(host, { arg }) {
  const first = await getList(arg);
  if (!first) { host.append(notice('List not found.', 'error'), h('a', { class: 'btn', href: '#/lists' }, 'Back to My Lists')); return; }
  const head = h('header', {});
  const addCard = h('section', { class: 'card add-card' });
  const toolbar = h('div', { class: 'list-toolbar' });
  const listenHost = h('div', {});
  const rowsHost = h('div', { class: 'wed-list' });
  const bulk = h('div', { class: 'bulk-bar', hidden: true });
  const filterInput = h('input', { class: 'input search-inline', type: 'search', placeholder: 'Find a word in this list…', 'aria-label': 'Find a word in this list' });
  host.append(h('a', { href: '#/lists', class: 'back-link' }, [icon('chevron'), 'My Lists']), head, addCard, toolbar, listenHost, rowsHost, bulk);

  let selecting = false; const sel = new Set(); let filter = '';
  filterInput.addEventListener('input', () => { filter = filterInput.value.trim().toLowerCase(); paintRows(); });

  async function draw() {
    const cur = await getList(arg);
    if (!cur) { location.hash = '#/lists'; return; }
    const words = new Map((await getAllWords()).map((w) => [w.term, w]));
    const states = new Map((await getAllStates()).map((s) => [s.term, s]));
    const notes = new Map((await dbAll('notes')).map((n) => [n.term, n.text]));
    const ctxs = new Map();
    for (const t of cur.terms) ctxs.set(t, await getContexts(t).catch(() => []));
    const data = { cur, words, states, notes, ctxs };
    const learned = cur.terms.filter((t) => states.get(t)?.status === 'learned').length;
    const dueN = cur.terms.filter((t) => isDueState(states.get(t))).length;
    const newN = cur.terms.filter((t) => isNewState(states.get(t))).length;
    const pct = pctOf(learned, cur.terms.length);

    clear(head);
    head.append(h('section', { class: 'card list-head' },
      h('div', { class: 'row between gap' },
        h('div', { class: 'grow' },
          h('h1', { class: 'list-title' }, h('span', { class: 'list-title-txt' }, cur.name),
            h('button', { class: 'icon-btn small', title: 'Rename', 'aria-label': 'Rename this list', onclick: rename }, icon('edit'))),
          h('p', { class: 'muted small' }, `${pl(cur.terms.length)} · ${learned} learned · ${dueN} due · ${newN} new`)),
        ring(pct, true)),
      h('div', { class: 'progress-bar' }, h('div', { style: `width:${pct}%` })),
      h('div', { class: 'row gap wrap head-actions' },
        h('a', { class: 'btn primary', href: '#/quiz?list=' + cur.id }, [icon('play'), 'Practice']),
        h('button', { class: 'btn', onclick: () => { if (!cur.terms.length) return toast('This list is empty.', 'error'); listenHost.replaceChildren(listenMode(cur.terms, (t) => words.get(t), 'us')); } }, [icon('volume'), 'Listen mode']),
        moreMenu([
          ['Share link', 'share', () => shareListLink(cur.id)],
          ['Publish to friends', 'users', () => publishListById(cur.id)],
          ['Export to Anki', 'download', () => exportAnki([cur.id])],
          ['Duplicate list', 'copy', async () => { await duplicateList(cur.id); await draw(); toast('List duplicated.', 'success'); }],
          ['Delete list', 'trash', async () => { if (await confirmDialog('Delete list?', `Delete “${cur.name}”? The words stay in your dictionary, but leave this list.`, 'Delete', true)) { await deleteList(cur.id); location.hash = '#/lists'; } }, true],
        ]))));

    // add words
    clear(addCard);
    const input = h('input', { class: 'input', placeholder: 'Add a word or phrase…', 'aria-label': 'Add words to this list', autocomplete: 'off', autocapitalize: 'none' });
    addCard.append(
      h('div', { class: 'row between gap' }, h('h2', {}, [icon('plus'), 'Add words']), h('span', { class: 'muted small' }, 'comma or new line for more than one')),
      h('form', { class: 'add-form', onsubmit: async (e) => { e.preventDefault(); const terms = parseTerms(input.value); if (!terms.length) return; input.value = ''; await add(terms); } },
        input, h('button', { class: 'btn primary', type: 'submit' }, 'Add')),
      h('div', { class: 'row gap wrap add-tools' },
        h('button', { class: 'btn small', onclick: bulkAdd }, [icon('layers'), 'Bulk add']),
        h('button', { class: 'btn small' + (selecting ? ' primary' : ''), onclick: toggleSelect }, [icon('check'), selecting ? 'Done selecting' : 'Select words']),
        sortSelect()));

    // filter row
    clear(toolbar);
    if (cur.terms.length > 6) toolbar.append(filterInput);

    paintRows(data);
    updateBulk();

    async function add(terms) {
      const added = await addTermsToList(arg, terms);
      const dup = terms.length - added;
      toast(added ? `Added ${pl(added)}` + (dup > 0 ? ` · ${dup} already there` : '') : 'Those words are already in this list.', added ? 'success' : 'info');
      await draw();
      if (isOnline()) {
        let got = false;
        for (const t of terms) { try { await lookupWord(t); got = true; } catch { /* offline copy shown later */ } }
        if (got) await draw();
      }
    }
    function paintRows(d = data) {
      clear(rowsHost);
      const { cur, words, states, notes, ctxs } = d;
      if (!cur.terms.length) {
        rowsHost.append(emptyState('list', 'This list is empty', 'Add a word above, or paste a whole text into Document and save the words you want.',
          h('a', { class: 'btn primary', href: '#/scan' }, [icon('doc'), 'Open Document'])));
        return;
      }
      const visible = cur.terms.filter((t) => !filter || t.includes(filter));
      if (!visible.length) { rowsHost.append(emptyState('search', 'No word matches', `Nothing in this list contains “${filter}”.`)); return; }
      for (const t of visible) rowsHost.append(wordRow(t, d));
    }
    function wordRow(t, d) {
      const { cur, words, states, notes, ctxs } = d;
      const w = words.get(t); const st = states.get(t); const isLearned = st?.status === 'learned';
      const idx = cur.terms.indexOf(t);
      const own = (ctxs.get(t) || [])[0]?.s;
      const dictEx = w?.meanings?.flatMap((m) => m.examples || []).find((x) => x.en)?.en;
      const exLine = own || dictEx;
      return h('article', { class: 'card wed-row' + (selecting ? ' selecting' : ''), dataset: { term: t } },
        selecting ? h('input', { type: 'checkbox', class: 'sel-box', checked: sel.has(t), 'aria-label': 'Select ' + t, onchange: (e) => { if (e.target.checked) sel.add(t); else sel.delete(t); updateBulk(); } }) : null,
        h('div', { class: 'wed-main' },
          h('div', { class: 'wed-title' },
            h('a', { class: 'word-link', href: '#/word/' + encodeURIComponent(t) }, t),
            w?.meanings?.[0]?.short_ar ? h('span', { class: 'wed-ar' }, ar(w.meanings[0].short_ar)) : null,
            h('span', { class: 'pill ' + (isLearned ? 'learned' : 'learning') }, isLearned ? 'Learned' : 'Learning')),
          !w ? h('p', { class: 'muted small' }, 'Not downloaded yet. It loads when you are online.') : h('p', { class: 'muted small wed-def' }, (w.meanings[0]?.def_en || '').slice(0, 90)),
          h('p', { class: 'muted small due-txt' }, fmtDue(st)),
          exLine ? h('p', { class: 'ex-line', dir: 'ltr', lang: 'en' }, exLine) : null,
          notes.get(t) ? h('p', { class: 'wed-note' }, [icon('note'), ' ', notes.get(t)]) : null),
        h('div', { class: 'wed-actions' },
          h('button', { class: 'icon-btn small', title: 'Listen', 'aria-label': 'Listen to ' + t, onclick: () => speak(t, 'us', w?.audio || {}) }, icon('volume')),
          h('button', { class: 'icon-btn small', title: 'Edit word', 'aria-label': 'Edit ' + t, onclick: () => editWord(t, d) }, icon('edit')),
          h('button', { class: 'icon-btn small', title: 'Move to another list', 'aria-label': 'Move ' + t + ' to another list', onclick: () => move([t]) }, icon('move')),
          h('button', { class: 'icon-btn small', title: 'Move up', 'aria-label': 'Move ' + t + ' up', disabled: idx <= 0, onclick: async () => { if (await moveTerm(arg, t, -1)) draw(); } }, icon('up')),
          h('button', { class: 'icon-btn small', title: 'Move down', 'aria-label': 'Move ' + t + ' down', disabled: idx < 0 || idx >= cur.terms.length - 1, onclick: async () => { if (await moveTerm(arg, t, 1)) draw(); } }, icon('down')),
          h('button', { class: 'icon-btn small danger', title: 'Remove from list', 'aria-label': 'Remove ' + t + ' from this list', onclick: () => remove([t]) }, icon('x'))));
    }
    function updateBulk() {
      bulk.hidden = !selecting || sel.size === 0;
      if (bulk.hidden) return;
      clear(bulk);
      bulk.append(
        h('span', { class: 'bulk-count' }, `${sel.size} selected`),
        h('button', { class: 'btn small', onclick: async () => { const all = (await getList(arg)).terms; all.forEach((t) => sel.add(t)); paintRows(data); updateBulk(); } }, 'All'),
        h('button', { class: 'btn small', onclick: () => move([...sel]) }, [icon('move'), 'Move']),
        h('button', { class: 'btn small', onclick: () => markAll('learned') }, [icon('check'), 'Learned']),
        h('button', { class: 'btn small', onclick: () => markAll('learning') }, [icon('refresh'), 'Learning']),
        h('button', { class: 'btn small danger-outline', onclick: () => remove([...sel]) }, [icon('trash'), 'Delete']),
        h('button', { class: 'icon-btn small', 'aria-label': 'Clear selection', onclick: () => { sel.clear(); paintRows(data); updateBulk(); } }, icon('x')));
    }
    async function markAll(status) {
      for (const t of sel) await setStatus(t, status);
      toast(`Marked ${pl(sel.size)} as ${status}.`, 'success'); sel.clear(); await draw();
    }
    function toggleSelect() {
      selecting = !selecting; if (!selecting) sel.clear();
      paintRows(data); updateBulk();
      clear(addCard.querySelector('.add-tools'));
      addCard.querySelector('.add-tools')?.append(
        h('button', { class: 'btn small', onclick: bulkAdd }, [icon('layers'), 'Bulk add']),
        h('button', { class: 'btn small' + (selecting ? ' primary' : ''), onclick: toggleSelect }, [icon('check'), selecting ? 'Done selecting' : 'Select words']),
        sortSelect());
    }
    function sortSelect() {
      return h('select', { class: 'input inline-select', 'aria-label': 'Sort the words in this list', onchange: async (e) => { const v = e.target.value; e.target.value = ''; if (!v) return; await sortListTerms(arg, v); await draw(); toast('Words sorted.', 'success'); } },
        h('option', { value: '' }, 'Sort words…'),
        h('option', { value: 'az' }, 'A → Z'),
        h('option', { value: 'za' }, 'Z → A'),
        h('option', { value: 'status' }, 'New first'));
    }
    async function rename() { const n = await promptDialog('Rename list', 'List name', first.name); if (n) { await renameList(arg, n); await draw(); } }
    async function remove(terms) {
      const ok = await confirmDialog(terms.length > 1 ? `Remove ${pl(terms.length)}?` : 'Remove word?',
        terms.length > 1 ? `${pl(terms.length)} will leave this list. They stay in your dictionary.` : `Remove “${terms[0]}” from this list? It stays in your dictionary.`, 'Remove', true);
      if (!ok) return;
      await removeTermsFromList(arg, terms); sel.clear(); toast(`${pl(terms.length)} removed.`, 'success'); await draw();
    }
    async function move(terms) {
      const others = (await getLists()).filter((x) => x.id !== arg);
      if (!others.length) { toast('There is no other list yet. Create one first.', 'info'); return; }
      let m;
      const picker = h('div', { class: 'list-picker' }, others.map((ol) => h('button', {
        class: 'btn wide between', onclick: async () => { m.close(); await moveTermsToList(arg, ol.id, terms); sel.clear(); toast(`Moved ${pl(terms.length)} to “${ol.name}”.`, 'success'); await draw(); }
      }, h('span', { dir: 'auto' }, ol.name), h('span', { class: 'muted small' }, pl(ol.terms.length)))));
      m = openModal({ title: `Move ${pl(terms.length)} to…`, body: picker, actions: [h('button', { class: 'btn', onclick: () => m.close() }, 'Cancel')] });
    }
    function editWord(t, d) {
      const w = d.words.get(t); const st = d.states.get(t);
      const nameIn = h('input', { class: 'input', value: t, 'aria-label': 'The word', autocomplete: 'off', autocapitalize: 'none' });
      const noteIn = h('textarea', { class: 'input', rows: 3, placeholder: 'Your note: a trick, a translation, where you saw it…', 'aria-label': 'Your note' });
      noteIn.value = d.notes.get(t) || '';
      let status = st?.status === 'learned' ? 'learned' : 'learning';
      const seg = h('div', { class: 'ap-seg' }, ['learning', 'learned'].map((v) => h('button', {
        type: 'button', class: 'ap-opt', 'aria-pressed': status === v,
        onclick: (e) => { status = v; [...seg.children].forEach((b) => b.setAttribute('aria-pressed', b === e.currentTarget)); }
      }, v === 'learned' ? 'Learned' : 'Learning')));
      const body = h('div', { class: 'edit-word' },
        h('p', { class: 'muted small' }, w?.meanings?.[0]?.def_en || 'This word is not downloaded yet.'),
        h('label', {}, 'Word', nameIn),
        h('label', {}, 'Note', noteIn),
        h('label', {}, 'Status', seg),
        h('button', { class: 'btn small', type: 'button', onclick: () => speak(nameIn.value || t, 'us', w?.audio || {}) }, [icon('volume'), 'Listen']));
      const m = openModal({
        title: 'Edit word', body,
        actions: [
          h('button', { class: 'btn danger-outline', onclick: async () => { m.close(); await remove([t]); } }, 'Remove'),
          h('button', { class: 'btn', onclick: () => m.close() }, 'Cancel'),
          h('button', { class: 'btn primary', onclick: async () => {
            const to = nameIn.value.trim();
            if (!to) { toast('The word cannot be empty.', 'error'); return; }
            m.close();
            if (to.toLowerCase() !== t) { const ok = await editTerm(arg, t, to); if (!ok) { toast('Could not rename that word.', 'error'); return; } }
            await saveNote(normalizeTerm(to), noteIn.value);
            if (status !== (st?.status || 'learning')) await setStatus(normalizeTerm(to), status);
            toast('Saved.', 'success'); await draw();
          } }, 'Save'),
        ]
      });
    }
    function bulkAdd() {
      const ta = h('textarea', { class: 'input', rows: 8, placeholder: 'Paste or type words here.\nOne per line, or separated by commas.\n\nimprove\nachieve, curious, patience', 'aria-label': 'Words to add' });
      const count = h('p', { class: 'muted small' }, 'Nothing yet.');
      const update = () => { const n = parseTerms(ta.value).length; count.textContent = n ? `${pl(n)} ready to add` : 'Nothing yet.'; };
      ta.addEventListener('input', update);
      const paste = h('button', { class: 'btn small', type: 'button', onclick: async () => {
        try { const txt = await navigator.clipboard.readText(); if (txt) { ta.value = (ta.value ? ta.value + '\n' : '') + txt; update(); } }
        catch { toast('The browser did not allow pasting. Long-press the box and paste.', 'info'); }
      } }, [icon('copy'), 'Paste']);
      const m = openModal({
        title: 'Add many words', body: h('div', {}, ta, h('div', { class: 'row between gap' }, count, paste)),
        actions: [h('button', { class: 'btn', onclick: () => m.close() }, 'Cancel'),
          h('button', { class: 'btn primary', onclick: async () => { const terms = parseTerms(ta.value); if (!terms.length) { toast('Write at least one word.', 'error'); return; } m.close(); await add(terms); } }, 'Add all')]
      });
    }
  }
  await draw();
}

/* ============================ helpers ============================ */
export async function exportAnki(ids) {
  try {
    const { text, count, skipped } = await buildAnkiDeck(ids);
    if (!count) { toast(skipped ? 'Nothing to export: all words are Learned.' : 'No words to export yet.', 'info'); return; }
    downloadText(`anki-words-${todayKey()}.txt`, text, 'text/plain');
    toast(`Anki file downloaded: ${pl(count)}` + (skipped ? ` (${skipped} learned skipped).` : '.'), 'success', 5000);
  } catch (e) { toast('Could not create the Anki file: ' + (e.message || e), 'error'); }
}

// A small "..." menu that closes itself after a choice or an outside tap.
function moreMenu(items) {
  const d = h('details', { class: 'more-menu' }, h('summary', { class: 'btn small', 'aria-label': 'More actions', title: 'More' }, icon('more')),
    h('div', { class: 'menu' }, items.map(([label, ic, fn, danger]) => h('button', { type: 'button', class: danger ? 'danger' : '', onclick: async () => { d.open = false; await fn(); } }, [icon(ic), label]))));
  document.addEventListener('pointerdown', (e) => { if (d.open && !d.contains(e.target)) d.open = false; });
  return d;
}
