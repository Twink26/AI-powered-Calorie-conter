import { useState } from 'react';
import {
  MUSCLE_GROUPS,
  cardioText,
  cardioTotals,
  distanceUnit,
  exerciseHistory,
  stalledExercises,
  weeklyCardio,
  weeklyMuscleSets,
  weeklyRate,
  weightTrend,
} from '../metrics';
import { addDays, exerciseNames, formatDate, num, round1, shortDate, sortByDateDesc, todayStr, uid } from '../store';
import { LineChart } from './Charts';
import Icon from './Icon';

const METRICS = {
  maxWeight: 'Heaviest',
  best1RM: 'Est. 1RM',
  volume: 'Volume',
};

function BodyWeight({ data, setData }) {
  const { unit, targetWeight } = data.settings;
  const [form, setForm] = useState({ date: todayStr(), weight: '' });
  const trend = weightTrend(data.bodyWeights);
  const rate = weeklyRate(trend);
  const last = trend[trend.length - 1];

  const submit = (e) => {
    e.preventDefault();
    if (!form.weight) return;
    setData((d) => ({
      ...d,
      // One weigh-in per day: replace any existing entry for that date.
      bodyWeights: [...d.bodyWeights.filter((b) => b.date !== form.date), { id: uid(), date: form.date, weight: num(form.weight) }],
    }));
    setForm({ ...form, weight: '' });
  };

  return (
    <section className="card">
      <h2>Body weight</h2>
      <form className="row wrap" onSubmit={submit}>
        <label>
          Date
          <input type="date" value={form.date} required onChange={(e) => setForm({ ...form, date: e.target.value })} />
        </label>
        <label className="grow">
          Weight ({unit})
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={form.weight}
            required
            onChange={(e) => setForm({ ...form, weight: e.target.value })}
          />
        </label>
        <button className="btn" type="submit">
          Log
        </button>
      </form>
      {last && (
        <div className="macro-strip">
          <span>
            Trend <strong>{round1(last.trend)} {unit}</strong>
          </span>
          <span>
            Rate <strong>{rate == null ? '—' : `${rate > 0 ? '+' : ''}${round1(rate)} ${unit}/wk`}</strong>
          </span>
          {targetWeight && (
            <span>
              To target <strong>{round1(num(targetWeight) - last.trend)} {unit}</strong>
            </span>
          )}
        </div>
      )}
      <p className="muted small">
        Daily weight jumps around with water and food. The trend line smooths that out, so watch the line, not single days.
        Weigh in every morning after the bathroom, before eating.
      </p>
      <LineChart
        title="Body weight over time"
        points={trend.slice(-60).map((b) => ({ label: shortDate(b.date), value: b.weight, trend: b.trend }))}
        unit={unit}
        valueLabel={`Weigh-in (${unit})`}
        trendLabel="Trend"
        goal={targetWeight}
        goalLabel="Target"
      />
      {trend.length > 0 && (
        <details>
          <summary className="muted small">Edit weigh-ins</summary>
          <ul className="list">
            {[...trend].reverse().map((b) => (
              <li key={b.date}>
                <span>{formatDate(b.date)}</span>
                <span className="row center">
                  {b.weight} {unit}
                  <button
                    className="icon-btn danger"
                    aria-label={`Delete weigh-in ${b.date}`}
                    onClick={() => setData((d) => ({ ...d, bodyWeights: d.bodyWeights.filter((x) => x.date !== b.date) }))}
                  >
                    <Icon name="x" size={18} />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function MuscleVolume({ data }) {
  const counts = weeklyMuscleSets(data.workouts, todayStr());
  const groups = MUSCLE_GROUPS.filter((g) => g !== 'Cardio').concat(counts.Other ? ['Other'] : []);
  const max = Math.max(20, ...Object.values(counts));
  return (
    <section className="card">
      <h2>Sets per muscle · last 7 days</h2>
      <p className="muted small">10–20 hard sets per muscle per week is the range most research supports for growth.</p>
      <ul className="hbars">
        {groups.map((g) => {
          const v = counts[g] || 0;
          const status = v === 0 ? 'none' : v < 10 ? 'low' : v <= 20 ? 'good' : 'high';
          return (
            <li key={g}>
              <span className="hbar-label">{g}</span>
              <span className="hbar-track">
                <span className="hbar-band" style={{ left: `${(10 / max) * 100}%`, width: `${(10 / max) * 100}%` }} />
                <span className="hbar-fill" style={{ width: `${(v / max) * 100}%` }} />
              </span>
              <span className="hbar-value">
                {v}
                {status !== 'none' && <Icon name={status === 'good' ? 'check' : status === 'low' ? 'down' : 'up'} size={14} className={`st-${status}`} />}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="muted small">Shaded band = the 10–20 set range. ✓ in range · ↓ below · ↑ above</p>
    </section>
  );
}

function Cardio({ data }) {
  const { unit } = data.settings;
  const today = todayStr();
  const week = cardioTotals(data.workouts, addDays(today, -6), today);
  const weeks = weeklyCardio(data.workouts, today, 8);
  const recent = sortByDateDesc(data.workouts)
    .flatMap((w) => w.exercises.filter((e) => e.cardio).map((e) => ({ ...e, date: w.date })))
    .slice(0, 5);
  if (!recent.length) return null;
  return (
    <section className="card" aria-label="Cardio">
      <h2>Cardio</h2>
      <div className="macro-grid">
        <div>
          <div className="stat-label">Last 7 days</div>
          <div className="stat-value">
            {Math.round(week.minutes)}
            <span className="stat-unit"> min</span>
          </div>
          <div className="stat-sub">
            {week.sessions} session{week.sessions === 1 ? '' : 's'} · 150+ min a week is the usual health target
          </div>
        </div>
        <div>
          <div className="stat-label">Distance · burned</div>
          <div className="stat-value">
            {week.distance}
            <span className="stat-unit"> {distanceUnit(unit)}</span>
          </div>
          <div className="stat-sub">{week.calories ? `${Math.round(week.calories)} kcal logged` : 'Add kcal from the machine to track burn'}</div>
        </div>
      </div>
      <LineChart
        title="Cardio minutes per week"
        points={weeks.map((w) => ({ label: shortDate(w.end), value: Math.round(w.minutes) }))}
        unit="min"
        valueLabel="Minutes"
        goal={150}
        goalLabel="150 min"
      />
      <ul className="list">
        {recent.map((e) => (
          <li key={e.id}>
            <div className="grow-text">
              <strong>{e.name}</strong>
              <div className="muted small">{shortDate(e.date)}</div>
            </div>
            <div className="right">{cardioText(e.cardio, unit)}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ExerciseProgress({ data }) {
  const names = exerciseNames(data.workouts);
  const recentName = sortByDateDesc(data.workouts).flatMap((w) => w.exercises).find((e) => !e.cardio)?.name;
  const [selected, setSelected] = useState('');
  const [metric, setMetric] = useState('best1RM');
  const name = names.includes(selected) ? selected : recentName || names[0] || '';
  const { unit } = data.settings;
  const hist = name ? exerciseHistory(data.workouts, name) : [];
  const first = hist[0];
  const last = hist[hist.length - 1];

  return (
    <section className="card">
      <h2>Strength progress</h2>
      {names.length === 0 ? (
        <p className="muted">Log workouts to see progress per exercise.</p>
      ) : (
        <>
          <div className="row wrap">
            <label className="grow wide">
              Exercise
              <select value={name} onChange={(e) => setSelected(e.target.value)}>
                {names.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <div className="segmented" role="group" aria-label="Metric">
              {Object.entries(METRICS).map(([k, label]) => (
                <button key={k} className={metric === k ? 'active' : ''} onClick={() => setMetric(k)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          {first && last && first !== last && (
            <p className="muted small">
              Since {shortDate(first.date)}: est. 1RM {round1(first.best1RM)} → <strong>{round1(last.best1RM)} {unit}</strong> (
              {last.best1RM >= first.best1RM ? '+' : ''}
              {first.best1RM ? Math.round(((last.best1RM - first.best1RM) / first.best1RM) * 100) : 0}%)
            </p>
          )}
          <LineChart
            title={`${name}: ${METRICS[metric]}`}
            points={hist.map((h) => ({ label: shortDate(h.date), value: Math.round(h[metric] * 10) / 10 }))}
            unit={unit}
            valueLabel={`${METRICS[metric]} (${unit})`}
          />
        </>
      )}
    </section>
  );
}

function PersonalRecords({ data }) {
  const { unit } = data.settings;
  const stalled = stalledExercises(data.workouts);
  const rows = exerciseNames(data.workouts)
    .map((name) => {
      const hist = exerciseHistory(data.workouts, name);
      const best = hist.reduce((a, b) => (b.maxWeight > a.maxWeight ? b : a), hist[0]);
      const best1RM = Math.max(...hist.map((h) => h.best1RM));
      return { name, best, best1RM, sessions: hist.length, lastDate: hist[hist.length - 1].date };
    })
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate));

  return (
    <section className="card">
      <h2>Personal records</h2>
      {rows.length === 0 ? (
        <p className="muted">Log workouts to see your PRs.</p>
      ) : (
        <>
          <ul className="list pr-list">
            {rows.map((r) => (
              <li key={r.name}>
                <div className="grow-text">
                  <strong>{r.name}</strong>{' '}
                  {stalled[r.name] && (
                    <span className="tag warn" title="No new best in the last 3 sessions">
                      <Icon name="alert" size={12} /> Stalled
                    </span>
                  )}
                  <div className="muted small">
                    {r.sessions} sessions · last {shortDate(r.lastDate)}
                  </div>
                </div>
                <div className="right">
                  <div>
                    <strong>
                      {r.best.maxWeight} {unit}
                    </strong>{' '}
                    × {num(r.best.bestSet?.reps)}
                  </div>
                  <div className="muted small">
                    1RM ≈ {round1(r.best1RM)} {unit}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {Object.keys(stalled).length > 0 && (
            <p className="muted small">
              Stalled = no new best in the last 3 sessions. Try a deload (−10% for a week), change the rep range, or check
              sleep and calories.
            </p>
          )}
        </>
      )}
    </section>
  );
}

export default function Progress({ data, setData }) {
  return (
    <div className="page">
      <h1>Progress</h1>
      <BodyWeight data={data} setData={setData} />
      <MuscleVolume data={data} />
      <Cardio data={data} />
      <ExerciseProgress data={data} />
      <PersonalRecords data={data} />
    </div>
  );
}
