import { describe, expect, it } from 'vitest';
import { editNumber, blurText } from './numberField';

describe('editing a numeric field', () => {
  it('keeps the last valid value while the field is cleared', () => {
    expect(editNumber('', 40)).toBe(40);
  });

  it('keeps the last valid value for partial input such as "-", "." or "-."', () => {
    for (const partial of ['-', '.', '-.', 'e', '1e']) expect(editNumber(partial, 40)).toBe(40);
  });

  it('keeps the last valid value for a negative number', () => {
    expect(editNumber('-5', 40)).toBe(40);
  });

  it('takes a typed number, including a trailing dot and zero', () => {
    expect(editNumber('125', 40)).toBe(125);
    expect(editNumber('12.', 40)).toBe(12);
    expect(editNumber('0', 40)).toBe(0);
    expect(editNumber('.5', 40)).toBe(0.5);
  });
});

describe('leaving a numeric field', () => {
  it('shows the committed value, so a cleared field returns to the last valid number', () => {
    expect(blurText(40)).toBe('40');
    expect(blurText(0.05)).toBe('0.05');
  });
});
