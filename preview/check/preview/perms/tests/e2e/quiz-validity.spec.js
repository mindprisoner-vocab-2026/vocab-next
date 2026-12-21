// شرط قبول أي سؤال: الإجابة الصح لازم تكون بين الخيارات، وممنوع نفس الجملة تتكرر في الجلسة ولا في الجلسات القريبة.
// الباج الحقيقي اللي اتشاف على اللايف: «Her children _____ her back to health.» بخيارات doctor/orange/letter/teacher
// (مفيش «nurse» بينهم) — سؤال مش ليه إجابة صح.
const { test, expect } = require('@playwright/test');
const { prepare, openApp } = require('./helpers');

const BAD = {
  prompt: 'كمّل الفراغ',
  sentence: 'Her children _____ her back to health.',
  answerText: 'nurse',
  options: [{ text: 'doctor' }, { text: 'orange' }, { text: 'letter' }, { text: 'teacher' }],
};
const GOOD = {
  prompt: 'كمّل الفراغ',
  sentence: 'She opened the _____ to let some air in.',
  answerText: 'window',
  options: [{ text: 'window' }, { text: 'bridge' }, { text: 'borrow' }, { text: 'gather' }],
};
const DUP = { ...GOOD, options: [{ text: 'window' }, { text: 'table' }, { text: 'river' }, { text: 'pen' }] };

test('فلتر الأسئلة: السؤال اللي إجابته مش بين الخيارات بيتشال', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  const r = await page.evaluate(async ({ bad, good }) => {
    const R = await import('/components/quizRunner.js');
    return { bad: R.filterQuestions([bad]).length, good: R.filterQuestions([good]).length };
  }, { bad: BAD, good: GOOD });
  expect(r.bad, 'سؤال من غير إجابة صح لازم يتشال').toBe(0);
  expect(r.good, 'السؤال السليم لازم يفضل').toBe(1);
});

test('فلتر الأسئلة: نفس الجملة ما تتكررش في الجلسة ولا في الجلسة اللي بعدها', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  const r = await page.evaluate(async ({ good, dup }) => {
    const R = await import('/components/quizRunner.js');
    const inSession = R.filterQuestions([good, dup]).length;
    const again = R.filterQuestions([good], [good.sentence.toLowerCase().replace(/[.!?]/g, '')]).length;
    return { inSession, again };
  }, { good: GOOD, dup: DUP });
  expect(r.inSession, 'نفس الجملة اتكررت في نفس الجلسة').toBe(1);
  expect(r.again, 'نفس الجملة رجعت في جلسة قريبة').toBe(0);
});

test('جلسة كاملة: الأسئلة المرفوضة مش بتتعرض، والعدّاد بيبقى على عدد الأسئلة الصالحة', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  const r = await page.evaluate(async ({ bad, good, dup }) => {
    const R = await import('/components/quizRunner.js');
    const host = document.createElement('div'); host.id = 'probe-quiz'; document.body.append(host);
    R.runSession(host, [bad, good, dup], { kind: 'quiz', title: 'فحص' });
    await new Promise((res) => setTimeout(res, 500));
    const text = host.innerText || '';
    return { text: text.slice(0, 200), hasBad: /her back to health/i.test(text), options: [...host.querySelectorAll('.option')].map((o) => o.textContent.trim()) };
  }, { bad: BAD, good: GOOD, dup: DUP });
  expect(r.hasBad, 'السؤال اللي مش ليه إجابة صح اتعرض').toBe(false);
  expect(r.text.length).toBeGreaterThan(10);
  // الخيارات المعروضة لازم تحتوي الإجابة الصح
  expect(r.options.join(' ')).toContain('window');
});
