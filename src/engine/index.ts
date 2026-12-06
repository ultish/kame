/**
 * Pure loan engine. No I/O, no DOM, no Node APIs: importable by client and server.
 *
 * Model: interest accrues every day on max(0, balance - offset) at annualRate / 365
 * and is charged (capitalised) on each monthly anniversary of the start date.
 * Repayments land on each pay date, after any charge falling on the same date.
 * The offset is a separate savings balance: it only reduces the interest base.
 * Money is held in integer cents internally and reported in dollars.
 */

export type Frequency = 'weekly' | 'fortnightly' | 'monthly';

export interface LoanInput {
  principal: number;
  /** Nominal annual rate as a fraction, e.g. 0.06 for 6%. */
  annualRate: number;
  /** Remaining term in months. Used to derive the repayment when none is given. */
  termMonths: number;
  frequency: Frequency;
  /** Repayment per cycle. Derived from principal, rate and term when omitted. */
  repayment?: number;
  /** Offset balance on the start date. Default 0. */
  offsetStart?: number;
  /** Added to the offset after each repayment. Default 0. */
  offsetContribution?: number;
  /** ISO date (YYYY-MM-DD) the loan starts accruing. Default 2026-01-01. */
  startDate?: string;
  /** Debt-recycling layer. Omit for the plain loan; results are then unchanged. */
  recycling?: RecyclingInput;
}

/**
 * Each repayment, `amountPerPeriod` is moved from the home loan into a tax-deductible
 * investment loan at the same rate and invested. Total debt is unchanged; the
 * investment loan's interest is capitalised and `taxRate` of each monthly charge
 * is refunded as a reduction of the home loan.
 */
export interface RecyclingInput {
  amountPerPeriod: number;
  /** Annual return of the portfolio as a fraction, compounded daily. */
  investmentReturn: number;
  /** Marginal tax rate as a fraction, 0 to 1. */
  taxRate: number;
}

export interface RecyclingSummary {
  /** Investment loan outstanding at payoff of the home loan. */
  investmentLoan: number;
  portfolioValue: number;
  /** Total tax refunds applied to the home loan. */
  taxRefunds: number;
  /** Total interest capitalised onto the investment loan. */
  investmentInterest: number;
}

export interface PeriodRow {
  /** 1-based pay cycle number. */
  period: number;
  /** ISO date of the repayment. */
  date: string;
  payment: number;
  /** Interest charged on a monthly anniversary falling within this cycle. */
  interest: number;
  /** Net reduction of the loan from this cycle: payment minus interest charged. */
  principalPaid: number;
  /** Loan balance after the repayment. */
  balance: number;
  /** Offset balance after the contribution. Always 0 in the no-offset run. */
  offsetBalance: number;
  /** Only present when the recycling layer is on. */
  investmentLoan?: number;
  portfolio?: number;
  /** Interest capitalised onto the investment loan in this cycle. */
  investmentInterest?: number;
  /** Amount moved from the home loan into the investment loan at this repayment. */
  investmentDrawn?: number;
  /** Cumulative tax refunds applied to the home loan up to this cycle. */
  taxRefunds?: number;
}

export interface RunSummary {
  payoffDate: string;
  totalInterest: number;
  periods: number;
  recycling?: RecyclingSummary;
}

export interface Run {
  schedule: PeriodRow[];
  summary: RunSummary;
}

export interface Comparison {
  totalInterestWithOffset: number;
  totalInterestWithoutOffset: number;
  payoffDateWithOffset: string;
  payoffDateWithoutOffset: string;
  interestSaved: number;
  daysSaved: number;
  periodsSaved: number;
}

export interface SimulationResult {
  /** The repayment per cycle used by both runs. */
  repayment: number;
  withOffset: Run;
  withoutOffset: Run;
  summary: Comparison;
}

const PERIODS_PER_YEAR: Record<Frequency, number> = { weekly: 52, fortnightly: 26, monthly: 12 };
const MAX_YEARS = 100;
const DEFAULT_START = '2026-01-01';

const toCents = (dollars: number) => Math.round(dollars * 100);
const toDollars = (cents: number) => cents / 100;

const DAY_MS = 86_400_000;

function parseDay(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new RangeError(`startDate must be YYYY-MM-DD, got "${iso}"`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(y, mo - 1, d);
  const back = new Date(ms);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) {
    throw new RangeError(`startDate is not a real date: "${iso}"`);
  }
  return ms / DAY_MS;
}

const formatDay = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

/** The day `months` months after `start`, clamped to the end of a shorter month. */
function addMonths(start: number, months: number): number {
  const s = new Date(start * DAY_MS);
  const first = Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + months, 1) / DAY_MS;
  const lastOfMonth = new Date((Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + months + 1, 1) / DAY_MS - 1) * DAY_MS);
  return first + Math.min(s.getUTCDate(), lastOfMonth.getUTCDate()) - 1;
}

function payDate(start: number, frequency: Frequency, k: number): number {
  switch (frequency) {
    case 'weekly':
      return start + 7 * k;
    case 'fortnightly':
      return start + 14 * k;
    case 'monthly':
      return addMonths(start, k);
  }
}

/** Standard annuity payment per cycle, in dollars (unrounded). */
function annuityPayment(principal: number, annualRate: number, periodsPerYear: number, n: number): number {
  const i = annualRate / periodsPerYear;
  return i === 0 ? principal / n : (principal * i) / (1 - Math.pow(1 + i, -n));
}

interface Resolved {
  principalCents: number;
  annualRate: number;
  frequency: Frequency;
  repaymentCents: number;
  offsetStartCents: number;
  offsetContributionCents: number;
  startDay: number;
  recycling?: { amountCents: number; investmentReturn: number; taxRate: number };
}

function resolve(input: LoanInput): Resolved {
  const { principal, annualRate, termMonths, frequency } = input;
  if (!(principal > 0)) throw new RangeError('principal must be positive');
  if (!(annualRate >= 0)) throw new RangeError('annualRate must be zero or more');
  if (!(termMonths > 0)) throw new RangeError('termMonths must be positive');
  if (!(frequency in PERIODS_PER_YEAR)) throw new RangeError(`unknown frequency "${frequency}"`);
  const offsetStart = input.offsetStart ?? 0;
  const offsetContribution = input.offsetContribution ?? 0;
  if (!(offsetStart >= 0) || !(offsetContribution >= 0)) throw new RangeError('offset values must be zero or more');

  const ppy = PERIODS_PER_YEAR[frequency];
  const n = Math.max(1, Math.round((termMonths / 12) * ppy));
  const repayment = input.repayment ?? annuityPayment(principal, annualRate, ppy, n);
  if (!(repayment > 0)) throw new RangeError('repayment must be positive');

  const rc = input.recycling;
  if (rc && !(rc.amountPerPeriod >= 0 && rc.investmentReturn >= 0 && rc.taxRate >= 0 && rc.taxRate <= 1)) {
    throw new RangeError('recycling needs amount and return of zero or more, and a tax rate between 0 and 1');
  }

  return {
    recycling: rc && { amountCents: toCents(rc.amountPerPeriod), investmentReturn: rc.investmentReturn, taxRate: rc.taxRate },
    principalCents: toCents(principal),
    annualRate,
    frequency,
    repaymentCents: toCents(repayment),
    offsetStartCents: toCents(offsetStart),
    offsetContributionCents: toCents(offsetContribution),
    startDay: parseDay(input.startDate ?? DEFAULT_START),
  };
}

function simulate(r: Resolved, useOffset: boolean): Run {
  const maxDays = MAX_YEARS * 366;
  const dailyRate = r.annualRate / 365;
  let balance = r.principalCents;
  let offset = useOffset ? r.offsetStartCents : 0;
  const contribution = useOffset ? r.offsetContributionCents : 0;

  const schedule: PeriodRow[] = [];
  let accrued = 0;
  let chargeIndex = 1;
  let nextCharge = addMonths(r.startDay, chargeIndex);
  let period = 1;
  let nextPay = payDate(r.startDay, r.frequency, period);
  let cycleInterest = 0;
  let totalInterest = 0;
  const rc = r.recycling;
  let investLoan = 0;
  let investAccrued = 0;
  let portfolio = 0;
  let taxRefunds = 0;
  let cycleInvestInterest = 0;
  let totalInvestInterest = 0;

  for (let day = r.startDay + 1; day - r.startDay <= maxDays; day++) {
    accrued += Math.max(0, balance - offset) * dailyRate;
    if (rc) {
      investAccrued += investLoan * dailyRate;
      portfolio *= 1 + rc.investmentReturn / 365;
    }

    if (day === nextCharge) {
      const charge = Math.round(accrued);
      balance += charge;
      cycleInterest += charge;
      totalInterest += charge;
      accrued = 0;
      if (rc) {
        const investCharge = Math.round(investAccrued);
        investLoan += investCharge;
        cycleInvestInterest += investCharge;
        totalInvestInterest += investCharge;
        investAccrued = 0;
        const refund = Math.min(balance, Math.round(investCharge * rc.taxRate));
        balance -= refund;
        taxRefunds += refund;
      }
      nextCharge = addMonths(r.startDay, ++chargeIndex);
    }

    if (day === nextPay) {
      let payment = r.repaymentCents;
      const tail = Math.round(accrued);
      if (balance + tail <= payment) {
        cycleInterest += tail;
        totalInterest += tail;
        accrued = 0;
        balance += tail;
        payment = balance;
      }
      balance -= payment;
      offset += contribution;
      let moved = 0;
      if (rc) {
        moved = Math.min(rc.amountCents, balance);
        balance -= moved;
        investLoan += moved;
        portfolio += moved;
      }
      schedule.push({
        period,
        date: formatDay(day),
        payment: toDollars(payment),
        interest: toDollars(cycleInterest),
        principalPaid: toDollars(payment - cycleInterest),
        balance: toDollars(balance),
        offsetBalance: toDollars(offset),
        ...(rc && { investmentLoan: toDollars(investLoan), portfolio: toDollars(Math.round(portfolio)),
          investmentInterest: toDollars(cycleInvestInterest),
          investmentDrawn: toDollars(moved),
          taxRefunds: toDollars(taxRefunds),
        }),
      });
      cycleInterest = 0;
      cycleInvestInterest = 0;
      if (balance === 0) {
        return {
          schedule,
          summary: {
            payoffDate: formatDay(day),
            totalInterest: toDollars(totalInterest),
            periods: period,
            ...(rc && {
              recycling: {
                investmentLoan: toDollars(investLoan),
                portfolioValue: toDollars(Math.round(portfolio)),
                taxRefunds: toDollars(taxRefunds),
                investmentInterest: toDollars(totalInvestInterest),
              },
            }),
          },
        };
      }
      nextPay = payDate(r.startDay, r.frequency, ++period);
    }
  }
  throw new RangeError('repayment is too small to ever pay off the loan');
}

export function simulateLoan(input: LoanInput): SimulationResult {
  const resolved = resolve(input);
  const withoutOffset = simulate(resolved, false);
  const withOffset = simulate(resolved, true);
  const start = resolved.startDay;
  const days = (iso: string) => parseDay(iso) - start;
  return {
    repayment: toDollars(resolved.repaymentCents),
    withOffset,
    withoutOffset,
    summary: {
      totalInterestWithOffset: withOffset.summary.totalInterest,
      totalInterestWithoutOffset: withoutOffset.summary.totalInterest,
      payoffDateWithOffset: withOffset.summary.payoffDate,
      payoffDateWithoutOffset: withoutOffset.summary.payoffDate,
      interestSaved: toDollars(toCents(withoutOffset.summary.totalInterest) - toCents(withOffset.summary.totalInterest)),
      daysSaved: days(withoutOffset.summary.payoffDate) - days(withOffset.summary.payoffDate),
      periodsSaved: withoutOffset.summary.periods - withOffset.summary.periods,
    },
  };
}
