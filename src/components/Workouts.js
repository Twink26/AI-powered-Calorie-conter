import { useEffect, useMemo, useState } from 'react';
import { MUSCLES, exercisesFor, isCardio, nameKey } from '../exercises';
import {
  cardioText,
  distanceUnit,
  estimate1RM,
  exerciseHistory,
  lastCardio,
  muscleLastTrained,
  musclesOf,
  suggestNext,
  workoutSummaryText,
} from '../metrics';
import { daysBetween, formatDate, num, round1, sortByDateDesc, todayStr, uid } from '../store';
import { RestTimer } from './ui';
import Icon from './Icon';

const emptySet = () => ({ weight: '', reps: '', target: '', done: false });

// Builds an exercise pre-filled from the last session + progressive-overload suggestion.
function buildExercise(name, muscles, workouts, settings, date) {
  if (isCardio(muscles)) {
    // Cardio: one entry of time / distance / calories, with last session as the hint.
    return { id: uid(), name, muscles, sets: [], cardio: { minutes: '', distance: '', calories: '' }, last: lastCardio(workouts, name, date) };
  }
  const s = suggestNext(workouts, name, settings, date);
  const count = s?.sets || 3;
  return {
    id: uid(),
    name,
    muscles,
    suggestion: s,
    sets: Array.from({ length: count }, () =>
      s ? { weight: String(s.weight), reps: '', target: String(s.reps), done: false } : emptySet()
    ),
  };
}

export function newWorkout(date) {
  return {
    id: uid(),
    date,
    name: '',
    muscles: [],
    stage: 'muscles', // pick target muscles first, then log
    notes: '',
    durationMin: '',
    startedAt: Date.now(),
    isNew: true,
    exercises: [],
  };
}

const workoutTitle = (w) => w.name || (w.muscles?.length ? w.muscles.join(' + ') : 'Workout');

function lastTrainedText(date, today) {
  if (!date) return 'Not trained yet';
  const d = daysBetween(date, today);
  return d === 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days ago`;
}

function bestEver1RM(workouts, name, excludeId) {
  let best = 0;
  workouts.forEach((w) => {
    if (w.id === excludeId) return;
    w.exercises.forEach((e) => {
      if (e.name === name) e.sets.forEach((s) => (best = Math.max(best, estimate1RM(s.weight, s.reps))));
    });
  });
  return best;
}

function Stepper({ value, onChange, step, label, inputMode = 'decimal', placeholder }) {
  const bump = (d) => onChange(String(Math.max(0, round1(num(value || placeholder) + d))));
  return (
    <div className="stepper">
      <button type="button" aria-label={`Decrease ${label}`} onClick={() => bump(-step)}>
        −
      </button>
      <input
        type="number"
        inputMode={inputMode}
        min="0"
        step="any"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <button type="button" aria-label={`Increase ${label}`} onClick={() => bump(step)}>
        +
      </button>
    </div>
  );
}

// ---------------- Step 1: target muscles ----------------
function MuscleChooser({ data, selected, onToggle, onContinue, onCancel, date }) {
  const today = todayStr();
  const last = muscleLastTrained(data.workouts, today);
  const toggle = onToggle;
  return (
    <div className="card muscle-step">
      <h2>What are you training{date === today ? ' today' : ` on ${formatDate(date)}`}?</h2>
      <p className="muted small">Pick one or more muscles. You'll get exercises for just those.</p>
      <div className="muscle-grid">
        {MUSCLES.map((m) => (
          <button
            key={m}
            type="button"
            className={`muscle-chip${selected.includes(m) ? ' on' : ''}`}
            aria-pressed={selected.includes(m)}
            onClick={() => toggle(m)}
          >
            <span className="muscle-name">{m}</span>
            <span className="muscle-last">{lastTrainedText(last[m], today)}</span>
          </button>
        ))}
      </div>
      <div className="sticky-actions">
        <button type="button" className="btn ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn grow" disabled={!selected.length} onClick={onContinue}>
          {selected.length ? `Continue with ${selected.join(' + ')}` : 'Pick a muscle'}
        </button>
      </div>
    </div>
  );
}

// ---------------- Exercise picker (bottom sheet) ----------------
function ExercisePicker({ data, setData, targets, already, onAdd, onClose }) {
  const [filter, setFilter] = useState(targets.length ? targets : []);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState([]); // [{ name, muscles }]
  const { unit } = data.settings;
  const today = todayStr();
  const q = query.trim().toLowerCase();
  const matchesFilter = (muscles) => !filter.length || muscles.some((m) => filter.includes(m));
  const matchesQuery = (name) => !q || name.toLowerCase().includes(q);
  const isAlready = (name) => already.some((n) => nameKey(n) === nameKey(name));

  // Exercises the user has logged before, newest first, with their last sets.
  const history = useMemo(() => {
    const seen = new Map();
    sortByDateDesc(data.workouts).forEach((w) =>
      w.exercises.forEach((ex) => {
        const k = nameKey(ex.name);
        if (!seen.has(k)) seen.set(k, { name: ex.name, muscles: musclesOf(ex.name, ex.muscles), date: w.date, sets: ex.sets, cardio: ex.cardio });
      })
    );
    return [...seen.values()];
  }, [data.workouts]);

  const done = history.filter((h) => matchesFilter(h.muscles) && matchesQuery(h.name));
  const doneKeys = new Set(history.map((h) => nameKey(h.name)));
  const library = exercisesFor(filter, data.customExercises).filter((e) => !doneKeys.has(nameKey(e.name)) && matchesQuery(e.name));

  // Group library results by the first filtered muscle they work.
  const groups = (filter.length ? filter : MUSCLES)
    .map((m) => [m, library.filter((e) => (filter.length ? e.muscles.find((x) => filter.includes(x)) : e.muscles[0]) === m)])
    .filter(([, list]) => list.length);

  const isPicked = (name) => picked.some((p) => nameKey(p.name) === nameKey(name));
  const toggle = (name, muscles) =>
    setPicked((list) => (isPicked(name) ? list.filter((p) => nameKey(p.name) !== nameKey(name)) : [...list, { name, muscles }]));

  const exactExists = [...history, ...exercisesFor([], data.customExercises)].some((e) => nameKey(e.name) === nameKey(query));
  const addCustom = () => {
    const name = query.trim().replace(/\s+/g, ' ');
    const muscles = filter.length ? filter : targets.length ? targets : ['Full body'];
    setData((d) => ({ ...d, customExercises: [...(d.customExercises || []), { id: uid(), name, muscles }] }));
    setPicked((list) => [...list, { name, muscles }]);
    setQuery('');
  };

  const renderRow = ({ name, muscles, meta }) => {
    const added = isAlready(name);
    const on = isPicked(name);
    return (
      <li key={name}>
        <button type="button" className={`pick-row${on ? ' on' : ''}`} disabled={added} onClick={() => toggle(name, muscles)} aria-pressed={on}>
          <span className="pick-check">{(on || added) && <Icon name="check" size={14} strokeWidth={3} />}</span>
          <span className="grow-text">
            <span className="pick-name">{name}</span>
            <span className="pick-meta">{added ? 'Already in this workout' : meta}</span>
          </span>
        </button>
      </li>
    );
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet picker" role="dialog" aria-modal="true" aria-label="Add exercises" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>Add exercises</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>

        <input
          type="search"
          placeholder="Search exercises"
          aria-label="Search exercises"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="filter-chips">
          {targets.map((m) => (
            <button
              key={m}
              type="button"
              className={`chip-btn${filter.includes(m) ? ' on' : ''}`}
              onClick={() => setFilter((f) => (f.includes(m) ? f.filter((x) => x !== m) : [...f, m]))}
            >
              {m}
            </button>
          ))}
          <button type="button" className={`chip-btn${!filter.length ? ' on' : ''}`} onClick={() => setFilter(filter.length ? [] : targets)}>
            All muscles
          </button>
        </div>

        <div className="pick-scroll">
          {done.length > 0 && (
            <>
              <div className="pick-section">You've done these</div>
              <ul className="pick-list">
                {done.map((h) => {
                  const top = h.sets.reduce((a, s) => (num(s.weight) > num(a.weight) ? s : a), h.sets[0] || {});
                  return (
                    renderRow({
                      name: h.name,
                      muscles: h.muscles,
                      meta: `${h.muscles.join(', ')} · last ${
                        h.cardio ? cardioText(h.cardio, unit) || 'logged' : `${num(top.weight)} ${unit} × ${num(top.reps)}`
                      }, ${lastTrainedText(h.date, today).toLowerCase()}`,
                    })
                  );
                })}
              </ul>
            </>
          )}
          {groups.map(([m, list]) => (
            <div key={m}>
              <div className="pick-section">{done.length || groups.length > 1 ? `More ${m.toLowerCase()} exercises` : `${m} exercises`}</div>
              <ul className="pick-list">
                {list.map((e) => (
                  renderRow({ name: e.name, muscles: e.muscles, meta: `${e.equipment}${e.muscles.length > 1 ? ` · ${e.muscles.join(', ')}` : ''}` })
                ))}
              </ul>
            </div>
          ))}
          {query.trim() && !exactExists && (
            <button type="button" className="btn ghost add-custom" onClick={addCustom}>
              <Icon name="plus" size={16} /> Add “{query.trim()}” as a new {(filter.length ? filter : targets).join(' / ').toLowerCase() || 'custom'} exercise
            </button>
          )}
          {!done.length && !groups.length && !query.trim() && <p className="muted small">Pick a muscle above to see exercises.</p>}
        </div>

        <button type="button" className="btn big" disabled={!picked.length} onClick={() => onAdd(picked)}>
          {picked.length ? `Add ${picked.length} exercise${picked.length > 1 ? 's' : ''}` : 'Select exercises'}
        </button>
      </div>
    </div>
  );
}

// ---------------- Cardio entry: time / distance / calories ----------------
function CardioCard({ ex, unit, onChange, onMove, onRemove }) {
  const c = ex.cardio;
  const last = ex.last;
  const dist = distanceUnit(unit);
  return (
    <div className="card exercise cardio">
      <div className="exercise-head">
        <h3 className="exercise-title">{ex.name}</h3>
        <div className="exercise-actions">
          <button type="button" className="icon-btn" aria-label="Move up" onClick={() => onMove(-1)}>
            <Icon name="up" size={18} />
          </button>
          <button type="button" className="icon-btn" aria-label="Move down" onClick={() => onMove(1)}>
            <Icon name="down" size={18} />
          </button>
          <button type="button" className="icon-btn danger" aria-label={`Remove ${ex.name}`} onClick={onRemove}>
            <Icon name="x" size={18} />
          </button>
        </div>
      </div>
      <div className="exercise-meta">
        <span className="tag">Cardio</span>
      </div>
      {last && (
        <div className="suggestion">
          <Icon name="target" size={16} />
          <span>
            Last time: {cardioText(last, unit)} <span className="muted">{formatDate(last.date)}</span>
          </span>
        </div>
      )}
      <div className="cardio-grid">
        <div className="cardio-field">
          <span className="field-label">Time (min)</span>
          <Stepper label={`${ex.name} minutes`} value={c.minutes} placeholder={last?.minutes ? String(last.minutes) : ''} step={5} inputMode="numeric" onChange={(v) => onChange({ minutes: v })} />
        </div>
        <div className="cardio-field">
          <span className="field-label">Distance ({dist})</span>
          <Stepper label={`${ex.name} distance`} value={c.distance} placeholder={last?.distance ? String(last.distance) : ''} step={0.5} onChange={(v) => onChange({ distance: v })} />
        </div>
        <div className="cardio-field">
          <span className="field-label">Calories (optional)</span>
          <Stepper label={`${ex.name} calories`} value={c.calories} placeholder={last?.calories ? String(last.calories) : ''} step={10} inputMode="numeric" onChange={(v) => onChange({ calories: v })} />
        </div>
      </div>
      {num(c.minutes) > 0 && num(c.distance) > 0 && (
        <div className="muted small">
          Pace {paceText(num(c.minutes), num(c.distance))} per {dist} · {round1((num(c.distance) / num(c.minutes)) * 60)} {dist}/h
        </div>
      )}
    </div>
  );
}

function paceText(minutes, distance) {
  const p = minutes / distance;
  const m = Math.floor(p);
  const s = Math.round((p - m) * 60);
  return s === 60 ? `${m + 1}:00` : `${m}:${String(s).padStart(2, '0')}`;
}

// ---------------- Step 2: log sets ----------------
function WorkoutEditor({ data, setData, onDone }) {
  const w = data.draft;
  const { unit, restSeconds } = data.settings;
  const [restEndsAt, setRestEndsAt] = useState(null);
  const [picking, setPicking] = useState(w.stage !== 'muscles' && !w.exercises.length);
  const weightStep = unit === 'lb' ? 5 : 2.5;

  // Every change goes straight to the saved draft, so nothing is lost if the phone locks or the tab reloads.
  const setW = (fn) => setData((d) => ({ ...d, draft: typeof fn === 'function' ? fn(d.draft) : fn }));
  const update = (patch) => setW((cur) => ({ ...cur, ...patch }));
  const updateEx = (id, fn) => setW((cur) => ({ ...cur, exercises: cur.exercises.map((e) => (e.id === id ? fn(e) : e)) }));
  const updateSet = (exId, i, patch) =>
    updateEx(exId, (x) => ({ ...x, sets: x.sets.map((s, k) => (k === i ? { ...s, ...patch } : s)) }));
  const moveEx = (idx, dir) =>
    setW((cur) => {
      const list = [...cur.exercises];
      const j = idx + dir;
      if (j < 0 || j >= list.length) return cur;
      [list[idx], list[j]] = [list[j], list[idx]];
      return { ...cur, exercises: list };
    });

  const discard = () => {
    if (window.confirm('Discard this workout? Anything you entered will be lost.')) {
      setData((d) => ({ ...d, draft: null }));
      onDone();
    }
  };

  if (w.stage === 'muscles') {
    return (
      <MuscleChooser
        data={data}
        date={w.date}
        selected={w.muscles || []}
        // Functional update: quick successive taps each toggle against the latest state.
        onToggle={(m) =>
          setW((cur) => {
            const ms = cur.muscles || [];
            return { ...cur, muscles: ms.includes(m) ? ms.filter((x) => x !== m) : [...ms, m] };
          })
        }
        onContinue={() => {
          update({ stage: 'log' });
          setPicking(true);
        }}
        onCancel={() => {
          setData((d) => ({ ...d, draft: null }));
          onDone();
        }}
      />
    );
  }

  const addExercises = (list) => {
    setW((cur) => ({
      ...cur,
      exercises: [...cur.exercises, ...list.map((p) => buildExercise(p.name, p.muscles, data.workouts, data.settings, cur.date))],
    }));
    setPicking(false);
  };

  const toggleDone = (ex, i) => {
    const s = ex.sets[i];
    const done = !s.done;
    updateSet(ex.id, i, { done, reps: done && s.reps === '' ? s.target : s.reps });
    if (done) setRestEndsAt(Date.now() + (num(restSeconds) || 90) * 1000);
  };

  const finish = (e) => {
    e.preventDefault();
    const minutes =
      w.durationMin !== ''
        ? num(w.durationMin)
        : w.isNew && w.date === todayStr()
          ? Math.min(300, Math.round((Date.now() - w.startedAt) / 60000))
          : '';
    const exercises = w.exercises
      .filter((ex) => ex.name.trim())
      .map((ex) => {
        const base = { id: ex.id, name: ex.name.trim(), muscles: musclesOf(ex.name, ex.muscles) };
        if (ex.cardio) {
          const c = { minutes: num(ex.cardio.minutes), distance: num(ex.cardio.distance), calories: num(ex.cardio.calories) };
          return c.minutes > 0 || c.distance > 0 ? { ...base, sets: [], cardio: c } : null;
        }
        const sets = ex.sets.filter((s) => num(s.reps) > 0).map((s) => ({ weight: num(s.weight), reps: num(s.reps) }));
        return sets.length ? { ...base, sets } : null;
      })
      .filter(Boolean);
    if (!exercises.length) {
      window.alert('Log at least one set with reps (or cardio time / distance) before saving.');
      return;
    }
    const cleaned = {
      id: w.id,
      date: w.date,
      name: w.name.trim(),
      muscles: w.muscles?.length ? w.muscles : [...new Set(exercises.map((ex) => ex.muscles[0]))],
      notes: w.notes,
      durationMin: minutes,
      exercises,
    };
    setData((d) => {
      const exists = d.workouts.some((x) => x.id === cleaned.id);
      return {
        ...d,
        draft: null,
        workouts: exists ? d.workouts.map((x) => (x.id === cleaned.id ? cleaned : x)) : [...d.workouts, cleaned],
      };
    });
    onDone();
  };

  const doneSets = w.exercises.reduce((n, ex) => n + ex.sets.filter((s) => s.done).length, 0);
  const totalSets = w.exercises.reduce((n, ex) => n + ex.sets.length, 0);

  return (
    <form className="editor" onSubmit={finish}>
      <div className="card editor-head">
        <div className="target-row">
          {(w.muscles || []).map((m) => (
            <span className="tag accent" key={m}>
              {m}
            </span>
          ))}
          <button type="button" className="link-btn" onClick={() => update({ stage: 'muscles' })}>
            {w.muscles?.length ? 'Change' : 'Pick muscles'}
          </button>
        </div>
        <div className="row wrap">
          <label className="grow">
            Name (optional)
            <input placeholder={w.muscles?.length ? w.muscles.join(' + ') : 'e.g. Leg day'} value={w.name} onChange={(e) => update({ name: e.target.value })} />
          </label>
          <label>
            Date
            <input type="date" value={w.date} required onChange={(e) => update({ date: e.target.value })} />
          </label>
        </div>
        {totalSets > 0 && (
          <div className="muted small">
            {doneSets}/{totalSets} sets done · tick each set to start the rest timer
          </div>
        )}
      </div>

      {w.exercises.map((ex, idx) => {
        if (ex.cardio) {
          return (
            <CardioCard
              key={ex.id}
              ex={ex}
              unit={unit}
              onChange={(patch) => updateEx(ex.id, (x) => ({ ...x, cardio: { ...x.cardio, ...patch } }))}
              onMove={(dir) => moveEx(idx, dir)}
              onRemove={() => setW((cur) => ({ ...cur, exercises: cur.exercises.filter((e) => e.id !== ex.id) }))}
            />
          );
        }
        const prevBest = bestEver1RM(data.workouts, ex.name, w.id);
        const thisBest = Math.max(0, ...ex.sets.map((s) => estimate1RM(s.weight, s.reps)));
        const isPR = prevBest > 0 && thisBest > prevBest;
        const sug = ex.suggestion;
        return (
          <div className="card exercise" key={ex.id}>
            <div className="exercise-head">
              <h3 className="exercise-title">{ex.name}</h3>
              <div className="exercise-actions">
                <button type="button" className="icon-btn" aria-label="Move up" onClick={() => moveEx(idx, -1)}>
                  <Icon name="up" size={18} />
                </button>
                <button type="button" className="icon-btn" aria-label="Move down" onClick={() => moveEx(idx, 1)}>
                  <Icon name="down" size={18} />
                </button>
                <button
                  type="button"
                  className="icon-btn danger"
                  aria-label={`Remove ${ex.name}`}
                  onClick={() => setW((cur) => ({ ...cur, exercises: cur.exercises.filter((e) => e.id !== ex.id) }))}
                >
                  <Icon name="x" size={18} />
                </button>
              </div>
            </div>
            <div className="exercise-meta">
              {musclesOf(ex.name, ex.muscles).map((m) => (
                <span className="tag" key={m}>
                  {m}
                </span>
              ))}
              {isPR && (
                <span className="badge">
                  <Icon name="trophy" size={12} /> New PR
                </span>
              )}
            </div>
            {sug && (
              <div className={`suggestion${sug.increase ? ' up' : ''}`}>
                <Icon name={sug.increase ? 'trendUp' : 'target'} size={16} />
                <span>
                  {sug.note} <span className="muted">Last: {formatDate(sug.lastDate)}</span>
                </span>
              </div>
            )}

            <div className="set-grid set-grid-head" aria-hidden="true">
              <span>Set</span>
              <span>Weight ({unit})</span>
              <span>Reps</span>
              <span>Done</span>
            </div>
            {ex.sets.map((s, i) => (
              <div className={`set-grid${s.done ? ' is-done' : ''}`} key={i}>
                <button
                  type="button"
                  className="set-num"
                  aria-label={`Remove set ${i + 1}`}
                  title="Remove set"
                  onClick={() => updateEx(ex.id, (x) => ({ ...x, sets: x.sets.filter((_, k) => k !== i) }))}
                >
                  {i + 1}
                </button>
                <Stepper label={`${ex.name} set ${i + 1} weight`} value={s.weight} step={weightStep} onChange={(v) => updateSet(ex.id, i, { weight: v })} />
                <Stepper
                  label={`${ex.name} set ${i + 1} reps`}
                  value={s.reps}
                  placeholder={s.target}
                  step={1}
                  inputMode="numeric"
                  onChange={(v) => updateSet(ex.id, i, { reps: v })}
                />
                <button
                  type="button"
                  className={`check${s.done ? ' on' : ''}`}
                  aria-label={`Mark ${ex.name} set ${i + 1} done`}
                  aria-pressed={s.done}
                  onClick={() => toggleDone(ex, i)}
                >
                  <Icon name="check" size={20} strokeWidth={3} />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="btn small ghost"
              onClick={() =>
                updateEx(ex.id, (x) => {
                  const last = x.sets[x.sets.length - 1];
                  return { ...x, sets: [...x.sets, last ? { ...last, reps: '', done: false } : emptySet()] };
                })
              }
            >
              + Add set
            </button>
          </div>
        );
      })}

      <button type="button" className={`btn ${w.exercises.length ? 'ghost' : 'big'}`} onClick={() => setPicking(true)}>
        <Icon name="plus" size={18} /> Add exercise
      </button>

      <div className="card">
        <div className="row wrap">
          <label className="grow">
            Notes
            <textarea rows={2} placeholder="How did it feel?" value={w.notes} onChange={(e) => update({ notes: e.target.value })} />
          </label>
          <label>
            Duration (min)
            <input
              type="number"
              inputMode="numeric"
              min="0"
              placeholder={w.isNew ? 'auto' : ''}
              value={w.durationMin}
              onChange={(e) => update({ durationMin: e.target.value })}
            />
          </label>
        </div>
      </div>

      <div className="sticky-actions">
        <button type="button" className="btn ghost" onClick={discard}>
          Discard
        </button>
        <button type="submit" className="btn grow">
          <Icon name="check" size={18} /> Finish & save
        </button>
      </div>

      {restEndsAt && <RestTimer endsAt={restEndsAt} onChange={setRestEndsAt} />}
      {picking && (
        <ExercisePicker
          data={data}
          setData={setData}
          targets={w.muscles || []}
          already={w.exercises.map((e) => e.name)}
          onAdd={addExercises}
          onClose={() => setPicking(false)}
        />
      )}
    </form>
  );
}

export default function Workouts({ data, setData, navState, clearNavState }) {
  const { unit } = data.settings;
  const editing = Boolean(data.draft);

  const start = (date = todayStr()) => setData((d) => (d.draft ? d : { ...d, draft: newWorkout(date) }));

  useEffect(() => {
    if (navState?.startWorkout) {
      // navState.date: logging a workout for a past day picked on the Home calendar.
      start(navState.date || todayStr());
      clearNavState();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navState]);

  if (editing) {
    const d = data.draft;
    return (
      <div className="page">
        <h1>{d.stage === 'muscles' ? 'New workout' : d.isNew ? 'Workout in progress' : 'Edit workout'}</h1>
        <WorkoutEditor data={data} setData={setData} onDone={() => window.scrollTo(0, 0)} />
      </div>
    );
  }

  const list = sortByDateDesc(data.workouts);

  const editExisting = (w) =>
    setData((d) => ({
      ...d,
      draft: {
        ...w,
        muscles: w.muscles || [],
        stage: 'log',
        isNew: false,
        durationMin: w.durationMin ?? '',
        exercises: w.exercises.map((e) => ({
          ...e,
          sets: e.sets.map((s) => ({ weight: String(s.weight), reps: String(s.reps), target: '', done: true })),
          ...(e.cardio && {
            cardio: { minutes: String(e.cardio.minutes || ''), distance: String(e.cardio.distance || ''), calories: String(e.cardio.calories || '') },
          }),
        })),
      },
    }));

  const repeat = (w) =>
    setData((d) => ({
      ...d,
      draft: {
        ...newWorkout(todayStr()),
        name: w.name,
        muscles: w.muscles || [...new Set(w.exercises.map((e) => musclesOf(e.name, e.muscles)[0]))],
        stage: 'log',
        exercises: w.exercises.map((e) => buildExercise(e.name, musclesOf(e.name, e.muscles), d.workouts, d.settings, todayStr())),
      },
    }));

  const deleteWorkout = (id) => {
    if (window.confirm('Delete this workout?')) setData((d) => ({ ...d, workouts: d.workouts.filter((w) => w.id !== id) }));
  };

  return (
    <div className="page">
      <h1>Workouts</h1>
      <button className="btn big start-cta" onClick={() => start()}>
        <span className="row center">
          <Icon name="play" size={18} /> Start workout
        </span>
        <span className="btn-sub">Pick the muscles you're training, or cardio</span>
      </button>

      {list.length === 0 && <p className="muted">No workouts yet. Start your first one above.</p>}

      {list.map((w) => {
        const hist = {};
        w.exercises.forEach((ex) => {
          hist[ex.name] = exerciseHistory(
            data.workouts.filter((x) => x.date < w.date),
            ex.name
          ).reduce((m, h) => Math.max(m, h.best1RM), 0);
        });
        return (
          <section className="card" key={w.id}>
            <div className="page-head">
              <div>
                <h2>{workoutTitle(w)}</h2>
                <div className="muted small">
                  {formatDate(w.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · {workoutSummaryText(w, unit)}
                </div>
              </div>
              <div className="row">
                <button className="icon-btn" onClick={() => repeat(w)} aria-label="Repeat this workout today" title="Repeat today">
                  <Icon name="repeat" size={18} />
                </button>
                <button className="icon-btn" onClick={() => editExisting(w)} aria-label="Edit workout" title="Edit">
                  <Icon name="edit" size={18} />
                </button>
                <button className="icon-btn danger" aria-label="Delete workout" onClick={() => deleteWorkout(w.id)}>
                  <Icon name="trash" size={18} />
                </button>
              </div>
            </div>
            <ul className="ex-summary">
              {w.exercises.map((ex) => {
                if (ex.cardio) {
                  return (
                    <li key={ex.id}>
                      <strong>{ex.name}</strong>
                      <div>
                        <span className="set-pill">{cardioText(ex.cardio, unit)}</span>
                      </div>
                    </li>
                  );
                }
                const best = Math.max(...ex.sets.map((s) => estimate1RM(s.weight, s.reps)));
                const pr = hist[ex.name] > 0 && best > hist[ex.name];
                return (
                  <li key={ex.id}>
                    <strong>{ex.name}</strong>{' '}
                    {pr && (
                      <span className="badge">
                        <Icon name="trophy" size={11} /> PR
                      </span>
                    )}
                    <div>
                      {ex.sets.map((s, i) => (
                        <span className="set-pill" key={i}>
                          {num(s.weight)}×{num(s.reps)}
                        </span>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
            {w.notes && <p className="muted small note">“{w.notes}”</p>}
          </section>
        );
      })}
    </div>
  );
}
