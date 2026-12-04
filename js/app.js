import { icon } from '../components/icons.js';
document.querySelectorAll('i[data-i]').forEach((el) => el.replaceWith(icon(el.dataset.i)));
import { h, clear, spinner, notice } from './dom.js';
import { mountCounterBar } from '../components/counterBar.js';
import { getSettings, saveSettings, termsOfLists, bus } from './store.js';
import { isOnline, onNetworkChange } from '../services/network.js';
import { lookupWord } from '../services/dictionaryService.js';
import { todayKey } from './utils.js';

const routes = {
  '': () => import('./pages/home.js').then((m) => m.render),
  search: () => import('./pages/search.js').then((m) => m.render),
  word: () => import('./pages/search.js').then((m) => m.render),
  lists: () => import('./pages/lists.js').then((m) => m.render),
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
  sessions: () => import('./pages/sessions.js').then((m) => m.render),
  ask: () => import('./pages/ask.js').then((m) => m.render),
  doc: () => import('./pages/scan.js').then((m) => (host, ctx) => m.render(host, { ...ctx, doc: ctx.arg })),
  coach: () => import('./pages/coach.js').then((m) => m.render),
  challenge: () => import('./pages/challenge.js').then((m) => m.render),
  settings: () => import('./pages/settings.js').then((m) => m.render),
};
const main = () => document.getElementById('app');
let renderToken = 0;
export function parseHash() {
  const raw = location.hash.replace(/^#\/?/, ''); const [path, query = ''] = raw.split('?');
  const [name = '', ...rest] = path.split('/'); return { name, arg: rest.join('/'), params: Object.fromEntries(new URLSearchParams(query)) };
}
async function route() {
  const token = ++renderToken; const { name, arg, params } = parseHash(); const host = main();
  document.querySelectorAll('nav.tabs a').forEach((a) => a.toggleAttribute('aria-current', a.getAttribute('href').slice(2).split('/')[0] === (name === 'list' ? 'lists' : name === 'word' ? '' : name === 'review' ? 'quiz' : name)));
  clear(host); const loader = routes[name]; if (!loader) { host.append(notice('Page not found.', 'error'), h('a', { class: 'btn', href: '#/' }, 'Go home')); return; }
  host.append(spinner('Loading...'));
  try {
    const render = await loader(); if (token !== renderToken) return; clear(host);
    await render(host, { arg, params });
    if (token === renderToken) { window.scrollTo(0, 0); document.title = 'كلمة · ' + (name || 'Home'); host.focus({ preventScroll: true }); }
  } catch (e) { console.error(e); if (token === renderToken) { clear(host); host.append(notice('Something went wrong loading this page. ' + (e.message || ''), 'error')); } }
}
const mixHex = (a, b, t) => {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
  const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
  const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1);
};
const APP_FONTS = { system: '', serif: 'Georgia,"Times New Roman","Noto Naskh Arabic",serif', rounded: 'ui-rounded,"SF Pro Rounded","Segoe UI",system-ui,sans-serif', naskh: '"Traditional Arabic","Noto Naskh Arabic","Amiri",serif' };
export async function applyTheme() {
  const s = await getSettings(); const root = document.documentElement;
  root.dataset.theme = s.theme === 'auto' ? '' : s.theme;
  root.dataset.palette = s.palette && s.palette !== 'blue' ? s.palette : '';
  const st = root.style;
  ['--primary', '--primary-d', '--bg', '--text', '--surface', '--border', '--muted'].forEach((v) => st.removeProperty(v));
  if (s.palette === 'custom' && s.custom?.p && s.custom?.bg && s.custom?.text) {
    const dark = root.dataset.theme === 'dark' || (root.dataset.theme !== 'light' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
    const { p, bg, text } = s.custom;
    st.setProperty('--primary', p);
    st.setProperty('--primary-d', mixHex(p, '#000000', 0.2));
    st.setProperty('--bg', bg);
    st.setProperty('--text', text);
    st.setProperty('--surface', dark ? mixHex(bg, '#ffffff', 0.09) : mixHex(bg, '#ffffff', 0.65));
    st.setProperty('--border', mixHex(bg, text, dark ? 0.25 : 0.14));
    st.setProperty('--muted', mixHex(bg, text, 0.55));
  }
  const f = APP_FONTS[s.font || 'system'] || '';
  if (f) st.setProperty('--app-font', f); else st.removeProperty('--app-font');
  st.setProperty('--fs-base', ((+s.fs || 100) / 100) + 'rem');
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = getComputedStyle(root).getPropertyValue('--primary').trim() || '#2f5bd8';
}

function mountNetworkIndicator() {
  const el = document.getElementById('net-status'); const banner = document.getElementById('offline-banner');
  const set = (on) => { el.textContent = on ? 'Online' : 'Offline'; el.className = 'net ' + (on ? 'on' : 'off'); el.setAttribute('aria-label', on ? 'Online' : 'Offline'); banner.hidden = on; if (on) backfill(); };
  onNetworkChange(set); set(isOnline());
}
// Download details for list words that were added while offline.
async function backfill() {
  if (!isOnline()) return; const { getWord } = await import('./store.js');
  for (const t of await termsOfLists(null)) { if (!isOnline()) return; if (!(await getWord(t))) { try { await lookupWord(t); } catch { /* try later */ } } }
}
// Daily review reminders (in-app banner; optional system notification).
function startScheduler() {
  const check = async () => {
    import('../services/features.js').then((f) => f.maybeFireWotd((t, body) => { const host = document.getElementById('reminder'); clear(host); host.hidden = false; host.append(h('span', {}, 'كلمة اليوم: ' + t + ' · ' + body), h('a', { class: 'btn primary small', href: '#/word/' + encodeURIComponent(t), onclick: () => (host.hidden = true) }, 'افتح'), h('button', { class: 'icon-btn', 'aria-label': 'Dismiss', onclick: () => (host.hidden = true) }, '×')); })).catch(() => {});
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
  const { dueCounts } = await import('./store.js'); const c = await dueCounts(sc.listIds && sc.listIds.length ? sc.listIds : null);
  const msg = c.due ? `${c.due} word${c.due === 1 ? '' : 's'} due today` + (c.fresh ? ` · ${c.fresh} new` : '') : (c.fresh ? `Nothing due. ${c.fresh} new words to learn` : "It's time for your vocabulary review!");
  const host = document.getElementById('reminder'); clear(host); host.hidden = false;
  host.append(h('span', {}, msg), h('a', { class: 'btn primary small', href: '#/review?auto=' + sc.id, onclick: () => (host.hidden = true) }, 'Start'), h('button', { class: 'icon-btn', 'aria-label': 'Dismiss reminder', onclick: () => (host.hidden = true) }, icon('x')));
  if (notify && 'Notification' in window && Notification.permission === 'granted') try { new Notification('Vocabulary review', { body: msg }); } catch { /* ignore */ }
}
// Never fail silently: surface unexpected errors in a visible toast.
async function installErrorSurface() {
  const { toast } = await import('../components/toast.js');
  let last = 0; const show = (m) => { if (Date.now() - last > 3000) { last = Date.now(); toast('Something went wrong: ' + String(m).slice(0, 120) + '. Please try again.', 'error', 6000); } };
  window.addEventListener('error', (e) => show(e.message)); window.addEventListener('unhandledrejection', (e) => show(e.reason?.message || e.reason));
}
async function boot() {
  installErrorSurface();
  await getSettings(); await applyTheme(); mountCounterBar(document.getElementById('counter')); mountNetworkIndicator(); startScheduler(); import('../components/themePicker.js').then((m) => m.mountThemePicker(applyTheme)).catch(() => {});
  window.addEventListener('hashchange', route); route();
  document.addEventListener('keydown', (e) => { if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { const i = document.getElementById('search-input'); if (i) { e.preventDefault(); i.focus(); } else location.hash = '#/'; } });
  if ('serviceWorker' in navigator) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) location.reload(); });
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      setInterval(() => reg.update(), 5 * 60 * 1000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update(); });
    }).catch((e) => console.warn('SW registration failed', e));
  }
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  setTimeout(backfill, 3000);
}
boot();
