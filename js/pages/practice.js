// One practice page: quiz + spaced-repetition review in a single, simple flow.
import { icon } from '../../components/icons.js';
import { h, clear, notice, spinner } from '../dom.js';
import { sample } from '../utils.js';
import { getLists, dueCounts, termsOfLists } from '../store.js';
import { buildQuestions, REVIEW_KINDS, QUIZ_KINDS } from '../quizEngine.js';
import { runSession } from '../../components/quizRunner.js';
import { speechSupported } from '../../services/speechService.js';
import { startReview, sourceTerms } from './review.js';

export async function render(host, { params }) {
  const lists = await getLists(); const area = h('div', {});
  host.append(h('div', { class: 'page-head' }, h('div', { class: 'grow' }, h('h1', {}, [icon('quiz'), 'Practice']), h('p', { class: 'muted' }, 'A few minutes a day is enough.'))), area);
  if (params.auto) {
    const { getSettings } = await import('../store.js'); const sc = (await getSettings()).reviewSchedules.find((s) => s.id === params.auto);
    if (sc) return startReview(area, { count: sc.count, minutes: sc.minutes, source: 'due', listIds: sc.listIds.length ? sc.listIds : null });
  }
  if (params.mode === 'today') return startReview(area, { count: 20, minutes: 3, source: 'today' });
  if (params.terms) return startReview(area, { count: 30, minutes: 0, source: 'custom', listIds: params.terms.split('|').filter(Boolean).slice(0, 60) });
  if (params.mode === 'type') return startReview(area, { count: 10, minutes: 0, source: 'learning', kinds: ['recall'] });
  if (params.mode === 'exam') {
    area.append(spinner('Preparing the exam…')); const pool = await termsOfLists(null);
    const qs = await buildQuestions({ terms: sample(pool, 10), count: 10, kinds: QUIZ_KINDS, oneEach: true, hasAudio: speechSupported() }); clear(area);
    if (qs.length < 3) { area.append(notice('You need at least 3 saved words to take an exam.', 'warn')); return; }
    area.append(h('p', { class: 'muted' }, `Exam: ${qs.length} questions · 5 minutes`)); const sub = h('div', {}); area.append(sub);
    return runSession(sub, qs, { kind: 'quiz', title: 'Exam', timeLimitSec: 300, listIds: [], onExit: () => { location.hash = '#/progress'; } });
  }
  if (params.term) { // "Quiz this word": a few different questions about one word
    area.append(spinner('Preparing…'));
    const qs = await buildQuestions({ terms: [params.term], count: 3, kinds: REVIEW_KINDS, hasAudio: speechSupported() }); clear(area);
    if (!qs.length) { area.append(notice('Could not build questions for this word yet. Open the word once while online, then try again.', 'warn')); return; }
    const sub = h('div', {}); area.append(sub); return runSession(sub, qs, { kind: 'quiz', title: params.term, listIds: [], onExit: () => { location.hash = '#/progress'; } });
  }
  const all = await termsOfLists(null);
  if (!all.length) {
    area.append(h('div', { class: 'card empty-state' },
      h('div', { class: 'empty-ico' }, icon('quiz')),
      h('h3', {}, 'No words to practise yet'),
      h('p', { class: 'muted' }, 'Search a word and add it to a list, or paste a text in Document and save the words you want.'),
      h('div', { class: 'row gap wrap center-row' }, h('a', { class: 'btn primary', href: '#/' }, [icon('search'), 'Search a word']), h('a', { class: 'btn', href: '#/scan' }, [icon('doc'), 'Open Document']))));
    return;
  }
  const dc = await dueCounts(null); const learning = (await sourceTerms('learning', null)).length;
  const defSource = dc.due + dc.fresh > 0 ? 'due' : (learning ? 'learning' : 'all');
  const avail = defSource === 'due' ? dc.due + dc.fresh : defSource === 'learning' ? learning : all.length;
  const sourceSel = h('select', { class: 'input', 'aria-label': 'Which words' },
    h('option', { value: 'due' }, `Due today and new (${dc.due + dc.fresh})`), h('option', { value: 'learning' }, `All Learning words (${learning})`), h('option', { value: 'all' }, `All my words (${all.length})`), h('option', { value: 'learned' }, 'Learned words (revise)'), h('option', { value: 'lists' }, 'Only some lists…'));
  const listChecks = h('div', { class: 'checks', hidden: true }, h('p', { class: 'muted small' }, 'Tick the lists you want.'), lists.map((l) => h('label', { class: 'check-inline' }, h('input', { type: 'checkbox', value: l.id }), `${l.name} (${l.terms.length})`)));
  sourceSel.value = defSource; sourceSel.addEventListener('change', () => (listChecks.hidden = sourceSel.value !== 'lists'));
  const countSel = h('select', { class: 'input', 'aria-label': 'How many words' }, [5, 10, 15, 20, 30].map((n) => h('option', { value: n }, n + ' words')));
  countSel.value = avail && avail < 10 ? '5' : '10';
  const timeSel = h('select', { class: 'input', 'aria-label': 'Time limit' }, h('option', { value: 0 }, 'No time limit'), [5, 10, 15].map((m) => h('option', { value: m }, m + ' minutes')));
  const err = h('div', {});
  const go = (over = {}) => {
    clear(err); const source = over.source || sourceSel.value; const chosen = [...listChecks.querySelectorAll('input:checked')].map((i) => i.value);
    if (source === 'lists' && !chosen.length) { err.append(notice('Tick at least one list.', 'warn')); return; }
    startReview(area, { count: over.count || +countSel.value, minutes: +timeSel.value, source, listIds: source === 'lists' ? chosen : (over.listIds || null) });
  };
  const startN = Math.min(10, Math.max(1, avail));
  const waiting = dc.due + dc.fresh;
  const modeTile = (href, ic, title, sub) => h('a', { class: 'mode-tile', href }, h('span', { class: 'q-ico' }, icon(ic)), h('span', { class: 'mt-t' }, title), h('small', { class: 'muted' }, sub));

  area.append(
    h('section', { class: 'card practice-hero' },
      h('div', { class: 'ph-top' },
        h('div', { class: 'ph-num' }, String(waiting)),
        h('div', { class: 'ph-txt' }, h('strong', {}, waiting ? 'words waiting for you' : 'nothing is due right now'),
          h('span', { class: 'muted small' }, `${dc.due} due · ${dc.fresh} new · ${learning} still learning`))),
      h('button', { class: 'btn primary wide big', onclick: () => go({ source: defSource, count: startN }) }, [icon('play'), `Start practice · ${startN} word${startN === 1 ? '' : 's'}`]),
      err),
    h('div', { class: 'mode-grid' },
      modeTile('#/challenge', 'sparkles', 'Daily challenge', '5 quick questions'),
      modeTile('#/quiz?mode=type', 'keyboard', 'Type the word', 'Recall it from memory'),
      modeTile('#/quiz?mode=exam', 'clock', 'Exam', '10 questions · 5 min'),
      modeTile('#/quiz?mode=today', 'moon', 'Bedtime review', "Today's words")),
    h('details', { class: 'card' }, h('summary', {}, [icon('sliders'), 'Customise this session']),
      h('label', {}, 'Which words', sourceSel), listChecks, h('label', {}, 'How many', countSel), h('label', {}, 'Time limit', timeSel),
      h('button', { class: 'btn wide', onclick: () => go() }, 'Start with these settings')),
    h('p', { class: 'muted small center' }, 'Questions mix meanings, sentences, pictures, listening and typing. Every answer updates the review schedule, so each word comes back at the right time.'));
  if (params.list) { sourceSel.value = 'lists'; listChecks.hidden = false; listChecks.querySelectorAll('input').forEach((i) => (i.checked = i.value === params.list)); go(); }
}
