# Drishti — Website Quality & Accessibility Verification

**Target URL Tested:** `http://localhost:3000` (Next.js 16.5.1 Production Server `next start`)  
**Design Theme:** Warm Parchment `#F3EEE3` + Obsidian `#111111` + Anthropic Editorial Serif (`Newsreader`)

---

## Live Browser Inspection Checklist (`npx playwright test --reporter=list`)

| Surface / Flow | Inspected Behavior | Result |
|---|---|---|
| `/` Landing Hero (Stage 1) | Animated [`DrishtiLogo`](components/DrishtiLogo.tsx) (float, ring pulse, scan sweep), capability pills, `Login & Choose Portal`, `Open Both Demo Portals`, bouncing bottom-right [`FloatingChatbot`](components/FloatingChatbot.tsx) (`POST /api/chat`) | Verified (`0` console errors, `0` axe WCAG 2.2 AA violations) |
| `/` Portal Chooser (Stage 2) | Clicking `Login & Choose Portal` reveals *"Which Portal Would You Like to Log In To?"* with User 1 (`user1` / `demo123`) & User 2 (`user2` / `demo123`) cards, Quick Sign In, Open in New Tab | Verified (`0` axe violations, tab-isolated `SessionStorage`) |
| `/owner` (User 1 Portal) | Photograph upload + drag/drop + live integrated camera preference + `Detect Live Location` / `Live GPS Track` + `Pin on OpenStreetMap` + Web Speech voice dictation + instant cross-tab notification (`"Your item is caught / found!"`) + non-leading Gemini verification form + 6-char CSPRNG handover confirmation | Verified end-to-end across tabs without manual refresh |
| `/finder` (User 2 Portal) | Capture/upload found photograph, private distinguishing evidence, automatic redirect to `/analysis` on submit, claim review (`Accept Claim & Generate Handover Code` / reject), dual confirmation completion | Verified end-to-end |
| `/analysis` (Fresh AI Detective View) | 7-step real agent trace, Gemini detected attributes, **Side-by-Side Product Comparison Verdict** (`Submitted Photo (This Portal)` + `Compared Photo`), `Agent Collaboration Timeline`, direct User 1 alert sender, live OpenStreetMap | Verified for both Same Product (`96%`) & Wrong/Different Product (`0%`) |
| Responsive Viewports (`5`) | `320x720`, `390x844`, `768x1024`, `1366x768`, `1920x1080` across `/`, `/owner`, `/finder`, `/analysis` | Verified (`scrollWidth <= innerWidth + 2` — zero horizontal overflow) |
| Keyboard & Accessibility | Skip-to-content link focused on first `Tab`; dialog roles, labeled inputs, icons + text on status pills, reduced-motion media rule, live region announcements | Verified (`0` critical/serious `axe-core` WCAG 2.2 AA violations; note: Lighthouse CLI and screen-reader audio testing were not executed) |
