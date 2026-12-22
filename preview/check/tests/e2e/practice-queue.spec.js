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

test('شكل بيانات QA بالظبط: كلمتين بشرح عربي + كلمتين فاضيين → التمرين بيفتح بيهم', async ({ page }) => {
  await prepare(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e && e.message ? e.message : e)));
  await openApp(page);
  const seeded = await page.evaluate(async () => {
    const s = await import('/js/store.js');
    const q = await import('/js/quizEngine.js');
    await s.saveWord({ term: 'nurse', meanings: [{ pos: 'verb', def_ar: 'يرضع الطفل، ويعتني بالمريض' }] });
    await s.saveWord({ term: 'umbrella', meanings: [{ pos: 'noun', def_ar: 'بشكل عام، أي شيء يوفر الحماية' }] });
    await s.saveWord({ term: 'areola', meanings: [{ pos: 'noun', def_ar: '' }] });
    await s.saveWord({ term: 'zephyr', meanings: [] });
    const L = await s.createList('شكل بيانات QA');
    await s.addTermsToList(L.id, ['nurse', 'umbrella', 'areola', 'zephyr']);
    const noDef = await q.termsWithoutMeaning(['nurse', 'umbrella', 'areola', 'zephyr']);
    return { noDef, usable: 4 - noDef.length };
  });
  expect(seeded.noDef.sort(), 'الفيلتر لسه شايف كلمات ليها شرح عربي إنها فاضية').toEqual(['areola', 'zephyr']);
  expect(seeded.usable, 'عدد الكلمات الصالحة').toBe(2);

  await page.goto('./#/quiz', { waitUntil: 'domcontentloaded' });
  const start = page.getByRole('button', { name: /ابدأ التمرين/ }).first();
  await expect(start).toBeVisible({ timeout: 25000 });
  await start.click();
  await expect(page.locator('.q-card').first()).toBeVisible({ timeout: 25000 });
  const body = await page.locator('#app').innerText();
  expect(body, 'شاشة «من غير معنى» ظهرت رغم وجود كلمتين صالحتين').not.toContain('لسه من غير معنى حقيقي');
  expect(errors, errors.join('\n')).toEqual([]);
});

test('كلمة متخزنة من غير gloss والقاموس فيه معناها (كاش الترجمة) → بتتمرن عادي', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  const r = await page.evaluate(async () => {
    const s = await import('/js/store.js');
    const q = await import('/js/quizEngine.js');
    await s.saveWord({ term: 'zephyr', meanings: [{ pos: 'noun', def_en: 'a gentle breeze' }] });
    await s.kvSet('gtx2:zephyr', { whole: 'نسيم خفيف', pos: {} });
    const before = await s.getWord('zephyr');
    const noDef = await q.termsWithoutMeaning(['zephyr']);
    const after = await s.getWord('zephyr');
    return {
      beforeHasAr: !!(before.meanings || []).some((m) => String((m && m.short_ar) || '').trim()),
      noDef,
      afterShort: String((after.meanings || [])[0]?.short_ar || ''),
    };
  });
  expect(r.beforeHasAr, 'المفروض الكلمة تبدأ من غير عربي').toBe(false);
  expect(r.noDef, 'الفيلتر شافها فاضية رغم إن معناها في الكاش').toEqual([]);
  expect(r.afterShort, 'المعنى اتقرا من الكاش واتخزن على الكلمة').toBe('نسيم خفيف');

  await page.evaluate(async () => {
    const s = await import('/js/store.js');
    for (const [term, short_ar, def_en] of [['book', 'كتاب', 'a set of printed pages'], ['pen', 'قلم', 'a tool for writing']]) {
      await s.saveWord({ term, meanings: [{ pos: 'noun', def_en, short_ar, examples: [] }] });
    }
    const L = await s.createList('كاش الترجمة');
    await s.addTermsToList(L.id, ['book', 'pen', 'zephyr']);
  });
  await page.goto('./#/quiz', { waitUntil: 'domcontentloaded' });
  const start = page.getByRole('button', { name: /ابدأ التمرين/ }).first();
  await expect(start).toBeVisible({ timeout: 25000 });
  await start.click();
  await expect(page.locator('.q-card').first()).toBeVisible({ timeout: 25000 });
});

test('كلمة واحدة معناها شرح عربي بس (من غير تعريف إنجليزي) → التمرين بيفتح ويعرض سؤال', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  await page.evaluate(async () => {
    const s = await import('/js/store.js');
    await s.saveWord({ term: 'zephyr', meanings: [{ pos: 'noun', def_en: '', def_ar: 'نسيم عليل' }] });
    const L = await s.createList('كلمة واحدة');
    await s.addTermsToList(L.id, ['zephyr']);
  });
  await page.goto('./#/practice', { waitUntil: 'domcontentloaded' });
  const start = page.getByRole('button', { name: /ابدأ التمرين/ }).first();
  await expect(start).toBeVisible({ timeout: 25000 });
  await start.click();
  await expect(page.locator('.q-card').first()).toBeVisible({ timeout: 25000 });
  await expect(page.locator('.q-card').first()).not.toHaveText('');
});

test('طابور مفيهوش ولا كلمة لها معنى → الصفحة بترجع لكروتها وأوضاعها مش شاشة فاضية', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  await page.evaluate(async () => {
    const s = await import('/js/store.js');
    await s.saveWord({ term: 'zephyr', meanings: [{ pos: 'noun', def_en: '' }] });
    const L = await s.createList('فاضي');
    await s.addTermsToList(L.id, ['zephyr']);
  });
  await page.goto('./#/practice', { waitUntil: 'domcontentloaded' });
  const start = page.getByRole('button', { name: /ابدأ التمرين/ }).first();
  await expect(start).toBeVisible({ timeout: 25000 });
  await start.click();
  // الكروت ترجع تظهر تاني (تحدي اليوم / اكتب الكلمة / امتحان / مراجعة قبل النوم)
  await expect(page.getByText('تحدي اليوم').first()).toBeVisible({ timeout: 25000 });
  await expect(page.locator('.mode-grid').first()).toBeVisible({ timeout: 15000 });
  // ورسالة واضحة بدل شاشة فاضية
  await expect(page.getByText(/لسه من غير معنى حقيقي|مفيش ولا سؤال اتجهّز/).first()).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.q-card')).toHaveCount(0);
});

test('٣ كلمات معناها عربي بس → ٣ أسئلة مختلفة، مش سؤال واحد مكرر ولا صفحة فاضية', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  const r = await page.evaluate(async () => {
    const s = await import('/js/store.js');
    const q = await import('/js/quizEngine.js');
    // «areola» بقت في قايمة الكلمات الحساسة (data/sensitive.js) فبتتشال من الكويز عمدًا،
    // فبنستخدم كلمة محايدة بنفس الحالة (شرح عربي بس، من غير تعريف إنجليزي).
    for (const [term, def_ar] of [['gossamer', 'خيط رفيع'], ['zephyr', 'نسيم عليل'], ['penumbra', 'ظل جزئي']]) await s.saveWord({ term, meanings: [{ pos: 'noun', def_en: '', def_ar }] });
    const qs = await q.buildQuestions({ terms: ['gossamer', 'zephyr', 'penumbra'], kinds: ['translation'], hasAudio: false });
    return { n: qs.length, keys: qs.map((x) => String(x.sentence || x.prompt)) };
  });
  expect(r.n, 'الأسئلة اتلخبطت في فلتر التكرار').toBe(3);
  expect(new Set(r.keys).size).toBe(3);
});

test('جلسة تانية على نفس الكلمات فوراً → بتعرض سؤال، مش صفحة بعدد وبس', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  await page.evaluate(async () => {
    const s = await import('/js/store.js');
    for (const [term, short_ar, def_en] of [['nurse', 'مُمَرِّض', 'a person who cares for sick people'], ['umbrella', 'وَاقٍ', 'a thing you hold to keep dry']]) await s.saveWord({ term, meanings: [{ pos: 'noun', def_en, short_ar, examples: [] }] });
    for (const [term, def_ar] of [['areola', 'هَالَة'], ['zephyr', 'نسيم عليل']]) await s.saveWord({ term, meanings: [{ pos: 'noun', def_en: '', def_ar }] });
    const L = await s.createList('اربعة');
    await s.addTermsToList(L.id, ['nurse', 'umbrella', 'areola', 'zephyr']);
  });
  for (let round = 0; round < 3; round++) {
    await page.goto('./#/practice', { waitUntil: 'domcontentloaded' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    const start = page.getByRole('button', { name: /ابدأ التمرين/ }).first();
    await expect(start).toBeVisible({ timeout: 25000 });
    await start.click();
    // كل جولة لازم تعرض سؤال حقيقي، مش «N كلمات» وبس
    await expect(page.locator('.q-card').first()).toBeVisible({ timeout: 25000 });
  }
});

test('كلمة حساسة لوحدها في الطابور → برضه بيتبني سؤال بدل جلسة فاضية', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  const r = await page.evaluate(async () => {
    const s = await import('/js/store.js');
    const q = await import('/js/quizEngine.js');
    await s.saveWord({ term: 'areola', meanings: [{ pos: 'noun', def_en: '', def_ar: 'هَالَة' }] });
    const qs = await q.buildQuestions({ terms: ['areola'], kinds: q.REVIEW_KINDS, oneEach: true, hasAudio: false });
    return { n: qs.length, opts: qs[0] ? (qs[0].options || []).length : 0 };
  });
  expect(r.n, 'شبكة الأمان ما اشتغلتش').toBeGreaterThan(0);
  expect(r.opts).toBeGreaterThan(1);
});

test('«كمّل الجملة»: الفراغ بيحل محل الكلمة نفسها بس، مش تصريف ولا كلمة تانية', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  const r = await page.evaluate(async () => {
    const s = await import('/js/store.js');
    const q = await import('/js/quizEngine.js');
    await s.saveWord({ term: 'lemon', meanings: [{ pos: 'noun', def_en: 'A yellowish citrus fruit used in cooking.', examples: [{ en: 'You can start the vegetables cooking while you are lemoning the fish.' }] }] });
    await s.saveWord({ term: 'harbor', meanings: [{ pos: 'noun', def_en: 'A place where ships shelter from storms.', examples: [{ en: 'The boat found a safe harbor before the storm hit.' }] }] });
    const qs = await q.buildQuestions({ terms: ['lemon', 'harbor'], kinds: ['cloze', 'context'], hasAudio: false, count: 10 });
    const lemon = qs.filter((x) => x.term === 'lemon');
    const harbor = qs.filter((x) => x.term === 'harbor');
    const harborOk = harbor.every((x) => String(x.sentence).includes('_____') && String(x.answerText).toLowerCase() === 'harbor');
    return { lemon: lemon.map((x) => x.sentence), harbor: harbor.map((x) => x.sentence), harborOk };
  });
  expect(r.lemon, 'اتعمل سؤال من صيغة مش الكلمة نفسها').toEqual([]);
  expect(r.harbor.length, 'المثال الصحيح ما اتحولش لسؤال').toBeGreaterThan(0);
  expect(r.harborOk).toBe(true);
});

test('فلتر «اتعرض قريب» بيمتد عبر الجلسات ومحفوظ على الجهاز', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  const r = await page.evaluate(async () => {
    const s = await import('/js/store.js');
    const q = await import('/js/quizEngine.js');
    const runner = await import('/components/quizRunner.js');
    await s.saveWord({ term: 'harbor', meanings: [{ pos: 'noun', def_en: 'A place where ships shelter from storms.', examples: [{ en: 'The boat found a safe harbor before the storm hit.' }] }] });
    await s.saveWord({ term: 'lantern', meanings: [{ pos: 'noun', def_en: 'A lamp with a case around the flame.', examples: [{ en: 'He carried a small lantern along the dark path.' }] }] });
    const qs = await q.buildQuestions({ terms: ['harbor', 'lantern'], kinds: ['cloze'], hasAudio: false, count: 4 });
    const host = document.createElement('div'); document.body.append(host);
    runner.runSession(host, qs.slice(0, 1), { kind: 'quiz', title: 't', listIds: [], onExit: () => {} });
    await new Promise((r2) => setTimeout(r2, 800));
    const stored = JSON.parse(localStorage.getItem('kalima:recentSentences') || '[]');
    const key = String(qs[0].sentence || qs[0].prompt || '').toLowerCase().replace(/\s+/g, ' ').replace(/[.!?؟!"«»\u201c\u201d]/g, '').trim();
    const kept = runner.filterQuestions(qs.slice(0, 1), [key]);
    return { storedShape: Array.isArray(stored) && stored.length ? typeof stored[0] : 'empty', storedN: stored.length, keptAfter: kept.length };
  });
  expect(r.storedShape, 'الفلتر مش محفوظ بشكل دائم على الجهاز').toBe('object');
  expect(r.storedN).toBeGreaterThan(0);
  expect(r.keptAfter, 'الفلتر ما شالش سؤال اتعرض في جلسة سابقة').toBe(0);
});
