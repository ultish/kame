import { describe, expect, it } from 'vitest';
import { simulateLoan } from '../engine';
import { buildView, DEFAULT_INPUTS, DEFAULT_RECYCLING, formatMoney } from './model';
import { recyclingSeries } from './recyclingModel';

const START_DATE = '2026-01-01';

const engine = () =>
  simulateLoan({
    principal: DEFAULT_INPUTS.principal,
    annualRate: DEFAULT_INPUTS.ratePct / 100,
    termMonths: DEFAULT_INPUTS.termYears * 12,
    frequency: DEFAULT_INPUTS.frequency,
    offsetStart: DEFAULT_INPUTS.offsetStart,
    offsetContribution: DEFAULT_INPUTS.offsetContribution,
    startDate: START_DATE,
    recycling: { amountPerPeriod: DEFAULT_RECYCLING.amountPerPeriod, investmentReturn: 0.07, taxRate: 0.37 },
  });

describe('recycling series', () => {
  it('is null when recycling is off', () => {
    expect(buildView(DEFAULT_INPUTS, null, START_DATE).recyclingSeries).toBeNull();
  });

  it('opens at the principal with an empty portfolio and investment loan', () => {
    const s = buildView(DEFAULT_INPUTS, DEFAULT_RECYCLING, START_DATE).recyclingSeries!;
    expect(s.balances[0]).toMatchObject({ date: START_DATE, homeLoan: 500_000, investmentLoan: 0, portfolio: 0 });
  });

  it('balances follow the engine schedule row for row', () => {
    const run = engine().withOffset;
    const s = recyclingSeries(run, DEFAULT_INPUTS.principal, START_DATE);
    expect(s.balances).toHaveLength(run.schedule.length + 1);
    const i = 59;
    const row = run.schedule[i]!;
    expect(s.balances[i + 1]).toMatchObject({ date: row.date, homeLoan: row.balance, investmentLoan: row.investmentLoan, portfolio: row.portfolio });
    expect(s.flows[i]).toMatchObject({ date: row.date, interest: row.investmentInterest, drawn: row.investmentDrawn });
  });

  it('net position is portfolio minus investment loan plus cumulative refunds, and the baseline without recycling stays at zero', () => {
    const run = engine().withOffset;
    const s = recyclingSeries(run, DEFAULT_INPUTS.principal, START_DATE);
    const row = run.schedule[119]!;
    expect(s.net[120]!.recycling).toBeCloseTo(row.portfolio! - row.investmentLoan! + row.taxRefunds!, 2);
    expect(s.net.every((p) => p.baseline === 0)).toBe(true);
    const sum = run.summary.recycling!;
    expect(s.net.at(-1)!.recycling).toBeCloseTo(sum.portfolioValue - sum.investmentLoan + sum.taxRefunds, 2);
  });

  it('cards equal the engine summary', () => {
    const v = buildView(DEFAULT_INPUTS, DEFAULT_RECYCLING, START_DATE);
    const sum = engine().withOffset.summary.recycling!;
    expect(v.recycling!.investmentInterest).toBe(formatMoney(sum.investmentInterest));
    expect(v.recycling!.netPosition).toBe(formatMoney(sum.portfolioValue - sum.investmentLoan + sum.taxRefunds));
    expect(sum.investmentInterest).toBeGreaterThan(0);
  });
});
