// js/pages/writing.js — صفحة «صحّح جملتك»: تصحيح محلي بموديل مفتوح، شرح بالمصري، ونطق.
// بتستخدم: services/grammarCoach.js + workers/grammar.worker.js + data/ai-config.json + الموديل في /models.
import { h, clear, notice } from '../dom.js';
import { t as tr, num } from '../i18n.js';
import { toast } from '../../components/toast.js';
import { speak } from '../../services/speechService.js';
import { createGrammarCoach, buildResult, pronHint } from '../../services/grammarCoach.js';
import { askExplain } from '../../services/askAI.js';

const T = (k, d) => { try { const s = tr(k); return s && s !== k ? s : d; } catch { return d; } };
const EXAMPLES = [
  'I am nurse and I work in hospital in Cairo.',
  'Yesterday I go to the clinic for see my patient.',
  "She don't like take medicine in the morning.",
  'I have 25 years old and I live in Tanta since 2019.',
  "The doctor ask me what is the pain scale and I don't know how I answer.",
];

let coach = null;

export function render(host, ctx) {
  clear(host);
  const input = h('textarea', { class: 'input', dir: 'ltr', rows: 3, placeholder: T('wr.ph', 'اكتب جملة إنجليزي هنا…') });
  const go = h('button', { class: 'btn primary' }, T('wr.go', 'صحّح'));
  const mic = h('button', { class: 'btn' }, '🎤');
  const status = h('p', { class: 'muted small' }, T('wr.loading', 'بنحمّل المصحّح أول مرة…'));
  const out = h('div', { class: 'col gap' });
  const examples = h('div', { class: 'row wrap gap' }, ...EXAMPLES.map((s) => h('button', { class: 'btn small', onclick: () => { input.value = s; input.focus(); } }, s.slice(0, 34) + '…')));

  host.append(h('div', { class: 'col gap' },
    h('h2', {}, T('wr.title', 'صحّح جملتك')),
    h('p', { class: 'muted small' }, T('wr.sub', 'AI مفتوح المصدر، شغّال على جهازك، من غير سيرفر ومن غير فلوس')),
    input,
    h('div', { class: 'row gap' }, go, mic),
    status,
    examples,
    out,
  ));

  // المصحّح بيتحمّل في الخلفية أول ما الصفحة تفتح
  if (!coach) coach = createGrammarCoach({ onProgress: (pct) => { status.textContent = T('wr.loading_pct', 'بنحمّل المصحّح ({pct}%)').replace('{pct}', pct); } });
  coach.ready.then(() => { status.textContent = T('wr.ready', 'المصحّح جاهز · أوفلاين'); go.disabled = false; })
    .catch((e) => { status.replaceChildren(notice(T('wr.load_fail', 'المصحّح مشتغلش: ') + e.message, 'error')); });

  go.onclick = async () => {
    const text = input.value.trim();
    if (!text) return;
    go.disabled = true;
    try {
      const res = await coach.correct(text);
      paint(out, text, res, coach.config);
    } catch (e) {
      out.replaceChildren(notice(T('wr.err', 'حصل خطأ: ') + e.message, 'error'));
    } finally { go.disabled = false; }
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
  box.append(h('div', { class: 'row gap small' },
    h('button', {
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
    }, T('wr.explain', 'اشرحلي الغلط')),
    h('button', { class: 'btn small', onclick: () => speak(fixed) }, T('wr.play_sentence', 'اسمع الجملة')),
    h('button', { class: 'btn small', onclick: () => navigator.clipboard?.writeText(fixed).then(() => toast(T('wr.copied', 'اتنسخت'))) }, T('wr.copy', 'انسخ')),
    h('span', { class: 'muted' }, `${T('wr.time', 'الوقت')}: ${num((res.wallMs / 1000).toFixed(2)).replace('.', '٫')} ${T('wr.sec', 'ث')}`),
  ));
  box.append(aiBox);
  out.replaceChildren(box);
}

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
