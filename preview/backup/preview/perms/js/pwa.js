// تثبيت التطبيق على الشاشة الرئيسية.
// أندرويد كروم بيبعت beforeinstallprompt وبنمسكها عشان نعرض زرارنا في الإعدادات،
// والآيفون مش بيدعم الزرار ده أصلًا فبنعرض تعليمات سفاري.
let deferred = null;
const listeners = new Set();
const fire = () => { for (const f of listeners) { try { f(); } catch { /* ignore */ } } };

export function initPwaInstall() {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; fire(); });
  window.addEventListener('appinstalled', () => { deferred = null; fire(); });
  try { window.matchMedia?.('(display-mode: standalone)')?.addEventListener?.('change', fire); } catch { /* ignore */ }
}

export function onInstallState(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function isStandalone() {
  try { if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true; } catch { /* ignore */ }
  return navigator.standalone === true;
}
export function canPrompt() { return !!deferred && !isStandalone(); }
export function isIos() {
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  return navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1; // آيباد الجديد بيقول MacIntel
}
export function isAndroidChrome() {
  const ua = navigator.userAgent || '';
  return /Android/.test(ua) && /Chrome\//.test(ua) && !/EdgA|OPR|SamsungBrowser/.test(ua);
}
export async function promptInstall() {
  if (!deferred) return 'unavailable';
  const ev = deferred; deferred = null;
  try { ev.prompt(); const r = await ev.userChoice; fire(); return (r && r.choice) || (r && r.outcome) || 'unknown'; }
  catch { fire(); return 'error'; }
}
