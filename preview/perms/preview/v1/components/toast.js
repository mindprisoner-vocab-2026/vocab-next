import { h } from '../js/dom.js';
export function toast(msg, kind = 'info', ms = 3500) {
  let host = document.getElementById('toasts');
  const t = h('div', { class: 'toast ' + kind, role: kind === 'error' ? 'alert' : 'status' }, msg);
  host.append(t); setTimeout(() => t.remove(), ms);
}
