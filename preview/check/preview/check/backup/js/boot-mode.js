// بوابة الوضع: صفحة الهبوط للزائر الجديد، والتطبيق لصاحبه. بره index.html عشان CSP من غير inline.
  // بوابة: الزائر الجديد (والزاحف) بيشوف صفحة الهبوط الثابتة، وصاحب التطبيق بيروح للتطبيق على طول.
  (function () {
    var root = document.documentElement;
    var app = /^#\//.test(location.hash) || /[?&]app=1/.test(location.search)
      || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
    if (!app) { try { for (var i = 0; i < localStorage.length; i++) { if (String(localStorage.key(i)).indexOf('kalima') === 0) { app = true; break; } } } catch (e) { /* ignore */ } }
    root.className = app ? 'app-mode' : 'landing-mode';
    if (!app) return;
    try { localStorage.setItem('kalima-app', '1'); } catch (e) { /* ignore */ }
    // حزمة مفاتيح اللغة الحالية تبدأ تتحمّل بدري (مع app.js) بدل ما تبدأ بعد ما الكود يشتغل:
    // ده اللي بيخلّي أول رسم بعد تغيير اللغة ما يستناش تنزيل حزمة جديدة.
    try {
      var lg = String(localStorage.getItem('kalima-ui-lang') || 'ar').replace(/[^a-z]/g, '').slice(0, 2);
      if (!/^(ar|en|de|fr)$/.test(lg)) lg = 'ar';
      var pl = document.createElement('link');
      pl.rel = 'modulepreload'; pl.href = './i18n/core-' + lg + '.js';
      document.head.appendChild(pl);
    } catch (e) { /* ignore */ }
    var sc = document.createElement('script'); sc.type = 'module'; sc.src = './js/app.js';
    document.body.appendChild(sc);
  })();
