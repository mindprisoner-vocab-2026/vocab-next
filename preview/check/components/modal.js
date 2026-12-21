import { icon } from './icons.js';
import { h, append } from '../js/dom.js';
import { t as tr } from '../js/i18n.js';
// openModal({title, body: Node, actions: [Node]}) -> {close}. Esc closes, focus is trapped to the dialog.
export function openModal({ title, body, actions = [], onClose }) {
  const prev = document.activeElement;
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); prev?.focus?.(); onClose?.(); };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') { const f = [...dialog.querySelectorAll('button,input,select,textarea,a[href]')].filter((x) => !x.disabled); if (!f.length) return;
      const first = f[0], last = f[f.length - 1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } }
  };
  const closeBtn = h('button', { class: 'icon-btn', 'aria-label': tr('common.close'), onclick: close }, icon('x'));
  const dialog = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('div', { class: 'modal-head' }, h('h2', {}, title), closeBtn), h('div', { class: 'modal-body' }, body), actions.length ? h('div', { class: 'modal-actions' }, actions) : null);
  const overlay = h('div', { class: 'overlay', onclick: (e) => { if (e.target === overlay) close(); } }, dialog);
  document.body.append(overlay); document.addEventListener('keydown', onKey);
  (dialog.querySelector('input,textarea,button.primary') || closeBtn).focus();
  return { close, dialog };
}
export function confirmDialog(title, message, confirmLabel = tr('common.done'), danger = false) {
  return new Promise((resolve) => {
    let done = false; const finish = (v) => { if (!done) { done = true; resolve(v); m.close(); } };
    const m = openModal({ title, body: h('p', {}, message), onClose: () => { if (!done) { done = true; resolve(false); } },
      actions: [h('button', { class: 'btn', onclick: () => finish(false) }, tr('common.cancel')), h('button', { class: 'btn primary ' + (danger ? 'danger' : ''), onclick: () => finish(true) }, confirmLabel)] });
  });
}
export function promptDialog(title, label, initial = '') {
  return new Promise((resolve) => {
    let done = false; const input = h('input', { type: 'text', class: 'input', value: initial, 'aria-label': label, placeholder: label });
    const finish = (v) => { if (!done) { done = true; resolve(v); m.close(); } };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') finish(input.value.trim() || null); });
    const m = openModal({ title, body: input, onClose: () => { if (!done) { done = true; resolve(null); } },
      actions: [h('button', { class: 'btn', onclick: () => finish(null) }, tr('common.cancel')), h('button', { class: 'btn primary', onclick: () => finish(input.value.trim() || null) }, tr('common.save'))] });
  });
}

// اختيار سبب من قايمة جاهزة (أسهل من الكتابة على الموبايل). بيرجّع النص أو null.
export function choiceDialog(title, message, options, confirmLabel = tr('common.send')) {
  return new Promise((resolve) => {
    let done = false, picked = options[0]; const finish = (v) => { if (!done) { done = true; resolve(v); m.close(); } };
    const list = h('div', { class: 'choice-list', role: 'radiogroup' }, options.map((o, i) => { const b = h('button', { type: 'button', class: 'btn choice' + (i === 0 ? ' on' : ''), role: 'radio', 'aria-checked': String(i === 0), style: 'width:100%;text-align:start;margin-top:6px', onclick: () => { picked = o; [...list.children].forEach((c) => { c.classList.toggle('on', c === b); c.setAttribute('aria-checked', String(c === b)); }); } }, o); return b; }));
    const m = openModal({ title, body: h('div', {}, h('p', {}, message), list), onClose: () => { if (!done) { done = true; resolve(null); } },
      actions: [h('button', { class: 'btn', onclick: () => finish(null) }, tr('common.cancel')), h('button', { class: 'btn primary', onclick: () => finish(picked) }, confirmLabel)] });
  });
}
