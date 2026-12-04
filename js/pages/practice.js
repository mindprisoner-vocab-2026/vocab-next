// One practice page: quiz + spaced-repetition review in a single, simple flow.
import { icon } from '../../components/icons.js';
import { h, clear, notice, spinner } from '../dom.js';
import { sample, arNum, arWords } from '../utils.js';
import { getLists, dueCounts, termsOfLists, dueQueue } from '../store.js';
import { buildQuestions, REVIEW_KINDS, QUIZ_KINDS } from '../quizEngine.js';
import { runSession } from '../../components/quizRunner.js';
import { speechSupported } from '../../services/speechService.js';
import { startReview, sourceTerms } from './review.js';

export async function render(host, { params }) {
  const lists = await getLists(); const area = h('div', {});
  host.append(h('div', { class: 'page-head' }, h('div', { class: 'grow' }, h('h1', {}, [icon('quiz'), 'تمرين']), h('p', { class: 'muted' }, 'دقايق كل يوم كفاية.'))), area);
  if (params.auto) {
    const { getSettings } = await import('../store.js'); const sc = (await getSettings()).reviewSchedules.find((s) => s.id === params.auto);
    if (sc) return startReview(area, { count: sc.count, minutes: sc.minutes, source: 'due', listIds: sc.listIds.length ? sc.listIds : null });
  }
  if (params.mode === 'today') return startReview(area, { count: 20, minutes: 3, source: 'today' });
  // «٦٠ ثانية»: ٥ كلمات مستحقة بس، بنفس محرك المراجعة، بمؤقّت دقيقة. لو مفيش مستحق بنقول له خلص.
  if (params.quick) {
    const due = (await dueQueue(null, 5)).queue;
    if (!due.length) { area.append(notice('خلصت المستحق النهاردة.', 'ok'), h('a', { class: 'btn primary', href: '#/' }, 'رجوع للرئيسية')); return; }
    return startReview(area, { count: 5, minutes: 1, source: 'due', onExit: () => { location.hash = '#/'; } });
  }
  if (params.terms) return startReview(area, { count: 30, minutes: 0, source: 'custom', listIds: params.terms.split('|').filter(Boolean).slice(0, 60) });
  if (params.mode === 'type') return startReview(area, { count: 10, minutes: 0, source: 'learning', kinds: ['recall'] });
  if (params.mode === 'exam') {
    area.append(spinner('بنجهز الامتحان…')); const pool = await termsOfLists(null);
    const qs = await buildQuestions({ terms: sample(pool, 10), count: 10, kinds: QUIZ_KINDS, oneEach: true, hasAudio: speechSupported() }); clear(area);
    if (qs.length < 3) { area.append(notice('محتاج ٣ كلمات محفوظة على الأقل عشان تعمل امتحان.', 'warn')); return; }
    area.append(h('p', { class: 'muted' }, `امتحان: ${arNum(qs.length)} أسئلة · ٥ دقايق`)); const sub = h('div', {}); area.append(sub);
    return runSession(sub, qs, { kind: 'quiz', title: 'امتحان', timeLimitSec: 300, listIds: [], onExit: () => { location.hash = '#/progress'; } });
  }
  if (params.term) { // "Quiz this word": a few different questions about one word
    area.append(spinner('بنجهز…'));
    const qs = await buildQuestions({ terms: [params.term], count: 3, kinds: REVIEW_KINDS, hasAudio: speechSupported() }); clear(area);
    if (!qs.length) { area.append(notice('لسه مقدرتش أجهز أسئلة للكلمة دي. افتح الكلمة مرة وانت متصل وبعدين جرب تاني.', 'warn')); return; }
    const sub = h('div', {}); area.append(sub); return runSession(sub, qs, { kind: 'quiz', title: params.term, listIds: [], onExit: () => { location.hash = '#/progress'; } });
  }
  const all = await termsOfLists(null);
  if (!all.length) {
    area.append(h('div', { class: 'card empty-state' },
      h('div', { class: 'empty-ico' }, icon('quiz')),
      h('h3', {}, 'لسه مفيش كلمات تتمن عليها'),
      h('p', { class: 'muted' }, 'دوّر على كلمة وضيفها لقايمة، أو الصق نص في «نص» واحفظ الكلمات اللي تعجبك.'),
      h('div', { class: 'row gap wrap center-row' }, h('a', { class: 'btn primary', href: '#/' }, [icon('search'), 'دوّر على كلمة']), h('a', { class: 'btn', href: '#/scan' }, [icon('doc'), 'افتح نص']))));
    return;
  }
  const dc = await dueCounts(null); const learning = (await sourceTerms('learning', null)).length;
  const defSource = dc.due + dc.fresh > 0 ? 'due' : (learning ? 'learning' : 'all');
  const avail = defSource === 'due' ? dc.due + dc.fresh : defSource === 'learning' ? learning : all.length;
  const sourceSel = h('select', { class: 'input', 'aria-label': 'كلمات إيه' },
    h('option', { value: 'due' }, `مستحقة النهاردة وجديدة (${dc.due + dc.fresh})`), h('option', { value: 'learning' }, `كل كلماتي اللي بتعلمها (${learning})`), h('option', { value: 'all' }, `كل كلماتي (${all.length})`), h('option', { value: 'learned' }, 'الكلمات اللي اتعلمتها (مراجعة)'), h('option', { value: 'lists' }, 'قوايم معينة…'));
  const listChecks = h('div', { class: 'checks', hidden: true }, h('p', { class: 'muted small' }, 'علّم على القوايم اللي عايزها.'), lists.map((l) => h('label', { class: 'check-inline' }, h('input', { type: 'checkbox', value: l.id }), `${l.name} (${l.terms.length})`)));
  sourceSel.value = defSource; sourceSel.addEventListener('change', () => (listChecks.hidden = sourceSel.value !== 'lists'));
  const countSel = h('select', { class: 'input', 'aria-label': 'كام كلمة' }, [5, 10, 15, 20, 30].map((n) => h('option', { value: n }, `${n} كلمة`)));
  countSel.value = avail && avail < 10 ? '5' : '10';
  const timeSel = h('select', { class: 'input', 'aria-label': 'الوقت' }, h('option', { value: 0 }, 'من غير وقت'), [5, 10, 15].map((m) => h('option', { value: m }, m + ' دقايق')));
  const err = h('div', {});
  const go = (over = {}) => {
    clear(err); const source = over.source || sourceSel.value; const chosen = [...listChecks.querySelectorAll('input:checked')].map((i) => i.value);
    if (source === 'lists' && !chosen.length) { err.append(notice('علّم على قايمة واحدة على الأقل.', 'warn')); return; }
    startReview(area, { count: over.count || +countSel.value, minutes: +timeSel.value, source, listIds: source === 'lists' ? chosen : (over.listIds || null) });
  };
  const startN = Math.min(10, Math.max(1, avail));
  const waiting = dc.due + dc.fresh;
  const modeTile = (href, ic, title, sub) => h('a', { class: 'mode-tile', href }, h('span', { class: 'q-ico' }, icon(ic)), h('span', { class: 'mt-t' }, title), h('small', { class: 'muted' }, sub));

  area.append(
    h('section', { class: 'card practice-hero' },
      h('div', { class: 'ph-top' },
        h('div', { class: 'ph-num' }, String(waiting)),
        h('div', { class: 'ph-txt' }, h('strong', {}, waiting ? 'كلمة مستنياك' : 'مفيش حاجة مستحقة دلوقتي'),
          h('span', { class: 'muted small' }, `${arNum(dc.due)} مستحقة · ${arNum(dc.fresh)} جديدة · ${arNum(learning)} لسه بتتعلم`))),
      h('button', { class: 'btn primary wide big', onclick: () => go({ source: defSource, count: startN }) }, [icon('play'), `ابدأ التمرين · ${arWords(startN)}`]),
      err),
    h('div', { class: 'mode-grid' },
      modeTile('#/challenge', 'sparkles', 'تحدي اليوم', '٥ أسئلة سريعة'),
      modeTile('#/quiz?mode=type', 'keyboard', 'اكتب الكلمة', 'افتكرها من دماغك'),
      modeTile('#/quiz?mode=exam', 'clock', 'امتحان', 'أسئلة من كلماتك · ٥ دقايق'),
      modeTile('#/quiz?mode=today', 'moon', 'مراجعة قبل النوم', 'كلمات النهاردة')),
    h('details', { class: 'card' }, h('summary', {}, [icon('sliders'), 'ظبّط الجلسة']),
      h('label', {}, 'كلمات إيه', sourceSel), listChecks, h('label', {}, 'كام كلمة', countSel), h('label', {}, 'الوقت', timeSel),
      h('button', { class: 'btn wide', onclick: () => go() }, 'ابدأ بالإعدادات دي')),
    h('p', { class: 'muted small center' }, 'الأسئلة بتخلط معاني وجمل وصور وسماع وكتابة. كل إجابة بتحدّث مواعيد المراجعة، فكل كلمة بترجع في وقتها.'));
  if (params.list) { sourceSel.value = 'lists'; listChecks.hidden = false; listChecks.querySelectorAll('input').forEach((i) => (i.checked = i.value === params.list)); go(); }
}
