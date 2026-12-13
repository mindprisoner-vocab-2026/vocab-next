// التمرين مبيتقفلش بكلمة واحدة من غير معنى: الكلمة دي بتتخطى والجلسة بتمشي بالباقي.
// وكلمة فاضية أو بلا حروف (بيانات بايظة) ممنوعة تدخل المخزن أو الطابور.
const { test, expect } = require('@playwright/test');
const { prepare, openApp } = require('./helpers');

const CLEAN = [
  ['book', 'كتاب', 'a set of printed pages'],
  ['pen', 'قلم', 'a tool for writing'],
  ['table', 'طاولة', 'a piece of furniture'],
  ['river', 'نهر', 'a large stream of water'],
];

test('طابور فيه كلمة من غير معنى: التمرين بيفتح وبيتمرن على النضيف بس', async ({ page }) => {
  await prepare(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e && e.message ? e.message : e)));
  await openApp(page);
  await page.evaluate(async (rows) => {
    const s = await import('/js/store.js');
    for (const [term, short_ar, def_en] of rows) await s.saveWord({ term, meanings: [{ pos: 'noun', def_en, short_ar, examples: [] }] });
    // كلمة محفوظة بلا أي معنى (الحالة اللي كانت بتقفل التمرين)
    await s.saveWord({ term: 'mystery', meanings: [] });
    const L = await s.createList('طابور مختلط');
    await s.addTermsToList(L.id, [...rows.map((r) => r[0]), 'mystery']);
  }, CLEAN);

  await page.goto('./#/quiz', { waitUntil: 'domcontentloaded' });
  const start = page.getByRole('button', { name: /ابدأ التمرين/ }).first();
  await expect(start).toBeVisible({ timeout: 25000 });
  await start.click();

  // لازم تظهر أسئلة، ومش لازم تظهر شاشة «محتاجة معنى»
  await expect(page.locator('.q-card').first()).toBeVisible({ timeout: 25000 });
  const body = await page.locator('#app').innerText();
  expect(body, 'شاشة «الكلمات دي لسه من غير معنى» ظهرت رغم وجود كلمات نضيفة').not.toContain('لسه من غير معنى حقيقي');
  expect(errors, errors.join('\n')).toEqual([]);
});

test('كلمة فاضية أو بلا حروف: ممنوعة من المخزن ومن الطابور', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  const r = await page.evaluate(async () => {
    const s = await import('/js/store.js');
    const a = await s.saveWord({ term: '', meanings: [{ pos: 'noun', def_en: 'x', short_ar: 'كلمة', examples: [] }] });
    const b = await s.saveWord({ term: '   ', meanings: [{ pos: 'noun', def_en: 'x', short_ar: 'كلمة', examples: [] }] });
    const c = await s.saveWord({ term: '!!!', meanings: [{ pos: 'noun', def_en: 'x', short_ar: 'كلمة', examples: [] }] });
    const good = await s.saveWord({ term: 'window', meanings: [{ pos: 'noun', def_en: 'an opening in a wall', short_ar: 'شباك', examples: [] }] });
    const stored = await s.getWord('');
    const L = await s.createList('طابور بايظ');
    await s.addTermsToList(L.id, ['window', '', '   ', '!!!']);
    const terms = await s.termsOfLists([L.id]);
    return { a, b, c, good: !!good, stored: stored || null, terms };
  });
  expect(r.a, 'كلمة فاضية اتحفظت').toBeNull();
  expect(r.b, 'كلمة مسافات اتحفظت').toBeNull();
  expect(r.c, 'كلمة بلا حروف اتحفظت').toBeNull();
  expect(r.good, 'الكلمة السليمة المفروض تتحفظ').toBe(true);
  expect(r.terms, 'الطابور فيه كلمة بايظة').toEqual(['window']);
});

test('لو كل الطابور من غير معاني: ساعتها بس بتظهر شاشة «محتاجة معنى»', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  const listId = await page.evaluate(async () => {
    const s = await import('/js/store.js');
    await s.saveWord({ term: 'mystery', meanings: [] });
    const L = await s.createList('طابور بايظ كله');
    await s.addTermsToList(L.id, ['mystery']);
    return L.id;
  });
  await page.goto('./#/quiz?list=' + listId, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3500);
  const body = await page.locator('#app').innerText();
  expect(body, 'المفروض تظهر شاشة «محتاجة معنى» لما كل الكلمات من غير معاني').toContain('لسه من غير معنى حقيقي');
});

test('كلمة عندها شرح عربي بس (من غير gloss ومن غير تعريف إنجليزي) بتتمرن عادي', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  const r = await page.evaluate(async () => {
    const s = await import('/js/store.js'); const q = await import('/js/quizEngine.js');
    await s.saveWord({ term: 'nurse', meanings: [{ pos: 'verb', def_ar: 'يرضع الطفل، ويعتني بالمريض' }] });
    const e = await s.getWord('nurse');
    return { canQuiz: q.canQuiz(e), noDef: await q.termsWithoutMeaning(['nurse']) };
  });
  expect(r.canQuiz, 'كلمة بشرح عربي بس اتحسبت من غير معنى').toBe(true);
  expect(r.noDef, 'الفيلتر شافها من غير معنى').toEqual([]);

  await page.evaluate(async () => {
    const s = await import('/js/store.js');
    for (const [term, short_ar, def_en] of [['book', 'كتاب', 'a set of printed pages'], ['pen', 'قلم', 'a tool for writing'], ['table', 'طاولة', 'a piece of furniture']]) {
      await s.saveWord({ term, meanings: [{ pos: 'noun', def_en, short_ar, examples: [] }] });
    }
    const L = await s.createList('شرح عربي بس');
    await s.addTermsToList(L.id, ['book', 'pen', 'table', 'nurse']);
  });
  await page.goto('./#/quiz', { waitUntil: 'domcontentloaded' });
  const start = page.getByRole('button', { name: /ابدأ التمرين/ }).first();
  await expect(start).toBeVisible({ timeout: 25000 });
  await start.click();
  await expect(page.locator('.q-card').first()).toBeVisible({ timeout: 25000 });
});
