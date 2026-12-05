import { useId } from 'react';
import type { CompareRow } from './compareModel';
import { compact, niceStep } from './Chart';
import { formatMoney } from './model';

const W = 800;
const H = 420;
const M = { top: 16, right: 24, bottom: 56, left: 76 };
const PW = W - M.left - M.right;
const PH = H - M.top - M.bottom;

export function Compare({ rows }: { rows: CompareRow[] }) {
  const titleId = useId();
  if (rows.length < 2) {
    return <p className="compare-hint">Select two or more saved scenarios to compare them.</p>;
  }
  const t0 = Math.min(...rows.map((r) => r.points[0]!.t));
  const t1 = Math.max(...rows.map((r) => r.points.at(-1)!.t));
  const top = Math.max(...rows.map((r) => r.points[0]!.balance), 1);
  const step = niceStep(top, 5);
  const yMax = Math.ceil(top / step) * step;
  const x = (t: number) => M.left + ((t - t0) / (t1 - t0 || 1)) * PW;
  const y = (v: number) => M.top + PH - (v / yMax) * PH;
  const yTicks: number[] = [];
  for (let v = 0; v <= yMax + 1e-9; v += step) yTicks.push(v);
  const y0 = new Date(t0).getUTCFullYear();
  const y1 = new Date(t1).getUTCFullYear();
  const yearStep = niceStep(Math.max(y1 - y0, 1), 6);
  const xTicks: number[] = [];
  for (let yr = y0; yr <= y1; yr += yearStep) xTicks.push(yr);

  return (
    <figure className="chart compare">
      <figcaption id={titleId}>Loan balance over time for each selected scenario</figcaption>
      <ul className="legend">
        {rows.map((r, i) => (
          <li key={r.id} data-compare-legend={r.name} data-compare-color={i % 6}>
            <svg width="22" height="8" aria-hidden="true"><line x1="0" x2="22" y1="4" y2="4" className="cmp-stroke" /></svg>
            {r.name}
          </li>
        ))}
      </ul>
      <div className="plot">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={titleId}>
          {yTicks.map((v) => (
            <g key={v}>
              <line className="grid" x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} />
              <text className="tick" x={M.left - 8} y={y(v)} textAnchor="end" dominantBaseline="middle">{compact(v)}</text>
            </g>
          ))}
          {xTicks.map((yr) => (
            <text key={yr} className="tick" x={x(Math.min(Math.max(Date.UTC(yr, 0, 1), t0), t1))} y={H - M.bottom + 20} textAnchor="middle">{yr}</text>
          ))}
          <text className="axis-title" x={M.left + PW / 2} y={H - 8} textAnchor="middle">Date</text>
          <text className="axis-title" transform={`translate(16 ${M.top + PH / 2}) rotate(-90)`} textAnchor="middle">Loan balance ($)</text>
          {rows.map((r, i) => (
            <path
              key={r.id}
              data-compare-line={r.name}
              data-compare-color={i % 6}
              className="cmp-line"
              d={r.points.map((p, j) => `${j ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p.balance).toFixed(1)}`).join('')}
            />
          ))}
        </svg>
      </div>
      <table className="compare-table">
        <thead>
          <tr><th>Scenario</th><th>Payoff date</th><th>Total interest</th><th>Interest saved by offset</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} data-compare-row={r.name}>
              <th scope="row">{r.name}</th>
              <td data-cell="payoff">{r.payoffDate}</td>
              <td data-cell="interest">{formatMoney(r.totalInterest)}</td>
              <td data-cell="saved">{formatMoney(r.interestSaved)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
