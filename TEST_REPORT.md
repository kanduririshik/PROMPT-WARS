# Drishti — Automated Test & Coverage Report

**Executed After Final Code Edits (2026-12-09)**

| Suite | Command | Result | Duration |
|---|---|---|---|
| ESLint | `npm run lint` | **Passed** (`0` errors, `0` warnings) | — |
| TypeScript Strict Check | `npm run typecheck` | **Passed** (`tsc --noEmit`) | — |
| Vitest Unit, Security & API Integration | `npm run test:coverage` | **42 / 42 Passed** (`7` files, `0` failed, `0` skipped) | `4.02 s` |
| Controlled Matching Benchmark | `npm run eval:matching` | **50 Cases** (`42` non-ambiguous: `Precision=1.0`, `Recall=1.0`, `F1=1.0`; `8` ambiguous) | — |
| Next.js Production Build | `npm run build` | **Passed** (`12/12` routes built cleanly) | `~9 s` |
| Playwright Live Browser + WCAG 2.2 AA | `npx playwright test --reporter=list` | **4 / 4 Passed** (`0` failed, `0` skipped) | `35.3 s` |

---

## Vitest Suite Breakdown (42 Tests Across 7 Files)
- [tests/unit/normalizer.test.ts](tests/unit/normalizer.test.ts) — `6` tests: category synonyms, brand normalization, color synonyms (`Rose Gold` -> `pink`, `Dark Gray` -> `gray`), location tokenization.
- [tests/unit/matching-engine.test.ts](tests/unit/matching-engine.test.ts) — `8` tests: compatibility pre-filter, Haversine distance, missing evidence weight renormalization, contradiction penalties, timestamp checks, ranking.
- [tests/unit/validation-and-workflows.test.ts](tests/unit/validation-and-workflows.test.ts) — `7` tests: JPEG/PNG/WebP magic bytes, payload limits, future timestamps, demo tab session isolation, rate-limiting & BroadcastChannel sync, valid/invalid recovery transitions, notification deduplication.
- [tests/unit/gemini-failover.test.ts](tests/unit/gemini-failover.test.ts) — `3` tests (mocked `@google/genai`): deduplicated ordered key loading, instant failover from exhausted primary key (`429 RESOURCE_EXHAUSTED`) to backup key with cooldown pinning, full chain failure behavior.
- [tests/unit/orchestrator.test.ts](tests/unit/orchestrator.test.ts) — `3` tests (mocked `fetch` / `fake-indexeddb`): lost-then-found workflow, duplicate submission idempotency, handover confirmation recovery flow.
- [tests/unit/security-matrix.test.ts](tests/unit/security-matrix.test.ts) — `8` tests: HTTP `405` rejection, `403` cross-origin / `sec-fetch-site: cross-site`, `415` non-JSON `Content-Type`, `400` strict schema extra-field rejection, SVG & pixel-bomb PNG (`12000x12000`) rejection, spoofed `x-forwarded-for` immunity, unsafe URL rejection & prompt wrapper sanitization, CSPRNG code & 24h expiry.
- [tests/integration/api-routes.test.ts](tests/integration/api-routes.test.ts) — `7` tests: `/api/health` zero secret leakage, spoofed JPEG, `413` oversized payload, mocked Gemini success/timeout/auth/rate-limit handling across routes.

---

## V8 Coverage Report (`npm run test:coverage`)
| Module | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| **All Files** | `72.16%` | `59.71%` | `83.05%` | `73.71%` |
| `lib/ai/prompts.ts` | `100.00%` | `100.00%` | `100.00%` | `100.00%` |
| `lib/ai/api-security.ts` | `81.39%` | `89.65%` | `100.00%` | `81.39%` |
| `lib/workflows/notifications.ts` | `100.00%` | `100.00%` | `100.00%` | `100.00%` |
| `lib/workflows/recovery-machine.ts` | `88.00%` | `75.00%` | `100.00%` | `95.65%` |
| `lib/storage/db.ts` | `93.33%` | `75.00%` | `100.00%` | `100.00%` |
| `lib/validation/schemas.ts` | `92.59%` | `85.71%` | `100.00%` | `92.59%` |
| `lib/matching/normalizer.ts` | `87.50%` | `82.97%` | `100.00%` | `91.11%` |
| `lib/matching/engine.ts` | `83.21%` | `71.42%` | `100.00%` | `83.96%` |
| `lib/agents/orchestrator.ts` | `70.30%` | `48.73%` | `75.86%` | `72.70%` |

*(Uncovered lines in `lib/storage/image-processor.ts` and `lib/validation/image-validation.ts` correspond to DOM HTML `<canvas>` pixel scaling paths exercised end-to-end in Playwright Chromium with real JPG photographs rather than jsdom.)*

---

## Playwright Live Browser Suite (`4 / 4 Passed`)
1. **WCAG 2.2 AA, Security Headers, 5 Viewports, Keyboard Nav & Chatbot (`8.9 s`):** Verified `Content-Security-Policy`, `nosniff`, `DENY`, `Permissions-Policy`, keyboard `Tab` focus on `/` (Hero Showcase & Portal Chooser), floating chatbot + live Gemini `/api/chat`, `/owner`, `/finder`, `/analysis`, zero horizontal overflow at `320x720`, `390x844`, `768x1024`, `1366x768`, `1920x1080`, `0` `axe-core` violations, `0` console/page errors.
2. **Negative Resilience (`1.5 s`):** Spoofed image rejection, denied camera & geolocation alert fallback without invented coordinates, preserved form inputs + Retry CTA on simulated Gemini outage.
3. **Full Two-Portal Cross-Tab Live Gemini Recovery (`15.2 s`):** User 1 uploads earbuds JPG -> live Gemini Vision (`1721 ms`) -> User 2 uploads earbuds JPG -> live Gemini Vision + Two-Photo Comparison (`1789 ms`, `Same Product Match`) on fresh `/analysis` -> sends `"Your Item Is Caught"` -> User 1 receives notification without page refresh -> Gemini generates non-leading questions -> User 1 answers -> User 2 reviews & accepts -> 6-char CSPRNG handover code confirmed in both tabs -> persisted `Recovered` status after full page reload.
4. **Wrong Product Photo Comparison (`6.1 s`):** User 1 earbuds JPG vs User 2 cobalt blue water bottle JPG clearly shows side-by-side `Wrong / Different Product` on `/analysis` with `0` false alerts in User 1 Portal.
