// services/notifyCenter.js — إشعارات الأحداث: تجميع + احترام مفاتيح المستخدم.
// الفكرة: ٥ متابعات في نص ساعة مش ٥ إشعارات — إشعار واحد بالنص المجمّع، وكل ما ييجي حدث جديد
// بنستبدل نفس الإشعار (نفس الـtag) بدل ما نكدّس.
import { getSettings } from '../js/store.js';
import * as C from './community.js';

const WINDOW = 45 * 60e3; // نافذة التجميع
const KEY = 'kalima:notifBursts';

const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
const write = (o) => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* ignore */ } };

export async function notifSettings() {
  const s = await getSettings().catch(() => ({}));
  const n = (s && s.notif) || {};
  return {
    daily: { on: n.daily ? n.daily.on !== false : true, time: (n.daily && n.daily.time) || '20:00' },
    events: { follow: true, like: true, comment: true, ...(n.events || {}) },
  };
}

export async function eventAllowed(kind) {
  const n = await notifSettings();
  return n.events[kind] !== false;
}

// نصوص مجمّعة: بنبني الجملة من النوع والعدد.
const LINE = {
  follow: (c) => (c === 1 ? 'شخص جديد بدأ يتابعك' : `${c} أشخاص جدد بدأوا يتابعوك`),
  like: (c) => (c === 1 ? 'حد عمل لايك على كلمة عندك' : `${c} لايكات على كلماتك`),
  comment: (c) => (c === 1 ? 'فيه تعليق جديد' : `${c} تعليقات جديدة`),
  room: (c) => (c === 1 ? 'فيه حد في غرفة الصوت' : `${c} غرف صوت فيها ناس`),
};

export async function notifyEvent({ kind, url = './', title = 'كلمة' }) {
  try {
    if (!(await eventAllowed(kind))) return false;
    if (!('Notification' in window) || Notification.permission !== 'granted') return false;
    const reg = await navigator.serviceWorker.ready;
    const bursts = read();
    const now = Date.now();
    const cur = bursts[kind] && now - bursts[kind].t < WINDOW ? bursts[kind] : { n: 0, t: now };
    cur.n += 1; cur.t = now; bursts[kind] = cur; write(bursts);
    const body = (LINE[kind] || LINE.comment)(cur.n);
    await reg.showNotification(title, {
      body,
      tag: 'kalima:' + kind, // نفس الـtag = استبدال، مش تكديس
      renotify: false,
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      dir: 'rtl',
      lang: 'ar',
      data: { url },
    });
    return true;
  } catch { return false; }
}

// لوحة الإعدادات بتستخدم ده عشان تعرض حالة الإشعارات بصراحة.
export const notifSupport = () => ({
  supported: 'Notification' in window && 'serviceWorker' in navigator,
  permission: 'Notification' in window ? Notification.permission : 'unsupported',
  iosNeedsInstall: /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.navigator.standalone,
});

// بنرفع تفضيلات الإشعارات للسيرفر عشان الـcron يعرف يبعت لمين وامتى (بتوقيت القاهرة).
export async function syncPrefs() {
  try {
    if (!C.signedIn()) return false;
    const n = await notifSettings();
    const hour = Number(String(n.daily.time || '20:00').split(':')[0]) || 20;
    await C.rest('POST', 'notif_prefs', {
      user_id: C.myId(),
      daily_on: n.daily.on,
      daily_hour: hour,
      events: n.events,
      last_seen: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }, 'resolution=merge-duplicates,return=minimal');
    return true;
  } catch { return false; }
}
