import { icon } from '../../components/icons.js';
import { h, clear, notice, spinner } from '../dom.js';
import { getLists, termsOfLists, getAllStates, dueQueue, dueCounts, mistakeTerms } from '../store.js';
import { buildQuestions, QUIZ_KINDS, KIND_LABELS, termsWithoutMeaning, withFirst } from '../quizEngine.js';
import { runSession } from '../../components/quizRunner.js';
import { speechSupported } from '../../services/speechService.js';
import { arNum } from '../utils.js';
import { t as tr, num } from '../i18n.js';

export async function render(host, { params } = {}) {
  params = params || {};
  const lists = await getLists();
  const area = h('div', {});
  const source = h('select', { class: 'input', 'aria-label': tr('qz.1') },
    h('option', { value: 'due' }, tr('qz.2')), h('option', { value: 'lists' }, tr('qz.3')), h('option', { value: 'all' }, tr('qz.4')), h('option', { value: 'learning' }, tr('qz.5')), h('option', { value: 'learned' }, tr('qz.6')),
    lists.map((l) => h('option', { value: 'list:' + l.id }, tr('qz.list_opt', { name: l.name, n: (l.terms || []).length }))));
  const count = h('select', { class: 'input', 'aria-label': tr('qz.7') }, [5, 10, 15, 20, 30].map((n) => h('option', { value: n, selected: n === 10 }, tr('qz.count_n', { n }))));
  const kindBoxes = QUIZ_KINDS.map((k) => h('label', { class: 'check-inline' }, h('input', { type: 'checkbox', checked: true, value: k }), KIND_LABELS[k]));
  const listChecks = h('div', { class: 'checks', hidden: true }, h('p', { class: 'muted small' }, tr('qz.9')), lists.map((l) => h('label', { class: 'check-inline' }, h('input', { type: 'checkbox', value: l.id }), h('span', { class: 'dueLbl', 'data-id': l.id }, `${l.name} (${(l.terms || []).length})`))));
  source.addEventListener('change', () => (listChecks.hidden = !['lists', 'due'].includes(source.value)));
  (async () => { for (const l of lists) { const c = await dueCounts([l.id]); const e = listChecks.querySelector(`.dueLbl[data-id="${l.id}"]`); if (e) e.textContent = tr('qz.list_due', { name: l.name, n: (l.terms || []).length, due: num(c.due), fresh: num(c.fresh) }); } })();
  const chosenLists = () => [...listChecks.querySelectorAll('input:checked')].map((i) => i.value);
  async function termsFor(v, cap = +count.value) {
    if (v === 'due') return (await dueQueue(chosenLists(), cap)).queue;
    if (v === 'lists') return termsOfLists(chosenLists().length ? chosenLists() : null);
    if (v === 'all') return termsOfLists(null);
    if (v.startsWith('list:')) return termsOfLists([v.slice(5)]);
    const states = await getAllStates(); const inLists = new Set(await termsOfLists(null));
    return states.filter((s) => inLists.has(s.term) && s.status === v).map((s) => s.term);
  }
  async function start(terms, opts = {}) {
    clear(area); area.append(spinner(tr('qz.10')));
    const kinds = opts.kinds || kindBoxes.map((l) => l.querySelector('input')).filter((i) => i.checked).map((i) => i.value);
    // الكلمة اللي لسه من غير معنى عربي بتتخطى، والتمرين بيكمّل بالباقي — كلمة وحشة واحدة ما تقفلش الجلسة.
    // (لو كل الطابور من غير معاني، ساعتها بس بتظهر شاشة «محتاجة معنى».)
    const clean = (terms || []).filter((t) => /[A-Za-z\u0600-\u06FF]/.test(String(t || '')));
    const noDef = clean.length ? await termsWithoutMeaning(clean).catch(() => []) : [];
    const noDefSet = new Set(noDef);
    const usable = clean.filter((t) => !noDefSet.has(t));
    const forSession = usable.length ? usable : clean;
    // الكلمات اللي اتخطت بتتحاول تجيب معناها في الخلفية بدل ما تفضل معلّقة للأبد.
    if (noDef.length && usable.length) { import('../services/autoMeaning.js').then((m) => m.sweepMissingMeanings(noDef)).catch(() => {}); }
    const qs = await buildQuestions({ terms: forSession, count: +count.value, kinds: kinds.length ? kinds : QUIZ_KINDS, hasAudio: speechSupported(), firstTerms: opts.firstTerms || [] });
    clear(area);
    if (!qs.length) {
      // مش طريق مسدود: رسالة + زرار يفتح الكلمة عشان المستخدم يضيف معناها + إعادة محاولة.
      const stuck = noDef.length ? noDef : forSession;
      const row = h('div', { class: 'row gap wrap' });
      if (stuck.length) row.append(h('a', { class: 'btn primary', href: '#/word/' + encodeURIComponent(stuck[0]) }, tr('qz.open_word')));
      row.append(h('button', { class: 'btn', onclick: () => location.reload() }, tr('qz.12')));
      area.append(notice(noDef.length ? tr('qz.nodef') : tr('qz.11'), 'warn'), row);
      return;
    }
    const sub = h('div', {}); area.append(sub);
    runSession(sub, qs, { kind: 'quiz', title: forSession.length === 1 ? forSession[0] : tr('qz.13'), listIds: [], onExit: () => { location.hash = '#/progress'; } });
  }
  host.append(h('h1', {}, [icon('quiz'), tr('qz.13')]), area);
  if (params.term) { { const h1 = host.querySelector('h1'); clear(h1); h1.append(icon('quiz'), tr('qz.exam_of', { term: params.term })); } return start([params.term]); }
  source.value = 'due'; listChecks.hidden = false;
  if (params.list) { source.value = 'list:' + params.list; listChecks.hidden = true; }
  area.append(h('div', { class: 'card' }, h('label', {}, tr('qz.15'), source), listChecks, h('label', {}, tr('qz.16'), count),
    h('details', {}, h('summary', {}, tr('qz.17')), h('div', { class: 'checks' }, kindBoxes)),
    h('button', { class: 'btn primary wide big', onclick: async () => {
      const chosen = await termsFor(source.value);
      // كلمات صندوق الأخطاء لازم تدخل الجلسة حتى لو المصدر رجّع كلمات أقل من عدد الأسئلة.
      const universe = new Set(await termsFor(source.value, 500));
      const mis = (await mistakeTerms()).filter((t) => universe.has(t)).slice(0, 5);
      const terms = withFirst(chosen, mis);
      if (!chosen.length) { clear(area.querySelector('.err') || area.appendChild(h('div', { class: 'err' }))); area.querySelector('.err').append(notice(tr('qz.18'), 'warn')); return; }
      start(terms, { firstTerms: mis });
    } }, tr('qz.19')), h('div', { class: 'err' })));
  if (params.list) setTimeout(() => area.querySelector('button.primary')?.click(), 0);
}
