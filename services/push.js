// Web Push subscription management (standard Web Push protocol with VAPID, no paid service).
import * as C from './community.js';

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
