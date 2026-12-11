import { describe, expect, it } from 'vitest';
import { buildView, DEFAULT_INPUTS } from './model';
import { paymentSplit, sensitivityGrid, SENSITIVITY_CONTRIBUTIONS } from './charts';

const D = '2026-01-01';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('paymentSplit', () => {
  const v = buildView(DEFAULT_INPUTS, null, D);
  const split = paymentSplit(v.result);

  it('stacked interest sums to the engine total interest for each run', () => {
    expect(sum(split.withoutOffset.map((b) => b.interest))).toBeCloseTo(v.result.summary.totalInterestWithoutOffset, 2);
    expect(sum(split.withOffset.map((b) => b.interest))).toBeCloseTo(v.result.summary.totalInterestWithOffset, 2);
  });

  it('stacked principal sums to the loan amount for each run', () => {
    expect(sum(split.withoutOffset.map((b) => b.principal))).toBeCloseTo(500_000, 2);
    expect(sum(split.withOffset.map((b) => b.principal))).toBeCloseTo(500_000, 2);
  });

  it('with-offset interest is lower and the loan ends sooner', () => {
    expect(sum(split.withOffset.map((b) => b.interest))).toBeLessThan(sum(split.withoutOffset.map((b) => b.interest)));
    expect(split.withOffset.length).toBeLessThanOrEqual(split.withoutOffset.length);
  });
});

describe('sensitivityGrid', () => {
  const grid = sensitivityGrid(DEFAULT_INPUTS, D);

  it('covers every balance and contribution pair', () => {
    expect(grid.contributions).toEqual(SENSITIVITY_CONTRIBUTIONS);
    expect(grid.cells).toHaveLength(grid.balances.length * grid.contributions.length);
  });

  it('cell payoff matches a direct engine run for the same inputs', () => {
    const cell = grid.cells.find((c) => c.balance === grid.balances[3] && c.contribution === SENSITIVITY_CONTRIBUTIONS[2])!;
    const direct = buildView({ ...DEFAULT_INPUTS, offsetStart: cell.balance, offsetContribution: cell.contribution }, null, D);
    expect(cell.payoffDate).toBe(direct.result.summary.payoffDateWithOffset);
  });

  it('a higher starting balance never pays off later, at any contribution', () => {
    for (const c of grid.contributions) {
      const col = grid.cells.filter((x) => x.contribution === c).sort((a, b) => a.balance - b.balance);
      for (let i = 1; i < col.length; i++) expect(col[i]!.payoffDate <= col[i - 1]!.payoffDate).toBe(true);
    }
  });

  it('a higher contribution never pays off later, at any balance', () => {
    for (const b of grid.balances) {
      const row = grid.cells.filter((x) => x.balance === b).sort((a, c) => a.contribution - c.contribution);
      for (let i = 1; i < row.length; i++) expect(row[i]!.payoffDate <= row[i - 1]!.payoffDate).toBe(true);
    }
  });

  it('the zero-offset cell equals the no-offset payoff', () => {
    const v = buildView(DEFAULT_INPUTS, null, D);
    const zero = grid.cells.find((c) => c.balance === 0 && c.contribution === 0)!;
    expect(zero.payoffDate).toBe(v.result.summary.payoffDateWithoutOffset);
    expect(zero.monthsSaved).toBe(0);
  });

  it('responds to loan inputs', () => {
    const other = sensitivityGrid({ ...DEFAULT_INPUTS, termYears: 20 }, D);
    expect(other.cells[0]!.payoffDate).not.toBe(grid.cells[0]!.payoffDate);
  });
});
