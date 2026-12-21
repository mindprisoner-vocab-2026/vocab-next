// Daily challenge: 5 words in 60 seconds. Arabic prompt, choose the English word. Also the friend challenge (same 5 words from a link).
import { icon } from '../../components/icons.js';
import { h, ar, clear, spinner } from '../dom.js';
import { getWord, termsOfLists, getAllStates, recordAnswer, saveResult, kvGet, kvSet } from '../store.js';
import { shuffle, sample, todayKey, arNum } from '../utils.js';
import { toast } from '../../components/toast.js';
import { t as tr, num } from '../i18n.js';

const SECONDS = 60;
const enc = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = (s) => { try { const o = JSON.parse(decodeURIComponent(escape(atob(String(s).replace(/-/g, '+').replace(/_/g, '/'))))); return o && Array.isArray(o.w) && o.w.length >= 3 ? o : null; } catch { return null; } };
const clean = (s, n = 40) => String(s || '').replace(/[<>]/g, '').slice(0, n);

async function pickSet() {
  const mine = await termsOfLists(null); const states = new Map((await getAllStates()).map((s) => [s.term, s]));
  const order = shuffle(mine).sort((a, b) => ((states.get(a)?.status === 'learned') - (states.get(b)?.status === 'learned')));
  const own = []; for (const t of order) { if (own.length >= 8) break; const w = await getWord(t); const a = w?.meanings?.[0]?.short_ar; if (a) own.push({ en: t, ar: a, mine: true }); }
  let extra = []; if (own.length < 8) { try { const d = await (await fetch('./data/distractors.json')).json(); const have = new Set(own.map((x) => x.en)); extra = sample(d.filter((x) => !have.has(x.w) && x.ar), 8 - own.length).map((x) => ({ en: x.w, ar: x.ar, mine: false })); } catch { /* offline: use what we have */ } }
  const all = own.concat(extra); return { words: all.slice(0, 5), distract: all.slice(5, 8) };
}
export async function render(host, { params }) {
  const area = h('div', {}); host.append(h('h1', {}, [icon('sparkles'), tr('ch.today')]), area);
  const friend = params.p ? dec(params.p) : null; const log = (await kvGet('challengeLog')) || []; const today = todayKey();
  const doneToday = log.find((x) => x.day === today && !x.friend);
  if (params.p && !friend) { area.append(h('p', { class: 'muted' }, tr('ch.bad_link'))); }
  let set;
  const intro = () => {
    clear(area);
    area.append(h('div', { class: 'card' },
      friend ? h('div', {}, h('h2', {}, tr('ch.challenged_you')), h('p', {}, `Same 5 words. They scored ${Number(params.s) || 0}/5` + (Number(params.t) ? ` in ${Number(params.t)} seconds.` : '.') + ' Can you beat it?')) :
        h('div', {}, h('h2', {}, tr('ch.five_in_min')), h('p', { class: 'muted' }, tr('ch.lead')), doneToday ? h('p', {}, tr('ch.today_result', { score: num(doneToday.score), sec: num(doneToday.sec) })) : null),
      h('button', { class: 'btn primary wide big', onclick: start }, [icon('play'), friend ? tr('ch.accept') : (doneToday ? tr('ch.play_again') : tr('ch.start'))])));
  };
  async function start() {
    clear(area); area.append(spinner(tr('ch.preparing')));
    if (friend) set = { words: friend.w.slice(0, 5).map((x) => ({ en: clean(x[0]), ar: clean(x[1]) })), distract: (friend.d || []).slice(0, 3).map((x) => ({ en: clean(x[0]), ar: clean(x[1]) })) };
    else set = await pickSet();
    if (!friend) { const mine = new Set(await termsOfLists(null)); set.words.forEach((x) => { x.mine = mine.has(x.en); }); }
    if (set.words.length < 3) { clear(area); area.append(h('div', { class: 'card' }, h('p', {}, 'Save a few words with Arabic first, then come back. Or connect to the internet and try again.'), h('a', { class: 'btn', href: '#/' }, tr('ch.home')))); return; }
    run();
  }
  function run() {
    let i = 0, score = 0; const wrong = []; const t0 = Date.now(); let over = false; let timer;
    const pool = set.words.concat(set.distract); const order = shuffle(set.words);
    const timerEl = h('span', { class: 'timer', role: 'timer' });
    const tick = () => { const left = Math.max(0, SECONDS - (Date.now() - t0) / 1000); clear(timerEl); timerEl.append(icon('clock'), ' ' + arNum(Math.ceil(left)) + tr('ch.sec')); if (left <= 0) finish(); };
    timer = setInterval(tick, 250); tick();
    function show() {
      if (over) return; clear(area); const q = order[i];
      const opts = shuffle([q, ...sample(pool.filter((x) => x.en !== q.en), 3)]);
      area.append(h('div', { class: 'quiz-top' }, h('span', { class: 'muted' }, `السؤال ${arNum(i + 1)} من ${arNum(order.length)}`), timerEl),
        h('div', { class: 'progress-bar' }, h('div', { style: `width:${(i / order.length) * 100}%` })),
        h('div', { class: 'card q-card' }, h('div', { class: 'short-ar big' }, ar(q.ar)), h('div', { class: 'options' }, opts.map((o, k) => h('button', { class: 'option', onclick: (e) => pick(q, o, e.currentTarget) }, h('span', { class: 'num' }, arNum(k + 1)), h('span', {}, o.en))))));
    }
    function pick(q, o, btn) {
      if (over) return; const ok = o.en === q.en; if (ok) score++; else wrong.push(q.en);
      if (q.mine && String(o.en || '').trim()) recordAnswer(q.en, ok); // اختيار فاضي مش إجابة
      area.querySelectorAll('.option').forEach((b) => { b.disabled = true; if (b.textContent.slice(1) === q.en) b.classList.add('right'); }); if (!ok) btn.classList.add('wrongpick');
      const next = () => { i++; i >= order.length ? finish() : show(); };
      if (ok) { setTimeout(next, 1000); return; } // ثانية كاملة للتغذية الراجعة
      // غلط: مفيش نقل تلقائي — بنستنى المستخدم يدوس «السؤال اللي بعده» (أو يدوس على الكارت).
      const goNext = h('button', { class: 'btn primary wide', type: 'button', onclick: next }, tr('ch.next'));
      const qc = area.querySelector('.q-card');
      if (qc) { qc.append(goNext); qc.addEventListener('click', (e) => { if (e.target.closest('button, a, .option, input, label')) return; next(); }); } // أي دوسة على الكارت بعد الغلط بتنقل، ما عدا الزراير والخيارات
    }
    async function finish() {
      if (over) return; over = true; clearInterval(timer); const sec = Math.min(SECONDS, Math.round((Date.now() - t0) / 1000)); const total = order.length;
      try { await saveResult({ kind: 'challenge', total: Math.min(total, i + (0)), correct: score, durationSec: sec, wrongTerms: wrong, listIds: [] }); }
      catch { toast(tr('err.result_failed'), 'error', 5000); }
      const l = ((await kvGet('challengeLog')) || []).slice(-60); l.push({ day: today, score, total, sec, friend: !!friend }); await kvSet('challengeLog', l);
      import('../../services/community.js').then((c) => c.signedIn() && !friend && c.postEvent('challenge', { score, total, sec })).catch(() => {});
      // لو اللي بيبعت التحدي مسجل، بنحط اسمه في اللينك عشان اللي يرد يعرف يبعتله النتيجة.
      let myName = '';
      try { const c = await import('../../services/community.js'); if (c.signedIn()) { const p = await c.myProfile(); myName = (p && p.username) || ''; } } catch { /* مش مسجل */ }
      const link = location.origin + location.pathname + '#/challenge?p=' + enc({ w: set.words.map((x) => [x.en, x.ar]), d: set.distract.map((x) => [x.en, x.ar]) }) + '&s=' + score + '&t=' + sec + (myName ? '&u=' + encodeURIComponent(myName) : '');
      // اللي رد على تحدي حد تاني: بنبعت النتيجة على الفيد، فاللي بعت التحدي يشوف مين غلبه.
      if (friend && params.u) { import('../../services/community.js').then((c) => c.signedIn() && c.postEvent('challenge', { score, total, sec, vs: String(params.u).slice(0, 20), vsScore: Number(params.s) || 0 })).catch(() => {}); }
      let verdict = null; if (friend) { const fs = Number(params.s) || 0, ft = Number(params.t) || 0; verdict = score > fs || (score === fs && sec < ft) ? tr('ch.you_won') : score === fs && sec === ft ? tr('ch.draw') : tr('ch.you_lost'); }
      const arOf = new Map([...set.words, ...set.distract].map((x) => [x.en, x.ar]));
      const uniq = [...new Set(wrong)];
      const best = Math.max(0, ...l.filter((x) => !x.friend).map((x) => x.score));
      const days = new Set(l.filter((x) => !x.friend).map((x) => x.day));
      let streak = 0; const dd = new Date(); while (days.has(todayKey(dd))) { streak++; dd.setDate(dd.getDate() - 1); }
      const wrongList = uniq.length ? h('div', { class: 'wrong-list' }, h('p', { class: 'muted small' }, tr('ch.to_review')),
        ...uniq.map((w) => h('div', { class: 'row between gap wrong-row' },
          h('div', {}, h('strong', { dir: 'ltr', lang: 'en' }, w), arOf.get(w) ? h('div', { class: 'muted small', dir: 'rtl', lang: 'ar' }, arOf.get(w)) : null),
          h('a', { class: 'btn small', href: '#/word/' + encodeURIComponent(w) }, tr('ch.open_card'))))) : null;
      clear(area); area.append(h('div', { class: 'card results' }, h('h2', {}, verdict || (score >= 4 ? tr('ch.great') : tr('ch.done'))), h('div', { class: 'stats-grid' }, h('div', { class: 'stat' }, h('div', { class: 'stat-n' }, `${arNum(score)}/${arNum(total)}`), h('div', { class: 'muted' }, tr('ch.score'))), h('div', { class: 'stat' }, h('div', { class: 'stat-n' }, arNum(sec) + tr('ch.sec')), h('div', { class: 'muted' }, tr('ch.time'))), h('div', { class: 'stat' }, h('div', { class: 'stat-n' }, best ? arNum(best) : '—'), h('div', { class: 'muted' }, tr('ch.best'))), h('div', { class: 'stat' }, h('div', { class: 'stat-n' }, arNum(streak)), h('div', { class: 'muted' }, tr('ch.streak')))),
        wrongList,
        h('div', { class: 'row gap wrap' }, h('button', { class: 'btn primary', onclick: async () => {
          const text = `I scored ${score}/5 in ${sec}s on today's word challenge. Can you beat me?`;
          try { if (navigator.share) { await navigator.share({ title: tr('ch.words_challenge'), text, url: link }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
          try { await navigator.clipboard.writeText(text + ' ' + link); toast(tr('ch.link_copied'), 'success'); } catch { prompt(tr('ch.copy_link'), link); }
        } }, tr('ch.challenge_friend')), h('a', { class: 'btn', href: '#/' }, tr('ch.home')))));
    }
    show();
  }
  intro();
}
