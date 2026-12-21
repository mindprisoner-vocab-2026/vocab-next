// عناوين الاتصال (ICE) اللي المتصفح بيستخدمها: STUN مجاني دايمًا، وTURN من الوركر لما يكون متظبّط.
// STUN دوره بس إنه يقول للجهاز عنوانه من برّه. TURN بيرحّل الصوت نفسه لما الاتصال المباشر
// يفشل (بيانات موبايل أو شبكة شركة بتمنع الاتصال جهاز لجهاز).
// الوركر (kproxy?k=ice) بيرجّع iceServers مؤقتة، ومفيش أي سر بيدخل الكود: الوركر هو اللي بيعرف المفتاح.
// لو الوركر وقع أو اتأخر أو رجّع شكل غلط، بنكمل على STUN في نفس اللحظة — المكالمة ما تستناش سيرفر مساعد.
const SB = 'https://ihuspujnudlrtiafxbyd.supabase.co';
const ICE_ENDPOINT = SB + '/functions/v1/kproxy?k=ice';
const CACHE_KEY = 'kalima:ice:1';
const TTL = 30 * 60 * 1000; // نص ساعة. بيانات TURN المؤقتة عمرها ساعة عادةً، فنص ساعة أمان.
const WAIT = 2500; // أقصى انتظار للوركر قبل ما نكمل بـSTUN.

// أكتر من سيرفر STUN مجاني: لو واحد محجوب على شبكة المستخدم، التاني بيرجّع عنوانه العام.
// كلهم مجانيين ومش بيمروا الصوت.
export const STUN = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:global.stun.twilio.com:3478' },
];

let memo = null; // { iceServers, source, at, error? }

const okEntry = (e) => !!e && (typeof e.urls === 'string' || (Array.isArray(e.urls) && e.urls.length > 0));
const okList = (l) => Array.isArray(l) && l.length > 0 && l.every(okEntry);
const isTurn = (l) => l.some((e) => String(e.urls).includes('turn:') || String(e.urls).includes('turns:'));

function readCache() {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw);
    if (!v || !v.at || Date.now() - v.at > TTL || !okList(v.iceServers)) return null;
    return v;
  } catch { return null; }
}
function writeCache(v) { try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(v)); } catch { /* التخزين مش متاح */ } }

// بيرجّع { iceServers, source, at, error? }. source: 'turn' | 'stun' | 'stun-fallback'
export async function getIceServers() {
  if (memo && Date.now() - memo.at < TTL) return memo;
  const cached = readCache();
  if (cached) { memo = cached; return memo; }

  let body = null;
  const ctl = new AbortController();
  const tm = setTimeout(() => ctl.abort(), WAIT);
  try {
    const r = await fetch(ICE_ENDPOINT, { signal: ctl.signal, cache: 'no-store', credentials: 'omit', headers: { accept: 'application/json' } });
    if (r.ok) body = await r.json();
  } catch { body = null; } finally { clearTimeout(tm); }

  const list = body && (body.iceServers || body.servers);
  if (okList(list)) {
    memo = { iceServers: list, source: isTurn(list) ? 'turn' : 'stun', at: Date.now() };
    if (isTurn(list)) writeCache(memo); // STUN بس مش محتاج كاش: الافتراضي موجود في الكود
    return memo;
  }
  // الوركر مش موجود أو ردّه مش بالشكل: STUN بس، ونسجّل السبب للتشخيص.
  memo = { iceServers: STUN, source: 'stun-fallback', at: Date.now(), error: body === null ? 'unreachable' : 'shape' };
  return memo;
}

// حالة الـICE للتشخيص (بتتعرض في window.__rtcDebug.ice)
export function iceDebug() {
  return memo ? { source: memo.source, count: memo.iceServers.length, at: memo.at, error: memo.error || null } : { source: 'none', count: 0 };
}
