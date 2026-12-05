import { fireEvent, render, screen, within } from '@testing-library/react';
import App from './App';
import { STORAGE_KEY, todayStr } from './store';

beforeEach(() => localStorage.clear());

const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY));
const nav = (name) => fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name }));

test('renders the dashboard with navigation', () => {
  render(<App />);
  expect(within(screen.getByRole('navigation')).getByRole('button', { name: 'Workout' })).toBeInTheDocument();
  expect(screen.getByText('Calories')).toBeInTheDocument();
  expect(screen.getByText('Maintenance')).toBeInTheDocument();
  expect(screen.getByText(/Use GymLog on your phone too/)).toBeInTheDocument();
});

test('logs a meal manually and updates the day total', () => {
  render(<App />);
  nav('Food');
  fireEvent.change(screen.getByLabelText('Food'), { target: { value: 'Chicken & rice' } });
  fireEvent.change(screen.getByLabelText('Calories (kcal)'), { target: { value: '650' } });
  fireEvent.change(screen.getByLabelText('Protein (g)'), { target: { value: '45' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  const log = screen.getByRole('heading', { name: /Food log/ }).closest('section');
  expect(within(log).getByText('Chicken & rice')).toBeInTheDocument();
  // Once in the item row, once in the meal-group subtotal.
  expect(within(log).getAllByText('650 kcal')).toHaveLength(2);
  expect(stored().meals).toHaveLength(1);
});

test('water quick-add on the dashboard is saved for today', () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: /\+250 ml/ }));
  fireEvent.click(screen.getByRole('button', { name: /\+250 ml/ }));
  expect(stored().daily[todayStr()].water).toBe(500);
});

test('a workout in progress survives a reload, and saving keeps only sets with reps', () => {
  const { unmount } = render(<App />);
  nav('Workout');
  fireEvent.click(screen.getByRole('button', { name: /Empty workout/ }));
  fireEvent.change(screen.getByLabelText('Exercise name'), { target: { value: 'Squat' } });
  fireEvent.change(screen.getByLabelText('Set 1 weight'), { target: { value: '100' } });
  fireEvent.change(screen.getByLabelText('Set 1 reps'), { target: { value: '5' } });
  expect(stored().draft.exercises[0].sets[0].weight).toBe('100');

  // Simulate the phone reloading the page mid-workout.
  unmount();
  render(<App />);
  expect(screen.getByText('Workout in progress')).toBeInTheDocument();
  expect(screen.getByLabelText('Set 1 weight')).toHaveValue(100);

  fireEvent.click(screen.getByRole('button', { name: /Finish & save/ }));
  const saved = stored();
  expect(saved.draft).toBeNull();
  expect(saved.workouts).toHaveLength(1);
  expect(saved.workouts[0].exercises[0].sets).toEqual([{ weight: 100, reps: 5 }]);
});
