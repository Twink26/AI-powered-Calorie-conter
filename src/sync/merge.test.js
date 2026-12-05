import { mergeDocs, sameDoc, stableStringify, stampChanges } from './merge';

const base = () => ({
  settings: { calorieGoal: 2500 },
  plan: { 1: { name: 'Push', exercises: [] } },
  coach: null,
  workouts: [],
  meals: [],
  bodyWeights: [],
  daily: {},
  deleted: {},
  meta: {},
  draft: null,
});
const meal = (id, date, extra = {}) => ({ id, date, name: id, calories: 100, ...extra });

test('stampChanges stamps new and edited records, keeps untouched ones, and records deletions', () => {
  const m1 = { ...meal('a', '2026-01-01'), updatedAt: 1 };
  const m2 = { ...meal('b', '2026-01-01'), updatedAt: 1 };
  const prev = { ...base(), meals: [m1, m2] };
  const next = { ...prev, meals: [m1, { ...m2, calories: 200 }, meal('c', '2026-01-02')] };
  const out = stampChanges(prev, next, 50);
  expect(out.meals[0]).toBe(m1);
  expect(out.meals[1].updatedAt).toBe(50);
  expect(out.meals[2].updatedAt).toBe(50);

  const removed = stampChanges(out, { ...out, meals: out.meals.filter((m) => m.id !== 'a') }, 60);
  expect(removed.deleted).toEqual({ a: 60 });
});

test('stampChanges stamps settings, plan and daily entries; draft changes stamp nothing', () => {
  const prev = base();
  const out = stampChanges(prev, { ...prev, settings: { calorieGoal: 2000 }, daily: { '2026-01-01': { water: 250 } } }, 70);
  expect(out.meta.settings).toBe(70);
  expect(out.meta.plan).toBeUndefined();
  expect(out.daily['2026-01-01'].updatedAt).toBe(70);

  const draftOnly = stampChanges(out, { ...out, draft: { id: 'x' } }, 80);
  expect(draftOnly.meta).toEqual(out.meta);
  expect(draftOnly.deleted).toEqual({});
});

test('edits made on two devices are combined, newest wins per record', () => {
  const phone = { ...base(), meals: [{ ...meal('a', '2026-01-01'), calories: 300, updatedAt: 20 }, { ...meal('p', '2026-01-01'), updatedAt: 15 }] };
  const laptop = { ...base(), meals: [{ ...meal('a', '2026-01-01'), calories: 999, updatedAt: 10 }, { ...meal('l', '2026-01-02'), updatedAt: 12 }] };
  const merged = mergeDocs(phone, laptop, 100);
  expect(merged.meals.map((m) => m.id)).toEqual(['a', 'p', 'l']);
  expect(merged.meals.find((m) => m.id === 'a').calories).toBe(300);
  // Merging is symmetric in content.
  expect(sameDoc(merged, mergeDocs(laptop, phone, 100))).toBe(true);
});

test('a deletion on one device removes the record everywhere, but a later edit wins', () => {
  const a = { ...base(), meals: [], deleted: { x: 30 } };
  const b = { ...base(), meals: [{ ...meal('x', '2026-01-01'), updatedAt: 20 }] };
  expect(mergeDocs(a, b, 100).meals).toEqual([]);
  const c = { ...base(), meals: [{ ...meal('x', '2026-01-01'), updatedAt: 40 }] };
  expect(mergeDocs(a, c, 100).meals).toHaveLength(1);
});

test('old tombstones expire', () => {
  const a = { ...base(), deleted: { old: 1, recent: 1e12 } };
  expect(Object.keys(mergeDocs(a, base(), 1e12 + 1000).deleted)).toEqual(['recent']);
});

test('two weigh-ins for the same day collapse to the newest', () => {
  const a = { ...base(), bodyWeights: [{ id: 'w1', date: '2026-01-01', weight: 80, updatedAt: 5 }] };
  const b = { ...base(), bodyWeights: [{ id: 'w2', date: '2026-01-01', weight: 79.5, updatedAt: 9 }] };
  expect(mergeDocs(a, b).bodyWeights).toEqual([{ id: 'w2', date: '2026-01-01', weight: 79.5, updatedAt: 9 }]);
});

test('settings, plan and daily entries use the newest copy; local draft is kept', () => {
  const a = { ...base(), settings: { calorieGoal: 2000 }, meta: { settings: 10 }, daily: { d1: { water: 500, updatedAt: 5 } }, draft: { id: 'mine' } };
  const b = { ...base(), settings: { calorieGoal: 2200 }, meta: { settings: 20, plan: 3 }, daily: { d1: { water: 750, updatedAt: 6 }, d2: { water: 250, updatedAt: 1 } }, draft: { id: 'theirs' } };
  const m = mergeDocs(a, b);
  expect(m.settings.calorieGoal).toBe(2200);
  expect(m.meta).toEqual({ settings: 20, plan: 3, coach: 0 });
  expect(m.daily.d1.water).toBe(750);
  expect(m.daily.d2.water).toBe(250);
  expect(m.draft).toEqual({ id: 'mine' });
});

test('stableStringify ignores key order', () => {
  expect(stableStringify({ b: 1, a: [{ y: 2, x: 1 }] })).toBe(stableStringify({ a: [{ x: 1, y: 2 }], b: 1 }));
});
