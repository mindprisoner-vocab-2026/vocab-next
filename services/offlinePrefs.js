// إذن التنزيل: كل عنصر بيتنزّل لوحده لما المستخدم يختاره. مفيش أي طلب شبكة لعنصر مقفول.
const KEY = 'kalima-offline-consent';
const SEL = 'kalima-offline-items';
let MAN = null;
export async function manifest() {
  if (!MAN) { try { const r = await fetch('data/offline-manifest.json', { cache: 'force-cache' }); MAN = r.ok ? await r.json() : { items: [] }; } catch { MAN = { items: [] }; } }
  return MAN;
}
export function selection() {
  try { const s = JSON.parse(localStorage.getItem(SEL) || 'null'); if (s && typeof s === 'object') return s; } catch { /* ignore */ }
  try {
    const c = localStorage.getItem(KEY);
    if (c === 'yes') return { shell: true, images: true, de: true, pack2000: true, bigpack: true, model: false };
    if (c === 'no') return { shell: false, images: false, de: false, pack2000: false, bigpack: false, model: false };
  } catch { /* ignore */ }
  return null;
}
export function setSelection(sel) {
  try { localStorage.setItem(SEL, JSON.stringify(sel)); localStorage.setItem(KEY, Object.values(sel).some(Boolean) ? 'yes' : 'no'); } catch { /* ignore */ }
}
export function wasAsked() { return selection() !== null; }
export function wantsItem(id) { const s = selection(); return !!(s && s[id]); }
export function wantsOffline() { const s = selection(); return !!(s && Object.values(s).some(Boolean)); }
export const fmtBytes = (b) => {
  const ar = (n) => Number(n).toLocaleString('ar-EG');
  if (!b) return '٠';
  if (b >= 1048576) return ar(Math.round((b / 1048576) * 10) / 10) + ' ميجا';
  return ar(Math.max(1, Math.round(b / 1024))) + ' كيلو';
};
function swRequest(msg, timeout = 5000) {
  return new Promise((resolve) => {
    try {
      const nav = navigator.serviceWorker; const w = nav && (nav.controller || nav.__w);
      if (!w) return resolve(null);
      const ch = new MessageChannel(); const t = setTimeout(() => resolve(null), timeout);
      ch.port1.onmessage = (e) => { clearTimeout(t); resolve(e.data || null); };
      w.postMessage({ ...msg, port: ch.port2 }, [ch.port2]);
    } catch { resolve(null); }
  });
}
// الموديل مش ملفات عندنا: بيتحمّل من سيرفر الموديل عن طريق الـworker، فبنشغّله مرة ونستنى «جاهز».
async function warmModel(onPct) {
  const { createGrammarCoach } = await import('./grammarCoach.js');
  const c = createGrammarCoach({ onProgress: (pct) => { try { onPct && onPct(pct); } catch { /* ignore */ } } });
  try { await c.ready; return { ok: true }; } catch (e) { return { ok: false, error: String(e && e.message) }; } finally { try { c.destroy(); } catch { /* ignore */ } }
}
async function modelHave() {
  try { const c = await caches.open('kalima-ai-1'); const ks = await c.keys(); return ks.length ? { have: ['model'], bytes: 322 * 1048576 } : { have: [], bytes: 0 }; } catch { return { have: [], bytes: 0 }; }
}
export async function warmItem(item, onPct) {
  if (!item) return null;
  if (item.kind === 'model' || item.id === 'onnx') return warmModel(onPct);
  return swRequest({ type: 'WARM_ITEM', id: item.id, files: item.files }, 120000);
}
export async function itemHave(item) { if (!item) return null; if (item.kind === 'model' || item.id === 'onnx') return modelHave(); return swRequest({ type: 'ITEM_HAVE', id: item.id, files: item.files }); }
export async function clearItem(item) { if (!item) return null; if (item.kind === 'model' || item.id === 'onnx') { try { await caches.delete('kalima-ai-1'); } catch { /* ignore */ } return { ok: true }; } return swRequest({ type: 'CLEAR_ITEM', id: item.id, files: item.files }); }
export async function clearOffline() {
  try {
    const ks = await caches.keys();
    await Promise.all(ks.filter((k) => k.startsWith('next-') || k.startsWith('kalima-img-') || k.startsWith('kalima-packs-')).map((k) => caches.delete(k)));
  } catch { /* ignore */ }
}
export async function usageMb() {
  try { const e = await navigator.storage?.estimate?.(); if (!e) return null; return Math.round(((e.usage || 0) / 1048576) * 10) / 10; } catch { return null; }
}
// نفس القايمة في أول سؤال وفي الإعدادات: كل عنصر سطر فيه الاسم والحجم الحقيقي والـcheckbox وحالته على الجهاز.
export async function buildPanel({ buttonLabel = 'نزّل المختار', onDone = null } = {}) {
  const { h } = await import('../js/dom.js');
  const man = await manifest();
  const sel = selection() || Object.fromEntries(man.items.map((it) => [it.id, !!it.def]));
  const box = h('div', {});
  const rows = new Map();
  const totalEl = h('p', { class: 'small', style: 'margin:.7rem 0 0;font-weight:600' }, '');
  const paintTotal = () => {
    const bytes = man.items.filter((it) => sel[it.id]).reduce((n, it) => n + it.bytes, 0);
    totalEl.textContent = 'المختار: ' + fmtBytes(bytes);
  };
  for (const it of man.items) {
    const stateEl = h('span', { class: 'muted small', role: 'status', style: 'display:block;margin-top:2px' }, '');
    const fill = h('div', { style: 'height:100%;width:0%;background:#3b82f6;transition:width .2s' });
    const bar = h('div', { hidden: true, style: 'height:6px;border-radius:99px;background:rgba(127,127,127,.22);margin-top:5px;overflow:hidden' }, fill);
    const cb = h('input', { type: 'checkbox', 'aria-label': it.name });
    cb.checked = !!sel[it.id];
    const clearBtn = h('button', { class: 'btn small', type: 'button', hidden: true, onclick: async () => { await clearItem(it); await refresh(); } }, 'امسح');
    cb.addEventListener('change', () => { sel[it.id] = cb.checked; paintTotal(); });
    const setState = (bytes) => {
      if (!bytes) stateEl.textContent = 'مش متنزّل';
      else if (bytes >= it.bytes || fmtBytes(bytes) === fmtBytes(it.bytes)) stateEl.textContent = 'اتنزّل: ' + fmtBytes(bytes);
      else stateEl.textContent = 'جزئي: ' + fmtBytes(bytes) + ' من ' + fmtBytes(it.bytes);
      clearBtn.hidden = !bytes;
    };
    const refresh = async () => {
      const have = await itemHave(it);
      let bytes = 0;
      if (have && Array.isArray(have.have)) for (const u of have.have) bytes += (it.sizes && it.sizes[u]) || 0;
      setState(bytes);
    };
    let active = false; // رسالة تقدّم متأخرة مايصحّ تتكتب فوق الحالة النهائية
    const setProgress = (done, total) => {
      if (!active) return;
      const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
      bar.hidden = false; fill.style.width = pct + '%';
      stateEl.textContent = 'جارٍ التنزيل… ' + pct + '٪';
    };
    const busy = (on) => { active = !!on; if (on) { bar.hidden = false; fill.style.width = '0%'; stateEl.textContent = 'جارٍ التنزيل…'; } else { bar.hidden = true; fill.style.width = '0%'; } };
    box.append(h('div', { style: 'margin-top:.7rem' },
      h('label', { class: 'row gap', style: 'align-items:center' }, cb, h('span', { class: 'grow' }, h('strong', {}, it.name), ' ', h('span', { class: 'muted small' }, fmtBytes(it.bytes))), clearBtn),
      bar, stateEl));
    rows.set(it.id, { refresh, setProgress, busy });
    refresh();
  }
  paintTotal();
  const onMsg = (e) => { const d = e.data || {}; if (d.type !== 'ITEM_PROGRESS') return; const r = rows.get(d.id); if (r) r.setProgress(d.done, d.total); };
  try { navigator.serviceWorker?.addEventListener('message', onMsg); } catch { /* ignore */ }
  const btn = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
    btn.disabled = true; const old = btn.textContent; btn.textContent = 'بننزّل…';
    setSelection(sel);
    for (const it of man.items) {
      const r = rows.get(it.id);
      if (sel[it.id]) { r.busy(true); await warmItem(it, (pct) => r.setProgress(pct, 100)); r.busy(false); await r.refresh(); }
      else { await r.refresh(); }
    }
    btn.textContent = old; btn.disabled = false;
    paintTotal();
    if (onDone) onDone(sel);
  } }, buttonLabel);
  box.append(totalEl, h('div', { class: 'row gap wrap', style: 'margin-top:.7rem' }, btn));
  box.__selection = () => sel;
  box.__refresh = async () => { for (const r of rows.values()) await r.refresh(); };
  return box;
}
// سؤال واحد بس أول مرة. الافتراضي: الواجهة بس.
export async function askOnce() {
  if (wasAsked()) return wantsOffline();
  const [{ openModal }, { h }] = await Promise.all([import('../components/modal.js'), import('../js/dom.js')]);
  const panel = await buildPanel({ buttonLabel: 'نزّل المختار' });
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (done) return; done = true; resolve(v); m.close(); };
    const body = h('div', {}, h('p', {}, 'عشان التطبيق يشتغل من غير نت، اختار اللي يتنزّل على جهازك:'), panel,
      h('p', { class: 'muted small' }, 'أي حاجة مش مختارة مش هتتنزّل، والتطبيق بيفضل شغال بالنت.'));
    const m = openModal({ title: 'تنزّل إيه أوفلاين؟', body, onClose: () => { if (!done) { done = true; resolve(false); } },
      actions: [h('button', { class: 'btn', onclick: () => { setSelection(Object.fromEntries(Object.keys(panel.__selection()).map((k) => [k, false]))); finish(false); } }, 'لأ'),
        h('button', { class: 'btn primary', onclick: () => { const sel = panel.__selection(); setSelection(sel); for (const it of Object.keys(sel)) if (sel[it]) warmItemById(it); finish(Object.values(sel).some(Boolean)); } }, 'نزّل')] });
  });
}
async function warmItemById(id) { const man = await manifest(); const it = man.items.find((x) => x.id === id); if (it) warmItem(it); }
