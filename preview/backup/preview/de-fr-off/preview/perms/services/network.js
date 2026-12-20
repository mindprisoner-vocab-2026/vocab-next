// حالة الاتصال المشتركة: مؤشر المتصفح لوحده بيكدب (بيقعد «أوفلاين» والنت شغال).
// أي طلب شبكي ناجح بيرجّعها «متصل» فورًا، وأي فشل شبكي حقيقي بيعلّمها «مش متصل».
// كل حاجة بتقرأ isOnline() بتقرأ الحالة دي، فمفيش شاشة بتفضل معلّقة على أوفلاين قديم.
let onlineState = (typeof navigator === 'undefined' || navigator.onLine !== false);
const statusSubs = new Set();
const setNetStatus = (on) => {
  if (on === onlineState) return;
  onlineState = on;
  statusSubs.forEach((cb) => { try { cb(on); } catch { /* مش حرج */ } });
};
export const markOnline = () => setNetStatus(true);
export const markOffline = () => setNetStatus(false);
export const onNetStatus = (cb) => { statusSubs.add(cb); try { cb(onlineState); } catch { /* ignore */ } return () => statusSubs.delete(cb); };
export const isOnline = () => onlineState !== false;
export class OfflineError extends Error { constructor(msg) { super(msg || 'No internet connection. You can still view your saved words.'); this.name = 'OfflineError'; } }
export class NotFoundError extends Error { constructor(msg) { super(msg || 'No results found.'); this.name = 'NotFoundError'; } }
export function requireOnline(what) {
  if (!isOnline()) throw new OfflineError(what ? `${what} needs an internet connection. Your saved words and photos are still available.` : undefined);
}
export function onNetworkChange(cb) {
  window.addEventListener('online', () => { markOnline(); cb(true); });
  window.addEventListener('offline', () => cb(false)); // المؤشر قال أوفلاين: منعلّمش أوفلاين قبل ما نتأكد بنداء حقيقي
}

// الحالة الحقيقية للشبكة: مؤشر المتصفح (navigator.onLine) بيكدب — بيقول أوفلاين والنت شغال.
// بنسأل نداء حقيقي: أي رد من سيرفر سوبابيز (حتى 401) معناه الشبكة شغالة.
const PROBE_URL = 'https://ihuspujnudlrtiafxbyd.supabase.co/rest/v1/?ping=';
export async function probeOnline() {
  // أي رد من أي سيرفر (حتى 401 أو 404) معناه الشبكة شغالة — المهم إن الطلب خرج ورجع.
  // قبل كده كان HEAD على سوبابيز بس، ولو الطلب ده اترفض (CORS/حجب) الشاشة كانت تفضل «أوفلاين» والنت شغال.
  const tryOne = async (url, method) => {
    const ac = new AbortController();
    const tm = setTimeout(() => ac.abort(), 6000);
    try { await fetch(url + (url.includes('?') ? '&' : '?') + 'ping=' + Date.now(), { method, cache: 'no-store', signal: ac.signal }); return true; }
    catch { return false; }
    finally { clearTimeout(tm); }
  };
  if (await tryOne(PROBE_URL, 'GET')) { markOnline(); return true; }
  // مسار تاني: أصل الموقع نفسه. لو واحد منهم رجع، الشبكة شغالة.
  try { if (typeof location !== 'undefined' && location.origin && await tryOne(location.origin + '/', 'GET')) { markOnline(); return true; } } catch { /* ignore */ }
  markOffline();
  return false;
}
