// One practice page: quiz + spaced-repetition review in a single, simple flow.
import { icon } from '../../components/icons.js';
import { h, clear, notice, spinner } from '../dom.js';
import { sample, arNum, arWords } from '../utils.js';
import { getLists, dueCounts, termsOfLists, dueQueue, getSettings, saveSettings, smartDueQueue } from '../store.js';
import { buildQuestions, REVIEW_KINDS, QUIZ_KINDS, termsWithoutMeaning } from '../quizEngine.js';
import { runSession, filterQuestions, prepareQuestions } from '../../components/quizRunner.js';
import { speechSupported } from '../../services/speechService.js';
import { startReview, sourceTerms } from './review.js';
import { t as tr, num } from '../i18n.js';

export async function render(host, { params }) {
  const lists = await getLists(); const area = h('div', {});
  host.append(h('div', { class: 'page-head' }, h('div', { class: 'grow' }, h('h1', {}, [icon('quiz'), tr('pr.1')]), h('p', { class: 'muted' }, tr('pr.2')))), area);
  if (params.auto) {
    const { getSettings } = await import('../store.js'); const sc = (await getSettings()).reviewSchedules.find((s) => s.id === params.auto);
    if (sc) return startReview(area, { count: sc.count, minutes: sc.minutes, source: 'due', listIds: sc.listIds.length ? sc.listIds : null });
  }
  if (params.mode === 'today') return startReview(area, { count: 20, minutes: 3, source: 'today' });
  // من الإشعار: «عندك N كلمة مستحقة» بيفتح مراجعة المستحق على طول، بحجم الجلسة اللي على قد المستحق.
  if (params.due) { const st = await getSettings(); return startReview(area, { count: 0, minutes: 0, source: 'due', listIds: null, model: st.smartOrder !== false }); }
  // «٦٠ ثانية»: ٥ كلمات مستحقة بس، بنفس محرك المراجعة، بمؤقّت دقيقة. لو مفيش مستحق بنقول له خلص.
  if (params.quick) {
    const due = (await dueQueue(null, 5)).queue;
    if (!due.length) { area.append(notice(tr('pr.3'), 'ok'), h('a', { class: 'btn primary', href: '#/' }, tr('pr.4'))); return; }
    return startReview(area, { count: 5, minutes: 1, source: 'due', onExit: () => { location.hash = '#/'; } });
  }
  if (params.terms) return startReview(area, { count: 30, minutes: 0, source: 'custom', listIds: params.terms.split('|').filter(Boolean).slice(0, 60) });
  if (params.mode === 'type') return startReview(area, { count: 10, minutes: 0, source: 'learning', kinds: ['recall'] });
  if (params.mode === 'exam') {
    area.append(spinner(tr('pr.5'))); const pool = await termsOfLists(null);
    const qs = await buildQuestions({ terms: sample(pool, 10), count: 10, kinds: QUIZ_KINDS, oneEach: true, hasAudio: speechSupported() }); clear(area);
    // العنوان بيتحسب من الأسئلة اللي هتتعرض فعلًا (بعد فلتر الجلسة)، مش من اللي اتبنى.
    const ready = prepareQuestions(qs);
    if (ready.length < 3) { area.append(notice(tr('pr.6'), 'warn')); return; }
    area.append(h('p', { class: 'muted' }, tr('pr.exam_head', { n: ready.length }))); const sub = h('div', {}); area.append(sub);
    // العنوان فوق بيقول «امتحان: N أسئلة» خلاص، فتكرار كلمة «امتحان» في سطر الحالة كان بيدخل
    // في نفس السطر مع العدّاد والمؤقّت ويتقصّ على الموبايل («امـ...»). سطر الحالة بقى العدّاد + المؤقّت بس.
    return runSession(sub, ready, { kind: 'quiz', title: '', timeLimitSec: 300, listIds: [], onExit: () => { location.hash = '#/progress'; } });
  }
  if (params.term) { // "Quiz this word": a few different questions about one word
    area.append(spinner(tr('pr.8')));
    const qs = await buildQuestions({ terms: [params.term], count: 3, kinds: REVIEW_KINDS, hasAudio: speechSupported() }); clear(area);
    if (!qs.length) { area.append(notice(tr('pr.9'), 'warn')); return; }
    const sub = h('div', {}); area.append(sub); return runSession(sub, qs, { kind: 'quiz', title: params.term, listIds: [], onExit: () => { location.hash = '#/progress'; } });
  }
  const all = await termsOfLists(null);
  if (!all.length) {
    area.append(h('div', { class: 'card empty-state' },
      h('div', { class: 'empty-ico' }, icon('quiz')),
      h('h3', {}, tr('pr.10')),
      h('p', { class: 'muted' }, tr('pr.11')),
      h('div', { class: 'row gap wrap center-row' }, h('a', { class: 'btn primary', href: '#/' }, [icon('search'), tr('pr.12')]), h('a', { class: 'btn', href: '#/scan' }, [icon('doc'), tr('pr.13')]))));
    return;
  }
  const dc = await dueCounts(null); const learning = (await sourceTerms('learning', null)).length;
  const defSource = dc.due + dc.fresh > 0 ? 'due' : (learning ? 'learning' : 'all');
  const avail = defSource === 'due' ? dc.due + dc.fresh : defSource === 'learning' ? learning : all.length;
  const sourceSel = h('select', { class: 'input', 'aria-label': tr('pr.14') },
    h('option', { value: 'due' }, tr('pr.src_due', { n: dc.due + dc.fresh })), h('option', { value: 'learning' }, tr('pr.src_learning', { n: learning })), h('option', { value: 'all' }, tr('pr.src_all', { n: all.length })), h('option', { value: 'learned' }, tr('pr.15')), h('option', { value: 'lists' }, tr('pr.16')));
  const listChecks = h('div', { class: 'checks', hidden: true }, h('p', { class: 'muted small' }, tr('pr.17')), lists.map((l) => h('label', { class: 'check-inline' }, h('input', { type: 'checkbox', value: l.id }), `${l.name} (${num(l.terms.length)})`)));
  sourceSel.value = defSource; sourceSel.addEventListener('change', () => (listChecks.hidden = sourceSel.value !== 'lists'));
  const countSel = h('select', { class: 'input', 'aria-label': tr('pr.18') }, [5, 10, 15, 20, 30].map((n) => h('option', { value: n }, tr('pr.count_n', { n }))));
  countSel.value = avail && avail < 10 ? '5' : '10';
  const timeSel = h('select', { class: 'input', 'aria-label': tr('pr.19') }, h('option', { value: 0 }, tr('pr.20')), [5, 10, 15].map((m) => h('option', { value: m }, tr('pr.minutes', { n: m }))));
  const err = h('div', {});
  // الترتيب الذكي: معاد التكرار المتباعد نفسه ما بيتغيّرش، الترتيب بس — والمستخدم يقدر يقفله.
  const settings = await getSettings();
  const smartChk = h('input', { type: 'checkbox', checked: settings.smartOrder !== false, 'aria-label': tr('rv.smart_order'), onchange: (e) => saveSettings({ smartOrder: !!e.target.checked }) });
  const restorePage = (key) => { clear(host); render(host, { params: {} }).then(() => { if (key) host.prepend(notice(tr(key), 'warn')); }); };
  const go = (over = {}) => {
    clear(err); const source = over.source || sourceSel.value; const chosen = [...listChecks.querySelectorAll('input:checked')].map((i) => i.value);
    if (source === 'lists' && !chosen.length) { err.append(notice(tr('pr.22'), 'warn')); return; }
    // الزر الأساسي في صفحة «تمرين» بيتحسب «تمرين» في «تقدّمي»، مش «مراجعة»: قبل كده كان بيدخل تحت
    // المراجعة فـ«تمارين خلصتها» كان بيفضل صفر. جلسات المستحق/اليوم/المؤقّت (من الإشعار أو الأوضاع) بتفضل «مراجعة».
    // لو الجلسة ما اتكوّنتش (مفيش ولا سؤال)، الصفحة بترجع لكروتها وأوضاعها زي ما كانت + سبب واضح،
    // بدل ما تفضل شاشة فاضية والمستخدم مش قادر يدخل أي وضع تاني.
    startReview(area, { count: over.count || +countSel.value, minutes: +timeSel.value, source, listIds: source === 'lists' ? chosen : (over.listIds || null), model: smartChk.checked, kind: 'quiz', minQuestions: 2, onEmpty: restorePage, prebuilt: (!cfgTouched && source === defSource && !over.listIds && source !== 'lists') ? prebuilt : null });
  };
  // حجم الجلسة = مستحق + جديد لحد ٣٠، عشان رقم «مستحقة النهاردة» والزر والجلسة يقولوا نفس الحاجة
  // (قبل كده كان بياخد المستحق بس لما يكون فيه مستحق).
  // عدد الأسئلة الحقيقي: بنشيل الكلمات اللي ملهاش تعريف محفوظ على الجهاز قبل ما نعدّ،
  // عشان رقم الزر يساوي عدد أسئلة الجلسة فعلًا (قبل كده الزر كان بيوعد بـ٣٠ والجلسة تطلع ٢٧).
  const poolQ = await smartDueQueue(null, 0, { model: false }).catch(() => ({ queue: [] }));
  const pool0 = poolQ.queue || [];
  const noDef0 = await termsWithoutMeaning(pool0).catch(() => []);
  const usableN = Math.max(0, pool0.length - noDef0.length);
  // العدد اللي الزر بيقوله لازم يساوي اللي الجلسة بتسلّمه فعلًا: بنبني عيّنة من نفس المصدر
  // وبنعدّ الأسئلة القابلة للحل (المحرّك بيشيل كلمات بلا تعريف أو حساسة، فالتقدير لوحده بيكدب).
  let startN = usableN || Math.min(10, Math.max(1, avail));
  let prebuilt = null; // نفس الأسئلة اللي اتعدّت للزر — الجلسة بتستخدمها زي ما هي عشان الرقمين يتطابقوا
  try {
    // نفس ترتيب الجلسة بالظبط: الجلسة بتاخد الطابور بـmodel حسب «الترتيب الذكي»،
    // فلو حسبنا العيّنة بترتيب تاني الرقم بيختلف عن اللي هيتسلّم.
    const smartDefault = (await getSettings()).smartOrder !== false;
    const pvQ = await smartDueQueue(null, 0, { model: smartDefault }).catch(() => ({ queue: pool0 }));
    const pvPool = (pvQ && pvQ.queue && pvQ.queue.length) ? pvQ.queue : pool0;
    const pv = await buildQuestions({ terms: pvPool.slice(0, Math.min(pvPool.length, 60)), kinds: REVIEW_KINDS, oneEach: true, hasAudio: speechSupported() });
    // الجلسة بتشيل كمان الأسئلة اللي إجابتها مش بين الخيارات، فبنعدّ بعد نفس الفلتر
    // وإلا الزر يوعد برقم والجلسة تسلّم أقل.
    const usable = filterQuestions(pv || [], []);
    if (usable.length) { startN = usable.length; prebuilt = usable; }
  } catch { /* التقدير القديم أحسن من صفر */ }
  // لو عدد أسئلة الجلسة أقل من عدد الكلمات (كلمات من غير تعريف محفوظ)، الزر بيقول النسبة
  // «١٠ من ١٣» بدل ما يوعد برقم الجلسة غلط. ولما الرقمين يتساووا بيرجع «١٣ كلمة».
  const poolTotal = (dc.due + dc.fresh) || pool0.length; // المستنياك كله، مش سقف الجلسة (٣٠ قاعدة داخلية)
  const startLabel = (n, ratio = true) => { const shown = Math.min(n, poolTotal || n); return [icon('play'), ratio && poolTotal > shown ? tr('pr.start_btn_of', { n: shown, m: num(poolTotal) }) : tr('pr.start_btn', { n: shown })]; };
  // الزر الكبير بيمشي على آخر إعدادات اتظبطت في «ظبّط الجلسة» (مصدر/قايمة/عدد/وقت). طول ما المستخدم
  // ما غيّرش حاجة بيفضل على الافتراضي الذكي، وأول ما يغيّر أي حاجة الزر بيبقى هو «ابدأ بالإعدادات دي».
  let cfgTouched = false;
  const refreshHero = () => { heroBtn.replaceChildren(...(cfgTouched ? startLabel(+countSel.value, false) : startLabel(startN, true))); };
  const markTouched = () => { cfgTouched = true; refreshHero(); };
  const heroBtn = h('button', { class: 'btn primary wide big', onclick: () => (cfgTouched ? go() : go({ source: defSource, count: startN })) }, startLabel(startN, true));
  sourceSel.addEventListener('change', markTouched);
  countSel.addEventListener('change', markTouched);
  timeSel.addEventListener('change', markTouched);
  listChecks.addEventListener('change', markTouched);
  const waiting = dc.due + dc.fresh;
  const modeTile = (href, ic, title, sub) => h('a', { class: 'mode-tile', href }, h('span', { class: 'q-ico' }, icon(ic)), h('span', { class: 'mt-t' }, title), h('small', { class: 'muted' }, sub));

  area.append(
    h('section', { class: 'card practice-hero' },
      h('div', { class: 'ph-top' },
        h('div', { class: 'ph-num' }, num(waiting)),
        h('div', { class: 'ph-txt' }, h('strong', {}, waiting ? tr('pr.23') : tr('pr.24')),
          h('span', { class: 'muted small' }, tr('pr.due_line', { due: num(dc.due), fresh: num(dc.fresh), learning: num(learning) })))),
      heroBtn,
      h('label', { class: 'check-inline' }, smartChk, ' ' + tr('rv.smart_order')),
      // الشرح الطويل بيتفتح عند الطلب: كان ٤ سطور بتزق أزرار الأوضاع تحت الشاشة.
      h('details', { class: 'mini-help' }, h('summary', {}, tr('pr.smart_why')), h('p', { class: 'muted small' }, tr('rv.smart_order_hint'))),
      err),
    h('div', { class: 'mode-grid' },
      modeTile('#/challenge', 'sparkles', tr('pr.25'), tr('pr.26')),
      modeTile('#/quiz?mode=type', 'keyboard', tr('pr.27'), tr('pr.28')),
      modeTile('#/quiz?mode=exam', 'clock', tr('pr.7'), tr('pr.29')),
      modeTile('#/quiz?mode=today', 'moon', tr('pr.30'), tr('pr.31'))),
    h('details', { class: 'card' }, h('summary', {}, [icon('sliders'), tr('pr.32')]),
      h('label', {}, tr('pr.14'), sourceSel), listChecks, h('label', {}, tr('pr.18'), countSel), h('label', {}, tr('pr.19'), timeSel),
      h('button', { class: 'btn wide', onclick: () => go() }, tr('pr.33'))),
    h('p', { class: 'muted small center' }, tr('pr.34')));
  if (params.list) { sourceSel.value = 'lists'; listChecks.hidden = false; listChecks.querySelectorAll('input').forEach((i) => (i.checked = i.value === params.list)); go(); }
}
