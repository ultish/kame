import { describe, expect, it, test } from 'vitest';
import { simulateLoan, type LoanInput, type Frequency } from './index';

const base: LoanInput = {
  principal: 500_000,
  annualRate: 0.06,
  termMonths: 360,
  frequency: 'monthly',
  startDate: '2026-01-01',
};

const last = <T,>(xs: readonly T[]): T => xs[xs.length - 1]!;
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

describe('known loan: 500000 at 6% over 30 years, monthly', () => {
  // Standard annuity: P*i/(1-(1+i)^-n) with i=0.005, n=360 is 2997.7515..., i.e. 2997.75.
  // Total interest by that annuity is 360*2997.7515 - 500000 = 579,190.5 (hand computed).
  // Interest here accrues per actual day over 365, so monthly charges differ slightly
  // from the 0.5% flat month, and ~7 leap days over 30 years add about 0.07% more interest.
  // The stated tolerance for total interest is $1,200 (0.2%).
  const result = simulateLoan(base);

  test('derived repayment is 2997.75 to the cent', () => {
    expect(result.repayment).toBeCloseTo(2997.75, 2);
  });

  test('total interest matches the hand-computed annuity within $1,200', () => {
    expect(Math.abs(result.withoutOffset.summary.totalInterest - 579_190.5)).toBeLessThan(1200);
  });

  test('first charge is exactly 31 days of interest: 500000*0.06*31/365 = 2547.95', () => {
    expect(result.withoutOffset.schedule[0]!.interest).toBeCloseTo(2547.95, 2);
  });

  test('pays off at the end of the term, with at most one small tail payment from leap-day interest', () => {
    const { schedule, summary } = result.withoutOffset;
    expect(schedule.length).toBeGreaterThanOrEqual(360);
    expect(schedule.length).toBeLessThanOrEqual(361);
    expect(schedule[359]!.date).toBe('2056-01-01');
    expect(summary.payoffDate <= '2056-02-01').toBe(true);
    expect(last(schedule).balance).toBe(0);
    expect(last(schedule).payment).toBeLessThanOrEqual(result.repayment);
  });
});

describe('offset account', () => {
  const withOffset = simulateLoan({ ...base, offsetStart: 100_000 });

  test('strictly lower total interest and earlier payoff than without the offset', () => {
    expect(withOffset.withOffset.summary.totalInterest).toBeLessThan(
      withOffset.withoutOffset.summary.totalInterest,
    );
    expect(withOffset.withOffset.summary.payoffDate < withOffset.withoutOffset.summary.payoffDate).toBe(true);
    expect(withOffset.summary.interestSaved).toBeGreaterThan(0);
    expect(withOffset.summary.daysSaved).toBeGreaterThan(0);
    expect(withOffset.summary.periodsSaved).toBeGreaterThan(0);
  });

  test('summary figures are consistent with the two runs', () => {
    const { summary, withOffset: w, withoutOffset: wo } = withOffset;
    expect(summary.interestSaved).toBeCloseTo(wo.summary.totalInterest - w.summary.totalInterest, 2);
    expect(summary.totalInterestWithoutOffset).toBe(wo.summary.totalInterest);
    expect(summary.totalInterestWithOffset).toBe(w.summary.totalInterest);
    expect(summary.payoffDateWithOffset).toBe(w.summary.payoffDate);
    expect(summary.payoffDateWithoutOffset).toBe(wo.summary.payoffDate);
  });

  test('same repayment is used with and without the offset', () => {
    expect(withOffset.withoutOffset.schedule[0]!.payment).toBe(withOffset.withOffset.schedule[0]!.payment);
  });

  test('offset zero equals the no-offset result', () => {
    const r = simulateLoan({ ...base, offsetStart: 0, offsetContribution: 0 });
    expect(r.withOffset.schedule).toEqual(r.withoutOffset.schedule);
    expect(r.withOffset.summary).toEqual(r.withoutOffset.summary);
    expect(r.summary.interestSaved).toBe(0);
    expect(r.summary.daysSaved).toBe(0);
  });

  test('an omitted offset behaves like zero', () => {
    const r = simulateLoan(base);
    expect(r.withOffset.schedule).toEqual(r.withoutOffset.schedule);
  });

  test('offset >= balance charges zero interest', () => {
    const r = simulateLoan({ ...base, offsetStart: 500_000 });
    expect(r.withOffset.summary.totalInterest).toBe(0);
    expect(sum(r.withOffset.schedule.map((p) => p.interest))).toBe(0);
    expect(last(r.withOffset.schedule).balance).toBe(0);
    expect(r.withoutOffset.summary.totalInterest).toBeGreaterThan(500_000);
  });

  test('the no-offset run ignores the offset entirely', () => {
    const r = simulateLoan({ ...base, offsetStart: 200_000, offsetContribution: 500 });
    expect(r.withoutOffset).toEqual(simulateLoan(base).withoutOffset);
    expect(r.withoutOffset.schedule.every((p) => p.offsetBalance === 0)).toBe(true);
  });

  test('contributions raise the offset balance each cycle and cut interest versus a static offset', () => {
    const staticOffset = simulateLoan({ ...base, offsetStart: 50_000 });
    const growing = simulateLoan({ ...base, offsetStart: 50_000, offsetContribution: 300 });
    const rows = growing.withOffset.schedule;
    expect(rows[0]!.offsetBalance).toBe(50_300);
    expect(rows[1]!.offsetBalance).toBe(50_600);
    expect(staticOffset.withOffset.schedule[0]!.offsetBalance).toBe(50_000);
    expect(growing.withOffset.summary.totalInterest).toBeLessThan(staticOffset.withOffset.summary.totalInterest);
    expect(growing.withOffset.summary.payoffDate < staticOffset.withOffset.summary.payoffDate).toBe(true);
  });
});

describe.each<[Frequency, number]>([
  ['weekly', 7],
  ['fortnightly', 14],
  ['monthly', 28],
])('%s frequency', (frequency, minGapDays) => {
  const r = simulateLoan({ ...base, frequency, termMonths: 120, offsetStart: 20_000, offsetContribution: 50 });

  test.each(['withoutOffset', 'withOffset'] as const)('%s pays off with exactly zero balance', (key) => {
    const { schedule } = r[key];
    expect(last(schedule).balance).toBe(0);
    expect(schedule.slice(0, -1).every((p) => p.balance > 0)).toBe(true);
    expect(r[key].summary.payoffDate).toBe(last(schedule).date);
  });

  test('periods are spaced by the frequency and the last payment is no larger than the repayment', () => {
    const { schedule } = r.withoutOffset;
    const gap = (Date.parse(schedule[1]!.date) - Date.parse(schedule[0]!.date)) / 86_400_000;
    expect(gap).toBeGreaterThanOrEqual(minGapDays);
    expect(last(schedule).payment).toBeLessThanOrEqual(r.repayment + 0.005);
  });

  test('runs for roughly the term (within a few payments of the nominal count)', () => {
    const perYear = { weekly: 52, fortnightly: 26, monthly: 12 }[frequency];
    const nominal = 10 * perYear;
    expect(Math.abs(r.withoutOffset.schedule.length - nominal)).toBeLessThanOrEqual(2);
  });

  test('offset still saves interest', () => {
    expect(r.summary.interestSaved).toBeGreaterThan(0);
  });

  test('principal paid totals the loan principal', () => {
    expect(sum(r.withoutOffset.schedule.map((p) => p.principalPaid))).toBeCloseTo(500_000, 2);
  });
});

describe('inputs', () => {
  test('a given repayment overrides the derived one', () => {
    const r = simulateLoan({ ...base, repayment: 4000 });
    expect(r.repayment).toBe(4000);
    expect(r.withoutOffset.schedule.length).toBeLessThan(360);
    expect(last(r.withoutOffset.schedule).balance).toBe(0);
  });

  test('zero rate amortises evenly with no interest', () => {
    const r = simulateLoan({ ...base, principal: 12_000, annualRate: 0, termMonths: 12 });
    expect(r.repayment).toBe(1000);
    expect(r.withoutOffset.summary.totalInterest).toBe(0);
  });

  test('a repayment that cannot cover interest is rejected', () => {
    expect(() => simulateLoan({ ...base, repayment: 100 })).toThrow(RangeError);
  });

  test('invalid inputs are rejected', () => {
    expect(() => simulateLoan({ ...base, principal: 0 })).toThrow(RangeError);
    expect(() => simulateLoan({ ...base, termMonths: 0 })).toThrow(RangeError);
    expect(() => simulateLoan({ ...base, annualRate: -0.01 })).toThrow(RangeError);
    expect(() => simulateLoan({ ...base, startDate: 'nope' })).toThrow(RangeError);
  });
});

describe('debt recycling layer', () => {
  const loan = { principal: 500_000, annualRate: 0.06, termMonths: 360, frequency: 'monthly' as const, offsetStart: 100_000 };
  const recycling = { amountPerPeriod: 1_000, investmentReturn: 0.07, taxRate: 0.37 };

  it('leaves results identical when no recycling is given', () => {
    const plain = simulateLoan(loan);
    expect(simulateLoan({ ...loan, recycling: undefined })).toEqual(plain);
    expect('recycling' in plain.withOffset.summary).toBe(false);
  });

  it('is deterministic for the same parameters', () => {
    expect(simulateLoan({ ...loan, recycling })).toEqual(simulateLoan({ ...loan, recycling }));
  });

  it('changes the outputs when on, and the loan still pays off to zero', () => {
    const plain = simulateLoan(loan);
    const on = simulateLoan({ ...loan, recycling });
    expect(on.withOffset.summary.payoffDate < plain.withOffset.summary.payoffDate).toBe(true);
    expect(on.withOffset.schedule.at(-1)!.balance).toBe(0);
    const r = on.withOffset.summary.recycling!;
    expect(r.portfolioValue).toBeGreaterThan(r.investmentLoan);
    expect(r.taxRefunds).toBeGreaterThan(0);
  });

  it('moves the first period balance by exactly the recycled amount', () => {
    const plain = simulateLoan(loan).withOffset.schedule[0]!;
    const on = simulateLoan({ ...loan, recycling }).withOffset.schedule[0]!;
    expect(on.balance).toBe(plain.balance - 1_000);
    expect(on.investmentLoan).toBe(1_000);
    expect(on.portfolio).toBe(1_000);
    expect(simulateLoan({ ...loan, recycling }).withOffset.schedule[1]!.portfolio).toBeGreaterThan(2_000);
  });

  it('with zero tax rate pays no refunds, and a larger tax rate refunds more', () => {
    const none = simulateLoan({ ...loan, recycling: { ...recycling, taxRate: 0 } }).withOffset.summary.recycling!;
    const hi = simulateLoan({ ...loan, recycling }).withOffset.summary.recycling!;
    expect(none.taxRefunds).toBe(0);
    expect(hi.taxRefunds).toBeGreaterThan(0);
  });

  it('a higher investment return grows the portfolio more', () => {
    const lo = simulateLoan({ ...loan, recycling: { ...recycling, investmentReturn: 0.02 } }).withOffset.summary.recycling!;
    const hi = simulateLoan({ ...loan, recycling: { ...recycling, investmentReturn: 0.1 } }).withOffset.summary.recycling!;
    expect(hi.portfolioValue).toBeGreaterThan(lo.portfolioValue);
  });

  it('rejects negative parameters', () => {
    expect(() => simulateLoan({ ...loan, recycling: { ...recycling, taxRate: 1.2 } })).toThrow(RangeError);
    expect(() => simulateLoan({ ...loan, recycling: { ...recycling, amountPerPeriod: -1 } })).toThrow(RangeError);
  });

  it('exposes per-period investment interest, drawdowns and cumulative refunds that sum to the summary', () => {
    const run = simulateLoan({ ...loan, recycling }).withOffset;
    const sum = (k: 'investmentInterest' | 'investmentDrawn') => run.schedule.reduce((a, r) => a + r[k]!, 0);
    const last = run.schedule.at(-1)!;
    expect(run.schedule[0]!.investmentDrawn).toBe(1_000);
    expect(run.schedule[0]!.investmentInterest).toBe(0);
    expect(run.schedule[1]!.investmentInterest).toBeGreaterThan(0);
    expect(Math.round(sum('investmentInterest') * 100)).toBe(Math.round(run.summary.recycling!.investmentInterest * 100));
    expect(Math.round((sum('investmentDrawn') + sum('investmentInterest')) * 100)).toBe(Math.round(last.investmentLoan! * 100));
    expect(last.taxRefunds).toBe(run.summary.recycling!.taxRefunds);
    expect(run.schedule.every((r, i, a) => i === 0 || r.taxRefunds! >= a[i - 1]!.taxRefunds!)).toBe(true);
  });

  it('adds no per-period recycling keys when off', () => {
    const row = simulateLoan(loan).withOffset.schedule[0]!;
    expect(Object.keys(row)).not.toContain('investmentInterest');
    expect(Object.keys(row)).not.toContain('taxRefunds');
  });
});
