// عدّاد طلبات المتابعة المعلّقة: بيظهر على أيقونة «أصحاب» في الشريط السفلي، من أي صفحة.
import { arNum } from './utils.js';
let count = 0, timer = null, busy = false, started = false;
export const pendingCount = () => count;
function paint() {
  const a = document.querySelector('.tabs a[href="#/friends"]'); if (!a) return;
  let b = a.querySelector('.nav-badge');
  if (!count) { if (b) b.remove(); a.removeAttribute('data-pending'); return; }
  if (!b) { b = document.createElement('i'); b.className = 'nav-badge'; b.setAttribute('aria-hidden', 'true'); a.append(b); }
  b.textContent = count > 9 ? arNum(9) + '+' : arNum(count);
  a.setAttribute('data-pending', String(count));
}
export async function refreshPending() {
  if (busy) return; busy = true;
  try {
    const C = await import('../services/community.js');
    if (!C.signedIn()) count = 0; else count = (await C.pendingIn()).length;
  } catch { /* offline: نسيب آخر رقم */ }
  busy = false; paint(); window.dispatchEvent(new CustomEvent('kalima-pending', { detail: count }));
}
export function startNavBadge() {
  if (started) return; started = true;
  refreshPending();
  window.addEventListener('hashchange', () => { setTimeout(paint, 50); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshPending(); });
  window.addEventListener('online', refreshPending);
  timer = setInterval(() => { if (document.visibilityState === 'visible') refreshPending(); }, 60000);
}
