# Drishti — Efficiency & Performance Report

**Audit Date:** 2026-12-09  
**Tracked Source Size (`git ls-files`):** `801.17 KB` (well under 5 MB limit)  
**Built Client Assets (`.next/static`):** `1453.2 KB`  
**Gemini Model Configured:** `gemini-3.5-flash-lite` (with automatic multi-key failover across 6 keys)

---

## Implemented Optimizations

1. **Versioned Vision Analysis Cache & In-Flight Request Deduplication ([lib/agents/orchestrator.ts](lib/agents/orchestrator.ts)):**
   - Stores SHA-256 content hashes in `DrishtiDB.image_analysis` tagged with `model` and `schemaVersion: 'v2'`.
   - Deduplicates concurrent `runVisionIntelligenceAgent` calls sharing the same `imageHash` via `inFlightVisionRequests` map so simultaneous submissions never issue duplicate `/api/analyze-image` calls.
   - Failed/invalid Gemini outputs are never cached.
2. **Pre-Filtered Bounded Candidate Comparison ([lib/matching/engine.ts](lib/matching/engine.ts), [lib/agents/orchestrator.ts](lib/agents/orchestrator.ts)):**
   - Queries active opposite-type records (`status !== 'Recovered' && status !== 'Closed'`), rejects incompatible categories/colors/brands/timestamps deterministically before calling `/api/compare-images`, and caps direct Gemini two-photo comparisons to `MAX_DIRECT_IMAGE_COMPARISONS_PER_SUBMISSION = 3`.
3. **Client Image Compression & Object URL Hygiene ([lib/storage/image-processor.ts](lib/storage/image-processor.ts), [components/StoredImagePreview.tsx](components/StoredImagePreview.tsx)):**
   - Resizes uploads exceeding `1600 px` and compresses iteratively toward `<= 1 MB` binary Blob storage in IndexedDB; revokes temporary preview URLs on unmount/replace.
4. **Atomic Tab Locks with Stale-Lock Recovery ([lib/agents/orchestrator.ts](lib/agents/orchestrator.ts)):**
   - Acquires timestamped `matchLockKey` inside Dexie transactions, cleanly releases the lock in `finally`, and automatically recovers stale locks older than `45,000 ms`.
5. **Dynamic Leaflet Map & Event-Driven Cross-Tab Sync ([components/LocationPicker.tsx](components/LocationPicker.tsx), [lib/sync/cross-tab.ts](lib/sync/cross-tab.ts)):**
   - Leaflet map loads asynchronously (`next/dynamic` with `ssr: false`); tabs communicate via `BroadcastChannel` (`drishti_sync_channel`) with zero background polling loops.
6. **Bounded Token Budget ([lib/ai/gemini-client.ts](lib/ai/gemini-client.ts)):**
   - Applies `maxOutputTokens: 1024`, bounded timeouts (`25,000 ms`), limited transient retries (`maxRetries = 1`), and immediate cooldown skip for exhausted/invalid API keys.

---

## Measured Execution Metrics

| Metric | Observed Measurement | Source |
|---|---|---|
| Live Gemini Vision Call (`POST /api/analyze-image`, earbuds JPG) | `1721 ms` | Playwright live `/analysis` run trace |
| Cached Repeat Image Vision Lookup (same hash) | `37 ms` (0 Gemini calls) | Playwright live `/analysis` run trace |
| Live Gemini Two-Photo Match (`POST /api/compare-images`, 1 pair) | `1789 ms` | Playwright live `/analysis` run trace |
| Duplicate Submit / Cross-Tab Notification Creation | `0` duplicate matches; `9 ms` notif event | Playwright live two-tab run |
| Vitest 7-File Suite Execution Time | `4.02 s` | `npm run test:coverage` |
| Playwright 4-Scenario Cross-Tab E2E Duration | `35.3 s` | `npx playwright test --reporter=list` |

> **Honest Note:** External Gemini latency varies by network and Google AI Studio tier response time (~1.7–3.3 s observed locally); client UI and IndexedDB operations execute deterministically in tens of milliseconds. Lighthouse CLI was not run in this environment; responsive layout and zero CLS/overflow were verified across 5 Playwright Chromium viewports (`320px`, `390px`, `768px`, `1366px`, `1920px`).
