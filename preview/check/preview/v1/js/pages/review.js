import { icon } from '../../components/icons.js';
import { h, clear, notice, spinner } from '../dom.js';
import { getLists, termsOfLists, getAllStates, getSettings, saveSettings, dueQueue, dueCounts } from '../store.js';
import { buildQuestions, pickReviewTerms, REVIEW_KINDS } from '../quizEngine.js';
import { runSession } from '../../components/quizRunner.js';
import { speechSupported } from '../../services/speechService.js';
import { uid, todayKey } from '../utils.js';

export async function todayTerms() {
  const inLists = new Set(await termsOfLists(null)); const t = todayKey(); const day = (ts) => ts && todayKey(new Date(ts)) === t;
  return (await getAllStates()).filter((s) => inLists.has(s.term) && (day(s.addedAt) || day(s.lastReviewed))).map((s) => s.term);
}
export async function sourceTerms(source, listIds) {
  if (source === 'today') return todayTerms();
  if (source === 'custom') return (listIds || []).slice();
  const inLists = new Set(await termsOfLists(null)); const states = await getAllStates();
  if (source === 'learning') return [...inLists].filter((t) => states.find((s) => s.term === t)?.status !== 'learned');
  if (source === 'learned') return states.filter((s) => inLists.has(s.term) && s.status === 'learned').map((s) => s.term);
  return termsOfLists(listIds);
}
export async function startReview(host, { count, minutes, source, listIds, onExit, kinds }) {
  clear(host); host.append(spinner('Preparing your review...'));
  let pool;
  if (source === 'due') pool = (await dueQueue(listIds, Math.max(1, count))).queue; else pool = await sourceTerms(source, listIds);
  if (source === 'due' && !pool.length) { clear(host); host.append(notice('Nothing is due today. Come back tomorrow, or choose another source to practise anyway.', 'info'), h('a', { class: 'btn', href: '#/quiz' }, 'Back')); return; }
  if (!pool.length) { clear(host); host.append(notice('There are no words in this source yet. Add words to a list first.', 'warn'), h('a', { class: 'btn', href: '#/quiz' }, 'Back')); return; }
  const terms = source === 'due' ? pool : await pickReviewTerms(pool, Math.max(1, count));   // due queue keeps its order: due first, then new
  const qs = (await buildQuestions({ terms, kinds: kinds || REVIEW_KINDS, oneEach: true, hasAudio: speechSupported() })).slice(0, count);
  clear(host);
  if (!qs.length) { host.append(notice('These words are not saved on this device yet. Search them once while online, then review.', 'warn')); return; }
  const sub = h('div', {}); host.append(h('p', { class: 'muted' }, minutes ? `Practice: ${qs.length} words · up to ${minutes} min` : `Practice: ${qs.length} words`), sub);
  runSession(sub, qs, { kind: 'review', title: 'Practice', timeLimitSec: minutes ? minutes * 60 : 0, listIds: source === 'custom' ? [] : listIds, onExit: onExit || (() => { location.hash = '#/progress'; }) });
}

export async function render(host, { params }) {
  const lists = await getLists(); const settings = await getSettings(); const area = h('div', {});
  host.append(h('h1', {}, [icon('refresh'), 'Review']), area);
  if (params.auto) {
    const sc = settings.reviewSchedules.find((s) => s.id === params.auto);
    if (sc) return startReview(area, { count: sc.count, minutes: sc.minutes, source: 'due', listIds: sc.listIds.length ? sc.listIds : null });
  }
  const countSel = h('select', { class: 'input', 'aria-label': 'Number of words' }, [10, 15, 20, 25, 30, 35].map((n) => h('option', { value: n }, n + ' words')), h('option', { value: 'custom' }, 'More (type a number)…'));
  const countCustom = h('input', { class: 'input', type: 'number', min: 1, max: 500, value: 40, hidden: true, 'aria-label': 'Custom number of words' });
  countSel.addEventListener('change', () => (countCustom.hidden = countSel.value !== 'custom'));
  const minutes = h('input', { class: 'input', type: 'number', min: 1, max: 120, value: 10, 'aria-label': 'Review duration in minutes' });
  const sourceSel = h('select', { class: 'input', 'aria-label': 'Review source' }, h('option', { value: 'due' }, 'Due today (spaced repetition)'), h('option', { value: 'learning' }, 'All Learning Words'), h('option', { value: 'learned' }, 'All Previously Learned Words'), h('option', { value: 'lists' }, 'Specific Lists…'));
  const listChecks = h('div', { class: 'checks', hidden: true }, lists.length ? lists.map((l) => h('label', { class: 'check-inline' }, h('input', { type: 'checkbox', value: l.id }), h('span', { class: 'dueLbl', 'data-id': l.id }, `${l.name} (${l.terms.length})`))) : h('span', { class: 'muted' }, 'No lists yet.'));
  sourceSel.addEventListener('change', () => (listChecks.hidden = !['lists', 'due'].includes(sourceSel.value)));
  listChecks.prepend(h('p', { class: 'muted small' }, 'Tick the lists you want. None ticked = all your lists.'));
  (async () => { for (const l of lists) { const c = await dueCounts([l.id]); const e = listChecks.querySelector(`.dueLbl[data-id="${l.id}"]`); if (e) e.textContent = `${l.name} (${l.terms.length}) · ${c.due} due · ${c.fresh} new`; } })();
  sourceSel.value = 'due'; listChecks.hidden = false;
  if (params.list) { sourceSel.value = 'due'; listChecks.hidden = false; listChecks.querySelectorAll('input').forEach((i) => (i.checked = i.value === params.list)); }
  const err = h('div', {});
  const getCount = () => Math.max(1, Math.min(500, +(countSel.value === 'custom' ? countCustom.value : countSel.value) || 10));
  const chosen = () => [...listChecks.querySelectorAll('input:checked')].map((i) => i.value);
  const setup = h('div', { class: 'card' }, h('h2', {}, 'Start a review'), h('label', {}, 'Number of words', countSel, countCustom), h('label', {}, 'Duration (minutes)', minutes),
    h('label', {}, 'Review source', sourceSel), listChecks,
    h('button', { class: 'btn primary wide big', onclick: () => {
      clear(err); if (sourceSel.value === 'lists' && !chosen().length) { err.append(notice('Choose at least one list.', 'warn')); return; }
      startReview(area, { count: getCount(), minutes: Math.max(1, +minutes.value || 10), source: sourceSel.value, listIds: ['lists', 'due'].includes(sourceSel.value) && chosen().length ? chosen() : null });
    } }, 'Start Review'), err, h('p', { class: 'muted small' }, 'The session ends when the word count or the time is reached, whichever comes first. “Due today” shows the words your schedule says it is time to see, then new words. Quiz answers update the same schedule.'));
  area.append(setup, await scheduleCard(lists, settings));
  if (params.list) { /* preselected list: user taps Start */ }
}

export async function scheduleCard(lists, settings) {
  const box = h('div', { class: 'card' });
  const draw = async () => {
    const s = await getSettings(); clear(box); box.append(h('h2', {}, [icon('clock'), 'Daily Review']), h('p', { class: 'muted small' }, 'You will see “It’s time for your vocabulary review!” inside the app at the chosen time (the app must be open).'));
    if (!s.reviewSchedules.length) box.append(h('p', { class: 'muted' }, 'No daily reviews scheduled.'));
    for (const sc of s.reviewSchedules) box.append(h('div', { class: 'row between wrap schedule-row' }, h('span', {}, `${sc.time} · ${sc.count} words · ${sc.minutes} min · ${sc.listIds.length ? sc.listIds.map((id) => lists.find((l) => l.id === id)?.name || '?').join(', ') : 'all lists'}`),
      h('button', { class: 'btn danger-outline', onclick: async () => { await saveSettings({ reviewSchedules: s.reviewSchedules.filter((x) => x.id !== sc.id) }); draw(); } }, 'Delete')));
    const time = h('input', { class: 'input', type: 'time', value: '20:00', 'aria-label': 'Review time' });
    const cnt = h('input', { class: 'input', type: 'number', min: 1, max: 200, value: 10, 'aria-label': 'Words per session' });
    const mins = h('input', { class: 'input', type: 'number', min: 1, max: 120, value: 10, 'aria-label': 'Minutes' });
    const checks = h('div', { class: 'checks' }, lists.map((l) => h('label', { class: 'check-inline' }, h('input', { type: 'checkbox', value: l.id }), l.name)));
    box.append(h('h3', {}, 'Schedule a Daily Review'), h('div', { class: 'row gap wrap' }, h('label', {}, 'Time', time), h('label', {}, 'Words', cnt), h('label', {}, 'Minutes', mins)), h('div', {}, 'Lists (none selected = all):'), checks,
      h('div', { class: 'row gap wrap' }, h('button', { class: 'btn primary', onclick: async () => {
        const sc = { id: uid(), time: time.value || '20:00', count: Math.max(1, +cnt.value || 10), minutes: Math.max(1, +mins.value || 10), listIds: [...checks.querySelectorAll('input:checked')].map((i) => i.value), lastFired: '' };
        await saveSettings({ reviewSchedules: [...s.reviewSchedules, sc] }); draw();
      } }, 'Add schedule'), 'Notification' in window ? h('button', { class: 'btn', onclick: async () => { const r = await Notification.requestPermission(); await saveSettings({ notifications: r === 'granted' }); draw(); } }, s.notifications ? [icon('check'), 'System notifications on'] : [icon('bell'), 'Allow system notifications']) : null));
  };
  await draw(); return box;
}
