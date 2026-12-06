import { DEFAULT_INPUTS, DEFAULT_RECYCLING, type FormInputs, type RecyclingParams } from './model';

export const WORKING_STATE_VERSION = 1;

export interface PickedStrategy {
  id: string;
  label: string;
}

export interface WorkingState {
  inputs: FormInputs;
  recycleOn: boolean;
  recycle: RecyclingParams;
  strategy: PickedStrategy | null;
}

export const DEFAULT_WORKING_STATE: WorkingState = {
  inputs: DEFAULT_INPUTS,
  recycleOn: false,
  recycle: DEFAULT_RECYCLING,
  strategy: null,
};

const FREQUENCIES = ['weekly', 'fortnightly', 'monthly'];
const INPUT_KEYS = ['principal', 'ratePct', 'termYears', 'offsetStart', 'offsetContribution'] as const;
const RECYCLE_KEYS = ['amountPerPeriod', 'investmentReturn', 'taxRate'] as const;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Parses a stored record body. Anything unreadable, malformed or of another version is null. */
export function parseWorkingState(body: unknown): WorkingState | null {
  if (!isObject(body) || body.version !== WORKING_STATE_VERSION || !isObject(body.state)) return null;
  const { inputs, recycleOn, recycle, strategy } = body.state;
  if (!isObject(inputs) || !isObject(recycle) || typeof recycleOn !== 'boolean') return null;
  if (!INPUT_KEYS.every((k) => isNum(inputs[k])) || !FREQUENCIES.includes(inputs.frequency as string)) return null;
  if (!RECYCLE_KEYS.every((k) => isNum(recycle[k]))) return null;
  let picked: PickedStrategy | null = null;
  if (strategy !== null && strategy !== undefined) {
    if (!isObject(strategy) || typeof strategy.id !== 'string' || typeof strategy.label !== 'string') return null;
    picked = { id: strategy.id, label: strategy.label };
  }
  return {
    inputs: { ...Object.fromEntries(INPUT_KEYS.map((k) => [k, inputs[k]])), frequency: inputs.frequency } as unknown as FormInputs,
    recycleOn,
    recycle: Object.fromEntries(RECYCLE_KEYS.map((k) => [k, recycle[k]])) as unknown as RecyclingParams,
    strategy: picked,
  };
}

/** The request body for PUT, or null when a field is mid-edit (NaN) and not worth saving. */
export function serializeWorkingState(state: WorkingState): string | null {
  const body = { version: WORKING_STATE_VERSION, state };
  return parseWorkingState(body) ? JSON.stringify(body) : null;
}
