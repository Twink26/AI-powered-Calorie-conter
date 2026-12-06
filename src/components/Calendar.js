import { useState } from 'react';
import { dayNutrition, workoutSetCount, workoutVolume } from '../metrics';
import { addDays, formatDate, getDaily, num, parseDate, round1, toDateStr, todayStr, weekdayOf } from '../store';
import Icon from './Icon';

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// First day anything was logged: days before it can't count as "missed".
export function trackingStart(data) {
  const dates = [...data.workouts, ...data.meals, ...data.bodyWeights].map((x) => x.date).filter(Boolean);
  return dates.length ? dates.reduce((a, b) => (a < b ? a : b)) : null;
}

// 'trained' | 'missed' (planned training day in the past, nothing logged) | 'planned' (future) | 'rest' | 'none'
export function dayStatus(data, date, today = todayStr(), start = trackingStart(data)) {
  if (data.workouts.some((w) => w.date === date)) return 'trained';
  const planned = Boolean(data.plan[weekdayOf(date)]?.exercises?.length);
  if (!planned) return 'rest';
  if (date > today) return 'planned';
  if (date === today) return 'none'; // today isn't over yet
  return start && date >= start ? 'missed' : 'none';
}

const STATUS_LABEL = { trained: 'Workout done', missed: 'Missed planned workout', planned: 'Planned', rest: 'Rest day', none: '' };

function monthDays(month) {
  // month: 'YYYY-MM-01'. Monday-first grid with leading blanks.
  const first = parseDate(month);
  const lead = (first.getDay() + 6) % 7;
  const days = [];
  for (let d = month; d.slice(0, 7) === month.slice(0, 7); d = addDays(d, 1)) days.push(d);
  return [...Array(lead).fill(null), ...days];
}

function DayDetail({ data, date, status, onLogWorkout }) {
  const { unit } = data.settings;
  const workouts = data.workouts.filter((w) => w.date === date);
  const n = dayNutrition(data.meals, date);
  const daily = getDaily(data, date);
  const weight = data.bodyWeights.find((b) => b.date === date);
  const plan = data.plan[weekdayOf(date)];
  const today = todayStr();

  return (
    <div className="day-detail">
      <div className="row between">
        <h3>{formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
        {STATUS_LABEL[status] && <span className={`tag cal-tag ${status}`}>{STATUS_LABEL[status]}</span>}
      </div>

      {workouts.length > 0 ? (
        workouts.map((w) => (
          <div className="detail-workout" key={w.id}>
            <div className="row between">
              <strong>{w.name || 'Workout'}</strong>
              <span className="muted small">
                {workoutSetCount(w)} sets · {Math.round(workoutVolume(w)).toLocaleString()} {unit}
                {w.durationMin ? ` · ${w.durationMin} min` : ''}
              </span>
            </div>
            <ul className="detail-ex">
              {w.exercises.map((ex) => (
                <li key={ex.id}>
                  <span>{ex.name}</span>
                  <span className="muted">{ex.sets.map((s) => `${num(s.weight)}×${num(s.reps)}`).join('  ')}</span>
                </li>
              ))}
            </ul>
          </div>
        ))
      ) : (
        <p className="muted small">
          {status === 'missed'
            ? `Planned: ${plan.name || 'workout'}. Nothing logged.`
            : status === 'planned'
              ? `Planned: ${plan.name || 'workout'} (${plan.exercises.join(', ')})`
              : status === 'rest'
                ? 'Rest day.'
                : 'No workout logged yet.'}
        </p>
      )}

      {date <= today && workouts.length === 0 && (
        <button className="btn small ghost" onClick={() => onLogWorkout(date)}>
          <Icon name="plus" size={14} /> Log a workout for this day
        </button>
      )}

      {date <= today && (
        <div className="detail-stats">
          <span>
            <Icon name="flame" size={14} /> {Math.round(n.calories).toLocaleString()} kcal
          </span>
          <span>
            <Icon name="zap" size={14} /> {Math.round(n.protein)} g protein
          </span>
          <span>
            <Icon name="droplet" size={14} /> {(num(daily.water) / 1000).toFixed(1)} L
          </span>
          {daily.sleep !== '' && daily.sleep != null && (
            <span>
              <Icon name="moon" size={14} /> {daily.sleep} h sleep
            </span>
          )}
          {weight && (
            <span>
              <Icon name="scale" size={14} /> {round1(num(weight.weight))} {unit}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export default function Calendar({ data, onLogWorkout }) {
  const today = todayStr();
  const [month, setMonth] = useState(`${today.slice(0, 7)}-01`);
  const [selected, setSelected] = useState(today);
  const start = trackingStart(data);

  const cells = monthDays(month);
  const statusOf = (d) => dayStatus(data, d, today, start);
  const inMonth = cells.filter(Boolean);
  const trained = inMonth.filter((d) => statusOf(d) === 'trained').length;
  const missed = inMonth.filter((d) => statusOf(d) === 'missed').length;

  const shiftMonth = (delta) => {
    const d = parseDate(month);
    d.setMonth(d.getMonth() + delta);
    setMonth(toDateStr(d));
  };
  const isCurrentMonth = month.slice(0, 7) === today.slice(0, 7);

  return (
    <section className="card calendar" aria-label="Training calendar">
      <div className="cal-head">
        <button className="icon-btn" aria-label="Previous month" onClick={() => shiftMonth(-1)}>
          <Icon name="left" />
        </button>
        <div className="cal-title">
          <strong>{parseDate(month).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</strong>
          <span className="muted small">
            {trained} workout{trained === 1 ? '' : 's'}
            {missed ? ` · ${missed} missed` : ''}
          </span>
        </div>
        <button className="icon-btn" aria-label="Next month" onClick={() => shiftMonth(1)}>
          <Icon name="right" />
        </button>
      </div>

      <div className="cal-grid">
        {DOW.map((d) => (
          <div className="cal-dow" key={d} aria-hidden="true">
            {d.slice(0, 1)}
          </div>
        ))}
        {cells.map((d, i) => {
          if (!d) return <div key={`b${i}`} />;
          const status = statusOf(d);
          const label = `${formatDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}${STATUS_LABEL[status] ? `: ${STATUS_LABEL[status]}` : ''}`;
          return (
            <button
              key={d}
              className={`cal-day ${status}${d === today ? ' is-today' : ''}${d === selected ? ' is-selected' : ''}`}
              aria-label={label}
              aria-pressed={d === selected}
              onClick={() => setSelected(d)}
            >
              <span className="cal-num">{Number(d.slice(8))}</span>
              <span className="cal-mark" aria-hidden="true" />
            </button>
          );
        })}
      </div>

      <div className="cal-legend" aria-hidden="true">
        <span>
          <i className="trained" /> Trained
        </span>
        <span>
          <i className="missed" /> Missed
        </span>
        <span>
          <i className="planned" /> Planned
        </span>
        {!isCurrentMonth && (
          <button
            className="link-btn"
            onClick={() => {
              setMonth(`${today.slice(0, 7)}-01`);
              setSelected(today);
            }}
          >
            Back to today
          </button>
        )}
      </div>

      {selected && <DayDetail data={data} date={selected} status={statusOf(selected)} onLogWorkout={onLogWorkout} />}
    </section>
  );
}
