/* إثبات إن النطق شغال فعلًا: بيدوس على عنوان الكلمة كأول تفاعل في الصفحة،
   وبيسجّل من عنصر الصوت نفسه: play() وgesture وplaying وcurrentTime وNotAllowedError.
   التشغيل: node tests/audio-probe.js [كلمة]   (بيخرج بكود 1 لو الصوت ماشتغلش) */
const { chromium, devices } = require('@playwright/test');
const BASE = process.env.KALIMA_URL || 'https://mindprisoner-vocab-2026.github.io/vocab-next/';
const WORD = process.argv[2] || 'collaboration';

(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] });
  const ctx = await b.newContext({ ...devices['Pixel 7'], locale: 'ar-EG' });
  const p = await ctx.newPage();
  await p.addInitScript(() => {
    window.__ev = []; window.__els = [];
    const log = (o) => window.__ev.push(Object.assign({ t: Math.round(performance.now()) }, o));
    const op = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const s = this.currentSrc || this.src || '';
      if (!window.__els.includes(this)) window.__els.push(this);
      const el = this;
      if (!el.__wired) {
        el.__wired = 1;
        ['playing', 'waiting', 'canplay', 'ended', 'stalled'].forEach((ev) => el.addEventListener(ev, () => log({ k: ev, at: +el.currentTime.toFixed(2) })));
        el.addEventListener('error', () => log({ k: 'error', code: el.error && el.error.code }));
        el.addEventListener('timeupdate', () => { if (!el.__tu || el.__tu < 4) { el.__tu = (el.__tu || 0) + 1; log({ k: 'timeupdate', at: +el.currentTime.toFixed(2) }); } });
      }
      log({ k: 'play()', src: s.startsWith('data:') ? 'data-url(' + s.length + 'b)' : s.slice(-50), gesture: !!(navigator.userActivation && navigator.userActivation.isActive), muted: el.muted, volume: el.volume });
      const pr = op.apply(this, arguments);
      if (pr && pr.then) pr.then(() => log({ k: 'play-resolved' })).catch((e) => log({ k: 'play-reject', name: e.name }));
      return pr;
    };
    if (window.speechSynthesis) { const sp = speechSynthesis.speak.bind(speechSynthesis); speechSynthesis.speak = (u) => { log({ k: 'tts', text: String(u.text || '').slice(0, 18), lang: u.lang }); return sp(u); }; }
    window.__state = () => window.__els.map((a) => ({ t: +a.currentTime.toFixed(2), paused: a.paused, rs: a.readyState, dur: isFinite(a.duration) ? +a.duration.toFixed(2) : null }));
  });
  await p.goto(BASE, { waitUntil: 'domcontentloaded' });
  const cta = p.getByRole('link', { name: /افتح التطبيق/ });
  if (await cta.count()) { await cta.first().tap(); await p.waitForTimeout(1500); }   // الزائر الجديد: صفحة تعريفية
  await p.evaluate((w) => { location.hash = '#/word/' + encodeURIComponent(w); }, WORD);
  await p.locator('.word-title').waitFor({ state: 'visible', timeout: 30000 });
  await p.waitForTimeout(1000);
  await p.evaluate(() => { window.__ev = []; });
  await p.locator('.word-title').tap();          // أول تفاعل في الصفحة
  await p.waitForTimeout(2700);
  const ev = await p.evaluate(() => window.__ev);
  const state = await p.evaluate(() => window.__state());
  const played = ev.some((e) => e.k === 'playing');
  const advanced = state.some((s) => s.t > 0.1);
  const rejected = ev.filter((e) => e.k === 'play-reject').map((e) => e.name);
  console.log(JSON.stringify({ word: WORD, played, advanced, rejected, state, ev }, null, 1));
  await b.close();
  process.exit(played && advanced && !rejected.length ? 0 : 1);
})();
