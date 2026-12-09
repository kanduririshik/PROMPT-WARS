# Drishti — Automated Test & Coverage Report

**Executed After Final Code Edits (2026-12-09)**  
**Note on Coverage Integrity:** Zero `lib/**/*.ts` production files are excluded (`gemini-client.ts` is included directly in V8 coverage).

| Suite | Command | Result | Duration |
|---|---|---|---|
| ESLint | `npm run lint` | **Passed** (`0` errors, `0` warnings) | — |
| TypeScript Strict Check | `npm run typecheck` | **Passed** (`tsc --noEmit`) | — |
| Vitest Unit, Security & API Integration | `npm run test:coverage` | **47 / 47 Passed** (`8` files, `0` failed, `0` skipped) | `3.37 s` |
| Controlled Matching Benchmark | `npm run eval:matching` | **50 Cases** (`42` non-ambiguous: `Precision=1.0`, `Recall=1.0`, `F1=1.0`; `8` ambiguous) | — |
| Scaling Benchmark (`10 / 100 / 1000`) | `npm run benchmark:scaling` | **`2.05 ms` / `2.653 ms` / `15.93 ms`** | — |
| Next.js Production Build | `npm run build` | **Passed** (`13/13` routes built cleanly) | `~8 s` |
| Playwright Live Browser + WCAG 2.2 AA | `npx playwright test --reporter=list` | **4 / 4 Passed** (`0` failed, `0` skipped) | `36.3 s` |

---

## V8 Coverage Report (`npm run test:coverage` — Mocked Tests Separated From Live E2E)

| Module | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| **All Files (`lib/**/*.ts`)** | **`79.67%`** | **`68.60%`** | **`84.55%`** | **`81.31%`** |
| `lib/ai/prompts.ts` | `100.00%` | `100.00%` | `100.00%` | `100.00%` |
| `lib/workflows/notifications.ts` | `100.00%` | `100.00%` | `100.00%` | `100.00%` |
| `lib/storage/demo-data.ts` | `100.00%` | `100.00%` | `100.00%` | `100.00%` |
| `lib/storage/db.ts` | `93.33%` | `83.33%` | `100.00%` | `100.00%` |
| `lib/workflows/recovery-machine.ts` | `88.00%` | `75.00%` | `100.00%` | `95.65%` |
| `lib/validation/schemas.ts` | `92.59%` | `85.71%` | `100.00%` | `92.59%` |
| `lib/validation/image-validation.ts` | `88.46%` | `89.10%` | `100.00%` | `90.78%` |
| `lib/matching/normalizer.ts` | `91.07%` | `89.36%` | `100.00%` | `91.11%` |
| `lib/matching/engine.ts` | `87.72%` | `78.44%` | `100.00%` | `87.50%` |
| `lib/sync/cross-tab.ts` | `83.92%` | `55.88%` | `70.00%` | `85.18%` |
| `lib/ai/api-security.ts` | `81.39%` | `89.65%` | `100.00%` | `81.39%` |
| `lib/agents/orchestrator.ts` | `78.51%` | `58.73%` | `86.20%` | `81.31%` |
| `lib/ai/gemini-client.ts` | `76.59%` | `51.85%` | `68.75%` | `78.40%` |
| `lib/storage/image-processor.ts` | `18.84%` | `0.00%` | `27.27%` | `17.64%` |

*(Remaining uncovered lines in `image-processor.ts` represent HTML `<canvas>` browser resize/compress routines tested with live JPEG uploads in Playwright Chromium rather than jsdom.)*
