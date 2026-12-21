// اسمع وانت ماشي: بيقرا كلمات القائمة ورا بعض، والشاشة تقدر تقفل والكلام يكمّل.
// الفكرة: مفيش مؤقتات هي اللي بتحرّك التسلسل، كل خطوة بتبدأ لما اللي قبلها تخلص (onend)،
// وفيه مقطع صامت شغال في الخلفية عشان المتصفح يعتبر الصفحة "بتشغّل صوت" وما يجمّدهاش وهو مقفول.
import { icon } from '../../components/icons.js';
import { h, clear, notice } from '../dom.js';
import { getLists, termsOfLists, getWord, getSettings, worldSettings, saveWord } from '../store.js';
import { isBlocked } from '../../services/dataSaver.js';
import { translateBatch, setForceTranslate } from '../../services/translationService.js';
import { speechSupported, say, stopSpeaking, accentLang, speechStats, getVoicePref } from '../../services/speechService.js';
import { langOf, accentOf } from '../../services/wordLang.js';
// رسالة فشل الصوت بتتحمّل لوحدها: لو الملف ده اتأخر أو ماوصلش، صفحة «اسمع» تفضل شغالة بدل ما تقع كلها.
let showAudioFail = () => {};
import('../../components/audioFail.js').then((m) => { showAudioFail = m.showAudioFail; }).catch(() => {});
import { t as tr, num } from '../i18n.js';

// مقطع صامت قصير بيلف على نفسه: دوره إنه يخلّي المتصفح شايف إن في صوت شغال.
const SILENCE = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQQAAAAAAA==';

// جلسة الاستماع الشغّالة (واحدة بس): بتفضل شغّالة لما تفتح تاب تاني، ومعاها شريط صغير ثابت فيه الكلمة الحالية وإيقاف مؤقت وإيقاف تام.
let activeSession = null; let mini = null;
function syncMini() {
  if (activeSession && activeSession.isDone() && !/^#\/listen/.test(location.hash)) { activeSession.halt(); return; } // خلصت القايمة وانت في تاب تاني: الجلسة بتتقفل لوحدها
  window.__listenActive = !!activeSession;
  const show = !!activeSession && !activeSession.isDone() && !/^#\/listen/.test(location.hash);
  if (!show) { if (mini) mini.hidden = true; document.body.classList.remove('ls-mini-on'); return; }
  if (!mini) {
    mini = h('div', { class: 'ls-mini', role: 'region', 'aria-label': tr('ls.mini_aria') });
    document.body.append(mini);
  }
  const s = activeSession; clear(mini); mini.hidden = false; document.body.classList.add('ls-mini-on');
  // زرارين مختلفين شكلًا وكلامًا: «إيقاف مؤقت» (مربع/سهم) و«اقفل» (×). قبل كده كانوا «إيقاف» و«وقّف» جنب
  // بعض، وكان شكلهم زي زرارين وقف.
  mini.append(
    h('a', { class: 'ls-mini-word', href: '#/listen', dir: 'ltr', lang: 'en' }, icon('headphones'), h('span', {}, s.label())),
    h('button', { class: 'btn small ls-mini-pause', type: 'button', 'aria-label': s.isPlaying() ? tr('ls.pause') : tr('ls.resume'), title: s.isPlaying() ? tr('ls.pause') : tr('ls.resume'), onclick: () => (s.isPlaying() ? s.pause() : s.resume()) }, [icon(s.isPlaying() ? 'pause' : 'play'), h('span', {}, s.isPlaying() ? tr('ls.pause') : tr('ls.resume'))]),
    h('button', { class: 'btn small danger-outline ls-mini-stop', type: 'button', 'aria-label': tr('ls.mini_stop'), title: tr('ls.mini_stop'), onclick: () => s.halt() }, [icon('x'), h('span', {}, tr('ls.mini_stop'))]));
}
window.addEventListener('hashchange', () => { if (activeSession && activeSession.isDone()) activeSession.halt(); syncMini(); });

export async function render(host, { params } = {}) {
  params = params || {};
  const lists = await getLists();
  const title = h('h1', {}, [icon('volume'), tr('ls.title')]);
  const area = h('div', {});
  host.append(title, area);

  if (activeSession) { const v = h('div', { class: 'card ls-player' }); area.append(v); activeSession.setView(v); syncMini(); return; } // رجعت لصفحة الاستماع والجلسة شغّالة: نعرض المشغّل بتاعها
  if (!speechSupported()) { area.append(notice(tr('ls.need_audio'), 'warn')); return; }

  let playing = false, stopped = false, idx = 0, items = [], listName = '';
  // لغة الصوت = لغة العالم (ألماني/فرنسي/إنجليزي)، مش لهجة الإنجليزي دايمًا.
  let voiceLang = accentLang();
  getSettings().then((s2) => { const w = worldSettings(s2).world; if (w === 'de') voiceLang = 'de-DE'; else if (w === 'fr') voiceLang = 'fr-FR'; }).catch(() => {});
  let withExamples = true;
  let voiceChecked = false, noVoice = false;
  let gen = 0;          // كل تشغيل بياخد رقم، والتشغيل القديم بيقف أول ما الرقم يتغيّر
  let keep = null;      // the silent looping element
  let wake = null;      // resolves an in-flight pause so the loop stops waiting
  let view = null;      // the player card, so redraws don't lose the DOM

  const wait = (ms) => new Promise((res) => { const t = setTimeout(() => { wake = null; res(); }, ms); wake = () => { clearTimeout(t); wake = null; res(); }; });

  function meta(it) {
    try {
      if (!('mediaSession' in navigator)) return;
      if (it) navigator.mediaSession.metadata = new MediaMetadata({ title: it.term, artist: it.ar || listName, album: tr('app.name') });
      navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
    } catch { /* older browser */ }
  }
  function handlers() {
    if (!('mediaSession' in navigator)) return;
    const set = (name, fn) => { try { navigator.mediaSession.setActionHandler(name, fn); } catch { /* not supported */ } };
    set('play', () => { if (!playing) resume(); });
    set('pause', () => { if (playing) pause(); });
    set('nexttrack', () => jump(1));
    set('previoustrack', () => jump(-1));
    set('stop', () => stop());
  }

  function startKeepAlive() {
    if (keep) return;
    try { keep = new Audio(SILENCE); keep.loop = true; keep.volume = 0.01; keep.play().catch(() => {}); } catch { keep = null; }
  }
  function stopKeepAlive() { try { keep?.pause(); } catch { /* ignore */ } keep = null; }

  async function buildItems(terms) {
    const out = [];
    for (const t of terms) {
      const e = await getWord(t).catch(() => null);
      const m = e && Array.isArray(e.meanings) ? (e.meanings.find((x) => x && x.common) || e.meanings[0]) : null;
      let ex = '';
      if (e && Array.isArray(e.meanings)) for (const mm of e.meanings) { const found = (mm?.examples || []).find((x) => x && x.en); if (found) { ex = found.en; break; } }
      out.push({ term: t, ar: (e && e.translation_ar) || (m && m.short_ar) || '', ex });
    }
    return out;
  }

  async function loop() {
    const my = ++gen;
    while (playing && idx < items.length && my === gen) {
      const it = items[idx];
      draw(); meta(it);
      const st0 = speechStats.started, t0 = Date.now();
      const vl = accentOf(await langOf(it.term)); // صوت الكلمة بلغتها، مش بلغة الواجهة
      await say(it.term, vl, 0.9);
      if (!playing || my !== gen) break;
      if (!voiceChecked) { // أول كلمة خلصت من غير ما الصوت يبدأ وبسرعة مش معقولة = الجهاز مالوش صوت
        voiceChecked = true;
        if (speechStats.started === st0 && Date.now() - t0 < 700) { playing = false; gen++; stopSpeaking(); stopKeepAlive(); noVoice = true; draw(); return; }
      }
      await wait(550); if (!playing || my !== gen) break;
      if (it.ar) { await say(it.ar, 'ar', 0.95); if (!playing || my !== gen) break; await wait(250); }
      if (withExamples && it.ex) { if (!playing || my !== gen) break; await say(it.ex, vl, 0.95); if (!playing || my !== gen) break; await wait(350); }
      if (my !== gen) break;
      idx++;
    }
    if (playing && my === gen) { playing = false; stopKeepAlive(); draw(); meta(items[Math.min(idx, items.length - 1)]); }
  }

  function draw() {
    syncMini();
    if (!view) return;
    if (noVoice) {
      // صوت الجهاز اختيار صريح: على مسار السيرفر بنقول الصوت مش متاح دلوقتي وزرار محاولة، مفيش كلام عن صوت الجهاز.
      const dev = getVoicePref().src === 'device';
      clear(view);
      view.append(notice(dev ? tr('ls.no_voice', { lang: accentLang() }) : tr('tts.unavailable'), dev ? 'warn' : 'info'),
        h('div', { class: 'ls-btns' },
          dev ? null : h('button', { class: 'btn primary', onclick: () => { noVoice = false; voiceChecked = false; restart(); } }, tr('tts.retry')),
          h('button', { class: 'btn', onclick: () => stop() }, tr('ls.exit'))));
      return;
    }
    const done = idx >= items.length;
    const it = done ? items[items.length - 1] : items[idx];
    clear(view);
    view.append(
      h('p', { class: 'muted small' }, listName + ' · ' + tr('ls.progress', { shown: num(Math.min(idx + 1, items.length)), total: num(items.length) })),
      h('div', { class: 'ls-word' }, it ? it.term : ''),
      h('div', { class: 'ls-ar' }, it && it.ar ? it.ar : ''),
      // وضع التوفير بيقفل الترجمة، فالكلمات بتيجي من غير معناها العربي: بنقول كده مرة واحدة وبندي طريق بدوسة واحدة.
      (missAr() && isBlocked('translate')) ? h('div', { class: 'notice info', role: 'status' },
        h('span', {}, tr('doc.tr_saver') + ' '),
        h('button', { class: 'btn small primary', type: 'button', onclick: (e) => { e.currentTarget.disabled = true; fillAr(); } }, tr('doc.tr_anyway'))) : null,
      done ? h('p', { class: 'muted' }, tr('ls.done')) : null,
      h('div', { class: 'ls-btns' },
        h('button', { class: 'btn', onclick: () => jump(-1) }, tr('ls.prev')),
        h('button', { class: 'btn primary big', onclick: () => (done ? restart() : (playing ? pause() : resume())) }, done ? tr('ls.again') : (playing ? tr('ls.pause') : tr('ls.resume'))),
        h('button', { class: 'btn', onclick: () => jump(1) }, tr('ls.next'))),
      h('p', { class: 'muted small' }, tr('ls.hint')),
      h('button', { class: 'btn', onclick: () => stop() }, tr('ls.exit')));
  }
  // «ترجم على أي حال» للجلسة دي: بنفتح بوابة الترجمة مؤقتًا، بنجيب المعاني الغايبة، وبنحفظها مع الكلمة.
  let arBusy = false;
  const missAr = () => items.filter((x) => !x.ar).length;
  async function fillAr() {
    if (arBusy) return; arBusy = true;
    setForceTranslate(true);
    try {
      const miss = items.filter((x) => !x.ar);
      const got = await translateBatch(miss.map((x) => x.term), 'ar');
      for (let i = 0; i < miss.length; i++) {
        const ar = String((got && got[i]) || '').trim(); if (!ar) continue;
        miss[i].ar = ar;
        const e = await getWord(miss[i].term).catch(() => null);
        if (e) { e.translation_ar = ar; try { await saveWord(e); } catch { try { const m = await import('../../components/toast.js'); m.toast(tr('err.save_failed'), 'error', 5000); } catch { /* مفيش */ } } }
      }
    } catch { /* فشلت: السطر بيفضل ظاهر والمستخدم يدوس تاني */ }
    finally { setForceTranslate(false); arBusy = false; if (view) draw(); }
  }
  function restart() { idx = 0; voiceChecked = false; noVoice = false; playing = true; startKeepAlive(); handlers(); meta(items[0]); draw(); loop(); }

  function pause() { playing = false; gen++; wake?.(); stopSpeaking(); stopKeepAlive(); meta(items[idx]); draw(); }
  function resume() {
    if (!items.length || playing) return;
    playing = true; startKeepAlive(); handlers(); meta(items[idx]); draw(); loop();
  }
  function jump(d) {
    idx = Math.max(0, Math.min(items.length - 1, idx + d));
    const was = playing;
    playing = false; gen++; wake?.(); stopSpeaking();
    if (was) { playing = true; meta(items[idx]); draw(); loop(); } else { meta(items[idx]); draw(); }
  }
  function halt() {
    playing = false; stopped = true; gen++; wake?.(); stopSpeaking(); stopKeepAlive();
    try { if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'none'; } catch { /* ignore */ }
    if (activeSession === session) activeSession = null; syncMini();
  }
  function stop() { halt(); location.hash = '#/lists'; }
  const session = { isPlaying: () => playing, isDone: () => !items.length || idx >= items.length, label: () => (items[Math.min(idx, Math.max(0, items.length - 1))] || {}).term || '', pause: () => pause(), resume: () => resume(), halt: () => halt(), setView: (v) => { view = v; draw(); } };

  // ---------- the picker ----------
  const sel = h('select', { class: 'input', 'aria-label': tr('ls.pick') },
    lists.map((l) => h('option', { value: l.id, selected: params.list === l.id }, tr('qz.list_opt', { name: l.name, n: (l.terms || []).length }))));
  const exBox = h('label', { class: 'check-inline' }, h('input', { type: 'checkbox', checked: true, onchange: (e) => { withExamples = e.currentTarget.checked; } }), tr('ls.examples'));

  if (!lists.length) { area.append(notice(tr('ls.empty'), 'warn')); return; }

  area.append(h('div', { class: 'card' },
    h('label', {}, tr('ls.pick'), sel),
    h('div', { class: 'checks' }, exBox),
    h('button', { class: 'btn primary wide big', onclick: async (e) => {
      const btn = e.currentTarget; btn.disabled = true; btn.textContent = tr('ls.loading');
      const terms = await termsOfLists([sel.value]);
      items = await buildItems(terms);
      listName = (lists.find((l) => l.id === sel.value) || {}).name || '';
      btn.disabled = false; btn.textContent = tr('ls.start');
      if (!items.length) { area.append(notice(tr('ls.empty'), 'warn')); return; }
      idx = 0; stopped = false;
      clear(area);
      view = h('div', { class: 'card ls-player' });
      area.append(view);
      activeSession = session; playing = true; startKeepAlive(); handlers(); draw(); meta(items[0]);
      loop();
    } }, tr('ls.start'))));
  // لو جاي من لينك فيه قائمة معيّنة، ابدأ على طول
  if (params.list) setTimeout(() => area.querySelector('button.primary')?.click(), 0);
}
