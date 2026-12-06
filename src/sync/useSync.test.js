import { act, render } from '@testing-library/react';
import { useSync } from './useSync';

// Stable references, like the real app (useGymData state + a memoized applyRemote).
const DATA = { workouts: [], meals: [], bodyWeights: [], daily: {}, settings: {}, plan: {}, deleted: {}, meta: {} };
const applyRemote = () => {};

function Harness({ onSync }) {
  const sync = useSync(DATA, applyRemote);
  onSync(sync);
  return null;
}

beforeEach(() => {
  localStorage.clear();
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
  delete global.fetch;
});

test('a rejected passcode is not retried automatically (avoids the server lockout)', async () => {
  localStorage.setItem('gymlog.sync', JSON.stringify({ passcode: 'wrong-code' }));
  global.fetch = jest.fn(async () => ({ ok: false, status: 401, json: async () => ({}) }));
  let sync;
  render(<Harness onSync={(s) => (sync = s)} />);
  await act(async () => {});
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(sync.status).toBe('auth');

  // Three minutes of interval ticks and a return to the foreground: still no retries.
  await act(async () => {
    jest.advanceTimersByTime(180000);
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('online'));
  });
  expect(global.fetch).toHaveBeenCalledTimes(1);

  // Entering a passcode again tries once more.
  await act(async () => {
    await sync.connect('another-code');
  });
  expect(global.fetch).toHaveBeenCalledTimes(2);
});
