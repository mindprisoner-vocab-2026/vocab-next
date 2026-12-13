// تغطية أساسية لصفحة «امسح/الصق نص» — قبل أي تقسيم للملف، لازم يكون فيه اختبار يمسك الكسر.
const { test, expect } = require('@playwright/test');
const { prepare, openApp } = require('./helpers');

test('صفحة النص: بتفتح، فيها خانة لصق، ومن غير أخطاء', async ({ page }) => {
  await prepare(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e && e.message ? e.message : e)));
  await openApp(page, '#/scan');
  const box = page.locator('textarea.input').first();
  await expect(box).toBeVisible({ timeout: 25000 });
  await expect(box).toBeEditable();
  // الصفحة فيها زرار يعمل حاجة بالنص (مش بس خانة فاضية)
  const buttons = await page.locator('#app button').count();
  expect(buttons, 'الصفحة فاضية من الأزرار').toBeGreaterThan(0);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('صفحة النص: لصق نص عربي بيبدأ التحليل من غير ما الصفحة تقع', async ({ page }) => {
  await prepare(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e && e.message ? e.message : e)));
  await openApp(page, '#/scan');
  const box = page.locator('textarea.input').first();
  await expect(box).toBeVisible({ timeout: 25000 });
  await box.fill('الطالب بيذاكر كل يوم عشان ينجح في الامتحان.');
  await page.waitForTimeout(2500);
  const text = (await page.locator('#app').innerText()) || '';
  expect(text.length, 'الصفحة فضيت بعد اللصق').toBeGreaterThan(50);
  expect(errors, errors.join('\n')).toEqual([]);
});
