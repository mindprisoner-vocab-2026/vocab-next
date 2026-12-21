// Daily challenge: 5 words in 60 seconds. Arabic prompt, choose the English word. Also the friend challenge (same 5 words from a link).
import { icon } from '../../components/icons.js';
import { h, ar, clear, spinner } from '../dom.js';
import { getWord, termsOfLists, getAllStates, recordAnswer, saveResult, kvGet, kvSet } from '../store.js';
import { shuffle, sample, todayKey } from '../utils.js';
import { toast } from '../../components/toast.js';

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
  const area = h('div', {}); host.append(h('h1', {}, [icon('sparkles'), 'Daily challenge']), area);
  const friend = params.p ? dec(params.p) : null; const log = (await kvGet('challengeLog')) || []; const today = todayKey();
  const doneToday = log.find((x) => x.day === today && !x.friend);
  if (params.p && !friend) { area.append(h('p', { class: 'muted' }, 'This challenge link is not valid.')); }
  let set;
  const intro = () => {
    clear(area);
    area.append(h('div', { class: 'card' },
      friend ? h('div', {}, h('h2', {}, 'A friend challenged you'), h('p', {}, `Same 5 words. They scored ${Number(params.s) || 0}/5` + (Number(params.t) ? ` in ${Number(params.t)} seconds.` : '.') + ' Can you beat it?')) :
        h('div', {}, h('h2', {}, '5 words in 1 minute'), h('p', { class: 'muted' }, 'You see an Arabic word. Tap the English word. Fast and calm.'), doneToday ? h('p', {}, `Today you scored ${doneToday.score}/5 in ${doneToday.sec}s. You can play again for fun.`) : null),
      h('button', { class: 'btn primary wide big', onclick: start }, [icon('play'), friend ? 'Accept the challenge' : (doneToday ? 'Play again' : 'Start')])));
  };
  async function start() {
    clear(area); area.append(spinner('Getting your words…'));
    if (friend) set = { words: friend.w.slice(0, 5).map((x) => ({ en: clean(x[0]), ar: clean(x[1]) })), distract: (friend.d || []).slice(0, 3).map((x) => ({ en: clean(x[0]), ar: clean(x[1]) })) };
    else set = await pickSet();
    if (!friend) { const mine = new Set(await termsOfLists(null)); set.words.forEach((x) => { x.mine = mine.has(x.en); }); }
    if (set.words.length < 3) { clear(area); area.append(h('div', { class: 'card' }, h('p', {}, 'Save a few words with Arabic first, then come back. Or connect to the internet and try again.'), h('a', { class: 'btn', href: '#/' }, 'Go home'))); return; }
    run();
  }
  function run() {
    let i = 0, score = 0; const wrong = []; const t0 = Date.now(); let over = false; let timer;
    const pool = set.words.concat(set.distract); const order = shuffle(set.words);
    const timerEl = h('span', { class: 'timer', role: 'timer' });
    const tick = () => { const left = Math.max(0, SECONDS - (Date.now() - t0) / 1000); clear(timerEl); timerEl.append(icon('clock'), ' ' + Math.ceil(left) + 's'); if (left <= 0) finish(); };
    timer = setInterval(tick, 250); tick();
    function show() {
      if (over) return; clear(area); const q = order[i];
      const opts = shuffle([q, ...sample(pool.filter((x) => x.en !== q.en), 3)]);
      area.append(h('div', { class: 'quiz-top' }, h('span', { class: 'muted' }, `Word ${i + 1} of ${order.length}`), timerEl),
        h('div', { class: 'progress-bar' }, h('div', { style: `width:${(i / order.length) * 100}%` })),
        h('div', { class: 'card q-card' }, h('div', { class: 'short-ar big' }, ar(q.ar)), h('div', { class: 'options' }, opts.map((o, k) => h('button', { class: 'option', onclick: (e) => pick(q, o, e.currentTarget) }, h('span', { class: 'num' }, k + 1), h('span', {}, o.en))))));
    }
    function pick(q, o, btn) {
      if (over) return; const ok = o.en === q.en; if (ok) score++; else wrong.push(q.en);
      if (q.mine) recordAnswer(q.en, ok);
      area.querySelectorAll('.option').forEach((b) => { b.disabled = true; if (b.textContent.slice(1) === q.en) b.classList.add('right'); }); if (!ok) btn.classList.add('wrongpick');
      setTimeout(() => { i++; i >= order.length ? finish() : show(); }, ok ? 350 : 800);
    }
    async function finish() {
      if (over) return; over = true; clearInterval(timer); const sec = Math.min(SECONDS, Math.round((Date.now() - t0) / 1000)); const total = order.length;
      try { await saveResult({ kind: 'challenge', total: Math.min(total, i + (0)), correct: score, durationSec: sec, wrongTerms: wrong, listIds: [] }); } catch { /* ignore */ }
      const l = ((await kvGet('challengeLog')) || []).slice(-60); l.push({ day: today, score, total, sec, friend: !!friend }); await kvSet('challengeLog', l);
      import('../../services/community.js').then((c) => c.signedIn() && !friend && c.postEvent('challenge', { score, total, sec })).catch(() => {});
      const link = location.origin + location.pathname + '#/challenge?p=' + enc({ w: set.words.map((x) => [x.en, x.ar]), d: set.distract.map((x) => [x.en, x.ar]) }) + '&s=' + score + '&t=' + sec;
      let verdict = null; if (friend) { const fs = Number(params.s) || 0, ft = Number(params.t) || 0; verdict = score > fs || (score === fs && sec < ft) ? 'You beat your friend!' : score === fs && sec === ft ? 'A tie!' : 'Your friend won this round.'; }
      clear(area); area.append(h('div', { class: 'card results' }, h('h2', {}, verdict || (score >= 4 ? 'Great!' : 'Done')), h('div', { class: 'stats-grid' }, h('div', { class: 'stat' }, h('div', { class: 'stat-n' }, `${score}/${total}`), h('div', { class: 'muted' }, 'Score')), h('div', { class: 'stat' }, h('div', { class: 'stat-n' }, sec + 's'), h('div', { class: 'muted' }, 'Time'))),
        wrong.length ? h('p', { class: 'muted' }, 'To review: ' + [...new Set(wrong)].join(', ')) : null,
        h('div', { class: 'row gap wrap' }, h('button', { class: 'btn primary', onclick: async () => {
          const text = `I scored ${score}/5 in ${sec}s on today's word challenge. Can you beat me?`;
          try { if (navigator.share) { await navigator.share({ title: 'Word challenge', text, url: link }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
          try { await navigator.clipboard.writeText(text + ' ' + link); toast('Link copied. Send it to your friend.', 'success'); } catch { prompt('Copy this link', link); }
        } }, 'Challenge a friend'), h('a', { class: 'btn', href: '#/' }, 'Home'))));
    }
    show();
  }
  intro();
}
