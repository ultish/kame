import { describe, expect, it } from 'vitest';
import { DEFAULT_WORKING_STATE, parseWorkingState, serializeWorkingState, type WorkingState } from './workingState';

const custom: WorkingState = {
  inputs: { principal: 750000, ratePct: 4.5, termYears: 20, frequency: 'weekly', offsetStart: 60000, offsetContribution: 150 },
  recycleOn: true,
  recycle: { amountPerPeriod: 250, investmentReturn: 8, taxRate: 45 },
  strategy: { id: 'abc', label: 'Recycle 60k' },
};

describe('working state record', () => {
  it('round-trips a saved state', () => {
    const body = serializeWorkingState(custom)!;
    expect(parseWorkingState(JSON.parse(body))).toEqual(custom);
  });
  it('ignores other versions, junk and half-edited numbers', () => {
    expect(parseWorkingState({ version: 2, state: custom })).toBeNull();
    expect(parseWorkingState({ version: 1, state: { ...custom, recycleOn: 'yes' } })).toBeNull();
    expect(parseWorkingState({ version: 1, state: { ...custom, inputs: { ...custom.inputs, frequency: 'daily' } } })).toBeNull();
    expect(parseWorkingState('nope')).toBeNull();
    expect(parseWorkingState(null)).toBeNull();
    expect(serializeWorkingState({ ...custom, inputs: { ...custom.inputs, principal: NaN } })).toBeNull();
  });
  it('default state serializes', () => {
    expect(serializeWorkingState(DEFAULT_WORKING_STATE)).not.toBeNull();
  });
});
