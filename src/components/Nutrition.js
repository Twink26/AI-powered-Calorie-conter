import { useState } from 'react';
import { dayNutrition } from '../metrics';
import { MEAL_TYPES, addDays, formatDate, getDaily, num, round1, setDaily, shortDate, todayStr, uid } from '../store';
import { BarChart } from './Charts';
import FoodScanner, { mealTypeForNow } from './FoodScanner';
import { Meter } from './ui';
import Icon from './Icon';

export function WaterCard({ data, setData, date }) {
  const goal = num(data.settings.waterGoal) || 3000;
  const water = num(getDaily(data, date).water);
  const add = (ml) => setDaily(setData, date, { water: Math.max(0, water + ml) });
  return (
    <section className="card">
      <div className="row between">
        <h2 className="h-icon">
          <Icon name="droplet" size={18} className="c-water" /> Water
        </h2>
        <span className="muted small">
          {(water / 1000).toFixed(2)} / {(goal / 1000).toFixed(1)} L
        </span>
      </div>
      <Meter value={water} goal={goal} />
      <div className="row wrap water-buttons">
        <button className="btn ghost" onClick={() => add(250)}>
          + Glass 250 ml
        </button>
        <button className="btn ghost" onClick={() => add(500)}>
          + Bottle 500 ml
        </button>
        <button className="btn ghost small" disabled={!water} onClick={() => add(-250)} aria-label="Remove 250 ml">
          − 250
        </button>
      </div>
    </section>
  );
}

export default function Nutrition({ data, setData }) {
  const [date, setDate] = useState(todayStr());
  const [scanning, setScanning] = useState(false);
  const [toast, setToast] = useState('');
  const [form, setForm] = useState({ name: '', type: mealTypeForNow(), calories: '', protein: '', carbs: '', fat: '' });
  const { settings, meals } = data;

  const dayMeals = meals.filter((m) => m.date === date);
  const totals = dayNutrition(meals, date);
  const calGoal = num(settings.calorieGoal);
  const proGoal = num(settings.proteinGoal);

  // Recent distinct foods for one-tap re-adding.
  const recentFoods = [];
  const seen = new Set();
  [...meals].reverse().forEach((m) => {
    const key = m.name.toLowerCase();
    if (!seen.has(key) && recentFoods.length < 10) {
      seen.add(key);
      recentFoods.push(m);
    }
  });

  const addMeal = (meal) =>
    setData((d) => ({
      ...d,
      meals: [
        ...d.meals,
        {
          id: uid(),
          date,
          name: meal.name,
          type: meal.type || mealTypeForNow(),
          calories: num(meal.calories),
          protein: num(meal.protein),
          carbs: num(meal.carbs),
          fat: num(meal.fat),
          source: meal.source || 'manual',
        },
      ],
    }));

  const submit = (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    addMeal({ ...form, name: form.name.trim() });
    setForm({ ...form, name: '', calories: '', protein: '', carbs: '', fat: '' });
  };

  const removeMeal = (id) => setData((d) => ({ ...d, meals: d.meals.filter((m) => m.id !== id) }));

  const closeScanner = (added) => {
    setScanning(false);
    if (added) {
      setToast(`Added ${added} item${added > 1 ? 's' : ''} to your log`);
      setTimeout(() => setToast(''), 2500);
    }
  };

  const last14 = Array.from({ length: 14 }, (_, i) => addDays(todayStr(), i - 13));
  const last7 = last14.slice(-7).map((d) => dayNutrition(meals, d)).filter((n) => n.calories > 0);
  const avg7 = last7.length ? last7.reduce((s, n) => s + n.calories, 0) / last7.length : 0;

  return (
    <div className="page">
      <div className="page-head">
        <h1>Nutrition</h1>
        <div className="row date-nav">
          <button className="icon-btn" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>
            <Icon name="left" />
          </button>
          <input type="date" aria-label="Date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          <button
            className="icon-btn"
            aria-label="Next day"
            disabled={date >= todayStr()}
            onClick={() => setDate(addDays(date, 1))}
          >
            <Icon name="right" />
          </button>
        </div>
      </div>

      <button className="scan-cta" onClick={() => setScanning(true)}>
        <span className="scan-cta-icon">
          <Icon name="camera" size={26} />
        </span>
        <span className="grow">
          <strong>Snap your food</strong>
          <span>AI counts the calories and protein</span>
        </span>
        <Icon name="sparkles" size={22} />
      </button>
      {toast && (
        <p className="notice ok">
          <Icon name="check" size={18} /> {toast}
        </p>
      )}

      <section className="card">
        <div className="macro-grid">
          <div>
            <div className="stat-label">Calories</div>
            <div className="stat-value">
              {Math.round(totals.calories).toLocaleString()}
              <span className="stat-unit"> / {calGoal.toLocaleString()}</span>
            </div>
            <Meter value={totals.calories} goal={calGoal} over />
            <div className="stat-sub">
              {totals.calories <= calGoal
                ? `${Math.round(calGoal - totals.calories).toLocaleString()} kcal left`
                : `${Math.round(totals.calories - calGoal).toLocaleString()} kcal over`}
            </div>
          </div>
          <div>
            <div className="stat-label">Protein</div>
            <div className="stat-value">
              {Math.round(totals.protein)}
              <span className="stat-unit"> / {proGoal} g</span>
            </div>
            <Meter value={totals.protein} goal={proGoal} />
            <div className="stat-sub">
              {totals.protein < proGoal ? `${Math.round(proGoal - totals.protein)} g to go` : 'Goal reached'}
            </div>
          </div>
        </div>
        <div className="macro-strip">
          <span>
            Carbs <strong>{Math.round(totals.carbs)} g</strong>
          </span>
          <span>
            Fat <strong>{Math.round(totals.fat)} g</strong>
          </span>
          <span>
            7-day avg <strong>{Math.round(avg7).toLocaleString()} kcal</strong>
          </span>
        </div>
      </section>

      <WaterCard data={data} setData={setData} date={date} />

      <section className="card">
        <h2>Food log · {formatDate(date, { weekday: 'long', day: 'numeric', month: 'short' })}</h2>
        {dayMeals.length === 0 ? (
          <p className="muted">Nothing logged for this day yet.</p>
        ) : (
          MEAL_TYPES.concat(['Other'])
            .map((type) => [type, dayMeals.filter((m) => (MEAL_TYPES.includes(m.type) ? m.type : 'Other') === type)])
            .filter(([, list]) => list.length)
            .map(([type, list]) => (
              <div className="meal-group" key={type}>
                <div className="meal-group-head">
                  <span>{type}</span>
                  <span className="muted small">{Math.round(list.reduce((s, m) => s + num(m.calories), 0))} kcal</span>
                </div>
                <ul className="list">
                  {list.map((m) => (
                    <li key={m.id}>
                      <div className="grow-text">
                        <div>
                          {m.name} {m.source === 'ai' && <span className="ai-tag">AI</span>}
                        </div>
                        <div className="muted small">
                          P {round1(num(m.protein))} g · C {round1(num(m.carbs))} g · F {round1(num(m.fat))} g
                        </div>
                      </div>
                      <div className="row center">
                        <strong className="nowrap">{num(m.calories)} kcal</strong>
                        <button className="icon-btn danger" aria-label={`Remove ${m.name}`} onClick={() => removeMeal(m.id)}>
                          <Icon name="x" size={18} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))
        )}
      </section>

      <section className="card">
        <h2>Add manually</h2>
        {recentFoods.length > 0 && (
          <div className="quick-add">
            <span className="muted small">Tap to re-add:</span>
            {recentFoods.map((m) => (
              <button
                key={m.id}
                className="chip-btn"
                onClick={() => addMeal({ ...m, type: mealTypeForNow(), source: 'manual' })}
                title={`${m.calories} kcal · ${m.protein} g protein`}
              >
                + {m.name}
              </button>
            ))}
          </div>
        )}
        <form className="manual-form" onSubmit={submit}>
          <label className="span-2">
            Food
            <input
              placeholder="e.g. Chicken & rice"
              value={form.name}
              required
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <label>
            Meal
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              {MEAL_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          {[
            ['calories', 'Calories (kcal)'],
            ['protein', 'Protein (g)'],
            ['carbs', 'Carbs (g)'],
            ['fat', 'Fat (g)'],
          ].map(([k, label]) => (
            <label key={k}>
              {label}
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={form[k]}
                onChange={(e) => setForm({ ...form, [k]: e.target.value })}
              />
            </label>
          ))}
          <button className="btn span-2" type="submit">
            Add
          </button>
        </form>
      </section>

      <section className="card">
        <h2>Calories · last 14 days</h2>
        <BarChart
          title="Calories per day"
          points={last14.map((d) => ({ label: shortDate(d), value: Math.round(dayNutrition(meals, d).calories) }))}
          unit="kcal"
          valueLabel="Calories (kcal)"
          goal={calGoal}
          goalLabel="Goal"
        />
      </section>
      <section className="card">
        <h2>Protein · last 14 days</h2>
        <BarChart
          title="Protein per day"
          points={last14.map((d) => ({ label: shortDate(d), value: Math.round(dayNutrition(meals, d).protein) }))}
          unit="g"
          valueLabel="Protein (g)"
          goal={proGoal}
          goalLabel="Goal"
        />
      </section>

      {scanning && <FoodScanner data={data} setData={setData} date={date} onClose={closeScanner} />}
    </div>
  );
}
