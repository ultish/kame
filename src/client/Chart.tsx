import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { formatDay, formatMoney, type Point } from './model';

const W = 800;
const H = 420;
const M = { top: 16, right: 24, bottom: 56, left: 76 };
const PW = W - M.left - M.right;
const PH = H - M.top - M.bottom;

export function niceStep(max: number, ticks: number): number {
  const raw = max / ticks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const f = raw / mag;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag;
}

const yearOf = (q: Point) => new Date(q.t).getUTCFullYear();
export const compact =(v: number) => (v === 0 ? '0' : v >= 1e6 ? `${v / 1e6}M` : `${v / 1e3}k`);

export function Chart({ points, recycling = false }: { points: Point[]; recycling?: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  const titleId = useId();
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const step = niceStep(first.withoutOffset || 1, 5);
  const yMax = Math.ceil((first.withoutOffset || 1) / step) * step;
  const x = (t: number) => M.left + ((t - first.t) / (last.t - first.t || 1)) * PW;
  const y = (v: number) => M.top + PH - (v / yMax) * PH;

  const yTicks: number[] = [];
  for (let v = 0; v <= yMax + 1e-9; v += step) yTicks.push(v);
  const startYear = new Date(first.t).getUTCFullYear();
  const endYear = new Date(last.t).getUTCFullYear();
  const yearStep = niceStep(Math.max(endYear - startYear, 1), 6);
  const xTicks: number[] = [];
  for (let yr = startYear; yr <= endYear; yr += yearStep) xTicks.push(yr);

  const line = (pick: (p: Point) => number) =>
    points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(pick(p)).toFixed(1)}`).join('');
  const gap =
    points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p.withoutOffset).toFixed(1)}`).join('') +
    [...points]
      .reverse()
      .map((p) => `L${x(p.t).toFixed(1)} ${y(p.withOffset).toFixed(1)}`)
      .join('') +
    'Z';

  const moveTo = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const t = first.t + (((e.clientX - box.left) / box.width) * W - M.left) / PW * (last.t - first.t);
    let lo = 0;
    let hi = points.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (points[mid]!.t < t) lo = mid + 1;
      else hi = mid;
    }
    const prev = points[Math.max(lo - 1, 0)]!;
    setActive(Math.abs(prev.t - t) < Math.abs(points[lo]!.t - t) ? Math.max(lo - 1, 0) : lo);
  };
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const jump = Math.max(1, Math.round(points.length / 30));
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    setActive((a) => Math.min(points.length - 1, Math.max(0, (a ?? 0) + dir * jump)));
  };

  const p = active === null ? null : points[active]!;
  const tipLeft = p ? ((x(p.t) / W) * 100).toFixed(2) : '0';
  const flip = p ? x(p.t) > W * 0.6 : false;

  return (
    <figure className="chart" data-chart-mode={recycling ? 'recycling' : 'plain'}>
      <figcaption id={titleId}>Loan balance over time, with and without the offset account{recycling ? ', with debt recycling' : ''}</figcaption>
      <ul className="legend">
        <li><svg width="22" height="8" aria-hidden="true"><line x1="0" x2="22" y1="4" y2="4" className="key-without" /></svg>Without offset</li>
        <li><svg width="22" height="8" aria-hidden="true"><line x1="0" x2="22" y1="4" y2="4" className="key-with" /></svg>With offset</li>
        <li><svg width="22" height="10" aria-hidden="true"><rect width="22" height="10" className="key-gap" /></svg>Gap (balance the offset removes)</li>
      </ul>
      <div className="plot">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-labelledby={titleId}
          tabIndex={0}
          onPointerMove={moveTo}
          onPointerLeave={() => setActive(null)}
          onKeyDown={onKey}
          onBlur={() => setActive(null)}
        >
          {yTicks.map((v) => (
            <g key={v}>
              <line className="grid" x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} />
              <text className="tick" x={M.left - 8} y={y(v)} textAnchor="end" dominantBaseline="middle">{compact(v)}</text>
            </g>
          ))}
          {xTicks.map((yr) => {
            const t = Date.UTC(yr, 0, 1);
            return (
              <text key={yr} className="tick" x={x(Math.min(Math.max(t, first.t), last.t))} y={H - M.bottom + 20} textAnchor="middle">{yr}</text>
            );
          })}
          <text className="axis-title" x={M.left + PW / 2} y={H - 8} textAnchor="middle">Date</text>
          <text className="axis-title" transform={`translate(16 ${M.top + PH / 2}) rotate(-90)`} textAnchor="middle">Loan balance ($)</text>
          <path data-series="gap" className="gap" d={gap} />
          <path data-series="without-offset" className="line without" d={line((q) => q.withoutOffset)} />
          <path data-series="with-offset" className="line with" d={line((q) => q.withOffset)} />
          {p && (
            <g>
              <line className="crosshair" x1={x(p.t)} x2={x(p.t)} y1={M.top} y2={M.top + PH} />
              <circle className="dot without" cx={x(p.t)} cy={y(p.withoutOffset)} r="4.5" />
              <circle className="dot with" cx={x(p.t)} cy={y(p.withOffset)} r="4.5" />
            </g>
          )}
        </svg>
        {p && (
          <div className={`tooltip${flip ? ' flip' : ''}`} style={{ left: `${tipLeft}%` }} role="status">
            <strong>{formatDay(p.date)}</strong>
            <span><i className="swatch without" />Without offset <b>{formatMoney(p.withoutOffset)}</b></span>
            <span><i className="swatch with" />With offset <b>{formatMoney(p.withOffset)}</b></span>
            <span>Gap <b>{formatMoney(p.withoutOffset - p.withOffset)}</b></span>
          </div>
        )}
      </div>
      <details className="table-view">
        <summary>Show as table</summary>
        <table>
          <thead>
            <tr><th>Year</th><th>Without offset</th><th>With offset</th></tr>
          </thead>
          <tbody>
            {points
              .filter((q, i) => i === 0 || i === points.length - 1 || yearOf(q) !== yearOf(points[i - 1]!))
              .map((q) => (
                <tr key={q.date}>
                  <td>{q.date}</td>
                  <td>{formatMoney(q.withoutOffset)}</td>
                  <td>{formatMoney(q.withOffset)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
