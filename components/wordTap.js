// Long-press an English word in chat or on the ask board: a small popup offers
// حفظ (save to a list), نطق (hear it), ترجمة (translate it to Arabic inline).
import { h } from '../js/dom.js';
import { t as tr } from '../js/i18n.js';
import { openAddToList } from './addToList.js';
import { speak } from '../services/speechService.js';
import { translateToArabic } from '../services/translationService.js';
import { toast } from './toast.js';

let openPop = null;
function closePop() { openPop?.remove(); openPop = null; document.removeEventListener('pointerdown', onDocDown, true); }
function onDocDown(e) { if (openPop && !openPop.contains(e.target)) closePop(); }

// The Latin word under a viewport point, using the caret position.
function wordAt(x, y) {
  let node = null, offset = 0;
  if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); if (r) { node = r.startContainer; offset = r.startOffset; } }
  else if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); if (p) { node = p.offsetNode; offset = p.offset; } }
  if (!node || node.nodeType !== Node.TEXT_NODE) return '';
  const t = node.textContent || '';
  let s = offset, e = offset;
  while (s > 0 && /[A-Za-z']/.test(t[s - 1])) s--;
  while (e < t.length && /[A-Za-z']/.test(t[e])) e++;
  const w = t.slice(s, e).replace(/^'+|'+$/g, '');
  return /^[A-Za-z][A-Za-z'-]*$/.test(w) ? w : '';
}

function showPop(word, x, y) {
  closePop();
  const out = h('div', { class: 'wt-tr muted small', hidden: true });
  const pop = h('div', { class: 'word-tap-pop', role: 'menu', dir: 'rtl' },
    h('div', { class: 'wt-word', dir: 'ltr' }, word),
    h('div', { class: 'row gap' },
      h('button', { class: 'btn small', role: 'menuitem', onclick: () => { closePop(); openAddToList([word]); } }, tr('common.save')),
      h('button', { class: 'btn small', role: 'menuitem', onclick: () => { if (!speak(word)) toast(tr('wt.no_speech'), 'error'); } }, tr('wt.speak')),
      h('button', { class: 'btn small', role: 'menuitem', onclick: async (e) => {
        const b = e.currentTarget; b.disabled = true; b.textContent = '…';
        try { const a = await translateToArabic(word); if (a) { out.textContent = a; out.hidden = false; } else toast(tr('wt.no_translation'), 'warn'); }
        catch { toast(tr('wt.translate_error'), 'error'); }
        b.disabled = false; b.textContent = tr('wt.translate');
      } }, tr('wt.translate'))),
    out);
  document.body.append(pop); openPop = pop;
  const pw = pop.offsetWidth, ph = pop.offsetHeight;
  pop.style.left = Math.max(8, Math.min(x - pw / 2, window.innerWidth - pw - 8)) + 'px';
  pop.style.top = Math.max(8, y - ph - 12) + 'px';
  document.addEventListener('pointerdown', onDocDown, true);
}

// Attach long-press word tools to an element holding chat/ask text.
export function attachWordTools(el) {
  let timer = 0, sx = 0, sy = 0, fired = false;
  const start = (x, y) => { sx = x; sy = y; fired = false; clearTimeout(timer); timer = setTimeout(() => { const w = wordAt(sx, sy); if (w) { fired = true; showPop(w, sx, sy); } }, 500); };
  const cancel = () => clearTimeout(timer);
  el.addEventListener('touchstart', (e) => { const t = e.touches[0]; start(t.clientX, t.clientY); }, { passive: true });
  el.addEventListener('touchmove', cancel, { passive: true });
  el.addEventListener('touchend', cancel, { passive: true });
  el.addEventListener('mousedown', (e) => { if (e.button === 0) start(e.clientX, e.clientY); });
  el.addEventListener('mousemove', (e) => { if (timer && (Math.abs(e.clientX - sx) > 8 || Math.abs(e.clientY - sy) > 8)) cancel(); });
  el.addEventListener('mouseup', cancel);
  el.addEventListener('contextmenu', (e) => {
    const w = wordAt(e.clientX, e.clientY);
    if (w || fired) { e.preventDefault(); if (w) showPop(w, e.clientX, e.clientY); }
  });
  el.addEventListener('click', (e) => { if (fired) { e.preventDefault(); e.stopPropagation(); fired = false; } }, true);
  return el;
}
