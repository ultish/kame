import { DEFAULT_INPUTS, DEFAULT_RECYCLING, type FormInputs, type RecyclingParams } from './model';

export interface PickedStrategy {
  id: string;
  label: string;
}

export interface WorkingState {
  inputs: FormInputs;
  recycling: RecyclingParams & { on: boolean };
  strategy: PickedStrategy | null;
}

export const DEFAULT_WORKING_STATE: WorkingState = {
  inputs: DEFAULT_INPUTS,
  recycling: { on: false, ...DEFAULT_RECYCLING },
  strategy: null,
};

const URL = '/api/working-state';

export async function loadWorkingState(): Promise<WorkingState | null> {
  try {
    const res = await fetch(URL);
    return res.ok ? ((await res.json()) as WorkingState) : null;
  } catch {
    return null;
  }
}

const finite = (s: WorkingState) =>
  [...Object.values(s.inputs).filter((v) => typeof v === 'number'), s.recycling.amountPerPeriod, s.recycling.investmentReturn, s.recycling.taxRate].every(Number.isFinite);

/** Resolves false when the state is mid-edit (a cleared field) or the server refused it. */
export async function saveWorkingState(state: WorkingState): Promise<boolean> {
  if (!finite(state)) return false;
  try {
    const res = await fetch(URL, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(state) });
    return res.ok;
  } catch {
    return false;
  }
}

export async function clearWorkingState(): Promise<void> {
  try {
    await fetch(URL, { method: 'DELETE' });
  } catch {
    // offline: the next load falls back to whatever the server still holds
  }
}
