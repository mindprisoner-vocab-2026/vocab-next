// صفحة الدخول: ممنوع أي مفتاح ترجمة خام (cm.*) يلمع في الشاشة قبل ما القاموس الكامل يوصل.
// الاختبار بيبطّئ ملف القاموس عمدًا عشان يوسّع نافذة اللمعان دي، وبيراقب النص طول الوقت.
const { test, expect } = require('@playwright/test');
const { prepare, openApp } = require('./helpers');

test('صفحة الدخول: مفيش مفاتيح خام بتلمع قبل الترجمة', async ({ page }) => {
  await prepare(page);
  // القاموس الكامل بيتأخر ١٢٠٠ مللي: من غير الإصلاح كانت المفاتيح بتظهر في النافذة دي.
  await page.route('**/i18n/ar.js', async (route) => {
    await new Promise((r) => setTimeout(r, 1200));
    return route.continue();
  });
  await openApp(page, '#/friends');

  let leaked = '';
  for (let i = 0; i < 30; i++) {
    const txt = await page.locator('#app').innerText().catch(() => '');
    const m = txt.match(/cm\.[a-z_]+/);
    if (m) { leaked = m[0]; break; }
    await page.waitForTimeout(120);
  }
  expect(leaked, 'مفتاح ترجمة خام ظهر على الشاشة: ' + leaked).toBe('');

  // وفي الآخر الصفحة بقت مترجمة فعلاً (زرار دخول/تسجيل عربي)
  const txt = await page.locator('#app').innerText();
  expect(txt.length, 'صفحة الدخول فاضية').toBeGreaterThan(40);
  expect(txt, 'النص لسه فيه مفاتيح').not.toMatch(/cm\.[a-z_]+/);
});
