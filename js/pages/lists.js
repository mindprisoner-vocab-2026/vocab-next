import { icon, dot } from '../../components/icons.js';
import { t as tr } from '../i18n.js';
import { h, ar, clear, notice } from '../dom.js';
import {
  getLists, getList, createList, renameList, deleteList, duplicateList, moveList, sortListsByName,
  addTermsToList, removeTermFromList, removeTermsFromList, moveTerm, moveTermsToList, sortListTerms, editTerm,
  getCounts, setStatus, getAllWords, getAllStates, getNote, saveNote, getContexts, setListFlag,
  isDueState, isNewState, fmtDue, saveWord,
} from '../store.js';
import { dbAll } from '../db.js';
import { lookupWord, fillArabic } from '../../services/dictionaryService.js';
import { canQuiz } from '../quizEngine.js';
import { shownDef } from '../quizSenses.js';
import { getWL } from '../wlang.js';
// كلمة من غير معنى بتفضل ظاهرة في القايمة بعلامة واضحة بدل ما تختفي من التمرين من غير ما المستخدم يعرف ليه.
const needsMeaning = (w) => !canQuiz(w);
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

const pl = (n) => tr('counter.words', { n });
const pctOf = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const ring = (pct, small = false) => h('div', { class: 'lc-ring' + (small ? ' small' : ''), style: `--pct:${pct}` }, h('span', {}, tr('lists.pct', { n: pct })));
function emptyState(iconName, title, text, action, note) {
  return h('div', { class: 'card empty-state' },
    h('div', { class: 'empty-ico' }, icon(iconName)),
    h('h3', {}, title),
    h('p', { class: 'muted' }, text),
    // سطر واحد صغير (بقرار حسام: خفيف ومش منتشر) — بيظهر بس في الشاشة الفاضية لما مفيش ولا قايمة.
    note ? h('p', { class: 'muted small data-note' }, note) : null,
    action || null);
}

/* ============================ list index ============================ */
export async function render(host) {
  const head = h('header', { class: 'page-head' });
  const tools = h('div', { class: 'page-tools' });
  const grid = h('div', { class: 'lists-grid' });
  const filter = h('input', { class: 'input search-inline', type: 'search', placeholder: tr('lists.search_ph'), 'aria-label': tr('lists.search_aria') });
  filter.addEventListener('input', () => paint());
  host.append(head, tools, grid);

  let rows = [];
  async function draw() {
    const counts = await getCounts();
    rows = counts.perList;
    clear(head);
    head.append(
      h('div', { class: 'grow' },
        h('h1', {}, [icon('star'), tr('nav.lists')]),
        h('p', { class: 'muted' }, rows.length ? `${rows.length === 1 ? tr('lists.one_list') : tr('lists.n_lists', { n: rows.length })} · ${pl(counts.learning + counts.learned)} · ${tr('lists.n_learned', { n: counts.learned })}` : tr('lists.sub_empty'))),
      h('button', { class: 'btn primary', onclick: newList }, [icon('plus'), tr('lists.new_list')]));
    clear(tools);
    tools.append(filter,
      h('button', { class: 'btn small', onclick: async () => { await sortListsByName(); await draw(); toast(tr('lists.sorted_toast'), 'success'); } }, [icon('sort'), tr('lists.sort_az')]),
      h('a', { class: 'btn small', href: '#/dictionary' }, [icon('book'), tr('lists.my_dict')]),
      h('button', { class: 'btn small', onclick: () => exportAnki(null) }, [icon('download'), tr('lists.anki_file')]));
    paint();
  }
  function paint() {
    clear(grid);
    const q = filter.value.trim().toLowerCase();
    const shown = q ? rows.filter((l) => l.name.toLowerCase().includes(q)) : rows;
    if (!rows.length) {
      grid.append(emptyState('star', tr('lists.no_lists'), tr('lists.empty_lead'),
        h('button', { class: 'btn primary', onclick: newList }, [icon('plus'), tr('lists.first_list')]),
        tr('lists.data_note')));
      return;
    }
    if (!shown.length) { grid.append(emptyState('search', tr('lists.no_results'), tr('lists.no_list_name'))); return; }
    for (const l of shown) grid.append(card(l));
  }
  function card(l) {
    const pct = pctOf(l.learned, l.count);
    const i = rows.findIndex((x) => x.id === l.id);
    return h('article', { class: 'card list-card2' },
      h('div', { class: 'lc-head' },
        h('div', { class: 'grow' }, h('h3', { class: 'lc-name' }, h('a', { href: '#/list/' + l.id }, l.name)),
          h('p', { class: 'muted small' }, `${pl(l.count)} · ${tr('lists.n_learned', { n: l.learned })}`)),
        ring(pct)),
      h('div', { class: 'progress-bar' }, h('div', { style: `width:${pct}%` })),
      h('div', { class: 'row gap wrap lc-chips' },
        l.due ? h('span', { class: 'chip due' }, tr('lists.chip_due', { n: l.due })) : null,
        l.fresh ? h('span', { class: 'chip new' }, tr('lists.chip_new', { n: l.fresh })) : null,
        h('span', { class: 'chip' }, tr('lists.chip_learning', { n: l.learning }))),
      // صف واحد: افتح (أساسي) + تمرين + قايمة الباقي. إعادة الترتيب وتغيير الاسم مكانهم الطبيعي جوه «⋯».
      h('div', { class: 'row gap wrap lc-actions' },
        h('a', { class: 'btn primary small', href: '#/list/' + l.id }, [icon('list'), tr('common.open')]),
        h('a', { class: 'btn small', href: '#/quiz?list=' + l.id }, [icon('quiz'), tr('nav.practice')]),
        h('a', { class: 'btn small', href: '#/listen?list=' + l.id }, [icon('headphones'), tr('nav.listen')]),
        moreMenu([
          [tr('lists.rename'), 'edit', () => rename(l)],
          [tr('lists.up'), 'up', async () => { if (await moveList(l.id, -1)) draw(); }],
          [tr('lists.down'), 'down', async () => { if (await moveList(l.id, 1)) draw(); }],
          [tr('lists.share_link'), 'share', () => shareListLink(l)],
          [tr('lists.publish'), 'users', () => publishListById(l.id)],
          [tr('lists.copy_list'), 'copy', async () => { await duplicateList(l.id); await draw(); toast(tr('lists.copied'), 'success'); }],
          [tr('lists.delete_list'), 'trash', async () => { if (await confirmDialog(tr('lists.delete_confirm'), tr('lists.delete_list_q', { name: l.name }), tr('home.25'), true)) { await deleteList(l.id); await draw(); } }, true],
        ])));
  }
  async function rename(l) { const n = await promptDialog(tr('lists.rename_list'), tr('lists.list_name'), l.name); if (n) { await renameList(l.id, n); await draw(); } }
  async function newList() { const name = await promptDialog(tr('lists.new_list'), tr('lists.list_name')); if (!name) return; const l = await createList(name); location.hash = '#/list/' + l.id; }
  await draw();
}

/* ============================ one list: the editor ============================ */
export async function renderDetail(host, { arg }) {
  const first = await getList(arg);
  if (!first) { host.append(notice(tr('lists.not_found'), 'error'), h('a', { class: 'btn', href: '#/lists' }, tr('lists.back'))); return; }
  const head = h('header', {});
  const addCard = h('section', { class: 'card add-card' });
  const toolbar = h('div', { class: 'list-toolbar' });
  const listenHost = h('div', {});
  const rowsHost = h('div', { class: 'wed-list' });
  const bulk = h('div', { class: 'bulk-bar', hidden: true });
  const filterInput = h('input', { class: 'input search-inline', type: 'search', placeholder: tr('lists.search_in_list_ph'), 'aria-label': tr('lists.search_in_list_aria') });
  host.append(h('a', { href: '#/lists', class: 'back-link' }, [icon('chevron'), tr('nav.lists')]), head, addCard, toolbar, listenHost, rowsHost, bulk);

  let selecting = false; const sel = new Set(); let filter = '';
  // paintRows معرّفة جوه draw()، فالليسنر اللي هنا مش شايفها (كان بيرمي ReferenceError ويموّت البحث).
  // بنحتفظ بمرجع للرسمة الحالية، وبنحدّثه في أول كل draw.
  let repaint = null;
  filterInput.addEventListener('input', () => { filter = filterInput.value.trim().toLowerCase(); if (repaint) repaint(); });

  async function draw({ headOnly = false } = {}) {
    const cur = await getList(arg);
    if (!cur) { location.hash = '#/lists'; return; }
    const words = new Map((await getAllWords()).map((w) => [w.term, w]));
    const states = new Map((await getAllStates()).map((s) => [s.term, s]));
    const notes = new Map((await dbAll('notes')).map((n) => [n.term, n.text]));
    const ctxs = new Map();
    for (const t of cur.terms) ctxs.set(t, await getContexts(t).catch(() => []));
    const data = { cur, words, states, notes, ctxs };
    repaint = () => paintRows(data);
    const learned = cur.terms.filter((t) => states.get(t)?.status === 'learned').length;
    const dueN = cur.terms.filter((t) => isDueState(states.get(t))).length;
    const newN = cur.terms.filter((t) => isNewState(states.get(t))).length;
    const pct = pctOf(learned, cur.terms.length);

    clear(head);
    head.append(h('section', { class: 'card list-head' },
      h('div', { class: 'row between gap' },
        h('div', { class: 'grow' },
          h('h1', { class: 'list-title' }, h('span', { class: 'list-title-txt' }, cur.name),
            h('button', { class: 'icon-btn small', title: tr('lists.rename'), 'aria-label': tr('lists.rename_this'), onclick: rename }, icon('edit'))),
          h('p', { class: 'muted small' }, `${pl(cur.terms.length)} · ${tr('lists.n_learned', { n: learned })} · ${tr('lists.chip_due', { n: dueN })} · ${tr('lists.chip_new', { n: newN })}`)),
        ring(pct, true)),
      h('div', { class: 'progress-bar' }, h('div', { style: `width:${pct}%` })),
      h('div', { class: 'row gap wrap head-actions' },
        h('a', { class: 'btn primary', href: '#/quiz?list=' + cur.id }, [icon('play'), tr('nav.practice')]),
        h('button', { class: 'btn', onclick: () => { if (!cur.terms.length) return toast(tr('lists.list_empty'), 'error'); const box = listenMode(cur.terms, (t) => words.get(t), 'us'); box.classList.add('docked'); listenHost.replaceChildren(box); } }, [icon('volume'), tr('lists.listen_mode')]),
        moreMenu([
          [tr('lists.share_link'), 'share', () => shareListLink(cur)],
          [tr('lists.publish'), 'users', () => publishListById(cur.id)],
          [tr('lists.export_anki'), 'download', () => exportAnki([cur.id])],
          [tr('lists.copy_list'), 'copy', async () => { await duplicateList(cur.id); await draw(); toast(tr('lists.copied'), 'success'); }],
          [tr('lists.delete_list'), 'trash', async () => { if (await confirmDialog(tr('lists.delete_confirm'), tr('lists.delete_list_q', { name: cur.name }), tr('home.25'), true)) { await deleteList(cur.id); location.hash = '#/lists'; } }, true],
        ]))));

    // add words
    clear(addCard);
    // textarea مش input: المتصفح بيشيل السطر الجديد من input[type=text]، فاللصق كان بيلزق الكلمات
    // في بعضها («zephyr, quokka» + سطر جديد + «narwhal» كانت تطلع «zephyr» و«quokkanarwhal»).
    const input = h('textarea', { class: 'input', rows: '1', placeholder: tr('lists.add_ph'), 'aria-label': tr('lists.add_to_this'), autocomplete: 'off', autocapitalize: 'none', style: 'min-height:46px;resize:vertical' });
    // Enter لوحده لسه بيضيف زي الأول (عشان كتابة كلمة واحدة بسرعة)، وShift+Enter بيسيب سطر جديد.
    const retryHost = h('div', {});
    const addForm = h('form', { class: 'add-form', onsubmit: async (e) => {
      e.preventDefault(); const terms = parseTerms(input.value); if (!terms.length) return;
      clear(retryHost);
      const ok = await add(terms, { onSaved: () => { input.value = ''; } }); // المسح بعد الحفظ بس
      if (!ok) retryHost.append(notice(tr('lists.save_kept'), 'error'), h('button', { class: 'btn small', type: 'button', onclick: async (ev) => { ev.preventDefault(); clear(retryHost); await add(terms, { onSaved: () => { input.value = ''; } }); } }, tr('net.retry')));
    } },
      input, h('button', { class: 'btn primary', type: 'submit' }, tr('home.63')));
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); addForm.requestSubmit(); } });
    addCard.append(
      h('div', { class: 'row between gap' }, h('h2', {}, [icon('plus'), tr('lists.add_words')]), h('span', { class: 'muted small' }, tr('lists.sep_hint'))),
      addForm, retryHost,
      h('div', { class: 'row gap wrap add-tools' },
        h('button', { class: 'btn small', onclick: bulkAdd }, [icon('layers'), tr('lists.add_group')]),
        h('button', { class: 'btn small' + (selecting ? ' primary' : ''), onclick: toggleSelect }, [icon('check'), selecting ? tr('lists.sel_done') : tr('lists.pick_words')]),
        sortSelect()));

    // filter row
    clear(toolbar);
    if (cur.terms.length > 6) toolbar.append(filterInput);

    if (headOnly) { updateBulk(); return; }
    paintRows(data);
    updateBulk();

    // بترجّع true لو الكلمات اتحفظت فعلًا. الفشل بيرجع false وبيسيب النص عند المستخدم —
    // قبل كده الخانة كانت بتتفضّي (والنافذة بتتقفل) قبل ما الحفظ ينجح، فالفشل كان بيضيّع اللصق كله.
    async function add(terms, { onSaved } = {}) {
      let added = 0;
      try { added = await addTermsToList(arg, terms); }
      catch { toast(tr('err.save_failed'), 'error', 6000); return false; }
      // الحفظ خلص: النافذة/الخانة تتقفل هنا، مش بعد البحث في القاموس (اللي ممكن ياخد ثواني لكذا كلمة).
      try { onSaved?.(); } catch { /* الواجهة اترسمت خلاص */ }
      const dup = terms.length - added;
      toast(added ? tr('lists.added_toast', { n: pl(added) }) + (dup > 0 ? ` · ${tr('lists.dups_note', { n: dup })}` : '') : tr('lists.already_in'), added ? 'success' : 'info');
      await draw();
      if (isOnline()) {
        let got = false;
        for (const t of terms) {
          // كلمة في عالم غير الإنجليزي (ألماني مثلًا) ممنوع تتبحث في قاموس إنجليزي: «schule» كانت بترجع
          // «Alternative form of shul» وتتخزن كأنها معناها. البحث التلقائي للإنجليزي بس.
          const wl = getWL(t); if (wl && wl !== 'en') continue;
          try { await lookupWord(t); got = true; } catch { /* offline copy shown later */ }
        }
        if (got) await draw();
      }
      return true;
    }
    function paintRows(d = data) {
      clear(rowsHost);
      const { cur, words, states, notes, ctxs } = d;
      if (!cur.terms.length) {
        rowsHost.append(emptyState('list', tr('lists.empty_title'), tr('lists.empty_hint'),
          h('a', { class: 'btn primary', href: '#/scan' }, [icon('doc'), tr('lists.open_text')])));
        return;
      }
      const visible = cur.terms.filter((t) => !filter || t.includes(filter));
      if (!visible.length) { rowsHost.append(emptyState('search', tr('lists.no_word_shape'), tr('lists.no_word_hint', { f: filter }))); return; }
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
        selecting ? h('input', { type: 'checkbox', class: 'sel-box', checked: sel.has(t), 'aria-label': tr('lists.select_aria', { w: t }), onchange: (e) => { if (e.target.checked) sel.add(t); else sel.delete(t); updateBulk(); } }) : null,
        h('div', { class: 'wed-main' },
          h('div', { class: 'wed-title' },
            // dir=auto: الكارت ممكن يكون جملة إنجليزي (من المصحّح) — من غيرها النقطة بتقفز لأول السطر في واجهة عربي.
            h('a', { class: 'word-link', dir: 'auto', style: 'text-align:start', href: '#/word/' + encodeURIComponent(t) }, t),
            (() => { const sh = w?.meanings?.[0]?.short_ar; if (!sh) return null; const isAr = /[\u0600-\u06FF]/.test(sh); return isAr ? h('span', { class: 'wed-ar' }, ar(sh)) : h('span', { class: 'wed-ar', dir: 'ltr', style: 'text-align:start' }, sh); })(),
            h('button', { type: 'button', class: 'pill pill-btn ' + (isLearned ? 'learned' : 'learning'), 'aria-pressed': String(isLearned), 'aria-label': tr('lists.tap_status_aria', { w: t }), title: tr('lists.tap_status_title'), onclick: async (e) => {
            e.preventDefault(); e.stopPropagation(); const b = e.currentTarget;
            // الحالة بتتقري من الخريطة الحالية مش من وقت رسم الصف: كانت متجمّدة على قيمة الرسم،
            // فالضغطة التانية كانت بتحسب نفس القيمة وتحفظ «متعلمة» تاني، فما كانش فيه طريق للرجوع.
            const nowLearned = states.get(t)?.status === 'learned';
            const next = nowLearned ? 'learning' : 'learned';
            b.disabled = true;
            let saved = null;
            try { saved = await setStatus(t, next); } catch { b.disabled = false; return; }
            if (saved) states.set(t, saved); else states.set(t, { ...(states.get(t) || {}), term: t, status: next });
            const now = next === 'learned';
            b.className = 'pill pill-btn ' + (now ? 'learned' : 'learning'); b.setAttribute('aria-pressed', String(now)); b.textContent = now ? tr('counter.learned') : tr('counter.learning'); b.disabled = false;
            await draw({ headOnly: true }); } }, isLearned ? tr('counter.learned') : tr('counter.learning'))),
          // معنى عربي محفوظ؟ لو لأ، بنقول «لسه مفيش معنى» + «ترجم». ممنوع نعرض تعريف قاموس بلغة تانية
          // مكان الترجمة (كان بيطلع «Alternative form of shul» لكلمة ألمانية).
          (() => {
            const arGloss = String(w?.meanings?.[0]?.short_ar || '').trim();
            if (/[\u0600-\u06FF]/.test(arGloss)) return null;
            if (!w) return h('p', { class: 'muted small wed-def' }, [icon('warn'), ' ', tr('lists.no_meaning_yet')]);
            return h('p', { class: 'muted small wed-def' }, [icon('warn'), ' ', tr('lists.no_meaning_yet'), ' ',
              h('button', { class: 'link-btn', type: 'button', onclick: async (ev) => {
                ev.preventDefault(); ev.stopPropagation();
                const b = ev.currentTarget; b.disabled = true; b.textContent = '…';
                let okAr = false;
                try {
                  await fillArabic(w, { force: true }); await saveWord(w);
                  okAr = /[\u0600-\u06FF]/.test(String((w.meanings || [])[0]?.short_ar || ''));
                } catch { okAr = false; }
                // فشل صامت ممنوع: لو مفيش ترجمة جاية، المستخدم لازم يعرف إنها فشلت مش يستنى.
                if (!okAr) toast(tr('scan.tr_failed'), 'error');
                draw();
              } }, tr('scan.tr_btn'))]);
          })(),
          h('p', { class: 'muted small due-txt' }, fmtDue(st)),
          exLine ? h('p', { class: 'ex-line', dir: 'ltr', lang: 'en' }, exLine) : null,
          notes.get(t) ? h('p', { class: 'wed-note' }, [icon('note'), ' ', notes.get(t)]) : null),
        h('div', { class: 'wed-actions' },
          h('button', { class: 'icon-btn small', title: tr('wc.listen'), 'aria-label': tr('lists.listen_aria', { w: t }), onclick: () => speak(t, 'us', w?.audio || {}) }, icon('volume')),
          h('button', { class: 'icon-btn small', title: tr('lists.edit_word'), 'aria-label': tr('lists.edit_aria', { w: t }), onclick: () => editWord(t, d) }, icon('edit')),
          h('button', { class: 'icon-btn small', title: tr('lists.move_to_list'), 'aria-label': tr('lists.move_aria', { w: t }), onclick: () => move([t]) }, icon('move')),
          h('button', { class: 'icon-btn small', title: tr('lists.up'), 'aria-label': tr('lists.up_aria', { name: t }), disabled: idx <= 0, onclick: async () => { if (await moveTerm(arg, t, -1)) draw(); } }, icon('up')),
          h('button', { class: 'icon-btn small', title: tr('lists.down'), 'aria-label': tr('lists.down_aria', { name: t }), disabled: idx < 0 || idx >= cur.terms.length - 1, onclick: async () => { if (await moveTerm(arg, t, 1)) draw(); } }, icon('down')),
          h('button', { class: 'icon-btn small danger', title: tr('lists.remove_from_list'), 'aria-label': tr('lists.remove_aria', { w: t }), onclick: () => remove([t]) }, icon('x')))), t);
    }
    function updateBulk() {
      bulk.hidden = !selecting || sel.size === 0;
      if (bulk.hidden) return;
      clear(bulk);
      bulk.append(
        h('span', { class: 'bulk-count' }, tr('lists.sel_count', { n: sel.size })),
        h('button', { class: 'btn small', onclick: async () => { const all = (await getList(arg)).terms; all.forEach((t) => sel.add(t)); paintRows(data); updateBulk(); } }, tr('lists.select_all')),
        h('button', { class: 'btn small', onclick: () => move([...sel]) }, [icon('move'), tr('lists.move')]),
        h('button', { class: 'btn small', onclick: () => markAll('learned') }, [icon('check'), tr('counter.learned')]),
        h('button', { class: 'btn small', onclick: () => markAll('learning') }, [icon('refresh'), tr('counter.learning')]),
        h('button', { class: 'btn small danger-outline', onclick: () => remove([...sel]) }, [icon('trash'), tr('home.25')]),
        h('button', { class: 'icon-btn small', 'aria-label': tr('scan.clear_sel_aria'), onclick: () => { sel.clear(); paintRows(data); updateBulk(); } }, icon('x')));
    }
    async function markAll(status) {
      for (const t of sel) await setStatus(t, status);
      toast(tr('lists.marked_toast', { n: pl(sel.size), status: status === 'learned' ? tr('counter.learned') : tr('counter.learning') }), 'success'); sel.clear(); await draw();
    }
    function toggleSelect() {
      selecting = !selecting; if (!selecting) sel.clear();
      paintRows(data); updateBulk();
      clear(addCard.querySelector('.add-tools'));
      addCard.querySelector('.add-tools')?.append(
        h('button', { class: 'btn small', onclick: bulkAdd }, [icon('layers'), tr('lists.add_group')]),
        h('button', { class: 'btn small' + (selecting ? ' primary' : ''), onclick: toggleSelect }, [icon('check'), selecting ? tr('lists.sel_done') : tr('lists.pick_words')]),
        sortSelect());
    }
    function sortSelect() {
      return h('select', { class: 'input inline-select', 'aria-label': tr('lists.sort_words'), onchange: async (e) => { const v = e.target.value; e.target.value = ''; if (!v) return; await sortListTerms(arg, v); await draw(); toast(tr('lists.sorted_words_toast'), 'success'); } },
        h('option', { value: '' }, tr('lists.sorting')),
        h('option', { value: 'az' }, tr('lists.sort_az_short')),
        h('option', { value: 'za' }, tr('lists.sort_za')),
        h('option', { value: 'status' }, tr('lists.sort_new')));
    }
    async function rename() { const n = await promptDialog(tr('lists.rename_list'), tr('lists.list_name'), first.name); if (n) { await renameList(arg, n); await draw(); } }
    function rowLP(row, t) { onLongPress(row, () => { if (!selecting) remove([t]); }); return row; }
    async function remove(terms) {
      const ok = await confirmDialog(terms.length > 1 ? tr('lists.remove_n_q', { n: pl(terms.length) }) : tr('lists.delete_word_confirm'),
        terms.length > 1 ? tr('lists.remove_n_note', { n: pl(terms.length) }) : tr('lists.remove_one_note', { w: terms[0] }), tr('lists.remove'), true);
      if (!ok) return;
      await removeTermsFromList(arg, terms); sel.clear(); toast(tr('lists.removed_toast', { n: pl(terms.length) }), 'success'); await draw();
    }
    async function move(terms) {
      const others = (await getLists()).filter((x) => x.id !== arg);
      if (!others.length) { toast(tr('lists.no_other_list'), 'info'); return; }
      let m;
      const picker = h('div', { class: 'list-picker' }, others.map((ol) => h('button', {
        class: 'btn wide between', onclick: async () => {
          m.close();
          const res = await moveTermsToList(arg, ol.id, terms);
          if (!res || !res.ok) {
            // القايمة اتمسحت من تبويب تاني: الكلمات لسه في مكانها وبنقول للمستخدم بصراحة.
            const msg = res && res.reason === 'missing' ? tr('lists.move_list_gone') : tr('lists.move_failed');
            toast(msg, 'warn'); await draw(); return;
          }
          sel.clear(); toast(tr('lists.moved_toast', { n: pl(res.moved), name: ol.name }), 'success'); await draw();
        }
      }, h('span', { dir: 'auto' }, ol.name), h('span', { class: 'muted small' }, pl(ol.terms.length)))));
      m = openModal({ title: tr('lists.move_title', { n: pl(terms.length) }), body: picker, actions: [h('button', { class: 'btn', onclick: () => m.close() }, tr('common.cancel'))] });
    }
    // «استبدل الملاحظة» أو «سيب القديمة»: بنعرض الملاحظتين جنب بعض قبل أي مسح.
    function noteConflict(term, current, next) {
      return new Promise((resolve) => {
        let done = false; const finish = (v) => { if (!done) { done = true; resolve(v); dlg.close(); } };
        const dlg = openModal({
          title: tr('lists.note_conflict_title'),
          body: h('div', {},
            h('p', { class: 'muted small' }, tr('lists.note_conflict_body', { w: term })),
            h('p', {}, h('b', {}, tr('lists.note_current') + ' '), h('span', { dir: 'auto' }, current)),
            h('p', {}, h('b', {}, tr('lists.note_new') + ' '), h('span', { dir: 'auto' }, next.trim()))),
          onClose: () => { if (!done) { done = true; resolve('keep'); } },
          actions: [
            h('button', { class: 'btn', onclick: () => finish('keep') }, tr('lists.note_keep_old')),
            h('button', { class: 'btn primary', onclick: () => finish('replace') }, tr('lists.note_replace')),
          ],
        });
      });
    }
    function editWord(t, d) {
      const w = d.words.get(t); const st = d.states.get(t);
      const nameIn = h('input', { class: 'input', value: t, 'aria-label': tr('lists.word'), autocomplete: 'off', autocapitalize: 'none' });
      const noteIn = h('textarea', { class: 'input', rows: 3, placeholder: tr('lists.note_ph'), 'aria-label': tr('lists.note') });
      // الملاحظة اللي كانت موجودة وقت الفتح: لو المستخدم ما غيّرهاش ما نكتبهاش تاني.
      // الكتابة بتحصل دايمًا بنفس القيمة، و«حفظ فاضي» معناه حذف: تعديل التهجئة كان بيمسح
      // ملاحظة الكلمة الصح اللي اتنقلت في خطوة الدمج.
      const note0 = d.notes.get(t) || '';
      noteIn.value = note0;
      let status = st?.status === 'learned' ? 'learned' : 'learning';
      const seg = h('div', { class: 'ap-seg' }, ['learning', 'learned'].map((v) => h('button', {
        type: 'button', class: 'ap-opt', 'aria-pressed': status === v,
        onclick: (e) => { status = v; [...seg.children].forEach((b) => b.setAttribute('aria-pressed', b === e.currentTarget)); }
      }, v === 'learned' ? tr('counter.learned') : tr('counter.learning'))));
      const body = h('div', { class: 'edit-word' },
        h('p', { class: 'muted small' }, w?.meanings?.[0]?.def_en || tr('lists.word_not_loaded')),
        h('label', {}, tr('scan.pos_word'), nameIn),
        h('label', {}, tr('lists.note_label'), noteIn),
        h('label', {}, tr('lists.status'), seg),
        h('button', { class: 'btn small', type: 'button', onclick: () => speak(nameIn.value || t, 'us', w?.audio || {}) }, [icon('volume'), tr('wc.listen')]));
      const m = openModal({
        title: tr('lists.edit_word'), body,
        actions: [
          h('button', { class: 'btn danger-outline', onclick: async () => { m.close(); await remove([t]); } }, tr('lists.remove')),
          h('button', { class: 'btn', onclick: () => m.close() }, tr('common.cancel')),
          h('button', { class: 'btn primary', onclick: async () => {
            const to = nameIn.value.trim();
            if (!to) { toast(tr('lists.word_empty'), 'error'); return; }
            const noteDirty = noteIn.value !== note0; // المستخدم لمس خانة الملاحظة؟
            const renamed = to.toLowerCase() !== t;
            m.close();
            if (renamed) { const ok = await editTerm(arg, t, to); if (!ok) { toast(tr('lists.rename_fail'), 'error'); return; } }
            const target = normalizeTerm(to);
            if (noteDirty) {
              // التهجئة الجديدة عندها ملاحظة أصلًا؟ ما نمسحهاش بالغلط: نسأل قبل الاستبدال.
              const existing = renamed ? (await getNote(target)).trim() : '';
              if (existing && existing !== noteIn.value.trim()) {
                if (await noteConflict(target, existing, noteIn.value) === 'replace') await saveNote(target, noteIn.value);
              } else await saveNote(target, noteIn.value);
            }
            if (status !== (st?.status || 'learning')) await setStatus(target, status);
            toast(tr('st.saved'), 'success'); await draw();
          } }, tr('scan.save')),
        ]
      });
    }
    function bulkAdd() {
      const ta = h('textarea', { class: 'input', rows: 8, placeholder: tr('lists.paste_ph'), 'aria-label': tr('lists.words_to_add') });
      const count = h('p', { class: 'muted small' }, tr('lists.nothing_yet'));
      const update = () => { const n = parseTerms(ta.value).length; count.textContent = n ? tr('lists.ready_to_add', { n: pl(n) }) : tr('lists.nothing_yet'); };
      ta.addEventListener('input', update);
      const paste = h('button', { class: 'btn small', type: 'button', onclick: async () => {
        try { const txt = await navigator.clipboard.readText(); if (txt) { ta.value = (ta.value ? ta.value + '\n' : '') + txt; update(); } }
        catch { toast(tr('lists.paste_blocked'), 'info'); }
      } }, [icon('copy'), tr('lists.paste')]);
      const bulkErr = h('div', {});
      const m = openModal({
        title: tr('lists.add_many'), body: h('div', {}, ta, h('div', { class: 'row between gap' }, count, paste), bulkErr),
        actions: [h('button', { class: 'btn', onclick: () => m.close() }, tr('common.cancel')),
          // النافذة بتتقفل بعد نجاح الحفظ بس. لو فشل، النص كله بيفضل زي ما هو ورسالة واضحة بتظهر فوق.
          h('button', { class: 'btn primary', onclick: async () => {
            const terms = parseTerms(ta.value); if (!terms.length) { toast(tr('lists.need_one'), 'error'); return; }
            clear(bulkErr);
            const ok = await add(terms, { onSaved: () => m.close() });
            if (!ok) bulkErr.append(notice(tr('lists.save_kept'), 'error'));
          } }, tr('lists.add_all'))]
      });
    }
  }
  await draw();
}

/* ============================ helpers ============================ */
export async function exportAnki(ids) {
  try {
    const { text, count, skipped } = await buildAnkiDeck(ids);
    if (!count) { toast(skipped ? tr('lists.export_none_all_learned') : tr('lists.export_none'), 'info'); return; }
    downloadText(`anki-words-${todayKey()}.txt`, text, 'text/plain');
    toast(tr('lists.anki_downloaded', { n: pl(count) }) + (skipped ? ' ' + tr('lists.anki_skipped', { n: skipped }) : ''), 'success', 5000);
  } catch (e) { toast(tr('lists.anki_fail', { e: e.message || e }), 'error'); }
}

// A small "..." menu that closes itself after a choice or an outside tap.
function moreMenu(items) {
  const d = h('details', { class: 'more-menu' }, h('summary', { class: 'btn small', 'aria-label': tr('lists.more_steps'), title: tr('lists.more') }, icon('more')),
    h('div', { class: 'menu' }, items.map(([label, ic, fn, danger]) => h('button', { type: 'button', class: danger ? 'danger' : '', onclick: async () => { d.open = false; await fn(); } }, [icon(ic), label]))));
  document.addEventListener('pointerdown', (e) => { if (d.open && !d.contains(e.target)) d.open = false; });
  return d;
}
