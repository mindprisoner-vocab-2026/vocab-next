# Ops notes (internal, keeps state across sandbox resets)

Live: https://mindprisoner-vocab-2026.github.io/vocab-next/  ·  current VERSION: next-22141176
Repo: mindprisoner-vocab-2026/vocab-next (public). Supabase project `ihuspujnudlrtiafxbyd`.

## Deploy
`cd /downloads/vocab-next && for f in <files>; do mkdir -p dist/$(dirname $f); cp $f dist/$f; done; python3 -u deploy.py <token-file> <files>`
Token: vault entry "GitHub token (vocab-next)" (password) -> write to a file with `tools vault write-file`.
Always bump `const VERSION` in sw.js in the same push. Verify live bytes on raw.githubusercontent.com; github.io lags 1-4 min.

## Supabase
- Edge functions (deployed from the dashboard, NOT from the repo): `kproxy`, `push`, `push-send`.
  The repo copy of kproxy has `__KP_SECRET__` where the real Cloudflare worker secret goes.
- Triggers: `messages_push`, `follows_push` (AFTER INSERT ON follows WHEN status='pending') -> `notify_push()` -> `net.http_post` to functions/v1/push.
- `push` handles: kind=daily, kind=test, messages INSERT, follows pending INSERT (title «طلب متابعة», body «<name> عايز يتابعك»).
- `push-send`: hourly cron job `kalima-push-hourly` (5 * * * *) for daily reminder / events / win-back.
- Rate limiting: table `public.rate_limits` + function `public.rate_hit(p_key,p_window,p_limit)` (SECURITY DEFINER, granted to service_role only). kproxy calls it and falls back to its in-memory map if the RPC fails.
- push_subs is empty as of 2026-12-06: no device subscribed anywhere.
- RLS: every public table has RLS on, no policy with a bare `true`. `lookups`, `recovery`, `room_secret`, `senses_cache` have RLS on and zero policies (service-role only).

## CSP
Enforced via meta tag in index.html and the six static pages. index.html: script-src 'self' 'wasm-unsafe-eval' blob: (no unsafe-inline; the boot script lives in js/boot-mode.js). Static pages: style-src 'self' 'unsafe-inline', script-src 'self' (their language scroll lives in js/lang-scroll.js).

## Translation
Word gloss order: gt (Google via Cloudflare worker) then MyMemory. MyMemory can return garbage as matches[0] (e.g. "collaboration" -> «والأفكار»); mmToArabic now picks the first candidate that does not start with «و». Google currently returns 429 from its side.

## Open work (phase 1 security, then 2 reliability, 3 code, 4 compatibility)
1. Translation: cross-check the word gloss against the translated definition; show nothing rather than a wrong gloss.
2. Word page: «الترجمة دي غلط؟» button -> insert into `reports`.
3. Verify `rate_limits` actually receives rows from production traffic.
4. Input validation review for `push`.
5. Phase 2: Playwright tests in `tests/`, GitHub Actions CI, post-deploy smoke.
6. Phase 3: split community.js / scan.js, automate dist/, extend README.
7. Phase 4: run the suite on Firefox and WebKit.

## Phase 1 done (security), 2026-12-06
- CSP enforced: index.html + 6 static pages. Root cause of the unstyled render was `<link rel=stylesheet media=print onload="this.media='all'">`; CSP blocked the inline handler, so the sheet stayed print-only. Fixed by a plain stylesheet link.
- Rate limiting: `rate_limits` + `rate_hit()` in Supabase; kproxy calls it with in-memory fallback.
- Translation: candidate pick skips «و»-prefixed fragments (both mmToArabic and the myMemory provider); wordCard hides a gloss that looks like a fragment and shares no stem with the definition translation.
- «الترجمة دي غلط؟» button on the word page (machine gloss only) -> `reports` via C.report(me.username, 'ترجمة: term | gloss | src'). NOT yet clicked end-to-end with a signed-in account.
- Root /styles.css shim (@import) for old cached HTML.
- Cloudflare Pages: NOT started (user deferred it). Cloudflare login needs a 7-digit code from beinglost2@gmail.com.
- qa6kalima / qa7kalima accounts exist in the DB (follow between them at 12:39). Vault only has qa_kalima1 and qa5kalima.

## 2026-12-06 (مساءً) — إصلاحات وتغييرات
- **kproxy**: مسار بديل لجوجل (clients5) بيرجع نفس شكل gtx ويتخزن في نفس كاش senses_cache (30 يوم). السبب: جوجل بيرجع 429 من شبكة الـedge function، وميمزوري حصته اليومية بتخلص. لو الاتنين وقعوا، الكلمة اللي اتفتحت قبل كده بتفضل شغالة من الكاش.
- **push**: حد لحجم الجسم 32KB (413) + مقارنة السر بثابت الوقت. اتنشر من الداشبورد واتأكد بالتنفيذ (net._http_response: 200 للطلب الصح، 413 للكبير).
- **الخصوصية**: خطوة «حسابك خاص؟» اتضافت جوه «تعديل الملف» (كانت في إعدادات الحساب بس). الافتراضي للحسابات الجديدة = خاص (profiles.is_private default true).
- **باج اتصلح**: تعديل الملف كان بيقف عند خطوة النبذة لو النبذة فاضية أو المستخدم دوس «إلغاء»، فالإيموجي والنشاط والخصوصية ما كانوش بيظهروا.
- **الاختبارات**: playwright.config.js + tests/smoke.spec.js في الريبو. الزائر الجديد بيشوف صفحة تعريفية الأول، فلازم خطوة «افتح التطبيق» في أول كل اختبار (ده اللي كان بيخلي الاختبارات حمرا).
- **مفتوح**: ملف .github/workflows/smoke.yml اترفض من GitHub (التوكن مالوش صلاحية Workflows) — لازم يتضاف من واجهة جيت هاب. والاختبارات لسه محتاجة جولة تظبيط مهل/selectors لحد ما تبقى خضرا.

## 2026-12-06 (بالليل) — النطق
- **السبب**: (١) `speak()` كان بيشغّل التسجيل بس لو `readyState >= 3`، وإلا بيروح لصوت الجهاز (سكوت على موبايل من غير صوت إنجليزي). (٢) راوت `kproxy?k=tts` ما كانش متعمل أصلًا (404)، فصوتنا ما كانش موجود لأي لغة.
- **الحل**: راوت `tts` جديد في kproxy (جوجل TTS، MP3، بيتكاش على الجهاز)، والترتيب: تسجيل بشري → صوتنا → صوت الجهاز. الـ`play()` بقى جوّه نفس الدوسة.
- **الإثبات** (Pixel 7 emulation، اللايف): gesture=true، src = MP3 14615 بايت، playing عند 0.00، timeupdate 0.19/0.45/0.72/0.98، ended عند 1.37s، مفيش NotAllowedError.
- النسخة: next-22141960.
