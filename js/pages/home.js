import { icon } from '../../components/icons.js';
import { h } from '../dom.js';
import { kvGet, kvSet, getStats, getLists, saveSettings } from '../store.js';
import { confirmDialog } from '../../components/modal.js';
import { toast } from '../../components/toast.js';
import { onLongPress } from '../../components/longPress.js';
import { todayTerms } from './review.js';
import { parseTerms, arNum } from '../utils.js';
import { wordOfTheDay, dailyTip } from '../../services/features.js';
import { getWord } from '../store.js';
import { speak } from '../../services/speechService.js';

// Optional voice input (Web Speech API). English / Arabic toggle; always stops itself; clear message when the browser has no support.
function voiceButton(input, submit) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition; let lang = 'en-US'; let rec = null; let timer;
  const note = h('div', { class: 'voice-note muted small', role: 'status', 'aria-live': 'polite' });
  const mic = h('button', { class: 'btn big mic-btn', type: 'button', 'aria-label': 'قول كلمة' }, icon('mic'));
  const tog = h('button', { class: 'btn big lang-toggle', type: 'button', 'aria-label': 'لغة الصوت: إنجليزي. دوس تحول لعربي' }, 'إنجليزي');
  const stop = () => { clearTimeout(timer); try { rec?.stop(); } catch { /* already stopped */ } rec = null; mic.classList.remove('listening'); mic.textContent = 'Mic'; };
  tog.onclick = () => { lang = lang === 'en-US' ? 'ar-EG' : 'en-US'; tog.textContent = lang === 'en-US' ? 'إنجليزي' : 'عربي'; tog.setAttribute('aria-label', 'لغة الصوت: ' + (lang === 'en-US' ? 'إنجليزي. دوس تحول لعربي' : 'عربي. دوس تحول لإنجليزي')); };
  mic.onclick = () => {
    if (!SR) { note.textContent = 'Voice input is not supported in this browser. Try Chrome on Android, or type the word.'; return; }
    if (rec) { stop(); note.textContent = ''; return; }
    rec = new SR(); rec.lang = lang; rec.interimResults = true; rec.maxAlternatives = 1; let got = '';
    rec.onstart = () => { mic.classList.add('listening'); mic.textContent = 'بسمع…'; note.textContent = lang === 'en-US' ? 'بسمع… قول الكلمة' : 'بسمعك… قول الكلمة'; };
    rec.onresult = (e) => { got = [...e.results].map((r) => r[0].transcript).join(' ').trim(); input.value = got; };
    rec.onerror = (e) => { stop(); note.textContent = e.error === 'not-allowed' ? 'Microphone permission is blocked. Allow it in the browser settings.' : e.error === 'no-speech' ? 'I did not hear anything. Tap the mic and try again.' : 'الصوت مظبطش. اكتب الكلمة.'; };
    rec.onend = () => { const t = got; stop(); if (t) { note.textContent = ''; submit(); } };
    try { rec.start(); timer = setTimeout(stop, 12000); } catch { stop(); note.textContent = 'مقدرتش أفتح الميكروفون.'; }
  };
  window.addEventListener('pagehide', stop);
  const wrap = h('span', { class: 'voice-wrap' }, mic, tog, note); return wrap;
}
export function searchForm(initial = '') {
  const input = h('input', { id: 'search-input', class: 'input search-input', type: 'search', value: initial, placeholder: 'اكتب كلمة إنجليزي أو عربي…', 'aria-label': 'ابحث عن كلمة أو جملة', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
  setTimeout(() => { if (sessionStorage.getItem('kFocusAdd')) { sessionStorage.removeItem('kFocusAdd'); input.scrollIntoView({ block: 'center' }); input.focus(); } }, 300);
  const form = h('form', { class: 'search-form', role: 'search', onsubmit: (e) => { e.preventDefault(); const t = parseTerms(input.value); if (!t.length) { input.focus(); return; } location.hash = '#/search/' + encodeURIComponent(t.join(', ')); } },
    input, voiceButton(input, () => form.requestSubmit()), h('button', { class: 'btn primary big', type: 'submit' }, [icon('search'), 'ابحث']));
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
    x.font = '54px system-ui, sans-serif'; x.fillText(String(m?.short_ar || '').slice(0, 22), 540, 700);
    x.font = '36px system-ui, sans-serif';
    const words = String(m?.def_en || '').split(' '); const lines = []; let line = '';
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

const greeting = () => {
  const hh = new Date().getHours();
  if (hh < 5) return 'سهران؟ يلا كلمة وخلاص';
  if (hh < 12) return 'صباح الخير';
  if (hh < 18) return 'إزيك النهاردة';
  return 'مساء الخير';
};

export async function render(host) {
  let recent = (await kvGet('recent')) || []; const stats = await getStats();
  const recentBlock = () => {
    const box = h('div', { class: 'home-recent' });
    const paint = () => {
      box.replaceChildren(h('span', { class: 'lbl' }, 'آخر اللي بحثت عنه'),
        ...recent.slice(0, 8).map((t) => { const a = h('a', { class: 'badge link', href: '#/word/' + encodeURIComponent(t), title: 'ضغطة مطولة للمسح' }, t);
          onLongPress(a, async () => { if (!(await confirmDialog('تمسح الكلمة؟', `تشيل «${t}» من سجل البحث؟ مش هتتمسح من قوايمك.`, 'امسح', true))) return; recent = recent.filter((x) => x !== t); await kvSet('recent', recent); toast('اتمسحت من السجل.', 'success'); paint(); });
          return a; }),
        h('button', { class: 'badge link recent-clear', type: 'button', onclick: async () => { if (!(await confirmDialog('مسح سجل البحث', 'كل الكلمات اللي بحثت عنها هتتشال من هنا. قوايمك مش هتتأثر.', 'امسح الكل', true))) return; recent = []; await kvSet('recent', []); toast('سجل البحث اتمسح.', 'success'); box.remove(); } }, 'مسح السجل'));
    };
    paint(); return box;
  };

  // ---- search + greeting ----
  const hero = h('section', { class: 'home-hero' },
    h('div', { class: 'home-hi', dir: 'rtl' },
      h('span', { class: 'home-eyebrow' }, 'كلمة'),
      h('h1', { class: 'home-greet' }, greeting()),
      h('p', { class: 'muted home-sub' }, 'ابحث عن أي كلمة، احفظها في قايمة، وراجعها في وقتها.')),
    searchForm(),
    recent.length ? recentBlock() : null);
  // نصيحة واحدة في اليوم. بتتحط بعد كارت «النهاردة» مش جوه الهيرو، عشان الزرار الأساسي
  // يفضل ظاهر فوق التَب بار على شاشة صغيرة.
  const tip = await dailyTip().catch(() => null);
  let tipStrip = null;
  if (tip) {
    tipStrip = h('section', { class: 'card home-tip-card', role: 'note' },
      h('div', { class: 'home-tip' },
        h('span', { class: 'home-tip-txt' }, tip.text),
        h('a', { class: 'home-tip-go', href: '#/' + tip.i }, 'وريني'),
        h('button', { class: 'icon-btn home-tip-x', type: 'button', 'aria-label': 'مش عايز نصايح تاني', title: 'مش عايز نصايح تاني', onclick: async () => { tipStrip.remove(); await saveSettings({ tips: false }); } }, '✕')));
  }

  // ---- today ----
  const todayN = (await todayTerms()).length;
  const due = stats.due || 0;
  const tile = (href, ic, n, label, cls = '') => h('a', { class: 'tile ' + cls, href }, h('span', { class: 'tile-ico' }, icon(ic)), h('span', { class: 'tile-n' }, arNum(n)), h('span', { class: 'tile-l' }, label));
  const today = h('section', { class: 'card today-card' },
    h('div', { class: 'row between gap' }, h('h2', {}, [icon('flame'), 'النهاردة']), h('span', { class: 'muted small' }, new Date().toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'short' }))),
    h('div', { class: 'tile-row' },
      tile('#/progress', 'flame', arNum(stats.streak), stats.streak === 2 ? 'يومين متتاليين' : 'يوم متتابع', 'streak'),
      tile('#/quiz', 'clock', due, 'مستحقة النهاردة', due ? 'due' : ''),
      tile('#/progress', 'check', stats.learned, 'كلمة اتعلمتها')),
    h('div', { class: 'row gap wrap today-actions' },
      stats.learning + stats.learned ? h('a', { class: 'btn primary big grow', href: '#/quiz' }, [icon('play'), 'ابدأ التمرين']) : h('a', { class: 'btn primary big grow', href: '#/' }, [icon('search'), 'دوّر على أول كلمة']),
      todayN ? h('a', { class: 'btn', href: '#/quiz?mode=today' }, [icon('moon'), 'مراجعة قبل النوم']) : null,
      due ? h('a', { class: 'btn', href: '#/quiz?quick=1', title: '٥ كلمات مستحقة في ٦٠ ثانية' }, [icon('clock'), '٦٠ ثانية']) : null));

  // ---- quick actions ----
  const quick = h('nav', { class: 'quick-grid', 'aria-label': 'روح لـ' },
    h('a', { class: 'quick-tile', href: '#/scan' }, h('span', { class: 'q-ico' }, icon('doc')), h('span', { dir: 'rtl' }, 'نص'), h('small', { class: 'muted', dir: 'rtl' }, 'الصق نص ودوس على أي كلمة')),
    h('a', { class: 'quick-tile', href: '#/lists' }, h('span', { class: 'q-ico' }, icon('star')), h('span', { dir: 'rtl' }, 'قوايمي'), h('small', { class: 'muted', dir: 'rtl' }, 'كلماتك المحفوظة')),
    h('a', { class: 'quick-tile', href: '#/friends' }, h('span', { class: 'q-ico' }, icon('users')), h('span', { dir: 'rtl' }, 'أصحاب'), h('small', { class: 'muted', dir: 'rtl' }, 'اقرأ وشارك مع أصحابك')),
    h('a', { class: 'quick-tile', href: '#/progress' }, h('span', { class: 'q-ico' }, icon('chart')), h('span', { dir: 'rtl' }, 'تقدّمي'), h('small', { class: 'muted', dir: 'rtl' }, 'اللي انت عارفه فعلاً')),
    h('a', { class: 'quick-tile', href: '#/coach' }, h('span', { class: 'q-ico' }, icon('sparkles')), h('span', { dir: 'rtl' }, 'مساعد كلمتك'), h('small', { class: 'muted', dir: 'rtl' }, 'تمرين سريع من كلماتك')));

  // ---- word of the day ----
  const wotdHost = h('section', { class: 'card wotd', hidden: true });
  wordOfTheDay().then(async (t) => {
    if (!t) return; const w = await getWord(t); const m = w?.meanings?.[0]; wotdHost.hidden = false;
    wotdHost.append(h('div', { class: 'lbl' }, [icon('bell'), 'كلمة اليوم']), h('div', { class: 'row between wrap' },
      h('a', { class: 'word-link wotd-term', href: '#/word/' + encodeURIComponent(t) }, t), h('button', { class: 'icon-btn', 'aria-label': 'اسمع ' + t, onclick: () => speak(t, 'us', w?.audio || {}) }, icon('volume'))),
      m ? h('p', { class: 'muted' }, m.short_ar ? [h('span', { dir: 'rtl', lang: 'ar', class: 'ar' }, m.short_ar), ' · '] : '', (m.def_en || '').slice(0, 110)) : h('p', { class: 'muted small' }, 'افتحها عشان تحمّل معناها.'),
      h('button', { class: 'btn small', onclick: () => shareWordCard(t, m) }, [icon('share'), 'شارك كارت']));
  }).catch(() => {});

  // ---- friends ----
  const socialHost = h('section', { class: 'card social-card', dir: 'rtl' });
  (async () => {
    const C = await import('../../services/community.js');
    const av = (p) => h('span', { class: 'k-av' }, p?.avatar_img ? h('img', { src: p.avatar_img, alt: '', style: 'width:100%;height:100%;border-radius:50%;object-fit:cover' }) : (p?.avatar || '🙂'));
    if (!C.signedIn()) { socialHost.append(h('strong', {}, 'أصحابك في كلمة'), h('p', { class: 'muted small' }, 'اعمل حساب، تابع أصحابك، وشاركوا نصوص وقوايم وتحدوا بعض. اختياري تماما.'), h('a', { class: 'btn primary', href: '#/friends' }, 'ابدأ')); return; }
    (async () => { try { const P = await import('../../services/push.js'); const { getAllStates, isDueState } = await import('../store.js'); const st = await getAllStates(); await P.syncReviewMeta(st.filter((x) => isDueState(x)).length); } catch { /* optional */ } })();
    const [fo, ev] = await Promise.all([C.following(), C.feed()]);
    const strip = h('div', { class: 'social-strip' }, h('a', { class: 'add', href: '#/friends' }, h('span', { class: 'k-av' }, '+'), 'ضيف'));
    for (const x of fo.slice(0, 12)) strip.append(h('a', { href: '#/friends' }, av(x.profile), (x.profile.display_name || x.profile.username).slice(0, 10)));
    socialHost.append(h('div', { class: 'row between' }, h('strong', {}, 'النشاط'), h('a', { class: 'small', href: '#/friends' }, 'الكل')), strip,
      h('div', { class: 'row gap wrap', style: 'margin:.6rem 0 .2rem' }, h('a', { class: 'btn small', href: '#/sessions' }, [icon('users'), 'جلسات صوتية']), h('a', { class: 'btn small', href: '#/ask' }, [icon('chat'), 'اسأل عن الكلمة'])));
    const txt = (e) => e.kind === 'challenge' ? `جاب ${arNum(e.payload.score)}/${arNum(e.payload.total || 5)} في التحدي` : e.kind === 'learned' ? `اتعلم ${e.payload.n} كلمة` : e.kind === 'list' ? 'نشر قايمة' : 'شارك نص';
    for (const e of ev.filter((e) => e.profile).slice(0, 3)) socialHost.append(h('div', { class: 'evl' }, av(e.profile), h('div', { class: 'grow small' }, h('strong', {}, e.profile.display_name || e.profile.username), ' ', txt(e))));
    if (!fo.length && !ev.length) socialHost.append(h('p', { class: 'muted small' }, 'لسه مفيش نشاط. تابع صاحبك بيوزرنيمه أو بلينك الدعوة.'));
  })().catch(() => { socialHost.hidden = true; });

  // ---- migrate + tips ----
  const migHost = h('section', { class: 'card', dir: 'rtl', hidden: true });
  (async () => { if ((await getLists()).length) return; const M = await import('../../services/migrate.js'); const sum = await M.readOldSummary().catch(() => null); if (!sum || !(sum.words || sum.lists)) return; migHost.hidden = false;
    migHost.append(h('strong', {}, 'لقيت كلماتك في الموقع القديم'), h('p', { class: 'muted small' }, `${arNum(sum.lists)} قايمة و${arNum(sum.words)} كلمة. انقلهم بضغطة (نسخ بس، القديم مش بيتلمس).`), h('a', { class: 'btn primary', href: '#/settings' }, 'روح للنقل')); })().catch(() => {});
  const tipsHost = h('section', { class: 'card quick-start', hidden: true, dir: 'rtl' });
  kvGet('tipsSeen').then((seen) => { if (seen) return; tipsHost.hidden = false;
    tipsHost.append(h('h2', {}, 'ابدأ من هنا'), h('ol', {}, h('li', {}, 'اكتب أي كلمة في الخانة فوق، وهتشوف صورتها ومعناها بالعربي.'), h('li', {}, 'دوس "أضف لقايمة" على الكلمة علشان تحفظها.'), h('li', {}, 'افتح "نص" والصق أي نص، ودوس على أي كلمة تسمعها وتترجمها.'), h('li', {}, 'اتمرن كل يوم. البرنامج بيعرض لك كل كلمة في وقتها.')),
      h('button', { class: 'btn primary', onclick: async () => { const { kvSet } = await import('../store.js'); await kvSet('tipsSeen', true); tipsHost.hidden = true; } }, 'تمام'));
  });

  host.append(hero, today, tipStrip, quick, wotdHost, socialHost, migHost, tipsHost);
}
