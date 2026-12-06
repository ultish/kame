import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { niceStep } from './Chart';
import { formatDay, formatMoney } from './model';
import type { RecyclingSeries } from './recyclingModel';

const W = 800;
const H = 360;
const M = { top: 16, right: 24, bottom: 52, left: 76 };
const PW = W - M.left - M.right;
const PH = H - M.top - M.bottom;

interface Line {
  key: string;
  label: string;
  color: string;
  dashed?: boolean;
  values: number[];
}

interface LineFigureProps {
  chart: string;
  title: string;
  yTitle: string;
  dates: string[];
  lines: Line[];
}

const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const axisMoney = (v: number) => (v === 0 ? '0' : `${v < 0 ? '-' : ''}${Math.abs(v) >= 1e6 ? `${Math.abs(v) / 1e6}M` : `${Math.abs(v) / 1e3}k`}`);

function LineFigure({ chart, title, yTitle, dates, lines }: LineFigureProps) {
  const [active, setActive] = useState<number | null>(null);
  const titleId = useId();
  const t0 = ms(dates[0]!);
  const t1 = ms(dates[dates.length - 1]!);
  const all = lines.flatMap((l) => l.values);
  const hi = Math.max(...all, 0);
  const lo = Math.min(...all, 0);
  const step = niceStep(Math.max(hi - lo, 1), 5);
  const yMax = Math.ceil(hi / step) * step;
  const yMin = Math.floor(lo / step) * step;
  const x = (i: number) => M.left + ((ms(dates[i]!) - t0) / (t1 - t0 || 1)) * PW;
  const y = (v: number) => M.top + PH - ((v - yMin) / (yMax - yMin || 1)) * PH;
  const yTicks: number[] = [];
  for (let v = yMin; v <= yMax + 1e-9; v += step) yTicks.push(v);
  const startYear = new Date(t0).getUTCFullYear();
  const endYear = new Date(t1).getUTCFullYear();
  const yearStep = niceStep(Math.max(endYear - startYear, 1), 6);
  const xTicks: number[] = [];
  for (let yr = startYear; yr <= endYear; yr += yearStep) xTicks.push(yr);
  const path = (v: number[]) => v.map((q, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(q).toFixed(1)}`).join('');

  const moveTo = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const t = t0 + ((((e.clientX - box.left) / box.width) * W - M.left) / PW) * (t1 - t0);
    let best = 0;
    for (let i = 1; i < dates.length; i++) if (Math.abs(ms(dates[i]!) - t) < Math.abs(ms(dates[best]!) - t)) best = i;
    setActive(best);
  };
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const jump = Math.max(1, Math.round(dates.length / 30));
    setActive((a) => Math.min(dates.length - 1, Math.max(0, (a ?? 0) + dir * jump)));
  };

  const flip = active !== null && x(active) > W * 0.6;
  const tableRows = dates.map((d, i) => i).filter((i) => i === 0 || i === dates.length - 1 || dates[i]!.slice(0, 4) !== dates[i - 1]!.slice(0, 4));

  return (
    <figure className="chart" data-rc-chart={chart}>
      <figcaption id={titleId}>{title}</figcaption>
      <ul className="legend">
        {lines.map((l) => (
          <li key={l.key}>
            <svg width="22" height="8" aria-hidden="true"><line x1="0" x2="22" y1="4" y2="4" className="rc-key" style={{ stroke: l.color }} strokeDasharray={l.dashed ? '4 3' : undefined} /></svg>
            {l.label}
          </li>
        ))}
      </ul>
      <div className="plot">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={titleId} tabIndex={0} onPointerMove={moveTo} onPointerLeave={() => setActive(null)} onKeyDown={onKey} onBlur={() => setActive(null)}>
          {yTicks.map((v) => (
            <g key={v}>
              <line className="grid" x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} />
              <text className="tick" x={M.left - 8} y={y(v)} textAnchor="end" dominantBaseline="middle">{axisMoney(v)}</text>
            </g>
          ))}
          {xTicks.map((yr) => (
            <text key={yr} className="tick" x={M.left + ((Math.min(Math.max(Date.UTC(yr, 0, 1), t0), t1) - t0) / (t1 - t0 || 1)) * PW} y={H - M.bottom + 20} textAnchor="middle">{yr}</text>
          ))}
          <text className="axis-title" x={M.left + PW / 2} y={H - 8} textAnchor="middle">Date</text>
          <text className="axis-title" transform={`translate(16 ${M.top + PH / 2}) rotate(-90)`} textAnchor="middle">{yTitle}</text>
          {lines.map((l) => (
            <path key={l.key} data-rc-series={l.key} className="rc-line" style={{ stroke: l.color }} strokeDasharray={l.dashed ? '6 4' : undefined} d={path(l.values)} />
          ))}
          {active !== null && (
            <g>
              <line className="crosshair" x1={x(active)} x2={x(active)} y1={M.top} y2={M.top + PH} />
              {lines.map((l) => (
                <circle key={l.key} className="rc-dot" style={{ fill: l.color }} cx={x(active)} cy={y(l.values[active]!)} r="4.5" />
              ))}
            </g>
          )}
        </svg>
        {active !== null && (
          <div className={`tooltip${flip ? ' flip' : ''}`} style={{ left: `${((x(active) / W) * 100).toFixed(2)}%` }} role="status">
            <strong>{formatDay(dates[active]!)}</strong>
            {lines.map((l) => (
              <span key={l.key}><i className="swatch" style={{ background: l.color }} />{l.label} <b>{formatMoney(l.values[active]!)}</b></span>
            ))}
          </div>
        )}
      </div>
      <details className="table-view">
        <summary>Show as table</summary>
        <table>
          <thead>
            <tr><th>Date</th>{lines.map((l) => <th key={l.key}>{l.label}</th>)}</tr>
          </thead>
          <tbody>
            {tableRows.map((i) => (
              <tr key={dates[i]} data-rc-row={dates[i]}>
                <td>{dates[i]}</td>
                {lines.map((l) => <td key={l.key} data-rc-cell={l.key}>{formatMoney(l.values[i]!)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

export function RecyclingCharts({ series }: { series: RecyclingSeries }) {
  const { balances, flows, net } = series;
  return (
    <div className="rc-charts" data-recycling-charts>
      <LineFigure
        chart="balances"
        title="Home loan, investment loan and portfolio over time"
        yTitle="Balance ($)"
        dates={balances.map((p) => p.date)}
        lines={[
          { key: 'home-loan', label: 'Home loan', color: 'var(--rc-home)', values: balances.map((p) => p.homeLoan) },
          { key: 'investment-loan', label: 'Investment loan', color: 'var(--rc-loan)', values: balances.map((p) => p.investmentLoan) },
          { key: 'portfolio', label: 'Portfolio', color: 'var(--rc-portfolio)', values: balances.map((p) => p.portfolio) },
        ]}
      />
      <LineFigure
        chart="flows"
        title="Investment loan interest and amount drawn each repayment"
        yTitle="Per repayment ($)"
        dates={flows.map((p) => p.date)}
        lines={[
          { key: 'interest', label: 'Interest charged', color: 'var(--interest)', values: flows.map((p) => p.interest) },
          { key: 'drawn', label: 'Drawn (recycled)', color: 'var(--principal)', values: flows.map((p) => p.drawn) },
        ]}
      />
      <LineFigure
        chart="net"
        title="Net position: portfolio minus investment loan plus tax refunds, against no recycling"
        yTitle="Net position ($)"
        dates={net.map((p) => p.date)}
        lines={[
          { key: 'net-recycling', label: 'With recycling', color: 'var(--rc-portfolio)', values: net.map((p) => p.recycling) },
          { key: 'net-baseline', label: 'Same loan without recycling', color: 'var(--text-2)', dashed: true, values: net.map((p) => p.baseline) },
        ]}
      />
    </div>
  );
}
