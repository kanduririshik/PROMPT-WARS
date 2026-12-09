# Drishti — Security Audit & Boundary Disclosure

**Audit Date:** 2026-12-09  
**Client Bundle Secret Scan (`.next/static`):** `0` credential or key pattern matches (`GEMINI_API_KEY`, `GEMINI_BACKUP_API_KEYS`, `AQ.Ab8RN6`, `AIza`)  
**Tracked Secrets Check (`git ls-files ".env*"`):** `0` `.env*` files tracked; `.env.local` excluded via `.gitignore`  
**Dependency Audit (`npm audit`):** `0` vulnerabilities (`0` critical, `0` high, `0` moderate, `0` low across 602 packages)

---

## Implemented Controls & Observed Verification

| Security Control | Implementation | Source File | Verification |
|---|---|---|---|
| **HTTP Security Headers** | `Content-Security-Policy` (`default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`, OpenStreetMap `img-src`/`connect-src`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), geolocation=(self), microphone=(self), payment=(), usb=()` | [next.config.ts](next.config.ts) | Verified in live Playwright HTTP response headers |
| **Server-Only Credentials + Multi-Key Failover** | Primary `GEMINI_API_KEY` and backup `GEMINI_BACKUP_API_KEYS` remain strictly server-side (`runtime = 'nodejs'`), never exposed in `NEXT_PUBLIC_*` or API responses; browser execution throws if non-Node runtime is detected | [lib/ai/gemini-client.ts](lib/ai/gemini-client.ts) | `0` client bundle matches; 3 failover unit tests passed |
| **Endpoint Method & Origin Guards** | Shared `validateSecuredJsonPost` + `methodNotAllowedResponse` across all 5 AI routes enforcing `POST` (`405`), Same-Origin / `sec-fetch-site !== 'cross-site'` (`403`), `Content-Type: application/json` (`415`), raw size cap (`413`), JSON parse (`400`), and `.strict()` Zod rejection of extra keys (`400`) | [lib/ai/api-security.ts](lib/ai/api-security.ts), [lib/validation/schemas.ts](lib/validation/schemas.ts) | Tested in [tests/unit/security-matrix.test.ts](tests/unit/security-matrix.test.ts) & [tests/integration/api-routes.test.ts](tests/integration/api-routes.test.ts) |
| **Spoof-Resistant Rate Limit Keying** | Prefers platform single-IP headers (`x-vercel-forwarded-for`, `cf-connecting-ip`, `x-real-ip`) over client-supplied `x-forwarded-for` before fallback bucketing; returns `429` + `Retry-After` | [lib/ai/rate-limit.ts](lib/ai/rate-limit.ts) | Verified via unit test |
| **Upload Signature & Decompression Guard** | Magic-byte validation for JPEG, PNG, and WebP (rejecting renamed files & SVG XML), plus binary header parser rejecting width/height `> 8192 px`, total pixels `> 25 MP`, or `< 16 px`, plus client canvas re-encode stripping EXIF metadata toward `<= 1 MB` | [lib/validation/image-validation.ts](lib/validation/image-validation.ts), [lib/storage/image-processor.ts](lib/storage/image-processor.ts) | Verified via unit & Playwright negative tests |
| **Prompt Injection & XSS Defense** | User text wrapped via `<untrusted_data field="...">` with embedded closing tag stripping; React inert text rendering without `dangerouslySetInnerHTML`; `isSafeExternalHttpUrl` URL scheme guard; forced `requires_reviewer_assessment: true` | [lib/ai/prompts.ts](lib/ai/prompts.ts), [app/api/verify-ownership/route.ts](app/api/verify-ownership/route.ts) | Tested in security matrix |
| **Recovery State Machine & CSPRNG Codes** | `globalThis.crypto.getRandomValues` 6-character confirmation codes, 24-hour TTL (`handoverCodeExpiresAt`), max 5 verification code attempts (`MAX_HANDOVER_CODE_ATTEMPTS`), valid transition enforcement, dual confirmation before `Recovered` | [lib/workflows/recovery-machine.ts](lib/workflows/recovery-machine.ts), [lib/agents/orchestrator.ts](lib/agents/orchestrator.ts) | Tested in unit & E2E tests |

---

## Honest Architectural Boundaries & Limitations
- **Same-Browser Storage Boundary:** All reports, images, private distinguishing evidence, claims, and confirmation codes are stored in the local browser's `DrishtiDB` (IndexedDB). The device user can inspect IndexedDB locally, and records do not sync across separate devices or browser profiles.
- **Simulated Participant Accounts:** `user1` / `user2` (`demo123`) are public hackathon demonstration roles using tab-scoped `SessionStorage`. They do not authenticate real user identities.
- **Per-Instance Rate Limiter:** In-memory sliding-window rate limiting runs per warm Node.js serverless instance; globally distributed enforcement across multi-region edge replicas requires Vercel Firewall / WAF rules or Redis-backed stores (not added to preserve zero external DB setup).
- **Camera & Geolocation Privacy:** Hardware streams and GPS coordinates activate strictly on explicit user action (`Open Camera`, `Detect Live Location`) and stop immediately on capture, cancel, or unmount.
