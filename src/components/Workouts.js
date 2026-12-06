import { useEffect, useState } from 'react';
import { estimate1RM, exerciseHistory, muscleFor, suggestNext, workoutSetCount, workoutVolume } from '../metrics';
import {
  COMMON_EXERCISES,
  exerciseNames,
  formatDate,
  num,
  round1,
  sortByDateDesc,
  todayStr,
  uid,
  weekdayOf,
} from '../store';
import { RestTimer } from './ui';
import Icon from './Icon';

const emptySet = () => ({ weight: '', reps: '', target: '', done: false });

// Builds an exercise pre-filled from the last session + progressive-overload suggestion.
function buildExercise(name, workouts, settings, date) {
  const s = name ? suggestNext(workouts, name, settings, date) : null;
  const count = s?.sets || 3;
  return {
    id: uid(),
    name,
    suggestion: s,
    sets: Array.from({ length: count }, () =>
      s ? { weight: String(s.weight), reps: '', target: String(s.reps), done: false } : emptySet()
    ),
  };
}

function newWorkout(data, date, fromPlan) {
  const day = data.plan[weekdayOf(date)];
  const names = fromPlan && day?.exercises?.length ? day.exercises : [''];
  return {
    id: uid(),
    date,
    name: fromPlan && day?.name && day.name !== 'Rest' ? day.name : '',
    notes: '',
    durationMin: '',
    startedAt: Date.now(),
    isNew: true,
    exercises: names.map((n) => buildExercise(n, data.workouts, data.settings, date)),
  };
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

function WorkoutEditor({ data, setData, onDone }) {
  const w = data.draft;
  const { unit, restSeconds } = data.settings;
  const [restEndsAt, setRestEndsAt] = useState(null);
  const allNames = [...new Set([...COMMON_EXERCISES, ...exerciseNames(data.workouts)])];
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

  // When an exercise name is chosen, pre-fill its sets from last time if they're still empty.
  const onNameBlur = (ex) => {
    if (!ex.name.trim() || ex.sets.some((s) => s.weight !== '' || s.reps !== '')) return;
    const built = buildExercise(ex.name.trim(), data.workouts, data.settings, w.date);
    if (built.suggestion) updateEx(ex.id, () => ({ ...built, id: ex.id }));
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
    const cleaned = {
      id: w.id,
      date: w.date,
      name: w.name.trim(),
      notes: w.notes,
      durationMin: minutes,
      exercises: w.exercises
        .filter((ex) => ex.name.trim())
        .map((ex) => ({
          id: ex.id,
          name: ex.name.trim(),
          sets: ex.sets.filter((s) => num(s.reps) > 0).map((s) => ({ weight: num(s.weight), reps: num(s.reps) })),
        }))
        .filter((ex) => ex.sets.length),
    };
    if (!cleaned.exercises.length) {
      window.alert('Log at least one set with reps before saving.');
      return;
    }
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

  const discard = () => {
    if (window.confirm('Discard this workout? Anything you entered will be lost.')) {
      setData((d) => ({ ...d, draft: null }));
      onDone();
    }
  };

  const doneSets = w.exercises.reduce((n, ex) => n + ex.sets.filter((s) => s.done).length, 0);
  const totalSets = w.exercises.reduce((n, ex) => n + ex.sets.length, 0);

  return (
    <form className="editor" onSubmit={finish}>
      <div className="card editor-head">
        <div className="row wrap">
          <label className="grow">
            Workout
            <input placeholder="e.g. Push day" value={w.name} onChange={(e) => update({ name: e.target.value })} />
          </label>
          <label>
            Date
            <input type="date" value={w.date} required onChange={(e) => update({ date: e.target.value })} />
          </label>
        </div>
        <div className="muted small">
          {doneSets}/{totalSets} sets done · tick each set to start the rest timer
        </div>
      </div>

      <datalist id="exercise-names">
        {allNames.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>

      {w.exercises.map((ex, idx) => {
        const prevBest = ex.name ? bestEver1RM(data.workouts, ex.name, w.id) : 0;
        const thisBest = Math.max(0, ...ex.sets.map((s) => estimate1RM(s.weight, s.reps)));
        const isPR = prevBest > 0 && thisBest > prevBest;
        const sug = ex.suggestion;
        return (
          <div className="card exercise" key={ex.id}>
            <div className="exercise-head">
              <input
                className="exercise-name"
                list="exercise-names"
                placeholder="Exercise (e.g. Bench Press)"
                aria-label="Exercise name"
                value={ex.name}
                onChange={(e) => updateEx(ex.id, (x) => ({ ...x, name: e.target.value }))}
                onBlur={() => onNameBlur(ex)}
              />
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
                  aria-label="Remove exercise"
                  onClick={() => setW((cur) => ({ ...cur, exercises: cur.exercises.filter((e) => e.id !== ex.id) }))}
                >
                  <Icon name="x" size={18} />
                </button>
              </div>
            </div>
            <div className="exercise-meta">
              {ex.name && <span className="tag">{muscleFor(ex.name)}</span>}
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
                <Stepper label={`Set ${i + 1} weight`} value={s.weight} step={weightStep} onChange={(v) => updateSet(ex.id, i, { weight: v })} />
                <Stepper
                  label={`Set ${i + 1} reps`}
                  value={s.reps}
                  placeholder={s.target}
                  step={1}
                  inputMode="numeric"
                  onChange={(v) => updateSet(ex.id, i, { reps: v })}
                />
                <button
                  type="button"
                  className={`check${s.done ? ' on' : ''}`}
                  aria-label={`Mark set ${i + 1} done`}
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

      <button
        type="button"
        className="btn ghost"
        onClick={() => setW((cur) => ({ ...cur, exercises: [...cur.exercises, buildExercise('', [], data.settings)] }))}
      >
        + Add exercise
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
    </form>
  );
}

export default function Workouts({ data, setData, navState, clearNavState }) {
  const { unit } = data.settings;
  const editing = Boolean(data.draft);

  const start = (fromPlan) => setData((d) => ({ ...d, draft: newWorkout(d, todayStr(), fromPlan) }));

  useEffect(() => {
    if (navState?.startFromPlan) {
      // navState.date: logging a workout for a past day picked on the Home calendar.
      if (!data.draft) setData((d) => ({ ...d, draft: newWorkout(d, navState.date || todayStr(), true) }));
      clearNavState();
    }
  }, [navState, data.draft, setData, clearNavState]);

  if (editing) {
    return (
      <div className="page">
        <h1>{data.draft.isNew ? 'Workout in progress' : 'Edit workout'}</h1>
        <WorkoutEditor data={data} setData={setData} onDone={() => window.scrollTo(0, 0)} />
      </div>
    );
  }

  const list = sortByDateDesc(data.workouts);
  const todayPlan = data.plan[weekdayOf(todayStr())];

  const editExisting = (w) =>
    setData((d) => ({
      ...d,
      draft: {
        ...w,
        isNew: false,
        durationMin: w.durationMin ?? '',
        exercises: w.exercises.map((e) => ({
          ...e,
          sets: e.sets.map((s) => ({ weight: String(s.weight), reps: String(s.reps), target: '', done: true })),
        })),
      },
    }));

  const repeat = (w) =>
    setData((d) => ({
      ...d,
      draft: {
        id: uid(),
        date: todayStr(),
        name: w.name,
        notes: '',
        durationMin: '',
        startedAt: Date.now(),
        isNew: true,
        exercises: w.exercises.map((e) => buildExercise(e.name, d.workouts, d.settings, todayStr())),
      },
    }));

  const deleteWorkout = (id) => {
    if (window.confirm('Delete this workout?')) setData((d) => ({ ...d, workouts: d.workouts.filter((w) => w.id !== id) }));
  };

  return (
    <div className="page">
      <h1>Workouts</h1>
      <div className="start-grid">
        <button className="btn big" onClick={() => start(true)} disabled={!todayPlan?.exercises?.length}>
          <span className="row center">
            <Icon name="play" size={18} /> Start today's plan
          </span>
          <span className="btn-sub">{todayPlan?.exercises?.length ? todayPlan.name : 'Rest day'}</span>
        </button>
        <button className="btn big ghost" onClick={() => start(false)}>
          + Empty workout
        </button>
      </div>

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
                <h2>{w.name || 'Workout'}</h2>
                <div className="muted small">
                  {formatDate(w.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · {workoutSetCount(w)} sets ·{' '}
                  {Math.round(workoutVolume(w)).toLocaleString()} {unit}
                  {w.durationMin ? ` · ${w.durationMin} min` : ''}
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
                const best = Math.max(...ex.sets.map((s) => estimate1RM(s.weight, s.reps)));
                const pr = hist[ex.name] > 0 && best > hist[ex.name];
                return (
                  <li key={ex.id}>
                    <strong>{ex.name}</strong> {pr && (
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
