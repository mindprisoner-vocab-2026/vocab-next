import { icon } from '../../components/icons.js';
import { h, clear, notice, spinner } from '../dom.js';
import { getLists, termsOfLists, getAllStates, getSettings, saveSettings, dueQueue, dueCounts } from '../store.js';
import { buildQuestions, pickReviewTerms, REVIEW_KINDS } from '../quizEngine.js';
import { runSession } from '../../components/quizRunner.js';
import { speechSupported } from '../../services/speechService.js';
import { uid, todayKey, arNum, arWords } from '../utils.js';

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
  clear(host); host.append(spinner('بنجهز المراجعة…'));
  let pool;
  if (source === 'due') pool = (await dueQueue(listIds, Math.max(1, count))).queue; else pool = await sourceTerms(source, listIds);
  if (source === 'due' && !pool.length) { clear(host); host.append(notice('مفيش حاجة مستحقة النهاردة. ارجع بكرة، أو اختار مصدر تاني تتمن عليه.', 'info'), h('a', { class: 'btn', href: '#/quiz' }, 'رجوع')); return; }
  if (!pool.length) { clear(host); host.append(notice('مفيش كلمات في المصدر ده لسه. ضيف كلمات لقايمة الأول.', 'warn'), h('a', { class: 'btn', href: '#/quiz' }, 'رجوع')); return; }
  const terms = source === 'due' ? pool : await pickReviewTerms(pool, Math.max(1, count));   // due queue keeps its order: due first, then new
  const qs = (await buildQuestions({ terms, kinds: kinds || REVIEW_KINDS, oneEach: true, hasAudio: speechSupported() })).slice(0, count);
  clear(host);
  if (!qs.length) { host.append(notice('الكلمات دي مش محفوظة على الجهاز لسه. دوّر عليها مرة وانت متصل وبعدين راجع.', 'warn')); return; }
  const sub = h('div', {}); host.append(h('p', { class: 'muted' }, minutes ? `تمرين: ${arWords(qs.length)} · لحد ${arNum(minutes)} دقيقة` : `تمرين: ${arWords(qs.length)}`), sub);
  runSession(sub, qs, { kind: 'review', title: 'تمرين', timeLimitSec: minutes ? minutes * 60 : 0, listIds: source === 'custom' ? [] : listIds, onExit: onExit || (() => { location.hash = '#/progress'; }) });
}

export async function render(host, { params }) {
  const lists = await getLists(); const settings = await getSettings(); const area = h('div', {});
  host.append(h('h1', {}, [icon('refresh'), 'مراجعة']), area);
  if (params.auto) {
    const sc = settings.reviewSchedules.find((s) => s.id === params.auto);
    if (sc) return startReview(area, { count: sc.count, minutes: sc.minutes, source: 'due', listIds: sc.listIds.length ? sc.listIds : null });
  }
  const countSel = h('select', { class: 'input', 'aria-label': 'عدد الكلمات' }, [10, 15, 20, 25, 30, 35].map((n) => h('option', { value: n }, n + ' كلمة')), h('option', { value: 'custom' }, 'أكتر (اكتب رقم)…'));
  const countCustom = h('input', { class: 'input', type: 'number', min: 1, max: 500, value: 40, hidden: true, 'aria-label': 'عدد كلمات مخصص' });
  countSel.addEventListener('change', () => (countCustom.hidden = countSel.value !== 'custom'));
  const minutes = h('input', { class: 'input', type: 'number', min: 1, max: 120, value: 10, 'aria-label': 'مدة المراجعة بالدقايق' });
  const sourceSel = h('select', { class: 'input', 'aria-label': 'مصدر المراجعة' }, h('option', { value: 'due' }, 'المستحق النهاردة (مراجعة متباعدة)'), h('option', { value: 'learning' }, 'كل الكلمات اللي بتتعلمها'), h('option', { value: 'learned' }, 'كل الكلمات اللي اتعلمتها'), h('option', { value: 'lists' }, 'قوايم معينة…'));
  const listChecks = h('div', { class: 'checks', hidden: true }, lists.length ? lists.map((l) => h('label', { class: 'check-inline' }, h('input', { type: 'checkbox', value: l.id }), h('span', { class: 'dueLbl', 'data-id': l.id }, `${l.name} (${l.terms.length})`))) : h('span', { class: 'muted' }, 'لسه مفيش قوايم.'));
  sourceSel.addEventListener('change', () => (listChecks.hidden = !['lists', 'due'].includes(sourceSel.value)));
  listChecks.prepend(h('p', { class: 'muted small' }, 'علّم على القوايم اللي عايزها. من غير تعليم = كل قوايمك.'));
  (async () => { for (const l of lists) { const c = await dueCounts([l.id]); const e = listChecks.querySelector(`.dueLbl[data-id="${l.id}"]`); if (e) e.textContent = `${l.name} (${arNum(l.terms.length)}) · ${arNum(c.due)} مستحقة · ${arNum(c.fresh)} جديدة`; } })();
  sourceSel.value = 'due'; listChecks.hidden = false;
  if (params.list) { sourceSel.value = 'due'; listChecks.hidden = false; listChecks.querySelectorAll('input').forEach((i) => (i.checked = i.value === params.list)); }
  const err = h('div', {});
  const getCount = () => Math.max(1, Math.min(500, +(countSel.value === 'custom' ? countCustom.value : countSel.value) || 10));
  const chosen = () => [...listChecks.querySelectorAll('input:checked')].map((i) => i.value);
  const setup = h('div', { class: 'card' }, h('h2', {}, 'ابدأ مراجعة'), h('label', {}, 'Number of words', countSel, countCustom), h('label', {}, 'المدة (دقايق)', minutes),
    h('label', {}, 'مصدر المراجعة', sourceSel), listChecks,
    h('button', { class: 'btn primary wide big', onclick: () => {
      clear(err); if (sourceSel.value === 'lists' && !chosen().length) { err.append(notice('اختار قايمة واحدة على الأقل.', 'warn')); return; }
      startReview(area, { count: getCount(), minutes: Math.max(1, +minutes.value || 10), source: sourceSel.value, listIds: ['lists', 'due'].includes(sourceSel.value) && chosen().length ? chosen() : null });
    } }, 'ابدأ المراجعة'), err, h('p', { class: 'muted small' }, 'الجلسة بتخلص لما توصل لعدد الكلمات أو الوقت، أيهم أسرع. «المستحق النهاردة» بيوريك الكلمات اللي ميعادها جه، وبعدها الجديدة. إجابات الأسئلة بتحدّث نفس المواعيد.'));
  area.append(setup, await scheduleCard(lists, settings));
  if (params.list) { /* preselected list: user taps Start */ }
}

export async function scheduleCard(lists, settings) {
  const box = h('div', { class: 'card' });
  const draw = async () => {
    const s = await getSettings(); clear(box); box.append(h('h2', {}, [icon('clock'), 'مراجعة يومية']), h('p', { class: 'muted small' }, 'هيظهرلك تنبيه «وقت مراجعة كلماتك!» جوه التطبيق في الميعاد اللي تختاره (لازم التطبيق يكون مفتوح).'));
    if (!s.reviewSchedules.length) box.append(h('p', { class: 'muted' }, 'مفيش مراجعة يومية متظبطة.'));
    for (const sc of s.reviewSchedules) box.append(h('div', { class: 'row between wrap schedule-row' }, h('span', {}, `${sc.time} · ${sc.count} كلمة · ${sc.minutes} دقيقة · ${sc.listIds.length ? sc.listIds.map((id) => lists.find((l) => l.id === id)?.name || '?').join(', ') : 'كل القوايم'}`),
      h('button', { class: 'btn danger-outline', onclick: async () => { await saveSettings({ reviewSchedules: s.reviewSchedules.filter((x) => x.id !== sc.id) }); draw(); } }, 'امسح')));
    const time = h('input', { class: 'input', type: 'time', value: '20:00', 'aria-label': 'ميعاد المراجعة' });
    const cnt = h('input', { class: 'input', type: 'number', min: 1, max: 200, value: 10, 'aria-label': 'عدد الكلمات في الجلسة' });
    const mins = h('input', { class: 'input', type: 'number', min: 1, max: 120, value: 10, 'aria-label': 'الدقايق' });
    const checks = h('div', { class: 'checks' }, lists.map((l) => h('label', { class: 'check-inline' }, h('input', { type: 'checkbox', value: l.id }), l.name)));
    box.append(h('h3', {}, 'ظبّط مراجعة يومية'), h('div', { class: 'row gap wrap' }, h('label', {}, 'الميعاد', time), h('label', {}, 'كلمات', cnt), h('label', {}, 'دقايق', mins)), h('div', {}, 'القوايم (لو مفيش حاجة مختارة يبقى الكل):'), checks,
      h('div', { class: 'row gap wrap' }, h('button', { class: 'btn primary', onclick: async () => {
        const sc = { id: uid(), time: time.value || '20:00', count: Math.max(1, +cnt.value || 10), minutes: Math.max(1, +mins.value || 10), listIds: [...checks.querySelectorAll('input:checked')].map((i) => i.value), lastFired: '' };
        await saveSettings({ reviewSchedules: [...s.reviewSchedules, sc] }); draw();
      } }, 'ضيف المراجعة'), 'Notification' in window ? h('button', { class: 'btn', onclick: async () => { const r = await Notification.requestPermission(); await saveSettings({ notifications: r === 'granted' }); draw(); } }, s.notifications ? [icon('check'), 'إشعارات النظام شغالة'] : [icon('bell'), 'اسمح بإشعارات النظام']) : null));
  };
  await draw(); return box;
}
