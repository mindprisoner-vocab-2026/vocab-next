import { icon } from './icons.js';
import { h, ar, clear } from '../js/dom.js';
import { speak, speechSupported } from '../services/speechService.js';
import { recordAnswer, saveResult } from '../js/store.js';
import { fmtDuration } from '../js/utils.js';

// Runs a list of questions inside `host`. Stops at the last question or when timeLimitSec runs out (whichever is first).
export function runSession(host, questions, { kind = 'quiz', title = '', timeLimitSec = 0, listIds = [], onExit } = {}) {
  let idx = 0, correct = 0; const wrong = []; const started = Date.now(); let finished = false, answered = false, timer;
  const timerEl = h('span', { class: 'timer', role: 'timer', 'aria-label': 'Time left' });
  const tick = () => { const left = Math.max(0, timeLimitSec - (Date.now() - started) / 1000); clear(timerEl); timerEl.append(icon('clock'), ' ' + fmtDuration(left)); if (left <= 0) finish(true); };
  if (timeLimitSec) { tick(); timer = setInterval(tick, 500); }
  const onKey = (e) => {
    if (finished || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (/^[1-4]$/.test(e.key) && !answered) host.querySelectorAll('.option')[+e.key - 1]?.click();
    else if (e.key === 'Enter' && answered) host.querySelector('#next-btn')?.click();
  };
  document.addEventListener('keydown', onKey);
  const cleanup = () => { clearInterval(timer); document.removeEventListener('keydown', onKey); };

  function show() {
    if (finished) return; answered = false; clear(host);
    const q = questions[idx]; const feedback = h('div', { class: 'feedback', 'aria-live': 'polite' }); const next = h('div', {});
    const done = (ok, chosenText) => {
      if (answered || finished) return; answered = true; if (ok) correct++; else wrong.push(q.term);
      recordAnswer(q.term, ok);
      feedback.className = 'feedback ' + (ok ? 'ok' : 'bad');
      clear(feedback); feedback.append(...(ok ? [icon('check'), ' Correct!'] : [icon('x'), ' Not quite. Answer: ' + q.answerText + (q.reveal ? ` (“${q.reveal}”)` : '')]));
      if (q.example) feedback.append(h('div', { class: 'q-example', dir: 'ltr', lang: 'en' }, q.example));
      next.append(h('button', { class: 'btn primary wide', id: 'next-btn', onclick: () => { idx++; idx >= questions.length ? finish(false) : show(); } }, idx + 1 >= questions.length ? 'Finish' : 'Next ›'));
      if (!q.free) host.querySelector('#next-btn')?.focus();
      setTimeout(() => { try { next.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch { /* older browsers */ } }, 60);
    };
    let body;
    if (q.free) {
      const input = h('input', { class: 'input', type: 'text', autocomplete: 'off', autocapitalize: 'none', 'aria-label': 'Your answer', placeholder: 'Type your answer' });
      const submit = () => { if (answered) return; const ok = input.value.trim().toLowerCase() === q.answerText.toLowerCase(); input.disabled = true; done(ok, input.value); };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.stopPropagation(); submit(); } });
      body = h('div', {}, h('p', { class: 'muted' }, 'Hint: ' + q.hint), input, h('button', { class: 'btn primary wide', onclick: submit }, 'Check'));
      setTimeout(() => input.focus(), 50);
    } else {
      body = h('div', { class: 'options' + (q.options.some((o) => o.img) ? ' img-options' : '') }, q.options.map((o, i) => {
        const b = h('button', { class: 'option', 'aria-label': `Option ${i + 1}: ${o.text || 'picture'}`, onclick: () => {
          if (answered) return; host.querySelectorAll('.option').forEach((x, j) => { x.disabled = true; if (q.options[j].correct) x.classList.add('right'); });
          if (!o.correct) b.classList.add('wrongpick'); done(o.correct, o.text);
        } }, h('span', { class: 'num' }, i + 1), o.img ? h('img', { src: o.img, alt: 'Picture option ' + (i + 1) }) : (o.ar ? ar(o.text) : h('span', {}, o.text)));
        return b;
      }));
    }
    host.append(
      h('div', { class: 'quiz-top' }, h('span', { class: 'muted' }, `${title ? title + ' · ' : ''}Question ${idx + 1} of ${questions.length}`), timeLimitSec ? timerEl : null),
      h('div', { class: 'progress-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': questions.length, 'aria-valuenow': idx }, h('div', { style: `width:${(idx / questions.length) * 100}%` })),
      h('div', { class: 'card q-card' }, h('span', { class: 'badge' }, q.label), h('h2', { class: 'q-prompt' }, q.prompt),
        q.arabic ? h('div', { class: 'short-ar big' }, ar(q.arabic)) : null, q.sentence ? h('p', { class: 'q-sentence' }, q.sentence) : null,
        q.audio || q.speak ? h('button', { class: 'btn', 'aria-label': 'Play audio', onclick: () => speak(q.audio || q.speak, 'us', {}) }, [icon('volume'), ' ' + (speechSupported() ? 'Play' : 'Play (not supported)')]) : null,
        body, feedback, next));
    if (q.audio) setTimeout(() => speak(q.audio, 'us', {}), 250);
  }

  async function finish(timeUp) {
    if (finished) return; finished = true; cleanup(); clear(host);
    const answeredCount = idx + (answered ? 1 : 0); const total = Math.min(answeredCount, questions.length); const wrongN = total - correct;
    const durationSec = Math.round((Date.now() - started) / 1000); const acc = total ? Math.round((correct / total) * 100) : 0;
    const need = [...new Set(wrong)];
    if (total) await saveResult({ kind, total, correct, durationSec, wrongTerms: need, listIds });
    const stat = (n, l) => h('div', { class: 'stat' }, h('div', { class: 'stat-n' }, n), h('div', { class: 'muted' }, l));
    host.append(h('div', { class: 'card results' }, h('h2', {}, timeUp ? "Time's up!" : (acc >= 80 ? 'Great job!' : 'Session complete')),
      h('div', { class: 'stats-grid' }, stat(`${correct}/${total}`, 'Score'), stat(correct, 'Correct'), stat(wrongN, 'Wrong'), stat(acc + '%', 'Accuracy')),
      h('p', { class: 'muted' }, 'Study time: ' + fmtDuration(durationSec)),
      need.length ? h('div', {}, h('h3', {}, 'Words that need review'), h('div', { class: 'row gap wrap' }, need.map((t) => h('a', { class: 'badge link', href: '#/word/' + encodeURIComponent(t) }, t)))) : h('p', {}, total ? 'No mistakes. Nothing to review.' : 'No questions were answered.'),
      h('div', { class: 'row gap wrap' }, h('button', { class: 'btn primary', onclick: () => onExit?.() }, 'Done'))));
  }
  show();
  return { stop: () => { finished = true; cleanup(); } };
}
