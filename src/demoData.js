// Four weeks of realistic sample data, so every screen can be explored before real logging starts.
import { libraryExercise } from './exercises';
import { DEFAULT_DATA, addDays, todayStr, uid, weekdayOf } from './store';

// Sample rotation by weekday (0 = Sunday): target muscles and exercises.
const ROTATION = {
  0: [['Cardio'], ['Outdoor Run']],
  1: [['Chest', 'Triceps'], ['Bench Press', 'Overhead Press', 'Tricep Pushdown']],
  2: [['Back', 'Biceps'], ['Deadlift', 'Barbell Row', 'Barbell Curl']],
  3: [['Quads', 'Calves'], ['Squat', 'Leg Press', 'Calf Raise']],
  4: [['Chest', 'Shoulders'], ['Incline Dumbbell Press', 'Lateral Raise', 'Chest Dip']],
  5: [['Back', 'Biceps'], ['Lat Pulldown', 'Seated Cable Row', 'Hammer Curl']],
  6: [['Hamstrings', 'Glutes'], ['Romanian Deadlift', 'Lying Leg Curl', 'Walking Lunge']],
};

const START = {
  'Bench Press': 60, 'Overhead Press': 37.5, 'Tricep Pushdown': 25,
  Deadlift: 110, 'Barbell Row': 60, 'Bicep Curl': 12.5,
  Squat: 90, 'Leg Press': 140, 'Calf Raise': 60,
  'Incline Dumbbell Press': 22.5, 'Lateral Raise': 8, 'Chest Dip': 0,
  'Lat Pulldown': 50, 'Seated Cable Row': 50, 'Hammer Curl': 14,
  'Romanian Deadlift': 80, 'Lying Leg Curl': 35, 'Walking Lunge': 16, 'Barbell Curl': 25,
};

const MEALS = [
  ['Breakfast', 'Oats with milk & banana', 420, 18, 70, 8],
  ['Breakfast', 'Egg omelette (3 eggs) + toast', 390, 24, 28, 20],
  ['Lunch', 'Chicken curry with rice', 680, 42, 75, 20],
  ['Lunch', 'Dal, 3 rotis & sabzi', 620, 24, 95, 16],
  ['Snack', 'Greek yogurt & almonds', 260, 18, 14, 14],
  ['Shake', 'Whey protein shake', 140, 25, 4, 2],
  ['Dinner', 'Paneer tikka & salad', 520, 32, 18, 34],
  ['Dinner', 'Grilled fish, potatoes & veg', 560, 40, 50, 18],
];

export function makeDemoData() {
  const today = todayStr();
  const data = {
    ...DEFAULT_DATA,
    settings: { ...DEFAULT_DATA.settings, goalType: 'cut', goalRate: 0.5, calorieGoal: 2300, proteinGoal: 150, targetWeight: 74 },
  };
  const workouts = [];
  const meals = [];
  const bodyWeights = [];
  const daily = {};
  let rand = 7;
  const rnd = () => {
    rand = (rand * 16807) % 2147483647;
    return rand / 2147483647;
  };

  for (let i = 27; i >= 1; i--) {
    const date = addDays(today, -i);
    const week = Math.floor((27 - i) / 7);
    const day = ROTATION[weekdayOf(date)];

    if (day && rnd() > 0.12) {
      const [muscles, names] = day;
      workouts.push({
        id: uid(),
        date,
        name: '',
        muscles: weekdayOf(date) === 3 ? [...muscles, 'Cardio'] : muscles,
        notes: '',
        durationMin: 50 + Math.round(rnd() * 25),
        exercises: names.map((name) => {
          if (name === 'Outdoor Run') {
            const minutes = 25 + Math.round(rnd() * 3) * 5;
            const distance = Math.round((minutes / (5.6 + rnd() * 0.8)) * 10) / 10;
            return { id: uid(), name, muscles: ['Cardio'], sets: [], cardio: { minutes, distance, calories: minutes * 11 } };
          }
          const stuck = name === 'Overhead Press';
          const base = START[name] + (stuck ? Math.min(week, 1) : week) * (/(Squat|Deadlift|Leg Press)/.test(name) ? 5 : 2.5);
          return {
            id: uid(),
            name,
            muscles: libraryExercise(name)?.muscles || muscles,
            sets: [0, 1, 2].map((k) => ({ weight: base, reps: Math.max(6, 10 - k + (rnd() > 0.5 ? 1 : 0)) })),
          };
        }).concat(
          weekdayOf(date) === 3
            ? [{ id: uid(), name: 'Incline Treadmill Walk', muscles: ['Cardio'], sets: [], cardio: { minutes: 15, distance: 1.3, calories: 120 } }]
            : []
        ),
      });
    }

    const n = 3 + Math.floor(rnd() * 2);
    const picks = [0, 2, 4, 6].map((k) => MEALS[k + (rnd() > 0.5 ? 1 : 0)]).slice(0, n);
    if (rnd() > 0.3) picks.push(MEALS[5]);
    picks.forEach(([type, name, calories, protein, carbs, fat]) =>
      meals.push({ id: uid(), date, type, name, calories, protein, carbs, fat, source: rnd() > 0.6 ? 'ai' : 'manual' })
    );

    if (rnd() > 0.15) {
      const w = 80 - (27 - i) * 0.07 + (rnd() - 0.5) * 1.2;
      bodyWeights.push({ id: uid(), date, weight: Math.round(w * 10) / 10 });
    }
    daily[date] = { water: 1500 + Math.round(rnd() * 6) * 250, sleep: String(6 + Math.round(rnd() * 4) / 2) };
  }

  return { ...data, workouts, meals, bodyWeights, daily };
}
