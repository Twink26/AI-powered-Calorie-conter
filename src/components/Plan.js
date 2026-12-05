import { useState } from 'react';
import { COMMON_EXERCISES, WEEKDAYS, exerciseNames } from '../store';
import Icon from './Icon';

// Monday-first display order.
const ORDER = [1, 2, 3, 4, 5, 6, 0];

function DayCard({ dayIdx, day, isToday, onChange }) {
  const [newEx, setNewEx] = useState('');
  const add = (e) => {
    e.preventDefault();
    const name = newEx.trim();
    if (!name || day.exercises.includes(name)) return;
    onChange({ ...day, exercises: [...day.exercises, name] });
    setNewEx('');
  };
  return (
    <section className={`card day${isToday ? ' today' : ''}`}>
      <div className="page-head">
        <h2>{WEEKDAYS[dayIdx]}</h2>
        {isToday && <span className="badge">Today</span>}
      </div>
      <input
        className="plan-title"
        value={day.name}
        placeholder="e.g. Chest & Triceps, or Rest"
        aria-label={`${WEEKDAYS[dayIdx]} workout name`}
        onChange={(e) => onChange({ ...day, name: e.target.value })}
      />
      <ul className="plan-list">
        {day.exercises.map((ex, i) => (
          <li key={ex}>
            <span>{ex}</span>
            <button
              className="icon-btn danger"
              aria-label={`Remove ${ex}`}
              onClick={() => onChange({ ...day, exercises: day.exercises.filter((_, k) => k !== i) })}
            >
              <Icon name="x" size={18} />
            </button>
          </li>
        ))}
      </ul>
      <form className="row" onSubmit={add}>
        <input list="plan-exercise-names" placeholder="Add exercise" value={newEx} onChange={(e) => setNewEx(e.target.value)} />
        <button className="btn small" type="submit">
          Add
        </button>
      </form>
    </section>
  );
}

export default function Plan({ data, setData }) {
  const today = new Date().getDay();
  const allNames = [...new Set([...COMMON_EXERCISES, ...exerciseNames(data.workouts)])];
  const setDay = (idx, day) => setData((d) => ({ ...d, plan: { ...d.plan, [idx]: day } }));

  return (
    <div className="page">
      <h1>Weekly plan</h1>
      <p className="muted">
        Set which workout you do on each day. On the Workouts page, “Start from today's plan” fills in these exercises for you.
      </p>
      <datalist id="plan-exercise-names">
        {allNames.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <div className="grid-days">
        {ORDER.map((idx) => (
          <DayCard
            key={idx}
            dayIdx={idx}
            day={data.plan[idx] || { name: '', exercises: [] }}
            isToday={idx === today}
            onChange={(day) => setDay(idx, day)}
          />
        ))}
      </div>
    </div>
  );
}
