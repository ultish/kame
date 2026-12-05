import { describe, expect, it } from 'vitest';
import { DEFAULT_RECYCLING } from './model';
import { recyclingFromStrategy, type ImportedStrategy } from './tanukiImport';

const strat = (over: Partial<ImportedStrategy>): ImportedStrategy => ({
  id: 'a', label: 'x', startDate: '2027-01-01', horizonYears: 2, debtRecycledAmount: 60_000,
  allocation: {}, finalNetWealth: null, isDebtRecycling: true, ...over,
});

describe('recyclingFromStrategy', () => {
  it('spreads the recycled amount over the horizon repayments and keeps return and tax', () => {
    expect(recyclingFromStrategy(strat({}), 'monthly', DEFAULT_RECYCLING)).toEqual({ ...DEFAULT_RECYCLING, amountPerPeriod: 2500 });
    expect(recyclingFromStrategy(strat({}), 'fortnightly', DEFAULT_RECYCLING)?.amountPerPeriod).toBeCloseTo(60_000 / 52, 2);
  });
  it('returns null without recycling data', () => {
    expect(recyclingFromStrategy(strat({ isDebtRecycling: false, debtRecycledAmount: 0 }), 'monthly', DEFAULT_RECYCLING)).toBeNull();
    expect(recyclingFromStrategy(strat({ horizonYears: 0 }), 'monthly', DEFAULT_RECYCLING)).toBeNull();
  });
});
