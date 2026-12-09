# Drishti — The Vision and Intelligence

**Tagline:** *See Beyond. Find What Matters.*  
**Competition:** PromptWars x NIAT Aurora University — *Problem Statement 1: The Lost & Found Detective*

Drishti is a lightweight, full-stack AI-powered Lost & Found platform featuring **two independent demonstration portals** (`User 1` Lost Item Owner & `User 2` Found Item Reporter) synchronized in real time across browser tabs using `BroadcastChannel` and shared IndexedDB (`DrishtiDB`), powered by the official Google Gen AI SDK (`@google/genai`).

---

## Core Architecture

- **Two-Portal Entry & Independent Tab Sessions (`/`)**:
  - **User 1 Portal (`/owner` — *Find My Lost Item*)**: Demo account `user1` / `demo123` stored per-tab in `SessionStorage`.
  - **User 2 Portal (`/finder` — *Report a Found Item*)**: Demo account `user2` / `demo123` stored per-tab in `SessionStorage`.
  - Includes one-click **Quick Demo Login** and **Open Both Demo Portals** to test both participants side-by-side in separate tabs of the same browser.
- **Same-Browser Cross-Tab Synchronization (`BroadcastChannel` + `DrishtiDB`)**:
  - Submitting a matching found report in User 2 triggers automatic one-to-many candidate matching, persists the match and notification in `DrishtiDB`, and immediately notifies User 1 in the other tab **without manual page refresh** (with `focus`/`visibilitychange` fallback).
- **Genuine Gemini Multimodal Intelligence (`gemini-3.5-flash-lite`)**:
  - `POST /api/analyze-image`: Extracts observable item traits (`item_name`, `category`, `brand`, `colors`, `material`, `shape`, `distinctive_features`, `visible_damage`, `description`, `uncertainties`) from arbitrary unseen photos, with SHA-256 content-hash caching.
  - `POST /api/compare-images`: Bounded direct side-by-side comparison (up to 3 top candidates per submission).
  - `POST /api/generate-questions` & `POST /api/verify-ownership`: Generates 1–3 non-leading verification questions from User 2's private distinguishing evidence without exposing answers, and assesses User 1's responses semantically (`supported` / `unsupported` / `inconclusive`).
- **6 Collaborating Agent Modules**:
  - `Vision Intelligence Agent` (Gemini), `Context Intelligence Agent` (Deterministic + Haversine GPS distance), `Matching Detective Agent` (Hybrid), `Notification Agent` (Event-driven), `Ownership Verification Agent` (Gemini), and `Recovery Coordination Agent` (Deterministic state machine + 6-character confirmation code + dual handover confirmation).
- **Live Camera, GPS Location & Interactive OpenStreetMap**:
  - User-initiated `navigator.mediaDevices.getUserMedia` camera capture (with rear camera preference, retake, confirm, and upload fallback) and `navigator.geolocation.getCurrentPosition` GPS capture with interactive Leaflet OpenStreetMap previews and `Open Directions` links.

---

## Honest Prototype Limitations

- **Same-Browser Scope**: `DrishtiDB` (IndexedDB) and `BroadcastChannel` synchronize only within the same browser profile and origin. Separate devices or separate browser profiles do not sync without a shared backend database.
- **Demo Authentication**: Public credentials (`user1` / `user2`, password `demo123`) isolate tab sessions via `SessionStorage` for hackathon evaluation and do not provide production security or server-side identity isolation.
- **Local Handover Code**: The 6-character confirmation code coordinates dual confirmation in the demo and is not production cryptographic verification.
- **Local Notifications**: All alerts are in-app IndexedDB + `BroadcastChannel` notifications (no SMS, email, or external push).

---

## Quick Start

```bash
npm install
# Configure GEMINI_API_KEY and GEMINI_MODEL=gemini-3.5-flash-lite in .env.local
npm run dev
```

### Verification Commands

```bash
npm run lint
npm run typecheck
npm run test:coverage
npm run eval:matching
npm run build
npm run test:e2e
```
