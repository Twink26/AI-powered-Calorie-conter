import { useCallback, useEffect, useState } from 'react';
import './App.css';
import { normalizeData, useGymData } from './store';
import { makeDemoData } from './demoData';
import Dashboard from './components/Dashboard';
import Workouts from './components/Workouts';
import Nutrition from './components/Nutrition';
import Progress from './components/Progress';
import Plan from './components/Plan';
import Settings from './components/Settings';

// `mobile`: shown in the phone's bottom bar; the rest live under "More" there.
const TABS = [
  { id: 'dashboard', label: 'Home', icon: '🏠', mobile: true },
  { id: 'workouts', label: 'Workout', icon: '🏋️', mobile: true },
  { id: 'nutrition', label: 'Food', icon: '🍗', mobile: true },
  { id: 'progress', label: 'Progress', icon: '📈', mobile: true },
  { id: 'plan', label: 'Weekly plan', icon: '📅' },
  { id: 'settings', label: 'Settings', icon: '⚙️' },
  { id: 'more', label: 'More', icon: '☰', mobileOnly: true },
];

function More({ onNavigate }) {
  return (
    <div className="page">
      <h1>More</h1>
      <div className="more-list">
        <button onClick={() => onNavigate('plan')}>
          <span>📅</span>
          <div>
            <strong>Weekly plan</strong>
            <div className="muted small">Which workout on which day</div>
          </div>
        </button>
        <button onClick={() => onNavigate('settings')}>
          <span>⚙️</span>
          <div>
            <strong>Settings</strong>
            <div className="muted small">Goals, training, AI, backups</div>
          </div>
        </button>
      </div>
    </div>
  );
}

function App() {
  const [data, setData, saveError] = useGymData();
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

  // Ask the browser not to evict our data under storage pressure (granted silently on most phones once installed).
  useEffect(() => {
    navigator.storage?.persist?.().catch(() => {});
  }, []);

  const navigate = (id, state = null) => {
    setNavState(state);
    setTab(id);
    window.scrollTo(0, 0);
  };

  const props = { data, setData, onNavigate: navigate, navState, clearNavState };
  const activeTab = (id) => tab === id || (id === 'more' && (tab === 'plan' || tab === 'settings'));

  return (
    <div className="app">
      <nav className="sidebar" aria-label="Main">
        <div className="brand">
          <span aria-hidden="true">💪</span> GymLog
        </div>
        {TABS.map((t) => (
          <button
            key={t.id}
            className={`nav-item${activeTab(t.id) ? ' active' : ''}${t.mobile ? ' on-mobile' : ''}${t.mobileOnly ? ' mobile-only' : ''}`}
            aria-current={tab === t.id ? 'page' : undefined}
            onClick={() => navigate(t.id)}
          >
            <span className="nav-icon" aria-hidden="true">
              {t.icon}
            </span>
            <span className="nav-label">{t.label}</span>
            {t.id === 'workouts' && data.draft && <span className="nav-dot" aria-label="workout in progress" />}
          </button>
        ))}
      </nav>
      <main className="main">
        {saveError && <p className="notice error">⚠ {saveError} Download a backup from Settings now.</p>}
        {tab === 'dashboard' && <Dashboard {...props} />}
        {tab === 'workouts' && <Workouts {...props} />}
        {tab === 'nutrition' && <Nutrition {...props} />}
        {tab === 'progress' && <Progress {...props} />}
        {tab === 'plan' && <Plan {...props} />}
        {tab === 'settings' && <Settings {...props} />}
        {tab === 'more' && <More onNavigate={navigate} />}
      </main>
    </div>
  );
}

export default App;
