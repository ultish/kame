import type { Run } from '../engine';

export interface BalancePoint {
  t: number;
  date: string;
  homeLoan: number;
  investmentLoan: number;
  portfolio: number;
}

export interface FlowPoint {
  date: string;
  /** Interest capitalised onto the investment loan this cycle. */
  interest: number;
  /** Amount drawn onto the investment loan this cycle (the recycled repayment). */
  drawn: number;
}

export interface NetPoint {
  t: number;
  date: string;
  /** Portfolio minus investment loan plus cumulative tax refunds. */
  recycling: number;
  /** Same loan without recycling: no portfolio, investment loan or refunds. */
  baseline: number;
}

export interface RecyclingSeries {
  balances: BalancePoint[];
  flows: FlowPoint[];
  net: NetPoint[];
}

const toMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

export function recyclingSeries(run: Run, principal: number, startDate: string): RecyclingSeries {
  const rows = run.schedule;
  const open = { t: toMs(startDate), date: startDate };
  return {
    balances: [
      { ...open, homeLoan: principal, investmentLoan: 0, portfolio: 0 },
      ...rows.map((r) => ({ t: toMs(r.date), date: r.date, homeLoan: r.balance, investmentLoan: r.investmentLoan ?? 0, portfolio: r.portfolio ?? 0 })),
    ],
    flows: rows.map((r) => ({ date: r.date, interest: r.investmentInterest ?? 0, drawn: r.investmentDrawn ?? 0 })),
    net: [
      { ...open, recycling: 0, baseline: 0 },
      ...rows.map((r) => ({
        t: toMs(r.date),
        date: r.date,
        recycling: (r.portfolio ?? 0) - (r.investmentLoan ?? 0) + (r.taxRefunds ?? 0),
        baseline: 0,
      })),
    ],
  };
}
