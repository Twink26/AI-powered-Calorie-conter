import { fireEvent, render, screen } from '@testing-library/react';
import { DEFAULT_DATA, addDays, todayStr } from '../store';
import Calendar, { dayMuscles, dayStatus } from './Calendar';

const w = (date, muscles = ['Chest']) => ({
  id: date,
  date,
  name: '',
  muscles,
  exercises: [{ id: 'e', name: 'Bench Press', muscles: ['Chest', 'Triceps'], sets: [{ weight: 60, reps: 8 }] }],
});

test('a day is trained or not; muscles of the day are listed', () => {
  const data = { ...DEFAULT_DATA, workouts: [w('2026-03-09', ['Chest', 'Triceps'])] };
  expect(dayStatus(data, '2026-03-09')).toBe('trained');
  expect(dayStatus(data, '2026-03-10')).toBe('none');
  expect(dayMuscles(data, '2026-03-09')).toEqual(['Chest', 'Triceps']);
});

test('tapping a trained day shows its muscles and sets', () => {
  const today = todayStr();
  const day = today.slice(8) === '01' ? today : addDays(today, -1);
  render(<Calendar data={{ ...DEFAULT_DATA, workouts: [w(day, ['Chest', 'Triceps'])] }} onLogWorkout={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: /Workout done \(Chest, Triceps\)/ }));
  expect(screen.getByText('Chest + Triceps')).toBeInTheDocument();
  expect(screen.getByText('60×8')).toBeInTheDocument();
});

test('a past day without a workout offers to log one for that date', () => {
  const today = todayStr();
  const onLog = jest.fn();
  render(<Calendar data={{ ...DEFAULT_DATA }} onLogWorkout={onLog} />);
  // Today is selected by default and has no workout.
  fireEvent.click(screen.getByRole('button', { name: /Log a workout for this day/ }));
  expect(onLog).toHaveBeenCalledWith(today);
});
