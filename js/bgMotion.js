// حركة الخلفيات: بتوقف لو التاب مش ظاهر، وبتتلغي خالص في وضع توفير البيانات.
// الحركة نفسها في CSS (css/bg-anim.css)؛ هنا بس بنبدّل سمتين على <html>.
export function initBgMotion() {
  const root = document.documentElement;
  const conn = navigator.connection || {};
  const upd = () => {
    root.toggleAttribute('data-bg-static', !!conn.saveData);
    root.toggleAttribute('data-bg-paused', document.hidden === true);
  };
  upd();
  document.addEventListener('visibilitychange', upd);
  try { conn.addEventListener?.('change', upd); } catch { /* ignore */ }
}
