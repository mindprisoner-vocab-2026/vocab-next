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
    var sc = document.createElement('script'); sc.type = 'module'; sc.src = './js/app.js';
    document.body.appendChild(sc);
  })();
