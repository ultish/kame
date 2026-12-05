export type Frequency = 'weekly' | 'fortnightly' | 'monthly';

export interface ImportedInputs {
  principal: number;
  ratePct: number;
  termYears: number;
  frequency: Frequency;
  offsetStart: number;
  offsetContribution: number;
}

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
  | {
      available: true;
      inputs: ImportedInputs;
      repayment: { amount: number; frequency: Frequency };
      strategies: ImportedStrategy[];
    };

export interface TanukiAdapter {
  status(): Promise<{ available: boolean }>;
  importData(): Promise<TanukiImport>;
}

export interface TanukiOptions {
  baseUrl: string | undefined;
  token?: string;
  timeoutMs?: number;
}

const UNAVAILABLE = { available: false } as const;
const PERIODS_PER_YEAR: Record<Frequency, number> = { weekly: 52, fortnightly: 26, monthly: 12 };
// Tanuki does not store the loan's repayment frequency, so imports assume monthly.
const IMPORT_FREQUENCY: Frequency = 'monthly';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const num = (v: unknown): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('bad number');
  return v;
};

function repaymentAmount(principal: number, annualRate: number, years: number, f: Frequency): number {
  const n = PERIODS_PER_YEAR[f] * years;
  const r = annualRate / PERIODS_PER_YEAR[f];
  const raw = r === 0 ? principal / n : (principal * r) / (1 - (1 + r) ** -n);
  return Math.round(raw * 100) / 100;
}

/** The only place tanuki's response shapes are interpreted. See docs/tanuki-adapter.md. */
function mapFinances(body: unknown): Pick<Extract<TanukiImport, { available: true }>, 'inputs' | 'repayment'> {
  if (!isObj(body) || body.version !== 1 || !isObj(body.loan)) throw new Error('bad finances');
  const { balance, annualRate, offsetBalance, remainingYears } = body.loan;
  const principal = num(balance);
  const rate = num(annualRate);
  const termYears = num(remainingYears);
  if (termYears <= 0) throw new Error('bad term');
  return {
    inputs: {
      principal,
      ratePct: Math.round(rate * 100 * 1e6) / 1e6,
      termYears,
      frequency: IMPORT_FREQUENCY,
      offsetStart: num(offsetBalance),
      offsetContribution: 0,
    },
    repayment: { amount: repaymentAmount(principal, rate, termYears, IMPORT_FREQUENCY), frequency: IMPORT_FREQUENCY },
  };
}

function mapStrategies(body: unknown): ImportedStrategy[] {
  if (!isObj(body) || body.version !== 1 || !Array.isArray(body.strategies)) throw new Error('bad strategies');
  return body.strategies.map((s: unknown) => {
    if (!isObj(s) || typeof s.id !== 'string' || typeof s.label !== 'string') throw new Error('bad strategy');
    const alloc = isObj(s.allocation) ? s.allocation : {};
    const final = isObj(s.targets) && isObj(s.targets.final) ? s.targets.final.netWealth : null;
    const debtRecycledAmount = typeof s.debtRecycledAmount === 'number' ? s.debtRecycledAmount : 0;
    return {
      id: s.id,
      label: s.label,
      startDate: String(s.startDate ?? ''),
      horizonYears: typeof s.horizonYears === 'number' ? s.horizonYears : 0,
      debtRecycledAmount,
      allocation: Object.fromEntries(Object.entries(alloc).filter(([, v]) => typeof v === 'number')) as Record<string, number>,
      finalNetWealth: typeof final === 'number' ? final : null,
      isDebtRecycling: debtRecycledAmount > 0,
    };
  });
}

export function createTanukiAdapter({ baseUrl, token, timeoutMs = 2000 }: TanukiOptions): TanukiAdapter {
  const root = baseUrl?.trim().replace(/\/+$/, '');

  async function get(path: string): Promise<unknown> {
    if (!root) throw new Error('TANUKI_URL not set');
    const res = await fetch(`${root}${path}`, {
      method: 'GET',
      headers: token ? { authorization: `Bearer ${token}` } : {},
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`tanuki ${res.status}`);
    return res.json();
  }

  return {
    async status() {
      try {
        await get('/api/health');
        return { available: true };
      } catch {
        return { available: false };
      }
    },
    async importData() {
      try {
        const [finances, strategies] = await Promise.all([get('/api/v1/finances'), get('/api/v1/strategies')]);
        return { available: true, ...mapFinances(finances), strategies: mapStrategies(strategies) };
      } catch {
        return UNAVAILABLE;
      }
    },
  };
}
