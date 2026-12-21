// أدوات مشتركة لكل اختبارات tests/e2e.
// القاعدة: كل اختبار بيبدأ من جهاز نضيف، ومفيش أي طلب برّه السيرفر المحلي إلا لو الاختبار بيحط ستَب بنفسه.
const OFFLINE_ITEMS = { shell: true, images: false, de: false, pack2000: false, bigpack: false, model: false };

// بيمنع طلبات النت (سوبابيز، جوجل، القواميس) عشان الاختبار يبقى حتمي ومش بيعتمد على شبكة.
async function blockNetwork(page) {
  await page.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith('http://127.0.0.1') || u.startsWith('http://localhost') || u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
    return route.abort();
  });
}

// موافقة «من غير نت» بتتخطى عشان مفيش مودال بيقف في نص الاختبار.
async function prepare(page, { network = false } = {}) {
  await page.addInitScript((items) => {
    try {
      localStorage.setItem('kalima-offline-consent', 'no');
      localStorage.setItem('kalima-offline-items', JSON.stringify(items));
    } catch (e) { /* التخزين مقفول */ }
  }, OFFLINE_ITEMS);
  if (!network) await blockNetwork(page);
}

// الزائر الجديد بيشوف صفحة تعريفية الأول، وبعدها التطبيق بيركب.
async function openApp(page, hash = '') {
  await page.goto('./', { waitUntil: 'domcontentloaded' });
  const cta = page.getByRole('link', { name: /افتح التطبيق/ }).first();
  if (await cta.count()) { await cta.click().catch(() => {}); await page.waitForTimeout(800); }
  if (hash) await page.evaluate((h) => { location.hash = h; }, hash);
  await page.waitForSelector('#app', { state: 'attached', timeout: 25000 });
  await page.waitForTimeout(400);
}

// بذرة بيانات حتمية من غير أي شبكة: كلمات + قايمة.
async function seedWords(page, rows = DEFAULT_WORDS, listName = 'اختبار آلي') {
  return page.evaluate(async ({ rows, listName }) => {
    const s = await import('/js/store.js');
    for (const [term, short_ar, def_en] of rows) {
      await s.saveWord({ term, meanings: [{ pos: 'noun', def_en, short_ar, examples: [] }] });
    }
    const L = await s.createList(listName);
    await s.addTermsToList(L.id, rows.map((r) => r[0]));
    return { listId: L.id };
  }, { rows, listName });
}

const DEFAULT_WORDS = [
  ['book', 'كتاب', 'a set of printed pages'],
  ['pen', 'قلم', 'a tool for writing'],
  ['table', 'طاولة', 'a piece of furniture'],
  ['river', 'نهر', 'a large stream of water'],
  ['pepper', 'فلفل', 'a spice made from dried berries'],
];

// بيكسر أي كتابة على IndexedDB (زي امتلاء المساحة) عشان نتأكد إن المستخدم بيشوف رسالة.
const BREAK_IDB = () => {
  IDBObjectStore.prototype.put = function () { throw new DOMException('quota', 'QuotaExceededError'); };
};

async function breakWrites(page) {
  await page.evaluate(BREAK_IDB);
}

async function toastText(page) {
  return page.evaluate(() => {
    const box = document.getElementById('toasts') || document.querySelector('[role=status]');
    return ((box && box.innerText) || '').trim();
  });
}

module.exports = { prepare, openApp, seedWords, breakWrites, toastText, blockNetwork, DEFAULT_WORDS, OFFLINE_ITEMS };
