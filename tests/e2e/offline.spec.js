// أوفلاين حقيقي: بنحمّل التطبيق مرة واحدة، بعدين بنقطع الشبكة تمامًا من المتصفح
// ونتأكد إن الرد بيفتح من الكاش (service worker) مش من السيرفر.
// ملاحظة: الاختبارات التانية بتقفل الـservice worker عشان تبقى حتمية،
// فالملف ده بيفتحه لنفسه بس (test.use تحت).
const { test, expect } = require('@playwright/test');
const { prepare, openApp, seedWords } = require('./helpers');

test.use({ serviceWorkers: 'allow' });

// ويب كيت في Playwright ما بيعرفش يعمل reload/تنقل والشبكة مقطوعة («WebKit encountered an internal error»)،
// وفايرفوكس بيرفض التنقل أصلًا (NS_ERROR_OFFLINE) — الاتنين مشاكل في محاكاة الأوفلاين مش في التطبيق.
// الاختبارين بيشتغلوا على كروم (وفايرفوكس بطريقة route). الـbidi شغال على التلاتة.
test.skip(({ browserName }) => browserName === 'webkit', 'webkit: مفيش محاكاة أوفلاين للتنقل في Playwright');

// صفحة التطبيق عليها CSP بيمنع eval، فـwaitForFunction مش شغال هنا (بيسلسل الدالة كنص).
// بنعمل الاستنى من بره: بنسأل الصفحة بـevaluate كل ربع ثانية.
async function waitUntil(fn, timeout = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await fn()) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

// فايرفوكس بيرفض page.reload وهو أوفلاين (NS_ERROR_OFFLINE) وبيروح للسيرفر على طول بدل الـservice worker.
// الحل اللي بيشتغل في التلاتة: نفتح تاب جديد في نفس الـcontext — الـservice worker مسجّل على الأصل،
// فأول ما التاب يطلب الصفحة الـSW بيخدمها من الكاش.
// طريقة قطع الشبكة بتختلف بين المحركات:
// • كروم/ويب كيت: context.setOffline + إعادة تحميل عادية، والـservice worker بيخدم من الكاش.
// • فايرفوكس: setOffline بيمنع التنقل نفسه (NS_ERROR_OFFLINE) قبل ما يوصل للـSW.
//   فبنستخدم قطع الطلبات (route) بتاب جديد — وده شغال في فايرفوكس.
async function reopenOffline(context, page, engine) {
  const origin = new URL(page.url()).origin;
  if (engine === 'firefox') {
    const p2 = await context.newPage();
    await p2.route('**/*', (r) => r.abort());
    await p2.goto(origin + '/', { waitUntil: 'domcontentloaded' });
    return p2;
  }
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  return page;
}

// بنستنى الـservice worker يبقى متحكم في الصفحة، وبعدين نتأكد إن الأب شل اتخزن فعلًا.
async function waitForShell(page) {
  const controlled = await waitUntil(() => page.evaluate(() => !!(navigator.serviceWorker && navigator.serviceWorker.controller)));
  expect(controlled, 'الـservice worker ما مسكش الصفحة').toBe(true);
  const cached = await waitUntil(() => page.evaluate(async () => {
    if (!window.caches) return false;
    const keys = await caches.keys();
    for (const k of keys) {
      const c = await caches.open(k);
      if ((await c.match('/index.html')) || (await c.match('/'))) return true;
    }
    return false;
  }));
  expect(cached, 'الأب شل ما اتخزنش في الكاش').toBe(true);
}

test('أوفلاين: الرئيسية وكلماتي وتقدّمي وكارت كلمة محفوظة بيفتحوا والشبكة مقطوعة', async ({ page, context }) => {
  await prepare(page);
  await openApp(page);
  await seedWords(page);
  await waitForShell(page);
  // زيارة واحدة لكل صفحة في وجود الشبكة (زي أي مستخدم بيستخدم التطبيق الأول)
  for (const h of ['#/mywords', '#/progress', '#/word/book', '#/']) {
    await page.evaluate((x) => { location.hash = x; }, h);
    await page.waitForTimeout(700);
  }

  // ✂️ قطع الشبكة خلاص (التاب الجديد بيتفتح بكل الطلبات مقطوعة)
  // ١) فتح كامل من غير شبكة: لازم الـservice worker يخدم الصفحة
  page = await reopenOffline(context, page, test.info().project.name);
  await page.waitForSelector('#app', { state: 'attached', timeout: 30000 });
  // البوت من الكاش بياخد لحظة، فبنستنى المحتوى بدل ما نقراه مرة واحدة.
  const homeOk = await waitUntil(() => page.evaluate(() => ((document.querySelector('#app') || {}).innerText || '').trim().length > 20), 30000);
  expect(homeOk, 'الرئيسية طلعت فاضية من غير شبكة').toBe(true);

  // ٢) كلماتي
  await page.evaluate(() => { location.hash = '#/mywords'; });
  // صفحة «كلماتي» بتعرض القوايم (والقايمة فيها الكلمات)، فبندوّر على اسم القايمة اللي اتعملت.
  const sawList = await waitUntil(() => page.evaluate(() => ((document.querySelector('#app') || {}).innerText || '').includes('اختبار آلي')), 25000);
  expect(sawList, 'صفحة كلماتي مش لاقية القايمة المحفوظة من غير شبكة: ' + ((await page.locator('#app').innerText()) || '').slice(0, 120)).toBe(true);

  // ٣) تقدّمي
  await page.evaluate(() => { location.hash = '#/progress'; });
  const progOk = await waitUntil(() => page.evaluate(() => ((document.querySelector('#app') || {}).innerText || '').trim().length > 20), 25000);
  expect(progOk, 'صفحة تقدّمي طلعت فاضية من غير شبكة').toBe(true);

  // ٤) كارت كلمة محفوظة: المعنى العربي لازم يظهر (مش سبينر ولا صفحة فاضية)
  await page.evaluate(() => { location.hash = '#/word/book'; });
  const sawAr = await waitUntil(() => page.evaluate(() => ((document.querySelector('#app') || {}).innerText || '').includes('كتاب')), 25000);
  expect(sawAr, 'كارت الكلمة مش لاقي المعنى العربي من غير شبكة: ' + ((await page.locator('#app').innerText()) || '').slice(0, 120)).toBe(true);
});

test('أوفلاين: التمرين بيفتح ويطلع سؤال من غير شبكة', async ({ page, context }) => {
  await prepare(page);
  await openApp(page);
  await seedWords(page);
  await waitForShell(page);
  await page.evaluate(() => { location.hash = '#/quiz'; });
  await page.waitForTimeout(800);
  await page.evaluate(() => { location.hash = '#/'; });
  await page.waitForTimeout(600);

  page = await reopenOffline(context, page, test.info().project.name);
  await page.waitForSelector('#app', { state: 'attached', timeout: 30000 });

  await page.evaluate(() => { location.hash = '#/quiz'; });
  // التمرين بيبني الأسئلة من المخزن المحلي، فالمفروض يطلع سؤال أو زرار بدء
  await expect(page.locator('#app')).toContainText(/سؤال|ابدأ|تمرين|مراجعة|اختار/, { timeout: 25000 });
  const body = (await page.locator('#app').innerText()) || '';
  expect(body, 'صفحة التمرين من غير شبكة مش فيها أي محتوى').not.toMatch(/^\s*$/);
});
