// إذن التنزيل: كل عنصر بيتنزّل لوحده لما المستخدم يختاره. مفيش أي طلب شبكة لعنصر مقفول.
import { t, getLang, num } from '../js/i18n.js';
import { getSettings, worldSettings } from '../js/store.js';
const KEY = 'kalima-offline-consent';
const SEL = 'kalima-offline-items';
let MAN = null;
export async function manifest() {
  if (!MAN) { try { const r = await fetch('data/offline-manifest.json', { cache: 'no-cache' }); MAN = r.ok ? await r.json() : { items: [] }; } catch { MAN = { items: [] }; } }
  return MAN;
}
// الواجهة نفسها مش اختيارية: من غير ملفاتها التطبيق مش بيفتح أوفلاين، فبتفضل دايمًا متختارة.
const norm = (s) => ({ ...s, shell: true });
export function selection() {
  try { const s = JSON.parse(localStorage.getItem(SEL) || 'null'); if (s && typeof s === 'object') return norm(s); } catch { /* ignore */ }
  try {
    const c = localStorage.getItem(KEY);
    if (c === 'yes') return norm({ shell: true, images: true, de: true, pack2000: true, bigpack: true, model: false });
    if (c === 'no') return norm({ shell: true, images: false, de: false, pack2000: false, bigpack: false, model: false });
  } catch { /* ignore */ }
  return null;
}
export function setSelection(sel) {
  try { localStorage.setItem(SEL, JSON.stringify(sel)); localStorage.setItem(KEY, Object.values(sel).some(Boolean) ? 'yes' : 'no'); } catch { /* ignore */ }
}
export function wasAsked() { return selection() !== null; }
const SEEN = 'kalima-offline-prompt-seen';
// الشاشة بتفتح مرة واحدة بس في عمر الجهاز، ومش في نص تمرين أو مكالمة.
export function promptSeen() { try { return localStorage.getItem(SEEN) === '1'; } catch { return true; } }
export function markPromptSeen() { try { localStorage.setItem(SEEN, '1'); } catch { /* ignore */ } }
const SESSION_PAGES = ['room', 'coach', 'quiz', 'practice', 'review', 'challenge', 'listen'];
export function shouldAutoPrompt() {
  if (wasAsked() || promptSeen()) return false;
  try { const h = String(location.hash || '').replace(/^#\/?/, '').split(/[/?]/)[0]; if (SESSION_PAGES.includes(h)) return false; } catch { /* ignore */ }
  return true;
}
export function wantsItem(id) { const s = selection(); return !!(s && s[id]); }
export function wantsOffline() { const s = selection(); return !!(s && Object.values(s).some(Boolean)); }
export const fmtBytes = (b) => {
  // الفاصلة العشرية العربية (٫) بتبان كأنها مش موجودة على الشاشات الصغيرة — «٢٫٥» بيتقري «٢٥».
  // بنستخدم نقطة واضحة مع الأرقام العربية عشان الرقم ما يتلخبطش.
  const ar = (n) => Number(n).toLocaleString(getLang() === 'de' ? 'de-DE' : getLang() === 'en' ? 'en-US' : getLang() === 'fr' ? 'fr-FR' : 'ar-EG').replace('٫', '.');
  if (!b) return ar(0);
  if (b >= 1048576) return ar(Math.round((b / 1048576) * 10) / 10) + ' ' + t('of.mb');
  return ar(Math.max(1, Math.round(b / 1024))) + ' ' + t('of.kb');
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
// محاولة تنزيل حقيقية اتجرّبت ولا لأ: «إعادة المحاولة» مش بتظهر غير لما محاولة تفشل فعلًا.
const attempts = new Map(); // id → { tried, ok, added, total }
export async function warmItem(item, onPct) {
  if (!item) return null;
  const isModel = item.kind === 'model' || item.id === 'onnx';
  const res = isModel ? await warmModel(onPct) : await swRequest({ type: 'WARM_ITEM', id: item.id, files: item.files }, 120000);
  try { attempts.set(item.id, { tried: true, ok: !!(res && (res.ok || typeof res.added === 'number')), added: res && res.added, total: res && res.total }); } catch { /* ignore */ }
  return res;
}
// الاستعلام عن الكاش قبل ما السيرفس وركر يخلص تركيب بيرجّع صفر، فالصف كان بيبان فاشل من أول لحظة.
async function swReady(timeoutMs = 12000) {
  try {
    const nav = navigator.serviceWorker; if (!nav) return true;
    if (nav.controller) return true;
    await Promise.race([nav.ready, new Promise((r) => setTimeout(r, timeoutMs))]);
    return !!nav.controller;
  } catch { return true; }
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
export async function buildPanel({ buttonLabel = t('of.dl_sel'), onDone = null } = {}) {
  const { h } = await import('../js/dom.js');
  const man = await manifest();
  // قايمة الحزم بتتبع عالم المستخدم: في عالم العربي (الإنجليزية اللي بيتعلمها) تظهر حزم الإنجليزي بس،
  // وفي عالم الألماني/الفرنسي تظهر حزم اللغة دي بس. حزم اللغات التانية ما تظهرش خالص عشان ماينزّلهاش بالغلط.
  let world = 'ar';
  try { world = worldSettings(await getSettings()).world; } catch { /* الافتراضي: عالم العربي */ }
  const worldLang = (world === 'de' || world === 'fr') ? world : 'en';
  const items = man.items.filter((it) => !it.lang || it.lang === worldLang);
  const langLabel = (it) => (it.lang ? t('of.lang_' + it.lang) + ' · ' : '');
  // الافتراضي: كل حاجة متعلمة إلا اللي متحدد صراحة إنه مش افتراضي (الموديل)
  // الافتراضي: الواجهة بس. أي حاجة تانية المستخدم بيختارها بنفسه، ومش بتتنزّل غير لما يختارها.
  const sel = selection() || Object.fromEntries(items.map((it) => [it.id, it.id === 'shell']));
  const box = h('div', {});
  const rows = new Map();
  const totalEl = h('p', { class: 'small', style: 'margin:.7rem 0 0;font-weight:600' }, '');
  // نتيجة طلب تثبيت التخزين: بنقولها زي ما هي، مش بنفترض إنها نجحت.
  const persistEl = h('p', { class: 'muted small', style: 'margin:.4rem 0 0' }, '');
  const paintPersist = async () => {
    try { const p = await navigator.storage?.persisted?.(); persistEl.textContent = p ? t('of.persist_yes') : t('of.persist_no'); } catch { persistEl.textContent = ''; }
  };
  paintPersist();
  const realBytes = new Map(); // الحجم الحقيقي اللي على الجهاز لكل عنصر (من الكاش)، والمانيفست تقدير للمش متنزّل
  // في المجموع: المقدّر من المانيفست لحد ما العنصر يخلص تحميل، وبعدها الحقيقي اللي على الجهاز
  const bytesOf = (it) => { const real = realBytes.get(it.id) || 0; return real >= it.bytes ? real : it.bytes; };
  const paintTotal = () => {
    const chosen = items.filter((it) => sel[it.id]);
    if (!chosen.length) { totalEl.textContent = t('of.none'); return; } // جملة كاملة بدل «المختار: ·»
    const bytes = chosen.reduce((n, it) => n + bytesOf(it), 0);
    totalEl.textContent = t('of.selected', { b: fmtBytes(bytes) });
  };
  for (const it of items) {
    const stateEl = h('span', { class: 'muted small', role: 'status', style: 'display:block;margin-top:2px' }, '');
    const fill = h('div', { style: 'height:100%;width:0%;background:#3b82f6;transition:width .2s' });
    const bar = h('div', { hidden: true, style: 'height:6px;border-radius:99px;background:rgba(127,127,127,.22);margin-top:5px;overflow:hidden' }, fill);
    // اسم الحزمة بلغة الواجهة من ملف الترجمة؛ ولو المفتاح لسه ما وصلش بنرجع لاسم المانيفست (عربي)
    // بدل ما نعرض مفتاح خام.
    const trName = t('of.pack_' + it.id);
    const nm = langLabel(it) + (trName && trName !== 'of.pack_' + it.id ? trName : ((getLang() === 'de' && it.nameDe) ? it.nameDe : (getLang() === 'fr' && it.nameFr) ? it.nameFr : it.name)); // اللغة في أول الاسم
    // ملفات التطبيق نفسه لازم تتنزّل عشان يفتح من غير نت، فمش بنسيب المستخدم يقفلها ويفتكر إنه قفل حاجة شغالة.
    const required = it.id === 'shell';
    const cb = h('input', { type: 'checkbox', 'aria-label': nm });
    cb.checked = required || !!sel[it.id];
    if (required) { cb.disabled = true; sel[it.id] = true; }
    const clearBtn = h('button', { class: 'btn small', type: 'button', hidden: true, onclick: async () => { await clearItem(it); await refresh(); } }, t('of.clear'));
    cb.addEventListener('change', () => { sel[it.id] = cb.checked; paintTotal(); });
    // تنزيل العنصر لوحده: بينزّل اللي ناقص بس (اللي موجود في الكاش مش بيتحمّل تاني)، من غير ما يستنى «طبّق».
    const dlBtn = h('button', { class: 'btn small', type: 'button', onclick: async () => {
      dlBtn.disabled = true; busy(true);
      try { await warmItem(it, (pct) => setProgress(pct, 100)); } catch { /* لو فشل الحالة هتقول */ }
      busy(false); dlBtn.disabled = false; await refresh();
    } }, t('of.dl_one'));
    const missText = h('span', { class: 'muted small grow' }, '');
    const missEl = h('div', { class: 'row gap wrap', hidden: true, style: 'margin-top:2px' }, missText);
    const baseName = (f) => String(f || '').split('/').pop();
    // الحالة الصادقة: عدد الملفات اللي فعلاً في الكاش، مش تقدير الحجم.
    const setState = (bytes, haveList) => {
      const total = it.files.length;
      const got = Array.isArray(haveList) ? haveList.length : 0;
      const isModel = it.kind === 'model' || it.id === 'onnx';
      const complete = isModel ? bytes >= it.bytes : got >= total;
      // الحجم بس: مفيش «ناقص كذا من كذا» ولا أسماء ملفات في وش المستخدم.
      if (complete) stateEl.textContent = t('of.dled', { b: fmtBytes(bytes) });
      else stateEl.textContent = '';
      // أسماء الملفات الداخلية مش بتتعرض للمستخدم — العدد بس، ومعاه زرار «إعادة المحاولة».
      const haveSet = new Set((Array.isArray(haveList) ? haveList : []).map(baseName));
      const missing = (it.files || []).filter((f) => !haveSet.has(baseName(f))).map(baseName);
      const showMiss = false; // أسماء الملفات الداخلية مش بتتعرض للمستخدم
      missEl.hidden = !showMiss;
      if (showMiss) missText.textContent = t('of.missing_which', { f: missing.join('، ') });
      clearBtn.hidden = !(bytes || got);
      // «تنزيل» بيبان بس لما العنصر ناقص: كامل = مفيش زرار، وناقص = «نزّل الناقص».
      dlBtn.hidden = complete;
      // «إعادة المحاولة» بس لما محاولة حقيقية تفشل، ومعاها سبب الفشل بدل الزرار لوحده.
      const at = attempts.get(it.id);
      const failed = !complete && at && at.tried && !at.ok;
      dlBtn.textContent = failed ? t('of.retry') : t('of.dl_one');
      if (failed) {
        const left = Math.max(0, (at.total || total) - (at.added || 0));
        stateEl.textContent = t('of.fail_what', { n: num(left), t: num(at.total || total) });
      }
    };
    const refresh = async () => {
      if (!(await swReady())) {
        // السيرفس وركر لسه بيركّب: منعرضش فشل ولا زرار، بنقول بنجهّز وبنعيد المحاولة لوحدنا.
        stateEl.textContent = t('of.preparing'); dlBtn.hidden = true; missEl.hidden = true;
        if ((refresh.tries = (refresh.tries || 0) + 1) <= 12) setTimeout(refresh, 1500);
        return;
      }
      refresh.tries = 0;
      const have = await itemHave(it);
      let bytes = 0;
      if (have && Array.isArray(have.have)) for (const u of have.have) bytes += (it.sizes && it.sizes[u]) || 0;
      if (have && typeof have.bytes === 'number') bytes = have.bytes; // الحقيقي من الكاش
      realBytes.set(it.id, bytes);
      setState(bytes, have && have.have);
      paintTotal();
    };
    let active = false; // رسالة تقدّم متأخرة مايصحّ تتكتب فوق الحالة النهائية
    const setProgress = (done, total) => {
      if (!active) return;
      const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
      bar.hidden = false; fill.style.width = pct + '%';
      stateEl.textContent = t('of.dling_pct', { p: pct });
    };
    const busy = (on) => { active = !!on; if (on) { bar.hidden = false; fill.style.width = '0%'; stateEl.textContent = t('of.dling'); } else { bar.hidden = true; fill.style.width = '0%'; } };
    box.append(h('div', { 'data-item': it.id, style: 'margin-top:.7rem' },
      h('div', { class: 'row gap', style: 'align-items:center' },
        h('label', { class: 'row gap', style: 'align-items:center;min-width:0;flex:1 1 auto' }, cb,
          h('span', { class: 'grow' }, h('strong', { style: 'display:block' }, nm),
            h('span', { class: 'muted small', style: 'display:block;margin-top:1px' }, fmtBytes(it.bytes) + (required ? ' · ' + t('of.required') : '')))),
        dlBtn, clearBtn),
      bar, stateEl, missEl));
    rows.set(it.id, { refresh, setProgress, busy });
    refresh();
  }
  paintTotal();
  const onMsg = (e) => { const d = e.data || {}; if (d.type !== 'ITEM_PROGRESS') return; const r = rows.get(d.id); if (r) r.setProgress(d.done, d.total); };
  try { navigator.serviceWorker?.addEventListener('message', onMsg); } catch { /* ignore */ }
  const btn = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
    btn.disabled = true; const old = btn.textContent; btn.textContent = t('of.dling_btn');
    setSelection(sel);
    for (const it of items) {
      const r = rows.get(it.id);
      if (sel[it.id]) { r.busy(true); await warmItem(it, (pct) => r.setProgress(pct, 100)); r.busy(false); await r.refresh(); }
      else { await r.refresh(); }
    }
    try { await navigator.storage?.persist?.(); } catch { /* ignore */ }
    paintPersist();
    btn.textContent = old; btn.disabled = false;
    paintTotal();
    if (onDone) onDone(sel);
  } }, buttonLabel);
  box.append(totalEl, h('div', { class: 'row gap wrap', style: 'margin-top:.7rem' }, btn), persistEl);
  box.__selection = () => sel;
  box.__refresh = async () => { for (const r of rows.values()) await r.refresh(); };
  return box;
}
// سؤال واحد بس أول مرة. الافتراضي: الواجهة بس.
export async function askOnce() {
  if (wasAsked()) return wantsOffline();
  markPromptSeen();
  const [{ openModal }, { h }] = await Promise.all([import('../components/modal.js'), import('../js/dom.js')]);
  const panel = await buildPanel({ buttonLabel: t('of.dl_sel') });
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (done) return; done = true; resolve(v); m.close(); };
    const body = h('div', {}, h('p', {}, t('of.pick_lead')), panel,
      h('p', { class: 'muted small' }, t('of.pick_note')));
    const m = openModal({ title: t('of.pick_title'), body, onClose: () => { if (!done) { done = true; resolve(false); } },
      actions: [h('button', { class: 'btn', onclick: () => { setSelection(Object.fromEntries(Object.keys(panel.__selection()).map((k) => [k, k === 'shell']))); finish(false); } }, t('of.no')),
        h('button', { class: 'btn primary', onclick: () => { const sel = panel.__selection(); setSelection(sel); for (const it of Object.keys(sel)) if (sel[it]) warmItemById(it); finish(Object.values(sel).some(Boolean)); } }, t('of.dl'))] });
  });
}
async function warmItemById(id) { const man = await manifest(); const it = man.items.find((x) => x.id === id); if (it) warmItem(it); }
