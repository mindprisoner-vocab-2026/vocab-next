import { icon, dot } from '../../components/icons.js';
import { h } from '../dom.js';
import { getStats, getAllStates, termsOfLists } from '../store.js';
import { fmtDuration, todayKey } from '../utils.js';
import { barChart } from '../../components/charts.js';

export async function render(host) {
  const st = await getStats(); const days = []; for (let i = 13; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push(d); }
  const labels = days.map((d) => `${d.getDate()}/${d.getMonth() + 1}`); const keys = days.map((d) => todayKey(d));
  let running = Object.entries(st.learnedByDay).filter(([k]) => k < keys[0]).reduce((a, [, n]) => a + n, 0);
  const cumulative = keys.map((k) => (running += st.learnedByDay[k] || 0));
  const study = keys.map((k) => Math.round(((st.activity.find((a) => a.day === k)?.seconds) || 0) / 60));
  const quizzes = st.results.slice(-12); const stat = (icon, n, l) => h('div', { class: 'card stat' }, h('div', { class: 'stat-icon', 'aria-hidden': 'true' }, icon), h('div', { class: 'stat-n' }, n), h('div', { class: 'muted' }, l));
  const weekAgo = Date.now() - 7 * 864e5; const states = await getAllStates(); const inLists = new Set(await termsOfLists(null));
  const wk = st.results.filter((r) => r.ts >= weekAgo); const wkTot = wk.reduce((a, r) => a + (r.total || 0), 0), wkOk = wk.reduce((a, r) => a + (r.correct || 0), 0);
  const learnedWk = states.filter((x) => x.status === 'learned' && x.learnedAt >= weekAgo).length; const addedWk = states.filter((x) => inLists.has(x.term) && x.addedAt >= weekAgo).length;
  const daysActive = st.activity.filter((a) => a.events > 0 && new Date(a.day).getTime() >= weekAgo - 864e5).length;
  const needs = states.filter((x) => inLists.has(x.term) && x.status !== 'learned' && (x.wrong || 0) > 0).sort((a, b) => ((b.wrong - b.right) - (a.wrong - a.right)) || b.lapses - a.lapses).slice(0, 10).map((x) => x.term);
  const weekCard = h('section', { class: 'card' }, h('h2', {}, 'This week'),
    h('div', { class: 'stats-grid' }, ...[[learnedWk, 'Words learned'], [addedWk, 'Words added'], [Math.min(7, daysActive) + '/7', 'Days practised'], [wkTot ? Math.round((wkOk / wkTot) * 100) + '%' : '-', 'Accuracy']].map(([n, l]) => h('div', { class: 'stat' }, h('div', { class: 'stat-n' }, n), h('div', { class: 'muted' }, l)))),
    needs.length ? h('div', {}, h('h3', {}, 'Needs review'), h('div', { class: 'row gap wrap' }, needs.map((t) => h('a', { class: 'badge link', href: '#/word/' + encodeURIComponent(t) }, t))), h('a', { class: 'btn primary', style: 'margin-top:.6rem', href: '#/quiz?terms=' + needs.map(encodeURIComponent).join('|') }, [icon('quiz'), 'Practice these words'])) : h('p', { class: 'muted' }, 'Nothing needs extra review this week.'));
  host.append(h('h1', {}, [icon('chart'), 'My Progress']), weekCard,
    h('div', { class: 'stats-grid big' }, stat(dot('learned'), st.learned, 'Words Learned'), stat(dot('learning'), st.learning, 'Words Learning'), stat(icon('quiz'), st.quizzes, 'Quizzes Completed'), stat(icon('check'), st.accuracy + '%', 'Accuracy'),
      stat(icon('flame'), st.streak, 'Current Streak (days)'), stat(icon('refresh'), st.reviews, 'Review Sessions'), stat(icon('clock'), fmtDuration(st.studySeconds), 'Total Study Time')),
    h('section', { class: 'card' }, h('h2', {}, 'Words Learned Over Time'), barChart({ labels, values: cumulative, title: 'Words learned over time', line: true, color: '#22a06b' })),
    h('section', { class: 'card' }, h('h2', {}, 'Quiz Accuracy'), quizzes.length ? barChart({ labels: quizzes.map((_, i) => '#' + (i + 1)), values: quizzes.map((r) => (r.total ? Math.round((r.correct / r.total) * 100) : 0)), title: 'Quiz accuracy', unit: '%', max: 100 }) : h('p', { class: 'muted' }, 'Finish a quiz or review to see your accuracy here.')),
    h('section', { class: 'card' }, h('h2', {}, 'Study Time (minutes per day)'), barChart({ labels, values: study, title: 'Study time in minutes', color: '#f59f00' })));
}
