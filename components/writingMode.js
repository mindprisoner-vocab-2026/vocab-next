import { h, clear } from '../js/dom.js';
import { icon } from './icons.js';
import { toast } from './toast.js';
import { openAddToList } from './addToList.js';
import { arNum } from '../js/utils.js';
import { speak, stopSpeaking, speechSupported, getAccent } from '../services/speechService.js';

// Writing practice over the current Document text.
// Two modes: copy (text visible) and dictation (text hidden, sentence by sentence TTS).
// Live per-word green/red marking, optional timer, final time / words-per-minute / accuracy.

const norm = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}'-]/gu, '');
const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

function splitSentences(text) {
  const m = text.match(/[^.!?؟…\n]+(?:[.!?؟…]+["'”’)\]]*|\n|$)/g);
  return (m || [text]).map((s) => s.trim()).filter((s) => norm(s));
}

export function openWritingMode(text) {
  const targetWords = text.split(/\s+/).map(norm).filter(Boolean);
  if (targetWords.length < 3) { toast('النص قصير أوي للكتابة.', 'error'); return; }
  stopSpeaking();
  let timerId = null;
  const overlay = h('div', { class: 'wm-overlay' });
  let onNav = null;
  const close = () => {
    if (timerId) clearInterval(timerId); stopSpeaking(); closeFix(); overlay.remove();
    if (onNav) { window.removeEventListener('hashchange', onNav); window.removeEventListener('pagehide', onNav); onNav = null; }
  };
  // Leaving the page (tab bar, back, any link) must close this overlay, not leave it covering the next page.
  onNav = () => close();
  window.addEventListener('hashchange', onNav);
  window.addEventListener('pagehide', onNav);

  // ---------- correction bubble (tap a wrong word) ----------
  let fixPop = null;
  function onFixDocDown(e) { if (fixPop && !fixPop.contains(e.target)) closeFix(); }
  function closeFix() { fixPop?.remove(); fixPop = null; document.removeEventListener('pointerdown', onFixDocDown, true); }
  function showFix(w) {
    closeFix();
    const pop = h('div', { class: 'wm-fix', dir: 'rtl', role: 'menu' },
      h('div', { class: 'wt-word', dir: 'ltr' }, w.orig),
      h('div', { class: 'row gap' },
        h('button', { class: 'btn small', role: 'menuitem', onclick: () => { if (!speak(w.cmp, getAccent(), {})) toast('النطق مش متاح على الجهاز ده.', 'error'); } }, [icon('volume'), ' نطق']),
        h('button', { class: 'btn small', role: 'menuitem', onclick: () => { closeFix(); openAddToList([w.cmp]); } }, [icon('plus'), ' حفظ'])));
    document.body.append(pop); fixPop = pop;
    const r = w.el.getBoundingClientRect();
    const pw = pop.offsetWidth, ph = pop.offsetHeight;
    pop.style.left = Math.max(8, Math.min(r.left + r.width / 2 - pw / 2, window.innerWidth - pw - 8)) + 'px';
    const above = r.top - ph - 8;
    pop.style.top = (above >= 56 ? above : Math.min(window.innerHeight - ph - 8, r.bottom + 8)) + 'px';
    document.addEventListener('pointerdown', onFixDocDown, true);
  }

  // ---------- setup screen ----------
  let mode = 'copy';
  const durSel = h('select', { class: 'input', 'aria-label': 'مدة التايمر' },
    h('option', { value: '0' }, 'بدون تايمر'), h('option', { value: '60' }, 'دقيقة واحدة'), h('option', { value: '180' }, '٣ دقايق'), h('option', { value: '300' }, '٥ دقايق'));
  const bCopy = h('button', { type: 'button', class: 'btn big wide primary wm-mode', onclick: () => { mode = 'copy'; pick(); } }, [icon('edit'), 'انسخ النص', h('div', { class: 'muted small' }, 'النص ظاهر قدامك وانت بتكتبه')]);
  const bDict = h('button', { type: 'button', class: 'btn big wide wm-mode', onclick: () => {
    if (!speechSupported()) { toast('النطق مش متاح على الجهاز ده، جرب وضع النسخ.', 'error'); return; }
    mode = 'dict'; pick();
  } }, [icon('volume'), 'اكتب من الذاكرة (إملاء)', h('div', { class: 'muted small' }, 'النص مخفي — اسمع كل جملة واكتبها')]);
  function pick() {
    bCopy.classList.toggle('primary', mode === 'copy'); bDict.classList.toggle('primary', mode === 'dict');
  }
  function setup() {
    clear(overlay);
    overlay.append(h('div', { class: 'wm-wrap' },
      h('div', { class: 'wm-top' }, h('h1', {}, [icon('edit'), ' كتابة']), h('button', { class: 'icon-btn', 'aria-label': 'اقفل', onclick: close }, icon('x'))),
      h('p', { class: 'muted' }, `النص فيه ${arNum(targetWords.length)} كلمة. اختار طريقة الكتابة:`),
      h('div', { class: 'wm-modes' }, bCopy, bDict),
      h('label', { class: 'row gap' }, h('span', {}, 'التايمر:'), durSel),
      h('button', { class: 'btn primary wide big', style: 'margin-top:14px', onclick: () => start(mode, +durSel.value) }, [icon('play'), 'ابدأ'])));
    pick();
  }

  // ---------- shared practice scaffolding ----------
  function start(which, durationSec) {
    closeFix();
    let resultsExtra = null;
    const t0 = Date.now(); let done = false;
    let correct = 0, attempted = 0;
    const timeEl = h('strong', {}, durationSec ? fmtTime(durationSec) : '0:00');
    const accEl = h('strong', {}, '—'); const wpmEl = h('strong', {}, '—');
    const finishBtn = h('button', { class: 'btn small', onclick: () => finish(false) }, 'أنهي');
    const stats = h('div', { class: 'wm-stats' }, h('span', {}, '⏱ ', timeEl), h('span', {}, 'الدقة ', accEl), h('span', {}, 'السرعة ', wpmEl), finishBtn);
    const updStats = () => {
      const elapsed = (Date.now() - t0) / 1000;
      timeEl.textContent = durationSec ? fmtTime(Math.max(0, durationSec - elapsed)) : fmtTime(elapsed);
      accEl.textContent = attempted ? Math.round((correct / attempted) * 100) + '%' : '—';
      wpmEl.textContent = elapsed >= 5 && correct ? String(Math.round(correct / (elapsed / 60))) : '—';
    };
    timerId = setInterval(() => {
      updStats();
      if (durationSec && (Date.now() - t0) / 1000 >= durationSec) finish(true);
    }, 1000);
    const finish = (timeUp) => {
      if (done) return; done = true;
      if (timerId) { clearInterval(timerId); timerId = null; }
      stopSpeaking(); updStats();
      const elapsed = (Date.now() - t0) / 1000;
      const acc = attempted ? Math.round((correct / attempted) * 100) : 0;
      const wpm = elapsed > 2 && correct ? Math.round(correct / (elapsed / 60)) : 0;
      clear(overlay);
      overlay.append(h('div', { class: 'wm-wrap' },
        h('div', { class: 'wm-top' }, h('h1', {}, timeUp ? 'الوقت خلص' : [icon('check'), ' خلصت']), h('button', { class: 'icon-btn', 'aria-label': 'اقفل', onclick: close }, icon('x'))),
        resultsExtra,
        resultsExtra ? h('p', { class: 'muted small' }, 'دوس على أي كلمة حمرا تشوف تصحيحها وتسمعها أو تحفظها.') : null,
        h('div', { class: 'card', style: 'text-align:center;display:grid;gap:6px' },
          h('div', { class: 'wm-res', dir: 'rtl' },
            h('span', {}, 'كلمة صح'),
            h('strong', {}, String(correct)),
            h('span', {}, 'من'),
            h('strong', {}, String(attempted))),
          h('p', {}, `الدقة: `, h('strong', {}, acc + '%')),
          h('p', {}, `الوقت: `, h('strong', {}, fmtTime(elapsed))),
          h('p', {}, `السرعة: `, h('strong', {}, arNum(wpm)), ' كلمة/دقيقة')),
        h('div', { class: 'row gap wrap', style: 'margin-top:12px' },
          h('button', { class: 'btn primary', onclick: () => start(which, durationSec) }, [icon('refresh'), 'من الأول']),
          h('button', { class: 'btn', onclick: setup }, 'غيّر الوضع'),
          h('button', { class: 'btn', onclick: close }, 'اقفل'))));
    };
    if (which === 'copy') copyView(stats, updStats, finish, (c, a) => { correct = c; attempted = a; }, (el) => { resultsExtra = el; });
    else dictView(stats, updStats, finish, () => ({ add: (c, a) => { correct += c; attempted += a; } }));
  }

  // ---------- copy mode (inline: he types on the text itself) ----------
  function copyView(stats, updStats, finish, setScore, setExtra) {
    clear(overlay);
    const words = []; // {el, letters[], extra, cmp, typed}
    const target = h('div', { class: 'wm-target wm-inline', lang: 'en' });
    for (const line of text.split(/\r?\n/)) {
      const p = h('p', { style: 'margin:.2em 0' });
      for (const part of line.split(/(\s+)/)) {
        if (!part) continue;
        if (/^\s+$/.test(part) || !norm(part)) { p.append(part); continue; }
        const w = h('span', { class: 'wm-w' });
        const letters = [];
        for (const ch of part) { const ls = h('span', { class: 'wm-l' }, ch); letters.push(ls); w.append(ls); }
        const extra = h('span', { class: 'wm-extra' }); w.append(extra);
        words.push({ el: w, letters, extra, cmp: norm(part), orig: part, chars: [...part], typed: '' });
        p.append(w);
      }
      target.append(p);
    }
    let wi = 0, correct = 0, attempted = 0;
    const typeWord = h('span', { class: 'wm-typebar-w', dir: 'ltr' }, '');
    const typeVal = h('span', { class: 'wm-typebar-v', dir: 'ltr' }, '');
    const syncBar = () => { const w = words[wi]; typeWord.textContent = w ? w.orig : ''; typeVal.textContent = input.value || '—'; };
    const input = h('input', { type: 'text', class: 'wm-ghost', 'aria-label': 'اكتب على النص', lang: 'en', dir: 'ltr', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'none', spellcheck: 'false', enterkeyhint: 'done' });
    const fold = (s) => s.toLowerCase();
    // Keyboards (Gboard/Samsung) can slip invisible chars (zero-width, NBSP) into the value; strip them or every letter shifts red.
    const clean = (s) => s.replace(/[\u200B-\u200D\u2060\uFEFF]/g, '').replace(/\u00A0/g, ' ');
    // Show exactly what HE typed: typed letters replace the target glyphs in place (green correct, red wrong). Untyped letters stay the gray target.
    const paint = (w) => {
      const t = w.typed, c = fold(w.cmp);
      w.letters.forEach((ls, k) => {
        if (k < t.length) {
          ls.textContent = t[k];
          ls.classList.remove('ok', 'bad');
          ls.classList.add(fold(t[k]) === c[k] ? 'ok' : 'bad');
        } else {
          ls.textContent = w.chars[k];
          ls.classList.remove('ok', 'bad');
        }
      });
      clear(w.extra);
      if (t.length > w.letters.length) for (const ch of t.slice(w.letters.length)) w.extra.append(h('span', { class: 'wm-l bad' }, ch));
    };
    const placeInput = () => {
      const w = words[wi]; if (!w) return;
      // position the invisible input over the current word without moving it in the DOM (moving blurs it)
      input.style.left = w.el.offsetLeft + 'px'; input.style.top = w.el.offsetTop + 'px';
      input.style.width = Math.max(w.el.offsetWidth, 24) + 'px'; input.style.height = w.el.offsetHeight + 'px';
      words.forEach((x, k) => x.el.classList.toggle('cur', k === wi));
      syncBar();
      w.el.scrollIntoView({ block: 'nearest' });
    };
    const commit = () => {
      const w = words[wi]; if (!w) return;
      if (!w.typed.trim()) { w.typed = ''; input.value = ''; paint(w); syncBar(); return; }
      attempted++;
      const good = norm(w.typed) === w.cmp;
      if (good) correct++;
      w.el.classList.remove('cur'); w.el.classList.add(good ? 'ok' : 'bad');
      setScore(correct, attempted); updStats();
      wi++;
      if (wi >= words.length) { finish(false); return; }
      words[wi].typed = ''; input.value = ''; paint(words[wi]); placeInput();
    };
    let composing = false;
    const paintLive = () => { const w = words[wi]; if (!w) return; w.typed = clean(input.value); paint(w); };
    const handleInput = () => {
      const w = words[wi]; if (!w) return;
      const v = clean(input.value);
      if (v !== input.value) input.value = v;
      if (/\s/.test(v)) {
        const parts = v.split(/\s+/);
        w.typed = parts[0]; paint(w);
        const rest = parts.slice(1).join(' ').trim();
        commit();
        if (rest && wi < words.length) { words[wi].typed = rest; input.value = rest; paint(words[wi]); if (wi === words.length - 1 && norm(rest) === words[wi].cmp) commit(); }
        return;
      }
      w.typed = v; paint(w);
      if (v.length > w.letters.length) input.style.width = w.el.offsetWidth + 'px';
      if (wi === words.length - 1 && norm(v) === w.cmp) commit();
    };
    // Android keyboards compose whole words (isComposing): paint live while composing, commit only after compositionend / plain input.
    input.addEventListener('compositionstart', () => { composing = true; });
    input.addEventListener('compositionend', () => { composing = false; handleInput(); });
    input.addEventListener('input', (e) => { if (e.isComposing || composing) paintLive(); else handleInput(); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } });
    // Tap a red word to see/hear/save its correction. Delegated on the overlay so it still works
    // after the run, when the text is moved into the results screen.
    overlay.addEventListener('click', (e) => {
      const badEl = e.target.closest && e.target.closest('.wm-w.bad');
      if (!badEl) return;
      const w = words.find((x) => x.el === badEl);
      if (w) { e.preventDefault(); showFix(w); }
    }, true);
    target.addEventListener('pointerdown', (e) => {
      if (e.target.closest && e.target.closest('.wm-w.bad')) return;
      e.preventDefault(); closeFix(); input.focus();
    });
    setExtra(target);
    overlay.append(h('div', { class: 'wm-wrap' },
      h('div', { class: 'wm-top' }, h('h2', {}, 'انسخ النص'), h('button', { class: 'icon-btn', 'aria-label': 'اقفل', onclick: close }, icon('x'))),
      h('div', { class: 'wm-typebar', dir: 'rtl' },
        h('div', { class: 'grow' },
          h('div', { class: 'muted small' }, 'اكتب الكلمة دي:'),
          h('div', { class: 'wm-typebar-row' }, typeWord, h('span', { class: 'wm-typebar-sep' }, '→'), typeVal)),
        h('button', { type: 'button', class: 'btn primary small', onclick: () => input.focus() }, [icon('edit'), ' اكتب هنا'])),
      h('p', { class: 'muted small' }, 'أو اكتب على الكلام نفسه — المسافة بتنقلك للكلمة اللي بعدها.'),
      target, input, stats));
    placeInput();
    setTimeout(() => input.focus(), 50);
  }

  // ---------- dictation mode ----------
  function dictView(stats, updStats, finish, scoreApi) {
    const acc = getAccent();
    const sents = splitSentences(text);
    const { add } = scoreApi();
    let i = 0;
    const show = () => {
      if (i >= sents.length) { finish(false); return; }
      clear(overlay);
      const sWords = sents[i].split(/\s+/).map(norm).filter(Boolean);
      const input = h('textarea', { class: 'input wm-ta', rows: 3, placeholder: 'اكتب اللي سمعته…', 'aria-label': 'اكتب اللي سمعته', lang: 'en', dir: 'ltr', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
      const feedback = h('div', {});
      const hear = () => { if (!speak(sents[i], acc, {})) toast('النطق مش متاح على الجهاز ده.', 'error'); };
      const submit = () => {
        const typed = input.value.split(/\s+/).filter(Boolean).map(norm);
        let c = 0;
        const row = h('p', { style: 'margin:.2em 0', lang: 'en', dir: 'ltr' });
        sents[i].split(/\s+/).filter(Boolean).forEach((disp, k) => {
          const cw = norm(disp); if (!cw) { row.append(disp + ' '); return; }
          const span = h('span', { class: 'wm-w' }, disp);
          row.append(span, ' ');
        });
        // positional compare over word tokens only
        let wIdx = 0;
        row.querySelectorAll('.wm-w').forEach((span) => {
          const t = typed[wIdx]; const good = t !== undefined && t === norm(span.textContent);
          if (good) { c++; span.classList.add('ok'); } else span.classList.add('bad');
          wIdx++;
        });
        add(c, sWords.length); updStats();
        clear(feedback);
        feedback.append(h('div', { class: 'wm-target' }, row),
          typed.length > sWords.length ? h('p', { class: 'muted small' }, 'كتبت كلمات زيادة عن الجملة.') : null,
          h('button', { class: 'btn primary wide', onclick: () => { i++; show(); } }, i + 1 >= sents.length ? 'النتيجة' : 'الجملة اللي بعدها'));
        stopSpeaking();
      };
      overlay.append(h('div', { class: 'wm-wrap' },
        h('div', { class: 'wm-top' }, h('h2', {}, `الجملة ${i + 1} من ${sents.length}`), h('button', { class: 'icon-btn', 'aria-label': 'اقفل', onclick: close }, icon('x'))),
        h('div', { class: 'row gap wrap' },
          h('button', { class: 'btn primary', onclick: hear }, [icon('volume'), 'اسمع الجملة']),
          h('button', { class: 'btn', onclick: () => { add(0, sWords.length); i++; show(); } }, 'عدّيها')),
        input,
        h('button', { class: 'btn primary wide', style: 'margin-top:8px', onclick: submit }, 'خلصت الجملة'),
        feedback, stats));
      hear();
      setTimeout(() => input.focus(), 400);
    };
    show();
  }

  document.body.append(overlay);
  setup();
}
