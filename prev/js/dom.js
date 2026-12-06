// Tiny DOM helper: h('div', {class:'x', onclick: fn}, child1, 'text')
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'hidden') el[k] = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, children);
  return el;
}
export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
export function ar(text, props = {}) { return h('span', { dir: 'rtl', lang: 'ar', class: 'ar ' + (props.class || '') }, text); }
export function spinner(msg) {
  return h('div', { class: 'loading', role: 'status', 'aria-live': 'polite' }, h('span', { class: 'spin', 'aria-hidden': 'true' }), h('span', {}, msg));
}
export function notice(msg, kind = 'info') { return h('div', { class: 'notice ' + kind, role: kind === 'error' ? 'alert' : 'status' }, msg); }

// Make native .append() tolerant: skips null/false and flattens arrays (so conditional children are safe everywhere).
const nativeAppend = Element.prototype.append;
Element.prototype.append = function (...nodes) {
  nativeAppend.apply(this, nodes.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
};
