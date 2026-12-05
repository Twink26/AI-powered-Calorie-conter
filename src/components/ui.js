import { useEffect, useRef, useState } from 'react';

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
      <span className="rest-label">{left === 0 ? 'Rest over. Next set!' : 'Rest'}</span>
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
