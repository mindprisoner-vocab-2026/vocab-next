const { test, expect } = require('@playwright/test');

// الزائر الجديد بيشوف صفحة تعريفية الأول، والتطبيق بيركب بعد «افتح التطبيق».
// CI بيشتغل ببروفايل نضيف، فبنعدّي الصفحة دي في كل اختبار.
// الروابط نسبية (./) عشان تتحل على baseURL بتاع المشروع (/vocab-next/) مش على جذر الدومين.
// صفحة الكلمة عنوانها h2 (.word-title) مش h1، وفيه أكتر من زرار «افتح التطبيق» في الصفحة التعريفية.
async function openApp(page, hash = '') {
  await page.goto('./', { waitUntil: 'domcontentloaded' });
  const cta = page.getByRole('link', { name: /افتح التطبيق/ }).first();
  if (await cta.count()) { await cta.click(); await page.waitForTimeout(1200); }
  if (hash) { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(2500); }
}

function watchErrors(page) {
  const errors = [];
  // 401 لزائر مش مسجل طبيعي (سوبابيز بترفض الطلبات المحمية)، ومش عيب في الصفحة.
  // كان بيخلّي فحص اللايف يفشل كل نشر من غير ما يكون فيه باج حقيقي.
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text()) && !/401/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}

test('الزائر الجديد: صفحة تعريفية عربية وبعدها التطبيق', async ({ page }) => {
  await page.goto('./', { waitUntil: 'domcontentloaded' });
  const cta = page.getByRole('link', { name: /افتح التطبيق/ }).first();
  await expect(cta).toBeVisible({ timeout: 20000 });
  await cta.click();
  await expect(page.locator('#app input').first()).toBeVisible({ timeout: 20000 });
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl', { timeout: 20000 });
  const styled = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(styled).not.toBe('rgba(0, 0, 0, 0)');
});

test('البحث: كتابة كلمة بتوصل لصفحة الكلمة', async ({ page }) => {
  const errors = watchErrors(page);
  await openApp(page);
  const box = page.locator('#app input').first();
  await box.fill('collaboration');
  await box.press('Enter');
  await page.waitForSelector('.word-title', { timeout: 10000 }).catch(async () => {
    await page.getByRole('button', { name: /^ابحث$/ }).first().click({ timeout: 5000 }).catch(() => {});
  });
  await expect(page.locator('.word-title').first()).toContainText('collaboration', { timeout: 25000 });
  expect(errors, errors.join('\n')).toEqual([]);
});

test('صفحة كلمة: العنوان والمعاني والاتجاه', async ({ page }) => {
  await openApp(page, '#/word/collaboration');
  await expect(page.locator('.word-title').first()).toContainText('collaboration', { timeout: 25000 });
  // «الشرح بالإنجليزي» بيعتمد على تعريف القاموس من الشبكة، فمكانه في tests/e2e (بيانات محفوظة وحتمية)
  // مش في الاختبار الحي: شبكة CI بتخلي الاختبار يفشل من غير ما يكون فيه عيب في التطبيق.
  expect(await page.evaluate(() => document.documentElement.dir)).toBe('rtl');
  const body = (await page.locator('#app').innerText()) || '';
  expect(body.length, 'صفحة الكلمة فاضية').toBeGreaterThan(40);
});

test('إضافة كلمة لقايمة', async ({ page }) => {
  await openApp(page, '#/word/collaboration');
  const add = page.getByRole('button', { name: /ضيف لقايمة/ }).first();
  await expect(add).toBeVisible({ timeout: 25000 });
  await add.click();
  await expect(page.locator('.modal[role="dialog"]').first()).toBeVisible({ timeout: 15000 });
});

const ROUTES = [['قوايمي', '#/lists'], ['مراجعة', '#/review'], ['تمرين', '#/quiz'], ['تقدّمي', '#/progress'], ['أصحاب', '#/friends'], ['حساب', '#/account']];
for (const [name, hash] of ROUTES) {
  test('مسار: ' + name, async ({ page }) => {
    const errors = watchErrors(page);
    await openApp(page, hash);
    await expect(page.locator('#app, main').first()).toBeVisible({ timeout: 20000 });
    const txt = (await page.evaluate(() => document.body.innerText || '')).trim();
    expect(txt.length, 'الصفحة فاضية: ' + name).toBeGreaterThan(40);
    expect(errors, errors.join('\n')).toEqual([]);
  });
}

test('الـservice worker مسجّل', async ({ page }) => {
  await openApp(page);
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.getRegistrations().then((r) => r.length > 0), null, { timeout: 25000 });
});
