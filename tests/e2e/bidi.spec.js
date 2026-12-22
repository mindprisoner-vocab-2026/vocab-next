// bidi: واجهة عربية فيها نص إنجليزي وأرقام. المطلوب إن الاتجاه بيتعزل صح
// (الإنجليزي ltr والعربي rtl) وإن الترتيب ما بيتقلبش، والأرقام بتظهر عربي.
const { test, expect } = require('@playwright/test');
const { prepare, openApp, seedWords } = require('./helpers');

const styleOf = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return null;
  const cs = getComputedStyle(el);
  return { dir: cs.direction, bidi: cs.unicodeBidi, align: cs.textAlign, text: el.textContent || '' };
}, sel);

test('bidi: كارت الكلمة بيعزل الإنجليزي (ltr) عن العربي (rtl) والترتيب مش متقلب', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  await seedWords(page);
  await page.evaluate(() => { location.hash = '#/word/book'; });
  await page.waitForTimeout(2000);

  expect(await page.evaluate(() => document.documentElement.dir), 'واجهة عربية لازم تكون rtl').toBe('rtl');

  const en = await styleOf(page, '#app .en-def');
  const ar = await styleOf(page, '#app .short-ar');
  expect(en, 'التعريف الإنجليزي مش ظاهر في الكارت').not.toBeNull();
  expect(ar, 'المعنى العربي مش ظاهر في الكارت').not.toBeNull();

  expect(en.dir, 'التعريف الإنجليزي جوه واجهة عربية لازم يبقى ltr').toBe('ltr');
  expect(en.bidi, 'النص الإنجليزي لازم يبقى معزول (isolate) عشان النقط ما تقفزش').toBe('isolate');
  expect(ar.dir, 'المعنى العربي لازم يبقى rtl').toBe('rtl');

  // الترتيب نفسه: النص مقروء من أوله لآخره زي ما هو (مش معكوس حرف حرف)
  expect(en.text).toContain('a set of printed pages');
  expect(ar.text).toContain('كتاب');
});

test('bidi: البحث — كتابة كلمة إنجليزية بترجّع نتيجة لاتينية مش متقلبة ومش بتقلب العربي', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  await seedWords(page);
  await page.evaluate(() => { location.hash = '#/search'; });
  await page.waitForTimeout(1500);

  const box = await page.evaluate(() => {
    const el = document.querySelector('#app input[type="search"], #app input.input');
    return el ? { found: true, dir: el.getAttribute('dir') } : { found: false };
  });
  expect(box.found, 'خانة البحث مش موجودة').toBe(true);

  const input = page.locator('#app input[type="search"], #app input.input').first();
  await input.fill('book');
  await input.press('Enter');
  await page.waitForTimeout(3000);

  const shown = (await page.locator('#app').innerText()) || '';
  expect(shown, 'نتيجة البحث مش ظاهرة').toContain('book');

  const lat = await page.evaluate(() => {
    const els = [...document.querySelectorAll('#app [dir="ltr"]')];
    return els.slice(0, 5).map((el) => {
      const cs = getComputedStyle(el);
      return { dir: cs.direction, bidi: cs.unicodeBidi, text: (el.textContent || '').slice(0, 40) };
    });
  });
  expect(lat.length, 'مفيش ولا عنصر ltr في نتيجة البحث (النص اللاتيني مش معزول)').toBeGreaterThan(0);
  for (const x of lat) {
    expect(x.dir, 'عنصر dir=ltr لازم يتحسب ltr: ' + JSON.stringify(x)).toBe('ltr');
    expect(x.bidi, 'عنصر dir=ltr لازم يكون معزول: ' + JSON.stringify(x)).toBe('isolate');
  }
});

test('bidi: الأرقام في صفحة التقدّم بتظهر بالأرقام العربية', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  await seedWords(page);
  await page.evaluate(() => { location.hash = '#/progress'; });
  await page.waitForTimeout(2000);
  const text = (await page.locator('#app').innerText()) || '';
  expect(text.trim().length).toBeGreaterThan(10);
  // الأرقام العربية-الهندية (٠-٩) هي اللي بتظهر في الواجهة العربية
  expect(text, 'مفيش أرقام عربية في صفحة التقدّم (الأرقام اللاتينية مش المفروض تظهر)').toMatch(/[٠-٩]/);
});
