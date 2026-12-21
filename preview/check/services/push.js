// Web Push subscription management (standard Web Push protocol with VAPID, no paid service).
import * as C from './community.js';
import { dueSnapshot } from '../js/store.js';

export const VAPID_PUBLIC = 'BDZSXU7MDGtzcYzpUUYWPAVNuWsC9HHbPCpybLOAB32qF3yRCJjcdeDNx3qdW6RwmykLSHAGaTc9uQpzUowqWpg';

const b64ToU8 = (s) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export async function pushEnabled() {
  if (!pushSupported()) return false;
  try { const reg = await navigator.serviceWorker.ready; return !!(await reg.pushManager.getSubscription()); } catch { return false; }
}

export async function enablePush() {
  if (!pushSupported()) throw new Error('no_push');
  if (!C.signedIn()) throw new Error('auth');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('denied');
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(VAPID_PUBLIC) });
  await C.rest('DELETE', `push_subs?user_id=eq.${C.myId()}`);
  await C.rest('POST', 'push_subs', { user_id: C.myId(), sub: sub.toJSON() }, 'return=minimal');
}

export async function disablePush() {
  if (pushSupported()) { try { const reg = await navigator.serviceWorker.ready; const s = await reg.pushManager.getSubscription(); if (s) await s.unsubscribe(); } catch { /* ignore */ } }
  if (C.signedIn()) await C.rest('DELETE', `push_subs?user_id=eq.${C.myId()}`);
}

// «المستحق» بيتحسب على الجهاز (IndexedDB)، فبنرفع الرقم للسيرفر عشان التذكير اليومي يبقى على المستحق فعليًا.
// بنرفع لما الرقم يتغيّر (ومنه الصفر بعد ما المستخدم يخلص المستحق) أو كل ٦ ساعات لو زي ما هو.
export async function syncReviewMeta(snapshot) {
  if (!C.signedIn()) return false;
  const snap = snapshot || await dueSnapshot().catch(() => null);
  if (!snap) return false;
  const n = Math.max(0, Math.round(Number(snap.n) || 0));
  const key = 'kalima:reviewMeta';
  let last = null; try { last = JSON.parse(localStorage.getItem(key) || 'null'); } catch { /* ignore */ }
  if (last && last.n === n && Date.now() - last.t < 6 * 3600e3) return false;
  try {
    await C.rest('POST', 'review_meta', { user_id: C.myId(), due_count: n, updated_at: new Date().toISOString() }, 'resolution=merge-duplicates,return=minimal');
    try { localStorage.setItem(key, JSON.stringify({ n, t: Date.now() })); } catch { /* ignore */ }
    return true;
  } catch { return false; }
}
