/* Service worker: offline app shell + runtime caching. Bump VERSION on each deploy (build.mjs does it). */
const VERSION = 'next-12041538';
const SHELL = ['./', './index.html', './manifest.webmanifest', './css/styles.css', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
  './js/app.js', './js/dom.js', './js/utils.js', './js/db.js', './js/store.js', './js/quizEngine.js',
  './js/pages/home.js', './js/pages/search.js', './js/pages/lists.js', './js/pages/scan.js', './js/pages/quiz.js', './js/pages/review.js', './js/pages/progress.js', './js/pages/settings.js',
  './services/config.js', './services/network.js', './services/phraseClassifier.js', './services/translationService.js', './services/dictionaryService.js', './services/speechService.js', './services/imageService.js', './services/aiImageService.js', './services/ocrService.js', './services/exampleService.js',
  './components/toast.js', './components/modal.js', './components/counterBar.js', './components/addToList.js', './components/wordCard.js', './components/quizRunner.js', './components/charts.js', './components/atomWorld.js', './components/longPress.js', './data/sensitive.js',
  './services/lemma.js', './services/features.js', './components/themePicker.js', './components/themeChooser.js', './js/pages/practice.js', './js/pages/challenge.js', './js/pages/community.js', './js/pages/sessions.js', './js/pages/ask.js', './js/pages/coach.js', './services/migrate.js', './services/community.js', './js/pages/importlist.js', './js/pages/dictionary.js', './components/practice.js', './components/icons.js', './services/push.js', './components/wordTap.js', './components/writingMode.js', './data/photoMap.js', './data/phrases.json', './data/distractors.json'];
const OCR_HOSTS = ['cdn.jsdelivr.net', 'tessdata.projectnaptha.com', 'unpkg.com'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
// A page can ask a waiting worker to take over straight away.
self.addEventListener('message', (e) => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('next-') && k !== VERSION && k !== VERSION + '-ocr').map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const req = e.request; if (req.method !== 'GET') return; const url = new URL(req.url);
  if (!/^https?:$/.test(url.protocol)) return; // blob:/data: مش بتاعتنا — لو دخلت هنا الصورة بتتكسر
  if (url.origin === location.origin) {
    if (req.mode === 'navigate') {
      // Pages: always try the network first so a returning device never boots an old shell.
      e.respondWith(fetch(req, { cache: 'no-cache' }).then((res) => {
        if (res && res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put('./index.html', copy)).catch(() => {}); }
        return res;
      }).catch(() => caches.match('./index.html').then((hit) => hit || caches.match(req, { ignoreSearch: true }))));
      return;
    }
    // App files: network first, cache as the offline copy. No more stale app.js after a deploy.
    // cache: 'no-cache' makes the browser revalidate with the server instead of reusing its own
    // 10-minute HTTP copy, so a fresh deploy is picked up on the next load, not ten minutes later.
    e.respondWith(fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res && res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {}); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || Response.error())));
  } else if (OCR_HOSTS.includes(url.hostname)) { // OCR engine + language data: cache after first use so scanning works offline later
    e.respondWith(caches.open(VERSION + '-ocr').then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; }))));
  }
});

self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'كلمة', { body: d.body || '', icon: './icons/icon-192.png', badge: './icons/icon-192.png', dir: 'rtl', lang: 'ar', data: { url: d.url || './' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => x.url.includes('/vocab-next/'));
    if (c) return c.focus();
    return clients.openWindow((e.notification.data && e.notification.data.url) || './');
  }));
});
