// Data layer: everything is persisted to the browser's localStorage.
import { useCallback, useEffect, useState } from 'react';
import { mergeDocs, sameDoc, stampChanges } from './sync/merge';

export const STORAGE_KEY = 'gymtracker.v1';

export const MEAL_TYPES = ['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Shake'];

export const DEFAULT_SETTINGS = {
  unit: 'kg',
  calorieGoal: 2500,
  proteinGoal: 150,
  waterGoal: 3000, // ml
  targetWeight: '',
  goalType: 'maintain', // 'cut' | 'maintain' | 'bulk'
  goalRate: 0.5, // body weight change per week (unit/week) for cut/bulk
  repMin: 8,
  repMax: 12,
  restSeconds: 90,
  lastBackupAt: null,
};

export const DEFAULT_DATA = {
  settings: DEFAULT_SETTINGS,
  // { id, date, name, muscles: [targets], notes, durationMin, exercises: [{ id, name, muscles, sets: [{ reps, weight }], cardio?: { minutes, distance, calories } }] }
  workouts: [],
  customExercises: [], // the user's own exercises: { id, name, muscles: [..] }
  meals: [], // { id, date, name, type, calories, protein, carbs, fat, source: 'manual' | 'ai' }
  bodyWeights: [], // { id, date, weight }
  daily: {}, // date -> { water (ml), sleep (hours) }
  draft: null, // in-progress workout, survives refresh / phone locking
  coach: null, // { date, result } last AI weekly review
  deleted: {}, // sync tombstones: id -> deletedAt
  meta: {}, // sync: settings/coach -> updatedAt
};

export function normalizeData(parsed) {
  if (!parsed || typeof parsed !== 'object') return DEFAULT_DATA;
  return {
    ...DEFAULT_DATA,
    ...parsed,
    settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
    workouts: Array.isArray(parsed.workouts) ? parsed.workouts : [],
    customExercises: Array.isArray(parsed.customExercises) ? parsed.customExercises : [],
    meals: Array.isArray(parsed.meals) ? parsed.meals : [],
    bodyWeights: Array.isArray(parsed.bodyWeights) ? parsed.bodyWeights : [],
    daily: parsed.daily && typeof parsed.daily === 'object' ? parsed.daily : {},
    deleted: parsed.deleted && typeof parsed.deleted === 'object' ? parsed.deleted : {},
    meta: parsed.meta && typeof parsed.meta === 'object' ? parsed.meta : {},
  };
}

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeData(JSON.parse(raw)) : DEFAULT_DATA;
  } catch {
    return DEFAULT_DATA;
  }
}

export function useGymData() {
  const [data, setRaw] = useState(loadData);
  // Every local change is stamped (updatedAt / tombstones) so it can be synced and merged.
  const setData = useCallback(
    (update) => setRaw((prev) => stampChanges(prev, typeof update === 'function' ? update(prev) : update)),
    []
  );
  // Data arriving from the server is merged in without re-stamping.
  const applyRemote = useCallback(
    (remote) =>
      setRaw((prev) => {
        const next = normalizeData({ ...mergeDocs(prev, remote), draft: prev.draft });
        return sameDoc(next, prev) ? prev : next;
      }),
    []
  );
  const [saveError, setSaveError] = useState(null);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      setSaveError(null);
    } catch (e) {
      // Quota exceeded or storage disabled (e.g. private browsing).
      setSaveError(e?.name === 'QuotaExceededError' ? 'Storage is full.' : 'Could not save data on this device.');
    }
  }, [data]);
  return [data, setData, saveError, applyRemote];
}

export function storageBytes() {
  try {
    return (localStorage.getItem(STORAGE_KEY) || '').length * 2; // UTF-16
  } catch {
    return 0;
  }
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// ---- Dates (local time, stored as YYYY-MM-DD so they sort as strings) ----
export function toDateStr(d) {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}
export const todayStr = () => toDateStr(new Date());
export function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(s, n) {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return toDateStr(d);
}
export const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86400000);
export const formatDate = (s, opts = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  parseDate(s).toLocaleDateString(undefined, opts);
export const shortDate = (s) => formatDate(s, { day: 'numeric', month: 'short' });
export const weekdayOf = (s) => parseDate(s).getDay();

// ---- Small helpers ----
export const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};
export const round1 = (n) => Math.round(n * 10) / 10;

export function sortByDateDesc(list) {
  return [...list].sort((a, b) => b.date.localeCompare(a.date));
}

export function exerciseNames(workouts) {
  const names = new Set();
  workouts.forEach((w) => w.exercises.forEach((ex) => ex.name && !ex.cardio && names.add(ex.name)));
  return [...names].sort((a, b) => a.localeCompare(b));
}

export const getDaily = (data, date) => data.daily[date] || { water: 0, sleep: '' };
export const setDaily = (setData, date, patch) =>
  setData((d) => ({ ...d, daily: { ...d.daily, [date]: { ...(d.daily[date] || { water: 0, sleep: '' }), ...patch } } }));
