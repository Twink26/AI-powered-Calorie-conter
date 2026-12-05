import { useCallback, useEffect, useState } from 'react';
import './App.css';
import { normalizeData, useGymData } from './store';
import { makeDemoData } from './demoData';
import { consumePairingLink, useSync } from './sync/useSync';
import Dashboard from './components/Dashboard';
import Workouts from './components/Workouts';
import Nutrition from './components/Nutrition';
import Progress from './components/Progress';
import Plan from './components/Plan';
import Settings from './components/Settings';
import Icon from './components/Icon';
import { timeAgo } from './components/ui';

// Read a pairing link (#pair=CODE from the QR code) before the first sync runs.
consumePairingLink();

// `mobile`: shown in the phone's bottom bar; the rest live under "More" there.
const TABS = [
  { id: 'dashboard', label: 'Home', icon: 'home', mobile: true },
  { id: 'workouts', label: 'Workout', icon: 'dumbbell', mobile: true },
  { id: 'nutrition', label: 'Food', icon: 'food', mobile: true },
  { id: 'progress', label: 'Progress', icon: 'chart', mobile: true },
  { id: 'plan', label: 'Weekly plan', icon: 'calendar' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
  { id: 'more', label: 'More', icon: 'more', mobileOnly: true },
];

const SYNC_LABEL = {
  off: ['cloudOff', 'Not synced'],
  idle: ['cloudCheck', 'Synced'],
  syncing: ['refresh', 'Syncing…'],
  offline: ['cloudOff', 'Offline'],
  auth: ['alert', 'Reconnect'],
  error: ['alert', 'Sync issue'],
};

function SyncPill({ sync, onOpen }) {
  const [icon, label] = SYNC_LABEL[sync.status] || SYNC_LABEL.error;
  const click = () => (sync.status === 'idle' || sync.status === 'offline' ? sync.syncNow() : onOpen());
  return (
    <button
      className={`sync-pill ${sync.status}`}
      onClick={click}
      title={sync.lastSyncAt ? `Last synced ${timeAgo(sync.lastSyncAt)}` : 'Set up sync'}
    >
      <Icon name={icon} size={16} className={sync.status === 'syncing' ? 'spin' : ''} />
      <span>{label}</span>
    </button>
  );
}

function More({ onNavigate }) {
  return (
    <div className="page">
      <h1>More</h1>
      <div className="more-list">
        <button onClick={() => onNavigate('plan')}>
          <span className="tile-icon">
            <Icon name="calendar" />
          </span>
          <div>
            <strong>Weekly plan</strong>
            <div className="muted small">Which workout on which day</div>
          </div>
          <Icon name="right" className="muted" />
        </button>
        <button onClick={() => onNavigate('settings')}>
          <span className="tile-icon">
            <Icon name="settings" />
          </span>
          <div>
            <strong>Settings & sync</strong>
            <div className="muted small">Goals, devices, AI, backups</div>
          </div>
          <Icon name="right" className="muted" />
        </button>
      </div>
    </div>
  );
}

function App() {
  const [data, setData, saveError, applyRemote] = useGymData();
  const sync = useSync(data, applyRemote);
  const [tab, setTab] = useState(() => (data.draft ? 'workouts' : 'dashboard'));
  const [navState, setNavState] = useState(null);
  const clearNavState = useCallback(() => setNavState(null), []);

  // ?demo in the URL loads sample data into an empty app (handy for a first look).
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('demo') && !data.workouts.length && !data.meals.length) {
      setData(normalizeData(makeDemoData()));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ask the browser not to evict our data under storage pressure.
  useEffect(() => {
    navigator.storage?.persist?.().catch(() => {});
  }, []);

  const navigate = (id, state = null) => {
    setNavState(state);
    setTab(id);
    window.scrollTo(0, 0);
  };

  const props = { data, setData, onNavigate: navigate, navState, clearNavState, sync };
  const activeTab = (id) => tab === id || (id === 'more' && (tab === 'plan' || tab === 'settings'));

  return (
    <div className="app">
      <nav className="sidebar" aria-label="Main">
        <div className="brand">
          <img src="/logo192.png" alt="" width="30" height="30" /> GymLog
        </div>
        {TABS.map((t) => (
          <button
            key={t.id}
            className={`nav-item${activeTab(t.id) ? ' active' : ''}${t.mobile ? ' on-mobile' : ''}${t.mobileOnly ? ' mobile-only' : ''}`}
            aria-current={tab === t.id ? 'page' : undefined}
            onClick={() => navigate(t.id)}
          >
            <span className="nav-icon">
              <Icon name={t.icon} size={22} />
              {t.id === 'workouts' && data.draft && <span className="nav-dot" aria-label="workout in progress" />}
            </span>
            <span className="nav-label">{t.label}</span>
          </button>
        ))}
      </nav>
      <div className="main-col">
        <header className="appbar">
          <div className="appbar-brand">
            <img src="/logo192.png" alt="" width="26" height="26" />
            <span>GymLog</span>
          </div>
          <SyncPill sync={sync} onOpen={() => navigate('settings')} />
        </header>
        <main className="main">
          {saveError && (
            <p className="notice error">
              <Icon name="alert" size={18} /> {saveError} Download a backup from Settings now.
            </p>
          )}
          {tab === 'dashboard' && <Dashboard {...props} />}
          {tab === 'workouts' && <Workouts {...props} />}
          {tab === 'nutrition' && <Nutrition {...props} />}
          {tab === 'progress' && <Progress {...props} />}
          {tab === 'plan' && <Plan {...props} />}
          {tab === 'settings' && <Settings {...props} />}
          {tab === 'more' && <More onNavigate={navigate} />}
        </main>
      </div>
    </div>
  );
}

export default App;
