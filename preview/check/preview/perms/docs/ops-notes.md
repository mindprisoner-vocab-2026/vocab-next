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

## 2026-12-06 (بالليل) — زرار «تحديث كامل» في الهيدر
- **إيه اللي المستخدم بيشوفه**: أيقونة سهم دائري جنب اللوجو فوق في الهيدر الثابت. دوسة واحدة = الصفحة تتجاب من الشبكة من أول وجديد، من أي حالة معلّقة.
- **إزاي بيشتغل**: الزرار `<a href="./?fresh=1">` — يعني حتى لو الجافاسكريبت بتاع التطبيق وقع أو الصفحة علّقت، دوسة الرابط بتنقّل لوحدها. و`js/hard-refresh.js` بيزوّد فوق التنقّل: بيمسح كل كاش الـservice worker ويفك تسجيله، وبعدين `location.replace('./?fresh=<time>')`. فيه مؤقت 700 مللي لو أي خطوة علّقت. أول ما الصفحة الجديدة تحمّل، البارامتر `?fresh` بيتشال من العنوان بـ`history.replaceState`.
- **الإثبات** (Pixel 7 emulation، اللايف، 3 حالات): (أ) تطبيق شغال + SW مسيطر: cache delete = 1، unregister = 1، طلب الصفحة `/?fresh=…` رجع من الشبكة مش من الـSW (transferSize 7647)، والعنوان رجع `/#/`. (ب) صفحة معلّقة (app.js متقفل، سبينر «ثواني، بنجهّز كلمة…» واقف، وفي كاش متسجل): الدوسة مسحت الكاش وجابت الصفحة من الشبكة والتطبيق رجع اشتغل. (ج) جافاسكريبت كله مقفول: الرابط نقل لوحده على `/?fresh=1` (200).
- **ملاحظة**: لو الجافاسكريبت مقفول خالص، صفحة التعريف بتظهر قبل الهيدر فالزرار بيبقى تحت نص الصفحة — حالة نظرية لأن التطبيق نفسه مش بيشتغل من غير JS.
- النسخة: next-22142210.

## 2026-12-06 — حادثة فقد جمل السياق (اتصلحت)
- **السبب:** `services/cleanData.js` كانت بتقرا `item.en` لكل عنصر، وجمل السياق محفوظة `{s, w, at}` → النص فاضي → كل جملة سياق بتتشال. الأمثلة `{en, ar}` كانت سليمة فالباج ما بانش. الباج بقى شغال أول مرة لما اتصلح مسار `import('./services/cleanData.js')` في `js/app.js` (كان `./services` غلط، فالتنضيف مكانش بيشتغل خالص).
- **النافذة:** 19:25–21:13 القاهرة 2026-12-06 (من نشر next-22142215 لحد الإصلاح).
- **الإصلاح:** `cleanList` بقت تعرف شكل العنصر (`s` ثم `en`)، وأي شكل مش معروف بيتساب زي ما هو مش بيتمسح. + `restoreContextsOnce()` بتشتغل عند فتح التطبيق قبل التنضيف وترجّع من `cleandata:backup` و`ctxclean:backup` أي جملة ناقصة (بس لو اللي عند المستخدم أقل)، وبتتخطى المسجل في `ctx:removed` (اللي `removeContext` بيسجله). النسخة الاحتياطية بقت تتضاف على القديمة مش تستبدلها.
- **مفتاح الحالة:** `cleandata:restored:1` (مرة واحدة لكل جهاز).
- **درس:** أي دالة بتنضّف أو تحوّل بيانات محفوظة لازم تقرا الحقل الصح لكل شكل، وتسيبه زي ما هو لو الشكل مش معروف.

## 2026-12-06 — ترميز الإشعارات
- **السبب:** سورس `push-send` نفسه اتخزن في داشبورد Supabase بترميز غلط (UTF-8 اتقري latin1) → نصوص عربية مشوّهة حرفيًا في الملف. النقل سليم: `TextEncoder` UTF-8 و`e.data.json()` بيفك UTF-8.
- **الإصلاح:** الملف اتصحّح واتنشر من الداشبورد. التحقق: اقرا السورس من المحرر بعد reload وتأكد صفر mojibake، ونداء لايف على الدالة لازم يرجع 403 (مش BOOT_ERROR).
- `push` و`kproxy` كانوا سليمين.
- ملاحظة: `push-send` بيشتغل من pg_cron عند الدقيقة ٥ كل ساعة.

## 2026-12-06 — زرار «تحديث كامل»
- بقى بيمسح كاشات `next-*` بس (البيلد ده) ويفك تسجيل الـSW اللي نطاقه نطاق التطبيق. `transformers-cache` (موديل الترجمة) و`prev-*` برّه.
- ملاحظة قائمة: `js/app.js` سطر 228 بيفك تسجيل أي SW على `/vocab-next/` مش `/vocab-next/sw.js`، يعني SW بتاع `/prev/` بيتفك عند كل فتح للتطبيق. مش من الزرار.

## 2026-12-06 — شريط «فيه نسخة جديدة»
- بيقرا آخر إدخال من `data/changelog.js` (نفس مصدر إعلان «اللي اتغير»)، بيعرض ٣ سطور + «+٢ كمان». مفتاح `upd.more` / `upd.less` في i18n.
- كل نشر فيه تغيير بيوصل للمستخدم: ضيف إدخال في `data/changelog.js` وارفع `VERSION` في `js/version.js` مع `sw.js`.

## 2026-12-06 (تكملة) — تسجيل SW بتاع /prev/
- `js/app.js` كان بيفك تسجيل أي SW نطاقه فيه `/vocab-next/` ومش `/vocab-next/sw.js`، فكان بيلغي SW بتاع `/prev/` عند كل فتح للتطبيق.
- بقى بيفك بس اللي نطاقه **بالظبط** نطاق التطبيق وسكربته مش `sw.js` بتاعه. أي نطاق تاني على نفس الدومين بيتسيب.
- إثبات: فتحت /prev/ (سجّل الـSW بتاعه) → reload للتطبيق من غير دوسة على الزرار → التسجيلين لسه موجودين. النسخة next-22142220.

## 2026-12-06 (تكملة) — CI
- رَنَّر جيت هاب بقى Ubuntu 26.04؛ `playwright install --with-deps` بيفشل لأن `libicu74` و`libvpx9` و`libx264-164` و`libxml2` مش موجودين (apt code 100). ده بيمنع WebKit تحديدًا.
- الـworkflow بيشغّل كروم + فايرفوكس (`--with-deps chromium firefox` و`--project=chromium --project=firefox`). WebKit مستبعد لحد ما يتوفر رَنَّر فيه المكتبات دي.
- `keepalive.yml` بيفشل على كل push (run من غير أي jobs، conclusion=failure) — محتاج مراجعة.

## 2026-12-06 (تكملة) — عالم الذرات المرحلة التانية
- `components/sims/cluster.js` (عناقيد/حلقة/شبكة) و`components/sims/ocean.js` (أمواج/تيار/مد وجزر)، مسجلين في `components/depictions.js` ومضافين لقايمة precache في `sw.js`.
- نفس عقد المرحلة الأولى: `mount(canvas, itemId, {mini})` وبيرجع `{stop}`.

## 2026-12-06 (تكملة) — الغرف الصوتية ما كانتش بتتوصل خالص
- `services/rtc.js` كان بيستنى رد السيرفر على `phx_join` برقم الطلب `'1'` بالحرف. التطبيق بيبعت رسالة `speak` قبل ما السوكت يفتح، والرسالة دي بتاخد رقم 1، فالدخول بيطلع برقم 2 → الرد بيوصل ويتجاهله الكود → مفيش presence ولا offer ومفيش اتصال.
- الإصلاح: رقم طلب الدخول بيتحفظ في `joinRef` والرد بيتطابق معاه، و`send()` بقت متبعتش على سوكت لسه مقفول (كان بياخد رقم وياخد استثناء).
- إثبات قبل الإصلاح (لوج سوكت حقيقي من متصفح QA): `OUT speak (ref 1) → open → OUT phx_join (ref 2) → IN phx_reply ref=2 status=ok` والكود بيقارن بـ `'1'`.
- لسه محتاج إثبات `inbound-rtp` على الطرفين بعد ما الكاش يتحدّث. النسخة next-22142222.

## 2026-12-09 00:45 — الغرف العامة لأي زائر، ودخول الضيف من لينك الروم
- **السبب (اتأكد بالدليل)**: `js/pages/rooms.js` كان بيقف عند `if (!C.signedIn())` وبيعرض «الغرف لأصحابك في كلمة» بدل القايمة. الدالة `room_public_list` نفسها مسموح بيها لـanon وبترجّع الغرف العلنية (اتأكد بنداء anon رجّع صف الروم العلني اللي اتفتح للاختبار).
- **الإصلاح**: القايمة بتتعرض لأي حد؛ «افتح روم» للحسابات بس، والزائر بيشوف سطر يشرح إن الدخول كضيف متاح وفتح روم محتاج حساب. `room_public_list` بتتنادى بـ`anon=true` صريح.
- **دخول الضيف**: `signInGuest()` في community.js بتعمل حساب مجهول (Anonymous sign-ins مفعّل في المشروع)، و`room.js` بيناديها لما حد يفتح لينك روم من غير حساب، فبيدخل الغرفة على طول. اسمه في الغرفة «ضيف». لو الإعداد اتقفل، بيرجع لشاشة «اعمل حساب» وبيحفظ الروم في `kRoom`.
- **تحذير مهم**: تعديل SQL المقترح القديم «revoke execute on room_public_list from public, anon» **مينفعش يتنفذ** بعد كده — هيكسر القايمة لأي زائر. لو الهدف تقليل السطح، يتعمل grant على anon + سحب من public بس.
- **ملاحظة**: الحسابات المجهولة بتتراكم في auth.users؛ Supabase بيسمح بحذف غير النشِطة بمهمة مجدولة (محتاج SQL، مش متنفذ).
- النسخة: next-12090042.
