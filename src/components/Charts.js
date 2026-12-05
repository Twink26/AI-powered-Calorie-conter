import { useState } from 'react';

const W = 480;
const H = 240;
const PAD = { top: 18, right: 12, bottom: 30, left: 42 };

function niceTicks(min, max, count = 4) {
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const span = max - min;
  const step0 = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) || step0;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
  return ticks;
}

function fmt(v) {
  return Number.isInteger(v) ? v.toLocaleString() : v.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

function DataTable({ points, valueLabel, trendLabel }) {
  return (
    <details className="chart-table">
      <summary>Show as table</summary>
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>{valueLabel}</th>
            {trendLabel && <th>{trendLabel}</th>}
          </tr>
        </thead>
        <tbody>
          {points.map((p, i) => (
            <tr key={i}>
              <td>{p.label}</td>
              <td>{fmt(p.value)}</td>
              {trendLabel && <td>{fmt(p.trend)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

function Tooltip({ x, y, label, value, unit, extra }) {
  const left = Math.min(Math.max(x, 70), W - 70);
  return (
    <div className="chart-tooltip" style={{ left: `${(left / W) * 100}%`, top: `${(y / H) * 100}%` }}>
      <div className="chart-tooltip-label">{label}</div>
      <div className="chart-tooltip-value">
        {fmt(value)} {unit}
      </div>
      {extra && <div className="chart-tooltip-label">{extra}</div>}
    </div>
  );
}

function GoalLine({ y, label }) {
  return (
    <g className="chart-goal">
      <line x1={PAD.left} x2={W - PAD.right} y1={y} y2={y} />
      <text x={W - PAD.right} y={y - 5} textAnchor="end">
        {label}
      </text>
    </g>
  );
}

function Axes({ ticks, scaleY }) {
  return (
    <g className="chart-axis">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.left} x2={W - PAD.right} y1={scaleY(t)} y2={scaleY(t)} />
          <text x={PAD.left - 8} y={scaleY(t) + 4} textAnchor="end">
            {fmt(t)}
          </text>
        </g>
      ))}
    </g>
  );
}

// points: [{ label, value, trend? }] oldest first.
// With `trend` values, raw values are drawn as dots and the trend as the line (body weight).
export function LineChart({ points, unit = '', valueLabel = 'Value', goal, goalLabel, title, trendLabel = 'Trend' }) {
  const [hover, setHover] = useState(null);
  if (points.length === 0) return <p className="empty">No data yet.</p>;

  const hasTrend = points.some((p) => p.trend != null);
  const lineVal = (p) => (hasTrend ? p.trend : p.value);
  const values = points
    .flatMap((p) => (hasTrend ? [p.value, p.trend] : [p.value]))
    .concat(goal != null && goal !== '' ? [Number(goal)] : []);
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const scaleX = (i) => PAD.left + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const scaleY = (v) => PAD.top + innerH - ((v - yMin) / (yMax - yMin)) * innerH;
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${scaleX(i)},${scaleY(lineVal(p))}`).join(' ');
  const labelEvery = Math.max(1, Math.ceil(points.length / 5));
  const last = points[points.length - 1];

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    let best = 0;
    points.forEach((_, i) => {
      if (Math.abs(scaleX(i) - x) < Math.abs(scaleX(best) - x)) best = i;
    });
    setHover(best);
  };

  return (
    <figure className="chart" aria-label={title}>
      {hasTrend && (
        <div className="chart-legend">
          <span>
            <i className="legend-dot" /> {valueLabel}
          </span>
          <span>
            <i className="legend-line" /> {trendLabel}
          </span>
        </div>
      )}
      <div className="chart-wrap">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setHover(null)}
          role="img"
        >
          <Axes ticks={ticks} scaleY={scaleY} />
          {goal != null && goal !== '' && <GoalLine y={scaleY(Number(goal))} label={goalLabel} />}
          {points.map((p, i) =>
            (points.length - 1 - i) % labelEvery === 0 ? (
              <text key={i} className="chart-xlabel" x={scaleX(i)} y={H - 8} textAnchor="middle">
                {p.label}
              </text>
            ) : null
          )}
          {hover != null && (
            <line className="chart-crosshair" x1={scaleX(hover)} x2={scaleX(hover)} y1={PAD.top} y2={PAD.top + innerH} />
          )}
          {hasTrend &&
            points.map((p, i) => (
              <circle key={`r${i}`} className="chart-dot raw" cx={scaleX(i)} cy={scaleY(p.value)} r={hover === i ? 5 : 3.5} />
            ))}
          <path className="chart-line" d={path} />
          {!hasTrend &&
            points.map((p, i) => (
              <circle key={i} className="chart-dot" cx={scaleX(i)} cy={scaleY(p.value)} r={hover === i ? 5.5 : 4} />
            ))}
          {hover == null && (
            <text className="chart-direct-label" x={scaleX(points.length - 1)} y={scaleY(lineVal(last)) - 10} textAnchor="end">
              {fmt(lineVal(last))} {unit}
            </text>
          )}
        </svg>
        {hover != null && (
          <Tooltip
            x={scaleX(hover)}
            y={scaleY(lineVal(points[hover]))}
            label={points[hover].label}
            value={points[hover].value}
            unit={unit}
            extra={hasTrend ? `${trendLabel}: ${fmt(points[hover].trend)} ${unit}` : null}
          />
        )}
      </div>
      <DataTable points={points} valueLabel={valueLabel} trendLabel={hasTrend ? trendLabel : null} />
    </figure>
  );
}

// points: [{ label, value }] oldest first. Single series of bars from a zero baseline.
export function BarChart({ points, unit = '', valueLabel = 'Value', goal, goalLabel, title }) {
  const [hover, setHover] = useState(null);
  if (points.length === 0) return <p className="empty">No data yet.</p>;

  const max = Math.max(...points.map((p) => p.value), goal ? Number(goal) : 0, 1);
  const ticks = niceTicks(0, max);
  const yMax = ticks[ticks.length - 1];
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const slot = innerW / points.length;
  const barW = Math.max(4, Math.min(36, slot - 2));
  const scaleY = (v) => PAD.top + innerH - (v / yMax) * innerH;
  const base = scaleY(0);
  const labelEvery = Math.max(1, Math.ceil(points.length / 5));

  return (
    <figure className="chart" aria-label={title}>
      <div className="chart-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} onPointerLeave={() => setHover(null)} role="img">
          <Axes ticks={ticks} scaleY={scaleY} />
          {points.map((p, i) => {
            const cx = PAD.left + slot * i + slot / 2;
            const top = scaleY(p.value);
            const h = Math.max(0, base - top);
            const r = Math.min(4, h, barW / 2);
            // Rounded top corners, square at the baseline.
            const d =
              h > 0
                ? `M${cx - barW / 2},${base} V${top + r} Q${cx - barW / 2},${top} ${cx - barW / 2 + r},${top} H${
                    cx + barW / 2 - r
                  } Q${cx + barW / 2},${top} ${cx + barW / 2},${top + r} V${base} Z`
                : '';
            return (
              <g key={i} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
                <rect className="chart-hit" x={cx - slot / 2} y={PAD.top} width={slot} height={innerH} />
                {d && <path className={`chart-bar${hover === i ? ' is-hover' : ''}`} d={d} />}
                {(points.length - 1 - i) % labelEvery === 0 && (
                  <text className="chart-xlabel" x={cx} y={H - 8} textAnchor="middle">
                    {p.label}
                  </text>
                )}
              </g>
            );
          })}
          {goal ? <GoalLine y={scaleY(Number(goal))} label={goalLabel} /> : null}
        </svg>
        {hover != null && (
          <Tooltip
            x={PAD.left + slot * hover + slot / 2}
            y={scaleY(points[hover].value)}
            label={points[hover].label}
            value={points[hover].value}
            unit={unit}
          />
        )}
      </div>
      <DataTable points={points} valueLabel={valueLabel} />
    </figure>
  );
}
