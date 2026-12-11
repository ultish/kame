import { describe, expect, it } from 'vitest';
import { simulateLoan } from '../engine';
import { compareScenarios } from './compareModel';
import { DEFAULT_INPUTS, type FormInputs } from './model';

const START_DATE = '2026-01-01';

const run = (i: FormInputs) =>
  simulateLoan({
    principal: i.principal,
    annualRate: i.ratePct / 100,
    termMonths: Math.round(i.termYears * 12),
    frequency: i.frequency,
    offsetStart: i.offsetStart,
    offsetContribution: i.offsetContribution,
    startDate: START_DATE,
  });

const a = { id: 1, name: 'Base', inputs: DEFAULT_INPUTS };
const b = { id: 2, name: 'Fortnightly', inputs: { ...DEFAULT_INPUTS, frequency: 'fortnightly' as const, offsetStart: 20_000, ratePct: 5 } };

describe('compareScenarios', () => {
  it('reports payoff date, total interest and savings matching the engine per scenario', () => {
    const rows = compareScenarios([a, b], START_DATE);
    expect(rows.map((r) => r.name)).toEqual(['Base', 'Fortnightly']);
    for (const [row, s] of [[rows[0]!, a], [rows[1]!, b]] as const) {
      const r = run(s.inputs);
      expect(row.payoffDate).toBe(r.summary.payoffDateWithOffset);
      expect(row.totalInterest).toBe(r.summary.totalInterestWithOffset);
      expect(row.interestSaved).toBe(r.summary.interestSaved);
    }
    expect(rows[0]!.payoffDate).not.toBe(rows[1]!.payoffDate);
  });

  it('gives each scenario a balance line from the loan amount down to zero', () => {
    const [row] = compareScenarios([a], START_DATE);
    expect(row!.points[0]).toMatchObject({ date: START_DATE, balance: 500_000 });
    expect(row!.points.at(-1)!.balance).toBe(0);
  });

  it('skips scenarios whose inputs cannot be simulated', () => {
    const bad = { id: 3, name: 'Bad', inputs: { ...DEFAULT_INPUTS, principal: 0 } };
    expect(compareScenarios([a, bad], START_DATE).map((r) => r.name)).toEqual(['Base']);
  });
});
