import { icon, dot } from '../../components/icons.js';
import { h, clear } from '../dom.js';
import { getStats, getAllStates, termsOfLists, getLists, kvGet, kvSet } from '../store.js';
import { fmtDuration, todayKey, arNum } from '../utils.js';
import { barChart } from '../../components/charts.js';
import { atomWorld } from '../../components/atomWorld.js';
import { shareCardButton } from '../../components/shareCard.js';
import { dailyGoalCard } from '../../components/dailyGoal.js';
import { streakGuardCard } from '../../components/streakGuard.js';
import { t as tr, fmtDate, num } from '../i18n.js';

export async function render(host) {
  clear(host); // الصفحة بتترسم مرتين لو اتندت مرتين: نمسح اللي قبلها الأول
  const st = await getStats(); const days = []; for (let i = 13; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push(d); }
  const labels = days.map((d) => `${num(d.getDate())}/${num(d.getMonth() + 1)}`); const keys = days.map((d) => todayKey(d));
  const weekAgo = Date.now() - 7 * 864e5; const states = await getAllStates(); const inLists = new Set(await termsOfLists(null));
  // كل الأرقام في الصفحة بتعدّ نفس الحاجة: الكلمات اللي لسه في قوايمك. كلمة اتشالت من القوايم بتخرج
  // من العدّاد ومن كارت المشاركة ومن الشارت ومن رقم الأسبوع — قبل كده كانت بتفضل محسوبة في الكارت والشارت.
  const learnedInLists = states.filter((x) => x.status === 'learned' && inLists.has(x.term));
  const lbd = {}; for (const s of learnedInLists) if (s.learnedAt) { const k = todayKey(new Date(s.learnedAt)); lbd[k] = (lbd[k] || 0) + 1; }
  let running = Object.entries(lbd).filter(([k]) => k < keys[0]).reduce((a, [, n]) => a + n, 0);
  const cumulative = keys.map((k) => (running += lbd[k] || 0));
  const study = keys.map((k) => Math.round(((st.activity.find((a) => a.day === k)?.seconds) || 0) / 60));
  // The chart follows the same numbers as the counters: quizzes only, and reviews only when there is
  // no quiz yet (before, the chart drew every session while the counter said "0 quizzes").
  const quizRows = st.results.filter((r) => r.kind === 'quiz').slice(-12);
  const chartRows = quizRows.length ? quizRows : st.results.filter((r) => r.kind === 'review').slice(-12);
  const chartTitle = quizRows.length ? tr('pr.chart_quiz') : tr('pr.chart_review');
  const quizzes = st.results.slice(-12); const stat = (icon, n, l) => h('div', { class: 'card stat' }, h('div', { class: 'stat-icon', 'aria-hidden': 'true' }, icon), h('div', { class: 'stat-n' }, n), h('div', { class: 'muted' }, l));
  const learnedCount = st.learned;
  const wk = st.results.filter((r) => r.ts >= weekAgo); const wkTot = wk.reduce((a, r) => a + (r.total || 0), 0), wkOk = wk.reduce((a, r) => a + (r.correct || 0), 0);
  const learnedWk = learnedInLists.filter((x) => x.learnedAt >= weekAgo).length; const addedWk = states.filter((x) => inLists.has(x.term) && x.addedAt >= weekAgo).length;
  const daysActive = st.activity.filter((a) => a.events > 0 && new Date(a.day).getTime() >= weekAgo - 864e5).length;
  const needs = states.filter((x) => inLists.has(x.term) && (x.wrong || 0) > 0).sort((a, b) => ((b.wrong - b.right) - (a.wrong - a.right)) || b.lapses - a.lapses).slice(0, 5).map((x) => x.term);
  // تقرير الأسبوع: أفضل يوم، وكلمات مستنية بكرة
  const last7 = []; for (let i = 0; i < 7; i++) { const d = new Date(); d.setDate(d.getDate() - i); last7.push(d); }
  const best = last7.map((d) => [todayKey(d), Number(lbd[todayKey(d)]) || 0]).sort((a, b) => b[1] - a[1])[0];
  const bestDay = best && best[1] > 0 ? fmtDate(new Date(best[0]), { weekday: 'short' }) + ' ' + arNum(best[1]) : '-';
  const tomStart = new Date(); tomStart.setHours(24, 0, 0, 0); const tomEnd = new Date(tomStart); tomEnd.setHours(23, 59, 59, 999);
  const dueTomorrow = states.filter((x) => inLists.has(x.term) && x.due && x.due >= tomStart.getTime() && x.due <= tomEnd.getTime()).length;
  const weekCard = h('section', { class: 'card' }, h('h2', {}, tr('pr.week')),
    h('div', { class: 'stats-grid' }, ...[[arNum(learnedWk), tr('pr.week_learned', { n: learnedWk })], [arNum(addedWk), tr('pr.week_added', { n: addedWk })], [arNum(Math.min(7, daysActive)) + tr('pr.of_7'), tr('pr.week_days', { n: Math.min(7, daysActive) })], [wkTot ? arNum(Math.round((wkOk / wkTot) * 100)) + '%' : '-', tr('pr.week_accuracy')], [bestDay, tr('pr.best_day')], [arNum(dueTomorrow), tr('pr.due_tomorrow')]].map(([n, l]) => h('div', { class: 'stat' }, h('div', { class: 'stat-n' }, n), h('div', { class: 'muted' }, l)))),
    needs.length ? h('div', {}, h('h3', {}, tr('pr.weakest5')), h('div', { class: 'row gap wrap' }, needs.map((t) => h('a', { class: 'badge link', href: '#/word/' + encodeURIComponent(t) }, t))), h('a', { class: 'btn primary', style: 'margin-top:.6rem', href: '#/quiz?terms=' + needs.map(encodeURIComponent).join('|') }, [icon('quiz'), tr('pr.practice_these')])) : h('p', { class: 'muted' }, tr('pr.nothing_due')));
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
  const toggle = h('div', { class: 'seg-toggle', role: 'group', 'aria-label': tr('pr.view_label') }, viewBtn('atoms', tr('pr.view_atoms')), viewBtn('numbers', tr('pr.view_numbers')));
  function setView(v) {
    view = v; kvSet('progressView', v);
    toggle.querySelectorAll('.seg-btn').forEach((b, i) => { const on = (i === 0 && v === 'atoms') || (i === 1 && v === 'numbers'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    atomsHost.hidden = v !== 'atoms'; numsHost.hidden = v !== 'numbers';
    if (v === 'atoms') { atomsHost.hidden = false; buildAtoms(); const c = atomsHost.querySelector('.atom-wrap'); if (c) c.dispatchEvent(new Event('atom:enter')); }
    else { const c = atomsHost.querySelector('.atom-wrap'); if (c && !atomsHost.hidden) { c.dispatchEvent(new Event('atom:exit')); setTimeout(() => { atomsHost.hidden = true; }, 430); } else atomsHost.hidden = true; }
  }
  host.append(h('h1', {}, [icon('chart'), tr('pr.title')]), await dailyGoalCard({ learnedByDay: lbd, practicedByDay: st.practicedByDay, learned: learnedCount }), toggle, atomsHost, numsHost);
  host.append(await streakGuardCard({ streak: st.streak }));
  // تحذير صريح: الستريك والتقدم على الجهاز بس.
  host.append(h('section', { class: 'card', style: 'border-color:#e8a13a;background:#fff8ec' },
    h('h2', { style: 'margin-top:0;font-size:1rem' }, '⚠️ تقدمك محفوظ على الجهاز ده بس'),
    h('p', { class: 'small', style: 'margin:.3rem 0 .6rem' }, 'الستريك والكلمات اللي اتعلمتها والنتايج كلها متخزنة في متصفحك. لو مسحت بيانات المتصفح، أو دخلت من جهاز تاني، أو المتصفح شال التخزين لوحده، ممكن يضيعوا كلهم ومش هينفع نرجّعهم.'),
    h('a', { class: 'btn primary', href: '#/settings' }, 'اعمل نسخة احتياطية دلوقتي')));
  numsHost.append(weekCard,
    h('div', { class: 'stats-grid big' }, stat(dot('learned'), arNum(st.learned), tr('pr.learned', { n: st.learned })), stat(dot('learning'), arNum(st.learning), tr('pr.learning', { n: st.learning })), stat(icon('quiz'), arNum(st.quizzes), tr('pr.quizzes', { n: st.quizzes })), stat(icon('check'), arNum(st.accuracy) + '%', tr('pr.accuracy')),
      stat(icon('flame'), arNum(st.streak), tr('pr.streak', { n: st.streak })), stat(icon('refresh'), arNum(st.reviews), tr('pr.reviews', { n: st.reviews })), stat(icon('clock'), fmtDuration(st.studySeconds), tr('pr.study_total'))),
    h('section', { class: 'card' }, h('h2', {}, tr('pr.over_time')), barChart({ labels, values: cumulative, title: tr('pr.over_time'), line: true, color: '#22a06b' })),
    h('section', { class: 'card' }, h('h2', {}, chartTitle), quizRows.length ? null : h('p', { class: 'muted small' }, tr('pr.no_quiz_yet')), barChart({ labels: chartRows.map((_, i) => '#' + num(i + 1)), values: chartRows.map((r) => (r.total ? Math.round((r.correct / r.total) * 100) : 0)), title: chartTitle, unit: '%', max: 100 })),
    h('section', { class: 'card' }, h('h2', {}, tr('pr.study_day')), barChart({ labels, values: study, title: tr('pr.study_minutes'), color: '#f59f00' })));
  if (learnedCount >= 5) host.append(h('section', { class: 'card' }, h('h2', {}, tr('sh.title')), h('p', { class: 'muted small' }, tr('sh.page_lead')), shareCardButton({ learned: learnedCount, streak: st.streak })));
  setView(view);
}
