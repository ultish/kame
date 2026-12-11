import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Compare } from './Compare';
import { compareScenarios } from './compareModel';
import { DEFAULT_INPUTS } from './model';

const scenarios = [
  { id: 1, name: 'Base', inputs: DEFAULT_INPUTS },
  { id: 2, name: 'Cheaper', inputs: { ...DEFAULT_INPUTS, ratePct: 4, offsetStart: 50_000 } },
  { id: 3, name: 'Third', inputs: { ...DEFAULT_INPUTS, termYears: 15 } },
];
const count = (html: string, s: string) => html.split(s).length - 1;
const money = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;

describe('Compare', () => {
  it('draws one balance line and legend entry per selected scenario', () => {
    const html = renderToStaticMarkup(<Compare rows={compareScenarios(scenarios.slice(0, 2), '2026-01-01')} />);
    expect(count(html, 'data-compare-line=')).toBe(2);
    expect(count(html, 'data-compare-legend=')).toBe(2);
    expect(html).toContain('data-compare-legend="Base"');
    expect(html).toContain('data-compare-legend="Cheaper"');
  });

  it('lists payoff date, interest and savings for each scenario in the table', () => {
    const rows = compareScenarios(scenarios, '2026-01-01');
    const html = renderToStaticMarkup(<Compare rows={rows} />);
    expect(count(html, 'data-compare-row=')).toBe(3);
    for (const r of rows) {
      const tr = html.split(`data-compare-row="${r.name}"`)[1]!.split('</tr>')[0]!;
      expect(tr).toContain(`data-cell="payoff">${r.payoffDate}<`);
      expect(tr).toContain(`data-cell="interest">${money(r.totalInterest)}<`);
      expect(tr).toContain(`data-cell="saved">${money(r.interestSaved)}<`);
    }
  });

  it('asks for two scenarios when fewer are selected', () => {
    const html = renderToStaticMarkup(<Compare rows={compareScenarios(scenarios.slice(0, 1), '2026-01-01')} />);
    expect(html).not.toContain('data-compare-line=');
    expect(html).toContain('Select two or more');
  });
});
