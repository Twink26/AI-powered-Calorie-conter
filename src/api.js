// Calls to our own server (server/index.mjs), which talks to Claude.
import { getPasscode } from './sync/useSync';

export async function postJSON(path, body, { timeoutMs = 90000 } = {}) {
  const passcode = getPasscode();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(passcode ? { 'x-app-passcode': passcode } : {}) },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    let json = null;
    try {
      json = await res.json();
    } catch {
      // non-JSON (e.g. server not running behind the dev proxy)
    }
    if (!res.ok) {
      throw new Error(json?.error || (res.status >= 500 ? 'The app server is not running. Start it with "npm run server".' : `Request failed (${res.status})`));
    }
    return json;
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('The AI took too long to respond. Try again.');
    if (err instanceof TypeError) throw new Error('Could not reach the app server. Are you online?');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export const analyzeFood = (payload) => postJSON('/api/analyze-food', payload);
export const getCoaching = (summary) => postJSON('/api/coach', { summary });
