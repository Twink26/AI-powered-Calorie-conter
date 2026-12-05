import { useEffect, useRef, useState } from 'react';
import Icon from './Icon';

export function Meter({ value, goal, over = false }) {
  const pct = goal > 0 ? Math.min(100, (value / goal) * 100) : 0;
  const isOver = over && goal > 0 && value > goal * 1.1;
  return (
    <div className="meter" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className={`meter-fill${isOver ? ' over' : ''}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function beep() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [0, 0.25, 0.5].forEach((t) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.25, ctx.currentTime + t);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + t);
      osc.stop(ctx.currentTime + t + 0.2);
    });
    setTimeout(() => ctx.close(), 1500);
  } catch {
    // audio not available
  }
}

// Countdown bar pinned above the bottom navigation. `endsAt` is a timestamp,
// so the timer stays correct even if the phone sleeps.
export function RestTimer({ endsAt, onChange }) {
  const [now, setNow] = useState(Date.now());
  const fired = useRef(false);

  useEffect(() => {
    fired.current = false;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [endsAt]);

  const left = Math.max(0, Math.ceil((endsAt - now) / 1000));
  useEffect(() => {
    if (left === 0 && !fired.current) {
      fired.current = true;
      if (navigator.vibrate) navigator.vibrate([300, 150, 300]);
      beep();
    }
  }, [left]);

  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, '0');
  return (
    <div className={`rest-timer${left === 0 ? ' done' : ''}`} role="timer" aria-live="polite">
      <span className="rest-label">
        <Icon name="timer" size={18} /> {left === 0 ? 'Rest over. Next set!' : 'Rest'}
      </span>
      <span className="rest-time">
        {mm}:{ss}
      </span>
      <button className="btn small ghost" onClick={() => onChange(Math.max(Date.now(), endsAt) + 30000)}>
        +30s
      </button>
      <button className="btn small ghost" onClick={() => onChange(null)}>
        {left === 0 ? 'Close' : 'Skip'}
      </button>
    </div>
  );
}

// Circular progress ring. Text in the middle carries the value, so colour is never the only cue.
export function Ring({ value, goal, label, unit, color, size = 96, stroke = 10, decimals = 0 }) {
  const fmt = (v) => (decimals ? v.toFixed(decimals) : Math.round(v).toLocaleString());
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = goal > 0 ? Math.min(1, value / goal) : 0;
  return (
    <div className="ring" style={{ '--ring-color': color }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} />
        <circle
          className="ring-fill"
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={stroke}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="ring-center">
        <strong>{fmt(value)}</strong>
        <span>
          / {fmt(goal)}
          {unit}
        </span>
      </div>
      <div className="ring-label">{label}</div>
    </div>
  );
}

export function timeAgo(ts) {
  if (!ts) return '';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}
