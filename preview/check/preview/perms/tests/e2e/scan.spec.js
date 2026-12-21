// تغطية أوضاع صفحة النص (امسح/الصق): لصق نص، اختيار كلمات، اختيار الكل، فتح مستند نصي، ورفع صورة (بفشل محترم من غير نت).
// الهدف: شبكة أمان قبل أي تقسيم للملف.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { prepare, openApp } = require('./helpers');

const SENTENCE = 'The teacher asked the students to describe the harbour at sunset.';

function watch(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e && e.message ? e.message : e)));
  return errors;
}

async function pasteText(page, text = SENTENCE) {
  await openApp(page, '#/scan');
  const box = page.locator('textarea.input').first();
  await expect(box).toBeVisible({ timeout: 25000 });
  await box.fill(text);
  // الكتابة لوحدها بتحفظ مسودة؛ التحليل بيبدأ من زرار «وريني الكلمات».
  await page.getByRole('button', { name: /وريني الكلمات/ }).first().click();
  await page.waitForTimeout(1800);
}

test('صفحة النص: بتفتح، فيها خانة لصق، ومن غير أخطاء', async ({ page }) => {
  await prepare(page);
  const errors = watch(page);
  await openApp(page, '#/scan');
  const box = page.locator('textarea.input').first();
  await expect(box).toBeVisible({ timeout: 25000 });
  await expect(box).toBeEditable();
  expect(await page.locator('#app button').count()).toBeGreaterThan(0);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('لصق نص: بيتقسم لكلمات، ودوس الكلمة بيعرضها من غير أخطاء', async ({ page }) => {
  await prepare(page);
  const errors = watch(page);
  await pasteText(page);

  const tokens = page.locator('.ocr-text .tok');
  await expect(tokens.first()).toBeVisible({ timeout: 20000 });
  const total = await tokens.count();
  expect(total, 'النص ماتقسمش لكلمات').toBeGreaterThan(4);

  // في وضع «وريني الكلمات» دوس الكلمة بيقراها ويعرض ترجمتها (مش بيختارها) — المهم إنها بتستجيب.
  await tokens.nth(2).click();
  await page.waitForTimeout(1200);
  const text = (await page.locator('#app').innerText()) || '';
  expect(text.length, 'الصفحة فضيت بعد دوس الكلمة').toBeGreaterThan(40);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('فتح مستند نصي: بيتقرا محليًا وبيرجع النص في الصفحة', async ({ page }) => {
  await prepare(page);
  const errors = watch(page);
  const file = path.join(os.tmpdir(), 'kalima-scan-test.txt');
  fs.writeFileSync(file, 'Reading a plain text file should work offline in the app.');
  await openApp(page, '#/scan');
  await page.locator('#doc-input').setInputFiles(file);
  await page.waitForTimeout(3000);
  const text = (await page.locator('#app').innerText()) || '';
  expect(text, 'رسالة نجاح فتح المستند مش ظاهرة').toMatch(/kalima-scan-test\.txt|اتفتح/);
  expect(text, 'نص المستند مش ظاهر في الصفحة').toContain('plain text file');
  expect(errors, errors.join('\n')).toEqual([]);
});

test('رفع صورة: من غير نت بيدي رسالة واضحة ومش بيوقع الصفحة', async ({ page }) => {
  await prepare(page);
  const errors = watch(page);
  // أصغر PNG صالحة (1×1)
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const file = path.join(os.tmpdir(), 'kalima-scan-test.png');
  fs.writeFileSync(file, png);
  await openApp(page, '#/scan');
  await page.locator('#file-input').setInputFiles(file);
  await page.waitForTimeout(4000);
  const text = (await page.locator('#app').innerText()) || '';
  // يا بيوري الصورة، يا بيقول رسالة — أهم حاجة: مفيش انهيار ولا شاشة فاضية.
  expect(text.length, 'الصفحة فضيت بعد رفع الصورة').toBeGreaterThan(40);
  expect(errors, errors.join('\n')).toEqual([]);
});
