// زرار عائم بيتسحب بالإصبع ويلزق على أقرب حرف، ويفتكر مكانه لكل عالم.
// الضغط عليه بيفتح شيت بأقسام التعلم. زيادة على الشريط السفلي، مش بديل عنه.
import { h } from '../js/dom.js';
import { t as tr } from '../js/i18n.js';
import { icon } from './icons.js';
import { getSettings, worldSettings } from '../js/store.js';
import { worldGlyph } from '../js/worldGlyphs.js';

const SIZE = 56, EDGE = 16, VGAP = 8, TAP = 8;
const CSS = `
.kf-btn{position:fixed;z-index:60;width:${SIZE}px;height:${SIZE}px;border-radius:50%;border:0;display:grid;place-items:center;
background:var(--primary,#7a5c2e);color:var(--on-primary,#fff);box-shadow:0 6px 18px rgba(0,0,0,.28);touch-action:none;cursor:grab;padding:0;
transition:left .18s ease,top .18s ease,transform .12s ease}
.kf-btn:active{transform:scale(.96)}
.kf-btn svg{width:${Math.round(SIZE * 0.6)}px;height:${Math.round(SIZE * 0.6)}px}
.kf-glyph{display:block;line-height:0}
body{padding-bottom:calc(84px + ${SIZE + 24}px)}
/* مساحة تحت كل صفحة عشان مفيش محتوى يعدي تحت الزرار العائم: ارتفاع الزرار + المسافة فوق شريط التنقل. */
body:not(.room-page) main{padding-bottom:calc(var(--fab-pad, ${SIZE + 180}px) + env(safe-area-inset-bottom))!important}
.kf-ov{position:fixed;inset:0;z-index:70;background:rgba(0,0,0,.45);opacity:0;transition:opacity .18s ease}
.kf-ov.on{opacity:1}
.kf-sheet{position:fixed;left:0;right:0;bottom:0;z-index:71;background:var(--surface,#fff);color:var(--text,#161b26);border-radius:18px 18px 0 0;
padding:6px 0 calc(10px + env(safe-area-inset-bottom));transform:translateY(100%);transition:transform .22s ease;max-height:80vh;overflow:auto;
box-shadow:0 -8px 24px rgba(0,0,0,.18)}
.kf-sheet.on{transform:none}
.kf-grab{width:44px;height:5px;border-radius:3px;background:currentColor;opacity:.25;margin:6px auto 0;touch-action:none}
.kf-h{font-size:1rem;font-weight:700;margin:4px 16px 4px}
.kf-item{display:flex;align-items:center;gap:10px;width:100%;min-height:48px;padding:0 16px;line-height:1.15;background:none;border:0;font:inherit;color:inherit;text-align:start;cursor:pointer}
.kf-item:active{background:rgba(0,0,0,.07)}
.kf-item svg{width:20px;height:20px;opacity:.85;flex:none}
.kf-item span{font-size:.98rem}
`;

const SECTIONS = [
  ['fm.letters', '#/letters', 'type'],
  ['fm.phonetics', '#/letters/sounds', 'volume'],
  ['fm.verbs', '#/grammar/verbs', 'play'],
  ['fm.pronouns', '#/grammar/pronouns', 'users'],
  ['fm.words', '#/dictionary', 'book'],
  ['fm.grammar', '#/grammar', 'note'],
];

export async function mountFloatMenu() {
  if (document.getElementById('kf-btn')) return;
  const style = document.createElement('style'); style.id = 'kf-css'; style.textContent = CSS; document.head.append(style);

  // حرف مزخرف لكل عالم: ß فراكترا · ç سكريبت · ض رقعة · th سيريف (SVG مسار، مفيش خط محمّل)
  const glyph = h('span', { class: 'kf-glyph', 'aria-hidden': 'true', style: 'width:34px;height:34px;display:block' });
  const btn = h('button', { id: 'kf-btn', class: 'kf-btn', type: 'button', 'aria-label': tr('fm.open'), 'aria-haspopup': 'dialog' }, glyph);
  document.body.append(btn);

  let world = 'ar'; let side = 'r'; let top = 0;
  const tabsH = () => (document.querySelector('.tabs') || { offsetHeight: 64 }).offsetHeight || 64;
  const maxTop = () => Math.max(VGAP, innerHeight - tabsH() - SIZE - VGAP);
  // الزرار العائم ما يقفش فوق منطقة إجابات التمرين ولا رسالة «صح!»: دي بتاخد دوسة الإجابة نفسها.
  // بنقيس مستطيل الخيارات، ولو الزرار هيتداخل معاه بننزّله في المساحة الفاضية تحته، ولو مفيش مكان بنخفيه لحد ما السؤال يخلص.
  // الخيارات ورسالة «صح!» وزرار «التالي» (وكمان زرار الإجابة في السؤال المفتوح) — أي حاجة منها بتاخد دوسة المستخدم.
  const AVOID = '.options, .feedback, .q-card .btn, #next-btn, [data-fab-avoid]';
  const avoidBand = (left) => {
    let top1 = Infinity, bottom = -Infinity;
    document.querySelectorAll(AVOID).forEach((e) => {
      const cs = getComputedStyle(e);
      if (cs.visibility === 'hidden' || cs.display === 'none') return;
      const r = e.getBoundingClientRect();
      if (r.height < 8 || r.width < 8) return;
      if (r.right <= left || r.left >= left + SIZE) return; // مش في نفس العمود، مش مشكلة
      top1 = Math.min(top1, r.top); bottom = Math.max(bottom, r.bottom);
    });
    return bottom > top1 ? { top: top1, bottom } : null;
  };
  const place = (animate) => {
    const left = side === 'l' ? EDGE : innerWidth - SIZE - EDGE;
    let want = Math.min(Math.max(top, VGAP), maxTop());
    let hide = false;
    const band = avoidBand(left);
    if (band && want < band.bottom && want + SIZE > band.top) {
      const below = Math.round(band.bottom + 8);
      if (below <= maxTop()) want = below; else hide = true; // مفيش مساحة حرّة: الزرار يختفي بدل ما يمنع الإجابة
    }
    btn.style.transition = animate ? '' : 'none';
    btn.style.left = left + 'px';
    btn.style.top = want + 'px';
    btn.style.opacity = hide ? '0' : '';
    btn.style.pointerEvents = hide ? 'none' : '';
    btn.tabIndex = hide ? -1 : 0;
    btn.setAttribute('aria-hidden', hide ? 'true' : 'false');
    // المساحة السفلية بتتحسب من مكان الزرار الفعلي: المسافة من تحت الشاشة لفوقه + ٨px، ومحدودة عشان ما تبقاش صفحة فاضية.
    try {
      const t = parseFloat(btn.style.top) || 0;
      const pad = Math.min(280, Math.max(160, Math.round(innerHeight - t + 8)));
      document.documentElement.style.setProperty('--fab-pad', pad + 'px');
    } catch { /* ignore */ }
    if (!animate) requestAnimationFrame(() => { btn.style.transition = ''; });
  };
  const key = () => 'kalima-float:' + world;
  const save = () => { try { localStorage.setItem(key(), JSON.stringify({ side, top })); } catch { /* ignore */ } };
  const saved = () => { try { return JSON.parse(localStorage.getItem(key()) || 'null'); } catch { return null; } };
  const restore = () => {
    const v = saved();
    if (v && (v.side === 'l' || v.side === 'r') && typeof v.top === 'number') { side = v.side; top = v.top; place(false); return; } // المكان المحفوظ للمستخدم بيغلب الافتراضي
    side = 'r'; top = Math.round(innerHeight - tabsH() - SIZE - 90); place(false); // الافتراضي: الركن تحت يمين، ~٩٠px فوق شريط التنقل
  };

  // سحب بالإصبع: الفرق بين السحب والضغط ٨px.
  let drag = null;
  btn.addEventListener('pointerdown', (e) => {
    try { btn.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    drag = { x0: e.clientX, y0: e.clientY, bx: side === 'l' ? EDGE : innerWidth - SIZE - EDGE, by: parseFloat(btn.style.top) || 0, moved: false };
    btn.style.transition = 'none';
  });
  btn.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (!drag.moved && (Math.abs(dx) > TAP || Math.abs(dy) > TAP)) drag.moved = true;
    if (!drag.moved) return;
    const x = Math.min(Math.max(drag.bx + dx, EDGE), innerWidth - SIZE - EDGE);
    const y = Math.min(Math.max(drag.by + dy, VGAP), maxTop());
    btn.style.left = x + 'px'; btn.style.top = y + 'px'; drag.x = x; drag.y = y;
  });
  const endDrag = (open) => {
    if (!drag) return; const d = drag; drag = null; btn.style.transition = '';
    if (!d.moved) { if (open) openSheet(); return; }
    const x = typeof d.x === 'number' ? d.x : d.bx;
    side = x + SIZE / 2 < innerWidth / 2 ? 'l' : 'r';
    top = typeof d.y === 'number' ? d.y : d.by;
    save(); place(true);
  };
  btn.addEventListener('pointerup', () => endDrag(true));
  btn.addEventListener('pointercancel', () => endDrag(false));

  // الشيت
  let ov = null, sheet = null;
  function closeSheet() {
    if (!ov) return;
    const o = ov, s = sheet; ov = null; sheet = null;
    o.classList.remove('on'); s.classList.remove('on');
    document.removeEventListener('keydown', onKey);
    setTimeout(() => { o.remove(); s.remove(); }, 240);
  }
  const onKey = (e) => { if (e.key === 'Escape') closeSheet(); };
  function openSheet() {
    if (ov) return;
    ov = h('div', { class: 'kf-ov', onclick: () => closeSheet() });
    const grab = h('div', { class: 'kf-grab', role: 'presentation' });
    const items = SECTIONS.map(([k, route, ic]) => h('button', {
      class: 'kf-item', type: 'button', onclick: () => { closeSheet(); location.hash = route; },
    }, icon(ic), h('span', {}, tr(k))));
    sheet = h('div', { class: 'kf-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('fm.title') },
      grab, h('div', { class: 'kf-h' }, tr('fm.title')), ...items);
    document.body.append(ov, sheet);
    requestAnimationFrame(() => { ov.classList.add('on'); sheet.classList.add('on'); });
    document.addEventListener('keydown', onKey);
    // سحب لتحت يقفل
    let sy = null;
    const onMove = (e) => { if (sy === null) return; const dy = Math.max(0, e.clientY - sy); sheet.style.transform = 'translateY(' + dy + 'px)'; if (dy > 90) { sheet.style.transform = ''; closeSheet(); } };
    const onUp = () => { sy = null; sheet && (sheet.style.transform = ''); sheet && sheet.removeEventListener('pointermove', onMove); };
    grab.addEventListener('pointerdown', (e) => { sy = e.clientY; try { grab.setPointerCapture(e.pointerId); } catch { /* ignore */ } });
    grab.addEventListener('pointermove', onMove);
    grab.addEventListener('pointerup', onUp);
    grab.addEventListener('pointercancel', onUp);
  }

  addEventListener('resize', () => place(false));
  // الزرار ثابت في الشاشة والخيارات بتتحرك مع السكرول: أي سكرول لازم يعيد الحساب،
  // وإلا زرار «التالي» اللي بيتظبط في الشاشة بعد الإجابة يقدر ييجي تحت الزرار من غير ما حد يحسب تاني.
  let scrollT = 0;
  addEventListener('scroll', () => {
    if (scrollT) return;
    scrollT = setTimeout(() => { scrollT = 0; if (!drag) { try { place(false); } catch { /* ignore */ } } }, 120);
  }, { passive: true });
  // أي تغيير في الصفحة (سؤال جديد، خيارات ظهرت، رسالة «صح!») بيعيد حساب المكان، فمفيش تداخل يفوت.
  window.__fabPlace = () => { try { place(false); } catch { /* ignore */ } };
  let moT = null;
  try {
    new MutationObserver(() => {
      if (moT || drag) return;
      moT = setTimeout(() => { moT = null; try { place(false); } catch { /* ignore */ } }, 150);
    }).observe(document.body, { childList: true, subtree: true });
  } catch { /* ignore */ }
  try { const s = await getSettings(); world = worldSettings(s).world; } catch { world = 'ar'; }
  restore();
  // الترجمة بتتحمّل بعد البوت، فاللابل بيتظبط أول ما القاموس يبقى جاهز.
  const setGlyph = () => { glyph.innerHTML = worldGlyph(world); };
  const relabel = () => { btn.setAttribute('aria-label', tr('fm.open')); btn.title = tr('fm.open'); setGlyph(); };
  // الزرار العائم بيختفي لما كارت الكلمة يبقى مفتوح: الكارت عنده أزراره وقافله،
  // والشريط الثابت كان بيقع بالظبط على صف «اسمع / قولها / لغة الكلمة».
  let hid = false, pend = false;
  const syncFab = () => {
    const open = !!document.querySelector('.wc-head');
    if (open === hid) return;
    hid = open;
    btn.style.display = open ? 'none' : '';
    if (open) closeSheet();
  };
  const queueFab = () => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; syncFab(); }); };
  try { new MutationObserver(queueFab).observe(document.body, { childList: true, subtree: true }); } catch { /* ignore */ }
  addEventListener('hashchange', queueFab);
  syncFab();

  relabel(); let n = 0; const iv = setInterval(() => { relabel(); if (++n >= 25 || btn.getAttribute('aria-label') !== 'fm.open') clearInterval(iv); }, 100);
}
