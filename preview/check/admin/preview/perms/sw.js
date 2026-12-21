/* Service worker: offline app shell + runtime caching. Bump VERSION on each deploy (build.mjs does it). */
const VERSION = 'next-12092785';
const SHELL = ['./components/addToList.js', './components/atomWorld.js', './components/audioFail.js', './components/charts.js', './components/counterBar.js',
  './components/dailyGoal.js', './components/depictions.js', './components/docThemePicker.js', './components/eyeComfort.js',
  './components/floatMenu.js', './components/icons.js', './components/longPress.js', './components/modal.js', './components/pdfOriginal.js',
  './components/practice.js', './components/premiumLook.js', './components/quizRunner.js', './components/shareCard.js', './components/sims/atom.js',
  './components/sims/cluster.js', './components/sims/galaxy.js', './components/sims/neuron.js', './components/sims/ocean.js',
  './components/streakGuard.js', './components/textLook.js', './components/themeChooser.js', './components/themePicker.js', './components/themes.js',
  './components/toast.js', './components/whatsNew.js', './components/wordCard.js', './components/wordTap.js', './components/writingMode.js',
  './css/bg-anim.css', './css/styles.css', './css/ui-fix.css', './data/ai-config.json', './data/changelog.js', './data/distractors.json',
  './data/grammar-de.js', './data/letters-de.js', './data/offline-manifest.json', './data/photoMap.js', './data/phrases.json', './data/sensitive.js',
  './fonts/theme/k-ruqaa.ttf', './i18n/core-ar.js', './i18n/core-en.js', './i18n/core-de.js', './i18n/core-fr.js', './i18n/ar.js', './i18n/core-ar.js', './i18n/core-de.js', './i18n/core-en.js', './i18n/core-fr.js', './i18n/de.js', './i18n/en.js', './i18n/fr.js', './icons/icon-192.png', './icons/icon-512.png',
  './icons/icon.svg', './index.html', './js/app.js', './js/bgMotion.js', './js/bidi.js', './js/boot-mode.js', './js/db.js', './js/docThemes.js',
  './js/dom.js', './js/gloss.js', './js/hard-refresh.js', './js/i18n.js', './js/lang-scroll.js', './js/navBadge.js', './js/pages/ask.js', './js/pages/challenge.js',
  './js/pages/coach.js', './js/pages/community.js', './js/pages/dictionary.js', './js/pages/gallery.js', './js/pages/grammar.js', './js/pages/home.js',
  './js/pages/importlist.js', './js/pages/letters.js', './js/pages/listen.js', './js/pages/lists.js', './js/pages/practice.js',
  './js/pages/progress.js', './js/pages/quiz.js', './js/pages/review.js', './js/pages/room.js', './js/pages/rooms.js', './js/pages/scan.js',
  './js/pages/scan/readAloudMatch.js', './js/pages/scan/tokensInto.js', './js/pages/scan/wordInfo.js', './js/pages/scan/wordPopover.js',
  './js/pages/scan/wordSheet.js', './js/pages/search.js', './js/pages/sessions.js', './js/pages/settings.js', './js/pages/writing.js', './js/pwa.js',
  './js/quizEngine.js', './js/quizSenses.js', './js/store.js', './js/utils.js', './js/version.js', './js/wlang.js', './js/worldGlyphs.js',
  './manifest.webmanifest', './services/aiImageService.js', './services/articleText.js', './services/askAI.js', './services/audioBus.js', './services/autoMeaning.js',
  './services/busyCount.js', './services/cleanContexts.js', './services/cleanData.js', './services/cloudBackup.js', './services/community.js',
  './services/config.js', './services/dataSaver.js', './services/deGrammar.js', './services/dePivot.js', './services/dictionaryService.js',
  './services/docImport.js', './services/docPlayer.js', './services/exampleService.js', './services/features.js', './services/flags.js',
  './services/grammarCoach.js', './services/imagePrefs.js', './services/imageService.js', './services/lemma.js', './services/lobby.js',
  './services/meaningLang.js', './services/migrate.js', './services/network.js', './services/notifyCenter.js', './services/ocrService.js',
  './services/offlinePrefs.js', './services/phraseClassifier.js', './services/podcast.js', './services/proxy.js', './services/push.js',
  './services/quizGen.js', './services/reviewOrder.js', './services/rtc.js', './services/sentenceCards.js', './services/sentenceTranslate.js',
  './services/speechService.js', './services/translationService.js', './services/ttsAudio.js', './services/updater.js', './services/wordLang.js',
  './services/wordPicker.js', './services/worldDefs.js', './vendor/pdf/pdf.min.mjs', './vendor/transformers.min.js', './workers/grammar.worker.js'];
const IMAGES = ["./assets/words/aeroplane.jpg", "./assets/words/airplane.jpg", "./assets/words/airport.jpg", "./assets/words/almond.jpg", "./assets/words/ambulance.jpg", "./assets/words/anchor.jpg", "./assets/words/ant.jpg", "./assets/words/apple.jpg", "./assets/words/automobile.jpg", "./assets/words/axe.jpg", "./assets/words/backpack.jpg", "./assets/words/bag.jpg", "./assets/words/balcony.jpg", "./assets/words/ball.jpg", "./assets/words/balloon.jpg", "./assets/words/banana.jpg", "./assets/words/bandage.jpg", "./assets/words/bank.jpg", "./assets/words/basket.jpg", "./assets/words/bat.jpg", "./assets/words/bathroom.jpg", "./assets/words/bathtub.jpg", "./assets/words/beach.jpg", "./assets/words/beans.jpg", "./assets/words/bear.jpg", "./assets/words/bed.jpg", "./assets/words/bedroom.jpg", "./assets/words/bee.jpg", "./assets/words/beetle.jpg", "./assets/words/belt.jpg", "./assets/words/bicycle.jpg", "./assets/words/bike.jpg", "./assets/words/bird.jpg", "./assets/words/blanket.jpg", "./assets/words/boat.jpg", "./assets/words/book.jpg", "./assets/words/boot.jpg", "./assets/words/bottle.jpg", "./assets/words/bowl.jpg", "./assets/words/box.jpg", "./assets/words/bracelet.jpg", "./assets/words/branch.jpg", "./assets/words/bread.jpg", "./assets/words/bridge.jpg", "./assets/words/broom.jpg", "./assets/words/brush.jpg", "./assets/words/bucket.jpg", "./assets/words/bulb.jpg", "./assets/words/burger.jpg", "./assets/words/bus.jpg", "./assets/words/butter.jpg", "./assets/words/butterfly.jpg", "./assets/words/cabbage.jpg", "./assets/words/cable.jpg", "./assets/words/cake.jpg", "./assets/words/calculator.jpg", "./assets/words/calendar.jpg", "./assets/words/camel.jpg", "./assets/words/camera.jpg", "./assets/words/candle.jpg", "./assets/words/candy.jpg", "./assets/words/car.jpg", "./assets/words/carpet.jpg", "./assets/words/carrot.jpg", "./assets/words/cat.jpg", "./assets/words/caterpillar.jpg", "./assets/words/cave.jpg", "./assets/words/cereal.jpg", "./assets/words/chain.jpg", "./assets/words/chair.jpg", "./assets/words/charger.jpg", "./assets/words/cheese.jpg", "./assets/words/chef.jpg", "./assets/words/cherry.jpg", "./assets/words/chicken.jpg", "./assets/words/chocolate.jpg", "./assets/words/church.jpg", "./assets/words/cinnamon.jpg", "./assets/words/city.jpg", "./assets/words/clock.jpg", "./assets/words/cloud.jpg", "./assets/words/coconut.jpg", "./assets/words/coffee.jpg", "./assets/words/comb.jpg", "./assets/words/computer.jpg", "./assets/words/coral.jpg", "./assets/words/corn.jpg", "./assets/words/cow.jpg", "./assets/words/crab.jpg", "./assets/words/crocodile.jpg", "./assets/words/crow.jpg", "./assets/words/cucumber.jpg", "./assets/words/cup.jpg", "./assets/words/curtain.jpg", "./assets/words/deer.jpg", "./assets/words/desert.jpg", "./assets/words/desk.jpg", "./assets/words/dog.jpg", "./assets/words/dolphin.jpg", "./assets/words/donut.jpg", "./assets/words/door.jpg", "./assets/words/dragonfly.jpg", "./assets/words/drawer.jpg", "./assets/words/dress.jpg", "./assets/words/drill.jpg", "./assets/words/duck.jpg", "./assets/words/eagle.jpg", "./assets/words/egg.jpg", "./assets/words/eggplant.jpg", "./assets/words/elephant.jpg", "./assets/words/engine.jpg", "./assets/words/envelope.jpg", "./assets/words/eraser.jpg", "./assets/words/fan.jpg", "./assets/words/farm.jpg", "./assets/words/farmer.jpg", "./assets/words/faucet.jpg", "./assets/words/fence.jpg", "./assets/words/ferry.jpg", "./assets/words/field.jpg", "./assets/words/fire.jpg", "./assets/words/fish.jpg", "./assets/words/flame.jpg", "./assets/words/flour.jpg", "./assets/words/flower.jpg", "./assets/words/fly.jpg", "./assets/words/fog.jpg", "./assets/words/food.jpg", "./assets/words/forest.jpg", "./assets/words/fork.jpg", "./assets/words/fox.jpg", "./assets/words/frame.jpg", "./assets/words/fridge.jpg", "./assets/words/fries.jpg", "./assets/words/frog.jpg", "./assets/words/frost.jpg", "./assets/words/garage.jpg", "./assets/words/garden.jpg", "./assets/words/garlic.jpg", "./assets/words/gate.jpg", "./assets/words/ginger.jpg", "./assets/words/giraffe.jpg", "./assets/words/glass.jpg", "./assets/words/glasses.jpg", "./assets/words/glove.jpg", "./assets/words/glue.jpg", "./assets/words/goat.jpg", "./assets/words/goldfish.jpg", "./assets/words/grape.jpg", "./assets/words/grass.jpg", "./assets/words/grasshopper.jpg", "./assets/words/guitar.jpg", "./assets/words/hammer.jpg", "./assets/words/hamster.jpg", "./assets/words/hanger.jpg", "./assets/words/hat.jpg", "./assets/words/headphone.jpg", "./assets/words/heater.jpg", "./assets/words/hedgehog.jpg", "./assets/words/helicopter.jpg", "./assets/words/hill.jpg", "./assets/words/hippo.jpg", "./assets/words/honey.jpg", "./assets/words/horse.jpg", "./assets/words/hose.jpg", "./assets/words/hospital-bed.jpg", "./assets/words/hospital.jpg", "./assets/words/hotel.jpg", "./assets/words/house.jpg", "./assets/words/ice.jpg", "./assets/words/iron.jpg", "./assets/words/island.jpg", "./assets/words/jacket.jpg", "./assets/words/jam.jpg", "./assets/words/jeans.jpg", "./assets/words/jellyfish.jpg", "./assets/words/jug.jpg", "./assets/words/juice.jpg", "./assets/words/kangaroo.jpg", "./assets/words/ketchup.jpg", "./assets/words/kettle.jpg", "./assets/words/key.jpg", "./assets/words/keyboard.jpg", "./assets/words/kitchen.jpg", "./assets/words/kitten.jpg", "./assets/words/knife.jpg", "./assets/words/koala.jpg", "./assets/words/ladder.jpg", "./assets/words/ladybug.jpg", "./assets/words/lake.jpg", "./assets/words/lamp.jpg", "./assets/words/laptop.jpg", "./assets/words/leaf.jpg", "./assets/words/lemon.jpg", "./assets/words/leopard.jpg", "./assets/words/letter.jpg", "./assets/words/lettuce.jpg", "./assets/words/library.jpg", "./assets/words/lightning.jpg", "./assets/words/lion.jpg", "./assets/words/lizard.jpg", "./assets/words/lobster.jpg", "./assets/words/lock.jpg", "./assets/words/magazine.jpg", "./assets/words/mango.jpg", "./assets/words/market.jpg", "./assets/words/meadow.jpg", "./assets/words/meat.jpg", "./assets/words/melon.jpg", "./assets/words/microphone.jpg", "./assets/words/microwave.jpg", "./assets/words/milk.jpg", "./assets/words/mirror.jpg", "./assets/words/money.jpg", "./assets/words/monkey.jpg", "./assets/words/moon.jpg", "./assets/words/mop.jpg", "./assets/words/mosque.jpg", "./assets/words/mosquito.jpg", "./assets/words/motorcycle.jpg", "./assets/words/mountain.jpg", "./assets/words/mouse.jpg", "./assets/words/mud.jpg", "./assets/words/mug.jpg", "./assets/words/museum.jpg", "./assets/words/mushroom.jpg", "./assets/words/mustard.jpg", "./assets/words/napkin.jpg", "./assets/words/necklace.jpg", "./assets/words/needle.jpg", "./assets/words/newspaper.jpg", "./assets/words/noodles.jpg", "./assets/words/notebook.jpg", "./assets/words/nurse.jpg", "./assets/words/octopus.jpg", "./assets/words/oil.jpg", "./assets/words/olive.jpg", "./assets/words/onion.jpg", "./assets/words/orange.jpg", "./assets/words/oven.jpg", "./assets/words/pan.jpg", "./assets/words/pancake.jpg", "./assets/words/panda.jpg", "./assets/words/paper.jpg", "./assets/words/parachute.jpg", "./assets/words/park.jpg", "./assets/words/parrot.jpg", "./assets/words/pasta.jpg", "./assets/words/peach.jpg", "./assets/words/peacock.jpg", "./assets/words/peanut.jpg", "./assets/words/pear.jpg", "./assets/words/peas.jpg", "./assets/words/pen.jpg", "./assets/words/pencil.jpg", "./assets/words/penguin.jpg", "./assets/words/pepper.jpg", "./assets/words/phone.jpg", "./assets/words/picture.jpg", "./assets/words/pig.jpg", "./assets/words/pigeon.jpg", "./assets/words/pill.jpg", "./assets/words/pillow.jpg", "./assets/words/pineapple.jpg", "./assets/words/pizza.jpg", "./assets/words/plane.jpg", "./assets/words/plate.jpg", "./assets/words/pliers.jpg", "./assets/words/plug.jpg", "./assets/words/plum.jpg", "./assets/words/pond.jpg", "./assets/words/popcorn.jpg", "./assets/words/pot.jpg", "./assets/words/potato.jpg", "./assets/words/printer.jpg", "./assets/words/puppy.jpg", "./assets/words/rabbit.jpg", "./assets/words/radio.jpg", "./assets/words/rain.jpg", "./assets/words/rainbow.jpg", "./assets/words/rake.jpg", "./assets/words/rat.jpg", "./assets/words/remote.jpg", "./assets/words/restaurant.jpg", "./assets/words/rhino.jpg", "./assets/words/rice.jpg", "./assets/words/ring.jpg", "./assets/words/river.jpg", "./assets/words/road.jpg", "./assets/words/rock.jpg", "./assets/words/rocket.jpg", "./assets/words/roof.jpg", "./assets/words/root.jpg", "./assets/words/rope.jpg", "./assets/words/rug.jpg", "./assets/words/ruler.jpg", "./assets/words/sail.jpg", "./assets/words/salad.jpg", "./assets/words/salt.jpg", "./assets/words/sand.jpg", "./assets/words/sandal.jpg", "./assets/words/sandwich.jpg", "./assets/words/sausage.jpg", "./assets/words/scarf.jpg", "./assets/words/school.jpg", "./assets/words/scissors.jpg", "./assets/words/scooter.jpg", "./assets/words/screen.jpg", "./assets/words/screw.jpg", "./assets/words/screwdriver.jpg", "./assets/words/sea.jpg", "./assets/words/seagull.jpg", "./assets/words/shark.jpg", "./assets/words/sheep.jpg", "./assets/words/shelf.jpg", "./assets/words/shell.jpg", "./assets/words/ship.jpg", "./assets/words/shirt.jpg", "./assets/words/shoe.jpg", "./assets/words/shop.jpg", "./assets/words/shovel.jpg", "./assets/words/shower.jpg", "./assets/words/shrimp.jpg", "./assets/words/sink.jpg", "./assets/words/sky.jpg", "./assets/words/smoke.jpg", "./assets/words/snail.jpg", "./assets/words/snake.jpg", "./assets/words/sneakers.jpg", "./assets/words/snow.jpg", "./assets/words/soap.jpg", "./assets/words/sock.jpg", "./assets/words/socket.jpg", "./assets/words/soda.jpg", "./assets/words/sofa.jpg", "./assets/words/soup.jpg", "./assets/words/speaker.jpg", "./assets/words/spider.jpg", "./assets/words/spoon.jpg", "./assets/words/squid.jpg", "./assets/words/squirrel.jpg", "./assets/words/stairs.jpg", "./assets/words/star.jpg", "./assets/words/starfish.jpg", "./assets/words/station.jpg", "./assets/words/stethoscope.jpg", "./assets/words/stone.jpg", "./assets/words/storm.jpg", "./assets/words/stove.jpg", "./assets/words/strawberry.jpg", "./assets/words/street.jpg", "./assets/words/submarine.jpg", "./assets/words/sugar.jpg", "./assets/words/suitcase.jpg", "./assets/words/sun.jpg", "./assets/words/sunset.jpg", "./assets/words/swan.jpg", "./assets/words/sweater.jpg", "./assets/words/table.jpg", "./assets/words/tape.jpg", "./assets/words/taxi.jpg", "./assets/words/tea.jpg", "./assets/words/teacher.jpg", "./assets/words/teapot.jpg", "./assets/words/telephone.jpg", "./assets/words/television.jpg", "./assets/words/thread.jpg", "./assets/words/thunder.jpg", "./assets/words/tie.jpg", "./assets/words/tiger.jpg", "./assets/words/tire.jpg", "./assets/words/toilet.jpg", "./assets/words/tomato.jpg", "./assets/words/toothbrush.jpg", "./assets/words/towel.jpg", "./assets/words/train.jpg", "./assets/words/tram.jpg", "./assets/words/tray.jpg", "./assets/words/tree.jpg", "./assets/words/trousers.jpg", "./assets/words/truck.jpg", "./assets/words/tunnel.jpg", "./assets/words/turkey.jpg", "./assets/words/turtle.jpg", "./assets/words/umbrella.jpg", "./assets/words/valley.jpg", "./assets/words/van.jpg", "./assets/words/village.jpg", "./assets/words/volcano.jpg", "./assets/words/waffle.jpg", "./assets/words/walnut.jpg", "./assets/words/wardrobe.jpg", "./assets/words/water.jpg", "./assets/words/waterfall.jpg", "./assets/words/watermelon.jpg", "./assets/words/wave.jpg", "./assets/words/whale.jpg", "./assets/words/wheel.jpg", "./assets/words/wind.jpg", "./assets/words/window.jpg", "./assets/words/wolf.jpg", "./assets/words/worm.jpg", "./assets/words/wrench.jpg", "./assets/words/yogurt.jpg", "./assets/words/zebra.jpg", "./assets/words/zucchini.jpg"];
const IMG_CACHE = 'kalima-img-1'; // الصور بتتخزن مرة واحدة وتفضل، ومبتتنزلش تاني مع كل تحديث للتطبيق
const OCR_CACHE = 'kalima-ocr-1';
const PACK_CACHE = 'kalima-packs-2'; // قاموس الألماني: كاش مستقل مش بيتغير اسمه مع كل نشر، فالتحديث ما يمسحش القاموس الأوفلاين
const AI_CACHE = 'kalima-ai-1'; // model cache: first load from GitHub Release, then offline
const AI_RELEASE = 'https://github.com/mindprisoner-vocab-2026/vocab-next/releases/download/ai-model-v1/';
// نزّل الأساسيات فقط، كل ملف لوحده: ملف واحد بيفشل مايوقفش التثبيت ولا بيسيب التطبيق معلّق على تحميل 90 ملف.
const CORE = ['./', './index.html', './css/styles.css', './js/app.js', './js/i18n.js', './i18n/ar.js', './manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil((async () => {
  const c = await caches.open(VERSION);
  await Promise.all(CORE.map(async (u) => { try { const r = await fetch(u, { cache: 'no-cache' }); if (r && r.ok) await c.put(u, r); } catch { /* الملف ده هيتجاب وقت الاستخدام */ } }));
  // النسخة الجديدة بتستلم كاملة: بنحمّل الشل كله هنا قبل ما تتسجّل «جاهزة»،
  // عشان التحديث مايسيبش المستخدم بنسخة ناقصة لو النت قطع أو التطبيق اتقفل بعد التحديث.
  // على شبكة بطيئة أو وضع توفير البيانات: تنزيل الشل كله وقت التثبيت بيزاحم تحميل الصفحة نفسها،
  // وأول زيارة كانت بتقعد دقايق. بنأجّله لحد ما المستخدم يتنقّل أو يفتح التطبيق تاني (الكاش وقت الاستخدام شغال).
  const conn = (self.navigator && self.navigator.connection) || {};
  const slowNet = !!(conn.saveData || /(^|-)[23]g$/.test(String(conn.effectiveType || '')));
  if (!slowNet) { try { await warmShell(); } catch { /* اللي ناقص هيتكمّل بعدين */ } }
  // النسخة الجديدة بتاخد السيطرة على طول: قبل كده كانت بتستنى لحد ما المستخدم يدوس «تحديث»،
  // وجهاز فضل شهور على service worker قديم بيدور على ملفات اتشالت (404 كل تحميل).
  try { await self.skipWaiting(); } catch { /* ignore */ }
})()); });
// بينزّل أي صورة لسه مش على الجهاز (5 ورا بعض). بيتكرر كل ما التطبيق يفتح لحد ما الكل يكتمل، فلو النت قطع النص بيكمّل.
// بعد ما التطبيق يهدى: نجهّز ملفات الواجهة (SHELL) على الجهاز، فالزيارة الجاية تفتح على طول.
async function warmShell() {
  const c = await caches.open(VERSION);
  const todo = SHELL.filter((u) => u !== './' && u !== './index.html');
  let i = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (i < todo.length) {
      const u = todo[i++];
      try { const hit = await c.match(u); if (hit) continue; const r = await fetch(u, { cache: 'no-cache' }); if (r && r.ok) await c.put(u, r); } catch { /* المرة الجاية */ }
    }
  }));
}
async function warmImages() {
  const c = await caches.open(IMG_CACHE); const keep = new Set(IMAGES.map((u) => new URL(u, self.registration.scope).pathname));
  for (const r of await c.keys()) { if (!keep.has(new URL(r.url).pathname)) await c.delete(r); } // صور اتشالت من المكتبة تتمسح من الجهاز
  const have = new Set((await c.keys()).map((r) => new URL(r.url).pathname));
  const todo = IMAGES.filter((u) => !have.has(new URL(u, self.registration.scope).pathname)); let i = 0, ok = 0;
  await Promise.all(Array.from({ length: 2 }, async () => { while (i < todo.length) { const u = todo[i++]; try { const r = await fetch(u); if (r.ok) { await c.put(u, r); ok++; } } catch { /* هنكمل المرة الجاية */ } } }));
  const total = IMAGES.length, now = (await c.keys()).length;
  (await self.clients.matchAll()).forEach((cl) => cl.postMessage({ type: 'IMAGES_STATUS', have: now, total, added: ok }));
}
// A page can ask a waiting worker to take over straight away.
self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
  if (e.data && e.data.type === 'VERSION' && e.data.port) { try { e.data.port.postMessage({ version: VERSION }); } catch { /* ignore */ } }
  if (e.data && e.data.type === 'WARM_IMAGES') e.waitUntil(warmShell().catch(() => {}).then(() => warmImages()));
});
// عناصر التنزيل الاختياري: كل عنصر ليه كاش، والتحميل والمسح بيتموا هنا.
function itemCache(id) { return id === 'images' ? IMG_CACHE : (id === 'de' || id === 'fr' || id === 'bigde' || id === 'bigfr' || id === 'pack2000' || id === 'bigpack') ? PACK_CACHE : VERSION; } // bigde مع الحزم كمان: كان بيتخزن في كاش النسخة فبيتمسح مع كل تحديث وينزل تاني // fr لازم في نفس كاش الحزم: كاش النسخة بيتمسح مع كل تحديث
const relOf = (u) => String(u).replace(self.registration.scope, '');
self.addEventListener('message', (e) => {
  const d = e.data || {}; const port = d.port;
  if (d.type === 'WARM_ITEM' && Array.isArray(d.files)) {
    e.waitUntil((async () => {
      const c = await caches.open(itemCache(d.id)); let i = 0, ok = 0, done = 0; const total = d.files.length;
      const tick = async () => { try { const cls = await self.clients.matchAll(); for (const cl of cls) cl.postMessage({ type: 'ITEM_PROGRESS', id: d.id, done, total }); } catch { /* ignore */ } };
      await Promise.all(Array.from({ length: 4 }, async () => {
        while (i < total) {
          const u = './' + relOf(d.files[i++]);
          try { const hit = await c.match(u); if (!hit) { const r = await fetch(u); if (r && r.ok) { await c.put(u, r); ok++; } } } catch { /* المرة الجاية */ }
          done++; if (done % 3 === 0 || done === total) await tick();
        }
      }));
      if (port) port.postMessage({ type: 'WARM_ITEM', id: d.id, added: ok, total });
    })()); return;
  }
  if (d.type === 'ITEM_HAVE' && Array.isArray(d.files)) {
    e.waitUntil((async () => {
      const c = await caches.open(itemCache(d.id)); const have = []; let bytes = 0;
      // الحجم الحقيقي من الكاش نفسه، مش من المانيفست
      for (const f of d.files) { try { const hit = await c.match('./' + relOf(f)); if (hit) { have.push(relOf(f)); bytes += (await hit.clone().arrayBuffer()).byteLength; } } catch { /* ignore */ } }
      if (port) port.postMessage({ type: 'ITEM_HAVE', id: d.id, have, bytes });
    })()); return;
  }
  if (d.type === 'CLEAR_ITEM' && Array.isArray(d.files)) {
    e.waitUntil((async () => {
      const c = await caches.open(itemCache(d.id)); let n = 0;
      for (const f of d.files) { try { if (await c.delete('./' + relOf(f))) n++; } catch { /* ignore */ } }
      if (port) port.postMessage({ type: 'CLEAR_ITEM', id: d.id, removed: n });
    })()); return;
  }
});
self.addEventListener('activate', (e) => { e.waitUntil((async () => {
  // مش بنمسح النسخة القديمة غير لما نتأكد إن كاش النسخة الجديدة فيه الشل كله.
  // لو الجديد ناقص، القديم يفضل مكانه والأوفلاين يفضل شغال بدل ما يبقى فيه فراغ.
  try {
    // بنمسح كل كاش النسخ القديمة دايمًا. الشرط القديم (نمسح بس لو الشل الجديد كامل) كان بيسيب
    // كاش قديم فيه ملفات اتشالت، فالجهاز يفضل يطلبها ويرجع 404.
    const ks = await caches.keys();
    await Promise.all(ks.filter((k) => k.startsWith('next-') && k !== VERSION).map((k) => caches.delete(k)));
    // ونظّف من كاش النسخة الحالية أي ملف مش في المانيفست الحالي (بقايا نسخة سابقة).
    const c = await caches.open(VERSION);
    const keep = new Set(SHELL.map((u) => relOf(new URL(u, self.registration.scope).href)));
    for (const req of await c.keys()) {
      const rel = relOf(req.url);
      if (rel && !keep.has(rel) && !rel.startsWith('assets/') && !rel.startsWith('data/packs/') && !rel.includes('/__share/')) await c.delete(req).catch(() => {});
    }
  } catch { /* ignore */ }
  await self.clients.claim();
})()); });
// شبكة أولاً بحد أقصى للانتظار: لو الشبكة اتأخرت (أو الصفحة اتحاصرت وقت تحديث) بنرجع للنسخة المخزنة
// بدل ما نستنى دقيقة كاملة على شاشة «بنحضّر الصفحة».
const NET_MS = 2500; // لو الشبكة اتأخرت أكتر من كده بنخدم النسخة المخزنة بدل ما نعلّق الشاشة
function netFirst(req, ms = NET_MS) {
  return new Promise((resolve, reject) => {
    let done = false;
    const t = setTimeout(() => { if (!done) { done = true; reject(new Error('timeout')); } }, ms);
    fetch(req, { cache: 'no-cache' }).then((res) => { if (done) return; done = true; clearTimeout(t); resolve(res); },
      (err) => { if (done) return; done = true; clearTimeout(t); reject(err); });
  });
}
// «شارك إلى كلمة»: الملفات بتيجي POST على ./share. بنحفظها في كاش مؤقت، وبعدها بنحوّل المستخدم
// للتطبيق بـ?shared=<id> وهو اللي يفتح المستند. لو المتصفح مش بيدعم المشاركة، الراوت ده ما بيتنادىش أصلًا.
const SHARE_CACHE = 'kalima-share-1';
async function handleShare(req) {
  try {
    const fd = await req.formData();
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const c = await caches.open(SHARE_CACHE);
    const list = []; let i = 0;
    for (const [, v] of fd.entries()) {
      if (v && typeof v === 'object' && typeof v.name === 'string' && typeof v.arrayBuffer === 'function') {
        const buf = await v.arrayBuffer();
        if (!buf.byteLength) continue;
        await c.put('/__share/' + id + '/' + i, new Response(buf, { headers: { 'content-type': v.type || 'application/octet-stream' } }));
        list.push({ i, name: v.name, type: v.type || '' });
        i++;
      }
    }
    await c.put('/__share/' + id + '/list.json', new Response(JSON.stringify(list), { headers: { 'content-type': 'application/json' } }));
    // نضّف المشاركات القديمة: واحدة بس اللي بتتحفظ.
    const ks = await c.keys();
    for (const k of ks) { const path = new URL(k.url).pathname; if (path.indexOf('/__share/') >= 0 && path.indexOf('/__share/' + id + '/') < 0) await c.delete(k).catch(() => {}); }
    const q = new URLSearchParams({ shared: id });
    const text = String(fd.get('text') || ''); const url = String(fd.get('url') || ''); const title = String(fd.get('title') || '');
    if (text) q.set('text', text); if (url) q.set('url', url); if (title) q.set('title', title);
    return Response.redirect(new URL('./?' + q.toString() + '#/scan', self.registration.scope).toString(), 303);
  } catch (err) {
    return Response.redirect(new URL('./?app=1#/scan', self.registration.scope).toString(), 303);
  }
}

self.addEventListener('fetch', (e) => {
  const __u = new URL(e.request.url);
  if (e.request.method === 'POST' && __u.pathname.endsWith('/share')) { e.respondWith(handleShare(e.request)); return; }
  const req = e.request; if (req.method !== 'GET') return; const url = new URL(req.url);
  if (!/^https?:$/.test(url.protocol)) return; // blob:/data: مش بتاعتنا — لو دخلت هنا الصورة بتتكسر
  // موديل التصحيح بيتحمّل من سيرفر الموديل (خارج الموقع): بنمرّره على كاشنا (kalima-ai-1) عشان
  // زرار «امسح» يمسح كل بايت فعلاً، والتحميل التاني يبقى من الجهاز.
  if (/(^|\.)beinglost2\.workers\.dev$/.test(url.hostname) || /(^|\.)huggingface\.co$/.test(url.hostname) || /cdn-lfs/.test(url.hostname)) {
    e.respondWith(caches.open(AI_CACHE).then(async (c) => {
      const hit = await c.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res && res.ok) { try { await c.put(req, res.clone()); } catch { /* الكوتا أو الملف كبير */ } }
      return res;
    }).catch(() => fetch(req)));
    return;
  }
  if (url.origin === location.origin) {
    if (url.pathname.includes('/models/')) { e.respondWith(caches.open(AI_CACHE).then((c) => c.match(req).then((hit) => hit || fetch(AI_RELEASE + url.pathname.split('/').pop(), { mode: 'cors' }).then((res) => { if (res && res.ok) c.put(req, res.clone()); return res; })))); return; }
    if (url.pathname.includes('/assets/ocr/')) { e.respondWith(caches.open(OCR_CACHE).then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; })))); return; } // OCR engine + language data: cache after first use so scanning works offline
    if (url.pathname.includes('/assets/words/')) { e.respondWith(caches.open(IMG_CACHE).then((c) => c.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => { if (res && res.ok) c.put(req, res.clone()); return res; })))); return; }
    if (req.mode === 'navigate') {
      // Pages: always try the network first so a returning device never boots an old shell.
      e.respondWith(netFirst(req).then((res) => {
        if (res && res.ok && /(\/|\/index\.html)$/.test(url.pathname)) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put('./index.html', copy)).catch(() => {}); } // صفحات ثابتة تانية ما تدخلش مكان شل التطبيق في الكاش
        return res;
      }).catch(() => caches.match('./index.html').then((hit) => hit || caches.match(req, { ignoreSearch: true }))));
      return;
    }
    // الباكدجات (قاموس الألماني) في كاش مستقل: بعد أول تحميل بتتخدم من الجهاز على طول، والتحديث بيجي في الخلفية.
    if (url.pathname.includes('/data/packs/')) {
      e.respondWith((async () => {
        const c = await caches.open(PACK_CACHE);
        const hit = await c.match(req);
        if (hit) { fetch(req, { cache: 'reload' }).then((r) => { if (r && r.ok) c.put(req, r.clone()); }).catch(() => {}); return hit; }
        const res = await fetch(req);
        if (res && res.ok) { const copy = res.clone(); c.put(req, copy).catch(() => {}); }
        return res;
      })());
      return;
    }
    // App files: network first, cache as the offline copy. No more stale app.js after a deploy.
    // cache: 'no-cache' makes the browser revalidate with the server instead of reusing its own
    // 10-minute HTTP copy, so a fresh deploy is picked up on the next load, not ten minutes later.
    // ملفات التطبيق: مهلة أطول (٨ ثواني) عشان الشبكة البطيئة ما ترجعش نسخة قديمة،
    // والرجوع للكاش بالمطابقة بالظبط مش بالبحث المتساهل، فأي نسخة قديمة ما تتخدمش بالغلط.
    e.respondWith(netFirst(req, 8000).then((res) => {
      if (res && res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {}); }
      // ملف مش موجود (404): نشيل أي نسخة مخزنة منه، عشان ما تفضلش تترجع للأبد.
      else if (res && res.status === 404) { caches.open(VERSION).then((c) => c.delete(req)).catch(() => {}); }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || caches.match(req, { ignoreSearch: true })).then((hit) => hit || Response.error())));
  }
});

self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'كلمة', { body: d.body || '', icon: './icons/icon-192.png', badge: './icons/icon-192.png', dir: 'rtl', lang: 'ar', data: { url: d.url || './' } }));
});
// الدوس على الإشعار بيفتح التطبيق على الصفحة المطلوبة — حتى لو التطبيق مفتوح في تاب تاني (كان بيكتفي بالتركيز).
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil((async () => {
    const cs = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    const c = cs.find((x) => x.url.includes('/vocab-next/'));
    if (c) {
      try { await c.navigate(url); } catch { try { c.postMessage({ kalima: 'go', url }); } catch { /* ignore */ } }
      try { await c.focus(); } catch { /* ignore */ }
      return;
    }
    await clients.openWindow(url);
  })());
});
