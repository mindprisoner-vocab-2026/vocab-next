import { icon } from './icons.js';
import { confirmDialog } from './modal.js';
import { h, ar, clear, notice } from '../js/dom.js';
import { speak, speechSupported } from '../services/speechService.js';
import { remoteLang } from '../services/ttsAudio.js';
import { audible, estimateMs } from '../services/audioBus.js';
import { recordAnswer, saveResult } from '../js/store.js';
import { fmtDuration, arNum, iso, normalizeTerm } from '../js/utils.js';
import { t as tr, num } from '../js/i18n.js';

// نص الجملة/السؤال بعد التطبيع: بيهمنا نمنع تكرار نفس الجملة في نفس الجلسة ولا في الجلسات القريبة.
const normQ = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').replace(/[.!?؟!"«»\u201c\u201d]/g, '').trim();
// مفتاح «اتعرض قريب»: نص الجملة لو السؤال ليه جملة، وإلا نص السؤال + الإجابة.
// المخزَّن على الجهاز لازم يكون بنفس المفتاح ده بالظبط، وإلا الفلتر بين الجلسات ما بيلاقيش حاجة أبدًا.
const recentKey = (q) => normQ(q && q.sentence ? q.sentence : ((q && q.prompt) || '') + '|' + ((q && q.answerText) || ''));
const RECENT_SENTENCES = 'kalima:recentSentences';
const RECENT_MAX = 400;              // آخر ٤٠٠ سؤال شوفها المستخدم
const RECENT_DAYS = 30;              // ولسه بتتحسب «قريبة» لمدة ٣٠ يوم
const readRecentStamped = () => {
  try {
    const a = JSON.parse(localStorage.getItem(RECENT_SENTENCES) || '[]');
    if (!Array.isArray(a)) return [];
    const cutoff = Date.now() - RECENT_DAYS * 864e5;
    // الشكل الجديد [{k,t}]; الشكل القديم نصوص — بنتعامل مع الاتنين.
    return a.map((x) => (typeof x === 'string' ? { k: x, t: 0 } : x)).filter((x) => x && x.k && (x.t || 0) >= cutoff);
  } catch { return []; }
};
const readRecent = () => readRecentStamped().map((x) => x.k);
const writeRecent = (keys) => {
  try {
    const now = Date.now();
    const old = readRecentStamped().filter((x) => !keys.includes(x.k));
    localStorage.setItem(RECENT_SENTENCES, JSON.stringify([...old, ...keys.map((k) => ({ k, t: now }))].slice(-RECENT_MAX)));
  } catch { /* ignore */ }
};
// شرط قبول أي سؤال: (١) لو ليه خيارات، الإجابة الصح لازم تكون واحدة منهم بالحرف — غير كده السؤال مش ليه حل.
// (٢) نفس نص الجملة ما يتكررش في الجلسة ولا في آخر ٨٠ جملة اتسألت.
export function filterQuestions(questions, recent = []) {
  const seen = new Set(); const kept = []; const recentSet = new Set(recent);
  for (const q of (questions || [])) {
    if (!q) continue;
    // المفتاح لازم يميّز السؤال نفسه: أسئلة «اسمع واختار الكلمة» كلها نفس نص السؤال ومفيش فيها جملة،
    // فكانت كلها بتتحسب سؤال واحد ويتشال منها كل حاجة إلا واحد — والجلسة تطلع أصغر من المعلن.
    const key = normQ((q.sentence || q.prompt || '') + '|' + (q.answerText || ''));
    const rk = recentKey(q);
    if (key && (seen.has(key) || (rk && recentSet.has(rk)))) continue;
    if (Array.isArray(q.options) && q.options.length && q.answerText) {
      const want = String(q.answerText).trim().toLowerCase();
      const has = q.options.some((o) => String((o && o.text) || '').trim().toLowerCase() === want);
      if (!has) continue; // الإجابة مش بين الخيارات: السؤال بيتشال
    }
    if (key) seen.add(key);
    kept.push(q);
  }
  return kept;
}

// الأسئلة اللي هتتسلّم فعلًا في الجلسة: نفس الفلتر اللي الجلسة بتستخدمه، مكشوف عشان الصفحة
// تحسب أرقامها من اللي هيتعرض مش من اللي اتبنى (كان العنوان يقول «٧ أسئلة» والعداد «السؤال ١ من ٦»).
export function prepareQuestions(questions) {
  const incoming = (questions || []).filter(Boolean);
  const solvable = filterQuestions(incoming, []);   // تكرار جوه الجلسة + إجابة مش بين الخيارات
  const recentSet = new Set(readRecent());
  const stamp = new Map(readRecentStamped().map((x) => [x.k, x.t || 0]));
  const keyOf = (q) => normQ((q.sentence || q.prompt || '') + '|' + (q.answerText || ''));
  const fresh = solvable.filter((q) => !recentSet.has(recentKey(q)));
  const seenBefore = solvable.filter((q) => recentSet.has(recentKey(q)))
    .sort((a, b) => (stamp.get(recentKey(a)) || 0) - (stamp.get(recentKey(b)) || 0));
  return fresh.concat(seenBefore).slice(0, Math.max(1, incoming.length));
}

// Runs a list of questions inside `host`. Stops at the last question or when timeLimitSec runs out (whichever is first).
export function runSession(host, questions, { kind = 'quiz', title = '', timeLimitSec = 0, listIds = [], onExit } = {}) {
  // فلتر «اتعرض قريب» + «الإجابة مش بين الخيارات» ممكن يشيل كل الأسئلة، وساعتها كانت الصفحة تفضل
  // بالعدد بس من غير ولا سؤال (QA: «ابدأ التمرين · ٦ كلمة» ← «٣ كلمات» وبس).
  // القاعدة: الجلسة ما تفضلش فاضية أبداً. لو الفلتر شال كل حاجة، بنعرض الأسئلة زي ما هي (التكرار أهون من شاشة ميتة).
  // اللي الزر وعده بيه = عدد الأسئلة اللي اتبنت له. الفلتر ما يقلّلوش.
  // القاعدة: «اتشافت قريب» تفضيل في الترتيب مش شرط للقبول، واللي إجابته مش بين الخيارات بيتشال فعلاً
  // لأنه مش قابل للحل. قبل كده لو الفلتر ساب سؤال واحد، الجلسة كانت تسلّم سؤال واحد والزر يقول ٣٠.
  questions = prepareQuestions(questions);
  if (!questions.length) {
    clear(host);
    host.append(notice(tr('qr.none'), 'warn'), h('a', { class: 'btn', href: '#/' }, tr('qr.back')));
    return;
  }
  const shownNow = questions.map(recentKey).filter(Boolean); // نفس مفتاح الفلتر بالظبط
  let idx = 0, correct = 0; const wrong = []; let finished = false, answered = false, timer;
  let saving = null; // حفظ الشريحة اللي شغال دلوقتي (نداء واحد بس في نفس الوقت)
  let base = { total: 0, correct: 0, ms: 0 }; // بداية الشريحة الحالية (بعد «كمّل») عشان كل شريحة تتحفظ مرة
  // المؤقّت بيتوقف وقت التصحيح (وانت بتقرأ الإجابة) ووقت ما الصفحة مش في المقدمة (شاشة مقفولة أو التطبيق في
  // الخلفية)، وبيكمّل من حيث وقف. اللي بيتحسب هو وقت الحل بس.
  let spent = 0, extra = 0, runningSince = null; const holds = new Set();
  const elapsedMs = () => extra + spent + (runningSince !== null ? Date.now() - runningSince : 0);
  const freeze = () => { if (runningSince !== null) { spent += Date.now() - runningSince; runningSince = null; } };
  const hold = (why) => { if (holds.has(why)) return; holds.add(why); freeze(); };
  const release = (why) => { if (!holds.delete(why)) return; if (holds.size === 0 && !finished) runningSince = Date.now(); };
  const onVis = () => { if (document.hidden) hold('hidden'); else release('hidden'); };
  // الصوت: المؤقّت بيقف وانت بتسمع الكلمة أو الجملة، وبيرجع أول ما الصوت يخلص (٥٠٠ms سكوت).
  // السقف الزمني بيمنع إن الصوت لو علّق يقفّل المؤقّت للأبد.
  let audioPoll = 0, audioCap = 0;
  const audioDone = () => { clearInterval(audioPoll); clearTimeout(audioCap); audioPoll = 0; audioCap = 0; release('audio'); };
  const listenPause = (text) => {
    hold('audio'); clearInterval(audioPoll); clearTimeout(audioCap);
    let quiet = 0;
    audioPoll = setInterval(() => {
      if (audible()) { quiet = 0; return; }
      quiet += 1;
      if (quiet >= 2) audioDone();
    }, 250);
    audioCap = setTimeout(audioDone, Math.max(4000, estimateMs(text) * 2));
  };
  const timerEl = h('span', { class: 'timer', role: 'timer', 'aria-label': tr('qr.1'), style: 'flex:none' });
  const tick = () => { const left = Math.max(0, timeLimitSec - elapsedMs() / 1000); clear(timerEl); timerEl.append(icon('clock'), ' ' + fmtDuration(left)); if (left <= 0) finish(true); };
  const onKey = (e) => {
    if (finished || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (/^[1-4]$/.test(e.key) && !answered) host.querySelectorAll('.option')[+e.key - 1]?.click();
    else if (e.key === 'Enter' && answered) host.querySelector('#next-btn')?.click();
  };
  const attach = () => { document.addEventListener('keydown', onKey); document.addEventListener('visibilitychange', onVis); };
  if (shownNow.length) writeRecent(shownNow);
  const cleanup = () => { clearInterval(timer); clearInterval(audioPoll); clearTimeout(audioCap); document.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onVis); };
  // تشغيل الساعة من الأول: لو الصفحة مخفية بنستنى لحد ما ترجع، ولو فيه وقفة تانية (التصحيح) بنسيبها شغالة.
  const startClock = () => {
    clearInterval(timer);
    // الساعة بتمشي حتى من غير حد زمني: «وقت المذاكرة» بيتحسب من هنا، وقبل كده أي جلسة من غير مؤقّت
    // (صفحة «تمرين») كانت بتتحفظ بصفر ثانية.
    if (document.hidden) hold('hidden'); else if (holds.size === 0 && !finished) runningSince = Date.now();
    if (!timeLimitSec) return;
    tick(); timer = setInterval(tick, 500);
  };
  attach();
  startClock();

  // خروج من التمرين: زر واضح فوق في سطر التقدّم + تأكيد مرة واحدة. إجابة كل سؤال بتتحفظ لحظيًا
  // في recordAnswer، فكلام التأكيد («التقدم بيتحفظ») صح.
  const askExit = async () => {
    hold('exit');
    const ok = await confirmDialog(tr('qr.exit_title'), tr('qr.exit_msg'), tr('qr.exit_yes'));
    if (!ok) { release('exit'); return; }
    finished = true; cleanup();
    if (onExit) onExit(); else location.hash = '#/home';
  };
  const exitBtn = () => h('button', { class: 'btn small qz-exit', type: 'button', onclick: askExit }, tr('qr.exit'));

  function show() {
    if (finished) return; answered = false; release('feedback'); if (audioPoll) audioDone(); clear(host);
    const q = questions[idx]; const feedback = h('div', { class: 'feedback', 'aria-live': 'polite' }); const next = h('div', {});
    const done = (ok, chosenText) => {
      if (answered || finished) return;
      // حرس أخير لأي نداء جاي من طريق تاني: سؤال كتابة من غير نص مكتوب مش إجابة، ما بيتسجّلش.
      if (q.free && !String(chosenText || '').trim()) return;
      answered = true; hold('feedback'); if (ok) correct++; else wrong.push(q.term);
      // حفظ الإجابة جزء من التصحيح: لو فشل بنقوله ونعرض إعادة محاولة لنفس الإجابة بدل ما نعدّي في صمت.
      const saveBox = h('div', {});
      const save = async () => {
        clear(saveBox);
        try { await recordAnswer(q.term, ok); saveBox.remove(); toast(tr('qr.save_ok'), 'success', 1800); }
        catch { saveBox.append(notice(tr('qr.save_failed'), 'error'), h('button', { class: 'btn small', type: 'button', onclick: save }, tr('qr.save_retry'))); }
      };
      feedback.className = 'feedback ' + (ok ? 'ok' : 'bad');
      clear(feedback);
      // الجملة اللي فيها الإجابة بتتحط في سطر لوحدها باتجاه لاتيني: لو دخلت جوه الجملة العربي
      // الأقواس والنقطة بتتنقل مكانها (bidi) والقوس بيلخبط سطر الإجابة نفسه.
      if (ok) feedback.append(icon('check'), tr('qr.2'));
      else { feedback.append(icon('x'), tr('qr.wrong_answer', { answer: iso(q.answerText) }));
        if (q.reveal) feedback.append(h('div', { class: 'q-example', dir: 'ltr', lang: 'en' }, `“${q.reveal}”`)); }
      // الجملة بتتعرض مرة واحدة: لو هي نفس جملة الإجابة (reveal) مش بنكرّرها تحت نفسها.
      if (q.example && q.example !== q.reveal) feedback.append(h('div', { class: 'q-example', dir: 'ltr', lang: 'en' }, q.example));
      feedback.append(saveBox); save();
      next.append(h('button', { class: 'btn primary wide', id: 'next-btn', onclick: () => { idx++; idx >= questions.length ? finish(false) : show(); } }, idx + 1 >= questions.length ? tr('qr.4') : tr('qr.5')));
      if (!q.free) host.querySelector('#next-btn')?.focus();
      setTimeout(() => { try { next.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch { /* older browsers */ } }, 60);
    };
    let body;
    if (q.free) {
      // dir=auto: الجواب إنجليزي والواجهة عربي — لو خدنا اتجاه الصفحة النص بيلزق على اليمين.
      const input = h('input', { class: 'input', type: 'text', autocomplete: 'off', autocapitalize: 'none', dir: 'auto', 'aria-label': tr('qr.6'), placeholder: tr('qr.7') });
      // خانة فاضية (أو مسافات بس) مش إجابة: قبل كده كانت بتتحسب غلط، تتقفل الخانة، وتضيّع تقدّم
      // الكلمة (السلسلة بتتصفّر والكلمة بترجع للمراجعة). دلوقتي مفيش تسجيل خالص، والتركيز يرجع للخانة.
      const submit = () => {
        if (answered) return;
        const val = input.value.trim();
        if (!val) { try { input.focus(); } catch { /* مفيش */ } return; }
        // علامة الاقتباس جوه الكلمة جزء من الكلمة: can’t (من الموبايل) هي can't، لكن cant إجابة تانية خالص.
        const ok = normalizeTerm(val) === normalizeTerm(q.answerText);
        input.disabled = true; done(ok, val);
      };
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
      // على ٣٩٠ بكسل «امتحان · السؤال ١ من ٦» كان بيلف سطرين جنب المؤقّت: العنوان بيقصّ بنقط،
      // والعداد بيفضل سطر واحد، والمؤقّت ما بيتصغّرش.
      h('div', { class: 'quiz-top' }, exitBtn(), h('span', { class: 'muted', style: 'flex:1;min-width:0;padding:0 6px;display:flex;gap:4px;align-items:baseline;white-space:nowrap;overflow:hidden' },
        title ? h('span', { style: 'min-width:0;overflow:hidden;text-overflow:ellipsis' }, title + ' ·') : null,
        h('span', { style: 'flex:none' }, tr('qr.progress', { n: idx + 1, total: num(questions.length) }))), timeLimitSec ? timerEl : null),
      h('div', { class: 'progress-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': questions.length, 'aria-valuenow': idx }, h('div', { style: `width:${(idx / questions.length) * 100}%` })),
      h('div', { class: 'card q-card' }, h('div', { class: 'q-head-badges', style: 'display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0 0 4px' }, h('span', { class: 'badge' }, q.label), h('span', { class: 'muted small learn-hint', id: 'q-learn-hint', hidden: true })), h('h2', { class: 'q-prompt' }, q.prompt),
        q.arabic ? h('div', { class: 'short-ar big' }, ar(q.arabic)) : null, q.sentence ? h('p', { class: 'q-sentence' }, q.sentence) : null,
        q.audio || q.speak ? h('button', { class: 'btn', 'aria-label': tr('qr.12'), onclick: () => { const t = q.audio || q.speak; listenPause(t); speak(t, 'us', {}); } }, [icon('volume'), ' ' + (speechSupported() || !!remoteLang('en') ? tr('qr.13') : tr('qr.14'))]) : null,
        body, feedback, next));
    if (q.audio) setTimeout(() => { listenPause(q.audio); speak(q.audio, 'us', {}); }, 250);
    // عدّاد صغير جنب السؤال: باقي كام إجابة صح عشان الكلمة تتحوّل «متعلمة».
    if (q.term) import('../js/store.js').then(async (S) => {
      try {
        const el = host.querySelector('#q-learn-hint'); if (!el) return;
        const st = await S.getState(q.term); if (!st || st.status === 'learned') return;
        const th = (await S.getSettings()).learnThreshold ?? 3;
        const left = Math.max(0, th - (st.streak || 0));
        if (!left) return;
        el.textContent = tr('qr.left_to_learn', { n: num(left) }); el.hidden = false;
      } catch { /* ignore */ }
    });
    // أول رسم: آخر اختيار يتظبط في الشاشة فوق شريط التابات، عشان ما يتخبطش وهو مش شايفه
    if (!q.free) setTimeout(() => { const os = host.querySelectorAll('.option'); const last = os[os.length - 1]; if (last && last.getBoundingClientRect().bottom > window.innerHeight - 96) last.scrollIntoView({ block: 'nearest' }); }, 80);
  }

  async function finish(timeUp) {
    if (finished) return; finished = true; freeze(); cleanup(); if (activeSession) activeSession = null; try { window.__kalimaStopSession = null; } catch { /* مفيش */ } clear(host);
    const nextIdx = idx + (answered ? 1 : 0);
    const remaining = Math.max(0, questions.length - nextIdx); // أسئلة لسه ما اتعرضتش
    const total = Math.min(nextIdx, questions.length); const wrongN = total - correct;
    // الدقة والنتيجة على إجمالي أسئلة الجلسة، مش على اللي اتجاوب بس: جلسة مؤقّتة خلص وقتها بعد سؤال
    // واحد من ٤ ما ينفعش تقول «١/١ · ١٠٠٪» — المستخدم بيقراها كأنه خلّص الجلسة كلها صح.
    const sessionTotal = questions.length;
    const acc = sessionTotal ? Math.round((correct / sessionTotal) * 100) : 0;
    const need = [...new Set(wrong)];
    // كل شريحة بتتحفظ لوحدها: لو المستخدم كمّل بعد ما الوقت خلص، الشريحة الجديدة بتتحفظ لوحدها
    // من غير ما نعدّ الأسئلة اللي اتجاوبت مرتين.
    // الحفظ مرة واحدة لكل شريحة: شاشة النتيجة بتحفظ لوحدها و«تم» بينادي نفس الدالة، فقبل كده
    // كانت بتتكتب مرتين (صف جديد كل مرة + وقت مذاكرة مضاعف في «تقدّمي»). دلوقتي النداء التاني
    // بيستنى الحفظ اللي شغال بدل ما يبدأ واحد جديد، وبعد نجاح الحفظ بنحرّك نقطة بداية الشريحة
    // فالشريحة دي ما تتحفظش تاني أبدًا.
    const persist = async () => {
      if (saving) return saving;
      const dt = total - base.total, dc = correct - base.correct, dm = Math.round((elapsedMs() - base.ms) / 1000);
      if (dt <= 0) return;
      const row = { kind, total: dt, correct: dc, durationSec: dm, wrongTerms: need.slice(Math.max(0, need.length - (dt - dc))), listIds };
      // النتيجة بتتحفظ أو بتتعاد المحاولة، ولو فشلت بنقول للمستخدم — والخروج بيشتغل في كل الأحوال.
      saving = (async () => {
        let ok = false;
        try { await saveResult(row); ok = true; }
        catch { try { await saveResult(row); ok = true; } catch { try { const m = await import('./toast.js'); m.toast(tr('err.result_failed'), 'error', 6000); } catch { /* مفيش */ } } }
        // اتحفظت فعلاً: الشريحة دي خلصت. لو فشلت، النقطة ما بتتحركش عشان «تم» يقدر يعيد المحاولة.
        if (ok) base = { total, correct, ms: elapsedMs() };
        // الجلسة بتغيّر المستحق: بنرفع الرقم للسيرفر بعدها فورًا عشان إشعار اليوم ما يجيش على كلمات خلصت.
        import('../services/push.js').then((m) => m.syncReviewMeta()).catch(() => {});
      })();
      try { await saving; } finally { saving = null; }
    };
    const cont = () => {
      if (!remaining) return;
      base = { total: nextIdx, correct, ms: elapsedMs() }; // الشريحة الجديدة بتبدأ من هنا
      finished = false; idx = nextIdx; answered = false; spent = 0; holds.clear(); clear(host);
      attach(); startClock(); show();
    };
    const stat = (n, l) => h('div', { class: 'stat' }, h('div', { class: 'stat-n' }, n), h('div', { class: 'muted' }, l));
    host.append(h('div', { class: 'card results' }, h('h2', {}, timeUp ? tr('qr.15') : (acc >= 80 ? tr('qr.16') : tr('qr.17'))),
      timeUp && remaining ? h('p', { class: 'muted' }, tr('qr.timeup_left', { n: num(remaining) })) : null,
      h('div', { class: 'stats-grid' }, stat(`${arNum(correct)}/${arNum(sessionTotal)}`, tr('qr.18')), stat(arNum(correct), tr('qr.19')), stat(arNum(wrongN), tr('qr.20')), stat(tr('qr.acc_value', { n: acc }), tr('qr.22'))),
      h('p', { class: 'muted' }, tr('qr.study_time', { time: fmtDuration(Math.round(elapsedMs() / 1000)) })),
      need.length ? h('div', {}, h('h3', {}, tr('qr.24')), h('div', { class: 'row gap wrap' }, need.map((t) => h('a', { class: 'badge link', href: '#/word/' + encodeURIComponent(t) }, t)))) : h('p', {}, total ? tr('qr.25') : tr('qr.26')),
      h('div', { class: 'row gap wrap' },
        timeUp && remaining ? h('button', { class: 'btn primary', onclick: cont }, tr('qr.timeup_continue')) : null,
        h('button', { class: 'btn' + (timeUp && remaining ? '' : ' primary'), onclick: async () => { try { await persist(); } catch { /* اتقال للمستخدم جوه persist */ } onExit?.(); } }, tr('qr.27')))));
    if (total) persist().catch(() => {});
    // مسار المراجعة: بعد ما تخلص، الأدوات الذكية على طول جنب النتيجة.
    host.append(h('section', { class: 'card ai-card' },
      h('h3', {}, [icon('sparkles'), tr('ai.tools_h')]),
      h('p', { class: 'muted small' }, tr('ai.after_lead')),
      h('div', { class: 'row gap wrap' },
        h('a', { class: 'btn', href: '#/writing' }, [icon('doc'), tr('ai.correct')]),
        h('a', { class: 'btn', href: '#/coach' }, [icon('sparkles'), tr('ai.coach')]))));
  }
  show();
  const handle = { stop: () => { finished = true; cleanup(); if (activeSession === handle) { activeSession = null; try { window.__kalimaStopSession = null; } catch { /* مفيش */ } } }, count: questions.length };
  activeSession = handle;
  // ربط بسيط من غير import: الراوتر بينده الدالة دي عند أي تنقّل (من غير ما يحمّل الملف ده لو مفيش جلسة).
  try { window.__kalimaStopSession = () => handle.stop(); } catch { /* مفيش */ }
  return handle;
}
// الجلسة مربوطة بصفحتها: app.js بينده window.__kalimaStopSession عند أي تنقّل قبل ما يرسم الصفحة
// الجديدة. قبل كده زر «خروج» كان الطريق الوحيد للإيقاف، فالرجوع بزر المتصفح كان بيسيب المؤقّت شغّال
// وبيسجّل نتيجة في «تقدّمي» من غير ما المستخدم يشوف شاشة نتيجة.
let activeSession = null;
