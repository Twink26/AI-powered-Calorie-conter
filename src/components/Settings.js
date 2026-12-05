import { useEffect, useRef, useState } from 'react';
import { DEFAULT_DATA, formatDate, normalizeData, storageBytes, toDateStr } from '../store';
import { makeDemoData } from '../demoData';
import { downloadBackup } from './backup';
import { isEmpty } from './Dashboard';

export default function Settings({ data, setData }) {
  const fileRef = useRef(null);
  const { settings } = data;
  const [persisted, setPersisted] = useState(null);
  const [health, setHealth] = useState(null);
  const set = (patch) => setData((d) => ({ ...d, settings: { ...d.settings, ...patch } }));

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => {});
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  const importData = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((text) => {
      try {
        const parsed = JSON.parse(text);
        if (window.confirm('Replace all current data with this backup?')) setData(normalizeData(parsed));
      } catch {
        window.alert('That file is not a valid backup.');
      }
      e.target.value = '';
    });
  };

  const kb = Math.round(storageBytes() / 1024);

  return (
    <div className="page">
      <h1>Settings</h1>

      <section className="card">
        <h2>Goals</h2>
        <div className="form-grid">
          <label>
            Goal
            <select value={settings.goalType} onChange={(e) => set({ goalType: e.target.value })}>
              <option value="cut">Lose fat (cut)</option>
              <option value="maintain">Maintain / recomp</option>
              <option value="bulk">Build muscle (bulk)</option>
            </select>
          </label>
          {settings.goalType !== 'maintain' && (
            <label>
              Target rate ({settings.unit}/week)
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.05"
                value={settings.goalRate}
                onChange={(e) => set({ goalRate: e.target.value })}
              />
            </label>
          )}
          <label>
            Daily calories (kcal)
            <input type="number" inputMode="numeric" min="0" value={settings.calorieGoal} onChange={(e) => set({ calorieGoal: e.target.value })} />
          </label>
          <label>
            Daily protein (g)
            <input type="number" inputMode="numeric" min="0" value={settings.proteinGoal} onChange={(e) => set({ proteinGoal: e.target.value })} />
          </label>
          <label>
            Daily water (ml)
            <input type="number" inputMode="numeric" min="0" step="250" value={settings.waterGoal} onChange={(e) => set({ waterGoal: e.target.value })} />
          </label>
          <label>
            Target body weight ({settings.unit})
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={settings.targetWeight}
              onChange={(e) => set({ targetWeight: e.target.value })}
            />
          </label>
          <label>
            Weight unit
            <select value={settings.unit} onChange={(e) => set({ unit: e.target.value })}>
              <option value="kg">kg</option>
              <option value="lb">lb</option>
            </select>
          </label>
        </div>
        <p className="muted small">
          Typical targets: cut 0.5–1% of body weight per week, bulk 0.25–0.5%. Protein 1.6–2.2 g per kg. Changing the unit only
          changes labels; logged numbers are not converted.
        </p>
      </section>

      <section className="card">
        <h2>Training</h2>
        <div className="form-grid">
          <label>
            Rep range: min
            <input type="number" inputMode="numeric" min="1" value={settings.repMin} onChange={(e) => set({ repMin: e.target.value })} />
          </label>
          <label>
            Rep range: max
            <input type="number" inputMode="numeric" min="1" value={settings.repMax} onChange={(e) => set({ repMax: e.target.value })} />
          </label>
          <label>
            Rest timer (seconds)
            <input
              type="number"
              inputMode="numeric"
              min="15"
              step="15"
              value={settings.restSeconds}
              onChange={(e) => set({ restSeconds: e.target.value })}
            />
          </label>
        </div>
        <p className="muted small">
          Progressive overload uses double progression: stay at a weight until every set reaches the top of the rep range, then
          the app suggests adding weight and dropping to the bottom of the range.
        </p>
      </section>

      <section className="card">
        <h2>AI</h2>
        <p className="small">
          Status:{' '}
          {health == null ? (
            <span className="tag warn">Server not reachable</span>
          ) : health.ai ? (
            <span className="tag good">Ready</span>
          ) : (
            <span className="tag warn">No API key on server</span>
          )}
        </p>
        <label>
          App passcode (only if the server has APP_PASSCODE set)
          <input
            type="password"
            autoComplete="off"
            value={settings.passcode}
            onChange={(e) => set({ passcode: e.target.value })}
          />
        </label>
      </section>

      <section className="card">
        <h2>Your data</h2>
        <p className="small">
          Saved on this device only ({kb} KB used of about 5,000 KB).
          {settings.lastBackupAt
            ? ` Last backup: ${formatDate(toDateStr(new Date(settings.lastBackupAt)))}.`
            : ' Never backed up.'}
        </p>
        {persisted === false && (
          <p className="notice warn small">
            The browser may clear this data if storage runs low or you don't open the app for a while (iPhone Safari does this
            after 7 days). Add the app to your home screen and back up regularly.{' '}
            <button
              className="link-btn"
              onClick={() => navigator.storage.persist().then(setPersisted).catch(() => {})}
            >
              Ask browser to keep data
            </button>
          </p>
        )}
        <div className="row wrap">
          <button className="btn" onClick={() => downloadBackup(data, setData)}>
            ⬇ Download backup
          </button>
          <button className="btn ghost" onClick={() => fileRef.current?.click()}>
            Restore from backup
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={importData} />
          {isEmpty(data) && (
            <button className="btn ghost" onClick={() => setData(makeDemoData())}>
              Load sample data
            </button>
          )}
          <button
            className="btn danger"
            onClick={() =>
              window.confirm('Delete ALL workouts, meals and weigh-ins? This cannot be undone.') && setData(DEFAULT_DATA)
            }
          >
            Reset everything
          </button>
        </div>
      </section>
    </div>
  );
}
