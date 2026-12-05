// Run with: npm run test:server
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCoach, normalizeFood } from './schemas.mjs';

test('normalizeFood recomputes totals and clamps bad numbers', () => {
  const out = normalizeFood({
    is_food: true,
    items: [
      { name: 'Rice', portion: '1 cup', calories: 205.4, protein_g: 4.25, carbs_g: 45, fat_g: 0.4 },
      { name: 'Dal', portion: '1 bowl', calories: -50, protein_g: 'x', carbs_g: 20, fat_g: 5 },
    ],
    confidence: 'medium',
    notes: 'Assumed a standard bowl.',
  });
  assert.equal(out.isFood, true);
  assert.equal(out.items[1].calories, 0);
  assert.equal(out.items[1].protein, 0);
  assert.equal(out.total.calories, 205);
  assert.equal(out.total.carbs, 65);
  assert.equal(out.confidence, 'medium');
});

test('normalizeFood handles non-food and garbage', () => {
  assert.equal(normalizeFood({ is_food: false, items: [], confidence: 'high', notes: '' }).isFood, false);
  const out = normalizeFood(null);
  assert.equal(out.isFood, false);
  assert.equal(out.confidence, 'low');
});

test('normalizeCoach keeps only strings', () => {
  const out = normalizeCoach({ headline: 'Good week', wins: ['a', 3, ''], focus: 'nope', tip: 'Sleep more' });
  assert.deepEqual(out.wins, ['a']);
  assert.deepEqual(out.focus, []);
});
