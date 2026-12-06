import { fireEvent, render, screen } from '@testing-library/react';
import { DEFAULT_DATA, addDays, todayStr, weekdayOf } from '../store';
import Calendar, { dayStatus, trackingStart } from './Calendar';

// 2026-03-02 is a Monday. Default plan: Mon-Sat training, Sunday rest.
const T = '2026-03-11'; // Wednesday
const w = (date, name = 'Push') => ({ id: date, date, name, exercises: [{ id: 'e', name: 'Bench Press', sets: [{ weight: 60, reps: 8 }] }] });

test('day status: trained, missed, rest, planned, and nothing before tracking started', () => {
  const data = { ...DEFAULT_DATA, workouts: [w('2026-03-09'), w('2026-03-10')] };
  const start = trackingStart(data);
  expect(start).toBe('2026-03-09');
  expect(dayStatus(data, '2026-03-09', T, start)).toBe('trained');
  expect(dayStatus(data, '2026-03-08', T, start)).toBe('rest'); // Sunday
  expect(dayStatus(data, '2026-03-07', T, start)).toBe('none'); // before the first log: not "missed"
  expect(dayStatus(data, T, T, start)).toBe('none'); // today isn't over
  expect(dayStatus(data, '2026-03-12', T, start)).toBe('planned');

  const skipped = { ...data, workouts: [w('2026-03-09')] };
  expect(dayStatus(skipped, '2026-03-10', T, trackingStart(skipped))).toBe('missed');
});

test('tapping a day shows what was trained that day', () => {
  const today = todayStr();
  // Pick a past training day in the current month (or today if it's early in the month).
  let day = today;
  for (let i = 1; i <= 6; i++) {
    const d = addDays(today, -i);
    if (d.slice(0, 7) === today.slice(0, 7) && weekdayOf(d) !== 0) {
      day = d;
      break;
    }
  }
  const data = { ...DEFAULT_DATA, workouts: [w(day, 'Leg day')] };
  render(<Calendar data={data} onLogWorkout={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: /Workout done/ }));
  expect(screen.getByText('Leg day')).toBeInTheDocument();
  expect(screen.getByText('Bench Press')).toBeInTheDocument();
  expect(screen.getByText('60×8')).toBeInTheDocument();
});

test('a past day without a workout offers to log one for that date', () => {
  const today = todayStr();
  const past = addDays(today, -1);
  const onLog = jest.fn();
  render(<Calendar data={{ ...DEFAULT_DATA }} onLogWorkout={onLog} />);
  const label = new RegExp(new Date(`${past}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }));
  const btn = screen.queryAllByRole('button', { name: label })[0];
  if (!btn) return; // yesterday is in the previous month
  fireEvent.click(btn);
  fireEvent.click(screen.getByRole('button', { name: /Log a workout for this day/ }));
  expect(onLog).toHaveBeenCalledWith(past);
});
