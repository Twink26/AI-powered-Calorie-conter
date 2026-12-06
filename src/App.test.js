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

test('logging by target muscle: picker only offers exercises for those muscles', () => {
  const { unmount } = render(<App />);
  nav('Workout');
  fireEvent.click(screen.getByRole('button', { name: /Start workout/ }));

  // Step 1: target muscles.
  fireEvent.click(screen.getByRole('button', { name: /^Quads/ }));
  fireEvent.click(screen.getByRole('button', { name: /^Hamstrings/ }));
  fireEvent.click(screen.getByRole('button', { name: /Continue with Quads \+ Hamstrings/ }));

  // Step 2: the picker shows quad and hamstring exercises, not chest ones.
  expect(screen.getByText('Leg Extension')).toBeInTheDocument();
  expect(screen.getByText('Lying Leg Curl')).toBeInTheDocument();
  expect(screen.queryByText('Bench Press')).toBeNull();
  fireEvent.click(screen.getByText('Squat').closest('button'));
  fireEvent.click(screen.getByRole('button', { name: /Add 1 exercise/ }));

  fireEvent.change(screen.getByLabelText('Squat set 1 weight'), { target: { value: '100' } });
  fireEvent.change(screen.getByLabelText('Squat set 1 reps'), { target: { value: '5' } });
  expect(stored().draft.exercises[0].sets[0].weight).toBe('100');

  // Simulate the phone reloading the page mid-workout.
  unmount();
  const second = render(<App />);
  expect(screen.getByText('Workout in progress')).toBeInTheDocument();
  expect(screen.getByLabelText('Squat set 1 weight')).toHaveValue(100);

  fireEvent.click(screen.getByRole('button', { name: /Finish & save/ }));
  let saved = stored();
  expect(saved.draft).toBeNull();
  expect(saved.workouts).toHaveLength(1);
  expect(saved.workouts[0].muscles).toEqual(['Quads', 'Hamstrings']);
  expect(saved.workouts[0].exercises[0]).toMatchObject({ name: 'Squat', muscles: ['Quads', 'Glutes'], sets: [{ weight: 100, reps: 5 }] });

  // Next day: back. Squat (done before) must not appear; back exercises do.
  fireEvent.click(screen.getByRole('button', { name: /Start workout/ }));
  fireEvent.click(screen.getByRole('button', { name: /^Back/ }));
  fireEvent.click(screen.getByRole('button', { name: /Continue with Back/ }));
  expect(screen.getByText('Lat Pulldown')).toBeInTheDocument();
  expect(screen.queryByText('Squat')).toBeNull();
  expect(screen.queryByText('Leg Extension')).toBeNull();

  // A missing exercise can be added and is remembered for back.
  fireEvent.change(screen.getByLabelText('Search exercises'), { target: { value: 'Kayak Row' } });
  fireEvent.click(screen.getByRole('button', { name: /Add “Kayak Row” as a new back exercise/ }));
  saved = stored();
  expect(saved.customExercises).toEqual([expect.objectContaining({ name: 'Kayak Row', muscles: ['Back'] })]);
  second.unmount();
});

test('cardio is logged as time and distance, not sets', () => {
  render(<App />);
  nav('Workout');
  fireEvent.click(screen.getByRole('button', { name: /Start workout/ }));
  fireEvent.click(screen.getByRole('button', { name: /^Cardio/ }));
  fireEvent.click(screen.getByRole('button', { name: /Continue with Cardio/ }));
  expect(screen.getByText('Rowing Machine')).toBeInTheDocument();
  expect(screen.queryByText('Squat')).toBeNull();
  fireEvent.click(screen.getByText('Treadmill Run').closest('button'));
  fireEvent.click(screen.getByRole('button', { name: /Add 1 exercise/ }));

  fireEvent.change(screen.getByLabelText('Treadmill Run minutes'), { target: { value: '30' } });
  fireEvent.change(screen.getByLabelText('Treadmill Run distance'), { target: { value: '5' } });
  expect(screen.getByText(/Pace 6:00 per km/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Increase Treadmill Run calories/ }));
  fireEvent.click(screen.getByRole('button', { name: /Finish & save/ }));

  const saved = stored();
  expect(saved.workouts[0].muscles).toEqual(['Cardio']);
  expect(saved.workouts[0].exercises[0]).toMatchObject({
    name: 'Treadmill Run',
    sets: [],
    cardio: { minutes: 30, distance: 5, calories: 10 },
  });
  expect(screen.getByText('30 min · 5 km · 10 kcal')).toBeInTheDocument();
});
