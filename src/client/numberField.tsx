import { useState } from 'react';

/** The value a half-typed field means: a finite non-negative number, else the last valid one. */
export function editNumber(text: string, lastValid: number): number {
  const trimmed = text.trim();
  if (trimmed === '') return lastValid;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0 ? n : lastValid;
}

/** What a field shows once it loses focus. */
export const blurText = (value: number): string => String(value);

interface Props {
  name: string;
  value: number;
  step: number;
  onChange: (v: number) => void;
  recycling?: boolean;
}

/** While focused the field shows what the user typed, even if empty; the form only sees valid numbers. */
export function NumberField({ name, value, step, onChange, recycling }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="number"
      name={name}
      data-recycling={recycling ? name : undefined}
      inputMode="decimal"
      min={0}
      step={step}
      value={draft ?? blurText(value)}
      onFocus={(e) => setDraft(e.target.value)}
      onChange={(e) => {
        setDraft(e.target.value);
        onChange(editNumber(e.target.value, value));
      }}
      onBlur={() => setDraft(null)}
    />
  );
}
