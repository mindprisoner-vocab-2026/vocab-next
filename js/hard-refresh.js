// زرار «تحديث كامل»: مخرج من أي تهنيج. الرابط نفسه بيعمل تنقّل حقيقي في المتصفح،
// فبيشتغل حتى لو الجافاسكريبت بتاع التطبيق وقع أو الصفحة اتعلّقت. السكربت ده بيزوّد فوق التنقّل:
// بيمسح كاش الـservice worker ويفك تسجيله، فالصفحة الجديدة بتتجاب من الشبكة مش من الجهاز.
(function () {
  var fresh = /[?&]fresh=/.test(location.search);
  if (fresh) { try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) { /* مش مشكلة */ } }
  var btn = document.getElementById('hard-refresh');
  if (!btn) return;
  function go() {
    var u = new URL('./', location.href);
    u.searchParams.set('fresh', String(Date.now()));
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
      if (window.caches && caches.keys) jobs.push(caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); }));
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); }));
      if (jobs.length) Promise.all(jobs).then(finish, finish); else finish();
    } catch (err) { finish(); }
  });
})();
