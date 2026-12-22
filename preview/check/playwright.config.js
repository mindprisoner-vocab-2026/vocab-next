// إعداد Playwright للاختبارات الآلية.
// الاختبارات المحلية (tests/e2e) بتشتغل على سيرفر ستاتيك محلي، والاختبار الحي (tests/smoke.spec.js) على الموقع المنشور.
// LIVE_ONLY=1 يشغّل اختبار الموقع الحي بس، و BASE_URL يحدد عنوانه.
const { defineConfig, devices } = require('@playwright/test');

const LIVE = process.env.LIVE_ONLY === '1';
const LIVE_BASE = process.env.BASE_URL || 'https://mindprisoner-vocab-2026.github.io/vocab-next/';
const PORT = Number(process.env.PORT || 4173);
const LOCAL_BASE = 'http://127.0.0.1:' + PORT + '/';

module.exports = defineConfig({
  testDir: './tests',
  testIgnore: LIVE ? ['**/e2e/**'] : ['**/smoke.spec.js'],
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['line'], ['html', { open: 'never' }]] : [['line']],
  use: {
    baseURL: LIVE ? LIVE_BASE : LOCAL_BASE,
    locale: 'ar-EG',
    viewport: { width: 390, height: 844 },
    // الاختبار الحي لازم يسيب الـservice worker يشتغل (فيه اختبار بيتأكد إنه بيتسجل).
    serviceWorkers: LIVE ? 'allow' : 'block',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        locale: 'ar-EG',
        // الميك والكاميرا الوهمية للروم — كروم بس، فايرفوكس بيرفض الصلاحية دي.
        permissions: ['microphone'],
        launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
      },
    },
    {
      name: 'firefox',
      use: {
        ...devices['Desktop Firefox'],
        viewport: { width: 390, height: 844 },
        locale: 'ar-EG',
        // فايرفوكس مفيهوش صلاحية microphone زي كروم: بنفعّل الميك الوهمي بالـprefs بتاعته.
        firefoxUserPrefs: { 'media.navigator.streams.fake': true, 'media.navigator.permission.disabled': true },
      },
    },
    {
      name: 'webkit',
      use: {
        ...devices['Desktop Safari'],
        viewport: { width: 390, height: 844 },
        locale: 'ar-EG',
      },
    },
  ],
  webServer: LIVE
    ? undefined
    : {
        command: `python3 -m http.server ${PORT} --bind 127.0.0.1`,
        url: LOCAL_BASE + 'index.html',
        reuseExistingServer: !process.env.CI,
        timeout: 30_000,
      },
});
