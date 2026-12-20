# كلمة (Kalima), vocab-next

Arabic-first vocabulary PWA. Static site on GitHub Pages, backend on Supabase (free plan). No framework, no bundler, no build step: plain ES modules.

Live: https://mindprisoner-vocab-2026.github.io/vocab-next/

## Layout
- `index.html`: static landing page (SEO) plus the app shell. A small script picks `app-mode` or `landing-mode` and then loads `js/app.js`.
- `js/`: app core (`app.js` router and boot, `store.js` local data, `db.js` IndexedDB, `i18n.js`, `quizEngine.js`, `navBadge.js`).
- `js/pages/`: one file per screen (home, scan, practice, community, room, ask, writing, ...). Pages load on demand with `import()`.
- `components/`: reusable UI pieces (word card, quiz runner, modals, atom world, depictions).
- `services/`: data and network (dictionary, community/Supabase REST client, push, TTS, image library, backups).
- `i18n/`: `ar.js` (source), `en.js`, `de.js`, `fr.js`. The Arabic UI must not contain English text.
- `css/styles.css`: all styles.
- `data/`: word packs and distractors. `assets/`: curated local images (only local images are allowed).
- `sw.js`: service worker. Bump `const VERSION` on every deploy, in the same push as the change.
- `tests/e2e/`: automated Playwright suite (see Tests). `tools/build-offline-manifest.py`: regenerates `data/offline-manifest.json` after app files change. `tools/build-dist.py`: builds `dist/` (see Deploy).
- `prev/`, `prev10/`: frozen older builds kept as rollback links (`noindex`). Do not edit.
- `supabase/functions/`: edge functions (source copy, see below). `sql/`: database notes.

## Deploy
1. Edit the source files, then `python3 tools/build-dist.py --version next-XXXXXXXX`. One command rebuilds `dist/`
   from the tracked source, sets that `VERSION` in `dist/sw.js`, drops stale files, and regenerates
   `data/offline-manifest.json` inside `dist/`. `python3 tools/build-dist.py --check` tells you whether `dist/`
   still matches the source (exit 1 if not).
3. `python3 deploy.py <token-file> <path> [<path> ...]` pushes an explicit list of files through the GitHub Contents API and prints OK/FAIL with the blob SHA. Never use `--delete` casually.
4. Check `raw.githubusercontent.com` for what is live. github.io caches for about 2 to 4 minutes.
The token comes from the vault entry "GitHub token (vocab-next)".

## Server side (Supabase project `ihuspujnudlrtiafxbyd`)
- `supabase/functions/kproxy/index.ts`: proxy for third-party services (dictionary, Wiktionary, Datamuse, MyMemory, LanguageTool, Google translate through a Cloudflare worker, page fetch, audio). The deployed copy contains the worker secret in the `x-kp` header; this repo copy has `__KP_SECRET__` in its place.
- `supabase/functions/push/index.ts`: Web Push sender (VAPID). Called by database triggers and by the daily job.
- Edge functions are deployed from the Supabase dashboard (Edge Functions, Code tab). The repo copy is documentation and backup, not the deploy source.
- Secrets that must exist: kproxy uses `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (optional senses cache). push uses `VAPID_PUBLIC`, `VAPID_JWK`, `PUSH_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`. The worker secret for `x-kp` lives in the function code and in the Cloudflare worker `kalima-gt`.
- Database triggers that send push: `sql/push-triggers.sql`.
- Row-level security protects the data. The publishable key in `services/community.js` is meant to be public.
- `.github/workflows/keepalive.yml` pings Supabase every 3 days so the free project stays awake.

## Tests (automated)
`tests/e2e/` is a real Playwright suite that runs on a local static server: no network, no real account, no database
(Supabase is stubbed with route handlers). It covers sign-up/sign-in, saving a word and a note, cloud snapshot and
restore, sentence correction, the "pick the meaning" and "fill the gap" question builders, the room join/leave, and the
failure paths (forced write errors must show a message to the user).

```
npm ci
npx playwright install chromium
npx playwright test --project=chromium      # local suite (tests/e2e)
LIVE_ONLY=1 BASE_URL=https://mindprisoner-vocab-2026.github.io/vocab-next/ npx playwright test   # live smoke
```

`.github/workflows/tests.yml` runs the local suite on every push and pull request.
`.github/workflows/smoke.yml` runs `tests/smoke.spec.js` against the published site.

Rule for generated questions: a question built from a dictionary entry must be inferable from a natural sentence.
A cloze sentence with a date, a citation, a quote, a newspaper or company name, a proper name, more than 12 words, a
semicolon list, or no closing punctuation is rejected, and if no clean sentence is left the question is not made
(`js/quizEngine.js`).
