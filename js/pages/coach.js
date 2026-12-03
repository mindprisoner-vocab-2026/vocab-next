// Local study helper. Everything is built on the device from the user's own words, saved sentences and SRS history. No server, no AI service, free.
import { h, clear } from '../dom.js';
import { icon } from '../../components/icons.js';
import { termsOfLists, getState, getWord, getContexts, recordAnswer, kvGet, kvSet, isDueState } from '../store.js';
import { speak } from '../../services/speechService.js';
import { todayKey } from '../utils.js';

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
async function sentenceFor(term, entry) {
  const ctx = await getContexts(term); if (ctx.length) { const c = ctx[Math.floor(Math.random() * ctx.length)]; return { s: c.s, w: c.w || term, own: true }; }
  for (const m of entry?.meanings || []) for (const e of m.examples || []) if (e.en && new RegExp('\\b' + esc(term), 'i').test(e.en)) return { s: e.en, w: (e.en.match(new RegExp('\\b' + esc(term) + '\\w*', 'i')) || [term])[0], own: false };
  return null;
}
const meaningOf = (e) => e?.meanings?.[0]?.short_ar || e?.meanings?.[0]?.def_en?.slice(0, 70) || '';
export async function buildItems(terms, pool) {
  const items = [];
  const metaPool = []; for (const t of pool) { const e = await getWord(t); const m = meaningOf(e); if (m) metaPool.push({ t, m }); }
  for (const t of terms) {
    const entry = await getWord(t); const mean = meaningOf(entry); const sen = await sentenceFor(t, entry);
    const others = shuffle(metaPool.filter((x) => x.t !== t));
    if (sen) { // fill the blank, options are the user's own other words
      const blank = sen.s.replace(new RegExp(esc(sen.w), 'i'), '_____'); const opts = shuffle([t, ...others.slice(0, 3).map((x) => x.t)]);
      if (blank !== sen.s && opts.length >= 2) items.push({ term: t, mean, sentence: sen.s, own: sen.own, kind: 'blank', q: blank, options: opts, answer: t });
    }
    if (mean && others.length >= 1) { const opts = shuffle([mean, ...others.slice(0, 3).map((x) => x.m)]); items.push({ term: t, mean, sentence: sen?.s, own: sen?.own, kind: 'meaning', q: t, options: opts, answer: mean }); }
    if (!items.find((i) => i.term === t)) items.push({ term: t, mean, sentence: sen?.s, own: sen?.own, kind: 'show', q: t });
  }
  return items;
}
export async function render(host) {
  host.append(h('h1', { dir: 'rtl' }, [icon('sparkles'), 'مساعد كلمتك']));
  const box = h('div', { dir: 'rtl' }); host.append(box);
  const terms = await pickDaily(5);
  if (!terms.length) { box.append(h('p', { class: 'muted' }, 'ضيف كلمات لقوايمك الأول، وأنا هختار منها كل يوم كلمات تذاكرها.'), h('a', { class: 'btn primary', href: '#/' }, 'ابحث عن كلمة')); return; }
  box.append(h('p', { class: 'muted' }, 'اخترتلك النهاردة الكلمات اللي محتاجة تركيز من قوايمك، وكل الأسئلة من جمل وكلمات انت حفظتها بنفسك.'));
  const items = await buildItems(terms, await termsOfLists(null)); let i = 0, right = 0;
  const stage = h('div', {}); box.append(stage);
  const next = () => {
    clear(stage);
    if (i >= items.length) { stage.append(h('div', { class: 'card' }, h('h2', {}, `خلصت: ${right} من ${items.length}`), h('p', { class: 'muted' }, 'الكلمات اللي غلطت فيها هتظهرلك تاني في التمرين.'), h('a', { class: 'btn primary', href: '#/quiz' }, 'كمّل تمرين'), ' ', h('a', { class: 'btn', href: '#/' }, 'الرئيسية'))); return; }
    const it = items[i]; const card = h('div', { class: 'card' }); stage.append(h('p', { class: 'muted small' }, `${i + 1} / ${items.length}`), card);
    const say = h('button', { class: 'icon-btn', 'aria-label': 'سمّع', onclick: () => speak(it.term, 'us', {}) }, icon('volume'));
    if (it.kind === 'show') { card.append(h('div', { class: 'row between' }, h('strong', { dir: 'ltr' }, it.term), say), h('p', { class: 'ar' }, it.mean || ''), it.sentence ? h('p', { dir: 'ltr' }, it.sentence) : null, h('button', { class: 'btn primary', onclick: () => { i++; next(); } }, 'التالي')); return; }
    card.append(h('p', { class: 'muted small' }, it.kind === 'blank' ? (it.own ? 'من جملة انت حفظتها: اختار الكلمة الناقصة' : 'اختار الكلمة الناقصة') : 'معنى الكلمة دي إيه؟'),
      it.kind === 'blank' ? h('p', { dir: 'ltr', style: 'font-size:1.15rem' }, it.q) : h('div', { class: 'row between' }, h('strong', { dir: 'ltr', style: 'font-size:1.4rem' }, it.q), say));
    const fb = h('div', {}); const btns = it.options.map((o) => h('button', { class: 'btn', style: 'display:block;width:100%;margin:6px 0', dir: it.kind === 'blank' ? 'ltr' : 'rtl', onclick: async () => {
      btns.forEach((b) => (b.disabled = true)); const ok = o === it.answer; if (ok) right++; await recordAnswer(it.term, ok);
      btns.forEach((b, k) => { if (it.options[k] === it.answer) b.classList.add('primary'); });
      fb.append(h('p', {}, ok ? 'صح 👏' : `غلط. الإجابة: ${it.answer}`), h('p', { class: 'muted small', dir: 'ltr' }, it.kind === 'blank' ? it.sentence : (it.sentence || '')), h('button', { class: 'btn primary', onclick: () => { i++; next(); } }, 'التالي')); } }, o));
    card.append(...btns, fb);
  };
  next();
}
