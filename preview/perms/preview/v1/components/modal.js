import { icon } from './icons.js';
import { h, append } from '../js/dom.js';
// openModal({title, body: Node, actions: [Node]}) -> {close}. Esc closes, focus is trapped to the dialog.
export function openModal({ title, body, actions = [], onClose }) {
  const prev = document.activeElement;
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); prev?.focus?.(); onClose?.(); };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') { const f = [...dialog.querySelectorAll('button,input,select,textarea,a[href]')].filter((x) => !x.disabled); if (!f.length) return;
      const first = f[0], last = f[f.length - 1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } }
  };
  const closeBtn = h('button', { class: 'icon-btn', 'aria-label': 'Close dialog', onclick: close }, icon('x'));
  const dialog = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('div', { class: 'modal-head' }, h('h2', {}, title), closeBtn), h('div', { class: 'modal-body' }, body), actions.length ? h('div', { class: 'modal-actions' }, actions) : null);
  const overlay = h('div', { class: 'overlay', onclick: (e) => { if (e.target === overlay) close(); } }, dialog);
  document.body.append(overlay); document.addEventListener('keydown', onKey);
  (dialog.querySelector('input,textarea,button.primary') || closeBtn).focus();
  return { close, dialog };
}
export function confirmDialog(title, message, confirmLabel = 'Confirm', danger = false) {
  return new Promise((resolve) => {
    let done = false; const finish = (v) => { if (!done) { done = true; resolve(v); m.close(); } };
    const m = openModal({ title, body: h('p', {}, message), onClose: () => { if (!done) { done = true; resolve(false); } },
      actions: [h('button', { class: 'btn', onclick: () => finish(false) }, 'Cancel'), h('button', { class: 'btn primary ' + (danger ? 'danger' : ''), onclick: () => finish(true) }, confirmLabel)] });
  });
}
export function promptDialog(title, label, initial = '') {
  return new Promise((resolve) => {
    let done = false; const input = h('input', { type: 'text', class: 'input', value: initial, 'aria-label': label, placeholder: label });
    const finish = (v) => { if (!done) { done = true; resolve(v); m.close(); } };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') finish(input.value.trim() || null); });
    const m = openModal({ title, body: input, onClose: () => { if (!done) { done = true; resolve(null); } },
      actions: [h('button', { class: 'btn', onclick: () => finish(null) }, 'Cancel'), h('button', { class: 'btn primary', onclick: () => finish(input.value.trim() || null) }, 'Save')] });
  });
}
