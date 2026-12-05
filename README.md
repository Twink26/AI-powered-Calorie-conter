# GymLog: Gym Progress Tracker with an AI Calorie Counter

A phone-first app that tracks your training, food, body weight and recovery, and turns the numbers into decisions.

## Features

**Training**
- Log workouts set by set. Large +/− steppers and a ✓ button per set; ticking a set starts a **rest timer** (vibrates and beeps).
- **Progressive overload suggestions** (double progression): it pre-fills each exercise from last time and tells you when to add weight.
- Workouts in progress are **auto-saved**, so a locked phone or a reload doesn't lose a set.
- **Weekly plan** (which workout on which day) with one tap to start today's session.
- PR detection, estimated 1RM, volume, and **stall detection** (no new best in 3 sessions).
- **Sets per muscle group per week**, compared with the 10–20 set range.

**Nutrition**
- **📷 AI calorie counter**: snap a photo or describe the meal. Claude estimates each item's calories, protein, carbs and fat. You review and edit, pick a portion size (0.5×–2×), then add it to the log.
- Manual logging with one-tap re-add of recent foods; meals grouped by breakfast, lunch and so on.
- Water tracker; 14-day calorie and protein charts; 7-day average.

**Body & insights**
- Body weight with a **smoothed trend line** (daily weigh-ins are noisy) and weekly rate of change.
- **Adaptive maintenance calories (TDEE)** calculated from what you eat and how your weight trend moves, plus a suggested calorie goal for cutting, maintaining or bulking.
- Protein in g/kg of body weight (1.6–2.2 target), consistency (planned vs done workouts), and a food-logging streak.
- Sleep check-in.
- **✨ AI weekly coach**: a short review of your last 7 days with what's working and what to fix.

**Sync between phone and laptop**
- Each device keeps its own copy (fast, works offline) and syncs with your GymLog server in the background: on open, when the app comes back to the foreground, after every change, and every minute.
- Records merge one by one (newest edit wins, deletions carry over), so logging on two devices never overwrites anything.
- Connect a device by scanning the QR code (Settings → Sync, or the server window) or typing the sync passcode.
- Download/restore a JSON backup any time from Settings.

## Setup

```bash
npm install
cp .env.example .env      # then put your Claude API key in .env
```

Get an API key at https://platform.claude.com (API keys). It goes in `.env` on the server only; it is never sent to the phone. The app works without a key, but the two AI features stay off.

## Run it

| Command | What it does |
|---|---|
| `npm run phone` | Builds the app and starts the server. Open the printed `http://<your-PC-IP>:3001` on your phone (same Wi-Fi). |
| `npm run server` | Starts the server using the existing build. |
| `npm start` + `npm run server` | Development: hot reload on :3000, AI calls go to :3001. |
| `npm test` / `npm run test:server` | App tests / server tests (set `TEST_DATABASE_URL` to also test Postgres). |

When the server starts it prints a **sync passcode**, links, and a **QR code**. Scan the QR code with your phone camera (same Wi-Fi) to open GymLog already connected. On the laptop, open the "This computer" link once.
The passcode is generated on first run and saved in `data/passcode.txt` (or set `APP_PASSCODE` in `.env`). Synced data lives in `data/` (ignored by git).

On your phone, use the browser's **Add to Home Screen** so it opens full-screen like an app.
Add `/?demo` to the URL on an empty app to load 4 weeks of sample data.

## Deploy to the cloud (use it anywhere, free)

Runs on **Render** (app server, HTTPS) with a **Neon** Postgres database. Both have free plans.

1. **Database:** sign up at [neon.tech](https://neon.tech) → create a project (region: closest to you) → copy the **connection string** (`postgresql://…`).
2. **App:** sign up at [render.com](https://render.com) with GitHub → **New → Blueprint** → pick this repo (branch with `render.yaml`) → paste the connection string into `DATABASE_URL` (and your Claude key into `ANTHROPIC_API_KEY`, optional) → **Apply**. The first build takes about 5 minutes.
3. **Connect:** in Render open the service → **Logs** → find `Sync passcode` and the `Open on any device` link. Open that link on your laptop, then scan the QR code in **Settings → Sync** with your phone and **Add to Home Screen**.
4. **Move existing data:** in the old app, Settings → **Download backup**; in the new one, Settings → **Restore from backup**.

Notes:
- The free Render plan sleeps after 15 minutes idle; the first sync after that takes 30–60 s. The app itself opens instantly from the phone's offline cache, and anything logged meanwhile syncs once the server wakes. Switch the plan to *Starter* to keep it awake.
- Every push to the deployed branch redeploys automatically.
- Settings → Sync works offline-first: logging never waits for the network.

## Architecture

```
src/            React app (no router; tabs)
  store.js      data model + localStorage persistence (every change is stamped for sync)
  sync/         merge.js (record-level merge, tombstones) + useSync.js (pull, merge, push)
  metrics.js    all derived numbers (trend, TDEE, overload, muscle sets…) – pure + unit-tested
  components/   pages and UI
public/sw.js    service worker: offline app shell (stale-while-revalidate), never caches /api
render.yaml     Render Blueprint (cloud deploy)
server/         Express server: serves the build, proxies AI requests to Claude
  index.mjs     /api/sync, /api/analyze-food, /api/coach (passcode-protected, rate-limited)
  storage.mjs   versioned file storage for the laptop (stale writes get 409), passcode generation
  pgStorage.mjs same guarantees on Postgres when DATABASE_URL is set (cloud)
  schemas.mjs   JSON schemas + normalizers (totals are recomputed, never trusted from the model)
```
