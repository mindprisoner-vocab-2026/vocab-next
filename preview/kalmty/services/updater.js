// شريط «فيه نسخة جديدة»: بنكتشف التحديث بنفسنا (كل دقيقة والتطبيق مفتوح)، والمستخدم بيدوس «تحديث»
// بدل ما يمسح كاش أو يقفل ويفتح. مفيش reload لوحده أبدًا.
import { h } from '../js/dom.js';
import { t, getLang } from '../js/i18n.js';

const DISMISS = 'kalima:upd-dismissed';
const BUSY_ROUTES = ['quiz', 'practice', 'review', 'challenge', 'listen', 'room', 'coach'];
const isPrev = () => /\/prev\//.test(location.pathname); // نسخة /prev/ مالهاش شريط تحديث
const routeName = () => (location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || 'home');
const typing = () => Date.now() - lastTyping < 4000;
const busy = () => BUSY_ROUTES.includes(routeName()) || !!window.__listenActive || typing();

let reg = null, bar = null, shownFor = '', applied = false, reloading = false, waitingApply = false, onHash = null, onResize = null;
let lastTyping = 0; // آخر مرة المستخدم كتب في خانة: الدوسة على «تحديث» بتشيل الفوكس، فبنفتكر إنه كان بيكتب

// نسخة السيرفر: بنسأل بباراميتر عشوائي عشان السيرفس وركر ما يجاوبش من الكاش بنسخة قديمة،
// وبنعتبر الجهاز أوفلاين لو المتصفح نفسه بيقول كده — «أنت على أحدث نسخة» وإحنا مش قادرين نسأل = كدب.
async function serverVersion() {
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return '';
    const r = await fetch('./sw.js?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return '';
    const m = /VERSION\s*=\s*'([^']+)'/.exec(await r.text());
    return m ? m[1] : '';
  } catch { return ''; }
}
// نسخة الصفحة = نسخة السيرفس وركر اللي ماسك الصفحة فعلاً. مش أحدث كاش موجود:
// النسخة الجديدة بتعمل كاشها وهي لسه مستنية، فأحدث كاش ممكن يكون نسخة ماتشغّلش.
function controllerVersion() {
  return new Promise((resolve) => {
    try {
      const w = navigator.serviceWorker && navigator.serviceWorker.controller;
      if (!w) return resolve('');
      const ch = new MessageChannel(); const t = setTimeout(() => resolve(''), 1500);
      ch.port1.onmessage = (e) => { clearTimeout(t); resolve((e.data && e.data.version) || ''); };
      w.postMessage({ type: 'VERSION', port: ch.port2 }, [ch.port2]);
    } catch { resolve(''); }
  });
}
async function pageVersion() {
  const v = await controllerVersion();
  if (v) return v;
  try { const ks = await caches.keys(); const mine = ks.filter((k) => k.startsWith('next-')).sort(); return mine[mine.length - 1] || ''; } catch { return ''; }
}
const dismissed = (v) => { try { return localStorage.getItem(DISMISS) === v; } catch { return false; } };

function syncHeight() { try { document.documentElement.style.setProperty('--upd-h', Math.round(bar.getBoundingClientRect().height) + 'px'); } catch { /* ignore */ } }

// ملاحظات البيلد: بتتولّد وقت النشر في data/build-notes.json وبتوصف نفس النسخة اللي بتتعرض.
// لو مفيش ملاحظات للنسخة دي، الشريط بيفضل سطر واحد ومبيعرضش أي كلام قديم.
async function buildNotes(v) {
  try {
    const r = await fetch('./data/build-notes.json', { cache: 'no-store' });
    if (!r.ok) return [];
    const j = await r.json();
    if (!j || String(j.v) !== String(v)) return [];
    const lang = getLang();
    const it = (j.items && (j.items[lang] || j.items.ar)) || [];
    return it.filter((x) => typeof x === 'string' && x.trim()).slice(0, 3);
  } catch { return []; }
}

// الشريط: سطر واحد دايمًا (فيه نسخة جديدة · تحديث · لاحقًا)، وتحته ملاحظات البيلد لو موجودة.
function build(notes) {
  if (bar) return bar;
  const list = (notes && notes.length) ? h('ul', { class: 'upd-list' }, notes.map((x) => h('li', {}, x))) : null;
  bar = h('div', { class: 'upd-bar', role: 'status', 'aria-live': 'polite' },
    h('div', { class: 'upd-head' },
      h('span', { class: 'upd-txt' }, t('upd.new')),
      h('button', { class: 'upd-go', type: 'button', onclick: () => apply() }, t('upd.btn')),
      h('button', { class: 'upd-later', type: 'button', onclick: () => hide() }, t('upd.later'))),
    list);
  return bar;
}
async function showBar(v, force) {
  if (!v || shownFor === v) return;
  // طلب المستخدم صريح: بيتخطى «لاحقًا» اللي اتسجل قبل كده، عشان الفحص يبقى ليه معنى
  if (!force && dismissed(v)) return;
  if (force) { try { localStorage.removeItem(DISMISS); } catch { /* ignore */ } }
  shownFor = v;
  const notes = await buildNotes(v);
  build(notes);
  bar.querySelector('.upd-txt').textContent = t('upd.new');
  bar.querySelector('.upd-go').disabled = false;
  if (!bar.isConnected) document.body.prepend(bar);
  document.body.classList.add('upd-on');
  syncHeight();
  if (!onResize) { onResize = () => syncHeight(); window.addEventListener('resize', onResize); }
}
function hide() {
  if (bar && bar.isConnected) bar.remove();
  document.body.classList.remove('upd-on');
  document.documentElement.style.removeProperty('--upd-h');
  if (shownFor) { try { localStorage.setItem(DISMISS, shownFor); } catch { /* ignore */ } } // قفله: مش بنرجعش نزن عليه
}

let watch = null;
function queueUntilDone() {
  waitingApply = true;
  if (bar) { bar.querySelector('.upd-txt').textContent = t('upd.wait'); bar.querySelector('.upd-go').disabled = true; }
  const ready = () => waitingApply && !busy();
  if (!onHash) { onHash = () => { if (ready()) run(); }; window.addEventListener('hashchange', onHash); }
  if (!watch) watch = setInterval(() => { if (ready()) run(); }, 1500); // خلص كتابة أو خرج من التمرين: بنكمّل لوحدنا
}
window.__updState = () => ({ waitingApply, applied, busy: busy(), route: routeName(), typing: typing() });
function apply() { if (applied) return; if (busy()) { queueUntilDone(); return; } run(); }

function run() {
  if (applied) return; applied = true; waitingApply = false;
  try { if (onHash) { window.removeEventListener('hashchange', onHash); onHash = null; } } catch { /* ignore */ }
  if (watch) { clearInterval(watch); watch = null; }
  if (bar) bar.querySelector('.upd-go').disabled = true;
  let done = false;
  // مسح كامل: لو السيرفس وركر الجديد ما اشتغلش، بنمسح كاش النسخ ونلغي التسجيل ونعمل reload،
  // عشان الزرار يبدّل البيلد فعلاً بدل ما يفضل يدور على نفس النسخة.
  const hardReset = async () => {
    if (done) return; done = true;
    try { const ks = await caches.keys(); await Promise.all(ks.filter((k) => k.startsWith('next-')).map((k) => caches.delete(k))); } catch { /* ignore */ }
    try { if (reg) await reg.unregister(); } catch { /* ignore */ }
    try { sessionStorage.setItem('kalima:upd-reloaded', '1'); } catch { /* ignore */ }
    location.reload();
  };
  const go = () => { if (done) return; done = true; try { sessionStorage.setItem('kalima:upd-reloaded', '1'); } catch { /* ignore */ } location.reload(); };
  try { navigator.serviceWorker.addEventListener('controllerchange', () => setTimeout(go, 150)); } catch { /* ignore */ }
  let sent = false, ticks = 0;
  const tick = () => {
    ticks++;
    if (done) return;
    const w = reg && reg.waiting;
    if (w && !sent) { sent = true; try { w.postMessage({ type: 'SKIP_WAITING' }); } catch { /* ignore */ } }
    if (!w && !sent && reg && ticks % 3 === 0) reg.update().catch(() => {}); // لسه بيتثبت: بنسأل تاني
    if (ticks >= 30) { hardReset(); return; } // ١٢ ثانية وبعدها مسح كامل وreload
    setTimeout(tick, 400);
  };
  tick();
}

// فحص التحديث بطلب المستخدم من الإعدادات: بيرجّع حالة صريحة، ومابيعملش تحديث لوحده.
export async function checkNow() {
  if (isPrev()) return { state: 'prev' };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { state: 'off' }; // مفيش شبكة أصلاً
  try { if (reg) await reg.update(); } catch { /* ignore */ } // نسأل السيرفس وركر يجيب sw.js من الشبكة
  const [sv, pv] = await Promise.all([serverVersion(), pageVersion()]);
  if (!sv) return { state: 'off', page: pv }; // مفيش شبكة: مابنقولش «أنت على أحدث نسخة» وإحنا مش عارفين
  const waiting = !!(reg && reg.waiting && navigator.serviceWorker.controller);
  if (sv !== pv || waiting) { showBar(sv || 'waiting', true); return { state: 'new', server: sv, page: pv }; }
  return { state: 'same', server: sv, page: pv };
}

export async function checkForUpdate() {
  if (isPrev()) return;
  const [sv, pv] = await Promise.all([serverVersion(), pageVersion()]);
  if (sv && pv && sv !== pv) showBar(sv);
  else if (reg && reg.waiting && navigator.serviceWorker.controller) showBar(sv || 'waiting');
}

export function initUpdater(registration) {
  if (isPrev()) return;
  reg = registration || null;
  if (reg) {
    if (reg.waiting && navigator.serviceWorker.controller) checkForUpdate();
    reg.addEventListener('updatefound', () => {
      const w = reg.installing; if (!w) return;
      w.addEventListener('statechange', () => {
        if (w.state !== 'installed' || !navigator.serviceWorker.controller) return;
        checkForUpdate();
        // النسخة الجديدة بتاخد السيطرة على طول (skipWaiting)، وactivate بيمسح الكاش القديم.
        // من غير كده جهاز ممكن يفضل شهور على service worker قديم بيدور على ملفات اتشالت → 404 كل تحميل.
        try { w.postMessage({ type: 'SKIP_WAITING' }); } catch { /* ignore */ }
        // إعادة تحميل هادية، بس لما مفيش كتابة ولا تمرين شغال، عشان ما نضيّعش شغل حد.
        if (!busy() && !applied) setTimeout(() => {
          if (busy() || applied) return;
          try { sessionStorage.setItem('kalima:upd-reloaded', '1'); } catch { /* ignore */ }
          location.reload();
        }, 1200);
      });
    });
    setInterval(() => { if (!document.hidden) reg.update().catch(() => {}); }, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }
  const markTyping = (e) => { const t2 = e.target; if (t2 && (/^(INPUT|TEXTAREA|SELECT)$/.test(t2.tagName) || t2.isContentEditable)) lastTyping = Date.now(); };
  document.addEventListener('input', markTyping, true); document.addEventListener('keydown', markTyping, true);
  checkForUpdate();
  setInterval(checkForUpdate, 60000);
  setTimeout(() => { try { sessionStorage.removeItem('kalima:upd-reloaded'); } catch { /* ignore */ } }, 9000);
}
