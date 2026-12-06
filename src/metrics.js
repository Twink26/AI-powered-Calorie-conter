// Derived metrics. Pure functions of the stored data, so they are easy to test.
import { MUSCLES, libraryExercise } from './exercises';
import { addDays, daysBetween, num, round1, sortByDateDesc } from './store';

// ---------------- Training ----------------

// Epley estimated one-rep max.
export function estimate1RM(weight, reps) {
  const w = num(weight);
  const r = num(reps);
  if (w <= 0 || r <= 0) return 0;
  return r === 1 ? w : w * (1 + r / 30);
}

export const setsVolume = (sets) => sets.reduce((sum, s) => sum + num(s.reps) * num(s.weight), 0);
export const workoutVolume = (w) => w.exercises.reduce((sum, ex) => sum + setsVolume(ex.sets), 0);
export const workoutSetCount = (w) => w.exercises.reduce((sum, ex) => sum + ex.sets.length, 0);

// One point per day the exercise was performed, oldest first.
export function exerciseHistory(workouts, name) {
  const byDate = {};
  workouts.forEach((w) =>
    w.exercises
      .filter((ex) => ex.name === name && !ex.cardio)
      .forEach((ex) => {
        const entry = byDate[w.date] || { date: w.date, maxWeight: 0, best1RM: 0, volume: 0, bestSet: null, sets: [] };
        ex.sets.forEach((s) => {
          const wt = num(s.weight);
          if (!entry.bestSet || wt > entry.maxWeight || (wt === entry.maxWeight && num(s.reps) > num(entry.bestSet.reps))) {
            entry.maxWeight = wt;
            entry.bestSet = s;
          }
          entry.best1RM = Math.max(entry.best1RM, estimate1RM(s.weight, s.reps));
        });
        entry.volume += setsVolume(ex.sets);
        entry.sets = entry.sets.concat(ex.sets);
        byDate[w.date] = entry;
      })
  );
  return Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date));
}

// Fallback for names not in the exercise library (order of rules matters).
const MUSCLE_RULES = [
  [/romanian|rdl|stiff|good ?morning|leg curl|hamstring/i, 'Hamstrings'],
  [/hip thrust|glute|bridge/i, 'Glutes'],
  [/calf/i, 'Calves'],
  [/squat|leg press|lunge|leg extension|split|step ?up|hack/i, 'Quads'],
  [/deadlift|row|pulldown|pull ?up|chin ?up|lat\b|lats|pullover|shrug/i, 'Back'],
  [/tricep|pushdown|skull|close.?grip|french press|kickback|overhead extension/i, 'Triceps'],
  [/face pull|rear delt|overhead|shoulder|lateral|military|arnold|upright|delt/i, 'Shoulders'],
  [/curl/i, 'Biceps'],
  [/bench|chest|fly|flye|push ?up|dip|pec|incline|decline|dumbbell press/i, 'Chest'],
  [/plank|crunch|\bab|abs|core|sit ?up|leg raise|wheel/i, 'Abs'],
  [/russian|oblique|woodchop|side bend/i, 'Obliques'],
];
export const MUSCLE_GROUPS = MUSCLES;

// Muscles an exercise works: what was saved with it, else the library, else a name-based guess.
export function musclesOf(name, saved) {
  if (saved?.length) return saved;
  const lib = libraryExercise(name);
  if (lib) return lib.muscles;
  const rule = MUSCLE_RULES.find(([re]) => re.test(name || ''));
  return [rule ? rule[1] : 'Other'];
}

// Main muscle (the first one listed).
export const muscleFor = (name, saved) => musclesOf(name, saved)[0];

const LOWER_BODY = new Set(['Quads', 'Hamstrings', 'Glutes', 'Calves', 'Adductors', 'Abductors']);

// Working sets per muscle group in the 7 days ending `today`.
export function weeklyMuscleSets(workouts, today) {
  const start = addDays(today, -6);
  const counts = {};
  workouts
    .filter((w) => w.date >= start && w.date <= today)
    .forEach((w) =>
      w.exercises.forEach((ex) => {
        const n = ex.sets.filter((s) => num(s.reps) > 0).length;
        if (!n) return;
        const m = muscleFor(ex.name, ex.muscles);
        counts[m] = (counts[m] || 0) + n;
      })
    );
  return counts;
}

// Double progression: work inside a rep range; once every set at the top weight
// reaches the top of the range, add weight and drop back to the bottom.
export function suggestNext(workouts, name, settings, beforeDate) {
  const last = sortByDateDesc(workouts)
    .filter((w) => !beforeDate || w.date <= beforeDate)
    .flatMap((w) => w.exercises.filter((e) => e.name === name).map((e) => ({ date: w.date, sets: e.sets })))
    .find((e) => e.sets.some((s) => num(s.reps) > 0));
  if (!last) return null;

  const repMin = num(settings.repMin) || 8;
  const repMax = Math.max(repMin, num(settings.repMax) || 12);
  const sets = last.sets.filter((s) => num(s.reps) > 0);
  const top = Math.max(...sets.map((s) => num(s.weight)));
  const atTop = sets.filter((s) => num(s.weight) === top);
  const minReps = Math.min(...atTop.map((s) => num(s.reps)));
  const lb = settings.unit === 'lb';
  const inc = LOWER_BODY.has(muscleFor(name)) ? (lb ? 10 : 5) : lb ? 5 : 2.5;

  if (top === 0) {
    return { weight: 0, reps: minReps + 1, sets: sets.length, lastDate: last.date, note: `Bodyweight: aim for ${minReps + 1}+ reps` };
  }
  if (minReps >= repMax) {
    return {
      weight: top + inc,
      reps: repMin,
      sets: sets.length,
      lastDate: last.date,
      increase: true,
      note: `You hit ${repMax}+ reps on every set. Go up to ${top + inc} ${settings.unit}.`,
    };
  }
  return {
    weight: top,
    reps: Math.min(repMax, minReps + 1),
    sets: sets.length,
    lastDate: last.date,
    note: `Same weight, aim for ${Math.min(repMax, minReps + 1)} reps per set.`,
  };
}

// Exercises with no new estimated-1RM best in their last 3 sessions.
export function stalledExercises(workouts) {
  const names = new Set();
  workouts.forEach((w) => w.exercises.forEach((e) => e.name && !e.cardio && names.add(e.name)));
  const out = {};
  names.forEach((name) => {
    const hist = exerciseHistory(workouts, name);
    if (hist.length < 5) return;
    const before = Math.max(...hist.slice(0, -3).map((h) => h.best1RM));
    const recent = Math.max(...hist.slice(-3).map((h) => h.best1RM));
    if (recent <= before) out[name] = true;
  });
  return out;
}

// ---------------- Body weight ----------------

// Exponentially smoothed trend: daily scale weight swings 1-2 kg with water and food,
// the trend shows the real direction. Gaps are handled by compounding the smoothing.
export function weightTrend(bodyWeights, alpha = 0.1) {
  const sorted = [...bodyWeights].sort((a, b) => a.date.localeCompare(b.date));
  let trend = null;
  let prevDate = null;
  return sorted.map((b) => {
    const w = num(b.weight);
    if (trend == null) trend = w;
    else {
      const gap = Math.max(1, daysBetween(prevDate, b.date));
      const a = 1 - Math.pow(1 - alpha, gap);
      trend = trend + a * (w - trend);
    }
    prevDate = b.date;
    return { date: b.date, weight: w, trend: Math.round(trend * 100) / 100 };
  });
}

// Trend change per week over the last ~2 weeks (needs a week of data).
export function weeklyRate(trendPoints) {
  if (trendPoints.length < 2) return null;
  const last = trendPoints[trendPoints.length - 1];
  const target = addDays(last.date, -14);
  const first = trendPoints.find((p) => p.date >= target) || trendPoints[0];
  const span = daysBetween(first.date, last.date);
  if (span < 7) return null;
  return ((last.trend - first.trend) / span) * 7;
}

// ---------------- Nutrition ----------------

export function dayNutrition(meals, date) {
  return meals
    .filter((m) => m.date === date)
    .reduce(
      (t, m) => ({
        calories: t.calories + num(m.calories),
        protein: t.protein + num(m.protein),
        carbs: t.carbs + num(m.carbs),
        fat: t.fat + num(m.fat),
        count: t.count + 1,
      }),
      { calories: 0, protein: 0, carbs: 0, fat: 0, count: 0 }
    );
}

const kcalPerUnit = (unit) => (unit === 'lb' ? 3500 : 7700);

// Adaptive TDEE: what you actually burn = average intake minus the energy stored
// (or released) by your weight trend. Needs consistent logging to be meaningful.
export function estimateTDEE(data, today, windowDays = 21) {
  const start = addDays(today, -(windowDays - 1));
  let total = 0;
  let loggedDays = 0;
  for (let d = start; d <= today; d = addDays(d, 1)) {
    const n = dayNutrition(data.meals, d);
    if (n.calories > 0) {
      total += n.calories;
      loggedDays += 1;
    }
  }
  const trend = weightTrend(data.bodyWeights).filter((p) => p.date >= start && p.date <= today);
  const span = trend.length >= 2 ? daysBetween(trend[0].date, trend[trend.length - 1].date) : 0;
  const needDays = 10;
  if (loggedDays < needDays || span < 10) {
    return { ready: false, loggedDays, needDays, weighIns: trend.length, span };
  }
  const avgIntake = total / loggedDays;
  const delta = trend[trend.length - 1].trend - trend[0].trend;
  const tdee = avgIntake - (delta * kcalPerUnit(data.settings.unit)) / span;
  return { ready: true, tdee: Math.round(tdee), avgIntake: Math.round(avgIntake), loggedDays, span };
}

export function suggestedCalories(tdee, settings) {
  const rate = num(settings.goalRate);
  const sign = settings.goalType === 'cut' ? -1 : settings.goalType === 'bulk' ? 1 : 0;
  return Math.round((tdee + (sign * rate * kcalPerUnit(settings.unit)) / 7) / 10) * 10;
}

// Protein per kg of body weight (1.6-2.2 g/kg is the evidence-based range for lifters).
export function proteinPerKg(protein, weight, unit) {
  if (!weight) return null;
  const kg = unit === 'lb' ? weight / 2.2046 : weight;
  return protein / kg;
}

// ---------------- Consistency ----------------

export function adherence(data, today, days = 7) {
  const { settings, meals, workouts } = data;
  const calGoal = num(settings.calorieGoal);
  const proGoal = num(settings.proteinGoal);
  let logged = 0;
  let calOk = 0;
  let proOk = 0;
  let trained = 0;
  for (let i = 0; i < days; i++) {
    const d = addDays(today, -i);
    const n = dayNutrition(meals, d);
    if (n.calories > 0) {
      logged += 1;
      if (calGoal && Math.abs(n.calories - calGoal) <= calGoal * 0.1) calOk += 1;
      if (proGoal && n.protein >= proGoal) proOk += 1;
    }
    if (workouts.some((w) => w.date === d)) trained += 1;
  }
  return { days, logged, calOk, proOk, trained, workouts: workouts.filter((w) => w.date > addDays(today, -days) && w.date <= today).length };
}

// Days in a row (ending today, or yesterday if today is still empty) with any food logged.
export function loggingStreak(meals, today) {
  const dates = new Set(meals.map((m) => m.date));
  let d = dates.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (dates.has(d)) {
    streak += 1;
    d = addDays(d, -1);
  }
  return streak;
}

// Compact summary of the last 7 days for the AI coach.
export function weeklySummary(data, today) {
  const { settings } = data;
  const trend = weightTrend(data.bodyWeights);
  const rate = weeklyRate(trend);
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(today, -i);
    const n = dayNutrition(data.meals, d);
    const daily = data.daily[d] || {};
    days.push({
      date: d,
      calories: Math.round(n.calories),
      protein_g: Math.round(n.protein),
      water_ml: num(daily.water),
      sleep_h: daily.sleep === '' || daily.sleep == null ? null : num(daily.sleep),
      workout: data.workouts
        .filter((w) => w.date === d)
        .map((w) => ({
          name: w.name,
          exercises: w.exercises.map((e) =>
            e.cardio ? `${e.name}: ${cardioText(e.cardio, settings.unit)}` : `${e.name}: ${e.sets.map((s) => `${num(s.weight)}x${num(s.reps)}`).join(', ')}`
          ),
        })),
    });
  }
  const tdee = estimateTDEE(data, today);
  return {
    unit: settings.unit,
    goals: {
      goal: settings.goalType,
      rate_per_week: num(settings.goalRate),
      calories: num(settings.calorieGoal),
      protein_g: num(settings.proteinGoal),
      water_ml: num(settings.waterGoal),
      target_weight: settings.targetWeight || null,
    },
    body_weight: {
      latest_trend: trend.length ? trend[trend.length - 1].trend : null,
      change_per_week: rate == null ? null : round1(rate),
    },
    estimated_tdee: tdee.ready ? tdee.tdee : null,
    sets_per_muscle_this_week: weeklyMuscleSets(data.workouts, today),
    cardio_this_week: cardioTotals(data.workouts, addDays(today, -6), today),
    stalled_exercises: Object.keys(stalledExercises(data.workouts)),
    days,
  };
}

// Most recent date each muscle was trained (from the muscles saved with each logged exercise).
export function muscleLastTrained(workouts, today) {
  const last = {};
  workouts
    .filter((w) => w.date <= today)
    .forEach((w) => {
      const ms = new Set([...(w.muscles || []), ...w.exercises.flatMap((ex) => musclesOf(ex.name, ex.muscles))]);
      ms.forEach((m) => {
        if (!last[m] || w.date > last[m]) last[m] = w.date;
      });
    });
  return last;
}

// ---------------- Cardio ----------------
// A cardio entry is an exercise with `cardio: { minutes, distance, calories }` and no sets.

export const distanceUnit = (unit) => (unit === 'lb' ? 'mi' : 'km');

// "30 min · 5 km · 280 kcal" (missing parts are left out).
export function cardioText(c, unit) {
  if (!c) return '';
  const parts = [];
  if (num(c.minutes) > 0) parts.push(`${round1(num(c.minutes))} min`);
  if (num(c.distance) > 0) parts.push(`${round1(num(c.distance))} ${distanceUnit(unit)}`);
  if (num(c.calories) > 0) parts.push(`${Math.round(num(c.calories))} kcal`);
  return parts.join(' · ');
}

// Most recent session of this cardio exercise before `beforeDate`.
export function lastCardio(workouts, name, beforeDate) {
  const hit = sortByDateDesc(workouts.filter((w) => !beforeDate || w.date < beforeDate))
    .flatMap((w) => w.exercises.filter((e) => e.cardio && e.name === name).map((e) => ({ date: w.date, ...e.cardio })))
    .find((c) => num(c.minutes) > 0 || num(c.distance) > 0);
  return hit || null;
}

// Totals for cardio done between two dates (inclusive).
export function cardioTotals(workouts, from, to) {
  const t = { sessions: 0, minutes: 0, distance: 0, calories: 0 };
  workouts
    .filter((w) => w.date >= from && w.date <= to)
    .forEach((w) =>
      w.exercises.forEach((e) => {
        if (!e.cardio) return;
        t.sessions += 1;
        t.minutes += num(e.cardio.minutes);
        t.distance += num(e.cardio.distance);
        t.calories += num(e.cardio.calories);
      })
    );
  return { ...t, distance: round1(t.distance) };
}

// Cardio minutes per week for the last `weeks` weeks (oldest first), each week ending on `today`'s weekday.
export function weeklyCardio(workouts, today, weeks = 8) {
  const out = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const end = addDays(today, -7 * i);
    out.push({ end, ...cardioTotals(workouts, addDays(end, -6), end) });
  }
  return out;
}

// "12 sets · 4,560 kg · 25 min cardio · 70 min"
export function workoutSummaryText(w, unit) {
  const parts = [];
  const sets = workoutSetCount(w);
  if (sets) parts.push(`${sets} sets`, `${Math.round(workoutVolume(w)).toLocaleString()} ${unit}`);
  const cardioMin = w.exercises.reduce((m, e) => m + (e.cardio ? num(e.cardio.minutes) : 0), 0);
  if (cardioMin) parts.push(`${round1(cardioMin)} min cardio`);
  if (w.durationMin) parts.push(`${w.durationMin} min total`);
  return parts.join(' · ');
}
