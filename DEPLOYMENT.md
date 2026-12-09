# Drishti — Vercel Deployment Guide

Drishti is structured as a single full-stack Next.js App Router application (`next` 16.x) with server-side Node.js API route handlers and browser-local IndexedDB persistence (`DrishtiDB`), requiring no external database or local server filesystem writes.

---

## 1. Environment Variables Required on Vercel

Configure the following **server-side** environment variables in your Vercel Project Settings (Production & Preview):

| Variable | Required | Value / Notes |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes | Your Google AI Studio API key (`https://aistudio.google.com/apikey`). Never prefix with `NEXT_PUBLIC_`. |
| `GEMINI_MODEL` | Recommended | `gemini-3.5-flash` (verified supported multimodal model with structured JSON output). |

---

## 2. Deployment Steps

### Option A: Deploy via GitHub + Vercel Dashboard
1. Push the single `main` branch of the `drishti` repository to GitHub (ensure `.env.local` is excluded via `.gitignore`).
2. Import the repository in the Vercel Dashboard.
3. Keep Framework Preset as **Next.js** (Build Command: `npm run build`).
4. Add `GEMINI_API_KEY` and `GEMINI_MODEL=gemini-3.5-flash` under **Environment Variables**.
5. Click **Deploy**.

### Option B: Deploy via Vercel CLI
```bash
npx vercel link
npx vercel env add GEMINI_API_KEY production
npx vercel env add GEMINI_MODEL production
npx vercel --prod
```

---

## 3. Payload & Serverless Runtime Notes

- All AI routes (`/api/analyze-image`, `/api/compare-images`, `/api/generate-questions`, `/api/verify-ownership`, `/api/health`) explicitly declare `export const runtime = 'nodejs';`.
- Client-side compression scales uploaded images to max `1600px` and targets `<= 1 MB`, keeping JSON/base64 payloads safely within Vercel's serverless request limits (`4.5 MB`).
- Direct image comparison is bounded to a maximum of 3 top pre-filtered candidates per submission.
- All user-uploaded photographs and reports remain in the visitor's browser IndexedDB (`DrishtiDB`).

---

## 4. Post-Deployment Live Verification Checklist

After deploying, open the live Vercel URL in a fresh browser session and verify:
- [ ] `GET /api/health` returns `{ ok: true, data: { aiConfigured: true } }` without exposing secrets.
- [ ] Homepage (`/`) and all 10 routes load cleanly with zero console errors.
- [ ] Uploading a fresh photograph on `/report/lost` triggers genuine Gemini vision analysis.
- [ ] Submitting a compatible found item on `/report/found` creates a candidate on `/matches` and an alert on `/notifications`.
- [ ] Completing ownership verification (`/verification`) and simulated reviewer approval (`/recovery`) transitions the case to `Recovered`.
- [ ] Refreshing the browser retains stored reports and images in `DrishtiDB`.
- [ ] Layout remains responsive on mobile (`390x844`) and desktop (`1920x1080`).
