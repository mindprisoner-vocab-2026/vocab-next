export const isOnline = () => navigator.onLine !== false;
export class OfflineError extends Error { constructor(msg) { super(msg || 'No internet connection. You can still view your saved words.'); this.name = 'OfflineError'; } }
export class NotFoundError extends Error { constructor(msg) { super(msg || 'No results found.'); this.name = 'NotFoundError'; } }
export function requireOnline(what) {
  if (!isOnline()) throw new OfflineError(what ? `${what} needs an internet connection. Your saved words and photos are still available.` : undefined);
}
export function onNetworkChange(cb) {
  window.addEventListener('online', () => cb(true));
  window.addEventListener('offline', () => cb(false));
}

// الحالة الحقيقية للشبكة: مؤشر المتصفح (navigator.onLine) بيكدب — بيقول أوفلاين والنت شغال.
// بنسأل نداء حقيقي: أي رد من سيرفر سوبابيز (حتى 401) معناه الشبكة شغالة.
const PROBE_URL = 'https://ihuspujnudlrtiafxbyd.supabase.co/rest/v1/?ping=';
export async function probeOnline() {
  try {
    const ac = new AbortController();
    const tm = setTimeout(() => ac.abort(), 6000);
    await fetch(PROBE_URL + Date.now(), { method: 'HEAD', cache: 'no-store', signal: ac.signal });
    clearTimeout(tm);
    return true;
  } catch { return false; }
}
