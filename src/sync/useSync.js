// Background sync with the GymLog server.
// Pull -> merge -> push (with the version we pulled). If another device saved in
// between, the server answers 409 and we simply pull and merge again.
import { useCallback, useEffect, useRef, useState } from 'react';
import { mergeDocs, sameDoc, syncable } from './merge';

const CONFIG_KEY = 'gymlog.sync';

export function getSyncConfig() {
  try {
    return JSON.parse(localStorage.getItem(CONFIG_KEY)) || {};
  } catch {
    return {};
  }
}
export function setSyncConfig(patch) {
  const next = { ...getSyncConfig(), ...patch };
  localStorage.setItem(CONFIG_KEY, JSON.stringify(next));
  return next;
}
export const getPasscode = () => getSyncConfig().passcode || '';

// "#pair=CODE" in the URL (from the QR code) connects this device.
export function consumePairingLink() {
  const m = window.location.hash.match(/pair=([^&]+)/);
  if (!m) return false;
  setSyncConfig({ passcode: decodeURIComponent(m[1]) });
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  return true;
}

class SyncError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}

async function call(method, body) {
  let res;
  try {
    res = await fetch('/api/sync', {
      method,
      headers: { 'Content-Type': 'application/json', 'x-app-passcode': getPasscode() },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new SyncError('offline', "Can't reach the GymLog server.");
  }
  if (res.status === 401) throw new SyncError('auth', 'Wrong passcode.');
  if (res.status === 429) throw new SyncError('error', 'Too many attempts. Wait 15 minutes.');
  if (res.status === 409) return { conflict: true };
  // 502-504 come from a proxy in front of a server that isn't running.
  if (!res.ok) throw new SyncError([502, 503, 504].includes(res.status) ? 'offline' : 'error', `Sync failed (${res.status}).`);
  return res.json();
}

export function useSync(data, applyRemote) {
  const [state, setState] = useState(() => ({
    status: getPasscode() ? 'idle' : 'off', // off | idle | syncing | offline | auth | error
    lastSyncAt: getSyncConfig().lastSyncAt || null,
    message: '',
  }));
  const dataRef = useRef(data);
  dataRef.current = data;
  const running = useRef(false);
  const again = useRef(false);
  // After a rejected passcode, stop automatic retries: each one counts toward the
  // server's wrong-passcode lockout. Sync resumes when a passcode is entered again.
  const authFailed = useRef(false);

  const syncNow = useCallback(async () => {
    if (!getPasscode()) {
      setState((s) => ({ ...s, status: 'off' }));
      return;
    }
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = true;
    setState((s) => ({ ...s, status: 'syncing', message: '' }));
    try {
      for (let attempt = 0; attempt < 4; attempt++) {
        const remote = await call('GET');
        const merged = mergeDocs(syncable(dataRef.current), remote.doc);
        if (!remote.doc || !sameDoc(merged, remote.doc)) {
          const put = await call('PUT', { doc: syncable(merged), baseVersion: remote.version });
          if (put.conflict) continue; // another device saved first: pull again
        }
        applyRemote(merged);
        authFailed.current = false;
        const lastSyncAt = Date.now();
        setSyncConfig({ lastSyncAt });
        setState({ status: 'idle', lastSyncAt, message: '' });
        break;
      }
    } catch (err) {
      if (err.kind === 'auth') authFailed.current = true;
      setState((s) => ({ ...s, status: err.kind || 'error', message: err.message }));
    } finally {
      running.current = false;
      if (again.current) {
        again.current = false;
        if (!authFailed.current) setTimeout(syncNow, 300);
      }
    }
  }, [applyRemote]);

  // Automatic syncs (skipped while the passcode is known to be wrong).
  const autoSync = useCallback(() => {
    if (!authFailed.current) syncNow();
  }, [syncNow]);

  // Sync on start, when the app comes back to the foreground, when the network returns, and every minute.
  useEffect(() => {
    autoSync();
    const onVisible = () => document.visibilityState === 'visible' && autoSync();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', autoSync);
    const timer = setInterval(() => document.visibilityState === 'visible' && autoSync(), 60000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', autoSync);
      clearInterval(timer);
    };
  }, [autoSync]);

  // Push local changes shortly after they happen (the in-progress workout draft is device-only).
  const { workouts, meals, bodyWeights, customExercises, daily, settings, coach, deleted } = data;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return undefined;
    }
    const t = setTimeout(autoSync, 1500);
    return () => clearTimeout(t);
  }, [workouts, meals, bodyWeights, customExercises, daily, settings, coach, deleted, autoSync]);

  const connect = useCallback(
    (passcode) => {
      setSyncConfig({ passcode: passcode.trim() });
      authFailed.current = false;
      return syncNow();
    },
    [syncNow]
  );
  const disconnect = useCallback(() => {
    setSyncConfig({ passcode: '', lastSyncAt: null });
    setState({ status: 'off', lastSyncAt: null, message: '' });
  }, []);

  return { ...state, syncNow, connect, disconnect };
}
