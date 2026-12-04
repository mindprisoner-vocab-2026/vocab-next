import { h } from '../js/dom.js';
export function toast(msg, kind = 'info', ms = 3500, action = null) {
  let host = document.getElementById('toasts');
  const t = h('div', { class: 'toast ' + kind, role: kind === 'error' ? 'alert' : 'status' }, msg);
  if (action) t.append(h('button', { class: 'toast-act', type: 'button', onclick: () => { t.remove(); action.onClick(); } }, action.label));
  host.append(t); setTimeout(() => t.remove(), ms);
}
