import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
type Scheme = 'light' | 'dark';

function token(name: string, scheme: Scheme): string {
  const m = new RegExp(`--${name}:\\s*light-dark\\((#[0-9a-f]{6}),\\s*(#[0-9a-f]{6})\\)`, 'i').exec(css);
  if (!m) throw new Error(`token --${name} not a light-dark hex pair`);
  return m[scheme === 'light' ? 1 : 2].toLowerCase();
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const schemes: Scheme[] = ['light', 'dark'];

describe.each(schemes)('chart colours in %s scheme', (scheme) => {
  const surface = token('surface', scheme);

  it.each(['series-with', 'series-without', 'principal', 'interest', 'cmp-0', 'cmp-1', 'cmp-2', 'cmp-3', 'cmp-4', 'cmp-5', 'rc-home', 'rc-loan', 'rc-portfolio'])(
    '%s has at least 3:1 contrast against the chart surface',
    (name) => {
      expect(contrast(token(name, scheme), surface)).toBeGreaterThanOrEqual(3);
    },
  );

  it('sensitivity cell labels are legible on every ramp step', () => {
    for (let i = 0; i < 5; i++) {
      expect(contrast(token(`seq-ink-${i}`, scheme), token(`seq-${i}`, scheme))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('sensitivity ramp steps each clear 2:1 against the surface', () => {
    for (let i = 0; i < 5; i++) {
      expect(contrast(token(`seq-${i}`, scheme), surface)).toBeGreaterThanOrEqual(2);
    }
  });
});
