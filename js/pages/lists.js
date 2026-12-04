import { icon, dot } from '../../components/icons.js';
import { h, ar, clear, notice } from '../dom.js';
import { getLists, createList, renameList, deleteList, getCounts, getState, setStatus, removeTermFromList, addTermsToList, getWord, getContexts, bus, isDueState, isNewState, fmtDue } from '../store.js';
import { lookupWord } from '../../services/dictionaryService.js';
import { openModal, promptDialog, confirmDialog } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { parseTerms } from '../utils.js';
import { speak } from '../../services/speechService.js';
import { isOnline } from '../../services/network.js';
import { listenMode } from '../../components/practice.js';
import { buildAnkiDeck } from '../../services/features.js';
import { shareListLink } from './importlist.js';
import { publishListById } from './community.js';
import { downloadText, todayKey } from '../utils.js';

export async function render(host) {
  const list = h('div', { class: 'cards-grid' });
  host.append(h('div', { class: 'row between wrap' }, h('h1', {}, [icon('star'), 'My Lists']), h('a', { class: 'btn', href: '#/dictionary' }, [icon('book'), 'My dictionary']), h('button', { class: 'btn', onclick: () => exportAnki(null) }, [icon('download'), 'Anki export']), h('button', { class: 'btn primary', onclick: async () => {
    const name = await promptDialog('Create New List', 'List name'); if (!name) return; await createList(name); draw();
  } }, '＋ Create New List')), list);
  async function draw() {
    clear(list); const { perList } = await getCounts();
    if (!perList.length) { list.append(h('div', { class: 'card empty' }, h('h3', {}, 'No lists yet'), h('p', { class: 'muted' }, 'Create a list, then add words from any search result with Add to List.'))); return; }
    for (const l of perList) list.append(h('div', { class: 'card list-card' },
      h('h3', {}, h('a', { href: '#/list/' + l.id }, l.name)), h('p', { class: 'muted' }, `${l.count} words · ${l.learning} Learning · ${l.learned} Learned`), h('p', { class: 'due-line' + (l.due ? ' has-due' : '') }, `${l.due} due today · ${l.fresh} new`),
      h('div', { class: 'row gap wrap' }, h('a', { class: 'btn', href: '#/list/' + l.id }, 'Open'), h('a', { class: 'btn primary', href: '#/quiz?list=' + l.id }, [icon('quiz'), 'Practice']),
        moreMenu([['Share link', 'share', () => shareListLink(l.id)], ['انشر لأصحابك', 'users', () => publishListById(l.id)], ['Rename', 'edit', async () => { const n = await promptDialog('Rename list', 'List name', l.name); if (n) { await renameList(l.id, n); draw(); } }],
          ['Delete', 'trash', async () => { if (await confirmDialog('Delete list?', `Delete “${l.name}”? The words stay cached, but leave this list.`, 'Delete', true)) { await deleteList(l.id); draw(); } }, true]]))));
  }
  draw();
}

export async function renderDetail(host, { arg }) {
  const lists = await getLists(); const l = lists.find((x) => x.id === arg);
  if (!l) { host.append(notice('List not found.', 'error'), h('a', { class: 'btn', href: '#/lists' }, 'Back to My Lists')); return; }
  const body = h('div', {}); const head = h('div', {}); const listenHost = h('div', {});
  const input = h('input', { class: 'input', placeholder: 'Add words…', 'aria-label': 'Add words to this list' });
  host.append(h('a', { href: '#/lists', class: 'muted' }, '‹ My Lists'), head, listenHost,
    h('form', { class: 'row gap bar', onsubmit: async (e) => {
      e.preventDefault(); const terms = parseTerms(input.value); if (!terms.length) return; input.value = '';
      await addTermsToList(l.id, terms); toast(`Added ${terms.length} word(s).`, 'success'); draw();
      if (isOnline()) for (const t of terms) { try { await lookupWord(t); } catch { /* shown as not downloaded */ } } draw();
    } }, input, h('button', { class: 'btn primary', type: 'submit' }, 'Add')), body);
  async function draw() {
    const cur = (await getLists()).find((x) => x.id === l.id); if (!cur) return; clear(body); clear(head);
    const moveWord = async (t) => {
      const others = (await getLists()).filter((x) => x.id !== cur.id);
      if (!others.length) { toast('There is no other list to move it to yet.', 'info'); return; }
      const box = h('div', { class: 'list-picker' });
      let mm;
      for (const ol of others) box.append(h('button', { class: 'btn wide', onclick: async () => { mm.close(); await addTermsToList(ol.id, [t]); await removeTermFromList(cur.id, t); toast(`Moved “${t}” to “${ol.name}”.`, 'success'); draw(); } }, [h('span', { dir: 'auto' }, ol.name), h('span', { class: 'muted', dir: 'ltr' }, ` ${ol.terms.length} words`)]));
      mm = openModal({ title: `Move “${t}” to…`, body: box, actions: [h('button', { class: 'btn', onclick: () => mm.close() }, 'Cancel')] });
    };
    const states = await Promise.all(cur.terms.map(getState)); const dueN = states.filter((x) => isDueState(x)).length, newN = states.filter((x) => isNewState(x)).length; const learned = states.filter((s) => s?.status === 'learned').length;
    head.append(h('h1', {}, cur.name), h('p', { class: 'muted' }, `${cur.terms.length} words · ${cur.terms.length - learned} Learning · ${learned} Learned`), h('p', { class: 'due-line' + (dueN ? ' has-due' : '') }, `${dueN} due today · ${newN} new`),
      h('div', { class: 'row gap wrap' }, h('a', { class: 'btn primary', href: '#/quiz?list=' + cur.id }, [icon('quiz'), 'Practice']),
        h('button', { class: 'btn', onclick: () => { if (!cur.terms.length) return toast('This list is empty.', 'error'); listenHost.replaceChildren(listenMode(cur.terms, (t) => getWord(t), 'us')); } }, [icon('volume'), 'Listen mode']),
        moreMenu([['Share link', 'share', () => shareListLink(cur.id)], ['انشر لأصحابك', 'users', () => publishListById(cur.id)], ['Export to Anki', 'download', () => exportAnki([cur.id])], ['Rename', 'edit', async () => { const n = await promptDialog('Rename list', 'List name', cur.name); if (n) { await renameList(cur.id, n); draw(); } }],
          ['Delete list', 'trash', async () => { if (await confirmDialog('Delete list?', `Delete “${cur.name}”? The words stay cached, but leave this list.`, 'Delete', true)) { await deleteList(cur.id); location.hash = '#/lists'; } }, true]])));
    if (!cur.terms.length) body.append(h('div', { class: 'card empty' }, 'This list is empty. Add words above or from a search result.'));
    for (const [i, t] of cur.terms.entries()) {
      const w = await getWord(t); const st = states[i]; const isLearned = st?.status === 'learned';
      const ownSentence = (await getContexts(t))[0]?.s;
      const dictExample = w?.meanings?.flatMap((m) => m.examples || []).find((x) => x.en)?.en;
      const exLine = ownSentence || dictExample;
      body.append(h('div', { class: 'card word-row' },
        h('div', { class: 'grow' }, h('a', { class: 'word-link', href: '#/word/' + encodeURIComponent(t) }, t), w?.meanings?.[0]?.short_ar ? h('span', {}, ' · ', ar(w.meanings[0].short_ar)) : null,
          !w ? h('div', { class: 'muted small' }, 'Not downloaded yet. It will load when you are online.') : h('div', { class: 'muted small' }, w.meanings[0]?.def_en.slice(0, 80)), h('div', { class: 'muted small due-txt' }, fmtDue(st)), exLine ? h('div', { class: 'ex-line', dir: 'ltr', lang: 'en' }, exLine) : null),
        h('div', { class: 'row gap wrap' }, h('button', { class: 'icon-btn', 'aria-label': 'Listen to ' + t, onclick: () => speak(t, 'us', w?.audio || {}) }, icon('volume')),
          h('button', { class: 'icon-btn', 'aria-label': 'Move ' + t + ' to another list', title: 'Move to another list', onclick: () => moveWord(t) }, icon('list')),
          h('button', { class: 'btn pill status ' + (isLearned ? 'learned' : 'learning'), 'aria-label': `Status of ${t}: ${isLearned ? 'Learned' : 'Learning'}. Tap to change`, onclick: async () => { await setStatus(t, isLearned ? 'learning' : 'learned'); draw(); } }, isLearned ? [dot('learned'), 'Learned'] : [dot('learning'), 'Learning']),
          h('button', { class: 'icon-btn', 'aria-label': 'Remove ' + t + ' from list', onclick: async () => { if (await confirmDialog('Remove word?', `Remove “${t}” from this list?`, 'Remove', true)) { await removeTermFromList(cur.id, t); draw(); } } }, icon('x')))));
    }
  }
  draw();
}

export async function exportAnki(ids) {
  try {
    const { text, count, skipped } = await buildAnkiDeck(ids);
    if (!count) { toast(skipped ? 'Nothing to export: all words are Learned.' : 'No words to export yet.', 'info'); return; }
    downloadText(`anki-words-${todayKey()}.txt`, text, 'text/plain');
    toast(`Anki file downloaded: ${count} word${count === 1 ? '' : 's'}` + (skipped ? ` (${skipped} learned skipped).` : '.'), 'success', 5000);
  } catch (e) { toast('Could not create the Anki file: ' + (e.message || e), 'error'); }
}

// A small "..." menu that closes itself after a choice or an outside tap.
function moreMenu(items) {
  const d = h('details', { class: 'more-menu' }, h('summary', { class: 'btn', 'aria-label': 'More actions' }, icon('more')),
    h('div', { class: 'menu' }, items.map(([label, ic, fn, danger]) => h('button', { type: 'button', class: danger ? 'danger' : '', onclick: async () => { d.open = false; await fn(); } }, [icon(ic), label]))));
  document.addEventListener('pointerdown', (e) => { if (d.open && !d.contains(e.target)) d.open = false; });
  return d;
}
