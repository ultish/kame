import type { Frequency } from '../engine';
import type { FormInputs, RecyclingParams } from './model';

export interface ImportedStrategy {
  id: string;
  label: string;
  startDate: string;
  horizonYears: number;
  debtRecycledAmount: number;
  allocation: Record<string, number>;
  finalNetWealth: number | null;
  isDebtRecycling: boolean;
}

export type TanukiImport =
  | { available: false }
  | { available: true; inputs: FormInputs; repayment: { amount: number; frequency: Frequency }; strategies: ImportedStrategy[] };

const PERIODS_PER_YEAR: Record<Frequency, number> = { weekly: 52, fortnightly: 26, monthly: 12 };

/** Tanuki gives a total recycled over the horizon; kame recycles a fixed amount per repayment. Return and tax rate are not in tanuki, so `current` keeps them. */
export function recyclingFromStrategy(s: ImportedStrategy, frequency: Frequency, current: RecyclingParams): RecyclingParams | null {
  if (!s.isDebtRecycling || s.debtRecycledAmount <= 0 || s.horizonYears <= 0) return null;
  const periods = s.horizonYears * PERIODS_PER_YEAR[frequency];
  return { ...current, amountPerPeriod: Math.round((s.debtRecycledAmount / periods) * 100) / 100 };
}
