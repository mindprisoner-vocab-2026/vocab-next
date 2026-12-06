const { test, expect } = require('@playwright/test');

// أي خطأ JS في الكونسول بيفشّل الاختبار: أغلب أعطال النشر بتظهر هنا الأول.
function watchErrors(page) {
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}

test('الصفحة الرئيسية بتفتح عربي RTL ومن غير أخطاء JS', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.getByRole('button', { name: /ابحث/ }).first()).toBeVisible();
  const styled = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(styled).not.toBe('rgba(0, 0, 0, 0)');
  expect(errors, errors.join('\n')).toEqual([]);
});

test('البحث بيفتح صفحة كلمة بمعنى إنجليزي', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const box = page.locator('input[type="search"], input[placeholder]').first();
  await box.fill('collaboration');
  await box.press('Enter');
  await expect(page).toHaveURL(/#\/word\//, { timeout: 20000 });
  await expect(page.getByRole('heading', { level: 1 })).toContainText('collaboration');
  await expect(page.getByText('الشرح بالإنجليزي').first()).toBeVisible({ timeout: 20000 });
  expect(errors, errors.join('\n')).toEqual([]);
});

test('صفحة كلمة مباشرة: العنوان والمعاني والاتجاه', async ({ page }) => {
  await page.goto('/#/word/collaboration', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { level: 1 })).toContainText('collaboration', { timeout: 20000 });
  await expect(page.getByText('المعنى ١').first()).toBeVisible({ timeout: 20000 });
  const dir = await page.evaluate(() => document.querySelector('html').getAttribute('dir'));
  expect(dir).toBe('rtl');
});

test('واجهة عربية: مفاتيح التنقل من غير حروف لاتينية', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const labels = await page.evaluate(() => {
    const nav = document.querySelector('nav') || document.body;
    const out = [];
    nav.querySelectorAll('a, button').forEach((el) => {
      const t = (el.innerText || '').trim();
      if (!t) return;
      if (el.closest('[dir="ltr"], [lang="en"]')) return;
      out.push(t);
    });
    return out;
  });
  const latin = labels.filter((t) => /[A-Za-z]{3,}/.test(t));
  expect(latin, 'نصوص لاتينية في واجهة عربية: ' + latin.join(' | ')).toEqual([]);
});

test('الـservice worker مسجّل والصفحة شغالة أوفلاين', async ({ page, context }) => {
  await page.goto('/', { waitUntil: 'load' });
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.getRegistrations().then((r) => r.length > 0), null, { timeout: 30000 });
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await context.setOffline(false);
});

// ---- المسارات الحرجة: كل واحد لازم يفتح من غير خطأ JS ----
const ROUTES = [
  ['الرئيسية', '/'],
  ['قوايمي', '/#/lists'],
  ['مراجعة', '/#/review'],
  ['تمرين', '/#/quiz'],
  ['تقدّمي', '/#/progress'],
  ['حساب', '/#/account'],
  ['أصحاب', '/#/friends'],
];

for (const [name, path] of ROUTES) {
  test('المسار الحرجة: ' + name, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    // الصفحة لازم ترسم حاجة: عنوان أو محتوى نصي معتبر
    await expect(page.locator('main, #view, #app').first()).toBeVisible({ timeout: 20000 });
    const txt = (await page.evaluate(() => document.body.innerText || '')).trim();
    expect(txt.length, 'الصفحة فاضية: ' + name).toBeGreaterThan(40);
    expect(errors, errors.join('\n')).toEqual([]);
  });
}

test('إضافة كلمة لقايمة', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/#/word/collaboration', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { level: 1 })).toContainText('collaboration', { timeout: 20000 });
  await page.getByRole('button', { name: /ضيف لقايمة/ }).first().click();
  // يا إما شيت اختيار القايمة، يا إما توست تأكيد
  await expect(page.locator('[role="dialog"], .toast, .sheet, .modal').first()).toBeVisible({ timeout: 10000 });
  expect(errors, errors.join('\n')).toEqual([]);
});

test('صفحة الحساب بتعرض الدخول', async ({ page }) => {
  await page.goto('/#/account', { waitUntil: 'domcontentloaded' });
  const hasAuth = await page.evaluate(() => {
    const t = document.body.innerText || '';
    return !!document.querySelector('input[type="password"], input[type="email"]') || /دخول|تسجيل|حساب/.test(t);
  });
  expect(hasAuth).toBe(true);
});
