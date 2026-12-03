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
export async function render(host) {
  const recent = (await kvGet('recent')) || []; const stats = await getStats();
  const nav = (href, label) => h('a', { class: 'btn big nav-btn', href }, label);
  const wotdHost = h('section', { class: 'card wotd', hidden: true });
  wordOfTheDay().then(async (t) => {
    if (!t) return; const w = await getWord(t); const m = w?.meanings?.[0]; wotdHost.hidden = false;
    wotdHost.append(h('div', { class: 'lbl' }, [icon('bell'), 'Word of the day']), h('div', { class: 'row between wrap' },
      h('a', { class: 'word-link wotd-term', href: '#/word/' + encodeURIComponent(t) }, t), h('button', { class: 'icon-btn', 'aria-label': 'Listen to ' + t, onclick: () => speak(t, 'us', w?.audio || {}) }, icon('volume'))),
      m ? h('p', { class: 'muted' }, m.short_ar ? [h('span', { dir: 'rtl', lang: 'ar', class: 'ar' }, m.short_ar), ' · '] : '', (m.def_en || '').slice(0, 110)) : h('p', { class: 'muted small' }, 'Open it to download its meaning.'));
  }).catch(() => {});
  const migHost = h('section', { class: 'card', dir: 'rtl', hidden: true });
  (async () => { if ((await getLists()).length) return; const M = await import('../../services/migrate.js'); const sum = await M.readOldSummary().catch(() => null); if (!sum || !(sum.words || sum.lists)) return; migHost.hidden = false;
    migHost.append(h('strong', {}, 'لقيت كلماتك في الموقع القديم'), h('p', { class: 'muted small' }, `${sum.lists} قايمة و${sum.words} كلمة. انقلهم بضغطة (نسخ بس، القديم مش بيتلمس).`), h('a', { class: 'btn primary', href: '#/settings' }, 'روح للنقل')); })().catch(() => {});
  const tipsHost = h('section', { class: 'card quick-start', hidden: true });
  kvGet('tipsSeen').then((seen) => { if (seen) return; tipsHost.hidden = false;
    tipsHost.append(h('h2', {}, 'Quick start'), h('ol', {}, h('li', {}, 'Search any word above to see its photo, meaning and Arabic.'), h('li', {}, 'Tap Add to List on a word to keep it.'), h('li', {}, 'Open Document, paste a text, and tap any word to hear and translate it.'), h('li', {}, 'Press Practice every day. The app shows each word when it is time.')),
      h('button', { class: 'btn primary', onclick: async () => { const { kvSet } = await import('../store.js'); await kvSet('tipsSeen', true); tipsHost.hidden = true; } }, 'Got it')); });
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
    migHost, tipsHost, wotdHost, todayHost);
}
