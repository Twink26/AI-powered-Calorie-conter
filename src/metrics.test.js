import {
  adherence,
  cardioText,
  cardioTotals,
  lastCardio,
  weeklyCardio,
  workoutSummaryText,
  estimate1RM,
  estimateTDEE,
  exerciseHistory,
  loggingStreak,
  muscleFor,
  muscleLastTrained,
  musclesOf,
  stalledExercises,
  suggestNext,
  suggestedCalories,
  weeklyMuscleSets,
  weeklyRate,
  weightTrend,
} from './metrics';
import { DEFAULT_DATA, DEFAULT_SETTINGS, addDays } from './store';

const T = '2026-03-31';
const w = (id, date, exercises) => ({ id, date, name: '', exercises });

test('estimated 1RM and exercise history', () => {
  expect(estimate1RM(100, 1)).toBe(100);
  expect(estimate1RM(100, 10)).toBeCloseTo(133.33, 1);
  const workouts = [
    w('a', '2026-01-02', [{ name: 'Squat', sets: [{ weight: 100, reps: 5 }, { weight: 110, reps: 3 }] }]),
    w('b', '2026-01-01', [{ name: 'Squat', sets: [{ weight: 90, reps: 5 }] }]),
  ];
  const hist = exerciseHistory(workouts, 'Squat');
  expect(hist.map((h) => h.date)).toEqual(['2026-01-01', '2026-01-02']);
  expect(hist[1].maxWeight).toBe(110);
  expect(hist[1].volume).toBe(830);
});

test('muscle groups from exercise names', () => {
  expect(muscleFor('Bench Press')).toBe('Chest');
  expect(muscleFor('Romanian Deadlift')).toBe('Hamstrings');
  expect(muscleFor('Deadlift')).toBe('Back');
  expect(muscleFor('Leg Curl')).toBe('Hamstrings');
  expect(muscleFor('Hammer Curl')).toBe('Biceps');
  expect(muscleFor('Lateral Raise')).toBe('Shoulders');
  expect(muscleFor('Tricep Kickback')).toBe('Triceps');
  expect(muscleFor('Close-Grip Bench Press')).toBe('Triceps');
  expect(muscleFor('Leg Extension')).toBe('Quads');
  expect(muscleFor('Incline Dumbbell Press')).toBe('Chest');
  expect(muscleFor('Dumbbell Shoulder Press')).toBe('Shoulders');
  expect(muscleFor('Mystery Move')).toBe('Other');
});

test('weekly sets per muscle only count the last 7 days and sets with reps', () => {
  const workouts = [
    w('a', T, [{ name: 'Bench Press', sets: [{ weight: 60, reps: 8 }, { weight: 60, reps: 0 }] }]),
    w('b', addDays(T, -6), [{ name: 'Squat', sets: [{ weight: 80, reps: 5 }, { weight: 80, reps: 5 }] }]),
    w('c', addDays(T, -7), [{ name: 'Squat', sets: [{ weight: 80, reps: 5 }] }]),
  ];
  expect(weeklyMuscleSets(workouts, T)).toEqual({ Chest: 1, Quads: 2 });
});

test('double progression suggestion', () => {
  const s = { ...DEFAULT_SETTINGS, repMin: 8, repMax: 12 };
  const notThere = [w('a', T, [{ name: 'Bench Press', sets: [{ weight: 60, reps: 12 }, { weight: 60, reps: 10 }] }])];
  expect(suggestNext(notThere, 'Bench Press', s)).toMatchObject({ weight: 60, reps: 11, sets: 2 });

  const allTop = [w('a', T, [{ name: 'Bench Press', sets: [{ weight: 60, reps: 12 }, { weight: 60, reps: 12 }] }])];
  expect(suggestNext(allTop, 'Bench Press', s)).toMatchObject({ weight: 62.5, reps: 8, increase: true });

  const legs = [w('a', T, [{ name: 'Squat', sets: [{ weight: 100, reps: 12 }] }])];
  expect(suggestNext(legs, 'Squat', s).weight).toBe(105);
  expect(suggestNext(legs, 'Unknown', s)).toBeNull();
});

test('stalled exercise detection', () => {
  const mk = (i, wt) => w(`w${i}`, addDays(T, i), [{ name: 'Bench Press', sets: [{ weight: wt, reps: 5 }] }]);
  expect(stalledExercises([60, 62.5, 65, 65, 65].map((wt, i) => mk(i, wt)))).toEqual({});
  expect(stalledExercises([60, 62.5, 65, 65, 65, 65].map((wt, i) => mk(i, wt)))).toEqual({ 'Bench Press': true });
});

test('weight trend smooths noise and gives a weekly rate', () => {
  // Steady loss of 0.1 kg/day with +-1 kg noise.
  const weights = Array.from({ length: 28 }, (_, i) => ({
    date: addDays(T, i - 27),
    weight: 80 - 0.1 * i + (i % 2 ? 1 : -1),
  }));
  const trend = weightTrend(weights);
  expect(trend).toHaveLength(28);
  const spread = (k) => Math.max(...trend.slice(-7).map((p) => p[k])) - Math.min(...trend.slice(-7).map((p) => p[k]));
  expect(spread('trend')).toBeLessThan(spread('weight'));
  const rate = weeklyRate(trend);
  expect(rate).toBeLessThan(-0.3);
  expect(rate).toBeGreaterThan(-1.2);
  expect(weeklyRate(trend.slice(0, 3))).toBeNull();
});

test('adaptive TDEE from intake and weight trend', () => {
  const meals = [];
  const bodyWeights = [];
  for (let i = 0; i < 21; i++) {
    const date = addDays(T, -20 + i);
    meals.push({ id: `m${i}`, date, name: 'Food', calories: 2000, protein: 150 });
    bodyWeights.push({ id: `b${i}`, date, weight: 80 }); // stable weight -> TDEE == intake
  }
  const data = { ...DEFAULT_DATA, meals, bodyWeights };
  const res = estimateTDEE(data, T);
  expect(res.ready).toBe(true);
  expect(res.tdee).toBe(2000);
  expect(suggestedCalories(2000, { ...DEFAULT_SETTINGS, goalType: 'cut', goalRate: 0.5 })).toBe(1450);
  expect(suggestedCalories(2000, { ...DEFAULT_SETTINGS, goalType: 'maintain' })).toBe(2000);

  expect(estimateTDEE({ ...data, meals: meals.slice(0, 5) }, T).ready).toBe(false);
});

test('logging streak and adherence', () => {
  const meals = [0, 1, 2, 4].map((i) => ({ id: `${i}`, date: addDays(T, -i), name: 'x', calories: 2500, protein: 160 }));
  expect(loggingStreak(meals, T)).toBe(3);
  expect(loggingStreak(meals.slice(1), T)).toBe(2); // today empty -> counts from yesterday

  const data = { ...DEFAULT_DATA, meals, workouts: [w('a', T, [])] };
  const a = adherence(data, T);
  expect(a.logged).toBe(4);
  expect(a.calOk).toBe(4);
  expect(a.proOk).toBe(4);
  expect(a.trained).toBe(1);
});

test('library muscles, saved muscles win, and old names still map', () => {
  expect(musclesOf('Hip Thrust')).toEqual(['Glutes', 'Hamstrings']);
  expect(musclesOf('pull up')).toEqual(['Back', 'Biceps']); // case/punctuation-insensitive
  expect(musclesOf('Lunges')).toEqual(['Quads', 'Glutes']); // old name alias
  expect(musclesOf('My Weird Move', ['Back'])).toEqual(['Back']); // saved with the exercise
  expect(muscleFor('Russian Twist')).toBe('Obliques');
});

test('weekly sets use the muscles saved with each exercise', () => {
  const workouts = [w('a', T, [{ name: 'Kayak Row', muscles: ['Back'], sets: [{ weight: 20, reps: 10 }, { weight: 20, reps: 10 }] }])];
  expect(weeklyMuscleSets(workouts, T)).toEqual({ Back: 2 });
});

test('last trained date per muscle', () => {
  const workouts = [
    { ...w('a', addDays(T, -5), [{ name: 'Squat', sets: [{ weight: 100, reps: 5 }] }]), muscles: ['Quads'] },
    { ...w('b', addDays(T, -1), [{ name: 'Lat Pulldown', sets: [{ weight: 50, reps: 10 }] }]), muscles: ['Back'] },
    { ...w('c', addDays(T, 2), [{ name: 'Squat', sets: [{ weight: 100, reps: 5 }] }]), muscles: ['Quads'] }, // future: ignored
  ];
  const last = muscleLastTrained(workouts, T);
  expect(last.Quads).toBe(addDays(T, -5));
  expect(last.Glutes).toBe(addDays(T, -5)); // Squat also works glutes
  expect(last.Back).toBe(addDays(T, -1));
  expect(last.Chest).toBeUndefined();
});


test('cardio: totals, last session, text, and kept out of strength metrics', () => {
  const run = (date, minutes, distance, calories = 0) => ({ id: date, name: 'Treadmill Run', muscles: ['Cardio'], sets: [], cardio: { minutes, distance, calories } });
  const workouts = [
    { ...w('a', addDays(T, -2), [run(addDays(T, -2), 30, 5, 300), { name: 'Squat', sets: [{ weight: 100, reps: 5 }] }]), durationMin: 70 },
    w('b', T, [run(T, 20, 3.5)]),
    w('c', addDays(T, -9), [run(addDays(T, -9), 40, 7)]),
  ];
  expect(cardioTotals(workouts, addDays(T, -6), T)).toEqual({ sessions: 2, minutes: 50, distance: 8.5, calories: 300 });
  expect(lastCardio(workouts, 'Treadmill Run', T)).toMatchObject({ date: addDays(T, -2), minutes: 30, distance: 5 });
  expect(cardioText({ minutes: 30, distance: 5, calories: 300 }, 'kg')).toBe('30 min · 5 km · 300 kcal');
  expect(cardioText({ minutes: 30, distance: 0, calories: 0 }, 'lb')).toBe('30 min');
  expect(workoutSummaryText(workouts[0], 'kg')).toBe('1 sets · 500 kg · 30 min cardio · 70 min total');
  expect(weeklyCardio(workouts, T, 2).map((x) => x.minutes)).toEqual([40, 50]);
  // Cardio never shows up as a strength exercise or in sets per muscle.
  expect(exerciseHistory(workouts, 'Treadmill Run')).toEqual([]);
  expect(weeklyMuscleSets(workouts, T)).toEqual({ Quads: 1 });
});
