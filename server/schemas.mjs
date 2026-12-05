// JSON schemas for Claude's structured outputs, plus normalizers that never trust
// the model's arithmetic: totals are recomputed here from the items.

export const FOOD_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['is_food', 'items', 'confidence', 'notes'],
  properties: {
    is_food: { type: 'boolean' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'portion', 'calories', 'protein_g', 'carbs_g', 'fat_g'],
        properties: {
          name: { type: 'string' },
          portion: { type: 'string' },
          calories: { type: 'number' },
          protein_g: { type: 'number' },
          carbs_g: { type: 'number' },
          fat_g: { type: 'number' },
        },
      },
    },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    notes: { type: 'string' },
  },
};

export const COACH_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['headline', 'wins', 'focus', 'tip'],
  properties: {
    headline: { type: 'string' },
    wins: { type: 'array', items: { type: 'string' } },
    focus: { type: 'array', items: { type: 'string' } },
    tip: { type: 'string' },
  },
};

const clampNum = (v, max) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, max);
};
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function normalizeFood(raw) {
  const items = (Array.isArray(raw?.items) ? raw.items : []).slice(0, 20).map((it) => ({
    name: str(it.name, 80) || 'Food',
    portion: str(it.portion, 80),
    calories: Math.round(clampNum(it.calories, 5000)),
    protein: Math.round(clampNum(it.protein_g, 500) * 10) / 10,
    carbs: Math.round(clampNum(it.carbs_g, 1000) * 10) / 10,
    fat: Math.round(clampNum(it.fat_g, 500) * 10) / 10,
  }));
  const total = items.reduce(
    (t, i) => ({ calories: t.calories + i.calories, protein: t.protein + i.protein, carbs: t.carbs + i.carbs, fat: t.fat + i.fat }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );
  return {
    isFood: raw?.is_food !== false && items.length > 0,
    items,
    total,
    confidence: ['high', 'medium', 'low'].includes(raw?.confidence) ? raw.confidence : 'low',
    notes: str(raw?.notes, 300),
  };
}

export function normalizeCoach(raw) {
  const list = (v) => (Array.isArray(v) ? v.map((s) => str(s, 300)).filter(Boolean).slice(0, 5) : []);
  return {
    headline: str(raw?.headline, 200),
    wins: list(raw?.wins),
    focus: list(raw?.focus),
    tip: str(raw?.tip, 300),
  };
}
