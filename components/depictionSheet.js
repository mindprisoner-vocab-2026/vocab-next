// شيت التصورات: عنصر ← ليستة تصورات (كروت) ← محاكاة حقيقية. البنية عامة لأي عنصر في DEPICTIONS.
import { h } from '../js/dom.js';
import { uiLang } from '../js/i18n.js';
import { DEPICTIONS, depTitle, depName, depDesc } from './depictions.js';

const L = (ar, en) => (uiLang() === 'ar' ? ar : en);
let sheet = null, simStop = null, onEsc = null;

const close = () => {
  stopPreviews();
  if (simStop) { try { simStop(); } catch { /* ignore */ } simStop = null; }
  if (sheet) { sheet.remove(); sheet = null; }
  if (onEsc) { document.removeEventListener('keydown', onEsc); onEsc = null; }
  document.body.classList.remove('dep-open');
};

async function getDefault(shapeId) {
  try { const v = await import('../js/store.js').then((m) => m.kvGet('atomDepict')); return (v && v[shapeId]) || ''; } catch { return ''; }
}
async function setDefault(shapeId, id) {
  try { const m = await import('../js/store.js'); const v = (await m.kvGet('atomDepict')) || {}; v[shapeId] = id; await m.kvSet('atomDepict', v); } catch { /* ignore */ }
}

let previews = [];
function stopPreviews() { for (const s of previews) { try { s.stop(); } catch { /* ignore */ } } previews = []; }

// معاينة حقيقية: بنشغّل المحاكاة نفسها في كانفس صغير ثانية واحدة وبنوقفها على أول لقطة
async function runPreviews(shapeId, canvases) {
  stopPreviews();
  const mod = await DEPICTIONS[shapeId].sim();
  for (let i = 0; i < canvases.length; i++) {
    if (!canvases[i].isConnected) return;
    try { previews.push(mod.mount(canvases[i], DEPICTIONS[shapeId].items[i].id, { mini: true })); } catch { /* ignore */ }
    await new Promise((r) => setTimeout(r, 260));
  }
  setTimeout(() => { stopPreviews(); }, 900);
}

function listView(body, shapeId, def) {
  const d = DEPICTIONS[shapeId]; if (!d) return;
  stopPreviews();
  const canvases = [];
  body.replaceChildren(...d.items.map((it) => {
    const isDef = def === it.id;
    const cv = h('canvas', { class: 'dep-tile-cv', width: '92', height: '92', 'aria-hidden': 'true' });
    canvases.push(cv);
    return h('button', { class: 'dep-card' + (isDef ? ' is-default' : ''), type: 'button', onclick: () => openSim(shapeId, it) },
      h('span', { class: 'dep-tile', style: `--c:${it.color}` }, cv),
      h('span', { class: 'dep-txt' }, h('span', { class: 'dep-name' }, depName(it)), h('span', { class: 'dep-desc' }, depDesc(it))),
      isDef ? h('span', { class: 'dep-badge' }, L('الافتراضي', 'Default')) : h('span', { class: 'dep-go', 'aria-hidden': 'true' }, '‹'));
  }));
  runPreviews(shapeId, canvases).catch(() => {});
}

async function openSim(shapeId, it) {
  if (!sheet) return;
  const body = sheet.querySelector('.dep-body');
  if (simStop) { try { simStop(); } catch { /* ignore */ } simStop = null; }
  const canvas = h('canvas', { class: 'dep-canvas', 'aria-label': depName(it) });
  const def = await getDefault(shapeId);
  const defBtn = h('button', { class: 'dep-btn ghost', type: 'button' }, def === it.id ? L('هو الافتراضي', 'This is the default') : L('خليه الافتراضي', 'Make it the default'));
  const back = h('button', { class: 'dep-btn', type: 'button', onclick: () => { if (simStop) { try { simStop(); } catch { /* ignore */ } simStop = null; } listView(body, shapeId, def); } }, L('رجوع للّيستة', 'Back to the list'));
  body.replaceChildren(
    canvas,
    h('div', { class: 'dep-sim-info' }, h('b', {}, depName(it)), h('p', {}, depDesc(it))),
    h('div', { class: 'dep-acts' }, back, defBtn));
  defBtn.addEventListener('click', async () => { await setDefault(shapeId, it.id); defBtn.textContent = L('هو الافتراضي', 'This is the default'); defBtn.classList.add('on'); });
  try {
    const mod = await DEPICTIONS[shapeId].sim();
    if (body.contains(canvas)) simStop = mod.mount(canvas, it.id);
  } catch { /* لو المحاكاة فشلت، الوصف بيفضل ظاهر */ }
}

export async function openDepictions(shapeId) {
  const d = DEPICTIONS[shapeId]; if (!d) return;
  close();
  const body = h('div', { class: 'dep-body' });
  sheet = h('div', { class: 'dep-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': depTitle(shapeId) },
    h('div', { class: 'dep-grip' }),
    h('div', { class: 'dep-head' }, h('h3', {}, depTitle(shapeId)), h('button', { class: 'dep-x', type: 'button', 'aria-label': L('إغلاق', 'Close'), onclick: () => close() }, '×')),
    body);
  document.body.append(sheet); document.body.classList.add('dep-open');
  ['pointerdown', 'pointerup', 'wheel'].forEach((n) => sheet.addEventListener(n, (e) => e.stopPropagation()));
  onEsc = (e) => { if (e.key === 'Escape') close(); }; document.addEventListener('keydown', onEsc);
  listView(body, shapeId, await getDefault(shapeId));
}

export const isDepictionsOpen = () => !!sheet;
export const closeDepictions = close;
