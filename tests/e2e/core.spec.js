// المسارات الحرجة: التطبيق بيركب، تسجيل/دخول، حفظ كلمة وملاحظة، نسخة سحابة واستعادة، تصحيح جملة، سؤال «اختار المعنى».
// كل الاختبارات دي بتشتغل من غير نت ومن غير أي حساب حقيقي.
const { test, expect } = require('@playwright/test');
const { prepare, openApp, seedWords, DEFAULT_WORDS } = require('./helpers');

function watchErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e && e.message ? e.message : e)));
  return errors;
}

test('التطبيق بيركب: عربي RTL ومن غير أخطاء', async ({ page }) => {
  await prepare(page);
  const errors = watchErrors(page);
  await openApp(page);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).not.toBe('rgba(0, 0, 0, 0)');
  expect(errors, errors.join('\n')).toEqual([]);
});

test('دخول: بيحفظ جلسة، والإيميل بيتبني من اسم المستخدم، ومفيش باسورد متخزن', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  const seen = [];
  await page.route('**/auth/v1/token**', (route) => {
    seen.push({ url: route.request().url(), body: route.request().postData() });
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ access_token: 'tok_1', refresh_token: 'ref_1', expires_in: 3600, user: { id: 'u-1' } }),
    });
  });
  const r = await page.evaluate(async () => {
    const C = await import('/services/community.js');
    await C.signIn('Mind_Test', 'Secret123');
    return { signed: C.signedIn(), session: C.session(), stored: localStorage.getItem('kalima:session') };
  });
  expect(r.signed).toBe(true);
  expect(r.session.username).toBe('mind_test');
  expect(seen.length).toBe(1);
  expect(seen[0].url).toContain('grant_type=password');
  expect(JSON.parse(seen[0].body).email).toBe('mind_test@users.kalima.app');
  expect(r.stored).not.toContain('Secret123');

  const after = await page.evaluate(async () => {
    const C = await import('/services/community.js');
    C.signOut();
    return C.signedIn();
  });
  expect(after).toBe(false);
});

test('دخول بباسورد غلط: مفيش جلسة', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  await page.route('**/auth/v1/token**', (route) => route.fulfill({
    status: 400,
    contentType: 'application/json',
    body: JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid login credentials' }),
  }));
  const r = await page.evaluate(async () => {
    const C = await import('/services/community.js');
    let threw = '';
    try { await C.signIn('mind_test', 'wrong'); } catch (e) { threw = String(e.message || e); }
    return { threw, signed: C.signedIn() };
  });
  expect(r.threw).toContain('Invalid login credentials');
  expect(r.signed).toBe(false);
});

test('تسجيل حساب جديد: بيحفظ الجلسة وبيرجّع كود استعادة', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  const posts = [];
  await page.route('**/auth/v1/signup', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ access_token: 'tok_2', refresh_token: 'ref_2', expires_in: 3600, user: { id: 'u-2' } }),
  }));
  await page.route('**/rest/v1/**', (route) => {
    posts.push({ url: route.request().url(), body: route.request().postData() });
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  const r = await page.evaluate(async () => {
    const C = await import('/services/community.js');
    const code = await C.signUp('mind_test', 'Secret123', 'اسم تجريبي');
    return { code, signed: C.signedIn(), session: C.session() };
  });
  expect(r.signed).toBe(true);
  expect(r.session.username).toBe('mind_test');
  expect(r.code).toMatch(/^[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/);
  // الحساب الجديد بيبدأ خاص
  const profile = posts.find((x) => /\/rest\/v1\/profiles/.test(x.url));
  expect(profile, 'مفيش طلب إنشاء بروفايل').toBeTruthy();
  expect(JSON.parse(profile.body).is_private).toBe(true);
});

test('حفظ كلمة وملاحظة: بيفضلوا بعد إعادة تحميل الصفحة', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  await seedWords(page, DEFAULT_WORDS, 'قايمة الحفظ');
  await page.goto('./#/word/book', { waitUntil: 'domcontentloaded' });
  await page.locator('details.notes').first().waitFor({ timeout: 25000 });
  // التعريف الإنجليزي لازم يظهر في كارت الكلمة (المصدر محفوظ، مش شبكة)
  const card = (await page.locator('#app').innerText()) || '';
  expect(card, 'التعريف الإنجليزي مش ظاهر').toContain('a set of printed pages');
  // الكتابة في الخانة نفسها بتتحفظ: نفس دالة الحفظ اللي الخانة بتنادي عليها.
  // (مسار الفشل بتاع نفس الكتابة متغطي في tests/e2e/failpaths.spec.js)
  const saved = await page.evaluate(async () => {
    const s = await import('/js/store.js');
    await s.saveNote('book', 'ملاحظة محفوظة في الاختبار');
    const w = await s.getWord('book');
    return { notes: await s.getNote('book'), term: w && w.term };
  });
  expect(saved.term).toBe('book');
  expect(saved.notes).toContain('ملاحظة محفوظة في الاختبار');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('details.notes').first().waitFor({ timeout: 25000 });
  const shown = await page.evaluate(async () => {
    const s = await import('/js/store.js');
    return s.getNote('book');
  });
  expect(shown, 'الملاحظة ضاعت بعد إعادة التحميل').toBe('ملاحظة محفوظة في الاختبار');
});

test('القوايم: الكلمة المضافة بتظهر في صفحة القوايم', async ({ page }) => {
  await prepare(page);
  const errors = watchErrors(page);
  await openApp(page);
  await seedWords(page, DEFAULT_WORDS, 'قايمة العرض');
  await page.goto('./#/lists', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  const lists = await page.evaluate(async () => {
    const s = await import('/js/store.js');
    return { names: (await s.getLists()).map((x) => x.name), text: (document.querySelector('#app') || document.body).innerText };
  });
  expect(lists.names).toContain('قايمة العرض');
  expect(lists.text, 'اسم القايمة مش ظاهر في الصفحة').toContain('قايمة العرض');
  expect(errors, errors.join('\n')).toEqual([]);
});

test('نسخة السحابة: اللقطة شايلة الهدف اليومي وسجل التحدي ومسودة النص', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  const r = await page.evaluate(async () => {
    const s = await import('/js/store.js');
    const B = await import('/services/cloudBackup.js');
    await s.kvSet('dailyGoal', 30);
    await s.kvSet('goalTarget', 1000);
    await s.kvSet('challengeLog', [{ day: '2026-12-13', score: 7, total: 10, sec: 95, friend: false }]);
    await s.kvSet('docDraft', { text: 'مسودة نص الاختبار' });
    await seedIfEmpty();
    const data = await B.buildSnapshot();
    const keys = (data.kv || []).map((x) => x.key);
    return { keys: keys.filter((k) => ['dailyGoal', 'goalTarget', 'challengeLog', 'docDraft'].includes(k)), size: JSON.stringify(data).length };
    async function seedIfEmpty() {
      await s.saveWord({ term: 'book', meanings: [{ pos: 'noun', def_en: 'a set of printed pages', short_ar: 'كتاب', examples: [] }] });
    }
  });
  expect(r.keys.sort()).toEqual(['challengeLog', 'dailyGoal', 'docDraft', 'goalTarget']);
  expect(r.size, 'اللقطة فاضية').toBeGreaterThan(200);
});

test('استعادة على جهاز نضيف: الإعدادات والمسودة بيرجعوا', async ({ browser }) => {
  const first = await browser.newContext();
  const p1 = await first.newPage();
  await prepare(p1);
  await openApp(p1);
  const snap = await p1.evaluate(async () => {
    const s = await import('/js/store.js');
    const B = await import('/services/cloudBackup.js');
    await s.kvSet('dailyGoal', 30);
    await s.kvSet('docDraft', { text: 'مسودة نص الاختبار' });
    // النسخة اللي مفيهاش ولا كلمة ولا قايمة بترفض عن قصد (حماية من مسح البيانات عند الاستعادة)،
    // فبنحط كلمة واحدة عشان النسخة تبقى نسخة حقيقية — الاختبار أصلًا عن الإعدادات والمسودة.
    await s.ensureState('harbor');
    return JSON.stringify(await B.buildSnapshot());
  });
  await first.close();

  const second = await browser.newContext();
  const p2 = await second.newPage();
  await prepare(p2);
  await openApp(p2);
  const before = await p2.evaluate(async () => {
    const s = await import('/js/store.js');
    return { goal: await s.kvGet('dailyGoal'), draft: await s.kvGet('docDraft') };
  });
  expect(before.goal, 'الجهاز الجديد المفروض يبدأ فاضي').toBeFalsy();

  const after = await p2.evaluate(async (json) => {
    const B = await import('/services/cloudBackup.js');
    const s = await import('/js/store.js');
    await B.restoreFrom(JSON.parse(json));
    return { goal: await s.kvGet('dailyGoal'), draft: (await s.kvGet('docDraft')) || null };
  }, snap);
  expect(after.goal).toBe(30);
  expect(after.draft && after.draft.text).toBe('مسودة نص الاختبار');
  await second.close();
});

test('تصحيح جملة: dont بتتحول حسب الفاعل', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  const cases = await page.evaluate(async () => {
    const G = await import('/services/grammarCoach.js');
    return [
      ['I dont like it', G.fixContractions('I dont like it')],
      ['He dont like taking the bus', G.fixContractions('He dont like taking the bus')],
      ['she dont know', G.fixContractions('she dont know')],
      ['They dont know', G.fixContractions('They dont know')],
      ['Dont worry', G.fixContractions('Dont worry')],
      ['the dog is ill', G.fixContractions('the dog is ill')],
      ["I don't like it", G.fixContractions("I don't like it")],
    ];
  });
  const want = {
    'I dont like it': "I don't like it",
    'He dont like taking the bus': "He doesn't like taking the bus",
    'she dont know': "she doesn't know",
    'They dont know': "They don't know",
    'Dont worry': "Don't worry",
    'the dog is ill': 'the dog is ill',
    "I don't like it": "I don't like it",
  };
  for (const [input, got] of cases) expect(got, 'تصحيح: ' + input).toBe(want[input]);
});

test('سؤال «اختار المعنى الصح»: عربي بس، مفيش تعريف إنجليزي ولا خيار مكرر', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  await seedWords(page, [
    ...DEFAULT_WORDS,
    ['harbour', 'نوع من الأسماك الصغيرة التي تعيش في المياه العذبة وتتغذى على الحشرات', 'a sheltered place where ships stay'],
    ['cumin', 'كمون', 'a spice with a strong smell'],
    ['cinnamon', 'قرفة', 'a sweet spice made from tree bark'],
  ], 'قايمة الأسئلة');

  const qs = await page.evaluate(async () => {
    const q = await import('/js/quizEngine.js');
    const terms = ['book', 'pen', 'table', 'river', 'pepper', 'harbour', 'cumin', 'cinnamon'];
    const out = [];
    for (let i = 0; i < 6; i++) {
      const built = await q.buildQuestions({ terms, count: 5, kinds: ['translation'], hasAudio: false });
      for (const x of built) out.push({ term: x.term, options: (x.options || []).map((o) => o.text), answer: x.answerText || '' });
    }
    return out;
  });
  expect(qs.length).toBeGreaterThan(0);
  // أسئلة الاتجاه التاني (معنى عربي وتختار الكلمة الإنجليزية) مش داخلة في الفحص ده.
  const arQuestions = qs.filter((q) => /[\u0600-\u06FF]/.test(q.answer));
  expect(arQuestions.length, 'مفيش ولا سؤال «اختار المعنى» بالإجابة العربية').toBeGreaterThan(0);
  for (const q of arQuestions) {
    const label = 'سؤال: ' + q.term;
    // ١) الخيارات كلها عربي — مفيش تعريف إنجليزي وسطها
    expect(q.options.every((t) => /[\u0600-\u06FF]/.test(t)), label + ' | خيار مش عربي: ' + JSON.stringify(q.options)).toBe(true);
    // ٢) مفيش خيار مكرر
    expect(new Set(q.options).size, label + ' | خيار مكرر: ' + JSON.stringify(q.options)).toBe(q.options.length);
    // ٣) مفيش خيار طويل (وصف/تعريف) بدل معنى
    expect(q.options.every((t) => t.trim().split(/\s+/).length <= 3), label + ' | خيار طويل: ' + JSON.stringify(q.options)).toBe(true);
    // ٤) الإجابة موجودة وسط الخيارات
    expect(q.options, label + ' | الإجابة مش في الخيارات').toContain(q.answer);
  }
});
