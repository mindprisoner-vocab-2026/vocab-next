// زرار عائم بيتسحب بالإصبع ويلزق على أقرب حرف، ويفتكر مكانه لكل عالم.
// الضغط عليه بيفتح شيت بأقسام التعلم. زيادة على الشريط السفلي، مش بديل عنه.
import { h } from '../js/dom.js';
import { t as tr } from '../js/i18n.js';
import { icon } from './icons.js';
import { getSettings, worldSettings } from '../js/store.js';
import { worldGlyph } from '../js/worldGlyphs.js';

const SIZE = 48, EDGE = 14, VGAP = 8, TAP = 8;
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
  // قاعدة عامة: الزرار العائم ما يقعدش فوق أي حاجة قابلة للدوس، من غير قايمة استثناءات.
  // بعد ما يستقر بناخد مستطيله ونجرّب elementFromPoint على الوسط والأركان الأربعة (جوّه الحدود ٦px)؛
  // لو أي نقطة رجّعت عنصر قابل للدوس (زرار/رابط/حقل/أي حاجة المؤشر عليها pointer) يبقى فيه تداخل:
  // بندوّر على أقرب مكان فاضي (تحت الأول وبعده فوق)، ولو مفيش مساحة فاضية بنخفيه.
  // الفحص بيتكرر مع أي سكرول أو تغيير في الصفحة، فأي شاشة جديدة بتتغطى من غير ما نعرف اسمها.
  const HIT = 'button, a[href], input, select, textarea, summary, label, [role="button"], [role="link"], [role="tab"], [role="switch"], [role="checkbox"], [onclick], [contenteditable="true"]';
  const STEP = 16, SCAN = 40, INSET = 6;
  const clickable = (el) => {
    let n = el, hops = 0;
    while (n && n !== document.body && hops < 6) {
      try {
        if (n.matches && n.matches(HIT)) return true;
        const cs = getComputedStyle(n);
        if (cs.cursor === 'pointer' && cs.pointerEvents !== 'none') return true;
      } catch { /* ignore */ }
      n = n.parentElement; hops++;
    }
    return false;
  };
  // فيه حاجة قابلة للدوس تحت الزرار في المكان ده؟ بنلغي دوسات الزرار نفسه وقت الفحص بس.
  const blocked = (left, at) => {
    const prev = btn.style.pointerEvents;
    btn.style.pointerEvents = 'none';
    let hit = null;
    try {
      const pts = [
        [left + SIZE / 2, at + SIZE / 2],
        [left + INSET, at + INSET], [left + SIZE - INSET, at + INSET], [left + INSET, at + SIZE - INSET], [left + SIZE - INSET, at + SIZE - INSET],
        // وبرّه الحدود ٣px كمان: عشان الزرار ما يبقاش لازق في حرف زرار تاني بجزء من المليمتر
        [left - 3, at - 3], [left + SIZE + 3, at - 3], [left - 3, at + SIZE + 3], [left + SIZE + 3, at + SIZE + 3],
      ];
      for (const [x, y] of pts) {
        const el = document.elementFromPoint(x, y);
        if (!el || btn.contains(el)) continue;
        if (clickable(el)) { hit = el; break; }
      }
    } catch { /* ignore */ }
    btn.style.pointerEvents = prev;
    return hit;
  };
  // النص مش قابل للدوس، فقاعدة الدوس لوحدها ما كانتش بتمنعه: كلمة السؤال في «مساعد كلمتك» كانت بتتقص
  // والزرار واقف عليها. هنا بنسأل: النقطة دي فوق سطر مكتوب؟ بنجيب العنصر اللي تحتها ونشوف مستطيلات
  // سطور النص بتاعه (مش صندوقه الفاضي). النتيجة بتتخزن لكل عنصر جوه المحاولة الواحدة.
  let textRects = new Map();
  const textHit = (x, y) => {
    const el = document.elementFromPoint(x, y);
    if (!el || btn.contains(el)) return false;
    let rects = textRects.get(el);
    if (!rects) {
      rects = [];
      try {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let n = 0;
        while (n < 80 && walker.nextNode()) {
          const t = walker.currentNode;
          if (!t.data || !/\S/.test(t.data)) continue;
          n++;
          const rg = document.createRange(); rg.selectNodeContents(t);
          for (const rc of rg.getClientRects()) rects.push(rc);
        }
      } catch { /* ignore */ }
      textRects.set(el, rects);
    }
    for (const rc of rects) { if (x >= rc.left - 2 && x <= rc.right + 2 && y >= rc.top - 2 && y <= rc.bottom + 2) return true; }
    return false;
  };
  // فيه كلام تحت الزرار في المكان ده؟
  const overText = (left, at) => {
    const pts = [];
    for (const fx of [0.15, 0.5, 0.85]) for (const fy of [0.15, 0.5, 0.85]) pts.push([left + SIZE * fx, at + SIZE * fy]);
    const prev = btn.style.pointerEvents; btn.style.pointerEvents = 'none';
    let hit = false;
    try { for (const [x, y] of pts) { if (textHit(x, y)) { hit = true; break; } } } catch { /* ignore */ }
    btn.style.pointerEvents = prev;
    return hit;
  };
  // strict: المكان لازم يبقى فاضي من الدوس ومن الكلام. غير كده: فاضي من الدوس بس (زي الأول).
  const okSpot = (left, at, strict) => !blocked(left, at) && (!strict || !overText(left, at));
  // الأولوية: ما يغطيش كلام. لو مفيش مكان فاضي من الاتنين (زي الجاليري: كروت قابلة للدوس
  // وكلام في كل حتة)، بنقبل نغطي حاجة قابلة للدوس بدل ما نغطي نص المستخدم بيقراه.
  const findTextFree = (left, want) => {
    for (let i = 1; i <= SCAN; i++) {
      const below = want + i * STEP;
      if (below <= maxTop() && !overText(left, below)) return below;
      const above = want - i * STEP;
      if (above >= VGAP && !overText(left, above)) return above;
    }
    return null;
  };
  const findSpot = (left, want, strict) => {
    if (okSpot(left, want, strict)) return want;
    for (let i = 1; i <= SCAN; i++) {
      const below = want + i * STEP;
      if (below <= maxTop() && okSpot(left, below, strict)) return below;
      const above = want - i * STEP;
      if (above >= VGAP && okSpot(left, above, strict)) return above;
    }
    return null; // مفيش مكان فاضي في الشاشة: الزرار يختفي بدل ما يمنع دوسة
  };
  // آخر مكان اتكتب على الزرار فعلاً. أي كتابة متكررة بنفس القيمة بتبدأ الـtransition من جديد = رعشة،
  // فبنكتب بس لما المكان يتغير بجد.
  let applied = { left: null, top: null, hide: null };
  let padV = null;
  const setSpot = (left, at, hide, animate) => {
    if (applied.left === left && applied.top === at && applied.hide === hide) return false;
    if (!animate) btn.style.transition = 'none';
    btn.style.left = left + 'px';
    btn.style.top = at + 'px';
    btn.style.opacity = hide ? '0' : '';
    btn.style.pointerEvents = hide ? 'none' : '';
    btn.tabIndex = hide ? -1 : 0;
    btn.setAttribute('aria-hidden', hide ? 'true' : 'false');
    applied = { left, top: at, hide };
    if (!animate) requestAnimationFrame(() => { btn.style.transition = ''; });
    return true;
  };
  // strict = الزرار مايقعدش على كلام كمان. بيتفعّل لما المكان يتحسب من الأول (فتح صفحة، تغيير في الصفحة،
  // سحب، مقاس الشاشة اتغيّر)، ومابيتفعّلش بعد السكرول: الحركة مع السكرول هي الرعشة اللي اتشالت قبل كده،
  // والمستخدم قال إن المشكلة على المحتوى الأساسي مش وهو بينزل.
  const place = (animate, strict) => {
    textRects = new Map();
    const left = side === 'l' ? EDGE : innerWidth - SIZE - EDGE;
    const want0 = Math.min(Math.max(top, VGAP), maxTop());
    // لو الزرار واقف في مكانه الحالي والمكان ده لسه فاضي: مايتحركش. الحركة مع السكرول هي الرعشة نفسها،
    // والزرار بيفضل ثابت لحد ما حاجة قابلة للدوس تيجي تحته وهو واقف.
    let at = null, hide = false;
    if (applied.left === left && applied.top !== null && !applied.hide && applied.top <= maxTop() && okSpot(left, applied.top, strict)) at = applied.top;
    if (at === null) {
      // بنبدأ البحث من أقرب نقطة لمكانه الحالي، وبعدها من مكانه الأساسي: أقل حركة ممكنة
      const from = applied.left === left && applied.top !== null ? applied.top : want0;
      let spot = findSpot(left, from, strict);
      if (spot === null && from !== want0) spot = findSpot(left, want0, strict);
      // مفيش مكان فاضي من الكلام خالص: نرجع لقاعدة الدوس لوحدها بدل ما نخفي الزرار
      if (spot === null && strict) {
        // مكان من غير كلام الأول (ولو فوقه كارت بيتدوس)، وبعدها قاعدة الدوس لوحدها
        spot = findTextFree(left, from);
        if (spot === null && from !== want0) spot = findTextFree(left, want0);
        if (spot === null) { spot = findSpot(left, from, false); if (spot === null && from !== want0) spot = findSpot(left, want0, false); }
      }
      hide = spot === null;
      at = hide ? want0 : spot;
    }
    setSpot(left, at, hide, animate);
    // المساحة السفلية بتتحسب من مكانه الأساسي (مش المؤقت): لو حسبناها من مكانه الحالي، أي حركة بتغيّر
    // طول الصفحة، وده بيرجّع سكرول وحركة تانية — حلقة بتفضل ترعش الزرار.
    try {
      const pad = Math.min(280, Math.max(160, Math.round(innerHeight - want0 + 8)));
      if (pad !== padV) { padV = pad; document.documentElement.style.setProperty('--fab-pad', pad + 'px'); }
    } catch { /* ignore */ }
  };
  const key = () => 'kalima-float:' + world;
  const save = () => { try { localStorage.setItem(key(), JSON.stringify({ side, top })); } catch { /* ignore */ } };
  const saved = () => { try { return JSON.parse(localStorage.getItem(key()) || 'null'); } catch { return null; } };
  const restore = () => {
    const v = saved();
    if (v && (v.side === 'l' || v.side === 'r') && typeof v.top === 'number') { side = v.side; top = v.top; place(false, true); return; } // المكان المحفوظ للمستخدم بيغلب الافتراضي
    side = 'r'; top = Math.round(innerHeight - tabsH() - SIZE - 90); place(false, true); // الافتراضي: الركن تحت يمين، ~٩٠px فوق شريط التنقل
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
    applied = { left: null, top: null, hide: null }; // مكان جديد من الإصبع: نعيد الحساب من الأول
    const x = typeof d.x === 'number' ? d.x : d.bx;
    side = x + SIZE / 2 < innerWidth / 2 ? 'l' : 'r';
    top = typeof d.y === 'number' ? d.y : d.by;
    save(); place(true, true);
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
  // أقسام الحروف والقواعد محتواها ألماني: بتظهر في عالم الألماني بس.
  const GERMAN_ONLY = new Set(['fm.letters', 'fm.phonetics', 'fm.verbs', 'fm.pronouns', 'fm.grammar']);
  let opening = false;
  async function openSheet() {
    if (ov || opening) return;
    opening = true;
    try { const st = await getSettings(); world = worldSettings(st).world; } catch { /* زي ما هو */ }
    opening = false;
    if (ov) return;
    ov = h('div', { class: 'kf-ov', onclick: () => closeSheet() });
    const grab = h('div', { class: 'kf-grab', role: 'presentation' });
    const items = SECTIONS.filter(([k]) => world === 'de' || !GERMAN_ONLY.has(k)).map(([k, route, ic]) => h('button', {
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

  addEventListener('resize', () => place(false, false));
  // السكرول مابيحرّكش الزرار: كل حركة أثناء السكرول بتبان رعشة، والمستخدم بيشوف الزرار بيتنطط.
  // الحماية من التداخل بتحصل وقت ما الصفحة تتغير أو يتظهر فيها حاجة جديدة، ووقت السحب، ووقت الفتح.
  let scrollT = 0;
  // الزرار مابيتحركش أثناء السكرول (ده اللي كان بيعمل رعشة)، بس بعد ما السكرول يهدى بنعمل فحص واحد:
  // صفحة نتيجة التصحيح بتسكرول على النتيجة بعد الرسم، فممكن زرار ييجي تحت الزرار العائم من غير أي تغيير في DOM.
  addEventListener('scroll', () => {
    if (scrollT) clearTimeout(scrollT);
    scrollT = setTimeout(() => { scrollT = 0; if (!drag) { try { place(true, false); } catch { /* ignore */ } } }, 520); // بزحلقة مش نقلة فجائية، وبعد ما السكرول يهدى فعلاً
  }, { passive: true });
  // أي تغيير في الصفحة (سؤال جديد، خيارات ظهرت، رسالة «صح!») بيعيد حساب المكان، فمفيش تداخل يفوت.
  window.__fabPlace = () => { try { place(false, true); } catch { /* ignore */ } };
  let moT = null;
  try {
    new MutationObserver(() => {
      if (moT || drag) return;
      moT = setTimeout(() => {
        moT = null;
        try { place(false, true); } catch { /* ignore */ }
        // فحص تاني بعد ما الصفحة تهدى: أزرار كتير بتظهر في DOM قبل ما تاخد مكانها النهائي
        // (أنيميشن دخول، صف بيلتف)، فالفحص الأول بيشوف المكان فاضي والزرار يفضل فوقها.
        setTimeout(() => { if (!drag) { try { place(false, true); } catch { /* ignore */ } } }, 650);
      }, 150);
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
  addEventListener('hashchange', () => { applied = { left: null, top: null, hide: null }; queueFab(); place(false, true); });
  syncFab();

  relabel(); let n = 0; const iv = setInterval(() => { relabel(); if (++n >= 25 || btn.getAttribute('aria-label') !== 'fm.open') clearInterval(iv); }, 100);
}
