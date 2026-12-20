import { syncDocTheme } from './docThemes.js';
import { TX_STYLES } from '../components/themes.js';
import { refreshSaver } from '../services/dataSaver.js';
import { applyEye, eyeTint } from '../components/eyeComfort.js';
import { icon } from '../components/icons.js';
import { initI18n, t, getLang, i18nLoaded, onI18nReady, hadMissedKeys, clearMissedKeys } from './i18n.js';
document.querySelectorAll('i[data-i]').forEach((el) => el.replaceWith(icon(el.dataset.i)));
import { h, clear, spinner, notice } from './dom.js';
import { getSettings, saveSettings, termsOfLists, bus, worldSettings } from './store.js';
import { isOnline, onNetworkChange, probeOnline, onNetStatus } from '../services/network.js';
import { todayKey } from './utils.js';
import { PALETTES, paletteById, isDarkNow, mixHex, hexA, readableOn, contrast } from '../components/themeChooser.js';

const routes = {
  '': () => import('./pages/home.js').then((m) => m.render),
  home: () => import('./pages/home.js').then((m) => m.render),
  search: () => import('./pages/search.js').then((m) => m.render),
  word: () => import('./pages/search.js').then((m) => m.render),
  mywords: () => import('./pages/mywords.js').then((m) => m.render),
  lists: () => import('./pages/lists.js').then((m) => m.render), // مسار قديم: بيتحوّل لـ«كلماتي»
  list: () => import('./pages/lists.js').then((m) => m.renderDetail),
  scan: () => import('./pages/scan.js').then((m) => m.render),
  document: () => import('./pages/scan.js').then((m) => m.render),
  quiz: () => import('./pages/practice.js').then((m) => m.render),
  practice: () => import('./pages/practice.js').then((m) => m.render),
  review: () => import('./pages/practice.js').then((m) => m.render),
  progress: () => import('./pages/progress.js').then((m) => m.render),
  import: () => import('./pages/importlist.js').then((m) => m.render),
  dictionary: () => import('./pages/dictionary.js').then((m) => m.render),
  friends: () => import('./pages/community.js').then((m) => m.render),
  account: () => import('./pages/community.js').then((m) => m.renderAccount),
  sessions: () => import('./pages/sessions.js').then((m) => m.render),
  room: () => import('./pages/room.js').then((m) => m.render),
  rooms: () => import('./pages/rooms.js').then((m) => m.render),
  listen: () => import('./pages/listen.js').then((m) => m.render),
  ask: () => import('./pages/ask.js').then((m) => m.render),
  doc: () => import('./pages/scan.js').then((m) => (host, ctx) => m.render(host, { ...ctx, doc: ctx.arg })),
  coach: () => import('./pages/coach.js').then((m) => m.render),
  challenge: () => import('./pages/challenge.js').then((m) => m.render),
  gallery: () => import('./pages/gallery.js').then((m) => m.render),
  settings: () => import('./pages/settings.js').then((m) => m.render),
  letters: () => import('./pages/letters.js').then((m) => m.render),
  admin: () => import('./pages/admin.js').then((m) => m.render),
  grammar: () => import('./pages/grammar.js').then((m) => m.render),
  writing: () => import('./pages/writing.js').then((m) => m.render),
};
const TITLES = {'': 'title.home', home: 'title.home', word: 'title.word', list: 'title.list', lists: 'title.lists', quiz: 'title.quiz', review: 'title.review', practice: 'title.practice', progress: 'title.progress', sessions: 'title.sessions', room: 'title.sessions', rooms: 'title.rooms', listen: 'title.listen', community: 'title.friends', friends: 'title.friends', scan: 'title.text', doc: 'title.text', account: 'title.account', ask: 'title.ask', coach: 'title.coach', challenge: 'title.challenge', appearance: 'title.appearance', gallery: 'title.gallery', help: 'title.help', writing: 'title.writing', grammar: 'gr.title', letters: 'lt.title', admin: 'ad.title'};
const main = () => document.getElementById('app');
let renderToken = 0;
export function parseHash() {
  const raw = location.hash.replace(/^#\/?/, ''); const [path, query = ''] = raw.split('?');
  const [name = '', ...rest] = path.split('/'); return { name, arg: rest.join('/'), params: Object.fromEntries(new URLSearchParams(query)) };
}
// الكود والترجمات وكل الملفات وحدة واحدة: أي تنقّل بعد نشر نسخة جديدة بيشوف رقم النسخة الحالي في sw.js، ولو اختلف عن النسخة اللي اتحمّل منها التطبيق بنعيد التحميل بدل ما صفحة جديدة تشتغل على ملف ترجمة قديم (مفاتيح خام).
let BUILD = ''; let lastBuildCheck = 0;
const readBuild = async () => { try { const r = await fetch('./sw.js', { cache: 'no-store' }); if (!r.ok) return ''; const m = /VERSION\s*=\s*'([^']+)'/.exec(await r.text()); return m ? m[1] : ''; } catch { return ''; } };
readBuild().then((v) => { if (!BUILD) BUILD = v; });
import('../services/wordLang.js').then((m) => m.migrateLangs()).catch(() => {});
import('../js/bidi.js').then((m) => m.ensureBidiCss()).catch(() => {}); // عزل النص الأجنبي في واجهة عربية
import('../components/floatMenu.js').then((m) => m.mountFloatMenu()).catch(() => {}); // الزرار العائم (أقسام التعلم) // ترحيل لغة الكلمات القديمة مرة واحدة
async function staleBuild() {
  const now = Date.now(); if (!BUILD || now - lastBuildCheck < 2000) return false; lastBuildCheck = now;
  const v = await readBuild(); if (!v || v === BUILD) return false;
  try { const k = 'kalima-build-reload'; if (sessionStorage.getItem(k) === v) return false; sessionStorage.setItem(k, v); } catch { /* ignore */ }
  return true;
}
// الحروف والقواعد والكتابة محتواها ألماني: بتشتغل في عالم الألماني بس، وأي عالم تاني بياخد رسالة قصيرة بدل درس ألماني.
// «صحّح جملتك» مش قسم ألماني: الصفحة نفسها بتعرض مصحّح إنجليزي في باقي العوالم، والألماني بس اللي بيتغيّر جواها.
const GERMAN_ONLY_ROUTES = new Set(['letters', 'grammar']);
async function route() {
  const token = ++renderToken; const { name, arg, params } = parseHash(); const host = main();
  // المسارات القديمة بتفضل شغالة وبتودّي على «كلماتي». الاستثناءات: #/quiz?terms= و#/quiz?list= لسه بيفتحوا
  // التمرين مباشرة (زي زرار «تمرين الكلمات دي» في تقدّمي)، و#/listen?list= بيفتح مشغّل الاستماع.
  // التحويل للرابط العريان بس (#/lists و#/quiz من غير أي باراميتر). أي رابط فيه خيارات يعدي زي ما هو:
  // #/quiz?mode=today و?quick=1 و?mode=type و?mode=exam و?term=... كلها اختصارات شغالة ومش جزء من «كلماتي».
  const noParams = Object.keys(params || {}).length === 0;
  if (name === 'lists' && noParams) { location.replace('#/mywords'); return; }
  if (name === 'quiz' && noParams) { location.replace('#/mywords?ex=1'); return; }
  // #/listen مالهاش تحويل: الشريط المصغّر بيرجّع للمشغّل بالرابط العريان ده.
  // التمرين بيموت مع صفحته: لو المستخدم ساب الصفحة (زر الرجوع بتاع المتصفح مثلاً) الجلسة والمؤقّت
  // بيتقفلوا هنا بدل ما يفضلوا شغالين ويسجّلوا نتيجة في الخلفية.
  try { window.__kalimaStopSession?.(); } catch { /* مفيش جلسة شغالة */ }
  if (GERMAN_ONLY_ROUTES.has(name)) {
    let w = 'ar'; try { w = worldSettings(await getSettings()).world; } catch { /* ar */ }
    if (w !== 'de') { clear(host); host.append(notice(t('world.de_only'), 'info'), h('a', { class: 'btn', href: '#/' }, t('nav.home'))); document.title = t('app.name') + ' · ' + t(TITLES[name] || 'title.home'); return; }
  }
  // تاب «كلماتي» بينوّر على كل صفحاتها: القوايم، قايمة واحدة، التمرين، والاستماع.
  const tabOf = (n) => (n === 'list' || n === 'lists' || n === 'mywords' || n === 'quiz' || n === 'practice' || n === 'review' || n === 'listen' ? 'mywords' : n === 'word' ? '' : n);
  document.querySelectorAll('nav.tabs a').forEach((a) => a.toggleAttribute('aria-current', a.getAttribute('href').slice(2).split('/')[0] === tabOf(name)));
  document.body.classList.remove('k-chat-open');
  clear(host); const loader = routes[name]; if (!loader) { host.append(notice(t('err.page_missing'), 'error'), h('a', { class: 'btn', href: '#/' }, t('nav.home'))); return; }
  // الصفحة بتتقفل وهي لسه بتفتح: هيكل بيملأ المكان بدل السبينر الفاضي، عشان ميبانش كأنه معلّق.
  if (name === 'friends') { const sk = h('div', { class: 'sk-page', 'aria-busy': 'true', 'aria-label': t('loading.page') }); for (let i = 0; i < 4; i++) sk.append(h('div', { class: 'sk-row' })); host.append(sk); }
  else host.append(spinner(t('loading.page')));
  try {
    await syncDocTheme(name);
    const render = await loader(); if (token !== renderToken) return; clear(host);
    await render(host, { arg, params });
    if (token === renderToken) { window.scrollTo(0, 0); document.title = t('app.name') + ' · ' + t(TITLES[name] || 'title.home'); host.focus({ preventScroll: true }); host.classList.add('enter'); setTimeout(() => host.classList.remove('enter'), 700); }
    // فحص «فيه نسخة جديدة» بيقرأ sw.js من الشبكة (no-store): بيتعمل بعد ما الصفحة تظهر،
    // مش قبله — عشان صفحة ما تستناش طلب شبكة قبل ما ترسم.
    if (!window.__listenActive) staleBuild().then((st) => { if (st) import('../services/updater.js').then((m) => m.checkForUpdate()).catch(() => {}); }).catch(() => {}); // بدل الـreload الغصبي: بنعرض شريط «فيه نسخة جديدة»
  } catch (e) { console.error(e); if (token === renderToken) { clear(host); host.append(notice(t('err.page_load'), 'error')); } }
}
const APP_FONTS = { system: '', serif: 'Georgia,"Times New Roman","Noto Naskh Arabic",serif', rounded: 'ui-rounded,"SF Pro Rounded","Segoe UI",system-ui,sans-serif', naskh: '"Traditional Arabic","Noto Naskh Arabic","Amiri",serif', mono: 'ui-monospace,"SF Mono",Menlo,Consolas,monospace' };
const AR_FONTS = { system: '', naskh: '"Noto Naskh Arabic","Traditional Arabic",serif', classic: '"Traditional Arabic","Amiri","Noto Naskh Arabic",serif', sans: '"Noto Sans Arabic","Segoe UI",Tahoma,sans-serif' };
const RADII = { square: 4, soft: 12, balanced: 18, round: 26 };
// One function paints the whole app: palette (or the user's own colours), corners, spacing, fonts and text size.
window.__reapplyTheme = async () => { await applyTheme(); await syncDocTheme(parseHash().name); };
export async function applyTheme() {
  const s = await getSettings(); const root = document.documentElement;
  root.dataset.theme = s.theme === 'auto' ? '' : s.theme;
  const dark = isDarkNow(s.theme);
  const pal = paletteById(s.palette || 'blue');
  root.dataset.palette = pal.id === 'blue' && s.palette !== 'custom' ? '' : pal.id;
  const base = dark ? pal.d : pal.l;
  let p = base.p, bg = base.bg, text = base.text, surf = base.surf, border = base.border;
  if (s.palette === 'custom' && s.custom?.p && s.custom?.bg && s.custom?.text) {
    p = s.custom.p; bg = s.custom.bg; text = s.custom.text;
    surf = dark ? mixHex(bg, '#ffffff', 0.09) : mixHex(bg, '#ffffff', 0.66);
    border = mixHex(bg, text, dark ? 0.26 : 0.13);
  }
  const st = root.style;
  ({ bg, text, surf, border } = eyeTint({ bg, text, surf, border }, s, dark, mixHex, contrast)); // راحة العين: تعتيم/دفء/ورق على ألوان الخلفية مع الحفاظ على التباين
  st.setProperty('--primary', p);
  st.setProperty('--primary-d', mixHex(p, dark ? '#ffffff' : '#000000', 0.18));
  st.setProperty('--primary-soft', hexA(p, dark ? 0.24 : 0.13));
  st.setProperty('--on-primary', readableOn(p));
  st.setProperty('--bg', bg);
  st.setProperty('--text', text);
  st.setProperty('--surface', surf);
  st.setProperty('--border', border);
  // كل لون نص لازم يحافظ على تباين كافي مع خلفيات الثيم الحالي (الكارت والخلفية والشرايح)، مهما كان الثيم أو الوضع.
  const grounds = [bg, surf, mixHex(bg, text, 0.1), mixHex(surf, text, 0.1), mixHex(bg, p, dark ? 0.24 : 0.13), mixHex(surf, p, dark ? 0.24 : 0.13)];
  const safe = (c, min) => { let out = c; for (let t = 0; t <= 1.001; t += 0.04) { out = t ? mixHex(c, text, t) : c; if (grounds.every((g) => contrast(out, g) >= min)) return out; } return text; };
  st.setProperty('--muted', safe(mixHex(bg, text, dark ? 0.62 : 0.52), 4.8));
  const SEM = dark ? { ok: '#4cc28f', bad: '#ff8a8a', warn: '#ffcf70', learning: '#e6aa4c', learned: '#4cc28f' } : { ok: '#1f8a5b', bad: '#c93c3c', warn: '#8a5a00', learning: '#b7791f', learned: '#1f8a5b' };
  for (const [k, v] of Object.entries(SEM)) st.setProperty('--' + k, safe(v, 4.8));
  st.setProperty('--primary-text', safe(p, 4.8));
  st.setProperty('--radius', (RADII[s.radius] ?? RADII.balanced) + 'px');
  root.dataset.density = s.density || 'cozy';
  root.dataset.motion = s.motion === 'off' ? 'off' : 'on';
  // الطقم الكامل: شكل الأيقونات، الخلفية الحية، وسرعة الانتقالات.
  root.dataset.icons = s.icons || 'line';
  root.dataset.bg = s.bg || 'none';
  const tx = TX_STYLES[s.tx] || TX_STYLES.smooth;
  const still = s.motion === 'off'; // مفتاح إيقاف الحركة بيطفي الانتقالات كمان، مش بس الخلفية
  st.setProperty('--tx-dur', still ? '0ms' : tx.dur); st.setProperty('--tx-ease', tx.ease);
  st.setProperty('--amb1', hexA(p, dark ? 0.34 : 0.22));
  st.setProperty('--amb2', hexA(mixHex(p, text, dark ? 0.35 : 0.25), dark ? 0.26 : 0.18));
  st.setProperty('--amb3', hexA(text, dark ? 0.10 : 0.055));
  const f = APP_FONTS[s.font || 'system'] || '';
  if (f) st.setProperty('--app-font', f); else st.removeProperty('--app-font');
  const fh = APP_FONTS[s.fontHead || s.font || 'system']; // خط العناوين جاي من طقم الخطوط
  if (fh) st.setProperty('--app-font-head', fh); else st.removeProperty('--app-font-head');
  const af = AR_FONTS[s.fontAr || 'system'] || '';
  if (af) st.setProperty('--ar-font', af); else st.removeProperty('--ar-font');
  const afh = AR_FONTS[s.fontArHead || s.fontAr || 'system'];
  if (afh) st.setProperty('--ar-font-head', afh); else st.removeProperty('--ar-font-head');
  // Scale the root font size so every rem-based size (text, buttons, icons) really grows.
  root.style.fontSize = (16 * (+s.fs || 100) / 100) + 'px';
  st.setProperty('--fs-base', '1rem');
  applyEye(s);
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = p;
}

function mountNetworkIndicator() {
  const el = document.getElementById('net-status'); const banner = document.getElementById('offline-banner');
  let last = null;
  const set = (on) => { if (on === last) return; last = on; el.style.whiteSpace = 'nowrap'; el.textContent = on ? t('net.on') : t('net.off'); el.className = 'net ' + (on ? 'on' : 'off'); el.setAttribute('aria-label', on ? t('net.on') : t('net.off')); banner.hidden = on; if (on) backfill(); };
  // الحالة من نداء حقيقي مش من مؤشر المتصفح: المؤشر بيكدب وبيسيب الشاشة «أوفلاين» والنت شغال.
  const check = () => { probeOnline().then(set).catch(() => set(false)); };
  // الحالة بتتغيّر فورًا مع أي طلب ناجح أو فاشل (services/config.js بينادي markOnline/markOffline)،
  // فالشاشة مابتفضلش «أوفلاين» لحد ما المستخدم يعمل reload.
  onNetStatus(set);
  onNetworkChange(check);
  check();
  setInterval(check, 30000);
}
// Download details for list words that were added while offline.
async function backfill() {
  if (!isOnline()) return; const { getWord } = await import('./store.js');
  const { lookupWord } = await import('../services/dictionaryService.js'); // تحميل عند الحاجة: مش جزء من أول رسمة
  for (const t of await termsOfLists(null)) { if (!isOnline()) return; if (!(await getWord(t))) { try { await lookupWord(t); } catch { /* try later */ } } }
}
// Daily review reminders (in-app banner; optional system notification).

// شريط التنقل السفلي بيختفي وانت بتنزل في الصفحة ويرجع أول ما تطلع، عشان ما يقطعش زرار أو سطر وانت بتقرا.
function initNavAutoHide() {
  let lastY = window.scrollY || 0;
  const nav = () => document.querySelector('nav.tabs, .tabs');
  window.addEventListener('scroll', () => {
    const n = nav(); if (!n) return;
    const y = window.scrollY || 0; const down = y > lastY + 8; const up = y < lastY - 8;
    if (down && y > 120) n.classList.add('nav-min');
    else if (up || y <= 60) n.classList.remove('nav-min');
    if (y + window.innerHeight >= document.body.scrollHeight - 6) n.classList.remove('nav-min');
    lastY = y;
  }, { passive: true });
}
function startScheduler() {
  const check = async () => {
    import('../services/features.js').then((f) => f.maybeFireWotd((wt, body) => { const host = document.getElementById('reminder'); clear(host); host.hidden = false; host.append(h('span', {}, t('wotd.label') + ': ' + wt + ' · ' + body), h('a', { class: 'btn primary small', href: '#/word/' + encodeURIComponent(wt), onclick: () => (host.hidden = true) }, t('common.open')), h('button', { class: 'icon-btn', 'aria-label': t('common.close'), onclick: () => (host.hidden = true) }, '×')); })).catch(() => {});
    const s = await getSettings(); const now = new Date(); const today = todayKey(now);
    for (const sc of s.reviewSchedules) {
      const [hh, mm] = sc.time.split(':').map(Number); const due = new Date(now); due.setHours(hh, mm, 0, 0);
      if (sc.lastFired !== today && now >= due && now - due < 3 * 3600e3) {
        sc.lastFired = today; await saveSettings({ reviewSchedules: s.reviewSchedules }); showReminder(sc, s.notifications);
      }
    }
  };
  setInterval(check, 15000); setTimeout(check, 1500); window.__checkReminders = check;
}
async function showReminder(sc, notify) {
  // التذكير اليومي بقى على المستحق فعليًا: مفيش كلمات مستحقة = مفيش تذكير خالص (لا شريط ولا إشعار).
  const { dueSnapshot } = await import('./store.js');
  const snap = await dueSnapshot().catch(() => null);
  const host = document.getElementById('reminder'); if (!host) return;
  if (!snap || !snap.n) { clear(host); host.hidden = true; return; }
  const msg = t('rv.rem_line', { w: t('rv.rem_words', { n: snap.n }), l: t('rv.rem_lists', { n: snap.lists.length }) });
  clear(host); host.hidden = false;
  host.append(h('span', {}, msg),
    h('a', { class: 'btn primary small', href: '#/review?due=1', onclick: () => (host.hidden = true) }, t('rv.rem_start')),
    h('button', { class: 'icon-btn', 'aria-label': t('common.close'), onclick: () => (host.hidden = true) }, icon('x')));
  if (notify && 'Notification' in window && Notification.permission === 'granted') try { new Notification(t('app.name'), { body: msg, tag: 'kalima:daily', icon: './icons/icon-192.png', badge: './icons/icon-192.png', dir: 'rtl', lang: 'ar' }); } catch { /* ignore */ }
}
// Never fail silently: surface unexpected errors in a visible toast.
async function installErrorSurface() {
  const { toast } = await import('../components/toast.js');
  let last = 0; const show = (m) => { if (Date.now() - last > 3000) { last = Date.now(); toast(t('err.generic'), 'error', 6000); } };
  window.addEventListener('error', (e) => show(e.message)); window.addEventListener('unhandledrejection', (e) => show(e.reason?.message || e.reason));
}
// حارس التحميل: لو الشاشة علقت على التحضير (تحديث نصّه واقع أو شبكة اتأخرت) بنعمل إعادة تحميل واحدة بس.
// أي انتظار في الإقلاع له سقف: IndexedDB متعطّلة أو متعارضة ما ينفعش تقفل التطبيق على السبلاش للأبد.
const withTimeout = (p, ms) => Promise.race([Promise.resolve(p).catch(() => null), new Promise((r) => setTimeout(() => r(null), ms))]);
function bootWatchdog() {
  // الزائر الجديد مالهوش service worker controller، فالحارس القديم كان بيرجع على طول ويسيب السبلاش للأبد.
  // دلوقتي بعد ١٥ ثانية بنشيل السبلاش ونعرض رسالة وزرار «جرّب تاني» بدل انتظار مفتوح.
  setTimeout(() => {
    if (window.__kalimaBooted) return;
    const app = document.getElementById('app'); if (!app) return;
    if (app.querySelector('.boot-fail')) return;
    const box = document.createElement('div');
    box.className = 'boot-fail';
    box.setAttribute('role', 'alert');
    box.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:12px;padding:28px 18px;text-align:center';
    const p = document.createElement('p');
    p.style.cssText = 'margin:0;font-size:1rem';
    p.textContent = t('app.boot_fail');
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn primary'; b.textContent = t('app.boot_retry');
    b.addEventListener('click', () => location.reload());
    box.append(p, b);
    app.replaceChildren(box);
  }, 15000);
  setTimeout(() => {
    if (window.__kalimaBooted) return;
    if (!navigator.serviceWorker || !navigator.serviceWorker.controller) return; // أول زيارة: مفيش نسخة قديمة نحاول نفلت منها
    try { if (sessionStorage.getItem('kalima-reload-once')) return; sessionStorage.setItem('kalima-reload-once', '1'); } catch { return; }
    location.reload();
  }, 12000);
}
// كل نص ثابت في الـHTML معاه نصه العربي جاهز. لو القاموس لسه ما وصلش بنسيب العربي زي ما هو، مش بنكتب المفتاح الخام (nav.home) في الشاشة.
function translateStatics() {
  document.querySelectorAll('[data-t]').forEach((el) => { const v = t(el.dataset.t); if (v !== el.dataset.t) el.textContent = v; });
  document.querySelectorAll('[data-t-aria]').forEach((el) => { const v = t(el.dataset.tAria); if (v !== el.dataset.tAria) el.setAttribute('aria-label', v); });
}
// العدادات وشريط الحالة بيتبنوا من t() وقت الرسم. مش بنركّبهم قبل القاموس عشان ما يظهروش بمفاتيح خام لحظة، وبنركّبهم مرة واحدة بس.
let shellTextMounted = false;
function mountShellText() {
  if (shellTextMounted) return; shellTextMounted = true;
  const c = document.getElementById('counter');
  // العدّادات مش شرط لأول رسم: بنحمّلها في الخلفية، وبعد ما تتركّب بنعيد قياس الارتفاعات.
  if (c) { clear(c); import('../components/counterBar.js').then((m) => { try { m.mountCounterBar(c); window.dispatchEvent(new Event('resize')); } catch { /* ignore */ } }).catch(() => {}); }
  try { mountNetworkIndicator(); } catch { /* ignore */ }
  try { window.dispatchEvent(new Event('resize')); } catch { /* ignore */ } // ارتفاع العدادات بيتحسب من جديد لو ركّبناها متأخر
}
// أي نص اتبني من t() قبل ما القاموس يوصل بيتترجم تاني، والصفحة الحالية بتترسم من جديد لو كانت ظهرت بمفاتيح.
function relabelAll() {
  translateStatics();
  mountShellText();
  if (window.__kalimaBooted) { try { route(); } catch { /* ignore */ } }
}
async function boot() {
  bootWatchdog();
  // الترجمة بتستنى القاموس يوصل فعلاً، مش سباق مع مؤقت. السقف موجود عشان شبكة ميتة ما تقفلش التطبيق، ولو عدّاه بنصلّح أول ما يوصل.
  const i18nP = initI18n().catch(() => null);
  onI18nReady(relabelAll);
  // الحزمة الكاملة للترجمة بتوصل بعد أول رسم: بنعيد ترجمة النصوص الثابتة بس (من غير إعادة رسم الصفحة
  // عشان ما نضيّعش اللي المستخدم بيكتبه).
  // لما القاموس الكامل يوصل: لو الصفحة الحالية كانت طلبت مفاتيح مش موجودة (زي صفحة الإعدادات بعد تغيير
  // اللغة) بنعيد رسمها بالكامل؛ ولو كل مفاتيحها كانت موجودة (الرئيسية) بنترجم النصوص الثابتة بس
  // عشان ما نضيّعش اللي المستخدم بيكتبه.
  document.addEventListener('i18n:full', () => {
    try { if (hadMissedKeys()) { clearMissedKeys(); relabelAll(); } else translateStatics(); } catch { /* ignore */ }
  });
  await withTimeout(i18nP, 6000);
  if (i18nLoaded()) translateStatics();
  installErrorSurface();
  const s0 = await withTimeout(getSettings(), 2500);
  // لغة الواجهة مستقلة عن العالم وبتتحفظ لوحدها: العالم بيتغير من أزرار «العالم» بس،
  // وزرار اللغة بيغيّر لغة الواجهة بس. (قبل كده الإقلاع كان بيرجّع لغة الواجهة للغة العالم،
  // فزرار اللغة كان بيبان كأنه مش بيعمل حاجة.)
  await withTimeout(applyTheme(), 3000); import('../components/premiumLook.js').then((m) => m.mountPremiumLook()).catch(() => {}); await refreshSaver().catch(() => {}); initNavAutoHide(); startScheduler();
  // مؤجّلين من المسار الحرج: أول رسم ما بيستناهمش، وبيشتغلوا لوحدهم بعد كده.
  import('./bgMotion.js').then((m) => m.initBgMotion()).catch(() => {});
  import('./pwa.js').then((m) => m.initPwaInstall()).catch(() => {});
  import('../services/ttsAudio.js').then((m) => m.probeRoute()).catch(() => {}); import('../components/themePicker.js').then((m) => { m.mountThemePicker(applyTheme); import('../components/eyeComfort.js').then((e) => e.mountEyeButton()).catch(() => {}); }).catch(() => {});
  // لينك الدخول على الإيميل: التوكنات بترجع في الـhash (أو code/token_hash في الـquery). بنخزن الجلسة وننضّف العنوان.
  if (/access_token=|refresh_token=|[?&](code|token_hash|token|error)=/.test(location.href)) { try { const C = await import('../services/community.js'); const r = await C.emailLinkFinish(); if (r === 'ok') location.hash = '#/friends'; else if (r === 'error') { const { toast } = await import('../components/toast.js'); toast(t('cm.link_failed'), 'error'); } } catch { /* ignore */ } }
  if (/[?&](code|error)=/.test(location.search)) { try { const C = await import('../services/community.js'); const r = await C.googleFinish(); if (r === 'ok') location.hash = '#/friends'; else if (r === 'error') { const { toast } = await import('../components/toast.js'); toast(t('err.google'), 'error'); } } catch { /* ignore */ } }
  window.addEventListener('hashchange', route); route();
  // قاموس الترجمة الكامل بيتحمّل بعد أول رسم (مش في المسار الحرج)، وأول ما يوصل النصوص الثابتة بتتظبط.
  setTimeout(() => import('./i18n.js').then((m) => m.loadFullTranslations()).catch(() => {}), 1500); setTimeout(() => import('./navBadge.js').then((m) => m.startNavBadge()).catch(() => {}), 1200); setTimeout(() => import('../components/whatsNew.js').then((m) => m.maybeShowWhatsNew()).catch(() => {}), 1600); setTimeout(() => import('../services/cloudBackup.js').then((m) => m.autoBackupIfDue()).catch(() => {}), 8000);
  // الإشعار اليومي مبني على «المستحق» اللي بيتحسب على الجهاز: بنرفع الرقم بعد الإقلاع، وبعد أي تغيير في الحفظ (بهدوء).
  setTimeout(() => import('../services/push.js').then((m) => m.syncReviewMeta()).catch(() => {}), 7000);
  import('./store.js').then(({ bus }) => { let armed = false; bus.addEventListener('change', () => { if (armed) return; armed = true; setTimeout(() => { armed = false; import('../services/push.js').then((m) => m.syncReviewMeta()).catch(() => {}); }, 25000); }); }).catch(() => {});
  // لو الـservice worker ما قدرش يوجّه تاب مفتوح للإشعار (تاب قديم مش متحكم فيه)، بيبعت الرسالة دي.
  try { navigator.serviceWorker.addEventListener('message', (e) => { const d = e.data || {}; if (d.kalima === 'go' && d.url) location.href = d.url; }); } catch { /* ignore */ }
  // كلمة من غير معنى عمرها ما هتتسأل في التمرين: كنسة خفيفة بعد الإقلاع تجيب معاني الكلمات اللي اتضافت
  // من نص (سقف ٢٠، بالتتابع، وبتحترم وضع توفير البيانات).
  setTimeout(() => import('../services/autoMeaning.js').then(async (m) => m.sweepMissingMeanings(await termsOfLists(null))).catch(() => {}), 9000);
  // كلمة فاضية أو بلا حروف (بيانات بايظة) بتتشال مرة واحدة عند الإقلاع، وقبلها بقت ممنوعة تدخل أصلاً.
  setTimeout(() => import('./store.js').then((m) => m.purgeBadTerms && m.purgeBadTerms()).catch(() => {}), 3000);
  setTimeout(() => import('../services/notifyCenter.js').then((m) => m.syncPrefs()).catch(() => {}), 12000);
  document.addEventListener('keydown', (e) => { if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { const i = document.getElementById('search-input'); if (i) { e.preventDefault(); i.focus(); } else location.hash = '#/'; } });
  if ('serviceWorker' in navigator) {
    // One-time cleanup: بنفك تسجيل أي SW واخد نطاق التطبيق ده بالظبط ومش سكربت sw.js بتاعه.
    // مش بنلمس SW بتاع بيلد تاني على نفس الدومين (زي /prev/): نطاقه مختلف، فبيتسيب.
    const APP_SCOPE = new URL('./', location.href).href;
    const APP_SW = new URL('./sw.js', location.href).href;
    navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => {
      const active = r.active || r.waiting || r.installing;
      if (active && r.scope === APP_SCOPE && String(active.scriptURL) !== APP_SW) r.unregister().catch(() => {});
    })).catch(() => {});
    let reloaded = false; const hadController = !!navigator.serviceWorker.controller; // أول تثبيت: مفيش داعي نعيد تحميل الصفحة وهي شغالة
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded || !hadController) return;
      if (['room', 'coach', 'quiz', 'practice', 'review', 'challenge', 'listen'].includes(parseHash().name) || window.__listenActive) return; // مكالمة أو تمرين شغّال: ما نقطعوش. التحميل بيحصل عند أول تنقل بعده (staleBuild).
      reloaded = true; location.reload();
    });
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
      const warm = () => { const w = reg.active || navigator.serviceWorker.controller; if (w) w.postMessage({ type: 'WARM_IMAGES' }); };
      // مفيش تنزيل تلقائي قبل إذن المستخدم: بنسأله مرة واحدة، ولو قال لأ مفيش warmShell ولا صور ولا باكات.
      navigator.serviceWorker.addEventListener('message', (m) => { if (m.data && m.data.type === 'IMAGES_STATUS') window.__imgStatus = m.data; });
      import('../services/offlinePrefs.js').then((op) => {
        if (!op.wasAsked()) { setTimeout(() => { op.askOnce().catch(() => {}); }, 6000); return; }
        if (!op.wantsOffline()) return; // ولا عنصر مختار: مفيش أي طلب شبكة
        navigator.serviceWorker.ready.then(() => setTimeout(async () => {
          if (navigator.connection?.saveData) return;
          const man = await op.manifest();
          for (const it of man.items) if (op.wantsItem(it.id)) op.warmItem(it);
        }, 25000)).catch(() => {});
      }).catch(() => {});
      try { navigator.storage?.persist?.(); } catch { /* ignore */ }
      reg.update().catch(() => {});
      // كشف التحديث + شريط «فيه نسخة جديدة»: فحص كل دقيقة، والمستخدم هو اللي بيدوس «تحديث».
      import('../services/updater.js').then((m) => m.initUpdater(reg)).catch(() => {});
    }).catch((e) => console.warn('SW registration failed', e));
  }
  const setTop = () => {
    const th = (document.querySelector('.topbar')?.offsetHeight || 56);
    const ch = (document.getElementById('counter')?.offsetHeight || 40);
    document.documentElement.style.setProperty('--topbar-h', th + 'px');
    document.documentElement.style.setProperty('--hdr-h', (th + ch) + 'px');
  };
  setTop(); window.addEventListener('resize', setTop);
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  setTimeout(backfill, 3000);
  window.__kalimaBooted = true;
  try { sessionStorage.removeItem('kalima-reload-once'); } catch { /* ignore */ }
}
boot();
window.__purge = () => import('./store.js').then((s) => s.purgeSensitive());
window.__purge().catch(() => {});
import('./store.js').then((s) => s.purgeExternalImages()).catch(() => {});
// ---- ملف أو نص جاي من برّه التطبيق: «شارك إلى كلمة» (POST -> كاش) أو «افتح بـ» (launchQueue) ----
// لو المتصفح مش بيدعمهم، مفيش أي حاجة بتحصل ومفيش كسر.
function __waitFor(fn, ms = 8000) {
  return new Promise((res) => {
    const t0 = Date.now();
    const tick = () => {
      let v = null; try { v = fn(); } catch { /* ignore */ }
      if (v) return res(v);
      if (Date.now() - t0 > ms) return res(null);
      setTimeout(tick, 120);
    };
    tick();
  });
}
async function __readShared(id) {
  try {
    const c = await caches.open('kalima-share-1');
    const r = await c.match('/__share/' + id + '/list.json');
    if (!r) return [];
    const list = await r.json();
    const out = [];
    for (const it of list) {
      const res = await c.match('/__share/' + id + '/' + it.i);
      if (!res) continue;
      const blob = await res.blob();
      out.push(new File([blob], it.name || ('file' + it.i), { type: it.type || blob.type || '' }));
    }
    return out;
  } catch { return []; }
}
async function __openIncoming(files, text) {
  if (!location.hash.startsWith('#/scan')) location.hash = '#/scan';
  if (files && files.length) {
    const open = await __waitFor(() => window.__kalimaOpenFile);
    if (open) { open(files[0]); return true; }
    return false;
  }
  if (text) {
    const fill = await __waitFor(() => window.__kalimaFillText);
    if (fill) { fill(text); return true; }
  }
  return false;
}
async function __handleIncoming() {
  const q = new URLSearchParams(location.search);
  const id = q.get('shared');
  const text = [q.get('text') || '', q.get('url') || ''].filter(Boolean).join('\n');
  if (!id && !text) return;
  // شيل البارامترات من العنوان بعد ما نقراها، عشان الريفريش ما يفتحش المستند تاني.
  try { history.replaceState(null, '', location.pathname + location.hash); } catch { /* ignore */ }
  const files = id ? await __readShared(id) : [];
  await __openIncoming(files, text);
}
__handleIncoming().catch(() => {});
// «افتح بـ»: كروم بيدي الملفات من هنا (متصفحات تانية مش بتعرف الحاجة دي، فبنسيبها).
if ('launchQueue' in window && window.launchQueue && window.launchQueue.setConsumer) {
  try {
    window.launchQueue.setConsumer(async (params) => {
      const list = [];
      for (const fh of (params && params.files) || []) { try { list.push(await fh.getFile()); } catch { /* ignore */ } }
      if (list.length) await __openIncoming(list, '');
    });
  } catch { /* ignore */ }
}

// تنضيف جمل السياق المحفوظة مرة واحدة (فك HTML entities + شيل الفاضي والمكرر)
import('../services/cleanData.js').then(async (m) => { try { await m.restoreContextsOnce(); } catch { /* ignore */ } try { await m.cleanDataOnce(); } catch { /* ignore */ } }).catch(() => {});
