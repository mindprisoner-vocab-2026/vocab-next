// هدف يومي + تاريخ متوقع: المستخدم بيختار عدد الكلمات في اليوم والهدف الكبير،
// والإحصائيات بتحسب المعدل من آخر ١٤ يوم (الأيام اللي مذاكرش فيها بتحسب صفر، فالموعد بيتأجل لوحده).
import { h } from '../js/dom.js';
import { kvGet, kvSet } from '../js/store.js';
import { t as tr, num, fmtDate } from '../js/i18n.js';
import { arWords, todayKey } from '../js/utils.js';

const GOALS = [5, 10, 15, 20, 30];
const TARGETS = [500, 1000, 2000];
const WINDOW = 14;

export async function dailyGoalCard({ learnedByDay, practicedByDay, learned }) {
  let goal = Number(await kvGet('dailyGoal')) || 10;
  let target = Number(await kvGet('goalTarget')) || 1000;
  if (!GOALS.includes(goal)) goal = 10;
  if (!TARGETS.includes(target)) target = 1000;

  const count = h('div', { class: 'goal-count' });
  const title = h('h2', { style: 'margin:0' }, tr('pr.goal_title'));
  const fill = h('div', {});
  const bar = h('div', { class: 'progress-bar', role: 'progressbar', 'aria-valuemin': '0' }, fill);
  const proj = h('p', { class: 'muted small', style: 'margin:.4rem 0 0' });
  const goalRow = h('div', { class: 'row gap wrap', style: 'margin:.1rem 0' }); const targetRow = h('div', { class: 'row gap wrap', style: 'margin:.1rem 0' });

  const seg = (values, current, onPick, label, suffix = '') => h('div', { class: 'seg-toggle', role: 'group', 'aria-label': label }, values.map((v) => h('button', {
    type: 'button', class: 'seg-btn' + (v === current ? ' on' : ''), 'aria-pressed': v === current ? 'true' : 'false',
    onclick: () => onPick(v),
  }, suffix ? num(v) + ' ' + suffix : num(v))));

  const pace = () => {
    let sum = 0;
    for (let i = 0; i < WINDOW; i++) { const d = new Date(); d.setDate(d.getDate() - i); sum += Number(learnedByDay?.[todayKey(d)]) || 0; }
    return sum / WINDOW;
  };

  function paint() {
    const done = Number(practicedByDay?.[todayKey()]) || 0;
    const goalWord = Number(goal) === 1 ? tr('pr.goal_one_word') : arWords(goal); // ١ كلمة واحدة، ٢ كلمتين، ٣-١٠ كلمات، ١١+ كلمة
    // لو عدّى الهدف: مفيش «١٢ من ١٠». بنقول العدد وهدفه، والشريط بيفضل زي ما هو.
    // فوق الهدف: العنوان بيتشال خالص، والجملة لوحدها بتقول الرقم والهدف من غير تكرار.
    title.hidden = done > goal;
    count.textContent = done > goal
      ? tr('pr.goal_count_over', { done: num(done), goal: num(goal) })
      : tr('pr.goal_count', { done: num(done), goal: num(goal), goalWord });
    const pct = Math.max(0, Math.min(100, Math.round((done / goal) * 100)));
    fill.style.width = pct + '%';
    bar.setAttribute('aria-valuenow', String(pct));
    bar.setAttribute('aria-valuemax', '100');
    const left = Math.max(0, target - learned);
    const p = pace();
    if (left === 0) proj.textContent = tr('pr.goal_reached', { target: num(target) });
    else if (p < 0.1) proj.textContent = tr('pr.goal_proj_none', { target: num(target) });
    else {
      const when = Date.now() + Math.round((left / p) * 864e5);
      proj.textContent = tr('pr.goal_proj', { pace: num(Math.round(p * 10) / 10), target: num(target), date: fmtDate(when, { month: 'long', year: 'numeric' }) });
    }
    goalRow.replaceChildren(h('span', { class: 'muted small' }, tr('pr.goal_per_day')), seg(GOALS, goal, (v) => { goal = v; kvSet('dailyGoal', v); paint(); }, tr('pr.goal_per_day')));
    targetRow.replaceChildren(seg(TARGETS, target, (v) => { target = v; kvSet('goalTarget', v); paint(); }, tr('pr.goal_target_label'), tr('pr.goal_words')));
  }
  paint();

  return h('section', { class: 'card goal-card compact' },
    h('div', { class: 'row between gap' }, title, count),
    bar,
    goalRow,
    targetRow,
    proj);
}
