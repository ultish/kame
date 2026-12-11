import { simulateLoan, type Frequency, type SimulationResult } from '../engine';
import { recyclingSeries, type RecyclingSeries } from './recyclingModel';

/** Form-level recycling parameters: return and tax rate are percentages. */
export interface RecyclingParams {
  amountPerPeriod: number;
  investmentReturn: number;
  taxRate: number;
}

export const DEFAULT_RECYCLING: RecyclingParams = { amountPerPeriod: 1_000, investmentReturn: 7, taxRate: 37 };

export interface FormInputs {
  principal: number;
  ratePct: number;
  termYears: number;
  frequency: Frequency;
  offsetStart: number;
  offsetContribution: number;
}

export const DEFAULT_INPUTS: FormInputs = {
  principal: 500_000,
  ratePct: 6,
  termYears: 30,
  frequency: 'monthly',
  offsetStart: 100_000,
  offsetContribution: 0,
};

/** The user's local calendar date as YYYY-MM-DD. Never derived from UTC, so late-evening local times keep their day. */
export function todayLocal(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

export interface Point {
  /** UTC midnight of the date, in ms. */
  t: number;
  date: string;
  withOffset: number;
  withoutOffset: number;
}

export interface Cards {
  payoffDate: string;
  payoffDateWithoutOffset: string;
  yearsSaved: string;
  interestSaved: string;
}

export interface RecyclingCards {
  portfolioValue: string;
  investmentLoan: string;
  taxRefunds: string;
  investmentInterest: string;
  netPosition: string;
}

export interface View {
  recycling: RecyclingCards | null;
  recyclingSeries: RecyclingSeries | null;
  result: SimulationResult;
  points: Point[];
  cards: Cards;
}

const DAYS_PER_YEAR = 365.25;
const toMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

export function buildView(inputs: FormInputs, recycling: RecyclingParams | null, startDate: string): View {
  const result = simulateLoan({
    principal: inputs.principal,
    annualRate: inputs.ratePct / 100,
    termMonths: Math.round(inputs.termYears * 12),
    frequency: inputs.frequency,
    offsetStart: inputs.offsetStart,
    offsetContribution: inputs.offsetContribution,
    startDate,
    recycling: recycling ? {
      amountPerPeriod: recycling.amountPerPeriod,
      investmentReturn: recycling.investmentReturn / 100,
      taxRate: recycling.taxRate / 100,
    } : undefined,
  });
  const rs = result.withOffset.summary.recycling;
  const base = result.withoutOffset.schedule;
  const off = result.withOffset.schedule;
  const points: Point[] = [
    { t: toMs(startDate), date: startDate, withOffset: inputs.principal, withoutOffset: inputs.principal },
    ...base.map((row, i) => ({
      t: toMs(row.date),
      date: row.date,
      withoutOffset: row.balance,
      withOffset: off[i]?.balance ?? 0,
    })),
  ];
  const s = result.summary;
  return {
    recycling: rs
      ? { portfolioValue: formatMoney(rs.portfolioValue), investmentLoan: formatMoney(rs.investmentLoan), taxRefunds: formatMoney(rs.taxRefunds),
          investmentInterest: formatMoney(rs.investmentInterest), netPosition: formatMoney(rs.portfolioValue - rs.investmentLoan + rs.taxRefunds) }
      : null,
    recyclingSeries: rs ? recyclingSeries(result.withOffset, inputs.principal, startDate) : null,
    result,
    points,
    cards: {
      payoffDate: formatMonth(s.payoffDateWithOffset),
      payoffDateWithoutOffset: formatMonth(s.payoffDateWithoutOffset),
      yearsSaved: `${(s.daysSaved / DAYS_PER_YEAR).toFixed(1)} yrs`,
      interestSaved: formatMoney(s.interestSaved),
    },
  };
}

export function formatMoney(dollars: number): string {
  return `$${Math.round(dollars).toLocaleString('en-US')}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatMonth(iso: string): string {
  return `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
}

export function formatDay(iso: string): string {
  return `${Number(iso.slice(8, 10))} ${formatMonth(iso)}`;
}
