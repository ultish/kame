import { simulateLoan, type Frequency, type SimulationResult } from '../engine';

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

export const START_DATE = '2026-01-01';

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

export interface View {
  result: SimulationResult;
  points: Point[];
  cards: Cards;
}

const DAYS_PER_YEAR = 365.25;
const toMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

export function buildView(inputs: FormInputs): View {
  const result = simulateLoan({
    principal: inputs.principal,
    annualRate: inputs.ratePct / 100,
    termMonths: Math.round(inputs.termYears * 12),
    frequency: inputs.frequency,
    offsetStart: inputs.offsetStart,
    offsetContribution: inputs.offsetContribution,
    startDate: START_DATE,
  });
  const base = result.withoutOffset.schedule;
  const off = result.withOffset.schedule;
  const points: Point[] = [
    { t: toMs(START_DATE), date: START_DATE, withOffset: inputs.principal, withoutOffset: inputs.principal },
    ...base.map((row, i) => ({
      t: toMs(row.date),
      date: row.date,
      withoutOffset: row.balance,
      withOffset: off[i]?.balance ?? 0,
    })),
  ];
  const s = result.summary;
  return {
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
