import { useId, useState } from 'react';
import { compact, niceStep } from './Chart';
import type { PaymentSplit, YearSplit } from './charts';
import { formatMoney } from './model';

const W = 400;
const H = 300;
const M = { top: 12, right: 12, bottom: 44, left: 56 };
const PW = W - M.left - M.right;
const PH = H - M.top - M.bottom;

const sum = (rows: YearSplit[], k: 'interest' | 'principal') => rows.reduce((a, r) => a + r[k], 0);

interface PanelProps {
  run: 'with-offset' | 'without-offset';
  title: string;
  rows: YearSplit[];
  years: number[];
  yMax: number;
  step: number;
}

function Panel({ run, title, rows, years, yMax, step }: PanelProps) {
  const [active, setActive] = useState<number | null>(null);
  const titleId = useId();
  const slot = PW / years.length;
  const barW = Math.max(2, slot - 2);
  const y = (v: number) => M.top + PH - (v / yMax) * PH;
  const yTicks: number[] = [];
  for (let v = 0; v <= yMax + 1e-9; v += step) yTicks.push(v);
  const xLabelEvery = Math.ceil(years.length / 6);
  const interest = sum(rows, 'interest');
  const principal = sum(rows, 'principal');
  const row = active === null ? null : rows[active];
  const rowX = active === null ? 0 : M.left + (years.indexOf(rows[active]!.year) + 0.5) * slot;

  return (
    <div className="split-panel">
      <h3 id={titleId}>{title}</h3>
      <p className="split-totals">
        total interest <b>{formatMoney(interest)}</b>, principal <b>{formatMoney(principal)}</b>
      </p>
      <div className="plot">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-labelledby={titleId}
          data-split={run}
          data-total-interest={interest.toFixed(2)}
          data-total-principal={principal.toFixed(2)}
          onPointerLeave={() => setActive(null)}
        >
          {yTicks.map((v) => (
            <g key={v}>
              <line className="grid" x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} />
              <text className="tick" x={M.left - 6} y={y(v)} textAnchor="end" dominantBaseline="middle">{compact(v)}</text>
            </g>
          ))}
          {years.map((yr, i) =>
            i % xLabelEvery === 0 ? (
              <text key={yr} className="tick" x={M.left + (i + 0.5) * slot} y={H - M.bottom + 18} textAnchor="middle">{yr}</text>
            ) : null,
          )}
          <text className="axis-title" x={M.left + PW / 2} y={H - 6} textAnchor="middle">Year</text>
          <text className="axis-title" transform={`translate(12 ${M.top + PH / 2}) rotate(-90)`} textAnchor="middle">Paid in the year ($)</text>
          {rows.map((r, i) => {
            const x = M.left + (years.indexOf(r.year) + 0.5) * slot - barW / 2;
            return (
              <g key={r.year}>
                <rect className="part principal" data-run={run} data-part="principal" x={x} y={y(r.principal)} width={barW} height={M.top + PH - y(r.principal)} />
                <rect
                  className="part interest"
                  data-run={run}
                  data-part="interest"
                  x={x}
                  y={y(r.principal + r.interest)}
                  width={barW}
                  height={y(r.principal) - y(r.principal + r.interest)}
                />
                <rect
                  className="hit"
                  x={M.left + years.indexOf(r.year) * slot}
                  y={M.top}
                  width={slot}
                  height={PH}
                  tabIndex={0}
                  aria-label={`${r.year}: interest ${formatMoney(r.interest)}, principal ${formatMoney(r.principal)}`}
                  onPointerEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                />
              </g>
            );
          })}
        </svg>
        {row && (
          <div className={`tooltip${rowX > W * 0.6 ? ' flip' : ''}`} style={{ left: `${((rowX / W) * 100).toFixed(2)}%` }} role="status">
            <strong>{row.year}</strong>
            <span><i className="swatch interest" />Interest <b>{formatMoney(row.interest)}</b></span>
            <span><i className="swatch principal" />Principal <b>{formatMoney(row.principal)}</b></span>
          </div>
        )}
      </div>
    </div>
  );
}

export function SplitChart({ split }: { split: PaymentSplit }) {
  const all = [...split.withoutOffset, ...split.withOffset];
  const first = Math.min(...all.map((r) => r.year));
  const last = Math.max(...all.map((r) => r.year));
  const years = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const tallest = Math.max(...all.map((r) => r.interest + r.principal), 1);
  const step = niceStep(tallest, 4);
  const yMax = Math.ceil(tallest / step) * step;
  const shared = { years, yMax, step };

  return (
    <figure className="chart">
      <figcaption>Interest and principal paid each year, without and with the offset account</figcaption>
      <ul className="legend">
        <li><i className="swatch principal" />Principal</li>
        <li><i className="swatch interest" />Interest</li>
      </ul>
      <div className="split-panels">
        <Panel run="without-offset" title="Without offset" rows={split.withoutOffset} {...shared} />
        <Panel run="with-offset" title="With offset" rows={split.withOffset} {...shared} />
      </div>
      <details className="table-view">
        <summary>Show as table</summary>
        <table>
          <thead>
            <tr><th>Year</th><th>Interest without</th><th>Principal without</th><th>Interest with</th><th>Principal with</th></tr>
          </thead>
          <tbody>
            {years.map((yr) => {
              const a = split.withoutOffset.find((r) => r.year === yr);
              const b = split.withOffset.find((r) => r.year === yr);
              return (
                <tr key={yr}>
                  <td>{yr}</td>
                  <td>{a ? formatMoney(a.interest) : '–'}</td>
                  <td>{a ? formatMoney(a.principal) : '–'}</td>
                  <td>{b ? formatMoney(b.interest) : '–'}</td>
                  <td>{b ? formatMoney(b.principal) : '–'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
