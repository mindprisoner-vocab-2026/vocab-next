// راحة العين: تعتيم، فلتر دافي (تقليل الضوء الأزرق)، وضع ورق بملمس خفيف، تباعد الأسطر، وحجم الخط.
// التعتيم والدفء بيتطبّقوا على ألوان الخلفية (متغيرات CSS) جوه applyTheme/applyDocTheme، والنص والنص الخافت بيتعدّلوا بعدها لحد ما التباين يفضل 4.8 على الأقل.
// مفيش طبقة تغطي الشاشة للتعتيم والدفء. اللي فوق الشاشة بس قطعة ملمس الورق: عنصر ثابت pointer-events:none بصورة SVG صغيرة متكررة، من غير blend-mode ولا filter.
import { h } from '../js/dom.js';
import { icon } from './icons.js';
import { openModal } from './modal.js';
import { t, num } from '../js/i18n.js';
import { getSettings, saveSettings } from '../js/store.js';

export const EYE_DEFAULT = { dim: 0, warm: 0, paper: false, lh: 'normal', tx: 0 };
const NOISE = "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .42  0 0 0 0 .33  0 0 0 0 .2  0 0 0 .32 0'/></filter><rect width='100%' height='100%' filter='url(%23n)' opacity='.5'/></svg>\")";
const LH = { normal: 1, relaxed: 1.15, loose: 1.3 };
const clamp = (v) => Math.max(0, Math.min(100, +v || 0)) / 100;
export const MAX_DIM = 0.3, MAX_WARM = 0.3; // أقصى مزج مع الأسود / مع لون الكهرمان عند قوة 100%
// بياخد ألوان الشاشة (bg/surf/border/text) ويرجّع نسخة معتّمة/دافية/ورقية. النص بيتأكد إن تباينه مع الخلفيات فوق 7 (للأساسي).
export function eyeTint(c, s, dark, mixHex, contrast) {
  const e = { ...EYE_DEFAULT, ...(s?.eye || {}) }; const d = clamp(e.dim) * MAX_DIM, w = clamp(e.warm) * MAX_WARM;
  const tx = Math.max(-100, Math.min(100, +e.tx || 0)) / 100;
  if (!d && !w && !e.paper && !tx) return c;
  const f = (x, k) => { // k: 1 للخلفية، أخف للحدود
    let y = x;
    if (e.paper) y = mixHex(y, dark ? '#2b241a' : '#ecdfbf', (dark ? 0.3 : 0.5) * k);
    if (w) y = mixHex(y, dark ? '#2a1a08' : '#ffc77a', w * k);
    if (d) y = mixHex(y, '#000000', d * k);
    return y;
  };
  const out = { ...c, bg: f(c.bg, 1), surf: f(c.surf, 1), border: f(c.border, 0.8) };
  let text = c.text; if (d && dark) text = mixHex(text, '#000000', d * 0.6); if (w) text = mixHex(text, dark ? '#ffd9a0' : '#2a1a08', w * 0.35);
  for (let k = 0; k < 12 && (contrast(text, out.bg) < 7 || contrast(text, out.surf) < 7); k++) text = mixHex(text, dark ? '#ffffff' : '#000000', 0.15);
  if (tx) { // سطوع الحروف: سالب = أهدى (ناحية الخلفية)، موجب = أسطع (أبيض على الغامق، أسود على الفاتح). الحد الأدنى للتباين ٧ ثابت.
    const ok = (x) => contrast(x, out.bg) >= 7 && contrast(x, out.surf) >= 7;
    const goal = tx < 0 ? out.bg : (dark ? '#ffffff' : '#000000'); let k = Math.abs(tx) * (tx < 0 ? 0.55 : 1);
    let y = mixHex(text, goal, k); for (let i = 0; i < 14 && !ok(y); i++) { k *= 0.75; y = mixHex(text, goal, k); }
    if (ok(y)) text = y;
  }
  out.text = text; return out;
}
export function applyEye(s) {
  const e = { ...EYE_DEFAULT, ...(s?.eye || {}) };
  let veil = document.getElementById('eye-veil');
  if (!veil) { veil = document.createElement('div'); veil.id = 'eye-veil'; veil.setAttribute('aria-hidden', 'true'); document.body.append(veil); }
  veil.style.backgroundImage = e.paper ? NOISE : ''; veil.style.backgroundSize = '160px 160px'; veil.hidden = !e.paper;
  document.documentElement.style.setProperty('--lh', String(LH[e.lh] || 1));
  document.documentElement.dataset.paper = e.paper ? '1' : '';
}
const reapply = () => { try { window.__reapplyTheme?.(); } catch { /* ignore */ } };
export async function buildEyePanel() {
  const s = await getSettings(); let e = { ...EYE_DEFAULT, ...(s.eye || {}) }; let fs = +s.fs || 100;
  const live = async () => { const cur = await getSettings(); cur.eye = e; reapply(); }; // معاينة فورية من غير كتابة على القرص
  const save = async (patch) => { e = { ...e, ...patch }; await saveSettings({ eye: e }); reapply(); };
  const slider = (key, label, desc) => {
    const val = h('b', {}, num(e[key]) + '%'); const inp = h('input', { type: 'range', min: 0, max: 100, step: 5, value: e[key], class: 'ap-range', 'aria-label': label });
    inp.addEventListener('input', () => { val.textContent = num(inp.value) + '%'; e = { ...e, [key]: +inp.value }; live(); });
    inp.addEventListener('change', () => save({ [key]: +inp.value }));
    return h('div', { class: 'ec-row' }, h('div', { class: 'row between' }, h('strong', {}, label), val), h('span', { class: 'muted small' }, desc), inp);
  };
  const txSlider = () => {
    const fmt = (v) => (v > 0 ? '+' : v < 0 ? '\u2212' : '') + num(Math.abs(v)) + '%';
    const val = h('b', {}, fmt(+e.tx || 0)); const inp = h('input', { type: 'range', min: -100, max: 100, step: 5, value: +e.tx || 0, class: 'ap-range', 'aria-label': t('eye.tx') });
    inp.addEventListener('input', () => { val.textContent = fmt(+inp.value); e = { ...e, tx: +inp.value }; live(); });
    inp.addEventListener('change', () => save({ tx: +inp.value }));
    return h('div', { class: 'ec-row' }, h('div', { class: 'row between' }, h('strong', {}, t('eye.tx')), val), h('span', { class: 'muted small' }, t('eye.tx_d')), inp);
  };
  const paper = h('input', { type: 'checkbox', checked: e.paper, id: 'ec-paper' }); paper.addEventListener('change', () => save({ paper: paper.checked }));
  const lhRow = h('div', { class: 'tb-seg ec-seg', role: 'group', 'aria-label': t('eye.lh') });
  const drawLh = () => lhRow.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === e.lh)));
  for (const v of Object.keys(LH)) lhRow.append(h('button', { type: 'button', 'data-v': v, onclick: async () => { await save({ lh: v }); drawLh(); } }, t('eye.lh_' + v)));
  drawLh();
  const fsVal = h('b', {}, num(fs) + '%'); const fsIn = h('input', { type: 'range', min: 85, max: 140, step: 5, value: fs, class: 'ap-range', 'aria-label': t('eye.size') });
  fsIn.addEventListener('input', () => { fs = +fsIn.value; fsVal.textContent = num(fs) + '%'; document.documentElement.style.fontSize = (16 * fs / 100) + 'px'; });
  fsIn.addEventListener('change', () => saveSettings({ fs }));
  const box = h('div', { class: 'ec-panel' },
    slider('dim', t('eye.dim'), t('eye.dim_d')), slider('warm', t('eye.warm'), t('eye.warm_d')),
    h('label', { class: 'ec-row ec-check', for: 'ec-paper' }, paper, h('span', {}, h('strong', {}, t('eye.paper')), h('br'), h('span', { class: 'muted small' }, t('eye.paper_d')))),
    txSlider(),
    h('div', { class: 'ec-row' }, h('strong', {}, t('eye.lh')), lhRow),
    h('div', { class: 'ec-row' }, h('div', { class: 'row between' }, h('strong', {}, t('eye.size')), fsVal), fsIn),
    h('p', { class: 'muted small' }, t('eye.note')));
  const reset = h('button', { type: 'button', class: 'btn', onclick: async () => {
    e = { ...EYE_DEFAULT }; fs = 100; document.documentElement.style.fontSize = '16px'; await saveSettings({ eye: e, fs: 100 }); reapply();
    const fresh = await buildEyePanel(); box.replaceWith(fresh);
  } }, t('eye.reset'));
  box.append(h('div', { class: 'row gap wrap' }, reset));
  return box;
}

export async function openEyeComfort() {
  const panel = await buildEyePanel();
  const m = openModal({ title: t('eye.title'), body: h('div', {}, h('p', { class: 'muted small' }, t('eye.lead')), panel), actions: [h('button', { class: 'btn primary', type: 'button', onclick: () => m.close() }, t('common.done'))] });
}
export function mountEyeButton() {
  const bar = document.querySelector('.topbar'); if (!bar || document.getElementById('eye-btn')) return;
  const btn = h('button', { id: 'eye-btn', type: 'button', class: 'icon-btn', 'aria-label': t('eye.btn'), 'aria-haspopup': 'dialog', onclick: () => openEyeComfort() }, icon('sun'));
  const th = document.getElementById('theme-btn'); if (th) th.after(btn); else bar.prepend(btn);
  // الزرار بيتبني وقت الإقلاع: لو مفتاحه لسه ما وصلش بنعيد تسميته لما قاموس الترجمة الكامل يوصل.
  document.addEventListener('i18n:full', () => { try { btn.setAttribute('aria-label', t('eye.btn')); } catch { /* ignore */ } });
}
export const eyeButton = (cls = 'btn') => h('button', { type: 'button', class: cls, onclick: () => openEyeComfort() }, [icon('sun'), t('eye.btn')]);
