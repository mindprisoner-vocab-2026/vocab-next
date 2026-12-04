import { icon, dot } from '../../components/icons.js';
import { h } from '../dom.js';
import { getStats, getAllStates, termsOfLists, getLists, kvGet, kvSet } from '../store.js';
import { fmtDuration, todayKey, arNum } from '../utils.js';
import { barChart } from '../../components/charts.js';
import { atomWorld } from '../../components/atomWorld.js';

export async function render(host) {
  const st = await getStats(); const days = []; for (let i = 13; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push(d); }
  const labels = days.map((d) => `${d.getDate()}/${d.getMonth() + 1}`); const keys = days.map((d) => todayKey(d));
  let running = Object.entries(st.learnedByDay).filter(([k]) => k < keys[0]).reduce((a, [, n]) => a + n, 0);
  const cumulative = keys.map((k) => (running += st.learnedByDay[k] || 0));
  const study = keys.map((k) => Math.round(((st.activity.find((a) => a.day === k)?.seconds) || 0) / 60));
  // The chart follows the same numbers as the counters: quizzes only, and reviews only when there is
  // no quiz yet (before, the chart drew every session while the counter said "0 quizzes").
  const quizRows = st.results.filter((r) => r.kind === 'quiz').slice(-12);
  const chartRows = quizRows.length ? quizRows : st.results.filter((r) => r.kind === 'review').slice(-12);
  const chartTitle = quizRows.length ? 'دقة التمارين' : 'دقة المراجعة';
  const quizzes = st.results.slice(-12); const stat = (icon, n, l) => h('div', { class: 'card stat' }, h('div', { class: 'stat-icon', 'aria-hidden': 'true' }, icon), h('div', { class: 'stat-n' }, n), h('div', { class: 'muted' }, l));
  const weekAgo = Date.now() - 7 * 864e5; const states = await getAllStates(); const inLists = new Set(await termsOfLists(null));
  const wk = st.results.filter((r) => r.ts >= weekAgo); const wkTot = wk.reduce((a, r) => a + (r.total || 0), 0), wkOk = wk.reduce((a, r) => a + (r.correct || 0), 0);
  const learnedWk = states.filter((x) => x.status === 'learned' && x.learnedAt >= weekAgo).length; const addedWk = states.filter((x) => inLists.has(x.term) && x.addedAt >= weekAgo).length;
  const daysActive = st.activity.filter((a) => a.events > 0 && new Date(a.day).getTime() >= weekAgo - 864e5).length;
  const needs = states.filter((x) => inLists.has(x.term) && x.status !== 'learned' && (x.wrong || 0) > 0).sort((a, b) => ((b.wrong - b.right) - (a.wrong - a.right)) || b.lapses - a.lapses).slice(0, 10).map((x) => x.term);
  const weekCard = h('section', { class: 'card' }, h('h2', {}, 'الأسبوع ده'),
    h('div', { class: 'stats-grid' }, ...[[arNum(learnedWk), 'كلمات اتعلمتها'], [arNum(addedWk), 'كلمات ضفتها'], [arNum(Math.min(7, daysActive)) + '/٧', 'أيام تمرين'], [wkTot ? arNum(Math.round((wkOk / wkTot) * 100)) + '%' : '-', 'الدقة']].map(([n, l]) => h('div', { class: 'stat' }, h('div', { class: 'stat-n' }, n), h('div', { class: 'muted' }, l)))),
    needs.length ? h('div', {}, h('h3', {}, 'محتاجة مراجعة'), h('div', { class: 'row gap wrap' }, needs.map((t) => h('a', { class: 'badge link', href: '#/word/' + encodeURIComponent(t) }, t))), h('a', { class: 'btn primary', style: 'margin-top:.6rem', href: '#/quiz?terms=' + needs.map(encodeURIComponent).join('|') }, [icon('quiz'), 'تمرين على الكلمات دي'])) : h('p', { class: 'muted' }, 'مفيش حاجة محتاجة مراجعة زيادة الأسبوع ده.'));
  // عرضين لنفس الأرقام: عالم الذرات (افتراضي) أو الأرقام. الاختيار محفوظ.
  const saved = await kvGet('progressView');
  let view = saved === 'numbers' ? 'numbers' : 'atoms';
  const atomsHost = h('div', { class: 'progress-atoms' });
  const numsHost = h('div', { class: 'progress-numbers' });
  let atomsBuilt = false;
  async function buildAtoms() {
    if (atomsBuilt) return; atomsBuilt = true;
    const lists = await getLists();
    const learned = new Set(states.filter((x) => x.status === 'learned').map((x) => x.term));
    const groups = lists.map((l) => ({ name: l.name, terms: (l.terms || []).map((t) => ({ term: t, learned: learned.has(t) })) })).filter((g) => g.terms.length);
    atomsHost.append(atomWorld(atomsHost, groups, { onPick: (t) => { location.hash = '#/word/' + encodeURIComponent(t); } }));
  }
  const viewBtn = (id, label) => h('button', { class: 'seg-btn' + (view === id ? ' on' : ''), type: 'button', 'aria-pressed': view === id ? 'true' : 'false', onclick: () => setView(id) }, label);
  const toggle = h('div', { class: 'seg-toggle', role: 'group', 'aria-label': 'طريقة عرض التقدّم' }, viewBtn('atoms', 'عالم الذرات'), viewBtn('numbers', 'أرقام'));
  function setView(v) {
    view = v; kvSet('progressView', v);
    toggle.querySelectorAll('.seg-btn').forEach((b, i) => { const on = (i === 0 && v === 'atoms') || (i === 1 && v === 'numbers'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    atomsHost.hidden = v !== 'atoms'; numsHost.hidden = v !== 'numbers';
    if (v === 'atoms') { atomsHost.hidden = false; buildAtoms(); const c = atomsHost.querySelector('.atom-wrap'); if (c) c.dispatchEvent(new Event('atom:enter')); }
    else { const c = atomsHost.querySelector('.atom-wrap'); if (c && !atomsHost.hidden) { c.dispatchEvent(new Event('atom:exit')); setTimeout(() => { atomsHost.hidden = true; }, 430); } else atomsHost.hidden = true; }
  }
  host.append(h('h1', {}, [icon('chart'), 'تقدّمي']), toggle, atomsHost, numsHost);
  numsHost.append(weekCard,
    h('div', { class: 'stats-grid big' }, stat(dot('learned'), arNum(st.learned), 'كلمات متعلمة'), stat(dot('learning'), arNum(st.learning), 'كلمات بتتعلمها'), stat(icon('quiz'), arNum(st.quizzes), 'تمارين خلصتها'), stat(icon('check'), arNum(st.accuracy) + '%', 'الدقة'),
      stat(icon('flame'), arNum(st.streak), 'أيام متتالية'), stat(icon('refresh'), arNum(st.reviews), 'جلسات مراجعة'), stat(icon('clock'), fmtDuration(st.studySeconds), 'وقت المذاكرة الكلي')),
    h('section', { class: 'card' }, h('h2', {}, 'الكلمات المتعلمة مع الوقت'), barChart({ labels, values: cumulative, title: 'الكلمات المتعلمة مع الوقت', line: true, color: '#22a06b' })),
    h('section', { class: 'card' }, h('h2', {}, chartTitle), quizRows.length ? null : h('p', { class: 'muted small' }, 'لسه مفيش تمارين كاملة، فبنعرض دقة جلسات المراجعة.'), barChart({ labels: chartRows.map((_, i) => '#' + (i + 1)), values: chartRows.map((r) => (r.total ? Math.round((r.correct / r.total) * 100) : 0)), title: chartTitle, unit: '%', max: 100 })),
    h('section', { class: 'card' }, h('h2', {}, 'وقت المذاكرة (دقايق في اليوم)'), barChart({ labels, values: study, title: 'وقت المذاكرة بالدقايق', color: '#f59f00' })));
  setView(view);
}
