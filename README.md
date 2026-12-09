# Drishti — The Vision and Intelligence

> **See Beyond. Find What Matters.**  
> *PromptWars x NIAT Aurora University — Problem Statement 1: The Lost & Found Detective*

Drishti is a lightweight, full-stack Next.js App Router prototype that connects **Lost Item Owners (User 1)** and **Found Item Reporters (User 2)** using Google Gemini multimodal vision, explainable multi-signal matching, non-leading ownership verification, live cross-tab notifications, and dual-confirmed item recovery.

---

## Key Capabilities
- **Two-Stage Editorial Landing Page (`/`)**: Smooth animated [`DrishtiLogo`](components/DrishtiLogo.tsx) welcome screen transitioning on Login into the **User 1 Portal** (`/owner`, demo `user1` / `demo123`) and **User 2 Portal** (`/finder`, demo `user2` / `demo123`) chooser, plus a bouncing **Drishti AI Assistant** chatbot (`/api/chat`).
- **Gemini Multimodal Vision (`POST /api/analyze-image`, `POST /api/compare-images`)**: Analyzes previously unseen uploaded or camera-captured photographs dynamically (`gemini-3.5-flash-lite`), caches SHA-256 content hashes with schema versioning & concurrent request deduplication, and supports automatic multi-key failover (`GEMINI_API_KEY` + `GEMINI_BACKUP_API_KEYS`).
- **Fresh AI Analysis & Live OpenStreetMap (`/analysis`)**: Displays a 7-step real agent execution trace, **side-by-side uploaded photo comparison verdicts** (*Same Product Match* vs *Possible Match* vs *Wrong / Different Product*), direct `"Your item is caught / found!"` notifications to User 1, and permission-based live GPS + Nominatim OpenStreetMap pins.
- **Coordinated Recovery Workflow**: Gemini generates 1–3 non-leading ownership questions from private finder evidence without leaking answers (`POST /api/generate-questions`), assesses responses (`POST /api/verify-ownership`), and enforces CSPRNG 6-character handover codes with 24-hour expiration and dual-portal confirmation.
- **Same-Browser Two-Tab Sync**: Stores reports and binary image blobs locally in `DrishtiDB` (`IndexedDB` via `Dexie.js`) and synchronizes updates across tabs in real time via `BroadcastChannel` (`SessionStorage` per tab).

---

## Technology Stack
- **Frontend:** Next.js 16.5.1 (App Router), React 19, TypeScript (strict), Tailwind CSS v4, `Newsreader` editorial serif typography (`#F3EEE3` / `#111111`), `lucide-react`, `leaflet` (OpenStreetMap)
- **Backend & AI:** Next.js Node.js API Route Handlers (`/api/analyze-image`, `/api/compare-images`, `/api/generate-questions`, `/api/verify-ownership`, `/api/chat`, `/api/health`), `@google/genai`, `zod`
- **Storage & Sync:** `Dexie.js` (`IndexedDB`), `BroadcastChannel`, `SessionStorage`
- **Testing & Quality:** Vitest + v8 Coverage, Playwright, `@axe-core/playwright`, ESLint 9, TypeScript `tsc --noEmit`

---

## Security & Prototype Limitations (Honest Disclosure)
- **Server-Side API Keys:** Gemini credentials stay strictly in server environment variables (`GEMINI_API_KEY`, `GEMINI_BACKUP_API_KEYS`) and are never exposed in client bundles (`0` client bundle leaks verified).
- **Same-Browser Scope:** Because Drishti uses browser-local IndexedDB (`DrishtiDB`) without an external cloud database, reports, photos, and notifications sync across tabs **within the same browser profile and website origin** rather than across separate devices.
- **Demo Credentials Boundary:** `user1` / `user2` (`demo123`) simulate participant workflows in `SessionStorage` and do not constitute production identity authentication; local IndexedDB data remains inspectable by the device owner.
- **Rate Limiting Boundary:** Built-in sliding-window rate limiting runs per server instance alongside CSP, Same-Origin checks, HTTP `405`/`415`/`413` enforcement, magic-byte validation, and binary header dimension bounds (`<= 8192 px`, `<= 25 MP`).

---

## Verification & Documentation
- [BASELINE_AUDIT.md](BASELINE_AUDIT.md) — Phase 0 technical audit & rollback checkpoint
- [SECURITY_AUDIT.md](SECURITY_AUDIT.md) — Security controls, header audit, & architectural boundaries
- [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md) — Caching, image compression, & latency measurements
- [MATCHING_EVALUATION.md](MATCHING_EVALUATION.md) — 50-case controlled evaluation (`Precision=1.0, Recall=1.0, F1=1.0` on 42 non-ambiguous cases; 8 ambiguous separated)
- [TEST_REPORT.md](TEST_REPORT.md) — 42/42 Vitest + 4/4 Playwright + `axe-core` WCAG 2.2 AA results
- [WEBSITE_VERIFICATION.md](WEBSITE_VERIFICATION.md) — 5-viewport UI & keyboard inspection results
- [SCORING_CHECKLIST.md](SCORING_CHECKLIST.md) — Full 7-parameter evidence matrix
- [DEPLOYMENT.md](DEPLOYMENT.md) — Local & Vercel setup steps
