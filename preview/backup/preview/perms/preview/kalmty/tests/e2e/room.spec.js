// الروم: دخول وخروج، أزرار القراءة مقفولة قبل المستند، ومفيش صوت بيتبعت بالغلط.
// السيرفر متحاكي بالكامل (ستَب على REST) — مفيش غرفة حقيقية ومفيش حساب حقيقي ومفيش شبكة.
const { test, expect } = require('@playwright/test');
const { prepare } = require('./helpers');

const SLUG = 'kalimapermanent1';

const SESSION = {
  access_token: 'tok_room',
  refresh_token: 'ref_room',
  expires_at: Date.now() + 3600 * 1000,
  user_id: 'u-1',
  username: 'qa_user',
};

// بيحاكي سوبابيز: جلسة موجودة، مفتاح غرفة، ودخول غرفة ناجح.
async function stubRoom(page) {
  await page.addInitScript((session) => {
    try { localStorage.setItem('kalima:session', JSON.stringify(session)); } catch (e) { /* ignore */ }
    window.__speak = 0;
    window.__mic = 0;
    try {
      const synth = window.speechSynthesis;
      const orig = synth.speak.bind(synth);
      synth.speak = (u) => { window.__speak++; try { u.onerror && u.onerror({}); } catch (e) { /* ignore */ } return orig(u); };
    } catch (e) { /* ignore */ }
    try {
      const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = (c) => { window.__mic++; return gum(c); };
    } catch (e) { /* ignore */ }
    class FakeSR { constructor() { this.onresult = null; } start() {} stop() {} abort() {} }
    window.SpeechRecognition = FakeSR;
    window.webkitSpeechRecognition = FakeSR;
  }, SESSION);

  await page.route('**/rest/v1/rpc/room_token', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify('room-key-1'),
  }));
  await page.route('**/rest/v1/rpc/room_join', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      is_public: false,
      name: 'غرفة الاختبار',
      members: [{ key: 'k1', name: 'مستخدم اختبار', host: true }],
      my_key: 'k1',
      host_key: 'k1',
      role: 'host',
      owner_id: 'u-1',
      perms: { can_mic: true, can_cam: false, can_chat: true, can_vn: true },
    }),
  }));
  await page.route('**/rest/v1/rpc/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: 'null' }));
  await page.route('**/rest/v1/profiles**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify([{ id: 'u-1', username: 'qa_user', display_name: 'مستخدم اختبار', avatar: '', show_stats: false, is_private: true }]),
  }));
  await page.route('**/rest/v1/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.route('**/realtime/**', (route) => route.abort());
}

async function enterRoom(page) {
  await page.goto('./#/room?r=' + SLUG, { waitUntil: 'domcontentloaded' });
  const enter = page.getByRole('button', { name: /ادخل الغرفة/ }).first();
  await expect(enter).toBeVisible({ timeout: 30000 });
  await page.getByRole('button', { name: 'لاحقًا', exact: true }).click({ timeout: 1500 }).catch(() => {});
  await enter.click();
  await page.locator('.room-live').first().waitFor({ timeout: 30000 });
  await page.waitForTimeout(1000);
}

test('الروم: الدخول بيفتح الغرفة والخروج بيرجّع المستخدم برّه', async ({ page }) => {
  await prepare(page, { network: true });
  await stubRoom(page);
  await enterRoom(page);
  await expect(page.locator('.room-live .room-name').first()).toBeVisible();

  // زرار الخروج في هيدر الغرفة
  const leave = page.locator('.room-live .room-top .row.gap.wrap button').last();
  await expect(leave).toBeVisible();
  await leave.click();
  await page.waitForTimeout(1200);
  await expect(page.locator('.room-live')).toHaveCount(0);
  await expect(page.locator('#app')).toBeVisible();
});

// مقفول لحد ما نبني غرفة ستَب فيها مستند مشترك: قفل أزرار القراءة بيبان بعد ما الغرفة تتوصل،
// وستَب الـREST مش بيعمل اتصال. الفحص ده بيتم على الغرفة الحقيقية في اختبار الموقع الحي.
test.fixme('الروم: أزرار القراءة مقفولة قبل أي مستند، والضغط بالعافية مش بينطق ولا بيفتح الميك', async ({ page }) => {
  await prepare(page, { network: true });
  await stubRoom(page);
  await enterRoom(page);

  // بلوك المستند المشترك
  const summary = page.locator('details summary', { hasText: 'المستند المشترك' }).first();
  if (await summary.count()) { await summary.click().catch(() => {}); await page.waitForTimeout(600); }

  // صفّر العدادات بعد الدخول (الدخول نفسه بيطلب الميك)
  await page.evaluate(() => { window.__speak = 0; window.__mic = 0; });

  const bar = await page.evaluate(() => {
    const row = [...document.querySelectorAll('.row.gap.wrap')].find((r) => r.querySelector('button') && /اقرا|اقرأ/.test(r.innerText));
    const btns = row ? [...row.querySelectorAll('button')] : [];
    return { count: btns.length, disabled: btns.map((x) => x.disabled) };
  });
  expect(bar.count, 'مفيش أزرار قراءة في الغرفة').toBeGreaterThan(0);
  expect(bar.disabled.every(Boolean), 'أزرار القراءة مفتوحة قبل المستند').toBe(true);

  // ضغط بالعافية: dispatchEvent بيتجاوز حالة disabled
  await page.evaluate(() => {
    const row = [...document.querySelectorAll('.row.gap.wrap')].find((r) => r.querySelector('button') && /اقرا|اقرأ/.test(r.innerText));
    row.querySelectorAll('button').forEach((b) => b.dispatchEvent(new MouseEvent('click', { bubbles: true })));
  });
  await page.waitForTimeout(1200);
  const counts = await page.evaluate(() => ({ speak: window.__speak, mic: window.__mic }));
  expect(counts.speak, 'الغرفة نطقت من غير مستند').toBe(0);
  expect(counts.mic, 'الغرفة طلبت الميك من غير مستند').toBe(0);
});
