// «كمّل الجملة»: جملة طبيعية بسيطة بس. اقتباسات القاموس (تاريخ/مؤلف/مصدر) وقوايم التراكيب والجمل المقطوعة ممنوعة،
// ومفيش جملة نضيفة = مفيش سؤال (مش جملة وحشة عشان نكمّل العدد).
const { test, expect } = require('@playwright/test');
const { prepare, openApp } = require('./helpers');

const CITATION = '2012 March 2, Andrew Grice, "yellow rebels take on Clegg over NHS \'betrayal\'", The Independent';
const CASES = [
  // [كلمة, أمثلة, هل لازم يطلع سؤال؟, سبب]
  ['yellow', [CITATION, 'The walls of the room were painted yellow.'], true, 'في جملة نضيفة بعد الاقتباس'],
  ['violet', [CITATION.replace('yellow', 'violet')], false, 'الاقتباس بس'],
  ['garden', ['flower garden; herb garden; rose garden; vegetable garden'], false, 'قايمة تراكيب مش جملة'],
  ['paper', ['to paper the hallway walls'], false, 'جملة مقطوعة'],
  ['window', ['She opened the window to let some air in.'], true, 'جملة طبيعية'],
  ['market', ['The company hopes to market the product abroad next year and in the region.'], false, 'أطول من ١٢ كلمة'],
  ['table', ['Andrew Grice sat at the table.'], false, 'اسم علم'],
];

test('«كمّل الجملة»: ممنوع اقتباس قاموس أو قايمة أو جملة مقطوعة، ومفيش جملة نضيفة = مفيش سؤال', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  const out = await page.evaluate(async (cases) => {
    const s = await import('/js/store.js');
    const q = await import('/js/quizEngine.js');
    const res = {};
    for (const [term, examples] of cases) {
      await s.saveWord({ term, meanings: [{ pos: 'noun', def_en: 'x', short_ar: 'كلمة', examples: examples.map((en) => ({ en })) }] });
      const built = await q.buildQuestions({ terms: [term], count: 1, kinds: ['cloze'], hasAudio: false });
      res[term] = built.length ? { sentence: built[0].sentence, reveal: built[0].reveal || '' } : null;
    }
    return res;
  }, CASES.map(([term, examples]) => [term, examples]));

  for (const [term, , shouldExist, why] of CASES) {
    const got = out[term];
    if (!shouldExist) { expect(got, 'المفروض مفيش سؤال لـ' + term + ' (' + why + ')').toBeNull(); continue; }
    expect(got, 'المفروض يطلع سؤال لـ' + term + ' (' + why + ')').toBeTruthy();
    const sentence = got.sentence;
    expect(sentence, 'الجملة فيها سنة: ' + sentence).not.toMatch(/\b(1[5-9]\d{2}|20\d{2})\b/);
    expect(sentence, 'الجملة فيها تنصيص: ' + sentence).not.toMatch(/["“”«»‘’]|'[^']{2,40}'/);
    expect(sentence, 'الجملة فيها اسم صحيفة/شركة: ' + sentence).not.toMatch(/\b(Independent|Times|Guardian|Telegraph|Reuters|BBC|CNN)\b/);
    expect(sentence, 'الجملة فيها فاصلة منقوطة: ' + sentence).not.toMatch(/;/);
    expect(sentence.trim().split(/\s+/).length, 'الجملة طويلة: ' + sentence).toBeLessThanOrEqual(12);
    expect(sentence, 'الكلمة المستهدفة مش متشالة: ' + sentence).toContain('_____');
    expect(got.reveal.toLowerCase(), 'الإجابة مش هي الكلمة: ' + got.reveal).toContain(term);
  }
});
