// قسم القواعد في عالم الألماني: الضمائر، أنواع الأفعال، التصريف، الأدوات، الأسماء.
// الشرح بلغة المعاني المختارة للعالم (ألماني لو «لغة الواجهة»، عربي لو المستخدم اختار عربي).
// كل الأمثلة صوتها من السيرفر (playRemote) — مفيش أي رجوع لصوت الجهاز.
import { h } from '../dom.js';
import { t as tr, num } from '../i18n.js';
import { icon } from '../../components/icons.js';
import { playRemote } from '../../services/ttsAudio.js';
import { getSettings, worldSettings, kvGet, kvSet } from '../store.js';
import { PRONOUNS, VERB_TYPES, VERBS, PERSONS, ARTICLES, NOUNS, EXERCISES } from '../../data/grammar-de.js';

const CSS_ID = 'gr-css';
function ensureCss() {
  if (document.getElementById(CSS_ID)) return;
  const l = document.createElement('link'); l.id = CSS_ID; l.rel = 'stylesheet';
  l.href = new URL('../../css/grammar.css', import.meta.url).href;
  document.head.append(l);
}

export async function render(host, ctx) {
  ensureCss();
  const s = await getSettings();
  const ml = worldSettings(s).meaningLang === 'ar' ? 'ar' : 'de'; // لغة الشرح
  const note = (it) => (ml === 'ar' ? it.noteAr : it.noteDe);
  const rule = (it) => (ml === 'ar' ? it.ruleAr : it.ruleDe);
  const label = (it) => (ml === 'ar' && it.ar ? `${it.de} — ${it.ar}` : it.de);

  // ── الصوت: طلب واحد عند الطلب، ولو السيرفر رفض بنقول للمستخدم بدل ما نحوّل لصوت الجهاز.
  let lastTry = '';
  const retryBtn = h('button', { class: 'btn small', type: 'button', onclick: () => { audioNote.hidden = true; if (lastTry) play(lastTry); } }, tr('lt.retry'));
  const audioNote = h('div', { class: 'notice info', id: 'gr-audio-note', hidden: true, role: 'status' }, h('span', {}, tr('lt.audio_fail')), retryBtn);
  async function play(text) {
    lastTry = text; let ok = false;
    try { ok = await playRemote(text, 'de'); } catch { ok = false; }
    audioNote.hidden = !!ok;
    return ok;
  }
  const playBtn = (text, cls = 'icon-btn') => h('button', {
    class: cls, type: 'button', 'aria-label': tr('gr.play'), onclick: () => play(text),
  }, icon('volume'));

  // ── جدول: خانة أخيرة اختيارية للأمثلة، وبتتعرض في سطر تحتها بزر صوت.
  function table(head, rows, opts = {}) {
    const exCol = opts.exCol; // رقم عمود المثال أو undefined
    const body = rows.map((r) => {
      const cells = exCol === undefined ? r : r.slice(0, exCol);
      const tr1 = h('tr', {}, ...cells.map((c, i) => h(i === 0 ? 'th' : 'td', { class: i === 0 ? 'gr-rowh' : '' }, c)));
      if (exCol === undefined) return tr1;
      const ex = r[exCol];
      const tr2 = h('tr', { class: 'gr-exrow' }, h('td', { colspan: cells.length }, h('span', { class: 'gr-ex', dir: 'ltr', lang: 'de' }, ex), playBtn(ex, 'icon-btn sm')));
      return [tr1, tr2];
    }).flat();
    return h('div', { class: 'gr-tw' }, h('table', { class: 'gr-table' },
      h('thead', {}, h('tr', {}, ...head.map((x) => h('th', {}, x)))),
      h('tbody', {}, ...body)));
  }

  // ── ١. الضمائر
  const pronSections = PRONOUNS.map((p) => h('section', { class: 'card gr-card' },
    h('h2', {}, label(p)),
    h('p', { class: 'muted small' }, note(p)),
    table(p.head, p.rows, { exCol: p.rows[0].length - 1 })));

  // ── ٢. أنواع الأفعال
  const verbTypeCards = VERB_TYPES.map((v) => h('section', { class: 'card gr-card' },
    h('h2', {}, label(v)),
    h('p', { dir: ml === 'ar' ? 'rtl' : 'ltr', lang: ml === 'ar' ? 'ar' : 'de' }, rule(v)),
    h('p', { class: 'gr-marker' }, h('span', { class: 'muted small' }, tr('gr.marker') + ': '), h('b', { dir: 'ltr', lang: 'de' }, v.markerDe)),
    h('div', { class: 'row gap wrap' }, ...v.ex.map((e) => h('button', { class: 'badge link', dir: 'ltr', lang: 'de', type: 'button', onclick: () => play(e) }, e)))));

  // ── ٣. التصريف
  const conjCards = VERBS.map((v) => h('section', { class: 'card gr-card' },
    h('div', { class: 'gr-verbhead' },
      h('h3', { dir: 'ltr', lang: 'de' }, v.inf),
      h('span', { class: 'badge' }, v.kind),
      playBtn(v.ex)),
    table([tr('gr.person'), tr('gr.pres'), tr('gr.prat')], PERSONS.map((p, i) => [p, v.pres[i], v.prat[i]])),
    h('div', { class: 'gr-forms' },
      h('p', {}, h('b', {}, tr('gr.perf') + ': '), h('span', { dir: 'ltr', lang: 'de' }, v.perf)),
      h('p', {}, h('b', {}, tr('gr.fut') + ': '), h('span', { dir: 'ltr', lang: 'de' }, v.fut)),
      h('p', {}, h('b', {}, tr('gr.imp') + ': '), h('span', { dir: 'ltr', lang: 'de' }, v.imp))),
    h('p', { class: 'gr-ex', dir: 'ltr', lang: 'de' }, v.ex)));

  // ── ٤. الأدوات
  const artCard = h('section', { class: 'card gr-card' },
    h('h2', {}, tr('gr.art_head')),
    h('p', { class: 'muted small' }, ml === 'ar' ? ARTICLES.noteAr : ARTICLES.noteDe),
    h('p', { class: 'muted small', dir: 'ltr', lang: 'de' }, ml === 'ar' ? ARTICLES.legendAr : ARTICLES.legendDe),
    h('div', { class: 'gr-tw' }, h('table', { class: 'gr-table gr-art' },
      h('thead', {}, h('tr', {}, ...ARTICLES.head.map((x) => h('th', {}, x)))),
      h('tbody', {}, ...ARTICLES.rows.map((r) => h('tr', {}, ...r.map((c, i) => (i === 0
        ? h('th', { class: 'gr-rowh' }, c)
        : h('td', {}, ...c.split(' / ').map((part) => h('span', { class: 'gr-art-line', dir: 'ltr', lang: 'de' }, part)))))))))),
    h('div', { class: 'row gap wrap' }, ...ARTICLES.ex.map((e) => h('button', { class: 'badge link', type: 'button', onclick: () => play(e) }, e))));

  // ── ٥. الأسماء
  const nounsTab = [
    h('section', { class: 'card gr-card' },
      h('h2', {}, tr('gr.gender')),
      h('p', { class: 'muted small' }, ml === 'ar' ? NOUNS.gender.noteAr : NOUNS.gender.noteDe),
      ...NOUNS.gender.groups.map((g) => h('div', { class: 'gr-group' },
        h('p', {}, h('b', { dir: 'ltr', lang: 'de' }, g.g)), 
        h('p', { class: 'muted small', dir: 'ltr', lang: 'de' }, g.ends),
        h('div', { class: 'row gap wrap' }, ...g.ex.map((w) => h('button', { class: 'badge link', type: 'button', onclick: () => play(w) }, w)))))),
    h('section', { class: 'card gr-card' },
      h('h2', {}, tr('gr.plural')),
      h('p', { class: 'muted small' }, ml === 'ar' ? NOUNS.plural.noteAr : NOUNS.plural.noteDe),
      h('div', { class: 'gr-tw' }, h('table', { class: 'gr-table' },
        h('thead', {}, h('tr', {}, h('th', {}, tr('gr.pattern')), h('th', {}, tr('gr.example')))),
        h('tbody', {}, ...NOUNS.plural.rows.map((r) => h('tr', {},
          h('th', { class: 'gr-rowh', dir: 'ltr', lang: 'de' }, r[0]),
          h('td', { dir: 'ltr', lang: 'de' }, r[1]))))))),
    h('section', { class: 'card gr-card' },
      h('h2', {}, tr('gr.decl')),
      h('p', { class: 'muted small' }, ml === 'ar' ? NOUNS.declension.noteAr : NOUNS.declension.noteDe),
      table(NOUNS.declension.head, NOUNS.declension.rows)),
    h('section', { class: 'card gr-card' },
      h('h2', {}, tr('gr.genitiv')),
      h('p', { class: 'muted small' }, ml === 'ar' ? NOUNS.genitiv.noteAr : NOUNS.genitiv.noteDe),
      h('div', { class: 'row gap wrap' }, ...NOUNS.genitiv.ex.map((e) => h('button', { class: 'badge link', type: 'button', onclick: () => play(e) }, e)))),
  ];

  // ── ٦. التدريب (Üben): ٥ أنواع، تصحيح فوري، وتقدم محفوظ جوه عالم الألماني.
  const KEY = 'grammarDe';
  const shuffle = (a) => { const r = a.slice(); for (let i = r.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); const t = r[i]; r[i] = r[j]; r[j] = t; } return r; };
  const pool = [];
  Object.keys(EXERCISES).forEach((type) => EXERCISES[type].forEach((it, i) => pool.push({ type, ...it, id: type + i })));
  const prog = (await kvGet(KEY)) || { right: 0, answered: 0 };
  const scoreLine = h('p', { class: 'muted small', role: 'status' });
  const paintScore = () => { scoreLine.textContent = tr('gr.score', { right: num(prog.right), total: num(prog.answered) }); };
  const box = h('div', {});
  const nextBtn = h('button', { class: 'btn primary small', type: 'button', onclick: () => { feedback.hidden = true; show(nextOf()); } }, tr('gr.next'));
  const feedback = h('div', { class: 'notice info gr-feedback', hidden: true, role: 'status' });
  let queue = shuffle(pool);
  let qi = 0;
  const nextOf = () => { if (qi >= queue.length) { queue = shuffle(pool); qi = 0; } return queue[qi++]; };
  const saveProg = () => kvSet(KEY, prog);
  function judge(ok, it) {
    prog.answered += 1; if (ok) prog.right += 1; saveProg(); paintScore();
    box.querySelectorAll('.gr-opt, .gr-word').forEach((b) => { b.disabled = true; });
    feedback.hidden = false;
    feedback.replaceChildren(
      h('p', { class: ok ? 'gr-ok' : 'gr-bad' }, (ok ? tr('gr.correct') : tr('gr.wrong')) + ' ' + it.ex),
      h('div', { class: 'row gap wrap' }, playBtn(it.ex, 'icon-btn sm'), nextBtn));
  }
  function show(it) {
    box.replaceChildren();
    const head = h('p', { class: 'gr-qtype' }, tr('gr.type_' + it.type));
    if (it.type === 'order') {
      const picked = [];
      const line = h('p', { class: 'gr-answer', dir: 'ltr', lang: 'de' }, '—');
      const chipsW = it.words.map((w) => h('button', { class: 'badge link gr-word', type: 'button', onclick: (ev) => { picked.push(w); ev.currentTarget.hidden = true; line.textContent = picked.join(' '); } }, w));
      const clear = h('button', { class: 'btn small', type: 'button', onclick: () => { picked.length = 0; line.textContent = '—'; chipsW.forEach((c) => { c.hidden = false; }); } }, tr('gr.clear'));
      const check = h('button', { class: 'btn primary small', type: 'button', onclick: () => { if (picked.length) judge(picked.join(' ').trim() === it.a, it); } }, tr('gr.check'));
      box.append(head, h('p', { class: 'muted small' }, tr('gr.order_lead')), line, h('div', { class: 'row gap wrap' }, ...chipsW), h('div', { class: 'row gap wrap' }, check, clear));
      return;
    }
    const q = it.type === 'gender' ? tr('gr.pick_gender', { w: it.w }) : (it.type === 'plural' ? tr('gr.pick_plural', { w: it.w }) : it.q);
    const opts = shuffle(it.opts).map((o) => h('button', { class: 'badge link gr-opt', type: 'button', onclick: () => judge(o === it.a, it) }, o));
    box.append(head, h('p', { class: 'gr-q', dir: 'ltr', lang: 'de' }, q), h('div', { class: 'row gap wrap' }, ...opts));
  }
  const practicePane = h('section', { class: 'card gr-practice-card' }, h('p', { class: 'muted small' }, tr('gr.practice_lead')), scoreLine, box, feedback);
  paintScore(); show(nextOf());

  // ── التابات
  const panes = {
    pron: h('div', {}, ...pronSections),
    verbs: h('div', {}, h('h2', { class: 'gr-h2' }, tr('gr.types')), ...verbTypeCards, h('h2', { class: 'gr-h2' }, tr('gr.conj')), ...conjCards),
    art: h('div', {}, artCard),
    nouns: h('div', {}, ...nounsTab),
    ueben: practicePane,
  };
  let tab = ctx && ctx.arg === 'verbs' ? 'verbs' : 'pron'; // #/grammar/verbs يفتح تبويب الأفعال، غير كده الضماير
  const chip = (id, label) => h('button', {
    class: 'gr-chip' + (tab === id ? ' on' : ''), type: 'button', 'aria-pressed': tab === id ? 'true' : 'false',
    onclick: () => { tab = id; paint(); },
  }, label);
  const chips = h('div', { class: 'gr-chips', role: 'group', 'aria-label': tr('gr.title') },
    chip('pron', tr('gr.tab_pron')), chip('verbs', tr('gr.tab_verbs')), chip('art', tr('gr.tab_art')), chip('nouns', tr('gr.tab_nouns')), chip('ueben', tr('gr.tab_practice')));
  const paint = () => {
    chips.querySelectorAll('.gr-chip').forEach((b, i) => {
      const on = ['pron', 'verbs', 'art', 'nouns', 'ueben'][i] === tab;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    Object.entries(panes).forEach(([k, el]) => { el.hidden = k !== tab; });
    const on = chips.querySelector('.gr-chip.on'); if (on) chips.scrollLeft = Math.max(0, on.offsetLeft - 16);
  };

  host.append(
    h('h1', {}, [icon('note'), tr('gr.title')]),
    h('p', { class: 'muted' }, tr('gr.lead')),
    chips, audioNote, ...Object.values(panes));
  paint();
}
