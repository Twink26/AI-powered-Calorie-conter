// Conflict-free merging of two copies of the app data (e.g. phone and laptop).
//
// Every record carries `updatedAt`; deletions leave a tombstone in `deleted`.
// Merging keeps the newest version of each record, so edits made on two
// devices (even while offline) combine instead of overwriting each other.

export const COLLECTIONS = ['workouts', 'meals', 'bodyWeights', 'customExercises'];
export const SINGLETONS = ['settings', 'plan', 'coach'];
const TOMBSTONE_TTL = 180 * 86400000;

// Called on every local change: stamps records whose object changed and
// records deletions. Relies on immutable updates (changed record => new object).
export function stampChanges(prev, next, now = Date.now()) {
  if (prev === next || !prev) return next;
  const out = { ...next };
  let deleted = next.deleted || {};
  let meta = next.meta || {};

  for (const c of COLLECTIONS) {
    if (next[c] === prev[c]) continue;
    const before = new Map((prev[c] || []).map((x) => [x.id, x]));
    const seen = new Set();
    out[c] = (next[c] || []).map((item) => {
      seen.add(item.id);
      return before.get(item.id) === item ? item : { ...item, updatedAt: now };
    });
    for (const id of before.keys()) {
      if (!seen.has(id)) deleted = { ...deleted, [id]: now };
    }
  }

  if (next.daily !== prev.daily) {
    const daily = {};
    for (const [date, entry] of Object.entries(next.daily || {})) {
      daily[date] = prev.daily?.[date] === entry ? entry : { ...entry, updatedAt: now };
    }
    out.daily = daily;
  }

  for (const k of SINGLETONS) {
    if (next[k] !== prev[k]) meta = { ...meta, [k]: now };
  }

  out.deleted = deleted;
  out.meta = meta;
  return out;
}

const ts = (x) => (x && typeof x.updatedAt === 'number' ? x.updatedAt : 0);
const byDateThenId = (a, b) => (a.date || '').localeCompare(b.date || '') || String(a.id).localeCompare(String(b.id));

// Merge two documents. `a` is the local copy: its device-only fields (draft) are kept.
export function mergeDocs(a, b, now = Date.now()) {
  if (!b) return a;
  if (!a) return b;

  const deleted = {};
  for (const src of [a.deleted || {}, b.deleted || {}]) {
    for (const [id, t] of Object.entries(src)) {
      if (now - t < TOMBSTONE_TTL) deleted[id] = Math.max(deleted[id] || 0, t);
    }
  }

  const out = { ...a, deleted };

  for (const c of COLLECTIONS) {
    const map = new Map();
    for (const item of [...(a[c] || []), ...(b[c] || [])]) {
      const cur = map.get(item.id);
      if (!cur || ts(item) > ts(cur)) map.set(item.id, item);
    }
    let list = [...map.values()].filter((item) => !(deleted[item.id] >= ts(item)));
    if (c === 'bodyWeights') {
      // One weigh-in per day: two devices may log the same day with different ids.
      const perDay = new Map();
      for (const w of list) {
        const cur = perDay.get(w.date);
        if (!cur || ts(w) > ts(cur) || (ts(w) === ts(cur) && String(w.id) > String(cur.id))) perDay.set(w.date, w);
      }
      list = [...perDay.values()];
    }
    out[c] = list.sort(byDateThenId);
  }

  const daily = {};
  const dates = new Set([...Object.keys(a.daily || {}), ...Object.keys(b.daily || {})]);
  [...dates].sort().forEach((d) => {
    const x = a.daily?.[d];
    const y = b.daily?.[d];
    daily[d] = !y ? x : !x ? y : ts(y) > ts(x) ? y : x;
  });
  out.daily = daily;

  const meta = { ...(a.meta || {}) };
  for (const k of SINGLETONS) {
    const ta = a.meta?.[k] || 0;
    const tb = b.meta?.[k] || 0;
    if (tb > ta && b[k] !== undefined) out[k] = b[k];
    meta[k] = Math.max(ta, tb);
  }
  out.meta = meta;
  return out;
}

// The part of the data that is shared between devices.
export function syncable(doc) {
  if (!doc) return doc;
  const { draft, ...rest } = doc; // eslint-disable-line no-unused-vars
  return rest;
}

// JSON with sorted keys, for comparing documents.
export function stableStringify(v) {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v)
      .filter((k) => v[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(v[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
}

export const sameDoc = (x, y) => stableStringify(syncable(x)) === stableStringify(syncable(y));
