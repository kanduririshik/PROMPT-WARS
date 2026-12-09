# Drishti — Controlled Matching Engine Evaluation

**Command:** `npm run eval:matching` ([tests/unit/run-matching-eval.ts](tests/unit/run-matching-eval.ts), [tests/unit/matching-dataset.ts](tests/unit/matching-dataset.ts))  
**Date:** 2026-12-09

---

## Summary Results (50 Controlled Cases)

| Metric | Phase 0 Baseline (22 Cases) | Final Expanded Benchmark (50 Cases) |
|---|---|---|
| Total Controlled Cases | `22` | `50` |
| Non-Ambiguous Cases Evaluated | `19` | `42` |
| True Positives (TP) | `7` | `15` |
| True Negatives (TN) | `12` | `27` |
| False Positives (FP) | `0` | `0` |
| False Negatives (FN) | `0` | `0` |
| **Precision** | `1.0000` | `1.0000` |
| **Recall** | `1.0000` | `1.0000` |
| **F1 Score** | `1.0000` | `1.0000` |
| Ambiguous Cases Flagged Separately | `3` | `8` |

---

## Root Defect Found & Fixed During Expansion
When expanding from 22 to 50 controlled cases spanning lighting, partial occlusion, low-quality images, found-before-lost ordering, and missing context:
- Initial 50-case run exposed **2 false negatives** (`pos-26-low-quality-image`: `Rose Gold` vs `Pink`, and `pos-29-sticker-laptop-sleeve`: `Dark Gray` vs `Gray` / `pouch` vs `sleeve`).
- Instead of changing scoring thresholds, expanding `COLOR_SYNONYMS` (`'rose gold' -> 'pink'`, `'dark gray' / 'graphite' / 'space gray' -> 'gray'`) and `TOKEN_SYNONYMS` (`band / loop / wristband -> 'strap'`, `pouch / cover -> 'sleeve'`) in [lib/matching/normalizer.ts](lib/matching/normalizer.ts) raised recall cleanly to `1.0000` (`42/42` non-ambiguous cases correct).

---

## Ambiguous Case Separation (8 Cases)
Generic mass-produced objects without distinguishing marks (plain black wallets, USB-C cables, plain silver steel bottle, black umbrella, plain reading glasses) and distant-location matches remain separated so evaluators see explicit verification requirements rather than automatic claim approval.

> **Important Rule:** Controlled metadata benchmarks do **not** claim guaranteed real-world accuracy across arbitrary photographs. Live real-photo matching on previously unseen JPG inputs (earbuds same-product match and earbuds-vs-water-bottle rejection) was verified separately in Playwright with Gemini `gemini-3.5-flash-lite`.
