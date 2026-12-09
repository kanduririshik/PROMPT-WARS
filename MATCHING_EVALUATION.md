# Drishti — Controlled Matching Evaluation Report

> **Important Scope Notice:** This evaluation measures Drishti's deterministic matching engine (`lib/matching/engine.ts`) on **22 clearly labeled synthetic/controlled test cases** (`tests/unit/matching-dataset.ts`). These metrics verify algorithmic behavior across positive, negative, missing-data, and ambiguous edge cases—they do **not** represent real-world campus accuracy or guaranteed physical ownership identification.

---

## Evaluation Command

```bash
npm run eval:matching
```

---

## Dataset Composition (22 Controlled Cases)

| Category | Case Count | Purpose |
| --- | --- | --- |
| Same object from different angles | 6 | Positive compatibility across synonyms, zones, and timestamps |
| Different objects from different categories | 3 | Pre-filter rejection of incompatible item categories |
| Different objects from the same category | 2 | Differentiating distinct items sharing a broad category |
| Conflicting colors | 3 | Contradiction penalty & rejection when primary colors conflict |
| Conflicting brands | 2 | Pre-filter rejection when known brands conflict |
| Incompatible timestamps | 1 | Pre-filter rejection when found time is >24h before lost time |
| Missing image evidence | 2 | Weight renormalization (`evidence_coverage = 0.60`) when photos are absent (1 positive, 1 negative) |
| Visually similar mass-produced objects | 2 | Ambiguous cases lacking distinguishing marks (must NOT auto-classify as `strong_candidate`) |
| Different locations | 1 | Ambiguous case where item may have been moved across distant zones |

---

## Measured Evaluation Output (Non-Ambiguous Cases: 19)

- **True Positives (TP):** `7`
- **False Positives (FP):** `0`
- **True Negatives (TN):** `12`
- **False Negatives (FN):** `0`
- **Precision:** `1.0000` (100%)
- **Recall:** `1.0000` (100%)
- **F1 Score:** `1.0000`

---

## Ambiguous Cases Reported Separately (3 Cases)

| Case ID | Category | Computed Score | Classification | Behavior Verification |
| --- | --- | --- | --- | --- |
| `amb-18-generic-wallet` | Visually similar mass-produced objects | `86` | `possible_candidate` | Correctly capped below `strong_candidate` because neither report supplies distinctive marks; uncertainty explicitly warns that visual similarity alone does not prove physical ownership. |
| `amb-19-generic-cable` | Visually similar mass-produced objects | `82` | `possible_candidate` | Correctly capped below `strong_candidate` and flagged for verification. |
| `amb-21-diff-locations` | Different locations | `78` | `possible_candidate` | Reports location mismatch uncertainty (`Hostel Block B` vs `Sports Complex Parking`) while preserving candidate for human verification. |

---

## Algorithmic Safeguards Verified

1. **No Random or Hardcoded Percentages:** Every score is dynamically calculated from normalized visual, descriptive, location, and timestamp signals.
2. **Missing Signal Exclusion:** When photographs are absent (`amb-20-missing-images-notebook`), `visual_score` is `null`, remaining weights `(0.30, 0.15, 0.15)` are renormalized, `evidence_coverage` is reported as `0.60`, and missing visual evidence is explicitly listed under `uncertainties`.
3. **Mass-Produced Item Guard:** Without distinguishing characteristics or visible damage/marks, a pair cannot achieve `strong_candidate` regardless of raw similarity score.
