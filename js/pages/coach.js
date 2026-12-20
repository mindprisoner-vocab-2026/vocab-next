// Local study helper. Everything is built on the device from the user's own words, saved sentences and SRS history. No server, no AI service, free.
import { h, clear } from '../dom.js';
import { meaningTarget, meaningBundle } from '../../services/meaningLang.js';
import { icon } from '../../components/icons.js';
import { termsOfLists, getState, getWord, getContexts, recordAnswer, kvGet, kvSet, isDueState } from '../store.js';
import { speak } from '../../services/speechService.js';
import { todayKey, iso } from '../utils.js';
import { t as tr, num, uiDir } from '../i18n.js';

const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// Weak words first: many misses, still learning, due now, new ones last.
export function score(st) { if (!st) return 1; return (st.lapses || 0) * 3 + (st.wrong || 0) - (st.right || 0) * 0.4 + (st.status === 'learning' ? 1.5 : -2) + (isDueState(st) ? 2 : 0); }
async function pickDaily(n) {
  const day = todayKey(); const saved = await kvGet('coach:day');
  if (saved?.day === day && saved.terms?.length) return saved.terms;
  const all = await termsOfLists(null); const rows = [];
  for (const t of all) rows.push({ t, sc: score(await getState(t)) + Math.random() * 0.5 });
  const terms = rows.sort((a, b) => b.sc - a.sc).slice(0, n).map((r) => r.t);
  await kvSet('coach:day', { day, terms }); return terms;
}
// المثال لازم يبقى جملة كاملة (٤ كلمات على الأقل) وخاص بالمعنى اللي السؤال بيسأل عليه.
// قبل كده كان بياخد أول مثال من أي معنى: desert كانت بتطلع «just deserts» (كلمتين، ومعناها مثل تاني خالص).
export const MIN_EXAMPLE_WORDS = 4;
const wordsIn = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;
export async function sentenceFor(term, entry, meaningIndex = 0) {
  const hitRe = new RegExp('\\b' + esc(term), 'i');
  const ctx = await getContexts(term);
  if (ctx.length) {
    const good = ctx.filter((c) => wordsIn(c.s) >= MIN_EXAMPLE_WORDS && hitRe.test(String(c.s || '')));
    if (good.length) { const c = good[Math.floor(Math.random() * good.length)]; return { s: c.s, w: c.w || term, own: true }; }
  }
  const m = (entry?.meanings || [])[meaningIndex];
  for (const e of (m?.examples || [])) {
    const en = String((e && e.en) || '').trim();
    if (!en || wordsIn(en) < MIN_EXAMPLE_WORDS) continue;
    const hit = en.match(new RegExp('\\b' + esc(term) + '\\w*', 'i'));
    if (hit) return { s: en, w: hit[0], own: false };
  }
  return null;
}
// لو مفيش معنى عربي قصير بناخد أول جزء من الشرح الإنجليزي — بس عند آخر مسافة، عشان ما يتقطعش في نص كلمة.
const cutWords = (t, n) => { const s = String(t || ''); if (s.length <= n) return s; const cut = s.slice(0, n); const sp = cut.lastIndexOf(' '); return (sp > n * 0.6 ? cut.slice(0, sp) : cut) + '…'; };
// اتجاه الخيار يتبع نصّه مش نوع السؤال: المعنى العربي RTL والشرح الإنجليزي LTR، وإلا التلات نقط تطلع في أول السطر.
const isArabic = (t) => /[\u0600-\u06FF]/.test(String(t || ''));
// معنى الكلمة بلغة الواجهة: قصير للاختيار + طويل (التعريف) لما مفيش قصير.
// مش بنرمي الكلمة عشان معناها مش متخزّن باللغة دي: بنجيب الترجمة وقت بناء الأسئلة (زي كارت الكلمة بالظبط).
// بس الكلمة اللي ترجمتها فشلت فعلاً هي اللي بتخرج.
const meaningOf = async (e) => {
  const list = e?.meanings || []; const first = list[0];
  if (!first) return null;
  const lang = await meaningTarget().catch(() => 'ar');
  if (lang === 'ar') { const s0 = first.short_ar || ''; const l0 = first.def_ar || s0; return (s0 || l0) ? { s: s0, l: l0 } : null; }
  if (lang === 'en') { const l0 = first.def_en ? cutWords(first.def_en, 70) : ''; return l0 ? { s: l0, l: l0 } : null; }
  const b = await meaningBundle(e?.term, list, lang).catch(() => null);
  if (!b) return null; // الترجمة فشلت فعلاً (مش مجرد إنها مش متخزنة)
  const s0 = b.s[0] || ''; const l0 = b.d[0] || s0;
  return (s0 || l0) ? { s: s0, l: l0 } : null;
};
// شكل الخيار: جملة ولا كلمة. الخيارات كلها لازم تبقى نفس الشكل، وإلا الصح بيبان من نظرة.
const shapeOf = (t) => { const x = String(t || '').trim(); return (x.split(/\s+/).length >= 3 || x.length > 18) ? 'sentence' : 'word'; };
// كلمة بطيئة ما تعلّقش الصفحة: بعد المهلة بنعتبرها فشلت.
const timed = (pr, ms) => Promise.race([pr, new Promise((r) => setTimeout(() => r(null), ms))]);
// بندي معاني الكلمات على التوازي (٦ في المرة) بدل واحدة ورا التانية: كل نداء ترجمة بيتكلف ثانية أو اتنين،
// وخمس كلمات ورا بعض = ٣٠ ثانية قدام شاشة فاضية. المهلة ٨ ثواني حد أقصى للكلمة، مش ميزانية بتتصرف كلمة كلمة.
const CONC = 6;
async function mapLimit(arr, limit, fn) {
  const out = new Array(arr.length); let k = 0;
  const workers = Array.from({ length: Math.min(limit, arr.length) }, async () => {
    while (k < arr.length) { const idx = k++; out[idx] = await fn(arr[idx], idx); }
  });
  await Promise.all(workers); return out;
}
// معاني كلمات القوائم (البدائل). بتمتلي واحدة واحدة وهي شغالة، فأول سؤال يبقى جاهز بدري.
function startPool(pool) {
  const state = { metaPool: [], done: 0, total: pool.length, p: null };
  state.p = mapLimit(pool, CONC, async (t) => {
    const e = await getWord(t); const g = await timed(meaningOf(e), 8000);
    if (g) state.metaPool.push({ t, s: g.s, l: g.l, p: String(e?.meanings?.[0]?.pos || '').toLowerCase() });
    state.done++;
  }).catch(() => {});
  return state;
}
// نستنى لحد ما يبقى فيه بدائل كفاية، أو القائمة خلصت.
async function waitPool(state, min) {
  if (state.metaPool.length >= min || state.done >= state.total) return;
  await Promise.race([state.p, new Promise((r) => { const iv = setInterval(() => { if (state.metaPool.length >= min || state.done >= state.total) { clearInterval(iv); r(); } }, 100); })]);
}
async function buildOne(t, state) {
  const entry = await getWord(t); const g = await timed(meaningOf(entry), 8000);
  if (!g) return null; // ترجمة فشلت فعلاً — دي الوحيدة اللي بتخرج
  const mean = g.s || g.l; const shape = shapeOf(mean);
  const sen = await sentenceFor(t, entry, 0); // المعنى اللي السؤال بيسأل عليه هو meanings[0] (نفس اللي meaningOf بياخده)
  await waitPool(state, 4);
  const others = shuffle(state.metaPool.filter((x) => x.t !== t));
  if (sen) { // fill the blank, options are the user's own other words
    const blank = sen.s.replace(new RegExp(esc(sen.w), 'i'), '_____'); const opts = shuffle([t, ...others.slice(0, 3).map((x) => x.t)]);
    if (blank !== sen.s && opts.length >= 3) return { term: t, mean, sentence: sen.s, own: sen.own, kind: 'blank', q: blank, options: opts, answer: t };
  }
  // البدائل بنفس شكل الإجابة: إجابة جملة ← بدائل جمل، إجابة كلمة ← بدائل كلمات
  const myPos = String(entry?.meanings?.[0]?.pos || '').toLowerCase();
  const field = (x) => (shape === 'sentence' ? (x.l || '') : (x.s || ''));
  const samePos = others.filter((x) => x.p === myPos).map(field).filter((x) => x && shapeOf(x) === shape);
  const anyPos = others.map(field).filter((x) => x && shapeOf(x) === shape);
  // نوع الكلمة الأول، وبعدها نفس الشكل بس (من كلمات تانية عنده). سؤال المعنى ما بيتسألش بأقل من 3 اختيارات: لو مفيش بدايل كفاية بنسيبه.
  const dOpts = [...new Set([...samePos, ...anyPos])].filter((x) => x !== mean);
  if (dOpts.length >= 2) { const opts = shuffle([mean, ...dOpts.slice(0, 3)]); return { term: t, mean, sentence: sen?.s, own: sen?.own, kind: 'meaning', q: t, options: opts, answer: mean }; }
  return { term: t, mean, sentence: sen?.s, own: sen?.own, kind: 'show', q: t };
}
// نسخة كاملة (بتستنى كل حاجة) — بتستخدمها الاختبارات.
export async function buildItems(terms, pool) {
  const state = startPool(pool); const items = [];
  for (const t of terms) { const it = await buildOne(t, state); if (it) items.push(it); }
  return items;
}
export async function render(host) {
  // نصوص الصفحة مترجمة كلها، فالجذر بياخد اتجاه اللغة. المعاني نفسها عربي (محتوى) فبتاخد dir="rtl" لوحدها.
  host.append(h('h1', { dir: uiDir() }, [icon('sparkles'), ' ' + tr('coach.title')]));
  const box = h('div', { dir: uiDir() }); host.append(box);
  const terms = await pickDaily(5);
  if (!terms.length) { box.append(h('p', { class: 'muted' }, tr('coach.empty')), h('a', { class: 'btn primary', href: '#/' }, tr('coach.search_cta'))); return; }
  box.append(h('p', { class: 'muted' }, tr('coach.lead')));
  const stage = h('div', {}); box.append(stage);
  // كل الأسئلة بتتجهّز الأول (على التوازي) وبعدها بنعرض. العدّاد لازم يقسم على الأسئلة القابلة للبناء فعلًا:
  // قبل كده كان بيقسم على العدد المخطط (٥) والملخص بيقسم على اللي ظهر (٤)، فالرقم كان بيقفز.
  const state = startPool(await termsOfLists(null));
  // مفيش صفحة فاضية أبدًا: بنقول بنجهّز، ولو مفيش أسئلة بنقول ليه وبإيه.
  stage.append(h('div', { class: 'loading', role: 'status' }, h('span', { class: 'spin' }), tr('coach.loading')));
  const items = (await Promise.all(terms.map((t) => buildOne(t, state).catch(() => null)))).filter(Boolean);
  let i = 0, right = 0, shown = 0;
  const next = async () => {
    clear(stage);
    if (i < items.length) { drawItem(items[i]); return; }
    if (!shown) {
      stage.append(h('div', { class: 'card' }, h('p', {}, tr('coach.none_lang')),
        h('div', { class: 'row gap wrap' }, h('a', { class: 'btn primary', href: '#/lists' }, tr('coach.add_words')), h('a', { class: 'btn', href: '#/search' }, tr('coach.search_cta')))));
      return;
    }
    stage.append(h('div', { class: 'card' }, h('h2', {}, tr('coach.done', { r: num(right), n: num(shown) })), h('p', { class: 'muted' }, tr('coach.wrong_again')), h('a', { class: 'btn primary', href: '#/quiz' }, tr('coach.continue')), ' ', h('a', { class: 'btn', href: '#/' }, tr('title.home'))));
  };
  function drawItem(it) {
    shown++;
    const card = h('div', { class: 'card' }); stage.append(h('p', { class: 'muted small' }, `${num(shown)} / ${num(items.length)}`), card);
    const say = h('button', { class: 'icon-btn', 'aria-label': tr('wc.listen'), onclick: () => speak(it.term, 'us', {}) }, icon('volume'));
    if (it.kind === 'show') { card.append(h('div', { class: 'row between' }, h('strong', { dir: 'ltr' }, it.term), say), h('p', { class: isArabic(it.mean) ? 'ar' : '', dir: isArabic(it.mean) ? 'rtl' : 'ltr', lang: isArabic(it.mean) ? 'ar' : 'en' }, it.mean || ''), it.sentence ? h('p', { dir: 'ltr' }, it.sentence) : null, h('button', { class: 'btn primary', onclick: () => { i++; next(); } }, tr('coach.next'))); return; }
    card.append(h('p', { class: 'muted small' }, it.kind === 'blank' ? (it.own ? tr('coach.blank_own') : tr('coach.blank')) : tr('coach.meaning_q')),
      it.kind === 'blank' ? h('p', { dir: 'ltr', style: 'font-size:1.15rem' }, it.q) : h('div', { class: 'row between' }, h('strong', { dir: 'ltr', style: 'font-size:1.4rem' }, it.q), say));
    const fb = h('div', {}); const btns = it.options.map((o) => h('button', { class: 'btn', style: 'display:block;width:100%;margin:6px 0', dir: isArabic(o) ? 'rtl' : 'ltr', onclick: async () => {
      btns.forEach((b) => (b.disabled = true)); const ok = o === it.answer; if (ok) right++; if (String(o || '').trim()) await recordAnswer(it.term, ok); // خيار فاضي مش إجابة
      btns.forEach((b, k) => { if (it.options[k] === it.answer) b.classList.add('primary'); });
      fb.append(h('p', { class: 'coach-fb' }, ok ? tr('coach.right') : tr('coach.wrong', { a: iso(it.answer) })), h('p', { class: 'muted small', dir: 'ltr' }, it.kind === 'blank' ? it.sentence : (it.sentence || '')), h('button', { class: 'btn primary', onclick: () => { i++; next(); } }, tr('coach.next')));
      // سطر الرد (خصوصًا «الإجابة الصحيحة») كان بيقع تحت شريط التابات في آخر الشاشة، فبيتقطع.
      // بنزوّد مسافة تحت وننزّل عليه بالصفحة عشان يتقري كامل.
      // سكرول فوري لآخر الصفحة (السكرول الناعم كان بيتقطع والنص يفضل تحت شريط التابات)
      requestAnimationFrame(() => { const el = document.scrollingElement || document.documentElement; el.scrollTop = el.scrollHeight; }); } }, o));
    card.append(...btns, fb);
  }
  next();
}
