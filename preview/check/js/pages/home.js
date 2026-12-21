import { t as tr, fmtDate } from '../i18n.js';
import { icon } from '../../components/icons.js';
import { h, clear } from '../dom.js';
import { kvGet, kvSet, getStats, getLists, saveSettings, getSettings, worldSettings } from '../store.js';
import { confirmDialog } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { onLongPress } from '../../components/longPress.js';
import { todayTerms, quickSessionCount } from './review.js';
import { parseTerms, arNum } from '../utils.js';
import { wordOfTheDay, dailyTip } from '../../services/features.js';
import { getWord } from '../store.js';
import { speak, langFor } from '../../services/speechService.js';

// Optional voice input (Web Speech API). English / Arabic toggle; always stops itself; clear message when the browser has no support.
function voiceButton(input, submit, { compact = false } = {}) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition; let rec = null; let timer;
  // لغة المايك بتتبع عالم التعلّم مش لغة الواجهة: عالم الألماني → de-DE، الفرنساوي → fr-FR، والإنجليزي بلهجة المستخدم.
  // العربي (ar-EG) بديل دايمًا في الزرار. الليبل بيوري اللغة النشطة، والضغط بيبدّل.
  let pairs = [['en-US', tr('home.3')], ['ar-EG', tr('home.4')]];
  let pick = 0; let lang = pairs[0][0]; let touched = false;
  const note = h('div', { class: 'voice-note muted small', role: 'status', 'aria-live': 'polite' });
  const mic = h('button', { class: 'btn big mic-btn', type: 'button', 'aria-label': tr('home.1') }, icon('mic'));
  const tog = h('button', { class: 'btn big lang-toggle' + (compact ? ' compact' : ''), type: 'button', style: 'white-space:nowrap;font-size:.85rem;padding-inline:10px' }, '');
  const paintLang = () => {
    const a = pairs[pick]; const b = pairs[(pick + 1) % 2]; lang = a[0];
    // في الشريط الصغير المساحة ضيقة: كود اللغة بس (DE/FR/EN/AR)، والاسم الكامل في aria-label.
    const short = (l) => (l.indexOf('de') === 0 ? 'DE' : l.indexOf('fr') === 0 ? 'FR' : l.indexOf('ar') === 0 ? 'AR' : 'EN');
    tog.textContent = compact ? short(a[0]) : a[1] + ' · ' + b[1];
    tog.setAttribute('aria-label', tr('home.mic_lang_aria', { a: a[1], b: b[1] }));
    tog.title = tr('home.mic_lang_aria', { a: a[1], b: b[1] });
  };
  // الزرار بيرجع أيقونة المايك (قبل كده كان بيكتب 'Mic' بالإنجليزي جوه واجهة عربي).
  const idle = () => { mic.classList.remove('listening'); mic.replaceChildren(icon('mic')); mic.setAttribute('aria-label', tr('home.1')); };
  const busy = () => { mic.classList.add('listening'); mic.replaceChildren(icon('mic')); if (!compact) mic.append(tr('home.8')); };
  const stop = () => { clearTimeout(timer); try { rec?.stop(); } catch { /* already stopped */ } rec = null; idle(); };
  paintLang();
  const worldReady = getSettings().then((st) => {
    const ws = worldSettings(st);
    const main = ws.world === 'de' ? ['de-DE', tr('accent.de')] : ws.world === 'fr' ? ['fr-FR', tr('accent.fr')] : [langFor(ws.accent), tr('home.3')];
    pairs = [main, ['ar-EG', tr('home.4')]];
    if (!touched) pick = 0;
    paintLang();
  }).catch(() => { /* الإنجليزي + العربي هو الافتراضي */ });
  tog.onclick = () => { touched = true; pick = (pick + 1) % 2; paintLang(); };
  mic.onclick = async () => {
    await worldReady; // عشان مايبدأش إنجليزي لو الإعدادات لسه ما وصلتش
    if (!SR) { note.textContent = 'Voice input is not supported in this browser. Try Chrome on Android, or type the word.'; return; }
    if (rec) { stop(); note.textContent = ''; return; }
    rec = new SR(); rec.lang = lang; rec.interimResults = true; rec.maxAlternatives = 1; let got = '';
    rec.onstart = () => { busy(); note.textContent = lang === 'en-US' ? tr('home.9') : tr('home.10'); };
    rec.onresult = (e) => { got = [...e.results].map((r) => r[0].transcript).join(' ').trim(); input.value = got; };
    rec.onerror = (e) => { stop(); note.textContent = e.error === 'not-allowed' ? tr('home.mic_blocked') : e.error === 'no-speech' ? tr('home.mic_nospeech') : tr('home.11'); };
    rec.onend = () => { const t = got; stop(); if (t) { note.textContent = ''; submit(); } };
    try { rec.start(); timer = setTimeout(stop, 12000); } catch { stop(); note.textContent = tr('home.12'); }
  };
  window.addEventListener('pagehide', stop);
  const wrap = h('span', { class: 'voice-wrap' }, mic, tog, note); return wrap;
}
// compact: سطر بحث واحد (حقل + مايك + زرار أيقونة) لصفحة الكلمة، بدل الفورم الكبير اللي كان بياخد نص الشاشة قبل الكارت.
export function searchForm(initial = '', { compact = false } = {}) {
  const input = h('input', { id: 'search-input', class: 'input search-input', type: 'search', value: initial, placeholder: tr('home.13'), 'aria-label': tr('home.14'), autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
  // في عالم الألماني/الفرنساوي النص بيسمّي لغة العالم بدل «إنجليزي».
  getSettings().then((st) => {
    const w = worldSettings(st).world;
    if (w === 'de' || w === 'fr') {
      const name = tr(w === 'de' ? 'accent.de' : 'accent.fr');
      // العربي بيوصف اللغة بالنكرة: «ألمانية» مش «الألمانية».
      const lang = (document.documentElement.lang || 'ar').indexOf('ar') === 0 ? name.replace(/^ال/, '') : name;
      input.placeholder = tr('search.ph_world', { lang });
    }
  }).catch(() => { /* الافتراضي */ });
  setTimeout(() => { if (sessionStorage.getItem('kFocusAdd')) { sessionStorage.removeItem('kFocusAdd'); input.scrollIntoView({ block: 'center' }); input.focus(); } }, 300);
  const form = h('form', { class: 'search-form' + (compact ? ' compact' : ''), role: 'search', onsubmit: (e) => { e.preventDefault(); const t = parseTerms(input.value); if (!t.length) { input.focus(); return; } location.hash = '#/search/' + encodeURIComponent(t.join(', ')); } },
    input, voiceButton(input, () => form.requestSubmit(), { compact }),
    compact
      ? h('button', { class: 'btn primary icon-submit', type: 'submit', 'aria-label': tr('home.15'), title: tr('home.15') }, [icon('search')])
      : h('button', { class: 'btn primary big', type: 'submit' }, [icon('search'), tr('home.15')]));
  return form;
}

async function shareWordCard(t, m) {
  try {
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1350; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 1080, 1350); g.addColorStop(0, '#2f5bd8'); g.addColorStop(1, '#1f8a5b'); x.fillStyle = g; x.fillRect(0, 0, 1080, 1350);
    x.fillStyle = 'rgba(255,255,255,.10)'; x.fillRect(70, 70, 940, 1210);
    x.textAlign = 'center'; x.fillStyle = '#ffffff';
    x.font = 'bold 34px system-ui, sans-serif'; x.fillText(tr('home.16'), 540, 260);
    x.font = 'bold 110px system-ui, sans-serif'; x.fillText(String(t).slice(0, 18), 540, 560);
    x.font = '54px system-ui, sans-serif'; x.fillText(String(m?.short_ar || '').slice(0, 22), 540, 700);
    x.font = '36px system-ui, sans-serif';
    const words = String(m?.def_en || '').split(' '); const lines = []; let line = '';
    for (const w2 of words) { if ((line + ' ' + w2).trim().length > 34) { lines.push(line.trim()); line = w2; } else line += ' ' + w2; }
    if (line.trim()) lines.push(line.trim());
    lines.slice(0, 3).forEach((l, i) => x.fillText(l, 540, 810 + i * 52));
    x.font = 'bold 34px system-ui, sans-serif'; x.fillText(tr('home.17'), 540, 1180);
    x.font = '26px system-ui, sans-serif'; x.fillText(location.host + location.pathname, 540, 1235);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const file = new File([blob], 'kalima-' + t + '.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch { /* cancelled */ } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'kalima-' + t + '.png'; a.click();
  } catch (e) { console.warn(e); }
}

const greeting = () => {
  const hh = new Date().getHours();
  if (hh < 5) return tr('home.18');
  if (hh < 12) return tr('home.19');
  if (hh < 18) return tr('home.20');
  return tr('home.21');
};

// أول حساب: نص قصير جاهز بدل شاشة فاضية. كلماته شائعة وبسيطة وبتطلّع معاني كويسة.
const FRESH_SAMPLE = 'Every spring the town holds a small fair by the bank of the river. Lanterns hang above the stalls, and the air smells of bread and rain. My sister buys a paper kite; I buy nothing and watch the water.';

export async function render(host) {
  clear(host); // الصفحة بتترسم مرتين لو اتندت مرتين: نمسح اللي قبلها الأول
  let recent = (await kvGet('recent')) || []; const stats = await getStats(); const isFresh = !(stats.learning + stats.learned);
  const recentBlock = () => {
    const box = h('div', { class: 'home-recent' });
    const paint = () => {
      box.replaceChildren(h('span', { class: 'lbl' }, tr('home.22')),
        ...recent.slice(0, 8).map((t) => { const a = h('a', { class: 'badge link', href: '#/word/' + encodeURIComponent(t), title: tr('home.23') }, t);
          onLongPress(a, async () => { if (!(await confirmDialog(tr('home.24'), tr('home.rm_confirm', { w: t }), tr('home.25'), true))) return; recent = recent.filter((x) => x !== t); await kvSet('recent', recent); toast(tr('home.26'), 'success'); paint(); });
          return a; }),
        h('button', { class: 'badge link recent-clear', type: 'button', onclick: async () => { if (!(await confirmDialog(tr('home.27'), tr('home.28'), tr('home.29'), true))) return; recent = []; await kvSet('recent', []); toast(tr('home.30'), 'success'); box.remove(); } }, tr('home.31')));
    };
    paint(); return box;
  };

  // ---- search + greeting ----
  const hero = h('section', { class: 'home-hero' },
    h('div', { class: 'home-hi' },
      h('h1', { class: 'home-greet' }, greeting()),
      h('p', { class: 'muted home-sub' }, tr('home.33'))),
    searchForm(),
    // أدوات الذكاء الاصطناعي في وش الشاشة: من غير ما المستخدم يدوّر عليها.
    h('div', { class: 'ai-strip' },
      h('a', { class: 'ai-chip', href: '#/writing' }, icon('doc'), tr('ai.correct')),
      h('a', { class: 'ai-chip', href: '#/writing' }, icon('chat'), tr('ai.explain')),
      h('a', { class: 'ai-chip', href: '#/coach' }, icon('sparkles'), tr('ai.coach'))),
    recent.length ? recentBlock() : null);
  // نصيحة واحدة في اليوم. بتتحط بعد كارت «النهاردة» مش جوه الهيرو، عشان الزرار الأساسي
  // يفضل ظاهر فوق التَب بار على شاشة صغيرة.
  const tip = await dailyTip().catch(() => null);
  let tipStrip = null;
  if (tip) {
    tipStrip = h('section', { class: 'card home-tip-card', role: 'note' },
      h('div', { class: 'home-tip' },
        h('span', { class: 'home-tip-txt' }, tip.text),
        h('a', { class: 'home-tip-go', href: '#/' + tip.i }, tr('home.34')),
        h('button', { class: 'icon-btn home-tip-x', type: 'button', 'aria-label': tr('home.35'), title: tr('home.35'), onclick: async () => { tipStrip.remove(); await saveSettings({ tips: false }); } }, '✕')));
  }

  // ---- today ----
  const todayN = (await todayTerms()).length;
  const due = stats.dueToday ?? stats.due ?? 0; // مستحق + جديد، نفس رقم جلسة التمرين
  // «٦٠ ثانية» بيفتح عدد محدود (٥) بعد فلتر المعنى، فالرقم على الزر من الجلسة نفسها مش ثابت.
  const quickN = due ? await quickSessionCount(5) : 0;
  const tile = (href, ic, n, label, cls = '') => h('a', { class: 'tile ' + cls, href }, h('span', { class: 'tile-ico' }, icon(ic)), h('span', { class: 'tile-n' }, arNum(n)), h('span', { class: 'tile-l' }, label));
  const today = h('section', { class: 'card today-card' },
    h('div', { class: 'row between gap' }, h('h2', {}, [icon('flame'), tr('home.36')]), h('span', { class: 'muted small' }, fmtDate(new Date(), { weekday: 'long', day: 'numeric', month: 'short' }))),
    h('div', { class: 'tile-row' },
      tile('#/progress', 'flame', arNum(stats.streak), tr('home.streak', { n: stats.streak }), 'streak'),
      tile('#/quiz', 'clock', due, tr('home.39'), due ? 'due' : ''),
      tile('#/progress', 'check', stats.learned, tr('home.40', { n: stats.learned }))),
    h('div', { class: 'row gap wrap today-actions' },
      stats.learning + stats.learned ? h('a', { class: 'btn primary big grow', href: '#/quiz' }, [icon('play'), tr('home.41')]) : h('a', { class: 'btn primary big grow', href: '#/' }, [icon('search'), tr('home.42')]),
      todayN ? h('a', { class: 'btn', href: '#/quiz?mode=today' }, [icon('moon'), tr('home.43')]) : null,
      quickN ? h('a', { class: 'btn', href: '#/quiz?quick=1', title: tr('home.44', { n: quickN }) }, [icon('clock'), tr('home.45', { n: quickN })]) : null));

  // ---- quick actions ----
  const quick = h('nav', { class: 'quick-grid', 'aria-label': tr('home.46') },
    h('a', { class: 'quick-tile', href: '#/scan' }, h('span', { class: 'q-ico' }, icon('doc')), h('span', {}, tr('home.47')), h('small', { class: 'muted' }, tr('home.48'))),
    h('a', { class: 'quick-tile', href: '#/lists' }, h('span', { class: 'q-ico' }, icon('star')), h('span', {}, tr('home.49')), h('small', { class: 'muted' }, tr('home.50'))),
    h('a', { class: 'quick-tile', href: '#/friends' }, h('span', { class: 'q-ico' }, icon('users')), h('span', {}, tr('home.51')), h('small', { class: 'muted' }, tr('home.52'))),
    h('a', { class: 'quick-tile', href: '#/progress' }, h('span', { class: 'q-ico' }, icon('chart')), h('span', {}, tr('home.53')), h('small', { class: 'muted' }, tr('home.54'))),
    h('a', { class: 'quick-tile', href: '#/coach' }, h('span', { class: 'q-ico' }, icon('sparkles')), h('span', {}, tr('home.55')), h('small', { class: 'muted' }, tr('home.56'))),
    h('a', { class: 'quick-tile', href: '#/listen' }, h('span', { class: 'q-ico' }, icon('volume')), h('span', {}, tr('ls.title')), h('small', { class: 'muted' }, tr('ls.tile'))));

  // ---- word of the day ----
  const wotdHost = h('section', { class: 'card wotd', hidden: true });
  wordOfTheDay().then(async (t) => {
    if (!t) return; const w = await getWord(t); const m = w?.meanings?.[0]; wotdHost.hidden = false;
    wotdHost.append(h('div', { class: 'lbl' }, [icon('bell'), tr('home.16')]), h('div', { class: 'row between wrap' },
      h('a', { class: 'word-link wotd-term', href: '#/word/' + encodeURIComponent(t) }, t), h('button', { class: 'icon-btn', 'aria-label': tr('home.57', { w: t }), onclick: () => speak(t, 'us', w?.audio || {}) }, icon('volume'))),
      m ? h('p', { class: 'muted' }, m.short_ar ? [h('span', { dir: 'rtl', lang: 'ar', class: 'ar' }, m.short_ar), ' · '] : '', (m.def_en || '').slice(0, 110)) : h('p', { class: 'muted small' }, tr('home.58')),
      h('button', { class: 'btn small', onclick: () => shareWordCard(t, m) }, [icon('share'), tr('home.59')]));
  }).catch(() => {});

  // ---- friends ----
  const socialHost = h('section', { class: 'card social-card' });
  (async () => {
    const C = await import('../../services/community.js');
    const av = (p) => h('span', { class: 'k-av' }, p?.avatar_img ? h('img', { src: p.avatar_img, alt: '', style: 'width:100%;height:100%;border-radius:50%;object-fit:cover' }) : (p?.avatar || '🙂'));
    if (!C.signedIn()) { socialHost.append(h('strong', {}, tr('home.60')), h('p', { class: 'muted small' }, tr('home.61')), h('a', { class: 'btn primary', href: '#/friends' }, tr('home.62'))); return; }
    (async () => { try { const P = await import('../../services/push.js'); await P.syncReviewMeta(); } catch { /* optional */ } })();
    const [fo, ev] = await Promise.all([C.following(), C.feed()]);
    const strip = h('div', { class: 'social-strip' }, h('a', { class: 'add', href: '#/friends' }, h('span', { class: 'k-av' }, '+'), tr('home.63')));
    for (const x of fo.slice(0, 12)) strip.append(h('a', { href: '#/friends' }, av(x.profile), (x.profile.display_name || x.profile.username).slice(0, 10)));
    socialHost.append(h('div', { class: 'row between' }, h('strong', {}, tr('home.64')), h('a', { class: 'small', href: '#/friends' }, tr('home.65'))), strip,
      h('div', { class: 'row gap wrap', style: 'margin:.6rem 0 .2rem' }, h('a', { class: 'btn small', href: '#/sessions' }, [icon('users'), tr('home.66')]), h('a', { class: 'btn small', href: '#/ask' }, [icon('chat'), tr('home.67')])));
    const txt = (e) => e.kind === 'challenge' ? tr('home.ev_challenge', { score: arNum(e.payload.score), total: arNum(e.payload.total || 5) }) : e.kind === 'learned' ? tr('home.ev_learned', { n: e.payload.n }) : e.kind === 'list' ? tr('home.68') : tr('home.69');
    for (const e of ev.filter((e) => e.profile).slice(0, 3)) socialHost.append(h('div', { class: 'evl' }, av(e.profile), h('div', { class: 'grow small' }, h('strong', {}, e.profile.display_name || e.profile.username), ' ', txt(e))));
    if (!fo.length && !ev.length) socialHost.append(h('p', { class: 'muted small' }, tr('home.70')));
  })().catch(() => { socialHost.hidden = true; });

  // ---- migrate + tips ----
  const migHost = h('section', { class: 'card', hidden: true });
  (async () => { if ((await getLists()).length) return; const M = await import('../../services/migrate.js'); const sum = await M.readOldSummary().catch(() => null); if (!sum || !(sum.words || sum.lists)) return; migHost.hidden = false;
    migHost.append(h('strong', {}, tr('home.71')), h('p', { class: 'muted small' }, tr('home.mig_body', { lists: tr('u.list', { n: sum.lists }), words: tr('u.word', { n: sum.words }) })), h('a', { class: 'btn primary', href: '#/settings' }, tr('home.72'))); })().catch(() => {});
  const tipsHost = h('section', { class: 'card quick-start', hidden: true });
  kvGet('tipsSeen').then((seen) => { if (seen) return; tipsHost.hidden = false;
    tipsHost.append(h('h2', {}, tr('home.73')), h('ol', {}, h('li', {}, tr('home.74')), h('li', {}, tr('home.75')), h('li', {}, tr('home.76')), h('li', {}, tr('home.77'))),
      h('button', { class: 'btn primary', onclick: async () => { const { kvSet } = await import('../store.js'); await kvSet('tipsSeen', true); tipsHost.hidden = true; } }, tr('home.78')));
  });

  // لو حد رد على سؤال، السطر بيطلع فوق على طول: الردود جوه صفحة الأسئلة ومش باينة من الرئيسية.
  const askHost = h('div', {});
  (async () => { try {
    const C = await import('../../services/community.js'); // نفس وحدة الأصحاب، بس مستوردة هنا: C بره مش في النطاق
    if (!C.signedIn() || !C.askUpdates) return;
    const ups = await C.askUpdates(); if (!ups.length) return;
    const total = ups.reduce((s, x) => s + x.n, 0);
    askHost.append(h('a', { class: 'card home-ask-line', href: '#/ask', style: 'display:flex;gap:.55rem;align-items:center;text-decoration:none' },
      icon('chat'), h('span', {}, tr('home.ask_new', { n: total, w: ups[0].word }))));
  } catch { /* offline */ } })();
  // أول حساب: الكروت كلها أصفار، فبدلها بلوك واحد: نص قصير جاهز + زر «الصق نصك».
  const freshHost = h('section', { class: 'card home-start' },
    h('h2', {}, [icon('sparkles'), tr('home.start_h')]),
    h('p', { class: 'muted small' }, tr('home.start_lead')),
    h('a', { class: 'btn primary big wide', href: '#/scan', onclick: () => sessionStorage.setItem('kFocusPaste', '1') }, [icon('keyboard'), tr('home.start_paste')]),
    h('div', { class: 'home-sample' },
      h('span', { class: 'lbl' }, tr('home.start_sample_lbl')),
      h('blockquote', { class: 'sample-text', dir: 'ltr', lang: 'en' }, FRESH_SAMPLE),
      h('button', { class: 'btn wide', type: 'button', onclick: () => { sessionStorage.setItem('kSampleText', FRESH_SAMPLE); location.hash = '#/scan'; } }, [icon('doc'), tr('home.start_sample_btn')])));
  // أدوات الذكاء الاصطناعي: المصحح و«اشرحلي الغلط» والمدرب.
  const aiTile = (tag, props, ico, name, desc) => h(tag, { class: 'ai-tile', ...props }, h('span', { class: 'ai-ico' }, icon(ico)), h('b', {}, name), h('small', {}, desc));
  const aiHost = h('section', { class: 'card ai-card' },
    h('h2', {}, [icon('sparkles'), tr('ai.tools_h')]),
    h('p', { class: 'muted small' }, tr('ai.lead')),
    h('div', { class: 'ai-tiles' },
      aiTile('a', { href: '#/writing' }, 'doc', tr('ai.correct'), tr('ai.correct_d')),
      aiTile('a', { href: '#/writing' }, 'chat', tr('ai.explain'), tr('ai.explain_d')),
      aiTile('a', { href: '#/coach' }, 'sparkles', tr('ai.coach'), tr('ai.coach_d'))));
  host.append(hero, askHost, isFresh ? freshHost : today, aiHost, tipStrip, quick, wotdHost, socialHost, migHost, isFresh ? null : tipsHost);
}
