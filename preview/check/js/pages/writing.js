// js/pages/writing.js — صفحة «صحّح جملتك»: تصحيح محلي بموديل مفتوح، شرح بالمصري، ونطق.
// بتستخدم: services/grammarCoach.js + workers/grammar.worker.js + data/ai-config.json + الموديل في /models.
import { h, clear, notice, spinner } from '../dom.js';
import { icon } from '../../components/icons.js';
import { t as tr, num } from '../i18n.js';
import { toast } from '../../components/toast.js';
import { speak } from '../../services/speechService.js';
import { createGrammarCoach, buildResult, pronHint } from '../../services/grammarCoach.js';
import { askExplain, askCorrect } from '../../services/askAI.js';
import { isOnline } from '../../services/network.js';
import { saveProofreadCards } from '../../services/sentenceCards.js';
import { getSettings, worldSettings } from '../store.js';
import { checkDe } from '../../services/deGrammar.js';

const T = (k, d) => { try { const s = tr(k); return s && s !== k ? s : d; } catch { return d; } };
const EXAMPLES = [
  'I go to work by bus every morning.',
  'Yesterday I go to the market for buy some fruit.',
  "She don't like wake up early in the morning.",
  'I have 25 years old and I live in Tanta since 2019.',
  "My friend ask me where is the station and I don't know how I answer.",
];

let coach = null;

// عالم الألماني: مصحّح بقواعد محدودة (كابيتال الأسماء + der/die/das)، مش موديل.
function renderDe(host) {
  const input = h('textarea', { class: 'input', dir: 'ltr', rows: 3, placeholder: T('wr.de_ph', 'اكتب جملة ألماني هنا…') });
  const go = h('button', { class: 'btn primary' }, T('wr.go', 'صحّح'));
  const out = h('div', { class: 'col gap' });
  host.append(h('div', { class: 'col gap' },
    h('h2', {}, T('wr.title', 'صحّح جملتك')),
    h('p', { class: 'muted small' }, T('wr.de_sub', 'قواعد محدودة: الأسماء بتبدأ بحرف كبير، وأداة التعريف der/die/das. مش تصحيح شامل.')),
    input,
    h('div', { class: 'row gap' }, go),
    out,
  ));
  go.onclick = () => {
    const text = String(input.value || '').trim();
    out.replaceChildren();
    if (!text) { input.focus(); return; }
    const issues = checkDe(text);
    const box = h('div', { class: 'col gap' });
    box.append(h('p', { class: 'muted small' }, T('wr.yours', 'جملتك')), h('div', { class: 'sentence', dir: 'ltr' }, text));
    if (!issues.length) { box.append(h('p', {}, T('wr.none', 'الجملة سليمة، مفيش أخطاء.'))); out.append(box); return; }
    box.append(h('p', { class: 'muted small' }, T('wr.mistakes', 'الأخطاء') + ' (' + issues.length + ')'));
    for (const it of issues) {
      box.append(h('div', { class: 'card' },
        h('div', { class: 'row gap small', dir: 'ltr' }, h('span', { class: 'muted' }, it.word), '→', h('strong', {}, it.suggest)),
        h('p', { class: 'small' }, it.kind === 'capital' ? T('wr.de_cap', 'الاسم في الألماني بيبدأ بحرف كبير') : T('wr.de_art', 'أداة التعريف مش مطابقة لجنس الاسم'))));
    }
    out.append(box);
  };
}

export function render(host, ctx) {
  clear(host);
  getSettings().then((s) => {
    if (worldSettings(s).world === 'de') renderDe(host);
    else { clear(host); renderEn(host, ctx); }
  }).catch(() => renderEn(host, ctx));
}

function renderEn(host, ctx) {
  clear(host);
  const input = h('textarea', { class: 'input', dir: 'ltr', rows: 3, placeholder: T('wr.ph', 'اكتب جملة إنجليزي هنا…') });
  const go = h('button', { class: 'btn primary' }, T('wr.go', 'صحّح'));
  const mic = h('button', { class: 'btn', 'aria-label': T('wr.mic', 'اتكلم'), title: T('wr.mic', 'اتكلم') }, icon('mic'));
  const status = h('p', { class: 'muted small' }, T('wr.loading', 'بنحمّل المصحّح أول مرة…'));
  // أول مرة بس: نقول للمستخدم إن التنزيل مرة واحدة، وقد إيه فاضل، وإن باقي التطبيق شغال عادي.
  const loadLine = h('p', { class: 'muted small' }, T('wr.first_time', 'أول مرة بياخد شوية دقايق (تنزيل مرة واحدة)، بعدها بيفضل على جهازك. باقي التطبيق شغال عادي وهو بينزّل.'));
  const out = h('div', { class: 'col gap' });
  let ready = false;
  const examples = h('div', { class: 'row wrap gap' }, ...EXAMPLES.map((s) => h('button', { class: 'btn small', onclick: () => { input.value = s; input.focus(); } }, s.slice(0, 34) + '…')));

  host.append(h('div', { class: 'col gap' },
    h('h2', {}, T('wr.title', 'صحّح جملتك')),
    h('p', { class: 'muted small' }, T('wr.sub', 'AI مفتوح المصدر، شغّال على جهازك، من غير سيرفر ومن غير فلوس')),
    input,
    h('div', { class: 'row gap' }, go, mic),
    status,
    loadLine,
    examples,
    out,
  ));

  // المصحّح بيتحمّل في الخلفية أول ما الصفحة تفتح
  const dlStart = Date.now();
  let maxPct = 0;
  // تقدير الوقت من أعلى نسبة وصلناها (مش نسبة الملف الحالي)، عشان الرقم ماينطش مع كل ملف جديد.
  const fmtLeft = () => {
    const elapsed = Date.now() - dlStart;
    if (maxPct < 4 || elapsed < 12000) return T('wr.dl_typical', 'عادة بياخد من دقيقتين لخمسة على النت العادي');
    const remMs = (elapsed / maxPct) * (100 - maxPct);
    const mins = Math.round(remMs / 60000);
    return mins >= 1 ? T('wr.dl_left', 'فاضل حوالي {m} دقيقة').replace('{m}', num(mins)) : T('wr.dl_soon', 'فاضل أقل من دقيقة');
  };
  // الموديل ملف ٣٢٢ ميجا: مش بينزل غير لما المستخدم يفعّل تنزيله في الإعدادات.
  let modelOn = false;
  try { const s2 = JSON.parse(localStorage.getItem('kalima-offline-items') || 'null'); modelOn = !!(s2 && s2.onnx); } catch { /* ignore */ }
  if (!modelOn) {
    status.textContent = isOnline() ? T('wr.online_note', 'التصحيح شغال أونلاين. لو عايزه من غير نت، فعّل تنزيل الموديل من «تنزيل أوفلاين» في الإعدادات.') : T('wr.need_net', 'التصحيح الذكي محتاج نت أو تفعيل تنزيل الموديل من الإعدادات.');
    loadLine.hidden = true;
  } else if (!coach) coach = createGrammarCoach({
    onProgress: (pct) => {
      const p = Math.max(0, Math.min(100, Math.round(pct || 0)));
      maxPct = Math.max(maxPct, p);
      if (p >= 100) status.textContent = T('wr.ready_line', 'المصحّح جاهز');
      else if (p >= 96) status.textContent = T('wr.init', 'بنجهّز المصحّح… (التنزيل خلص)');
      else status.textContent = T('wr.loading_pct', 'بنحمّل المصحّح ({pct}%)').replace('{pct}', num(p)) + ' · ' + fmtLeft();
    },
  });
  if (coach) coach.ready.then(() => {
    status.textContent = T('wr.ready', 'المصحّح جاهز · أوفلاين');
    loadLine.hidden = true;
    ready = true;
  }).catch((e) => { status.replaceChildren(notice(T('wr.load_fail', 'المصحّح مشتغلش: ') + e.message, 'error')); });

  go.onclick = async () => {
    const text = input.value.trim();
    if (!text) return;
    if (!coach && !isOnline()) { toast(T('wr.need_net', 'التصحيح الذكي محتاج نت أو تفعيل تنزيل الموديل من الإعدادات.')); return; }
    if (coach && !ready) { toast(T('wr.not_ready', 'المصحّح لسه بينزّل، ثانية واحدة…')); return; }
    go.disabled = true;
    go.setAttribute('aria-busy', 'true');
    out.setAttribute('aria-busy', 'true');
    // مؤشر فوري: التصحيح بياخد ثواني، ومن غير سطر ظاهر المستخدم بيحس إن الزرار مش شغال.
    out.replaceChildren(spinner(T('wr.busy', 'بيصحّح…')));
    try {
      let res;
      let cfg = coach ? coach.config : null;
      const t0 = performance.now();
      if (coach) res = await coach.correct(text);
      else {
        // الموديل مقفول: التصحيح أونلاين عن طريق نفس الـworker بتاع «اشرحلي».
        res = await askCorrect(text);
        if (!cfg) { try { cfg = await (await fetch(new URL('../../data/ai-config.json', import.meta.url), { cache: 'no-cache' })).json(); } catch { cfg = null; } }
        if (!res.corrected) throw new Error('no answer');
      }
      // الزمن الحقيقي للتصحيح: مسار الـworker بيرجّعه، ومسار askCorrect مش بيرجّعه فبنقيسه هنا.
      if (!Number.isFinite(res.wallMs)) res = { ...res, wallMs: Math.round(performance.now() - t0) };
      paint(out, text, res, cfg);
      // النتيجة بتبني تحت الشاشة: بنوّدي المستخدم لأول نتيجة بدل ما يدوّر عليها.
      (out.firstElementChild || out).scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      out.replaceChildren(notice(T('wr.err', 'حصل خطأ: ') + e.message, 'error'));
    } finally { go.disabled = false; go.removeAttribute('aria-busy'); out.removeAttribute('aria-busy'); }
  };

  mic.onclick = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return toast(T('wr.no_mic', 'التسجيل مش مدعوم في المتصفح ده'));
    const r = new SR(); r.lang = 'en-US'; r.interimResults = true;
    r.onresult = (e) => { let s = ''; for (const x of e.results) s += x[0].transcript; input.value = s.trim(); };
    r.start();
  };
}

function paint(out, original, res, config) {
  const r = buildResult(original, res.corrected, config);
  const fixed = r.corrected || res.corrected; // النص بعد الحاجز، مش كلام الموديل الخام
  const pr = pronHint(fixed, config);
  const origHtml = r.ops.map((o) => (o.op === 'keep' ? esc(o.a) : o.op === 'del' ? `<del>${esc(o.a)}</del>` : '')).join(' ').replace(/\s+/g, ' ');
  const fixHtml = r.ops.map((o) => (o.op === 'keep' ? esc(o.b || o.a) : o.op === 'ins' ? `<ins>${esc(o.b)}</ins>` : '')).join(' ').replace(/\s+/g, ' ');

  const box = h('div', { class: 'col gap' });
  box.innerHTML = `
    <p class="muted small">${esc(T('wr.yours', 'جملتك'))}</p><div class="sentence" dir="ltr">${origHtml}</div>
    <p class="muted small">${esc(T('wr.fixed', 'الجملة الصح'))}</p><div class="sentence" dir="ltr">${fixHtml}</div>`;
  const partial = (r.leftover || []).length > 0;
  if (r.mistakes.length) {
    const head = partial ? T('wr.fixed_so_far', 'الأخطاء اللي اتصلحت') : T('wr.mistakes', 'الأخطاء');
    box.append(h('p', { class: 'muted small' }, `${head} (${r.mistakes.length})`));
    for (const m of r.mistakes) {
      // الزوج لوحده: الكلمة الغلط والصح بس، من غير أي كلمة زيادة من الجملة.
      box.append(h('div', { class: 'card' },
        h('div', { class: 'row gap small', dir: 'ltr' }, h('span', { class: 'muted' }, m.wrong), '→', h('strong', {}, m.right)),
        h('p', { class: 'small' }, m.say),
      ));
    }
  } else box.append(h('p', {}, T('wr.none', 'الجملة سليمة، مفيش أخطاء.')));
  if (partial) {
    box.append(notice(T('wr.partial', 'الموديل صحح جزء من الجملة بس. الكلمات دي لسه محتاجة تصحيح: ') + r.leftover.map((x) => x.word).join('، '), 'info'));
  }

  if (pr) {
    box.append(h('p', { class: 'muted small' }, T('wr.pron', 'النطق')),
      h('div', { class: 'row gap' }, h('strong', { dir: 'ltr' }, pr.word), h('span', { class: 'muted', dir: 'ltr' }, pr.syl),
        h('button', { class: 'btn small', onclick: () => speak(pr.word) }, T('wr.play', 'اسمع'))),
      h('p', { class: 'small' }, pr.say));
  }
  const aiBox = h('div', { class: 'card', hidden: true });
  box.append(h('div', { class: 'row gap small wrap' },
    ...(r.mistakes.length ? [    h('button', {
      class: 'btn small',
      onclick: async (e) => {
        const btn = e.currentTarget;
        aiBox.hidden = false;
        aiBox.textContent = T('wr.thinking', 'بيفكر…');
        btn.disabled = true;
        try {
          await askExplain(original, fixed, r.mistakes, {
            config,
            onToken: (_piece, full) => { aiBox.textContent = full; },
          });
        } catch (err) {
          aiBox.replaceChildren(notice(T('wr.ask_fail', 'الأسئلة مش متاحة دلوقتي: ') + err.message, 'error'));
        } finally { btn.disabled = false; }
      },
    }, T('wr.explain', 'اشرحلي الغلط'))] : []),
    h('button', { class: 'btn small', onclick: () => speak(fixed) }, T('wr.play_sentence', 'اسمع الجملة')),
    h('button', { class: 'btn small', onclick: () => navigator.clipboard?.writeText(fixed).then(() => toast(T('wr.copied', 'اتنسخت'))) }, T('wr.copy', 'انسخ')),
    ...(r.mistakes.length ? [h('button', { class: 'btn small', onclick: async (e) => {
      const btn = e.currentTarget; if (btn.disabled) return; btn.disabled = true;
      try {
        const n = await saveProofreadCards({ original, fixed, mistakes: r.mistakes });
        toast(n ? T('wr.saved_cards', 'اتحفظت {n} كروت').replace('{n}', num(n)) : T('wr.saved_none', 'الكروت دي محفوظة عندك بالفعل'), 'success');
      } catch (err) { toast(T('wr.save_fail', 'مش قدرنا نحفظ الكروت') + ': ' + err.message, 'error'); }
      finally { btn.disabled = false; }
    } }, T('wr.save_cards', 'احفظها ككارت'))] : []),
    ...(Number.isFinite(res.wallMs) ? [h('span', { class: 'muted' }, `${T('wr.time', 'الوقت')}:\u00a0${num((res.wallMs / 1000).toFixed(2)).replace('.', '٫')}\u00a0${T('wr.sec', 'ث')}`)] : []),
  ));
  box.append(aiBox);
  out.replaceChildren(box);
}

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
