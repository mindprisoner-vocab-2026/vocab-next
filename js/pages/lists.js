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
import { parseTerms, normalizeTerm, downloadText, todayKey, clip, arNum, arWords } from '../utils.js';
import { speak } from '../../services/speechService.js';
import { onLongPress } from '../../components/longPress.js';
import { isOnline } from '../../services/network.js';
import { listenMode } from '../../components/practice.js';
import { buildAnkiDeck } from '../../services/features.js';
import { shareListLink } from './importlist.js';
import { publishListById } from './community.js';

const pl = (n, w = 'كلمة') => arWords(n);
const pctOf = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const ring = (pct, small = false) => h('div', { class: 'lc-ring' + (small ? ' small' : ''), style: `--pct:${pct}` }, h('span', {}, arNum(pct) + '٪'));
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
  const filter = h('input', { class: 'input search-inline', type: 'search', placeholder: 'دوّر في قوايمك…', 'aria-label': 'دوّر في قوايمك' });
  filter.addEventListener('input', () => paint());
  host.append(head, tools, grid);

  let rows = [];
  async function draw() {
    const counts = await getCounts();
    rows = counts.perList;
    clear(head);
    head.append(
      h('div', { class: 'grow' },
        h('h1', {}, [icon('star'), 'قوايمي']),
        h('p', { class: 'muted' }, rows.length ? `${rows.length === 1 ? 'قايمة واحدة' : arNum(rows.length) + ' قوايم'} · ${pl(counts.learning + counts.learned)} · ${arNum(counts.learned)} متعلمة` : 'كلماتك مقسمة بالطريقة اللي تحبها.')),
      h('button', { class: 'btn primary', onclick: newList }, [icon('plus'), 'قايمة جديدة']));
    clear(tools);
    tools.append(filter,
      h('button', { class: 'btn small', onclick: async () => { await sortListsByName(); await draw(); toast('اتظبطت أبجدياً.', 'success'); } }, [icon('sort'), 'ترتيب أ-ي']),
      h('a', { class: 'btn small', href: '#/dictionary' }, [icon('book'), 'قاموسي']),
      h('button', { class: 'btn small', onclick: () => exportAnki(null) }, [icon('download'), 'ملف Anki']));
    paint();
  }
  function paint() {
    clear(grid);
    const q = filter.value.trim().toLowerCase();
    const shown = q ? rows.filter((l) => l.name.toLowerCase().includes(q)) : rows;
    if (!rows.length) {
      grid.append(emptyState('star', 'لسه مفيش قوايم', 'القايمة هي بيت الكلمات. اعمل واحدة لكتاب، فيلم، أو أي حاجة بتقراها.',
        h('button', { class: 'btn primary', onclick: newList }, [icon('plus'), 'اعمل أول قايمة'])));
      return;
    }
    if (!shown.length) { grid.append(emptyState('search', 'مفيش نتايج', 'مفيش قايمة بالاسم ده.')); return; }
    for (const l of shown) grid.append(card(l));
  }
  function card(l) {
    const pct = pctOf(l.learned, l.count);
    const i = rows.findIndex((x) => x.id === l.id);
    return h('article', { class: 'card list-card2' },
      h('div', { class: 'lc-head' },
        h('div', { class: 'grow' }, h('h3', { class: 'lc-name' }, h('a', { href: '#/list/' + l.id }, l.name)),
          h('p', { class: 'muted small' }, `${pl(l.count)} · ${arNum(l.learned)} متعلمة`)),
        ring(pct)),
      h('div', { class: 'progress-bar' }, h('div', { style: `width:${pct}%` })),
      h('div', { class: 'row gap wrap lc-chips' },
        l.due ? h('span', { class: 'chip due' }, arNum(l.due) + ' مستحقة') : null,
        l.fresh ? h('span', { class: 'chip new' }, arNum(l.fresh) + ' جديدة') : null,
        h('span', { class: 'chip' }, arNum(l.learning) + ' بتتعلم')),
      h('div', { class: 'row gap wrap lc-actions' },
        h('a', { class: 'btn primary small', href: '#/list/' + l.id }, [icon('list'), 'افتح']),
        h('a', { class: 'btn small', href: '#/quiz?list=' + l.id }, [icon('quiz'), 'تمرين']),
        h('button', { class: 'icon-btn small', title: 'غيّر الاسم', 'aria-label': 'غيّر اسم ' + l.name, onclick: () => rename(l) }, icon('edit')),
        h('button', { class: 'icon-btn small', title: 'طلّع', 'aria-label': 'طلّع ' + l.name + ' فوق', disabled: i <= 0, onclick: async () => { if (await moveList(l.id, -1)) draw(); } }, icon('up')),
        h('button', { class: 'icon-btn small', title: 'نزّل', 'aria-label': 'نزّل ' + l.name + ' تحت', disabled: i < 0 || i >= rows.length - 1, onclick: async () => { if (await moveList(l.id, 1)) draw(); } }, icon('down')),
        moreMenu([
          ['لينك المشاركة', 'share', () => shareListLink(l.id)],
          ['انشر للأصحاب', 'users', () => publishListById(l.id)],
          ['انسخ القايمة', 'copy', async () => { await duplicateList(l.id); await draw(); toast('القايمة اتنسخت.', 'success'); }],
          ['امسح القايمة', 'trash', async () => { if (await confirmDialog('تمسح القايمة؟', `تمسح «${l.name}»؟ الكلمات هتفضل في قاموسك بس هتطلع من القايمة دي.`, 'امسح', true)) { await deleteList(l.id); await draw(); } }, true],
        ])));
  }
  async function rename(l) { const n = await promptDialog('غيّر اسم القايمة', 'اسم القايمة', l.name); if (n) { await renameList(l.id, n); await draw(); } }
  async function newList() { const name = await promptDialog('قايمة جديدة', 'اسم القايمة'); if (!name) return; const l = await createList(name); location.hash = '#/list/' + l.id; }
  await draw();
}

/* ============================ one list: the editor ============================ */
export async function renderDetail(host, { arg }) {
  const first = await getList(arg);
  if (!first) { host.append(notice('القايمة مش موجودة.', 'error'), h('a', { class: 'btn', href: '#/lists' }, 'رجوع لقوايمي')); return; }
  const head = h('header', {});
  const addCard = h('section', { class: 'card add-card' });
  const toolbar = h('div', { class: 'list-toolbar' });
  const listenHost = h('div', {});
  const rowsHost = h('div', { class: 'wed-list' });
  const bulk = h('div', { class: 'bulk-bar', hidden: true });
  const filterInput = h('input', { class: 'input search-inline', type: 'search', placeholder: 'دوّر على كلمة في القايمة…', 'aria-label': 'دوّر على كلمة في القايمة' });
  host.append(h('a', { href: '#/lists', class: 'back-link' }, [icon('chevron'), 'قوايمي']), head, addCard, toolbar, listenHost, rowsHost, bulk);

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
            h('button', { class: 'icon-btn small', title: 'غيّر الاسم', 'aria-label': 'غيّر اسم القايمة دي', onclick: rename }, icon('edit'))),
          h('p', { class: 'muted small' }, `${pl(cur.terms.length)} · ${arNum(learned)} متعلمة · ${arNum(dueN)} مستحقة · ${arNum(newN)} جديدة`)),
        ring(pct, true)),
      h('div', { class: 'progress-bar' }, h('div', { style: `width:${pct}%` })),
      h('div', { class: 'row gap wrap head-actions' },
        h('a', { class: 'btn primary', href: '#/quiz?list=' + cur.id }, [icon('play'), 'تمرين']),
        h('button', { class: 'btn', onclick: () => { if (!cur.terms.length) return toast('القايمة دي فاضية.', 'error'); listenHost.replaceChildren(listenMode(cur.terms, (t) => words.get(t), 'us')); } }, [icon('volume'), 'وضع السماع']),
        moreMenu([
          ['لينك المشاركة', 'share', () => shareListLink(cur.id)],
          ['انشر للأصحاب', 'users', () => publishListById(cur.id)],
          ['تصدير لـ Anki', 'download', () => exportAnki([cur.id])],
          ['انسخ القايمة', 'copy', async () => { await duplicateList(cur.id); await draw(); toast('القايمة اتنسخت.', 'success'); }],
          ['امسح القايمة', 'trash', async () => { if (await confirmDialog('تمسح القايمة؟', `تمسح «${cur.name}»؟ الكلمات هتفضل في قاموسك بس هتطلع من القايمة دي.`, 'امسح', true)) { await deleteList(cur.id); location.hash = '#/lists'; } }, true],
        ]))));

    // add words
    clear(addCard);
    const input = h('input', { class: 'input', placeholder: 'اكتب كلمة أو عبارة…', 'aria-label': 'ضيف كلمات للقايمة دي', autocomplete: 'off', autocapitalize: 'none' });
    addCard.append(
      h('div', { class: 'row between gap' }, h('h2', {}, [icon('plus'), 'ضيف كلمات']), h('span', { class: 'muted small' }, 'فاصلة أو سطر جديد لو أكتر من كلمة')),
      h('form', { class: 'add-form', onsubmit: async (e) => { e.preventDefault(); const terms = parseTerms(input.value); if (!terms.length) return; input.value = ''; await add(terms); } },
        input, h('button', { class: 'btn primary', type: 'submit' }, 'ضيف')),
      h('div', { class: 'row gap wrap add-tools' },
        h('button', { class: 'btn small', onclick: bulkAdd }, [icon('layers'), 'ضيف مجموعة']),
        h('button', { class: 'btn small' + (selecting ? ' primary' : ''), onclick: toggleSelect }, [icon('check'), selecting ? 'خلصت الاختيار' : 'اختار كلمات']),
        sortSelect()));

    // filter row
    clear(toolbar);
    if (cur.terms.length > 6) toolbar.append(filterInput);

    paintRows(data);
    updateBulk();

    async function add(terms) {
      const added = await addTermsToList(arg, terms);
      const dup = terms.length - added;
      toast(added ? `اتضاف ${pl(added)}` + (dup > 0 ? ` · ${arNum(dup)} كانوا موجودين` : '') : 'الكلمات دي موجودة في القايمة أصلاً.', added ? 'success' : 'info');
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
        rowsHost.append(emptyState('list', 'القايمة دي فاضية', 'ضيف كلمة من فوق، أو الصق نص كامل في «نص» واحفظ اللي يعجبك منه.',
          h('a', { class: 'btn primary', href: '#/scan' }, [icon('doc'), 'افتح نص'])));
        return;
      }
      const visible = cur.terms.filter((t) => !filter || t.includes(filter));
      if (!visible.length) { rowsHost.append(emptyState('search', 'مفيش كلمة بالشكل ده', `Nothing in this list contains “${filter}”.`)); return; }
      for (const t of visible) rowsHost.append(wordRow(t, d));
    }
    function wordRow(t, d) {
      const { cur, words, states, notes, ctxs } = d;
      const w = words.get(t); const st = states.get(t); const isLearned = st?.status === 'learned';
      const idx = cur.terms.indexOf(t);
      const own = (ctxs.get(t) || [])[0]?.s;
      const dictEx = w?.meanings?.flatMap((m) => m.examples || []).find((x) => x.en)?.en;
      const exLine = own || dictEx;
      return rowLP(h('article', { class: 'card wed-row' + (selecting ? ' selecting' : ''), dataset: { term: t } },
        selecting ? h('input', { type: 'checkbox', class: 'sel-box', checked: sel.has(t), 'aria-label': 'اختار ' + t, onchange: (e) => { if (e.target.checked) sel.add(t); else sel.delete(t); updateBulk(); } }) : null,
        h('div', { class: 'wed-main' },
          h('div', { class: 'wed-title' },
            h('a', { class: 'word-link', href: '#/word/' + encodeURIComponent(t) }, t),
            w?.meanings?.[0]?.short_ar ? h('span', { class: 'wed-ar' }, ar(w.meanings[0].short_ar)) : null,
            h('span', { class: 'pill ' + (isLearned ? 'learned' : 'learning') }, isLearned ? 'متعلمة' : 'بتتعلم')),
          !w ? h('p', { class: 'muted small' }, 'لسه مش محمّلة. بتتحمل لما تكون متصل.') : h('p', { class: 'muted small wed-def' }, clip(w.meanings[0]?.def_en, 90)),
          h('p', { class: 'muted small due-txt' }, fmtDue(st)),
          exLine ? h('p', { class: 'ex-line', dir: 'ltr', lang: 'en' }, exLine) : null,
          notes.get(t) ? h('p', { class: 'wed-note' }, [icon('note'), ' ', notes.get(t)]) : null),
        h('div', { class: 'wed-actions' },
          h('button', { class: 'icon-btn small', title: 'اسمع', 'aria-label': 'اسمع ' + t, onclick: () => speak(t, 'us', w?.audio || {}) }, icon('volume')),
          h('button', { class: 'icon-btn small', title: 'عدّل الكلمة', 'aria-label': 'عدّل ' + t, onclick: () => editWord(t, d) }, icon('edit')),
          h('button', { class: 'icon-btn small', title: 'انقل لقايمة تانية', 'aria-label': 'انقل ' + t + ' لقايمة تانية', onclick: () => move([t]) }, icon('move')),
          h('button', { class: 'icon-btn small', title: 'طلّع', 'aria-label': 'طلّع ' + t + ' فوق', disabled: idx <= 0, onclick: async () => { if (await moveTerm(arg, t, -1)) draw(); } }, icon('up')),
          h('button', { class: 'icon-btn small', title: 'نزّل', 'aria-label': 'نزّل ' + t + ' تحت', disabled: idx < 0 || idx >= cur.terms.length - 1, onclick: async () => { if (await moveTerm(arg, t, 1)) draw(); } }, icon('down')),
          h('button', { class: 'icon-btn small danger', title: 'شيل من القايمة', 'aria-label': 'شيل ' + t + ' من القايمة', onclick: () => remove([t]) }, icon('x')))), t);
    }
    function updateBulk() {
      bulk.hidden = !selecting || sel.size === 0;
      if (bulk.hidden) return;
      clear(bulk);
      bulk.append(
        h('span', { class: 'bulk-count' }, `${sel.size} مختارة`),
        h('button', { class: 'btn small', onclick: async () => { const all = (await getList(arg)).terms; all.forEach((t) => sel.add(t)); paintRows(data); updateBulk(); } }, 'All'),
        h('button', { class: 'btn small', onclick: () => move([...sel]) }, [icon('move'), 'انقل']),
        h('button', { class: 'btn small', onclick: () => markAll('learned') }, [icon('check'), 'متعلمة']),
        h('button', { class: 'btn small', onclick: () => markAll('learning') }, [icon('refresh'), 'بتتعلم']),
        h('button', { class: 'btn small danger-outline', onclick: () => remove([...sel]) }, [icon('trash'), 'امسح']),
        h('button', { class: 'icon-btn small', 'aria-label': 'شيل الاختيار', onclick: () => { sel.clear(); paintRows(data); updateBulk(); } }, icon('x')));
    }
    async function markAll(status) {
      for (const t of sel) await setStatus(t, status);
      toast(`اتعلّم ${pl(sel.size)} كـ${status === 'learned' ? 'متعلمة' : 'بتتعلم'}.`, 'success'); sel.clear(); await draw();
    }
    function toggleSelect() {
      selecting = !selecting; if (!selecting) sel.clear();
      paintRows(data); updateBulk();
      clear(addCard.querySelector('.add-tools'));
      addCard.querySelector('.add-tools')?.append(
        h('button', { class: 'btn small', onclick: bulkAdd }, [icon('layers'), 'ضيف مجموعة']),
        h('button', { class: 'btn small' + (selecting ? ' primary' : ''), onclick: toggleSelect }, [icon('check'), selecting ? 'خلصت الاختيار' : 'اختار كلمات']),
        sortSelect());
    }
    function sortSelect() {
      return h('select', { class: 'input inline-select', 'aria-label': 'رتّب كلمات القايمة', onchange: async (e) => { const v = e.target.value; e.target.value = ''; if (!v) return; await sortListTerms(arg, v); await draw(); toast('الكلمات اترتبت.', 'success'); } },
        h('option', { value: '' }, 'رتّب الكلمات…'),
        h('option', { value: 'az' }, 'أ → ي'),
        h('option', { value: 'za' }, 'ي → أ'),
        h('option', { value: 'status' }, 'الجديد الأول'));
    }
    async function rename() { const n = await promptDialog('غيّر اسم القايمة', 'اسم القايمة', first.name); if (n) { await renameList(arg, n); await draw(); } }
    function rowLP(row, t) { onLongPress(row, () => { if (!selecting) remove([t]); }); return row; }
    async function remove(terms) {
      const ok = await confirmDialog(terms.length > 1 ? `تشيل ${pl(terms.length)}؟` : 'تشيل الكلمة؟',
        terms.length > 1 ? `${pl(terms.length)} هيتشالوا من القايمة دي. هيفضلوا في قاموسك.` : `هتشيل «${terms[0]}» من القايمة دي. هتفضل في قاموسك.`, 'شيل', true);
      if (!ok) return;
      await removeTermsFromList(arg, terms); sel.clear(); toast(`اتشال ${pl(terms.length)}.`, 'success'); await draw();
    }
    async function move(terms) {
      const others = (await getLists()).filter((x) => x.id !== arg);
      if (!others.length) { toast('مفيش قايمة تانية لسه. اعمل واحدة الأول.', 'info'); return; }
      let m;
      const picker = h('div', { class: 'list-picker' }, others.map((ol) => h('button', {
        class: 'btn wide between', onclick: async () => { m.close(); await moveTermsToList(arg, ol.id, terms); sel.clear(); toast(`اتنقل ${pl(terms.length)} لـ«${ol.name}».`, 'success'); await draw(); }
      }, h('span', { dir: 'auto' }, ol.name), h('span', { class: 'muted small' }, pl(ol.terms.length)))));
      m = openModal({ title: `Move ${pl(terms.length)} to…`, body: picker, actions: [h('button', { class: 'btn', onclick: () => m.close() }, 'إلغاء')] });
    }
    function editWord(t, d) {
      const w = d.words.get(t); const st = d.states.get(t);
      const nameIn = h('input', { class: 'input', value: t, 'aria-label': 'الكلمة', autocomplete: 'off', autocapitalize: 'none' });
      const noteIn = h('textarea', { class: 'input', rows: 3, placeholder: 'ملاحظتك: حيلة، ترجمة، أو مكان ما شفتها فيه…', 'aria-label': 'ملاحظتك' });
      noteIn.value = d.notes.get(t) || '';
      let status = st?.status === 'learned' ? 'learned' : 'learning';
      const seg = h('div', { class: 'ap-seg' }, ['learning', 'learned'].map((v) => h('button', {
        type: 'button', class: 'ap-opt', 'aria-pressed': status === v,
        onclick: (e) => { status = v; [...seg.children].forEach((b) => b.setAttribute('aria-pressed', b === e.currentTarget)); }
      }, v === 'learned' ? 'متعلمة' : 'بتتعلم')));
      const body = h('div', { class: 'edit-word' },
        h('p', { class: 'muted small' }, w?.meanings?.[0]?.def_en || 'الكلمة دي لسه مش محمّلة.'),
        h('label', {}, 'كلمة', nameIn),
        h('label', {}, 'ملاحظة', noteIn),
        h('label', {}, 'الحالة', seg),
        h('button', { class: 'btn small', type: 'button', onclick: () => speak(nameIn.value || t, 'us', w?.audio || {}) }, [icon('volume'), 'اسمع']));
      const m = openModal({
        title: 'عدّل الكلمة', body,
        actions: [
          h('button', { class: 'btn danger-outline', onclick: async () => { m.close(); await remove([t]); } }, 'شيل'),
          h('button', { class: 'btn', onclick: () => m.close() }, 'إلغاء'),
          h('button', { class: 'btn primary', onclick: async () => {
            const to = nameIn.value.trim();
            if (!to) { toast('الكلمة مش ممكن تبقى فاضية.', 'error'); return; }
            m.close();
            if (to.toLowerCase() !== t) { const ok = await editTerm(arg, t, to); if (!ok) { toast('مقدرتش أغيّر اسم الكلمة.', 'error'); return; } }
            await saveNote(normalizeTerm(to), noteIn.value);
            if (status !== (st?.status || 'learning')) await setStatus(normalizeTerm(to), status);
            toast('اتحفظ.', 'success'); await draw();
          } }, 'احفظ'),
        ]
      });
    }
    function bulkAdd() {
      const ta = h('textarea', { class: 'input', rows: 8, placeholder: 'Paste or type words here.\nOne per line, or separated by commas.\n\nimprove\nachieve, curious, patience', 'aria-label': 'كلمات ت تضيفها' });
      const count = h('p', { class: 'muted small' }, 'لسه مفيش حاجة.');
      const update = () => { const n = parseTerms(ta.value).length; count.textContent = n ? `${pl(n)} ready to add` : 'لسه مفيش حاجة.'; };
      ta.addEventListener('input', update);
      const paste = h('button', { class: 'btn small', type: 'button', onclick: async () => {
        try { const txt = await navigator.clipboard.readText(); if (txt) { ta.value = (ta.value ? ta.value + '\n' : '') + txt; update(); } }
        catch { toast('The browser did not allow pasting. Long-press the box and paste.', 'info'); }
      } }, [icon('copy'), 'الصق']);
      const m = openModal({
        title: 'ضيف كلمات كتير', body: h('div', {}, ta, h('div', { class: 'row between gap' }, count, paste)),
        actions: [h('button', { class: 'btn', onclick: () => m.close() }, 'إلغاء'),
          h('button', { class: 'btn primary', onclick: async () => { const terms = parseTerms(ta.value); if (!terms.length) { toast('اكتب كلمة واحدة على الأقل.', 'error'); return; } m.close(); await add(terms); } }, 'ضيف الكل')]
      });
    }
  }
  await draw();
}

/* ============================ helpers ============================ */
export async function exportAnki(ids) {
  try {
    const { text, count, skipped } = await buildAnkiDeck(ids);
    if (!count) { toast(skipped ? 'مفيش حاجة تتصدّر: كل الكلمات متعلمة.' : 'مفيش كلمات تتصدّر لسه.', 'info'); return; }
    downloadText(`anki-words-${todayKey()}.txt`, text, 'text/plain');
    toast(`Anki file downloaded: ${pl(count)}` + (skipped ? ` (${skipped} learned skipped).` : '.'), 'success', 5000);
  } catch (e) { toast('مقدرتش أعمل ملف Anki: ' + (e.message || e), 'error'); }
}

// A small "..." menu that closes itself after a choice or an outside tap.
function moreMenu(items) {
  const d = h('details', { class: 'more-menu' }, h('summary', { class: 'btn small', 'aria-label': 'خطوات أكتر', title: 'أكتر' }, icon('more')),
    h('div', { class: 'menu' }, items.map(([label, ic, fn, danger]) => h('button', { type: 'button', class: danger ? 'danger' : '', onclick: async () => { d.open = false; await fn(); } }, [icon(ic), label]))));
  document.addEventListener('pointerdown', (e) => { if (d.open && !d.contains(e.target)) d.open = false; });
  return d;
}
