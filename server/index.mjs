// GymLog server: serves the built React app and proxies AI requests to Claude,
// so the API key never reaches the browser/phone.
//
//   npm run server        -> http://localhost:3001 (and your LAN IP for your phone)
//
// Config (put in .env, see .env.example):
//   ANTHROPIC_API_KEY   Claude API key (required for AI features)
//   APP_PASSCODE        optional; otherwise one is generated and saved in the data folder.
//                       Every device needs it once (pair by QR code) to sync or use AI.
//   DATA_DIR            where synced data is stored (default ./data)
//   PORT                default 3001
import express from 'express';
import Anthropic from '@anthropic-ai/sdk';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { createPgStore } from './pgStorage.mjs';
import { createStore, loadPasscode, passcodeMatches } from './storage.mjs';
import { COACH_SCHEMA, FOOD_SCHEMA, normalizeCoach, normalizeFood } from './schemas.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const BUILD_DIR = path.join(here, '..', 'build');
const PORT = Number(process.env.PORT) || 3001;
const MODEL = 'claude-opus-5-5';
const DATA_DIR = process.env.DATA_DIR || path.join(here, '..', 'data');
// Cloud: DATABASE_URL (Postgres). Laptop: a JSON file in DATA_DIR.
const pgStore = process.env.DATABASE_URL ? await createPgStore(process.env.DATABASE_URL) : null;
const store = pgStore || createStore(DATA_DIR);
const PASSCODE = pgStore
  ? await pgStore.loadPasscode(process.env.APP_PASSCODE)
  : await loadPasscode(DATA_DIR, process.env.APP_PASSCODE);
// Public address when hosted (Render sets RENDER_EXTERNAL_URL automatically).
const PUBLIC_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_IMAGE_B64 = 7 * 1024 * 1024; // ~5 MB image; the app resizes photos well below this

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

let client = null;
function getClient() {
  if (!client) {
    try {
      client = new Anthropic();
    } catch {
      throw new HttpError(503, 'AI is not set up yet. Add ANTHROPIC_API_KEY to the .env file and restart the server.');
    }
  }
  return client;
}

// One structured-output request. Returns the parsed JSON object.
async function askClaude({ system, content, schema }) {
  let response;
  try {
    response = await getClient().beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      // If the model declines, the API retries on a fallback model in the same call.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
      system,
      messages: [{ role: 'user', content }],
    });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
      throw new HttpError(503, 'The Claude API key was rejected. Check ANTHROPIC_API_KEY in .env.');
    }
    if (err instanceof Anthropic.RateLimitError) throw new HttpError(429, 'Too many AI requests right now. Try again in a minute.');
    if (err instanceof Anthropic.BadRequestError) throw new HttpError(400, `AI request rejected: ${err.message}`);
    if (err instanceof Anthropic.APIConnectionError) throw new HttpError(502, 'Could not reach the Claude API. Check your internet connection.');
    if (err instanceof Anthropic.APIError) throw new HttpError(502, `Claude API error (${err.status}).`);
    // Missing credentials surface as a plain Error from the SDK.
    if (/api.?key|auth|credential/i.test(String(err?.message))) {
      throw new HttpError(503, 'AI is not set up yet. Add ANTHROPIC_API_KEY to the .env file and restart the server.');
    }
    throw err;
  }

  if (response.stop_reason === 'refusal') throw new HttpError(422, 'The AI could not help with this request.');
  if (response.stop_reason === 'max_tokens') throw new HttpError(502, 'The AI response was cut off. Try again.');
  const text = response.content.find((b) => b.type === 'text')?.text;
  if (!text) throw new HttpError(502, 'The AI returned an empty response.');
  return JSON.parse(text);
}

// ---------------- App ----------------
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // behind the host's HTTPS proxy: use the real client IP for rate limits
app.use(express.json({ limit: '10mb' }));

// Simple in-memory rate limit per IP: protects your API bill.
const hits = new Map();
function rateLimit(req, res, next) {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const list = (hits.get(req.ip) || []).filter((t) => now - t < windowMs);
  if (list.length >= 40) return res.status(429).json({ error: 'Too many AI requests. Wait a few minutes.' });
  list.push(now);
  hits.set(req.ip, list);
  next();
}

// Every API call except /health needs the passcode. Repeated wrong guesses lock the IP out for a while.
const failures = new Map();
function requirePasscode(req, res, next) {
  const now = Date.now();
  const recent = (failures.get(req.ip) || []).filter((t) => now - t < 15 * 60 * 1000);
  if (recent.length >= 10) return res.status(429).json({ error: 'Too many wrong passcodes. Try again in 15 minutes.' });
  if (!passcodeMatches(req.get('x-app-passcode'), PASSCODE)) {
    failures.set(req.ip, [...recent, now]);
    return res.status(401).json({ error: 'This device is not connected. Enter the sync passcode in Settings.' });
  }
  next();
}

const lanUrls = () =>
  Object.values(os.networkInterfaces())
    .flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal)
    .map((n) => `http://${n.address}:${PORT}`);

app.get('/api/health', (req, res) => {
  res.json({ ok: true, ai: Boolean(process.env.ANTHROPIC_API_KEY), lanUrls: PUBLIC_URL ? [] : lanUrls() });
});

// ---- Sync: one shared document, versioned ----
app.get('/api/sync', requirePasscode, async (req, res, next) => {
  try {
    res.json(await store.get());
  } catch (err) {
    next(err);
  }
});

app.put('/api/sync', requirePasscode, async (req, res, next) => {
  try {
    const { doc, baseVersion } = req.body || {};
    const valid =
      doc && typeof doc === 'object' && !Array.isArray(doc) &&
      ['workouts', 'meals', 'bodyWeights', 'customExercises'].every((k) => doc[k] === undefined || Array.isArray(doc[k]));
    if (!valid || !Number.isInteger(baseVersion)) throw new HttpError(400, 'Invalid sync data.');
    const result = await store.put(doc, baseVersion);
    if (result.conflict) return res.status(409).json({ error: 'Changed on another device', version: result.version });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

const FOOD_SYSTEM = `You are a nutrition estimator inside a fitness app. The user shows a photo of their meal and/or describes it.
Identify each distinct food item and estimate its portion and nutrition (calories in kcal, protein, carbs and fat in grams).
- Judge portion size from visual cues: plate and bowl size, utensils, hands, packaging. Use any quantities the user states over your visual guess.
- Recognise dishes from all cuisines, including South Asian home food (roti, dal, rice, sabzi, paneer, idli, dosa, curd).
- Count cooking oil, ghee, butter and sauces that are visibly present; they are often the largest hidden source of calories.
- Name items in plain, short words ("Chicken curry", not a description of the plate).
- Set is_food to false and return no items if the image clearly contains no food or drink.
- confidence: "high" when items and portions are clear, "low" when the portion or the dish is hard to judge.
- notes: one short sentence on the main assumption you made (e.g. portion size or cooking method), or an empty string.`;

app.post('/api/analyze-food', requirePasscode, rateLimit, async (req, res, next) => {
  try {
    const { image, mediaType, description } = req.body || {};
    const desc = typeof description === 'string' ? description.trim().slice(0, 1000) : '';
    if (!image && !desc) throw new HttpError(400, 'Send a photo or a description of the food.');

    const content = [];
    if (image) {
      if (typeof image !== 'string' || image.length > MAX_IMAGE_B64) throw new HttpError(413, 'Photo is too large.');
      if (!IMAGE_TYPES.includes(mediaType)) throw new HttpError(400, 'Unsupported image type.');
      content.push({ type: 'image', source: { type: 'base64', media_type: mediaType, data: image } });
    }
    content.push({
      type: 'text',
      text: desc
        ? `${image ? 'Estimate the nutrition of the food in this photo.' : 'Estimate the nutrition of this meal.'}\nUser's description: ${desc}`
        : 'Estimate the nutrition of the food in this photo.',
    });

    const raw = await askClaude({ system: FOOD_SYSTEM, content, schema: FOOD_SCHEMA });
    res.json(normalizeFood(raw));
  } catch (err) {
    next(err);
  }
});

const COACH_SYSTEM = `You are a supportive, evidence-based strength and nutrition coach inside a gym tracking app.
You receive a JSON summary of the user's last 7 days: training, body weight trend, nutrition, sleep and water, plus their goals.
Give short, specific feedback grounded only in these numbers. Do not invent data; if something was not logged, say so as a focus point.
Use the user's units. Keep each bullet under 25 words. No medical advice beyond general fitness guidance.`;

app.post('/api/coach', requirePasscode, rateLimit, async (req, res, next) => {
  try {
    const summary = req.body?.summary;
    if (!summary || typeof summary !== 'object') throw new HttpError(400, 'Missing weekly summary.');
    const json = JSON.stringify(summary);
    if (json.length > 20000) throw new HttpError(413, 'Summary is too large.');
    const raw = await askClaude({
      system: COACH_SYSTEM,
      content: [{ type: 'text', text: `Here is my week:\n${json}` }],
      schema: COACH_SCHEMA,
    });
    res.json(normalizeCoach(raw));
  } catch (err) {
    next(err);
  }
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Serve the production build (npm run build) with SPA fallback.
// Hashed assets never change: cache for a year. index.html, the service worker and the manifest must stay fresh.
if (fs.existsSync(BUILD_DIR)) {
  app.use(
    express.static(BUILD_DIR, {
      index: false,
      setHeaders: (res, file) => {
        const name = path.basename(file);
        if (file.includes(`${path.sep}static${path.sep}`)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
        else if (['sw.js', 'index.html', 'asset-manifest.json'].includes(name)) res.set('Cache-Control', 'no-cache');
        else res.set('Cache-Control', 'public, max-age=3600');
      },
    })
  );
  app.use((req, res) => res.sendFile(path.join(BUILD_DIR, 'index.html')));
}

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || (err.type === 'entity.too.large' ? 413 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Something went wrong on the server.' : err.message });
});

app.listen(PORT, '0.0.0.0', async () => {
  const pair = (base) => `${base}/#pair=${encodeURIComponent(PASSCODE)}`;
  console.log(`\nGymLog server running. Storage: ${pgStore ? 'Postgres (DATABASE_URL)' : DATA_DIR}`);
  console.log(`\n  Sync passcode: ${PASSCODE}`);
  if (PUBLIC_URL) {
    console.log(`\n  Open on any device: ${pair(PUBLIC_URL)}`);
    console.log('\n  Or scan this with your phone camera:\n');
    console.log(await QRCode.toString(pair(PUBLIC_URL), { type: 'terminal', small: true }));
    return;
  }
  console.log(`\n  This computer:  ${pair(`http://localhost:${PORT}`)}`);
  const lan = lanUrls();
  lan.forEach((u) => console.log(`  Your phone:     ${pair(u)}   (same Wi-Fi)`));
  if (lan[0]) {
    console.log('\n  Or scan this with your phone camera to open and connect:\n');
    console.log(await QRCode.toString(pair(lan[0]), { type: 'terminal', small: true }));
  }
  if (!fs.existsSync(BUILD_DIR)) console.log('  (No build found: run "npm run build" to serve the app from here.)');
  if (!process.env.ANTHROPIC_API_KEY) console.log('  AI features are off: set ANTHROPIC_API_KEY in .env');
});
