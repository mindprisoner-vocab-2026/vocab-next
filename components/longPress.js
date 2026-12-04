// ضغطة مطولة (٥٥٠ مللي ثانية). بتلغي لو الإصبع اتحرك أكتر من ١٠px، وبتمنع الضغطة العادية بعدها.
export function onLongPress(el, fn, ms = 550) {
  let timer = 0, sx = 0, sy = 0, fired = false;
  const cancel = () => { clearTimeout(timer); timer = 0; };
  el.addEventListener('pointerdown', (e) => { if (e.button > 0) return; fired = false; sx = e.clientX; sy = e.clientY; cancel(); timer = setTimeout(() => { fired = true; timer = 0; if (navigator.vibrate) try { navigator.vibrate(15); } catch { /* ignore */ } fn(e); }, ms); });
  el.addEventListener('pointermove', (e) => { if (timer && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) cancel(); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((n) => el.addEventListener(n, cancel));
  el.addEventListener('click', (e) => { if (fired) { e.preventDefault(); e.stopPropagation(); fired = false; } }, true);
  el.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!fired) { cancel(); fired = true; fn(e); } });
}
