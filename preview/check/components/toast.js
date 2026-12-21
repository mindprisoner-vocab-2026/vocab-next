import { h } from '../js/dom.js';
// نفس الرسالة بتتجدّد في مكانها بدل ما تتراكم: دوس ٣ مرات = توست واحد، مش ٣ فوق بعض.
const live = new Map();
export function toast(msg, kind = 'info', ms = 3500, action = null) {
  let host = document.getElementById('toasts');
  const key = kind + '|' + String(msg) + '|' + (action ? action.label : '');
  const old = live.get(key);
  if (old && old.el.isConnected) {
    clearTimeout(old.timer);
    host.append(old.el); // يرجع فوق، آخر توست هو اللي بيتشاف
    old.timer = setTimeout(() => { old.el.remove(); live.delete(key); }, ms);
    return;
  }
  const t = h('div', { class: 'toast ' + kind, role: kind === 'error' ? 'alert' : 'status' }, msg);
  if (action) t.append(h('button', { class: 'toast-act', type: 'button', onclick: () => { t.remove(); live.delete(key); action.onClick(); } }, action.label));
  host.append(t);
  live.set(key, { el: t, timer: setTimeout(() => { t.remove(); live.delete(key); }, ms) });
}
