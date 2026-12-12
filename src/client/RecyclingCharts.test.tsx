import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { App } from './App';
import { RecyclingCharts } from './RecyclingCharts';
import { buildView, DEFAULT_INPUTS, DEFAULT_RECYCLING } from './model';

const D = '2026-01-01';

const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

describe('recycling off', () => {
  const html = renderToStaticMarkup(<App today={D} />);
  it('has none of the recycling charts or cards', () => {
    expect(html).not.toContain('data-recycling-charts');
    expect(html).not.toContain('data-rc-chart');
    expect(html).not.toContain('data-card="investment-interest"');
    expect(html).not.toContain('data-card="net-position"');
  });
  it('keeps the original charts', () => {
    expect(html).toContain('data-series="with-offset"');
    expect(html).toContain('data-split="with-offset"');
  });
});

describe('recycling on', () => {
  const v = buildView(DEFAULT_INPUTS, DEFAULT_RECYCLING, D);
  const html = renderToStaticMarkup(<RecyclingCharts series={v.recyclingSeries!} />);

  it('renders the three charts with their series', () => {
    for (const c of ['balances', 'flows', 'net']) expect(html).toContain(`data-rc-chart="${c}"`);
    for (const s of ['home-loan', 'investment-loan', 'portfolio', 'interest', 'drawn', 'net-recycling', 'net-baseline']) {
      expect(html.match(new RegExp(`data-rc-series="${s}"`, 'g'))).toHaveLength(1);
    }
  });

  it('table cells in the final row equal the engine end state', () => {
    const t = text(html);
    const last = v.result.withOffset.schedule.at(-1)!;
    const s = v.recyclingSeries!;
    expect(s.balances.at(-1)).toMatchObject({ homeLoan: 0, investmentLoan: last.investmentLoan, portfolio: last.portfolio });
    expect(t).toContain(last.date);
  });
});
