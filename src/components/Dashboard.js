import { useState } from 'react';
import { getCoaching } from '../api';
import { makeDemoData } from '../demoData';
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
import { backupOverdue, downloadBackup } from './backup';
import FoodScanner from './FoodScanner';
import Icon from './Icon';
import { Ring } from './ui';

export const isEmpty = (data) => !data.workouts.length && !data.meals.length && !data.bodyWeights.length;

// Ring colours: the first three slots of the validated categorical palette (light / dark).
const dark = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
export const RING_COLORS = dark
  ? { calories: '#e76624', protein: '#338ced', water: '#00a888' }
  : { calories: '#f47230', protein: '#257de0', water: '#00b894' };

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
    <form className="card row quick-weight" onSubmit={save}>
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
      const result = await getCoaching(weeklySummary(data, today));
      setData((d) => ({ ...d, coach: { date: today, result } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="card coach">
      <div className="coach-head">
        <span className="coach-badge">
          <Icon name="sparkles" size={18} />
        </span>
        <div className="grow">
          <h2>AI weekly coach</h2>
          <p className="muted small">{coach ? `Reviewed ${formatDate(coach.date)}` : 'Reviews your last 7 days'}</p>
        </div>
        <button className="btn small" onClick={run} disabled={loading}>
          {loading ? <span className="spinner" aria-hidden="true" /> : <Icon name={coach ? 'refresh' : 'sparkles'} size={16} />}
          {loading ? 'Thinking…' : coach ? 'Refresh' : 'Review'}
        </button>
      </div>
      {error && (
        <p className="notice error">
          <Icon name="alert" size={18} /> {error}
        </p>
      )}
      {!coach && !error && (
        <p className="muted small">Training, food, weight, sleep and water: what's working and what to fix next week.</p>
      )}
      {coach?.result && (
        <div className="coach-body">
          <p className="coach-headline">{coach.result.headline}</p>
          {coach.result.wins.length > 0 && (
            <ul className="coach-list good">
              {coach.result.wins.map((s, i) => (
                <li key={i}>
                  <Icon name="check" size={16} /> <span>{s}</span>
                </li>
              ))}
            </ul>
          )}
          {coach.result.focus.length > 0 && (
            <ul className="coach-list focus">
              {coach.result.focus.map((s, i) => (
                <li key={i}>
                  <Icon name="target" size={16} /> <span>{s}</span>
                </li>
              ))}
            </ul>
          )}
          {coach.result.tip && <p className="coach-tip">{coach.result.tip}</p>}
        </div>
      )}
    </section>
  );
}

function Insight({ icon, label, value, unit, children }) {
  return (
    <div className="insight">
      <div className="insight-head">
        <Icon name={icon} size={16} />
        <span>{label}</span>
      </div>
      <div className="stat-value">
        {value}
        {unit && <span className="stat-unit"> {unit}</span>}
      </div>
      <div className="stat-sub">{children}</div>
    </div>
  );
}

export default function Dashboard({ data, setData, onNavigate, sync }) {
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

  const proteinDays = Array.from({ length: 7 }, (_, i) => dayNutrition(meals, addDays(today, -i))).filter((x) => x.calories > 0);
  const avgProtein = proteinDays.length ? proteinDays.reduce((s, x) => s + x.protein, 0) / proteinDays.length : 0;
  const gPerKg = latest ? proteinPerKg(avgProtein, latest.trend, unit) : null;
  const onTrack =
    rate == null ? null : settings.goalType === 'cut' ? rate < 0 : settings.goalType === 'bulk' ? rate > 0 : Math.abs(rate) < 0.25;

  return (
    <div className="page">
      <div className="hello">
        <p className="muted">{formatDate(today, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1>{greeting()}</h1>
      </div>

      {isEmpty(data) && (
        <div className="notice action">
          <Icon name="sparkles" size={20} />
          <span className="grow">New here? Load 4 weeks of sample data to see everything in action.</span>
          <button className="btn small" onClick={() => setData(makeDemoData())}>
            Load sample
          </button>
        </div>
      )}
      {sync?.status === 'off' && (
        <button className="notice action" onClick={() => onNavigate('settings')}>
          <Icon name="phone" size={20} />
          <span className="grow">
            <strong>Use GymLog on your phone too.</strong> Connect this device to sync your data.
          </span>
          <Icon name="right" size={18} />
        </button>
      )}
      {data.draft && (
        <button className="notice action" onClick={() => onNavigate('workouts')}>
          <Icon name="dumbbell" size={20} />
          <span className="grow">
            <strong>Workout in progress.</strong> Tap to resume.
          </span>
          <Icon name="right" size={18} />
        </button>
      )}
      {sync?.status === 'off' && backupOverdue(data) && (
        <div className="notice warn">
          <Icon name="alert" size={20} />
          <span className="grow">This data only lives on this device. Back it up or turn on sync.</span>
          <button className="btn small ghost" onClick={() => downloadBackup(data, setData)}>
            Back up
          </button>
        </div>
      )}

      <section className="card today-card">
        <div className="rings">
          <Ring label="Calories" value={n.calories} goal={num(settings.calorieGoal)} unit="" color={RING_COLORS.calories} />
          <Ring label="Protein" value={n.protein} goal={num(settings.proteinGoal)} unit="g" color={RING_COLORS.protein} />
          <Ring label="Water" value={num(daily.water) / 1000} goal={num(settings.waterGoal) / 1000} unit="L" color={RING_COLORS.water} decimals={1} />
        </div>
        <div className="today-foot">
          <span className="muted small">
            {Math.max(0, Math.round(num(settings.calorieGoal) - n.calories)).toLocaleString()} kcal ·{' '}
            {Math.max(0, Math.round(num(settings.proteinGoal) - n.protein))} g protein left
          </span>
          <label className="sleep-chip">
            <Icon name="moon" size={16} />
            <input
              type="number"
              inputMode="decimal"
              min="0"
              max="24"
              step="0.5"
              placeholder="Sleep"
              aria-label="Hours slept last night"
              value={daily.sleep ?? ''}
              onChange={(e) => setDaily(setData, today, { sleep: e.target.value })}
            />
            <span>h</span>
          </label>
        </div>
      </section>

      <div className="quick-actions">
        <button onClick={() => setScanning(true)}>
          <span className="qa-icon c1">
            <Icon name="camera" size={22} />
          </span>
          Snap food
        </button>
        <button onClick={() => onNavigate('workouts', { startFromPlan: true })} disabled={!todayPlan?.exercises?.length && !data.draft}>
          <span className="qa-icon c2">
            <Icon name="play" size={22} />
          </span>
          {data.draft ? 'Resume' : 'Workout'}
        </button>
        <button onClick={() => setWeighing((v) => !v)}>
          <span className="qa-icon c3">
            <Icon name="scale" size={22} />
          </span>
          Weigh in
        </button>
        <button onClick={() => setDaily(setData, today, { water: num(daily.water) + 250 })}>
          <span className="qa-icon c4">
            <Icon name="droplet" size={22} />
          </span>
          +250 ml
        </button>
      </div>
      {weighing && <QuickWeight data={data} setData={setData} onDone={() => setWeighing(false)} />}

      <section className="card plan-card">
        <div className="row between">
          <div>
            <div className="eyebrow">Today · {WEEKDAYS[new Date().getDay()]}</div>
            <p className="plan-name">{todayPlan?.name || 'Not planned'}</p>
          </div>
          {doneToday.length ? (
            <span className="tag good">
              <Icon name="check" size={14} /> Done
            </span>
          ) : todayPlan?.exercises?.length ? (
            <button className="btn" onClick={() => onNavigate('workouts', { startFromPlan: true })}>
              <Icon name="play" size={16} /> Start
            </button>
          ) : null}
        </div>
        {todayPlan?.exercises?.length ? (
          <ul className="chips">
            {todayPlan.exercises.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        ) : (
          <p className="muted small">Rest day. Recovery is where you grow.</p>
        )}
      </section>

      <h2 className="section-title">Insights</h2>
      <div className="insights">
        <Insight icon={rate != null && rate > 0 ? 'trendUp' : 'trendDown'} label="Weight trend" value={latest ? round1(latest.trend) : '—'} unit={unit}>
          {!latest ? (
            'Log your weight to start'
          ) : rate == null ? (
            'Needs a week of weigh-ins'
          ) : (
            <>
              {rate > 0 ? '+' : ''}
              {round1(rate)} {unit}/week {onTrack ? <span className="good-text">· on track</span> : ''}
            </>
          )}
        </Insight>

        <Insight icon="flame" label="Maintenance" value={tdee.ready ? tdee.tdee.toLocaleString() : '—'} unit={tdee.ready ? 'kcal' : ''}>
          {tdee.ready ? (
            <>
              Goal: <strong>{suggested.toLocaleString()}</strong>
              {suggested !== num(settings.calorieGoal) && (
                <button className="link-btn" onClick={() => setData((d) => ({ ...d, settings: { ...d.settings, calorieGoal: suggested } }))}>
                  Apply
                </button>
              )}
            </>
          ) : (
            `Learning: ${Math.max(0, tdee.needDays - tdee.loggedDays)} more days of logging`
          )}
        </Insight>

        <Insight icon="zap" label="Protein / kg" value={gPerKg ? round1(gPerKg) : '—'} unit="g">
          {gPerKg == null ? 'Log food and weight' : gPerKg >= 1.6 ? <span className="good-text">In the 1.6–2.2 range</span> : 'Below 1.6 g/kg target'}
        </Insight>

        <Insight icon="target" label="This week" value={`${adh.trained}/${adh.planned}`} unit="workouts">
          <Icon name="flame" size={13} /> {streak}-day logging streak
        </Insight>
      </div>

      <Coach data={data} setData={setData} />

      {scanning && <FoodScanner data={data} setData={setData} date={today} onClose={() => setScanning(false)} />}
    </div>
  );
}
