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

**Data**
- Stored on the device (localStorage), works without an account. Weekly backup reminder, download/restore as JSON, storage usage shown in Settings.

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
| `npm test` / `npm run test:server` | App tests / server tests. |

On your phone, use the browser's **Add to Home Screen** so it opens full-screen like an app.
Add `/?demo` to the URL on an empty app to load 4 weeks of sample data.

## Architecture

```
src/            React app (no router; tabs)
  store.js      data model + localStorage persistence
  metrics.js    all derived numbers (trend, TDEE, overload, muscle sets…) – pure + unit-tested
  components/   pages and UI
server/         Express server: serves the build, proxies AI requests to Claude
  index.mjs     /api/analyze-food, /api/coach (structured JSON outputs, rate-limited, optional passcode)
  schemas.mjs   JSON schemas + normalizers (totals are recomputed, never trusted from the model)
```
