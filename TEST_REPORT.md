# Drishti — Test Execution Report

All checks below ran directly against the final source code and production `.next` build.

---

## 1. Static Checks & Production Build

| Check | Command | Result |
| --- | --- | --- |
| ESLint | `npm run lint` | Passed (0 errors, 0 warnings) |
| TypeScript (`tsc --noEmit`) | `npm run typecheck` | Passed (0 errors) |
| Production Build | `npm run build` | Passed (`/`, `/owner`, `/finder`, and 5 API routes compiled) |

---

## 2. Unit & Backend Integration Tests (Vitest)

- **Command:** `npm run test:coverage`
- **Result:** `5 test files passed, 31 tests passed, 0 failed, 0 skipped`
- **Mocking Distinction:** Vitest unit/route tests mock `@google/genai` and `fetch` for deterministic verification of schemas, magic-byte validation, Haversine GPS math, `SessionStorage` auth, `BroadcastChannel` sync, state transitions, and error mapping. Live Gemini API execution was tested in Playwright E2E (Section 4).

### Coverage Summary (`@vitest/coverage-v8`)
- `lib/workflows/` (`notifications.ts`, `recovery-machine.ts`): **91.17% stmts / 93.93% lines**
- `lib/validation/` (`schemas.ts`, `image-validation.ts`): **91.83% stmts / 91.83% lines**
- `lib/matching/` (`engine.ts`, `normalizer.ts`): **83.21% stmts / 83.96% lines**
- `lib/storage/db.ts` & `session.ts`: **93.33% / 82.35% stmts**
- `lib/ai/` (`prompts.ts`, `rate-limit.ts`): **78.37% stmts / 81.81% lines**
- `lib/agents/orchestrator.ts` & `lib/sync/cross-tab.ts`: **74.09% / 73.21% stmts**
- **Combined `lib/` (excl. `gemini-client.ts`):** **75.59% stmts / 77.21% lines / 83.65% funcs**

---

## 3. Controlled Matching Evaluation (`npm run eval:matching`)

- **22 labeled cases:** `TP=7, TN=12, FP=0, FN=0` (`Precision=1.00, Recall=1.00, F1=1.00`) on 19 non-ambiguous cases, with 3 ambiguous cases (`amb-18-generic-wallet`, `amb-19-generic-cable`, `amb-21-diff-locations`) capped at `possible_candidate`. See [MATCHING_EVALUATION.md](MATCHING_EVALUATION.md).

---

## 4. Two-Portal Cross-Tab Playwright E2E & Accessibility (`npx playwright test --reporter=list`)

- **Result:** `3 passed, 0 failed, 0 skipped` (`25.4s`)

| Test | Gemini Mode | Result |
| --- | --- | --- |
| 1. Landing (`/`), `/owner`, `/finder` — `axe-core` WCAG 2.2 AA & 4/3 viewports (`390x844`, `1366x768`, `1920x1080`) | N/A | Passed (`3.0s`, 0 violations, 0 overflow, 0 console/page errors) |
| 2. Invalid `.jpg` rejection, denied camera permission fallback, & simulated 503 AI failure resilience | Mocked 503 for error test | Passed (`1.5s`) |
| 3. **Two-Portal Automatic AI Recovery:** User 1 (`/owner`) & User 2 (`/finder`) in two independent tabs, live Gemini vision + direct image comparison + AI Detective + instant cross-tab notification without refresh + Gemini verification questions & assessment + random 6-char handover code + dual confirmation (`Recovered`) + reload persistence + logout | **Live `gemini-3.5-flash-lite`** | Passed (`17.4s`) |
