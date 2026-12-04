import { icon } from '../../components/icons.js';
import { h, clear, notice, spinner } from '../dom.js';
import { getLists, termsOfLists, getAllStates, dueQueue, dueCounts } from '../store.js';
import { buildQuestions, QUIZ_KINDS, KIND_LABELS } from '../quizEngine.js';
import { runSession } from '../../components/quizRunner.js';
import { speechSupported } from '../../services/speechService.js';
import { arNum } from '../utils.js';

export async function render(host, { params }) {
  const lists = await getLists();
  const area = h('div', {});
  const source = h('select', { class: 'input', 'aria-label': 'مصدر التمرين' },
    h('option', { value: 'due' }, 'المستحق النهاردة (مراجعة متباعدة)'), h('option', { value: 'lists' }, 'اختار قوايم…'), h('option', { value: 'all' }, 'كل كلماتي'), h('option', { value: 'learning' }, 'كل الكلمات اللي بتتعلمها'), h('option', { value: 'learned' }, 'كل الكلمات اللي اتعلمتها'),
    lists.map((l) => h('option', { value: 'list:' + l.id }, `قايمة: ${l.name} (${l.terms.length})`)));
  const count = h('select', { class: 'input', 'aria-label': 'عدد الأسئلة' }, [5, 10, 15, 20, 30].map((n) => h('option', { value: n, selected: n === 10 }, arNum(n) + ' أسئلة')));
  const kindBoxes = QUIZ_KINDS.map((k) => h('label', { class: 'check-inline' }, h('input', { type: 'checkbox', checked: true, value: k }), KIND_LABELS[k]));
  const listChecks = h('div', { class: 'checks', hidden: true }, h('p', { class: 'muted small' }, 'علّم على قايمة أو أكتر. من غير تعليم = كل القوايم.'), lists.map((l) => h('label', { class: 'check-inline' }, h('input', { type: 'checkbox', value: l.id }), h('span', { class: 'dueLbl', 'data-id': l.id }, `${l.name} (${l.terms.length})`))));
  source.addEventListener('change', () => (listChecks.hidden = !['lists', 'due'].includes(source.value)));
  (async () => { for (const l of lists) { const c = await dueCounts([l.id]); const e = listChecks.querySelector(`.dueLbl[data-id="${l.id}"]`); if (e) e.textContent = `${l.name} (${l.terms.length}) · ${c.due} مستحقة · ${c.fresh} جديدة`; } })();
  const chosenLists = () => [...listChecks.querySelectorAll('input:checked')].map((i) => i.value);
  async function termsFor(v) {
    if (v === 'due') return (await dueQueue(chosenLists(), +count.value)).queue;
    if (v === 'lists') return termsOfLists(chosenLists().length ? chosenLists() : null);
    if (v === 'all') return termsOfLists(null);
    if (v.startsWith('list:')) return termsOfLists([v.slice(5)]);
    const states = await getAllStates(); const inLists = new Set(await termsOfLists(null));
    return states.filter((s) => inLists.has(s.term) && s.status === v).map((s) => s.term);
  }
  async function start(terms, opts = {}) {
    clear(area); area.append(spinner('بجهز التمرين…'));
    const kinds = opts.kinds || kindBoxes.map((l) => l.querySelector('input')).filter((i) => i.checked).map((i) => i.value);
    const qs = await buildQuestions({ terms, count: +count.value, kinds: kinds.length ? kinds : QUIZ_KINDS, hasAudio: speechSupported() });
    clear(area);
    if (!qs.length) { area.append(notice('مقدرتش أجهز أسئلة. اتأكد إن الكلمات محفوظة (دوّر عليها مرة وانت متصل).', 'warn'), h('button', { class: 'btn', onclick: () => location.reload() }, 'رجوع')); return; }
    const sub = h('div', {}); area.append(sub);
    runSession(sub, qs, { kind: 'quiz', title: terms.length === 1 ? terms[0] : 'تمرين', listIds: [], onExit: () => { location.hash = '#/progress'; } });
  }
  host.append(h('h1', {}, [icon('quiz'), 'تمرين']), area);
  if (params.term) { { const h1 = host.querySelector('h1'); clear(h1); h1.append(icon('quiz'), 'تمرين: ' + params.term); } return start([params.term]); }
  source.value = 'due'; listChecks.hidden = false;
  if (params.list) { source.value = 'list:' + params.list; listChecks.hidden = true; }
  area.append(h('div', { class: 'card' }, h('label', {}, 'عايز تتمن على إيه؟', source), listChecks, h('label', {}, 'الطول', count),
    h('details', {}, h('summary', {}, 'أنواع الأسئلة'), h('div', { class: 'checks' }, kindBoxes)),
    h('button', { class: 'btn primary wide big', onclick: async () => {
      const terms = await termsFor(source.value);
      if (!terms.length) { clear(area.querySelector('.err') || area.appendChild(h('div', { class: 'err' }))); area.querySelector('.err').append(notice('مفيش كلمات هنا لسه (أو مفيش حاجة مستحقة النهاردة). ضيف كلمات لقايمة الأول أو اختار مصدر تاني.', 'warn')); return; }
      start(terms);
    } }, 'ابدأ التمرين'), h('div', { class: 'err' })));
  if (params.list) setTimeout(() => area.querySelector('button.primary')?.click(), 0);
}
