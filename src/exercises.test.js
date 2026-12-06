import { EXERCISES, MUSCLES, exercisesFor, libraryExercise } from './exercises';

test('library is large, names are unique, and every muscle is valid', () => {
  expect(EXERCISES.length).toBeGreaterThan(200);
  const keys = EXERCISES.map((e) => e.name.toLowerCase());
  expect(new Set(keys).size).toBe(keys.length);
  EXERCISES.forEach((e) => e.muscles.forEach((m) => expect(MUSCLES).toContain(m)));
  // Every muscle group has at least a handful of options.
  MUSCLES.forEach((m) => expect(exercisesFor([m]).length).toBeGreaterThanOrEqual(5));
});

test('filtering by muscles, including your own exercises', () => {
  const quadsHams = exercisesFor(['Quads', 'Hamstrings']).map((e) => e.name);
  expect(quadsHams).toEqual(expect.arrayContaining(['Squat', 'Leg Extension', 'Lying Leg Curl', 'Romanian Deadlift']));
  expect(quadsHams).not.toContain('Bench Press');
  const back = exercisesFor(['Back'], [{ id: 'c', name: 'Kayak Row', muscles: ['Back'] }]);
  expect(back.find((e) => e.name === 'Kayak Row')).toMatchObject({ custom: true, equipment: 'Custom' });
  expect(libraryExercise('LAT-PULLDOWN').name).toBe('Lat Pulldown');
});
