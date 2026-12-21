import { icon } from '../../components/icons.js';
import { h, clear, notice, spinner } from '../dom.js';
import { getLists, termsOfLists, getAllStates, getSettings, saveSettings, dueQueue, dueCounts, dueSnapshot, smartDueQueue } from '../store.js';
import { buildQuestions, pickReviewTerms, REVIEW_KINDS, termsWithoutMeaning } from '../quizEngine.js';
import { runSession, prepareQuestions } from '../../components/quizRunner.js';
import { speechSupported } from '../../services/speechService.js';
import { shuffle } from '../utils.js';
import { uid, todayKey, arNum, arWords } from '../utils.js';
import { t as tr, num } from '../i18n.js';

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
// عدد أسئلة جلسة «٦٠ ثانية» الحقيقي، بنفس طابور الجلسة ونفس فلتر المعنى: الكارت في الرئيسية
// كان بيقول «٥ كلمات» والجلسة بتفتح ٤ لما كلمة تتحطّ من غير معنى.
export async function quickSessionCount(limit = 5) {
  const st = await getSettings();
  const { queue } = await smartDueQueue(null, 0, { model: st.smartOrder !== false });
  const noDef = new Set(await termsWithoutMeaning(queue).catch(() => []));
  return queue.filter((t) => !noDef.has(t)).slice(0, limit).length;
}
export async function startReview(host, { count, minutes, source, listIds, onExit, kinds, model = true, kind = 'review', minQuestions = 1, onEmpty, prebuilt = null }) {
  // onEmpty: لما الجلسة ما تتكوّنش، الصفحة اللي ندهت بترجّع حالتها العادية (كروتها وأوضاعها) بدل ما تفضل فاضية.
  // رسالة الفاضي حسب المصدر: «ضيف كلمات لقايمة الأول» كانت بتظهر لحد عنده ٧١ كلمة، لأنه لسه ما ذاكرش
  // النهاردة بس. كل مصدر ليه رسالته، والزرار بيودّي لحاجة مفيدة مش «رجوع».
  const fail = (key, tone = 'warn', cta = null) => { if (onEmpty) return onEmpty(key); clear(host); host.append(notice(tr(key), tone), h('a', { class: 'btn', href: cta ? cta.href : '#/quiz' }, tr(cta ? cta.label : 'rv.3'))); };
  clear(host); host.append(spinner(tr('rv.1')));
  let pool;
  if (source === 'due') { const q = await smartDueQueue(listIds, 0, { model }); pool = q.queue; } else pool = await sourceTerms(source, listIds);
  if (source === 'due' && !pool.length) return fail('rv.2', 'info');
  if (!pool.length) {
    const hasWords = (await termsOfLists(null)).length > 0;
    if (source === 'today') {
      // عنده كلمات بس ما ذاكرش النهاردة ≠ عنده مافيش كلمات خالص.
      return hasWords ? fail('rv.today_empty', 'info', { href: '#/quiz', label: 'qz.19' }) : fail('rv.4');
    }
    if (source === 'learning' && hasWords) return fail('rv.learning_empty', 'info');
    if (source === 'learned' && hasWords) return fail('rv.learned_empty', 'info');
    return fail('rv.4');
  }
  // الكلمات اللي ملهاش تعريف محفوظ على الجهاز بتتشال قبل العدّ والقص، عشان عدد أسئلة الجلسة يساوي
  // الرقم اللي زر «ابدأ التمرين» بيقوله (نفس حساب practice.js).
  const noDefSet = new Set(await termsWithoutMeaning(pool).catch(() => []));
  if (noDefSet.size) pool = pool.filter((t) => !noDefSet.has(t));
  if (!pool.length) return fail('qz.nodef');
  // بنبني من الطابور كله وبعدين نقص الأسئلة على العدد المطلوب: القص على الكلمات الأول كان بيخلّي
  // الجلسة أصغر من الرقم المعلن، لأن مش كل كلمة بتطلّع سؤال (بلا تعريف/حساسة بتتشال جوه المحرّك).
  const terms = source === 'due' ? pool : await pickReviewTerms(pool, Math.max(1, count));
  // لو الصفحة بنت الأسئلة بالفعل عشان تعدّها للزر، بنستخدم نفسها: البناء عشوائي في اختيار نوع السؤال،
  // فإعادة البناء بتطلّع رقم مختلف والزر بيوعد بحاجة والجلسة بتسلّم حاجة تانية.
  let all = (prebuilt && prebuilt.length) ? prebuilt : await buildQuestions({ terms, kinds: kinds || REVIEW_KINDS, oneEach: true, hasAudio: speechSupported() });
  // كلمة مستحيل تطلّع سؤال (معناها حساس/مستبعد/من غير تعريف) كانت بتاخد مكان في العدد،
  // فالجلسة توعد بعشرين وتسلّم سبعتاشر. بنكمّل العدد من باقي الطابور بدل ما نقصّ.
  // الكلمة نفسها ما بتتشالش من أي قايمة — الاستبعاد من طابور التمرين بس.
  if (!prebuilt && count > 0 && all.length < count) {
    const used = new Set(all.map((q) => q.term));
    const rest = shuffle(pool.filter((t) => !used.has(t)));
    for (const t of rest) {
      if (all.length >= count) break;
      const more = await buildQuestions({ terms: [t], kinds: kinds || REVIEW_KINDS, oneEach: true, hasAudio: speechSupported() });
      if (more.length) all = all.concat(more);
    }
  }
  // الرقم اللي بيتعرض للمستخدم لازم يساوي اللي هيتسلّم فعلًا: نفس فلتر الجلسة بيتطبّق قبل العدّ
  // (كان العنوان يقول «N كلمة» والعداد جوه يقول «السؤال ١ من M» لما الجلسة تشيل سؤال).
  const qs = prepareQuestions(count > 0 ? all.slice(0, count) : all); // count = 0 (من لينك الإشعار) معناها: كل المستحق
  clear(host);
  if (!qs.length) return fail('pr.session_none');
  // جلسة بسؤال واحد مش جلسة: بنقول السبب بوضوح بدل جلسة شبه فاضية (الصفحة بتطلب ٢ على الأقل).
  // عدد أقل من المتوقع مش سبب لإغلاق الجلسة: بنتمرن على اللي موجود. الشاشة الميتة بس لما مفيش ولا سؤال.
  // (كانت بتظهر لما الطابور فيه كلمات بشرح عربي بس، وعدد أسئلتها أقل من الحد الأدنى.)
  const sub = h('div', {}); host.append(h('p', { class: 'muted' }, minutes ? tr('rv.count_limit', { n: qs.length, m: num(minutes) }) : tr('rv.count_only', { n: qs.length })), sub);
  // نفس السبب: سطر «N كلمة» فوق بيقول إن دي مراجعة، فسطر الحالة بيبدأ بالعدّاد على طول.
  runSession(sub, qs, { kind, title: '', timeLimitSec: minutes ? minutes * 60 : 0, listIds: source === 'custom' ? [] : listIds, onExit: onExit || (() => { location.hash = '#/progress'; }) });
}

export async function render(host, { params }) {
  const lists = await getLists(); const settings = await getSettings(); const area = h('div', {});
  host.append(h('h1', {}, [icon('refresh'), tr('rv.7')]), area);
  if (params.auto) {
    const sc = settings.reviewSchedules.find((s) => s.id === params.auto);
    if (sc) return startReview(area, { count: sc.count, minutes: sc.minutes, source: 'due', listIds: sc.listIds.length ? sc.listIds : null });
  }
  // من الإشعار: «عندك N كلمة مستحقة» بيفتح مراجعة المستحق على طول، بحجم الجلسة اللي على قد المستحق.
  if (params.due) {
    const snap = await dueSnapshot().catch(() => null);
    if (snap && snap.n) return startReview(area, { count: 0, minutes: 0, source: 'due', listIds: null, model: settings.smartOrder !== false });
  }
  const countSel = h('select', { class: 'input', 'aria-label': tr('rv.8') }, [10, 15, 20, 25, 30, 35].map((n) => h('option', { value: n }, tr('rv.count_opt', { n }))), h('option', { value: 'custom' }, tr('rv.10')));
  const countCustom = h('input', { class: 'input', type: 'number', min: 1, max: 500, value: 40, hidden: true, 'aria-label': tr('rv.11') });
  countSel.addEventListener('change', () => (countCustom.hidden = countSel.value !== 'custom'));
  const minutes = h('input', { class: 'input', type: 'number', min: 1, max: 120, value: 10, 'aria-label': tr('rv.12') });
  const sourceSel = h('select', { class: 'input', 'aria-label': tr('rv.13') }, h('option', { value: 'due' }, tr('rv.14')), h('option', { value: 'learning' }, tr('rv.15')), h('option', { value: 'learned' }, tr('rv.16')), h('option', { value: 'lists' }, tr('rv.17')));
  const listChecks = h('div', { class: 'checks', hidden: true }, lists.length ? lists.map((l) => h('label', { class: 'check-inline' }, h('input', { type: 'checkbox', value: l.id }), h('span', { class: 'dueLbl', 'data-id': l.id }, `${l.name} (${l.terms.length})`))) : h('span', { class: 'muted' }, tr('rv.18')));
  sourceSel.addEventListener('change', () => (listChecks.hidden = !['lists', 'due'].includes(sourceSel.value)));
  listChecks.prepend(h('p', { class: 'muted small' }, tr('rv.19')));
  (async () => { for (const l of lists) { const c = await dueCounts([l.id]); const e = listChecks.querySelector(`.dueLbl[data-id="${l.id}"]`); if (e) e.textContent = tr('rv.list_due', { name: l.name, n: l.terms.length, due: num(c.due), fresh: num(c.fresh) }); } })();
  sourceSel.value = 'due'; listChecks.hidden = false;
  if (params.list) { sourceSel.value = 'due'; listChecks.hidden = false; listChecks.querySelectorAll('input').forEach((i) => (i.checked = i.value === params.list)); }
  const err = h('div', {});
  // الترتيب الذكي: الـSRS زي ما هو، والموديل بيرتب المستحق بس — ويقدر المستخدم يقفله من هنا.
  const smartChk = h('input', { type: 'checkbox', checked: settings.smartOrder !== false, 'aria-label': tr('rv.smart_order'), onchange: (e) => saveSettings({ smartOrder: !!e.target.checked }) });
  const getCount = () => Math.max(1, Math.min(500, +(countSel.value === 'custom' ? countCustom.value : countSel.value) || 10));
  const chosen = () => [...listChecks.querySelectorAll('input:checked')].map((i) => i.value);
  const setup = h('div', { class: 'card' }, h('h2', {}, tr('rv.20')), h('label', {}, tr('rv.8'), countSel, countCustom), h('label', {}, tr('rv.21'), minutes),
    h('label', {}, tr('rv.13'), sourceSel), listChecks,
    h('label', { class: 'check-inline' }, smartChk, ' ' + tr('rv.smart_order')),
    h('p', { class: 'muted small' }, tr('rv.smart_order_hint')),
    h('button', { class: 'btn primary wide big', onclick: () => {
      clear(err); if (sourceSel.value === 'lists' && !chosen().length) { err.append(notice(tr('rv.22'), 'warn')); return; }
      startReview(area, { count: getCount(), minutes: Math.max(1, +minutes.value || 10), source: sourceSel.value, listIds: ['lists', 'due'].includes(sourceSel.value) && chosen().length ? chosen() : null, model: smartChk.checked });
    } }, tr('rv.23')), err, h('p', { class: 'muted small' }, tr('rv.24')));
  if (params.due) area.append(notice(tr('rv.rem_none'), 'info'));
  area.append(setup, await scheduleCard(lists, settings));
  if (params.list) { /* preselected list: user taps Start */ }
}

export async function scheduleCard(lists, settings) {
  const box = h('div', { class: 'card' });
  const draw = async () => {
    const s = await getSettings(); clear(box); box.append(h('h2', {}, [icon('clock'), tr('rv.25')]), h('p', { class: 'muted small' }, tr('rv.26')));
    if (!s.reviewSchedules.length) box.append(h('p', { class: 'muted' }, tr('rv.27')));
    for (const sc of s.reviewSchedules) box.append(h('div', { class: 'row between wrap schedule-row' }, h('span', {}, `${sc.time} · ` + tr('rv.sched_line', { n: sc.count, m: num(sc.minutes), lists: sc.listIds.length ? sc.listIds.map((id) => lists.find((l) => l.id === id)?.name || '?').join(', ') : tr('rv.28') })),
      h('button', { class: 'btn danger-outline', onclick: async () => { await saveSettings({ reviewSchedules: s.reviewSchedules.filter((x) => x.id !== sc.id) }); draw(); } }, tr('rv.29'))));
    const time = h('input', { class: 'input', type: 'time', value: '20:00', 'aria-label': tr('rv.30') });
    const cnt = h('input', { class: 'input', type: 'number', min: 1, max: 200, value: 10, 'aria-label': tr('rv.31') });
    const mins = h('input', { class: 'input', type: 'number', min: 1, max: 120, value: 10, 'aria-label': tr('rv.32') });
    const checks = h('div', { class: 'checks' }, lists.map((l) => h('label', { class: 'check-inline' }, h('input', { type: 'checkbox', value: l.id }), l.name)));
    box.append(h('h3', {}, tr('rv.33')), h('div', { class: 'row gap wrap' }, h('label', {}, tr('rv.34'), time), h('label', {}, tr('rv.35'), cnt), h('label', {}, tr('rv.36'), mins)), h('div', {}, tr('rv.37')), checks,
      h('div', { class: 'row gap wrap' }, h('button', { class: 'btn primary', onclick: async () => {
        const sc = { id: uid(), time: time.value || '20:00', count: Math.max(1, +cnt.value || 10), minutes: Math.max(1, +mins.value || 10), listIds: [...checks.querySelectorAll('input:checked')].map((i) => i.value), lastFired: '' };
        await saveSettings({ reviewSchedules: [...s.reviewSchedules, sc] }); draw();
      } }, tr('rv.38')), 'Notification' in window ? h('button', { class: 'btn', onclick: async () => { const r = await Notification.requestPermission(); await saveSettings({ notifications: r === 'granted' }); draw(); } }, s.notifications ? [icon('check'), tr('rv.39')] : [icon('bell'), tr('rv.40')]) : null));
  };
  await draw(); return box;
        }
