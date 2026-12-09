# Drishti — Efficiency & Performance Report

**Audit Date:** 2026-12-09  
**Tracked Source Size (`git ls-files`):** `< 1 MB` (`830.98 KB` prior commit; zero bloat added)  
**Built Client Assets (`.next/static`):** `1592.2 KB`  
**Gemini Model Configured:** `gemini-3.5-flash-lite` (with automatic failover across `6` configured keys)

---

## Google Lighthouse Verification (`http://localhost:3000`)

| Metric | Phase Baseline | Final Rebuilt App (`app/icon.svg` + Lazy Dynamic UI) |
|---|---|---|
| **Performance** | `99` | **`99`** |
| **Accessibility** | `100` | **`100`** |
| **Best Practices** | `96` *(1 console 404 on `/favicon.ico`)* | **`100`** *(0 console errors after `app/icon.svg`)* |
| **Largest Contentful Paint (LCP)** | `0.8 s` | **`0.8 s`** (under `2.5 s` target) |
| **Cumulative Layout Shift (CLS)** | `0` | **`0`** (under `0.1` target) |

---

## Scaling Benchmark (`npm run benchmark:scaling`)
Tested end-to-end deterministic pre-filtering, similarity scoring, and ranking against synthetic found-report pools of `10`, `100`, and `1,000` active/recovered records:

| Candidate Pool Size | Passed Category/Brand Pre-Filter | Ranked Output | Total Measured Elapsed Time |
|---|---|---|---|
| **10 Reports** | `2` | `1` match | **`2.05 ms`** |
| **100 Reports** | `17` | `1` match | **`2.653 ms`** |
| **1,000 Reports** | `167` | `1` match | **`15.93 ms`** |

---

## Key Efficiency Controls
- **Lazy Dynamic Splitting (`ssr: false`):** [`LiveCameraCapture`](components/PortalReportForm.tsx), [`LeafletMapClient`](components/LocationPicker.tsx), [`FloatingChatbot`](app/page.tsx), and shared [`HandoverRecoveryCard`](components/HandoverRecoveryCard.tsx) load strictly on demand.
- **Vision Cache & In-Flight Deduplication:** Versioned SHA-256 cache (`PROMPT_SCHEMA_VERSION = 'v2'`) plus `inFlightVisionRequests` map prevents redundant `/api/analyze-image` calls; repeat image hash resolved in **`37 ms`** (`0` AI calls) during live Playwright testing.
- **Live Gemini Request Latency:** Live `POST /api/analyze-image` (`~1.72 s`) and live `POST /api/compare-images` (`~1.79 s`) measured separately from client execution overhead; `maxOutputTokens: 1024` bounds response generation.
