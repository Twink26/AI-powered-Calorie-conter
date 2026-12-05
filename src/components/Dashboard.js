import { useState } from 'react';
import { getCoaching } from '../api';
import {
  adherence,
  dayNutrition,
  estimateTDEE,
  loggingStreak,
  proteinPerKg,
  suggestedCalories,
  weeklyRate,
  weeklySummary,
  weightTrend,
} from '../metrics';
import { WEEKDAYS, addDays, formatDate, getDaily, num, round1, setDaily, todayStr, uid } from '../store';
import { makeDemoData } from '../demoData';
import { backupOverdue, downloadBackup } from './backup';
import FoodScanner from './FoodScanner';
import { Meter } from './ui';

export const isEmpty = (data) => !data.workouts.length && !data.meals.length && !data.bodyWeights.length;

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function QuickWeight({ data, setData, onDone }) {
  const [value, setValue] = useState('');
  const save = (e) => {
    e.preventDefault();
    if (!num(value)) return;
    const date = todayStr();
    setData((d) => ({
      ...d,
      bodyWeights: [...d.bodyWeights.filter((b) => b.date !== date), { id: uid(), date, weight: num(value) }],
    }));
    onDone();
  };
  return (
    <form className="row quick-weight" onSubmit={save}>
      <input
        type="number"
        inputMode="decimal"
        step="any"
        min="0"
        autoFocus
        placeholder={`Today's weight (${data.settings.unit})`}
        aria-label="Today's body weight"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button className="btn" type="submit">
        Save
      </button>
    </form>
  );
}

function Coach({ data, setData }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const today = todayStr();
  const coach = data.coach;

  const run = async () => {
    setLoading(true);
    setError('');
    try {
      const result = await getCoaching(weeklySummary(data, today), data.settings.passcode);
      setData((d) => ({ ...d, coach: { date: today, result } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="card coach">
      <div className="row between">
        <h2>✨ AI weekly coach</h2>
        <button className="btn small" onClick={run} disabled={loading}>
          {loading ? (
            <>
              <span className="spinner" aria-hidden="true" /> Thinking…
            </>
          ) : coach ? (
            'Refresh'
          ) : (
            'Review my week'
          )}
        </button>
      </div>
      {error && <p className="notice error">{error}</p>}
      {!coach && !error && (
        <p className="muted small">Reads your last 7 days of training, food, weight, sleep and water, then tells you what's working and what to fix.</p>
      )}
      {coach?.result && (
        <div className="coach-body">
          <p className="coach-headline">{coach.result.headline}</p>
          {coach.result.wins.length > 0 && (
            <>
              <h3>What's working</h3>
              <ul>
                {coach.result.wins.map((s, i) => (
                  <li key={i}>✅ {s}</li>
                ))}
              </ul>
            </>
          )}
          {coach.result.focus.length > 0 && (
            <>
              <h3>Focus on</h3>
              <ul>
                {coach.result.focus.map((s, i) => (
                  <li key={i}>🎯 {s}</li>
                ))}
              </ul>
            </>
          )}
          {coach.result.tip && <p className="coach-tip">💡 {coach.result.tip}</p>}
          <p className="muted small">Reviewed {formatDate(coach.date)}</p>
        </div>
      )}
    </section>
  );
}

export default function Dashboard({ data, setData, onNavigate }) {
  const [scanning, setScanning] = useState(false);
  const [weighing, setWeighing] = useState(false);
  const { settings, plan, workouts, meals } = data;
  const today = todayStr();
  const unit = settings.unit;
  const n = dayNutrition(meals, today);
  const daily = getDaily(data, today);
  const todayPlan = plan[new Date().getDay()];
  const doneToday = workouts.filter((w) => w.date === today);

  const trend = weightTrend(data.bodyWeights);
  const latest = trend[trend.length - 1];
  const rate = weeklyRate(trend);
  const tdee = estimateTDEE(data, today);
  const suggested = tdee.ready ? suggestedCalories(tdee.tdee, settings) : null;
  const adh = adherence(data, today);
  const streak = loggingStreak(meals, today);

  // 7-day average protein per kg (logged days only)
  const proteinDays = Array.from({ length: 7 }, (_, i) => dayNutrition(meals, addDays(today, -i))).filter((x) => x.calories > 0);
  const avgProtein = proteinDays.length ? proteinDays.reduce((s, x) => s + x.protein, 0) / proteinDays.length : 0;
  const gPerKg = latest ? proteinPerKg(avgProtein, latest.trend, unit) : null;

  const rateText =
    rate == null
      ? 'Need 1 week of weigh-ins'
      : `${rate > 0 ? '+' : ''}${round1(rate)} ${unit}/week${
          settings.goalType === 'cut' ? (rate < 0 ? ' ✓ losing' : ' (goal: lose)') : settings.goalType === 'bulk' ? (rate > 0 ? ' ✓ gaining' : ' (goal: gain)') : ''
        }`;

  return (
    <div className="page">
      <div>
        <h1 className="no-margin">{greeting()} 💪</h1>
        <p className="muted">{formatDate(today, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      </div>

      {isEmpty(data) && (
        <div className="notice action row between wrap">
          <span>👋 New here? Load 4 weeks of sample data to see how everything works. Reset it anytime in Settings.</span>
          <button className="btn small" onClick={() => setData(makeDemoData())}>
            Load sample data
          </button>
        </div>
      )}
      {data.draft && (
        <button className="notice action" onClick={() => onNavigate('workouts')}>
          🏋️ You have a workout in progress. <strong>Resume →</strong>
        </button>
      )}
      {backupOverdue(data) && (
        <div className="notice warn row between wrap">
          <span>Your data lives only on this device. Back it up weekly.</span>
          <button className="btn small" onClick={() => downloadBackup(data, setData)}>
            Back up now
          </button>
        </div>
      )}

      <div className="quick-actions">
        <button onClick={() => setScanning(true)}>
          <span>📷</span>Snap food
        </button>
        <button onClick={() => onNavigate('workouts', { startFromPlan: true })} disabled={!todayPlan?.exercises?.length && !data.draft}>
          <span>🏋️</span>
          {data.draft ? 'Resume' : 'Start workout'}
        </button>
        <button onClick={() => setWeighing((v) => !v)}>
          <span>⚖️</span>Log weight
        </button>
        <button onClick={() => setDaily(setData, today, { water: num(daily.water) + 250 })}>
          <span>💧</span>+250 ml
        </button>
      </div>
      {weighing && <QuickWeight data={data} setData={setData} onDone={() => setWeighing(false)} />}

      <section className="card">
        <h2>Today</h2>
        <div className="today-grid">
          <div>
            <div className="row between small">
              <span>Calories</span>
              <span className="muted">
                {Math.round(n.calories).toLocaleString()} / {num(settings.calorieGoal).toLocaleString()}
              </span>
            </div>
            <Meter value={n.calories} goal={num(settings.calorieGoal)} over />
          </div>
          <div>
            <div className="row between small">
              <span>Protein</span>
              <span className="muted">
                {Math.round(n.protein)} / {num(settings.proteinGoal)} g
              </span>
            </div>
            <Meter value={n.protein} goal={num(settings.proteinGoal)} />
          </div>
          <div>
            <div className="row between small">
              <span>Water</span>
              <span className="muted">
                {(num(daily.water) / 1000).toFixed(2)} / {(num(settings.waterGoal) / 1000).toFixed(1)} L
              </span>
            </div>
            <Meter value={num(daily.water)} goal={num(settings.waterGoal)} />
          </div>
          <label className="sleep-input">
            😴 Sleep last night (hours)
            <input
              type="number"
              inputMode="decimal"
              min="0"
              max="24"
              step="0.5"
              placeholder="e.g. 7.5"
              value={daily.sleep ?? ''}
              onChange={(e) => setDaily(setData, today, { sleep: e.target.value })}
            />
          </label>
        </div>
      </section>

      <section className="card">
        <div className="row between">
          <h2>Today's plan · {WEEKDAYS[new Date().getDay()]}</h2>
          <button className="btn small ghost" onClick={() => onNavigate('plan')}>
            Edit
          </button>
        </div>
        <p className="plan-name">{todayPlan?.name || 'Not planned'}</p>
        {todayPlan?.exercises?.length ? (
          <ul className="chips">
            {todayPlan.exercises.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        ) : (
          <p className="muted">Rest and recover. 🧘</p>
        )}
        {doneToday.length > 0 && <p className="ok">✓ Done today: {doneToday.map((w) => w.name || 'Workout').join(', ')}</p>}
      </section>

      <h2 className="section-title">Insights</h2>
      <div className="insights">
        <div className="insight">
          <div className="stat-label">Weight trend</div>
          <div className="stat-value">
            {latest ? round1(latest.trend) : '—'}
            <span className="stat-unit"> {unit}</span>
          </div>
          <div className="stat-sub">{latest ? rateText : 'Log your weight to start'}</div>
        </div>

        <div className="insight">
          <div className="stat-label">Maintenance calories</div>
          {tdee.ready ? (
            <>
              <div className="stat-value">
                {tdee.tdee.toLocaleString()}
                <span className="stat-unit"> kcal</span>
              </div>
              <div className="stat-sub">
                For your goal ({settings.goalType}): <strong>{suggested.toLocaleString()} kcal</strong>
                {suggested !== num(settings.calorieGoal) && (
                  <button
                    className="link-btn"
                    onClick={() => setData((d) => ({ ...d, settings: { ...d.settings, calorieGoal: suggested } }))}
                  >
                    Use as goal
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="stat-value small-value">Learning…</div>
              <div className="stat-sub">
                Log food on {Math.max(0, tdee.needDays - tdee.loggedDays)} more days and weigh in regularly. I'll calculate what you
                really burn.
              </div>
            </>
          )}
        </div>

        <div className="insight">
          <div className="stat-label">Protein (7-day avg)</div>
          <div className="stat-value">
            {gPerKg ? round1(gPerKg) : '—'}
            <span className="stat-unit"> g/kg</span>
          </div>
          <div className="stat-sub">
            {gPerKg == null
              ? 'Log food and weight to see this'
              : gPerKg >= 1.6
                ? '✓ In the 1.6–2.2 g/kg muscle-building range'
                : `Below 1.6 g/kg. Aim for ~${Math.round(1.6 * (unit === 'lb' ? latest.trend / 2.2046 : latest.trend))} g/day`}
          </div>
        </div>

        <div className="insight">
          <div className="stat-label">Consistency (7 days)</div>
          <div className="stat-value">
            {adh.trained}/{adh.planned}
            <span className="stat-unit"> planned workouts</span>
          </div>
          <div className="stat-sub">
            🔥 {streak}-day food logging streak · protein goal hit {adh.proOk}/{adh.logged || 0} days
          </div>
        </div>
      </div>

      <Coach data={data} setData={setData} />

      {scanning && <FoodScanner data={data} setData={setData} date={today} onClose={() => setScanning(false)} />}
    </div>
  );
}
