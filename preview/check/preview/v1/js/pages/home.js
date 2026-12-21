import { icon } from '../../components/icons.js';
import { h } from '../dom.js';
import { kvGet, getStats, getLists } from '../store.js';
import { todayTerms } from './review.js';
import { parseTerms } from '../utils.js';
import { wordOfTheDay } from '../../services/features.js';
import { getWord } from '../store.js';
import { speak } from '../../services/speechService.js';

// Optional voice input (Web Speech API). English / Arabic toggle; always stops itself; clear message when the browser has no support.
function voiceButton(input, submit) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition; let lang = 'en-US'; let rec = null; let timer;
  const note = h('div', { class: 'voice-note muted small', role: 'status', 'aria-live': 'polite' });
  const mic = h('button', { class: 'btn big mic-btn', type: 'button', 'aria-label': 'Speak a word' }, icon('mic'));
  const tog = h('button', { class: 'btn big lang-toggle', type: 'button', 'aria-label': 'Voice language: English. Tap to switch to Arabic' }, 'EN');
  const stop = () => { clearTimeout(timer); try { rec?.stop(); } catch { /* already stopped */ } rec = null; mic.classList.remove('listening'); mic.textContent = 'Mic'; };
  tog.onclick = () => { lang = lang === 'en-US' ? 'ar-EG' : 'en-US'; tog.textContent = lang === 'en-US' ? 'EN' : 'عربي'; tog.setAttribute('aria-label', 'Voice language: ' + (lang === 'en-US' ? 'English. Tap to switch to Arabic' : 'Arabic. Tap to switch to English')); };
  mic.onclick = () => {
    if (!SR) { note.textContent = 'Voice input is not supported in this browser. Try Chrome on Android, or type the word.'; return; }
    if (rec) { stop(); note.textContent = ''; return; }
    rec = new SR(); rec.lang = lang; rec.interimResults = true; rec.maxAlternatives = 1; let got = '';
    rec.onstart = () => { mic.classList.add('listening'); mic.textContent = 'Listening…'; note.textContent = lang === 'en-US' ? 'Listening… say the word' : 'بسمعك… قول الكلمة'; };
    rec.onresult = (e) => { got = [...e.results].map((r) => r[0].transcript).join(' ').trim(); input.value = got; };
    rec.onerror = (e) => { stop(); note.textContent = e.error === 'not-allowed' ? 'Microphone permission is blocked. Allow it in the browser settings.' : e.error === 'no-speech' ? 'I did not hear anything. Tap the mic and try again.' : 'Voice input failed. Please type the word.'; };
    rec.onend = () => { const t = got; stop(); if (t) { note.textContent = ''; submit(); } };
    try { rec.start(); timer = setTimeout(stop, 12000); } catch { stop(); note.textContent = 'Could not start the microphone.'; }
  };
  window.addEventListener('pagehide', stop);
  const wrap = h('span', { class: 'voice-wrap' }, mic, tog, note); return wrap;
}
export function searchForm(initial = '') {
  const input = h('input', { id: 'search-input', class: 'input search-input', type: 'search', value: initial, placeholder: 'Search in English or Arabic... ابحث بالعربي', 'aria-label': 'Search for a word or phrase', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
  const form = h('form', { class: 'search-form', role: 'search', onsubmit: (e) => { e.preventDefault(); const t = parseTerms(input.value); if (!t.length) { input.focus(); return; } location.hash = '#/search/' + encodeURIComponent(t.join(', ')); } },
    input, voiceButton(input, () => form.requestSubmit()), h('button', { class: 'btn primary big', type: 'submit' }, [icon('search'), 'Search']));
  return form;
}

async function shareWordCard(t, m) {
  try {
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1350; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 1080, 1350); g.addColorStop(0, '#2f5bd8'); g.addColorStop(1, '#1f8a5b'); x.fillStyle = g; x.fillRect(0, 0, 1080, 1350);
    x.fillStyle = 'rgba(255,255,255,.10)'; x.fillRect(70, 70, 940, 1210);
    x.textAlign = 'center'; x.fillStyle = '#ffffff';
    x.font = 'bold 34px system-ui, sans-serif'; x.fillText('كلمة اليوم', 540, 260);
    x.font = 'bold 110px system-ui, sans-serif'; x.fillText(String(t).slice(0, 18), 540, 560);
    x.font = '54px system-ui, sans-serif'; x.fillText(String(m.short_ar || '').slice(0, 22), 540, 700);
    x.font = '36px system-ui, sans-serif';
    const words = String(m.def_en || '').split(' '); const lines = []; let line = '';
    for (const w2 of words) { if ((line + ' ' + w2).trim().length > 34) { lines.push(line.trim()); line = w2; } else line += ' ' + w2; }
    if (line.trim()) lines.push(line.trim());
    lines.slice(0, 3).forEach((l, i) => x.fillText(l, 540, 810 + i * 52));
    x.font = 'bold 34px system-ui, sans-serif'; x.fillText('كلمة · تعلّم إنجليزي كل يوم', 540, 1180);
    x.font = '26px system-ui, sans-serif'; x.fillText(location.host + location.pathname, 540, 1235);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const file = new File([blob], 'kalima-' + t + '.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch { /* cancelled */ } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'kalima-' + t + '.png'; a.click();
  } catch (e) { console.warn(e); }
}

export async function render(host) {
  const recent = (await kvGet('recent')) || []; const stats = await getStats();
  const nav = (href, label) => h('a', { class: 'btn big nav-btn', href }, label);
  const wotdHost = h('section', { class: 'card wotd', hidden: true });
  wordOfTheDay().then(async (t) => {
    if (!t) return; const w = await getWord(t); const m = w?.meanings?.[0]; wotdHost.hidden = false;
    wotdHost.append(h('div', { class: 'lbl' }, [icon('bell'), 'Word of the day']), h('div', { class: 'row between wrap' },
      h('a', { class: 'word-link wotd-term', href: '#/word/' + encodeURIComponent(t) }, t), h('button', { class: 'icon-btn', 'aria-label': 'Listen to ' + t, onclick: () => speak(t, 'us', w?.audio || {}) }, icon('volume'))),
      h('button', { class: 'btn', onclick: () => shareWordCard(t, m) }, 'شارك كارت'), m ? h('p', { class: 'muted' }, m.short_ar ? [h('span', { dir: 'rtl', lang: 'ar', class: 'ar' }, m.short_ar), ' · '] : '', (m.def_en || '').slice(0, 110)) : h('p', { class: 'muted small' }, 'Open it to download its meaning.'));
  }).catch(() => {});
  const socialHost = h('section', { class: 'card social-card', dir: 'rtl' });
  (async () => { const C = await import('../../services/community.js'); const { icon: ic } = await import('../../components/icons.js');
    const av = (p) => h('span', { class: 'k-av' }, p?.avatar_img ? h('img', { src: p.avatar_img, alt: '', style: 'width:100%;height:100%;border-radius:50%;object-fit:cover' }) : (p?.avatar || '🙂'));
    if (!C.signedIn()) { socialHost.append(h('strong', {}, 'أصحابك في كلمة'), h('p', { class: 'muted small' }, 'اعمل حساب، تابع أصحابك، وشاركوا نصوص وقوايم وتحدوا بعض. اختياري تماما.'), h('a', { class: 'btn primary', href: '#/friends' }, 'ابدأ')); return; }
    (async () => { try { const P = await import('../../services/push.js'); const { getAllStates, isDueState } = await import('../store.js'); const st = await getAllStates(); await P.syncReviewMeta(st.filter((x) => isDueState(x)).length); } catch { /* optional */ } })();
    const [fo, ev] = await Promise.all([C.following(), C.feed()]); const strip = h('div', { class: 'social-strip' }, h('a', { class: 'add', href: '#/friends' }, h('span', { class: 'k-av' }, '+'), 'ضيف'));
    for (const x of fo.slice(0, 12)) strip.append(h('a', { href: '#/friends' }, av(x.profile), (x.profile.display_name || x.profile.username).slice(0, 10)));
    socialHost.append(h('div', { class: 'row between' }, h('strong', {}, 'النشاط'), h('a', { class: 'small', href: '#/friends' }, 'الكل')), strip, h('div', { class: 'row gap wrap', style: 'margin:.6rem 0 .2rem' }, h('a', { class: 'btn', href: '#/sessions' }, '🎧 جلسات صوتية'), h('a', { class: 'btn', href: '#/ask' }, '❓ اسأل عن الكلمة')));
    const txt = (e) => e.kind === 'challenge' ? `جاب ${e.payload.score}/${e.payload.total || 5} في التحدي` : e.kind === 'learned' ? `اتعلم ${e.payload.n} كلمة` : e.kind === 'list' ? 'نشر قايمة' : 'شارك نص';
    for (const e of ev.filter((e) => e.profile).slice(0, 3)) socialHost.append(h('div', { class: 'evl' }, av(e.profile), h('div', { class: 'grow small' }, h('strong', {}, e.profile.display_name || e.profile.username), ' ', txt(e))));
    if (!fo.length && !ev.length) socialHost.append(h('p', { class: 'muted small' }, 'لسه مفيش نشاط. تابع صاحبك بيوزرنيمه أو بلينك الدعوة.'));
  })().catch(() => { socialHost.hidden = true; });
  const migHost = h('section', { class: 'card', dir: 'rtl', hidden: true });
  (async () => { if ((await getLists()).length) return; const M = await import('../../services/migrate.js'); const sum = await M.readOldSummary().catch(() => null); if (!sum || !(sum.words || sum.lists)) return; migHost.hidden = false;
    migHost.append(h('strong', {}, 'لقيت كلماتك في الموقع القديم'), h('p', { class: 'muted small' }, `${sum.lists} قايمة و${sum.words} كلمة. انقلهم بضغطة (نسخ بس، القديم مش بيتلمس).`), h('a', { class: 'btn primary', href: '#/settings' }, 'روح للنقل')); })().catch(() => {});
  const tipsHost = h('section', { class: 'card quick-start', hidden: true, dir: 'rtl' });
  kvGet('tipsSeen').then((seen) => { if (seen) return; tipsHost.hidden = false;
    tipsHost.append(h('h2', {}, 'ابدأ من هنا'), h('ol', {}, h('li', {}, 'اكتب أي كلمة في الخانة فوق، وهتشوف صورتها ومعناها بالعربي.'), h('li', {}, 'دوس "أضف لقايمة" على الكلمة علشان تحفظها.'), h('li', {}, 'افتح "نص" والصق أي نص، ودوس على أي كلمة تسمعها وتترجمها.'), h('li', {}, 'اتمرن كل يوم. البرنامج بيعرض لك كل كلمة في وقتها.')),
      h('button', { class: 'btn primary', onclick: async () => { const { kvSet } = await import('../store.js'); await kvSet('tipsSeen', true); tipsHost.hidden = true; } }, 'تمام'));
  });
  const todayHost = h('section', { class: 'card' });
  const todayN = (await todayTerms()).length;
  todayHost.append(h('h2', {}, [icon('flame'), 'Today']), h('div', { class: 'row gap wrap' },
    h('span', { class: 'badge big' }, `Streak: ${stats.streak} day${stats.streak === 1 ? '' : 's'}`), h('a', { class: 'badge big due-badge', href: '#/quiz' }, `Due today: ${stats.due}`)),
    h('div', { class: 'row gap wrap', style: 'margin-top:.7rem' },
      stats.learning + stats.learned ? h('a', { class: 'btn primary', href: '#/quiz' }, [icon('quiz'), 'Start practice']) : null,
      h('a', { class: 'btn', href: '#/coach' }, [icon('sparkles'), 'مساعد كلمتك']),
      h('a', { class: 'btn', href: '#/challenge' }, [icon('sparkles'), 'Daily challenge']),
      todayN ? h('a', { class: 'btn', href: '#/quiz?mode=today' }, [icon('moon'), 'Bedtime review']) : null));
  host.append(
    h('section', { class: 'hero' }, searchForm()),
    recent.length ? h('div', { class: 'row gap wrap', style: 'margin:.2rem 0 .8rem' }, recent.slice(0, 8).map((t) => h('a', { class: 'badge link', href: '#/word/' + encodeURIComponent(t) }, t))) : null,
    socialHost, migHost, tipsHost, wotdHost, todayHost);
}
