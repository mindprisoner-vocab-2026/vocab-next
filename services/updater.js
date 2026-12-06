// شريط «فيه نسخة جديدة»: بنكتشف التحديث بنفسنا (كل دقيقة والتطبيق مفتوح)، والمستخدم بيدوس «تحديث»
// بدل ما يمسح كاش أو يقفل ويفتح. مفيش reload لوحده أبدًا.
import { h } from '../js/dom.js';
import { t, getLang } from '../js/i18n.js';
import { CHANGELOG } from '../data/changelog.js';

const DISMISS = 'kalima:upd-dismissed';
const BUSY_ROUTES = ['quiz', 'practice', 'review', 'challenge', 'listen', 'room', 'coach'];
const isPrev = () => /\/prev\//.test(location.pathname); // نسخة /prev/ مالهاش شريط تحديث
const routeName = () => (location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || 'home');
const typing = () => Date.now() - lastTyping < 4000;
const busy = () => BUSY_ROUTES.includes(routeName()) || !!window.__listenActive || typing();

let reg = null, bar = null, shownFor = '', applied = false, reloading = false, waitingApply = false, onHash = null, onResize = null;
let lastTyping = 0; // آخر مرة المستخدم كتب في خانة: الدوسة على «تحديث» بتشيل الفوكس، فبنفتكر إنه كان بيكتب

async function serverVersion() {
  try { const r = await fetch('./sw.js', { cache: 'no-store' }); if (!r.ok) return ''; const m = /VERSION\s*=\s*'([^']+)'/.exec(await r.text()); return m ? m[1] : ''; } catch { return ''; }
}
async function pageVersion() {
  try { const ks = await caches.keys(); return ks.filter((k) => k.startsWith('next-'))[0] || ''; } catch { return ''; }
}
const dismissed = (v) => { try { return localStorage.getItem(DISMISS) === v; } catch { return false; } };

// آخر التحديثات الحقيقية من data/changelog.js (نفس مصدر إعلان «اللي اتغير»)، مش نص مكتوب هنا.
const MAX_ITEMS = 5, FOLD = 3;
function latestItems() {
  try {
    const e = CHANGELOG[0];
    const lang = getLang();
    const it = (e && e.items && (e.items[lang] || e.items.ar)) || [];
    return it.filter((x) => typeof x === 'string' && x.trim()).slice(0, MAX_ITEMS);
  } catch { return []; }
}
function syncHeight() { try { document.documentElement.style.setProperty('--upd-h', Math.round(bar.getBoundingClientRect().height) + 'px'); } catch { /* ignore */ } }

function build() {
  if (bar) return bar;
  const items = latestItems();
  const list = h('ul', { class: 'upd-list' }, items.slice(0, FOLD).map((x) => h('li', {}, x)));
  const more = items.length > FOLD ? h('button', {
    class: 'upd-more', type: 'button',
    onclick: () => {
      const open = bar.classList.toggle('upd-open');
      list.replaceChildren(...items.slice(0, open ? MAX_ITEMS : FOLD).map((x) => h('li', {}, x)));
      more.textContent = open ? t('upd.less') : t('upd.more', { n: items.length - FOLD });
      syncHeight();
    },
  }, t('upd.more', { n: items.length - FOLD })) : null;
  bar = h('div', { class: 'upd-bar', role: 'status', 'aria-live': 'polite' },
    h('div', { class: 'upd-head' },
      h('span', { class: 'upd-txt' }, t('upd.new')),
      h('button', { class: 'upd-go', type: 'button', onclick: () => apply() }, t('upd.btn')),
      h('button', { class: 'upd-x', type: 'button', 'aria-label': t('upd.later'), onclick: () => hide() }, '×')),
    items.length ? h('div', { class: 'upd-body' }, list, more) : null);
  return bar;
}
function showBar(v) {
  if (!v || dismissed(v) || shownFor === v) return;
  shownFor = v; build();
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
  if (bar) { bar.querySelector('.upd-txt').textContent = t('upd.wait'); }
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
  const go = () => { if (done) return; done = true; try { sessionStorage.setItem('kalima:upd-reloaded', '1'); } catch { /* ignore */ } location.reload(); };
  try { navigator.serviceWorker.addEventListener('controllerchange', () => setTimeout(go, 150)); } catch { /* ignore */ }
  let sent = false, ticks = 0;
  const tick = () => {
    ticks++;
    if (done) return;
    const w = reg && reg.waiting;
    if (w && !sent) { sent = true; try { w.postMessage({ type: 'SKIP_WAITING' }); } catch { /* ignore */ } }
    if (!w && !sent && reg && ticks % 3 === 0) reg.update().catch(() => {}); // لسه بيتثبت: بنسأل تاني
    if (ticks >= 30) { go(); return; } // ١٢ ثانية وبعدها reload واحد على أي حال
    setTimeout(tick, 400);
  };
  tick();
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
      w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) checkForUpdate(); });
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
