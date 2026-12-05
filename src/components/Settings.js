import QRCode from 'qrcode';
import { useEffect, useRef, useState } from 'react';
import { timeAgo } from './ui';
import Icon from './Icon';
import { DEFAULT_DATA, formatDate, normalizeData, storageBytes, toDateStr } from '../store';
import { makeDemoData } from '../demoData';
import { getPasscode } from '../sync/useSync';
import { downloadBackup } from './backup';
import { isEmpty } from './Dashboard';

function SyncCard({ sync, health }) {
  const [code, setCode] = useState('');
  const [qr, setQr] = useState('');
  const connected = sync.status !== 'off';

  // The phone can't open "localhost": use this computer's network address in the QR code.
  const isLocal = /^(localhost|127\.|\[::1\])/.test(window.location.hostname);
  const base = isLocal ? health?.lanUrls?.[0] : window.location.origin;
  const pairUrl = connected && base ? `${base}/#pair=${encodeURIComponent(getPasscode())}` : '';

  useEffect(() => {
    if (!pairUrl) return setQr('');
    QRCode.toDataURL(pairUrl, { margin: 1, width: 220 }).then(setQr).catch(() => setQr(''));
  }, [pairUrl]);

  const statusText = {
    idle: `Synced ${timeAgo(sync.lastSyncAt)}`,
    syncing: 'Syncing…',
    offline: "Can't reach the server. Changes are saved here and will sync later.",
    auth: 'The passcode was rejected. Enter it again.',
    error: sync.message || 'Sync problem. Retrying automatically.',
  }[sync.status];

  return (
    <section className="card sync-card">
      <div className="row between">
        <h2 className="h-icon">
          <Icon name="cloud" size={18} /> Sync between devices
        </h2>
        {connected && sync.status !== 'auth' && (
          <span className={`tag ${sync.status === 'idle' ? 'good' : sync.status === 'syncing' ? '' : 'warn'}`}>
            {sync.status === 'idle' ? 'On' : sync.status.charAt(0).toUpperCase() + sync.status.slice(1)}
          </span>
        )}
      </div>

      {!connected || sync.status === 'auth' ? (
        <>
          <p className="small muted">
            Enter the sync passcode shown in the GymLog server window, or scan the QR code there with your phone camera.
            Each device keeps working offline and syncs when it can reach the server.
          </p>
          {sync.status === 'auth' && (
            <p className="notice error">
              <Icon name="alert" size={18} /> {statusText}
            </p>
          )}
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim()) sync.connect(code.toUpperCase());
            }}
          >
            <input
              className="grow passcode-input"
              placeholder="XXXX-XXXX-XXXX"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              aria-label="Sync passcode"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <button className="btn" type="submit" disabled={!code.trim()}>
              Connect
            </button>
          </form>
        </>
      ) : (
        <>
          <p className="small">
            {sync.status === 'syncing' && <span className="spinner" aria-hidden="true" />} {statusText}
          </p>
          {qr && (
            <div className="pair-box">
              <img src={qr} alt="QR code to connect your phone" width="160" height="160" />
              <div>
                <strong>Connect your phone</strong>
                <p className="small muted">
                  Scan this with your phone camera while it's on the same Wi-Fi. It opens GymLog already connected.
                </p>
              </div>
            </div>
          )}
          <div className="row wrap">
            <button className="btn ghost" onClick={sync.syncNow}>
              <Icon name="refresh" size={16} /> Sync now
            </button>
            <button className="btn ghost danger-text" onClick={() => window.confirm('Stop syncing this device? Data stays on it.') && sync.disconnect()}>
              Disconnect
            </button>
          </div>
        </>
      )}
    </section>
  );
}

export default function Settings({ data, setData, sync }) {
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

      <SyncCard sync={sync} health={health} />

      <section className="card">
        <h2>AI</h2>
        <p className="small row center">
          {health == null ? (
            <span className="tag warn">Server not reachable</span>
          ) : health.ai ? (
            <span className="tag good">
              <Icon name="check" size={12} /> Ready
            </span>
          ) : (
            <span className="tag warn">No API key on the server</span>
          )}
          <span className="muted">Food photo analysis and the weekly coach run on the GymLog server.</span>
        </p>
      </section>

      <section className="card">
        <h2>Your data</h2>
        <p className="small">
          {sync.status === 'off' ? 'Saved on this device only' : 'Saved on this device and synced to your GymLog server'} ({kb} KB used
          of about 5,000 KB).
          {settings.lastBackupAt
            ? ` Last backup: ${formatDate(toDateStr(new Date(settings.lastBackupAt)))}.`
            : ' Never backed up.'}
        </p>
        {persisted === false && (
          <div className="notice warn small">
            <Icon name="alert" size={18} />
            <span>
              The browser may clear this data if storage runs low or you don't open the app for a while (iPhone Safari does
              this after 7 days). Add the app to your home screen, and keep sync or backups on.{' '}
              <button className="link-btn" onClick={() => navigator.storage.persist().then(setPersisted).catch(() => {})}>
                Ask browser to keep data
              </button>
            </span>
          </div>
        )}
        <div className="row wrap">
          <button className="btn" onClick={() => downloadBackup(data, setData)}>
            <Icon name="download" size={18} /> Download backup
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
