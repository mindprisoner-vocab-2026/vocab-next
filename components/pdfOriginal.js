// «الأصل»: صفحة الـPDF زي ما هي بالظبط، مرسومة محليًا بـpdf.js — الملف مابيسيبش الجهاز ومفيش أي خدمة خارجية.
// كل صفحة بتترسم لما تقرب من الشاشة بس، عشان ملف كبير ما يعلّقش التطبيق.
import { h, clear } from '../js/dom.js';
import { icon } from './icons.js';
import { t as tr, num } from '../js/i18n.js';

let pdfjsReady = null;
let current = null; // النافذة المفتوحة دلوقتي، عشان الضغط التاني يقفلها بدل ما يعلّق
function pdfjs() {
  if (!pdfjsReady) {
    pdfjsReady = import('../vendor/pdf/pdf.min.mjs').then((m) => {
      m.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf/pdf.worker.min.mjs', import.meta.url).href;
      return m;
    });
  }
  return pdfjsReady;
}

export async function openPdfOriginal(file, opts = {}) {
  if (!file) return null;
  if (current) { try { current.close(); } catch { /* ignore */ } current = null; }
  document.querySelector('.po-wrap')?.remove();
  let handle = null, blobUrl = '';
  const counter = h('span', { class: 'po-count' }, tr('orig.loading'));
  const stage = h('div', { class: 'po-stage' });
  const canvases = [];
  let doc = null, io = null, cur = 1, closed = false;
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const wrap = h('div', { class: 'po-wrap', dir: 'rtl', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('orig.title') },
    h('div', { class: 'po-head' },
      h('strong', {}, tr('orig.title')),
      h('span', { class: 'po-name', dir: 'auto' }, String(file.name || '').slice(0, 40)),
      counter,
      h('button', { class: 'po-btn', type: 'button', 'aria-label': tr('orig.close'), onclick: () => close() }, icon('x'))),
    stage,
    h('div', { class: 'po-foot' },
      h('button', { class: 'btn small', type: 'button', onclick: () => go(cur - 1) }, [icon('chevron'), tr('orig.prev')]),
      h('button', { class: 'btn small', type: 'button', onclick: () => go(cur + 1) }, tr('orig.next'))));
  function close() { closed = true; try { io?.disconnect(); } catch { /* ignore */ } try { doc?.destroy?.(); } catch { /* ignore */ } try { if (blobUrl) URL.revokeObjectURL(blobUrl); } catch { /* ignore */ } wrap.remove(); document.removeEventListener('keydown', onKey); if (handle && current === handle) current = null; opts.onClose?.(); }
  document.addEventListener('keydown', onKey);

  function label() { counter.textContent = tr('src.page_of', { n: num(cur), t: num(canvases.length || 1) }); }
  function go(n) {
    if (!canvases.length) return;
    cur = Math.min(Math.max(1, n), canvases.length);
    canvases[cur - 1].scrollIntoView({ block: 'start', behavior: 'smooth' });
    label();
  }
  async function render(i) {
    const box = canvases[i - 1]; if (!box || box.dataset.done || closed) return;
    box.dataset.done = '1';
    try {
      const page = await doc.getPage(i);
      const width = Math.max(240, Math.min(stage.clientWidth - 20 || 360, 1200));
      const vp1 = page.getViewport({ scale: 1 });
      // الصندوق بياخد نسبة الصفحة بالظبط، فمفيش صفحة بتطلع فوق اللي بعدها ولا صورة داخلة في نص تاني.
      box.style.aspectRatio = vp1.width + ' / ' + vp1.height;
      const vp = page.getViewport({ scale: width / vp1.width });
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const c = h('canvas', { class: 'po-canvas' });
      c.width = Math.round(vp.width * dpr); c.height = Math.round(vp.height * dpr);
      c.style.width = '100%'; c.style.height = 'auto';
      const ctx = c.getContext('2d');
      if (!ctx) throw new Error('no ctx');
      await page.render({ canvasContext: ctx, viewport: vp, transform: dpr === 1 ? null : [dpr, 0, 0, dpr, 0, 0] }).promise;
      clear(box); box.append(c);
      page.cleanup?.();
    } catch {
      clear(box); box.append(h('div', { class: 'po-err' }, tr('orig.failed')));
    }
  }

  document.body.append(wrap);
  stage.append(h('div', { class: 'po-skel' }, tr('orig.loading')));
  try {
    const m = await pdfjs();
    const data = new Uint8Array(await file.arrayBuffer());
    doc = await m.getDocument({ data, isEvalSupported: false, useSystemFonts: true }).promise;
    if (closed) return null;
    const p1 = await doc.getPage(1).catch(() => null);
    const v1 = p1 ? p1.getViewport({ scale: 1 }) : null;
    const ar = v1 ? v1.width + ' / ' + v1.height : '';
    for (let i = 1; i <= doc.numPages; i++) {
      const box = h('div', { class: 'po-page', 'data-n': String(i) }, h('div', { class: 'po-skel' }, tr('orig.loading')));
      if (ar) box.style.aspectRatio = ar; // ارتفاع الصفحة من أول لحظة، فالصفحات مابتنطش ولا تتراكب
      canvases.push(box);
    }
    clear(stage); stage.append(...canvases);
    label();
    io = new IntersectionObserver((entries) => { for (const e of entries) if (e.isIntersecting) render(Number(e.target.dataset.n)); }, { root: stage, rootMargin: '600px 0px' });
    canvases.forEach((c) => io.observe(c));
    render(1);
    const want = Number(opts.page) || 1;
    if (want > 1) setTimeout(() => go(want), 250);
    stage.addEventListener('scroll', () => {
      const top = stage.scrollTop + 60; let best = 1;
      canvases.forEach((c, i) => { if (c.offsetTop <= top) best = i + 1; });
      if (best !== cur) { cur = best; label(); }
    }, { passive: true });
  } catch {
    try {
      blobUrl = URL.createObjectURL(file);
      clear(stage);
      stage.append(h('iframe', { class: 'po-frame', src: blobUrl, title: tr('orig.title') }));
      counter.textContent = '';
    } catch {
      clear(stage); stage.append(h('div', { class: 'po-err' }, tr('orig.failed')));
      counter.textContent = '';
    }
  }
  handle = { close }; current = handle;
  return handle;
}
