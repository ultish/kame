import { useId, useState } from 'react';
import type { SensitivityCell, SensitivityGrid } from './charts';
import { formatMoney, formatMonth } from './model';

const W = 800;
const M = { top: 12, right: 12, bottom: 52, left: 84 };
const ROW_H = 44;
const BUCKETS = 5;
const PW = W - M.left - M.right;

export function bucketOf(monthsSaved: number, maxSaved: number): number {
  if (maxSaved <= 0 || monthsSaved <= 0) return 0;
  return Math.min(BUCKETS - 1, Math.floor((monthsSaved / maxSaved) * BUCKETS));
}

const years = (months: number) => (months / 12).toFixed(1);

export function SensitivityChart({ grid }: { grid: SensitivityGrid }) {
  const [active, setActive] = useState<SensitivityCell | null>(null);
  const titleId = useId();
  const cols = grid.balances.length;
  const rows = grid.contributions.length;
  const cw = PW / cols;
  const H = M.top + rows * ROW_H + M.bottom;
  const maxSaved = Math.max(...grid.cells.map((c) => c.monthsSaved), 0);
  const cx = (b: number) => M.left + grid.balances.indexOf(b) * cw;
  const cy = (k: number) => M.top + (rows - 1 - grid.contributions.indexOf(k)) * ROW_H;

  return (
    <figure className="chart">
      <figcaption id={titleId}>Payoff date by starting offset balance and contribution</figcaption>
      <ul className="legend ramp" aria-label="Colour scale: time saved against no offset">
        <li>Sooner payoff, darker cell</li>
        {Array.from({ length: BUCKETS }, (_, i) => (
          <li key={i}><i className={`ramp-step seq-${i}`} />{i === 0 ? '0' : i === BUCKETS - 1 ? `${years(maxSaved)} yrs saved` : ''}</li>
        ))}
      </ul>
      <div className="plot">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={titleId} data-sensitivity="" onPointerLeave={() => setActive(null)}>
          {grid.contributions.map((k) => (
            <text key={k} className="tick" x={M.left - 8} y={cy(k) + ROW_H / 2} textAnchor="end" dominantBaseline="middle">{formatMoney(k)}</text>
          ))}
          {grid.balances.map((b) => (
            <text key={b} className="tick" x={cx(b) + cw / 2} y={M.top + rows * ROW_H + 18} textAnchor="middle">{compactMoney(b)}</text>
          ))}
          <text className="axis-title" x={M.left + PW / 2} y={H - 8} textAnchor="middle">Starting offset balance ($)</text>
          <text className="axis-title" transform={`translate(14 ${M.top + (rows * ROW_H) / 2}) rotate(-90)`} textAnchor="middle">Added each repayment ($)</text>
          {grid.cells.map((c) => {
            const level = bucketOf(c.monthsSaved, maxSaved);
            return (
              <g key={`${c.balance}-${c.contribution}`}>
                <rect
                  className={`cell seq-${level}`}
                  data-sens-cell=""
                  data-balance={c.balance}
                  data-contribution={c.contribution}
                  data-payoff={c.payoffDate}
                  x={cx(c.balance) + 1}
                  y={cy(c.contribution) + 1}
                  width={cw - 2}
                  height={ROW_H - 2}
                  rx="4"
                  tabIndex={0}
                  aria-label={`Offset ${formatMoney(c.balance)} plus ${formatMoney(c.contribution)} each repayment pays off ${formatMonth(c.payoffDate)}`}
                  onPointerEnter={() => setActive(c)}
                  onFocus={() => setActive(c)}
                  onBlur={() => setActive(null)}
                />
                <text className={`cell-label seq-${level}`} x={cx(c.balance) + cw / 2} y={cy(c.contribution) + ROW_H / 2} textAnchor="middle" dominantBaseline="middle">
                  {formatMonth(c.payoffDate)}
                </text>
              </g>
            );
          })}
        </svg>
        {active && (
          <div
            className={`tooltip${cx(active.balance) > W * 0.55 ? ' flip' : ''}`}
            style={{ left: `${(((cx(active.balance) + cw / 2) / W) * 100).toFixed(2)}%`, insetBlockStart: `${((cy(active.contribution) / H) * 100).toFixed(2)}%` }}
            role="status"
          >
            <strong>{formatMonth(active.payoffDate)}</strong>
            <span>Starting balance <b>{formatMoney(active.balance)}</b></span>
            <span>Each repayment <b>{formatMoney(active.contribution)}</b></span>
            <span>Saved <b>{years(active.monthsSaved)} yrs</b></span>
          </div>
        )}
      </div>
      <details className="table-view">
        <summary>Show as table</summary>
        <table>
          <thead>
            <tr>
              <th>Added each repayment</th>
              {grid.balances.map((b) => <th key={b}>{compactMoney(b)}</th>)}
            </tr>
          </thead>
          <tbody>
            {grid.contributions.map((k) => (
              <tr key={k}>
                <td>{formatMoney(k)}</td>
                {grid.balances.map((b) => (
                  <td key={b}>{formatMonth(grid.cells.find((c) => c.balance === b && c.contribution === k)!.payoffDate)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

function compactMoney(v: number): string {
  return v >= 1000 ? `$${Math.round(v / 1000)}k` : `$${v}`;
}
