import { simulateLoan } from '../engine';
import { START_DATE, type FormInputs } from './model';

export interface SavedScenario {
  id: number;
  name: string;
  inputs: FormInputs;
}

export interface BalancePoint {
  t: number;
  date: string;
  balance: number;
}

export interface CompareRow {
  id: number;
  name: string;
  payoffDate: string;
  totalInterest: number;
  interestSaved: number;
  points: BalancePoint[];
}

const toMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

export function compareScenarios(scenarios: SavedScenario[]): CompareRow[] {
  const rows: CompareRow[] = [];
  for (const { id, name, inputs } of scenarios) {
    try {
      const r = simulateLoan({
        principal: inputs.principal,
        annualRate: inputs.ratePct / 100,
        termMonths: Math.round(inputs.termYears * 12),
        frequency: inputs.frequency,
        offsetStart: inputs.offsetStart,
        offsetContribution: inputs.offsetContribution,
        startDate: START_DATE,
      });
      rows.push({
        id,
        name,
        payoffDate: r.summary.payoffDateWithOffset,
        totalInterest: r.summary.totalInterestWithOffset,
        interestSaved: r.summary.interestSaved,
        points: [
          { t: toMs(START_DATE), date: START_DATE, balance: inputs.principal },
          ...r.withOffset.schedule.map((p) => ({ t: toMs(p.date), date: p.date, balance: p.balance })),
        ],
      });
    } catch {
      continue;
    }
  }
  return rows;
}
