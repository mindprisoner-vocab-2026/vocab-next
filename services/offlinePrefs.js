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
export async function warmItem(item) { return item ? swRequest({ type: 'WARM_ITEM', id: item.id, files: item.files }, 120000) : null; }
export async function itemHave(item) { return item ? swRequest({ type: 'ITEM_HAVE', id: item.id, files: item.files }) : null; }
export async function clearItem(item) { return item ? swRequest({ type: 'CLEAR_ITEM', id: item.id, files: item.files }) : null; }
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
  const rows = [];
  const totalEl = h('p', { class: 'small', style: 'margin:.6rem 0 0;font-weight:600' }, '');
  const paintTotal = () => {
    const bytes = man.items.filter((it) => sel[it.id]).reduce((n, it) => n + it.bytes, 0);
    totalEl.textContent = 'المختار: ' + fmtBytes(bytes);
  };
  for (const it of man.items) {
    const stateEl = h('span', { class: 'muted small', style: 'display:block' }, '');
    const cb = h('input', { type: 'checkbox', 'aria-label': it.name });
    cb.checked = !!sel[it.id];
    const clearBtn = h('button', { class: 'btn small', type: 'button', hidden: true, onclick: async () => { await clearItem(it); await paint(); } }, 'امسح');
    cb.addEventListener('change', () => { sel[it.id] = cb.checked; paintTotal(); });
    const paint = async () => {
      const have = await itemHave(it);
      let bytes = 0;
      if (have && Array.isArray(have.have)) for (const u of have.have) bytes += (it.sizes && it.sizes[u]) || 0;
      stateEl.textContent = bytes ? 'اتنزّل على الجهاز: ' + fmtBytes(bytes) : 'مش متنزّل';
      clearBtn.hidden = !bytes;
    };
    const row = h('div', { style: 'margin-top:.7rem' },
      h('label', { class: 'row gap', style: 'align-items:center' }, cb, h('span', { class: 'grow' }, h('strong', {}, it.name), ' ', h('span', { class: 'muted small' }, fmtBytes(it.bytes))), clearBtn),
      stateEl);
    rows.push(row); box.append(row);
    paint();
  }
  paintTotal();
  const btn = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
    btn.disabled = true; const old = btn.textContent; btn.textContent = 'بننزّل…';
    setSelection(sel);
    for (const it of man.items) if (sel[it.id]) await warmItem(it);
    btn.textContent = old; btn.disabled = false;
    for (const it of man.items) { /* refresh states */ }
    onDone ? onDone(sel) : null;
  } }, buttonLabel);
  box.append(totalEl, h('div', { class: 'row gap wrap', style: 'margin-top:.7rem' }, btn));
  box.__selection = () => sel;
  box.__refresh = async () => { for (const r of rows) { /* states refresh on reopen */ } };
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
