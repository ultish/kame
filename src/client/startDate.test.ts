import { describe, expect, it } from 'vitest';
import { compareScenarios } from './compareModel';
import { sensitivityGrid } from './charts';
import { buildView, DEFAULT_INPUTS, DEFAULT_RECYCLING, todayLocal } from './model';

describe('todayLocal', () => {
  it('uses the local calendar date, not the UTC date', () => {
    expect(todayLocal(new Date(2026, 11, 31, 23, 30))).toBe('2026-12-31');
    expect(todayLocal(new Date(2027, 0, 1, 0, 5))).toBe('2027-01-01');
    expect(todayLocal(new Date(2026, 2, 5))).toBe('2026-03-05');
  });
});

describe('start date injection', () => {
  it('starts the loan chart, payoff and recycling series at the injected date', () => {
    const v = buildView(DEFAULT_INPUTS, DEFAULT_RECYCLING, '2030-06-15');
    expect(v.points[0]).toMatchObject({ date: '2030-06-15', withOffset: 500_000, withoutOffset: 500_000, t: Date.UTC(2030, 5, 15) });
    expect(v.recyclingSeries!.balances[0]!.date).toBe('2030-06-15');
    const plain = buildView(DEFAULT_INPUTS, null, '2030-06-15');
    expect(plain.cards.payoffDateWithoutOffset).toBe('Jul 2060');
    expect(plain.cards.payoffDate).toBe('Sep 2051');
  });

  it('moves every date with the start, leaving savings unchanged', () => {
    const a = buildView(DEFAULT_INPUTS, null, '2026-01-01');
    const b = buildView(DEFAULT_INPUTS, null, '2031-01-01');
    expect(Math.abs(b.result.summary.interestSaved - a.result.summary.interestSaved)).toBeLessThan(500);
    expect(Math.abs(b.result.summary.daysSaved - a.result.summary.daysSaved)).toBeLessThan(90);
    expect(b.cards.payoffDate).not.toBe(a.cards.payoffDate);
  });

  it('charges monthly interest at month end when the start is the 31st, across a year boundary', () => {
    const v = buildView({ ...DEFAULT_INPUTS, termYears: 1 }, null, '2026-12-31');
    const dates = v.points.map((p) => p.date);
    expect(dates.slice(0, 5)).toEqual(['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
    expect(dates.at(-1)).toBe('2027-12-31');
  });

  it('feeds the sensitivity grid and comparison the same start', () => {
    const g = sensitivityGrid(DEFAULT_INPUTS, '2030-06-15');
    expect(g.cells.find((c) => c.balance === 0 && c.contribution === 0)!.payoffDate).toBe('2060-07-15');
    expect(g.cells.every((c) => c.payoffDate > '2030-06-15')).toBe(true);
    const [row] = compareScenarios([{ id: 1, name: 'x', inputs: DEFAULT_INPUTS }], '2030-06-15');
    expect(row!.points[0]).toMatchObject({ date: '2030-06-15', balance: 500_000 });
  });
});

describe('start date validation', () => {
  it('rejects a start date that is not a real YYYY-MM-DD day', () => {
    expect(() => buildView(DEFAULT_INPUTS, null, '2026-02-30')).toThrow(RangeError);
    expect(() => buildView(DEFAULT_INPUTS, null, 'today')).toThrow(RangeError);
  });
});
