// زرار «تحديث كامل»: مخرج من أي تهنيج. الرابط نفسه بيعمل تنقّل حقيقي في المتصفح،
// فبيشتغل حتى لو الجافاسكريبت بتاع التطبيق وقع أو الصفحة اتعلّقت. السكربت ده بيزوّد فوق التنقّل:
// بيمسح كاش البيلد ده ويفك تسجيله، فالصفحة الجديدة بتتجاب من الشبكة مش من الجهاز.
// مهم: بيمسح كاش البيلد ده بس (أسماء next-*) ويسيب كاش الموديل الأوفلاين (transformers-cache)
// وكاش وتسجيل أي بيلد تاني على نفس الدومين (زي /prev/ اللي اسمه prev-*)، وبياخد بيانات المستخدم في مكانها.
(function () {
  var fresh = /[?&]fresh=/.test(location.search);
  if (fresh) { try { var q0 = new URLSearchParams(location.search); q0.delete('fresh'); var qs = q0.toString(); history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash); } catch (e) { /* مش مشكلة */ } }
  var btn = document.getElementById('hard-refresh');
  if (!btn) return;
  var SCOPE = new URL('./', location.href).href; // نطاق البيلد ده بالظبط
  // كاش البيلد ده = أسماء next-*. مش بنلمس transformers-cache (موديل الترجمة) ولا prev-* (بيلد تاني).
  var mineCache = function (k) { return /^next-/.test(k); };
  function go() {
    var u = new URL('./', location.href);
    var keep = new URLSearchParams(location.search); keep.delete('fresh'); // ?app=1 وأي باراميتر تاني بيفضل زي ما هو
    keep.set('fresh', String(Date.now()));
    u.search = keep.toString();
    u.hash = location.hash || '';
    location.replace(u.toString());
  }
  btn.addEventListener('click', function (e) {
    e.preventDefault();
    var done = false;
    function finish() { if (done) return; done = true; go(); }
    // أي خطوة معلّقة ما تمنعش التنقّل: بعد ٧٠٠ مللي بنمشي على أي حال.
    setTimeout(finish, 700);
    try {
      var jobs = [];
      if (window.caches && caches.keys) jobs.push(caches.keys().then(function (ks) { return Promise.all(ks.filter(mineCache).map(function (k) { return caches.delete(k); })); }));
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.filter(function (r) { return r.scope === SCOPE; }).map(function (r) { return r.unregister(); })); }));
      if (jobs.length) Promise.all(jobs).then(finish, finish); else finish();
    } catch (err) { finish(); }
  });
})();
