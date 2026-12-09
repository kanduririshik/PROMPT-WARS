# Drishti — Accessibility Verification Report (WCAG 2.2 AA)

**Verification Date:** 2026-12-09  
**Automated Scanners:** `@axe-core/playwright` (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) & Google Lighthouse Accessibility Audit

---

## Automated Verification Measurements

| Audit | Scope Tested | Measured Result |
|---|---|---|
| **Lighthouse Accessibility (`http://localhost:3000`)** | Landing page color contrast, ARIA names, landmarks, labels, viewport meta | **`100 / 100`** |
| **Playwright `axe-core` (WCAG 2.2 AA)** | `/` Hero Stage, `/` Portal Chooser Stage, `/` Open Chatbot Region, `/owner`, `/finder`, `/analysis` | **`0` violations** (`0` critical, `0` serious) |
| **Responsive 5-Viewport Overflow Check** | `320x720`, `390x844`, `768x1024`, `1366x768`, `1920x1080` across all 4 routes | **`0` horizontal overflow failures** (`scrollWidth <= innerWidth + 2`) |
| **Keyboard-Only Navigation Check** | First `Tab` focus on landing skip-link + focus-visible `#111111` ring (`3px solid`, `2px` offset) | **Verified** |

---

## Implemented Accessibility Controls
- **Semantic Structure:** Explicit `<header>`, `<main>`, `<footer>`, logical `<h1>`->`<h3>` hierarchy, and skip-to-content links across `/` and [`PortalShell`](components/PortalShell.tsx).
- **Color & Contrast Compliance:** Obsidian (`#111111`) text and buttons on warm parchment (`#F3EEE3` / `#FAF7F0` / `#FFFFFF`) exceed `4.5:1` WCAG AA text contrast and non-text UI border thresholds.
- **Status Independence:** Every [`StatusBadge`](components/StatusBadge.tsx) pairs an explicit icon (`lucide-react`) with descriptive text rather than relying on color alone.
- **Live Announcements & Focus Hygiene:** [`AIDetectivePanel`](components/AIDetectivePanel.tsx) uses `aria-live="polite"`; in-app toasts use `role="status"`; error messages use `role="alert"`; `@media (prefers-reduced-motion: reduce)` suppresses continuous animations; camera/GPS provide manual upload/location alternatives.

---

## Honest Disclosure (Manual Accessibility Limits)
- Automated `axe-core` and Lighthouse `100/100` checks cannot guarantee full compliance across assistive technologies alone. Manual live screen-reader listening tests (NVDA/JAWS/VoiceOver) were not conducted in this automated verification pass.
