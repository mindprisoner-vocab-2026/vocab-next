/* Service worker: offline app shell + runtime caching. Bump VERSION on each deploy (build.mjs does it). */
const VERSION = 'next-12041633';
const SHELL = ['./', './index.html', './manifest.webmanifest', './css/styles.css', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
  './js/app.js', './js/dom.js', './js/utils.js', './js/db.js', './js/store.js', './js/quizEngine.js',
  './js/pages/home.js', './js/pages/search.js', './js/pages/lists.js', './js/pages/scan.js', './js/pages/quiz.js', './js/pages/review.js', './js/pages/progress.js', './js/pages/settings.js',
  './services/config.js', './services/network.js', './services/phraseClassifier.js', './services/translationService.js', './services/dictionaryService.js', './services/speechService.js', './services/imageService.js', './services/aiImageService.js', './services/ocrService.js', './services/exampleService.js',
  './components/toast.js', './components/modal.js', './components/counterBar.js', './components/addToList.js', './components/wordCard.js', './components/quizRunner.js', './components/charts.js', './components/atomWorld.js', './components/longPress.js', './data/sensitive.js',
  './services/lemma.js', './services/features.js', './components/themePicker.js', './components/themeChooser.js', './js/pages/practice.js', './js/pages/challenge.js', './js/pages/community.js', './js/pages/sessions.js', './js/pages/ask.js', './js/pages/coach.js', './services/migrate.js', './services/community.js', './js/pages/importlist.js', './js/pages/dictionary.js', './components/practice.js', './components/icons.js', './services/push.js', './components/wordTap.js', './components/writingMode.js', './data/photoMap.js', './data/phrases.json', './data/distractors.json'];
const IMAGES = ["./assets/words/aeroplane.jpg", "./assets/words/airplane.jpg", "./assets/words/airport.jpg", "./assets/words/apple.jpg", "./assets/words/automobile.jpg", "./assets/words/backpack.jpg", "./assets/words/bag.jpg", "./assets/words/ball.jpg", "./assets/words/banana.jpg", "./assets/words/bank.jpg", "./assets/words/bathroom.jpg", "./assets/words/beach.jpg", "./assets/words/bear.jpg", "./assets/words/bed.jpg", "./assets/words/bee.jpg", "./assets/words/bicycle.jpg", "./assets/words/bike.jpg", "./assets/words/bird.jpg", "./assets/words/blanket.jpg", "./assets/words/boat.jpg", "./assets/words/book.jpg", "./assets/words/bottle.jpg", "./assets/words/box.jpg", "./assets/words/bread.jpg", "./assets/words/bridge.jpg", "./assets/words/broom.jpg", "./assets/words/bucket.jpg", "./assets/words/bus.jpg", "./assets/words/butterfly.jpg", "./assets/words/cake.jpg", "./assets/words/calculator.jpg", "./assets/words/camera.jpg", "./assets/words/car.jpg", "./assets/words/carrot.jpg", "./assets/words/cat.jpg", "./assets/words/chair.jpg", "./assets/words/cheese.jpg", "./assets/words/chicken.jpg", "./assets/words/chocolate.jpg", "./assets/words/church.jpg", "./assets/words/city.jpg", "./assets/words/clock.jpg", "./assets/words/cloud.jpg", "./assets/words/coffee.jpg", "./assets/words/comb.jpg", "./assets/words/computer.jpg", "./assets/words/cow.jpg", "./assets/words/cup.jpg", "./assets/words/curtain.jpg", "./assets/words/desert.jpg", "./assets/words/dog.jpg", "./assets/words/door.jpg", "./assets/words/dress.jpg", "./assets/words/duck.jpg", "./assets/words/ear.jpg", "./assets/words/egg.jpg", "./assets/words/elephant.jpg", "./assets/words/envelope.jpg", "./assets/words/eraser.jpg", "./assets/words/eye.jpg", "./assets/words/farm.jpg", "./assets/words/fence.jpg", "./assets/words/fire.jpg", "./assets/words/fish.jpg", "./assets/words/flower.jpg", "./assets/words/food.jpg", "./assets/words/foot.jpg", "./assets/words/forest.jpg", "./assets/words/fork.jpg", "./assets/words/fridge.jpg", "./assets/words/garage.jpg", "./assets/words/garden.jpg", "./assets/words/gate.jpg", "./assets/words/glasses.jpg", "./assets/words/glove.jpg", "./assets/words/grape.jpg", "./assets/words/guitar.jpg", "./assets/words/hammer.jpg", "./assets/words/hand.jpg", "./assets/words/hat.jpg", "./assets/words/headphone.jpg", "./assets/words/horse.jpg", "./assets/words/hospital.jpg", "./assets/words/hotel.jpg", "./assets/words/house.jpg", "./assets/words/island.jpg", "./assets/words/jacket.jpg", "./assets/words/kettle.jpg", "./assets/words/key.jpg", "./assets/words/keyboard.jpg", "./assets/words/kitchen.jpg", "./assets/words/knife.jpg", "./assets/words/lake.jpg", "./assets/words/lamp.jpg", "./assets/words/leaf.jpg", "./assets/words/lemon.jpg", "./assets/words/library.jpg", "./assets/words/lion.jpg", "./assets/words/market.jpg", "./assets/words/meat.jpg", "./assets/words/milk.jpg", "./assets/words/mirror.jpg", "./assets/words/money.jpg", "./assets/words/monkey.jpg", "./assets/words/moon.jpg", "./assets/words/mosque.jpg", "./assets/words/mountain.jpg", "./assets/words/museum.jpg", "./assets/words/nose.jpg", "./assets/words/notebook.jpg", "./assets/words/onion.jpg", "./assets/words/orange.jpg", "./assets/words/oven.jpg", "./assets/words/pan.jpg", "./assets/words/park.jpg", "./assets/words/pen.jpg", "./assets/words/pencil.jpg", "./assets/words/phone.jpg", "./assets/words/pig.jpg", "./assets/words/pillow.jpg", "./assets/words/pizza.jpg", "./assets/words/plane.jpg", "./assets/words/plate.jpg", "./assets/words/pot.jpg", "./assets/words/potato.jpg", "./assets/words/rabbit.jpg", "./assets/words/rainbow.jpg", "./assets/words/restaurant.jpg", "./assets/words/rice.jpg", "./assets/words/river.jpg", "./assets/words/road.jpg", "./assets/words/roof.jpg", "./assets/words/salad.jpg", "./assets/words/salt.jpg", "./assets/words/school.jpg", "./assets/words/scissors.jpg", "./assets/words/screwdriver.jpg", "./assets/words/sea.jpg", "./assets/words/sheep.jpg", "./assets/words/ship.jpg", "./assets/words/shirt.jpg", "./assets/words/shoe.jpg", "./assets/words/shop.jpg", "./assets/words/snake.jpg", "./assets/words/soap.jpg", "./assets/words/sock.jpg", "./assets/words/sofa.jpg", "./assets/words/soup.jpg", "./assets/words/spoon.jpg", "./assets/words/stairs.jpg", "./assets/words/stamp.jpg", "./assets/words/star.jpg", "./assets/words/station.jpg", "./assets/words/stone.jpg", "./assets/words/strawberry.jpg", "./assets/words/street.jpg", "./assets/words/sugar.jpg", "./assets/words/suitcase.jpg", "./assets/words/table.jpg", "./assets/words/taxi.jpg", "./assets/words/tea.jpg", "./assets/words/telephone.jpg", "./assets/words/ticket.jpg", "./assets/words/tiger.jpg", "./assets/words/tomato.jpg", "./assets/words/toothbrush.jpg", "./assets/words/towel.jpg", "./assets/words/train.jpg", "./assets/words/tree.jpg", "./assets/words/tunnel.jpg", "./assets/words/umbrella.jpg", "./assets/words/village.jpg", "./assets/words/wallet.jpg", "./assets/words/watch.jpg", "./assets/words/water.jpg", "./assets/words/waterfall.jpg", "./assets/words/window.jpg"];
const OCR_HOSTS = ['cdn.jsdelivr.net', 'tessdata.projectnaptha.com', 'unpkg.com'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL).then(() => Promise.allSettled(IMAGES.map((u) => c.add(u))))).then(() => self.skipWaiting())); }); // الصور كلها بتتخزن أول تثبيت عشان التطبيق يفتح بالصور أوفلاين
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
