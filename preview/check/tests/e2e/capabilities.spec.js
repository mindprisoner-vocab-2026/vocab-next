// اختبارات القدرات: كل واحدة بتفشل بوضوح لو المتصفح مش داعم الحاجة اللي التطبيق بيعتمد عليها.
// مش إعادة تشغيل لنفس الاختبارات — دول فحوصات صريحة للمحرك نفسه (نطق، ميك، IndexedDB، WebRTC).
const { test, expect } = require('@playwright/test');
const { prepare, openApp } = require('./helpers');

test('قدرة: النطق (speechSynthesis) موجود، والتطبيق بيتعامل مع غياب الأصوات من غير ما يقع', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  const r = await page.evaluate(async () => {
    const has = 'speechSynthesis' in window && typeof window.speechSynthesis.speak === 'function';
    const S = await import('/services/speechService.js');
    let threw = '';
    let ok = null;
    try { ok = S.speak('hello', 'us', {}, 'en'); } catch (e) { threw = String(e.message || e); }
    return { has, ok, threw, voices: (window.speechSynthesis && window.speechSynthesis.getVoices().length) || 0 };
  });
  expect(r.has, 'المتصفح مفيهوش speechSynthesis').toBe(true);
  expect(r.threw, 'speak() رمى استثناء بدل ما يرجّع نتيجة').toBe('');
  // على المتصفحات اللي مفيهاش أصوات (زي كروم في CI) لازم يرجّع false بهدوء، مش يرمي.
  expect(typeof r.ok, 'speak() لازم ترجّع true/false').toBe('boolean');
});

test('قدرة: الميك (getUserMedia) بيشتغل ويرجّع مسار صوت', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  const r = await page.evaluate(async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return { has: false };
    try {
      const st = await navigator.mediaDevices.getUserMedia({ audio: true });
      const tracks = st.getAudioTracks().length;
      st.getTracks().forEach((t) => t.stop());
      return { has: true, tracks };
    } catch (e) { return { has: true, tracks: -1, err: String(e.name || e.message) }; }
  });
  expect(r.has, 'المتصفح مفيهوش getUserMedia').toBe(true);
  // كروم بياخد جهاز وهمي من إعدادات التشغيل. فايرفوكس في بيئة الاختبار بيرجّع NotFoundError
  // (مفيش جهاز صوت خالص) — ده مش عيب في التطبيق، فبنسجّله ونتأكد بس إن الـAPI موجودة والخطأ مفهوم.
  if (r.tracks === -1) expect(['NotFoundError', 'NotAllowedError', 'NotReadableError', 'OverconstrainedError']).toContain(r.err);
  else expect(r.tracks, 'مفيش مسار صوت').toBe(1);
});

test('قدرة: IndexedDB بيكتب ويقرا ويفضل بعد إعادة التحميل', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  const wrote = await page.evaluate(async () => {
    if (!window.indexedDB) return { has: false };
    const s = await import('/js/store.js');
    await s.saveWord({ term: 'capability', meanings: [{ pos: 'noun', def_en: 'a test word', short_ar: 'قدرة', examples: [] }] });
    await s.saveNote('capability', 'ملاحظة قدرة');
    return { has: true, note: await s.getNote('capability') };
  });
  expect(wrote.has, 'المتصفح مفيهوش IndexedDB').toBe(true);
  expect(wrote.note).toBe('ملاحظة قدرة');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  const after = await page.evaluate(async () => {
    const s = await import('/js/store.js');
    const w = await s.getWord('capability');
    return { term: w && w.term, note: await s.getNote('capability') };
  });
  expect(after.term, 'الكلمة ضاعت بعد إعادة التحميل').toBe('capability');
  expect(after.note, 'الملاحظة ضاعت بعد إعادة التحميل').toBe('ملاحظة قدرة');
});

test('قدرة: WebRTC موجود (الروم بيعتمد عليه)', async ({ page }) => {
  await prepare(page);
  await openApp(page);
  const r = await page.evaluate(() => ({
    pc: typeof window.RTCPeerConnection === 'function',
    dc: typeof window.RTCPeerConnection === 'function' && !!window.RTCPeerConnection.prototype.createDataChannel,
  }));
  expect(r.pc, 'المتصفح مفيهوش RTCPeerConnection').toBe(true);
  expect(r.dc, 'المتصفح مفيهوش createDataChannel').toBe(true);
});
