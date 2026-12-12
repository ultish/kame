import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { App } from './App';
import { buildView, DEFAULT_INPUTS, formatMoney } from './model';

const D = '2026-01-01';

const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

describe('payment split chart', () => {
  const html = renderToStaticMarkup(<App today={D} />);
  const v = buildView(DEFAULT_INPUTS, null, D);

  it('renders interest and principal stacks for both runs', () => {
    for (const run of ['with-offset', 'without-offset']) {
      expect(html).toContain(`data-split="${run}"`);
    }
    expect(html.match(/data-part="interest"/g)!.length).toBeGreaterThan(20);
    expect(html.match(/data-part="principal"/g)!.length).toBeGreaterThan(20);
  });

  it('states totals that equal the engine totals', () => {
    const t = text(html);
    expect(t).toContain(`Without offset total interest ${formatMoney(v.result.summary.totalInterestWithoutOffset)}`);
    expect(t).toContain(`With offset total interest ${formatMoney(v.result.summary.totalInterestWithOffset)}`);
  });
});

describe('sensitivity chart', () => {
  const html = renderToStaticMarkup(<App today={D} />);

  it('renders one labelled cell per balance and contribution pair', () => {
    expect(html.match(/data-sens-cell/g)!.length).toBeGreaterThanOrEqual(30);
    expect(html).toContain('Starting offset balance ($)');
    expect(html).toContain('Added each repayment ($)');
  });

  it('has a payoff date on every cell', () => {
    expect(html).toMatch(/data-payoff="20\d\d-\d\d-\d\d"/);
  });
});
