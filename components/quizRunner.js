import { icon } from './icons.js';
import { h, ar, clear } from '../js/dom.js';
import { speak, speechSupported } from '../services/speechService.js';
import { remoteLang } from '../services/ttsAudio.js';
import { recordAnswer, saveResult } from '../js/store.js';
import { fmtDuration, arNum, iso } from '../js/utils.js';
import { t as tr, num } from '../js/i18n.js';

// Runs a list of questions inside `host`. Stops at the last question or when timeLimitSec runs out (whichever is first).
export function runSession(host, questions, { kind = 'quiz', title = '', timeLimitSec = 0, listIds = [], onExit } = {}) {
  let idx = 0, correct = 0; const wrong = []; const started = Date.now(); let finished = false, answered = false, timer;
  const timerEl = h('span', { class: 'timer', role: 'timer', 'aria-label': tr('qr.1') });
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
      clear(feedback);
      // الجملة اللي فيها الإجابة بتتحط في سطر لوحدها باتجاه لاتيني: لو دخلت جوه الجملة العربي
      // الأقواس والنقطة بتتنقل مكانها (bidi) والقوس بيلخبط سطر الإجابة نفسه.
      if (ok) feedback.append(icon('check'), tr('qr.2'));
      else { feedback.append(icon('x'), tr('qr.wrong_answer', { answer: iso(q.answerText) }));
        if (q.reveal) feedback.append(h('div', { class: 'q-example', dir: 'ltr', lang: 'en' }, `“${q.reveal}”`)); }
      if (q.example) feedback.append(h('div', { class: 'q-example', dir: 'ltr', lang: 'en' }, q.example));
      next.append(h('button', { class: 'btn primary wide', id: 'next-btn', onclick: () => { idx++; idx >= questions.length ? finish(false) : show(); } }, idx + 1 >= questions.length ? tr('qr.4') : tr('qr.5')));
      if (!q.free) host.querySelector('#next-btn')?.focus();
      setTimeout(() => { try { next.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch { /* older browsers */ } }, 60);
    };
    let body;
    if (q.free) {
      const input = h('input', { class: 'input', type: 'text', autocomplete: 'off', autocapitalize: 'none', 'aria-label': tr('qr.6'), placeholder: tr('qr.7') });
      const submit = () => { if (answered) return; const ok = input.value.trim().toLowerCase() === q.answerText.toLowerCase(); input.disabled = true; done(ok, input.value); };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.stopPropagation(); submit(); } });
      body = h('div', {}, h('p', { class: 'muted' }, tr('qr.hint', { hint: iso(q.hint) })), input, h('button', { class: 'btn primary wide', onclick: submit }, tr('qr.9')));
      setTimeout(() => input.focus(), 50);
    } else {
      body = h('div', { class: 'options' + (q.options.some((o) => o.img) ? ' img-options' : '') }, q.options.map((o, i) => {
        const b = h('button', { class: 'option', 'aria-label': tr('qr.option_aria', { n: i + 1, text: o.text || tr('qr.10') }), onclick: () => {
          if (answered) return; host.querySelectorAll('.option').forEach((x, j) => { x.disabled = true; if (q.options[j].correct) x.classList.add('right'); });
          if (!o.correct) b.classList.add('wrongpick'); done(o.correct, o.text);
        } }, h('span', { class: 'num' }, arNum(i + 1)), o.img ? h('img', { src: o.img, alt: tr('qr.img_alt', { n: i + 1 }) }) : (o.ar ? ar(o.text) : h('span', { dir: 'ltr', lang: 'en', style: 'text-align:start' }, o.text)));
        return b;
      }));
    }
    host.append(
      h('div', { class: 'quiz-top' }, h('span', { class: 'muted' }, (title ? title + ' · ' : '') + tr('qr.progress', { n: idx + 1, total: num(questions.length) })), timeLimitSec ? timerEl : null),
      h('div', { class: 'progress-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': questions.length, 'aria-valuenow': idx }, h('div', { style: `width:${(idx / questions.length) * 100}%` })),
      h('div', { class: 'card q-card' }, h('span', { class: 'badge' }, q.label), h('h2', { class: 'q-prompt' }, q.prompt),
        q.arabic ? h('div', { class: 'short-ar big' }, ar(q.arabic)) : null, q.sentence ? h('p', { class: 'q-sentence' }, q.sentence) : null,
        q.audio || q.speak ? h('button', { class: 'btn', 'aria-label': tr('qr.12'), onclick: () => speak(q.audio || q.speak, 'us', {}) }, [icon('volume'), ' ' + (speechSupported() || !!remoteLang('en') ? tr('qr.13') : tr('qr.14'))]) : null,
        body, feedback, next));
    if (q.audio) setTimeout(() => speak(q.audio, 'us', {}), 250);
    // أول رسم: آخر اختيار يتظبط في الشاشة فوق شريط التابات، عشان ما يتخبطش وهو مش شايفه
    if (!q.free) setTimeout(() => { const os = host.querySelectorAll('.option'); const last = os[os.length - 1]; if (last && last.getBoundingClientRect().bottom > window.innerHeight - 96) last.scrollIntoView({ block: 'nearest' }); }, 80);
  }

  async function finish(timeUp) {
    if (finished) return; finished = true; cleanup(); clear(host);
    const answeredCount = idx + (answered ? 1 : 0); const total = Math.min(answeredCount, questions.length); const wrongN = total - correct;
    const durationSec = Math.round((Date.now() - started) / 1000); const acc = total ? Math.round((correct / total) * 100) : 0;
    const need = [...new Set(wrong)];
    if (total) await saveResult({ kind, total, correct, durationSec, wrongTerms: need, listIds });
    // الجلسة بتغيّر المستحق: بنرفع الرقم للسيرفر بعدها فورًا عشان إشعار اليوم ما يجيش على كلمات خلصت.
    if (total) import('../services/push.js').then((m) => m.syncReviewMeta()).catch(() => {});
    const stat = (n, l) => h('div', { class: 'stat' }, h('div', { class: 'stat-n' }, n), h('div', { class: 'muted' }, l));
    host.append(h('div', { class: 'card results' }, h('h2', {}, timeUp ? tr('qr.15') : (acc >= 80 ? tr('qr.16') : tr('qr.17'))),
      h('div', { class: 'stats-grid' }, stat(`${arNum(correct)}/${arNum(total)}`, tr('qr.18')), stat(arNum(correct), tr('qr.19')), stat(arNum(wrongN), tr('qr.20')), stat(tr('qr.acc_value', { n: acc }), tr('qr.22'))),
      h('p', { class: 'muted' }, tr('qr.study_time', { time: fmtDuration(durationSec) })),
      need.length ? h('div', {}, h('h3', {}, tr('qr.24')), h('div', { class: 'row gap wrap' }, need.map((t) => h('a', { class: 'badge link', href: '#/word/' + encodeURIComponent(t) }, t)))) : h('p', {}, total ? tr('qr.25') : tr('qr.26')),
      h('div', { class: 'row gap wrap' }, h('button', { class: 'btn primary', onclick: () => onExit?.() }, tr('qr.27')))));
    // مسار المراجعة: بعد ما تخلص، الأدوات الذكية على طول جنب النتيجة.
    host.append(h('section', { class: 'card ai-card' },
      h('h3', {}, [icon('sparkles'), tr('ai.tools_h')]),
      h('p', { class: 'muted small' }, tr('ai.after_lead')),
      h('div', { class: 'row gap wrap' },
        h('a', { class: 'btn', href: '#/writing' }, [icon('doc'), tr('ai.correct')]),
        h('a', { class: 'btn', href: '#/coach' }, [icon('sparkles'), tr('ai.coach')]))));
  }
  show();
  return { stop: () => { finished = true; cleanup(); } };
}
