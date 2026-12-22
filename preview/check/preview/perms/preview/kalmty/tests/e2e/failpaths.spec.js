// مسارات الفشل: بنفشّل الكتابة على الجهاز عمدًا ونتأكد إن المستخدم بيشوف رسالة، وإن حالته مش بتعلّق.
const { test, expect } = require('@playwright/test');
const { prepare, openApp, seedWords, breakWrites, toastText, DEFAULT_WORDS } = require('./helpers');

test('ملاحظة: لو الحفظ فشل، رسالة فشل واضحة بتظهر للمستخدم', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  await seedWords(page, DEFAULT_WORDS, 'قايمة الفشل');
  await page.goto('./#/word/book', { waitUntil: 'domcontentloaded' });
  await page.locator('details.notes').first().waitFor({ timeout: 25000 });
  // بلوك الملاحظة بيفتح بخانة كتابة بعد زرار «أضف ملاحظة» (الزرار اسمه مختلف حسب حالة الكلمة).
  await page.evaluate(() => { document.querySelectorAll('details.notes').forEach((d) => { d.open = true; }); });
  await page.locator('details.notes button').first().click({ timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(400);
  await breakWrites(page);
  await page.evaluate(() => {
    const ta = document.querySelector('details.notes textarea');
    ta.value = 'ملاحظة مش هتتحفظ';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(1500);
  const toast = await toastText(page);
  expect(toast, 'مفيش رسالة فشل للمستخدم').toContain('مش قادر');
  // ملاحظة للتقارير: بنسجّل حالة الخانة بعد الفشل (مش شرط نجاح للاختبار).
  const still = await page.evaluate(() => { const t = document.querySelector('details.notes textarea'); return t ? t.value : null; });
  console.log('NOTE_FIELD_AFTER_FAIL=' + JSON.stringify(still));
});

test('قايمة مستوردة: لو الإضافة فشلت، رسالة بتظهر والزرار بيرجع يشتغل', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  const b64 = await page.evaluate(() => {
    const data = { n: 'قايمة مستوردة', t: ['book', 'pen', 'table', 'river'] };
    const bytes = new TextEncoder().encode(JSON.stringify(data));
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_');
  });
  await page.goto('./#/import?d=' + b64, { waitUntil: 'domcontentloaded' });
  const addBtn = page.locator('button.btn.primary.wide.big').first();
  await expect(addBtn).toBeVisible({ timeout: 25000 });
  await breakWrites(page);
  await addBtn.click();
  await page.waitForTimeout(1500);
  const toast = await toastText(page);
  expect(toast, 'مفيش رسالة فشل للمستخدم').toContain('مش قادر');
  expect(await addBtn.isDisabled(), 'الزرار فضل مقفول بعد الفشل').toBe(false);
});

test('نتيجة تمرين: لو الحفظ فشل، رسالة بتظهر والمستخدم بيخرج من التمرين', async ({ page }) => {
  test.slow();
  await prepare(page);
  await openApp(page);
  await seedWords(page, DEFAULT_WORDS, 'قايمة التمرين');
  await page.goto('./#/practice', { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);
  await page.locator('.practice-hero .btn.primary').first().click({ timeout: 25000 });
  await page.locator('.q-card').first().waitFor({ timeout: 25000 });
  await breakWrites(page);
  const startUrl = page.url();
  let sawResults = false;
  for (let i = 0; i < 20; i++) {
    const opt = page.locator('.q-card .option').first();
    if (await opt.count()) await opt.click().catch(() => {});
    // سؤال الكتابة: الخانة الفاضية مابقتش إجابة (ما بتتسجّلش وما بتنقّلش)، فلازم نكتب حاجة الأول.
    const box = page.locator('.q-card input.input').first();
    if (await box.count()) await box.fill('x').catch(() => {});
    await page.locator('.q-card .btn.primary').last().click({ timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(350);
    const next = page.locator('#next-btn');
    if (await next.count()) { await next.click({ timeout: 5000 }).catch(() => {}); await page.waitForTimeout(250); }
    if (await page.locator('.results').count()) { sawResults = true; break; }
  }
  expect(sawResults, 'التمرين مخلصش، فمش عرفنا نختبر حفظ النتيجة').toBe(true);
  await page.locator('.results .btn').last().click({ timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const toast = await toastText(page);
  expect(toast, 'مفيش رسالة إن النتيجة ما اتحفظتش').toContain('ما اتحفظتش');
  expect(page.url(), 'المستخدم فضل عالق في صفحة النتيجة').not.toBe(startUrl);
});
