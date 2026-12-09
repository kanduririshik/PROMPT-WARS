# Drishti — Deployment Guide (Vercel)

## Prerequisites
- **Node.js:** `20+`
- **Google Gemini API Key:** Obtain from [Google AI Studio](https://aistudio.google.com/apikey)
- **Single-Branch Repository:** Clean `main` branch with `package-lock.json` committed (`801.17 KB` tracked source size; `.env.local` excluded)

---

## Local Production Verification (Already Verified on `http://localhost:3000`)
1. Copy `.env.example` to `.env.local` and configure:
   - `GEMINI_API_KEY` (required primary key)
   - `GEMINI_BACKUP_API_KEYS` (optional comma-separated backup keys for automatic quota/credit failover)
   - `GEMINI_MODEL=gemini-3.5-flash-lite`
2. Run checks:
   ```bash
   npm ci
   npm run lint
   npm run typecheck
   npm run test:coverage
   npm run eval:matching
   npm run build
   npm run start
   ```

---

## Deploying to Vercel
1. Push the `main` branch (single branch) to a **public GitHub repository**.
2. Import the repository into **Vercel** (Framework Preset: **Next.js**).
3. Under **Project Settings -> Environment Variables**, add:
   - `GEMINI_API_KEY` = your primary Google AI Studio key
   - `GEMINI_BACKUP_API_KEYS` = comma-separated backup keys (optional, recommended for judge concurrency)
   - `GEMINI_MODEL` = `gemini-3.5-flash-lite`
4. Deploy and wait for the build to complete (`12/12` static/server routes, Node.js runtime on `/api/*`).
5. Verify the deployed HTTPS URL (not yet tested remotely until your Vercel deploy):
   - Visit `https://<your-app>.vercel.app/api/health` and confirm `"status": "ready"`, `"aiConfigured": true`, and `"configuredKeyCount"`.
   - Open both User 1 (`/owner`) and User 2 (`/finder`) in two tabs of the same browser, test uploading fresh photographs, verify `/analysis` side-by-side comparison, camera & live location permissions over HTTPS, ownership Q&A, and dual recovery confirmation.
