<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Local dev / test notes

- **E2E flakes wholesale with a Next overlay error** (`components.ComponentMod.handler is not a function`, blank page on every spec): this is a stale Turbopack `.next` cache, not a code regression. `rm -rf .next` and rerun `pnpm e2e`. Confirm it's the cache (not real) by checking the prod build + a fresh single run pass first.
- **Scattered guide-page 500s in e2e** (`SyntaxError: Unexpected end of JSON input` in the WebServer log, random subset of `/guides/*` routes, different pages each run): Turbopack dev-server race on concurrent first-compiles of the MDX routes. Dev-only — prod prerenders all guide routes (verified 2026-07-30: fresh `.next` made it worse, warm cache didn't fix it, isolated reruns always pass, prod serves all routes 200). `retries: 1` in `playwright.config.ts` absorbs it; a retried test runs alone, which is the condition under which the compile succeeds. A test that fails its retry too is a real regression.
- **Prefer core Tailwind spacing utilities over arbitrary px.** `top-[57px]` silently did not apply (class not generated); `top-14` / `top-20` worked. Reach for arbitrary values only when no core step fits.
- **axe sweep:** `e2e/axe.spec.ts` covers the Tuner, Note Detector and Metronome tabs in both themes and runs with `pnpm e2e`. `e2e/phone-tuner.spec.ts` adds a 320px sweep with the microphone and metronome both running, and `e2e/tunings.spec.ts` one with Chromatic on. Duel has its own script: `node axe-duel.mjs [baseUrl]` (default `http://localhost:3000`) runs axe-core over the whole Duel flow in both themes: tap mode first (privacy gate → tap turn), then guess mode (setup → privacy gate → guess turn → round result → match over). It seeds the theme through next-themes' `localStorage` key (`colorScheme` alone does nothing here, since `enableSystem={false}`) and loads axe-core from `node_modules` via `eslint-config-next`, so it needs no network. Accent-coloured text goes through `ACCENT_TEXT` (`src/lib/accent-text.ts`): the raw accent token fails AA as text on the light background.
- **Scripted Duel presses need a pause:** the buttons of a new Duel screen, tap pad included, ignore presses for 600 ms (`src/components/duel/ScreenButton.tsx`), so a tap too many can't skip a screen or count towards the tempo. Press through `e2e/support/duel.ts`, or `src/test/duel.tsx` in unit tests.
- **Killing a background `pnpm dev` orphans the node child holding :3000** — the wrapper dies, the server lives. Before starting another server or running `pnpm e2e`, check `netstat -ano | findstr :3000` and `taskkill /PID <pid> /F` the survivor. (2026-07-04: cost one e2e rerun.)

## Offline

- **How it works:** `public/sw.js` stores `/`, every `/_next/static/` file the page names and the fonts its CSS names. `src/components/OfflineSupport.tsx` registers it from the home page, in production builds only. Pages are network-first, static files cache-first. A new page is stored only once all its files are, so the stored set always matches; if one fails or is of the wrong type, the previous set stays.
- **The switch:** set `ENABLED = false` at the top of `public/sw.js` and deploy. Browsers then remove the worker and its caches on their next visit, even if the page itself is broken. In Chromium an empty worker that answers nothing can stay for a while, with several tabs or quick reloads. CI stays green: the tests switch the worker on themselves. Then, or in the same change, take out the sentences about working offline in `HomeIntro.tsx` and the privacy page, and the test for the first in `HomeIntro.test.tsx`. Deleting `sw.js` instead does not work: a browser keeps the worker it has when its script is gone.
- **Never cache** ads, analytics (`/_vercel/*`), other origins, guides or RSC requests. The worker must not even answer them.
- **Every request the worker makes has a time limit.** A worker that waits for ever holds up its replacement (so the switch too) in WebKit, and later visits in Chromium. A page without an answer after 5 seconds is shown from the store, if it is there. A connection that is always slower than that keeps showing the stored version.
- **An install must end within 10 seconds** (`INSTALL_LIMIT_MS`). WebKit stops a worker 10 seconds after its last page is gone, and one stopped halfway blocks every later worker, the switch included, until the browser restarts. An install that fails is tried again on the next visit.
- **Raise the number in `CACHE`** when the worker changes what it stores. An ordinary deploy needs no change here.
- **Anything the home page loads must be named in its HTML or CSS.** A chunk that only a script names (`next/dynamic` with `ssr: false`) would be missing offline.
- **Tests:** `pnpm e2e:offline` (`e2e-offline/`, own config) builds the site and puts a small proxy before it that can drop every connection or imitate a deploy. CI runs it in Chromium, WebKit and Firefox.
- **`pnpm dev` on a port that `pnpm start` used** still gets the worker, which can serve old dev files. Unregister it in devtools or use another port.

## Error boundaries

- `src/app/error.tsx` (root) and `src/app/global-error.tsx` use `@crawfordyoung/ui`'s `RouteErrorFallback` (via the `src/lib/ui.ts` named-export shim) with `homeHref="/"` — root/global boundaries strand the user with no surviving nav, so they get the home link; segment boundaries would keep the app shell and would NOT get one (this app has no segment boundaries, root-only is sufficient).
- **No error reporting service.** The boundaries render the fallback UI only; Sentry was dropped ahead of the move to GCP, so capture lands with that migration.

## AdSense conventions

- **Everything ad-related is env-gated on `NEXT_PUBLIC_ADSENSE_CLIENT` / `NEXT_PUBLIC_ADSENSE_SLOT`.** Unset (the default everywhere but production) → `AdBanner` and `AdSenseLoader` return `null`. Never add ad markup or scripts outside this gate; tests, e2e, axe, and local Lighthouse all assume the ad-free state.
- **Lighthouse deviation (accepted, documented):** production with live ads scores below 100 (third-party ad script + iframe — industry-unavoidable). Local/CI Lighthouse with env unset must stay 100. Don't re-litigate per wave.
- **Ad units render only on pages carrying substantive prose. The homepage is a tool surface with a short intro (`HomeIntro`, rendered server-side through `src/app/page.tsx`) and must never mount `AdBanner` or the loader, whatever the intro's length.** The env gate is not sufficient on its own — a gated unit on a contentless page is still live in production, which is exactly AdSense's _"Google-served ads on screens without publisher content"_ policy violation. The homepage measured 28 visible words with the loader live in the served HTML (2026-07-28, contributing cause of the AdSense rejection); `<AdBanner />` was removed from it. `src/__tests__/home-ads-configured.test.tsx` is the durable guard: it renders the homepage with both ad env vars set and the real ad components, and fails if an ad unit or the loader appears. (e2e can't guard this: it runs with ads env-gated off.)
- **Client-bundle guard:** `src/__tests__/home-bundle.test.ts` follows `TunerApp.tsx`'s local runtime imports transitively (type-only `import type`/`export type … from` clauses skipped, comments before a specifier seen through) and fails if anything it reaches imports `@/lib/guides`, `HomeIntro` or `zod`.
- **The loader lives only in `GuideAdSlot` (via `src/components/AdSenseLoader.tsx`), never in a layout.** With Auto ads on, the loader alone places ads, so a layout-level loader puts ads on the bare homepage and the `/guides` hub (live on every page until the 2026-12 audit). `src/__tests__/adsense-placement.test.ts` fails if any file but `GuideAdSlot` imports the loader or `AdBanner`, or any file but `AdSenseLoader` imports `next/script` (`from`, side-effect `import`, `import()` and `require()`, with quote/template-literal, block- or line-comment, whitespace-before-paren, directory-index and file-extension variants; `importOf()` carries fixture tests for each), if `GuideAdSlot` is imported anywhere but `src/app/guides/[slug]/page.tsx`, if the loader URL is built or written anywhere but `AdSenseLoader`/`src/lib/adsense.ts`, or if any `src/app` file references `adsbygoogle`. The scans cover every extension TypeScript (`allowJs`) or `next.config` (mdx pages) can load. These are source scans on purpose: e2e runs with the ad env unset, where every ad component renders nothing, so e2e can't catch a misplaced mount. Known edge: a client-side navigation from a guide back to `/` keeps the already-loaded script in the document; crawlers and reviewers do full page loads.
- **Verification + canonicals:** the root layout emits `<meta name="google-adsense-account">` (publisher id in `src/lib/adsense.ts`, tested against `public/ads.txt`) on every page regardless of env, and every route declares its own `alternates.canonical` and `openGraph.url` — `e2e/compliance.spec.ts` checks both in the served HTML.
- **Guide pages are the sanctioned `AdBanner` mount (adsense-w2), always through `src/components/GuideAdSlot.tsx`** — it enforces the content floor (`wordCount >= MIN_GUIDE_WORDS`, 500) so an ad can never render on a thin page. Never mount `AdBanner` directly on a route; never mount anything on the `/guides` hub (link list, not prose — `e2e/guides.spec.ts` asserts zero `ins.adsbygoogle` there and on every guide page in the env-unset state).
- **Adding a guide = registry entry in `src/lib/guides.ts` + `src/content/guides/<slug>.mdx` + one explicit import line in `src/app/guides/content-map.ts`.** The content tests (`src/__tests__/guide-content.test.ts`, `src/__tests__/guides.test.ts`) enforce the triple: a registry entry without an MDX file (or under 500 words), an orphan MDX file, or a missing content-map line all fail `just check`. Keep the prose 500–900 words, facts from the app source, links to `/` and 1–2 sibling guides.

## CI

`.github/workflows/ci.yml` runs lint, typecheck, unit tests (100% coverage) + `pnpm audit --audit-level=high`, then build and Playwright e2e. `next build` fetches Geist from Google Fonts, so it needs network access to `fonts.googleapis.com`. CI runs Node 24 to match the Vercel project's production runtime (24.x); `engines.node >=22` resolves to the same major there.

The e2e specs also run in WebKit and Firefox, in CI jobs of their own. Tests tagged `@devtools` (enlarged browser text, dragged fingers) need Chromium's DevTools protocol and run only there. `microphoneHearing(hz)` (`e2e/support/microphone.ts`) gives each browser a microphone; WebKit's is a generated stream, so its permission check isn't tested. This is WebKit on Linux, not Safari on an iPhone.

`e2e/microphone.spec.ts` feeds Chromium a generated 110 Hz sine as a fake mic (`--use-file-for-fake-audio-capture`) and asserts the tuner detects A2 — the behavioural guard for the `microphone=(self)` Permissions-Policy.

## Hosting (GCP move)

Production is still Vercel. `apphosting.yaml` prepares Firebase App Hosting (Cloud Run underneath): scale-to-zero, no env block. When the backend is created, put the two AdSense ids in `apphosting.production.yaml` or the production backend settings (availability BUILD + RUNTIME) so ads stay off everywhere else. `engines.node` is `>=22` because App Hosting supports Node 22+.

Vercel builds only `main` and `preview/**` branches (`git.deploymentEnabled` in `vercel.json`): every project on the account shares 100 deployments a day. Push a commit to `preview/<topic>` when someone needs a preview link.

## Content-Security-Policy

`src/lib/csp.ts` builds the policy and `next.config.ts` serves it on every route as **`Content-Security-Policy-Report-Only`** (#27). It is an observation tool only: there is no `report-uri`/`report-to`, so violations appear only in the console of whoever has devtools open, and nothing is collected.

**Enforcing is parked (2026-12, #36 closed as not planned).** Don't flip `CSP_HEADER_NAME`, and don't grow the AdSense host list as a step towards it. Why:

- **Allowlists:** Google's AdSense CSP guidance (https://support.google.com/adsense/answer/16283098, read via search results; the page was unreachable from the sandbox) recommends a strict policy (nonce + `'strict-dynamic'`) and warns against hand-maintained host allowlists because ad hosts change. An enforcing allowlist would eventually break ads silently.
- **Nonces:** they need per-request values, which forces dynamic rendering (`node_modules/next/dist/docs/app/guides/content-security-policy.md`: "you must use dynamic rendering to add nonces"). That gives up the static prerender this site relies on (TTFB, Lighthouse 100).
- **Hashes/SRI:** Next 16.4's experimental SRI adds `integrity` only to file scripts (`next/dist/server/app-render/required-scripts.js`); the inline flight-data scripts get a nonce or nothing (`next/dist/server/app-render/use-flight-response.js`), and next-themes injects its own inline theme script. So `'unsafe-inline'` stays, even though the guide's SRI example shows `script-src 'self'` alone.
- **Benefit:** small. Nothing here accepts free text or renders user-supplied content: the inputs are range sliders, buttons and the microphone, and besides pages and static files (the service worker `public/sw.js` among them, which `worker-src 'self'` allows) the site serves only the static metadata routes such as `robots.ts` and `sitemap.ts` (no forms, server actions or API routes).

**When to revisit, and what to do:**

- **Next can hash every inline script at build time** (flight data and next-themes included): adopt a hash-based strict policy with `'strict-dynamic'`. Pages stay static.
- **The site gains free text, forms, server actions, API routes or user-supplied content:** that new risk is what justifies going dynamic for a nonce-based strict policy with `'strict-dynamic'`. Weigh it against losing static prerender (and Lighthouse 100) in the PR that adds the feature.
- **In every case, never an enforcing host allowlist.** Any new third-party origin still goes into `csp.ts` with a test.
