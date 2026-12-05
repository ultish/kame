import { simulateLoan, type PeriodRow, type SimulationResult } from '../engine';
import { START_DATE, type FormInputs } from './model';

export interface YearSplit {
  year: number;
  interest: number;
  principal: number;
}

export interface PaymentSplit {
  withOffset: YearSplit[];
  withoutOffset: YearSplit[];
}

function byYear(schedule: PeriodRow[]): YearSplit[] {
  const years = new Map<number, YearSplit>();
  for (const row of schedule) {
    const year = Number(row.date.slice(0, 4));
    const bucket = years.get(year) ?? { year, interest: 0, principal: 0 };
    bucket.interest += row.interest;
    bucket.principal += row.principalPaid;
    years.set(year, bucket);
  }
  return [...years.values()];
}

/** Interest and principal paid, summed per calendar year, for the run with and without the offset. */
export function paymentSplit(result: SimulationResult): PaymentSplit {
  return { withOffset: byYear(result.withOffset.schedule), withoutOffset: byYear(result.withoutOffset.schedule) };
}

export const SENSITIVITY_BALANCE_SHARES = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6];
export const SENSITIVITY_CONTRIBUTIONS = [0, 250, 500, 1000, 1500, 2000];

export interface SensitivityCell {
  balance: number;
  contribution: number;
  /** ISO date the loan reaches zero with this offset. */
  payoffDate: string;
  /** Whole months earlier than the same loan with no offset. */
  monthsSaved: number;
}

export interface SensitivityGrid {
  balances: number[];
  contributions: number[];
  cells: SensitivityCell[];
}

const monthIndex = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;

/**
 * Payoff date across a grid of starting offset balance (shares of the loan amount) and
 * contribution per repayment. Offset inputs on `inputs` are ignored: the grid replaces them.
 */
export function sensitivityGrid(inputs: FormInputs): SensitivityGrid {
  const balances = SENSITIVITY_BALANCE_SHARES.map((s) => Math.round(inputs.principal * s));
  const contributions = SENSITIVITY_CONTRIBUTIONS;
  const run = (offsetStart: number, offsetContribution: number) =>
    simulateLoan({
      principal: inputs.principal,
      annualRate: inputs.ratePct / 100,
      termMonths: Math.round(inputs.termYears * 12),
      frequency: inputs.frequency,
      offsetStart,
      offsetContribution,
      startDate: START_DATE,
    }).withOffset.summary.payoffDate;
  const base = monthIndex(run(0, 0));
  const cells: SensitivityCell[] = [];
  for (const contribution of contributions) {
    for (const balance of balances) {
      const payoffDate = run(balance, contribution);
      cells.push({ balance, contribution, payoffDate, monthsSaved: base - monthIndex(payoffDate) });
    }
  }
  return { balances, contributions, cells };
}
