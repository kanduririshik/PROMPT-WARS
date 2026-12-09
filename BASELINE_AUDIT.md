# Drishti — Phase 0 Independent Baseline Audit

**Audit Date:** 2026-12-09  
**Rollback Checkpoint:** `main` @ `baseline-mission-100` (`309902a`, single branch)  
**Tracked Source Footprint:** `776.22 KB` (`.env.local` excluded and verified untracked)  
**Production `.next/static` Size:** `1451.47 KB`  
**Dependency Audit (`npm audit`):** `0` known vulnerabilities across 602 packages (`0` critical/high/moderate/low)

---

## Reproduced Baseline Measurements

| Check | Command | Baseline Result |
|---|---|---|
| Lint | `npm run lint` | 0 errors, 0 warnings |
| Typecheck | `npm run typecheck` | Passed (`tsc --noEmit` strict) |
| Unit & Integration | `npm run test:coverage` | 6 files, 34 passed (`73.92%` stmts, `61.00%` branch, `81.30%` funcs, `75.41%` lines) |
| Matching Benchmark | `npm run eval:matching` | 22 cases (19 non-ambiguous: TP=7, TN=12, FP=0, FN=0, F1=1.00; 3 ambiguous) |
| Production Build | `npm run build` | Compiled & built cleanly (Next.js 16.5.1) |
| E2E & Accessibility | `npx playwright test` | 4 / 4 passed; 0 `axe-core` WCAG 2.2 AA violations |

---

## Concrete Findings Ranked by Severity

| Severity | Area | Finding & File Reference | Planned Improvement |
|---|---|---|---|
| **High** | Browser Security Headers | `next.config.ts` lacks `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` (`frame-ancestors 'none'`), `Referrer-Policy`, and `Permissions-Policy`. | Configure full restrictive CSP compatible with Next.js, OpenStreetMap tiles, Nominatim, `blob:`/`data:` previews, and `camera/geolocation/microphone=(self)`. |
| **High** | API Request & Origin Enforcement | `app/api/analyze-image/route.ts`, `compare-images`, `generate-questions`, `verify-ownership`, and `chat` do not enforce `Content-Type: application/json`, Same-Origin/Site checks, HTTP `405` handlers, or uniform pre-parse size limits on `generate-questions`/`verify-ownership`/`chat`. Zod object schemas also permit extra unknown JSON fields. | Extract shared `lib/ai/api-security.ts` helper enforcing `Content-Type`, safe Same-Origin check, raw size cap before `JSON.parse`, `.strict()` Zod request schemas, and consistent sanitized responses + `405` handling. |
| **Medium** | Rate Limit Header Spoofing | `lib/ai/rate-limit.ts` trusts client-mutable `x-forwarded-for` first when determining client key. | Prefer platform/trusted request IP headers (`x-vercel-forwarded-for`, `cf-connecting-ip`, `x-real-ip`) with origin/session fingerprinting rather than raw client-spoofable first-hop `x-forwarded-for` alone, and document single-instance vs Vercel WAF boundaries honestly. |
| **Medium** | Image Decompression / Dimension Bounds | `lib/validation/image-validation.ts` checks magic bytes + size, but does not parse encoded width/height headers on JPEG/PNG/WebP server-side before forwarding to Gemini. | Add lightweight pure-TypeScript JPEG/PNG/WebP dimension header parser (`<= 8192 px` dimension cap, `<= 25 MP` pixel cap) so oversized image bombs are rejected before AI processing. |
| **Medium** | Recovery & Handover Code Security | `lib/workflows/recovery-machine.ts` has a `Math.random()` fallback in `generateDemoConfirmationCode()`, no handover code expiration (`handoverCodeExpiresAt`), and no bounded failed handover code attempt counter. | Enforce `crypto.getRandomValues` (failing cleanly if CSPRNG unavailable), 24-hour code expiry, and max 5 confirmation code attempts before requiring reviewer reissue. |
| **Medium** | AI Cache Versioning & Request Deduplication | `lib/agents/orchestrator.ts` keys `image_analysis` strictly by `imageHash` without `model` + schema version (`PROMPT_SCHEMA_VERSION`), and simultaneous calls with the same hash do not share one in-flight promise. `lib/ai/gemini-client.ts` also omits `maxOutputTokens`. | Include `model` and `schemaVersion` validation when hitting `db.image_analysis`, deduplicate concurrent identical in-flight vision analysis requests, and enforce bounded `maxOutputTokens` in Gemini config. |
| **Medium** | Controlled Matching Evaluation Scale | `tests/unit/matching-dataset.ts` evaluates 22 cases instead of a broader 50-case matrix covering partial occlusion, low-quality images, missing metadata, competing candidates, and contradictory timestamps. | Expand controlled dataset to 50 independent test scenarios covering all problem-statement challenging groups and re-measure precision, recall, F1, and ambiguous separation. |
| **Low** | Security, Client Bundle & E2E Negative Matrix | Missing automated security regression tests for `405`, bad `Content-Type`, cross-origin requests, strict extra fields, pixel-dimension limits, handover expiry/attempts, client-bundle secret scanning, and 5-viewport (`320px` to `1920px`) keyboard-only checks. | Add dedicated `tests/unit/security-matrix.test.ts`, extend API integration & Playwright E2E coverage, and add post-build static bundle credential verification. |
