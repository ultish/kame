import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { App } from './App';
import { buildView, DEFAULT_INPUTS } from './model';

const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

describe('hero chart', () => {
  const html = renderToStaticMarkup(<App />);

  it('draws two balance lines and a shaded gap with default inputs', () => {
    expect(html.match(/data-series="with-offset"/g)).toHaveLength(1);
    expect(html.match(/data-series="without-offset"/g)).toHaveLength(1);
    expect(html.match(/data-series="gap"/g)).toHaveLength(1);
  });

  it('labels both axes', () => {
    expect(html).toContain('Loan balance ($)');
    expect(html).toContain('Date');
  });

  it('shows the headline cards from the engine summary', () => {
    const v = buildView(DEFAULT_INPUTS);
    const t = text(html);
    expect(t).toContain(`Payoff date ${v.cards.payoffDate}`);
    expect(t).toContain(`Years saved ${v.cards.yearsSaved}`);
    expect(t).toContain(`Interest saved ${v.cards.interestSaved}`);
    expect(v.cards.interestSaved).toMatch(/^\$\d{3},\d{3}$/);
  });
});

describe('view model', () => {
  it('has a zero gap and zero savings when the offset is zero', () => {
    const v = buildView({ ...DEFAULT_INPUTS, offsetStart: 0 });
    expect(v.cards.yearsSaved).toBe('0.0 yrs');
    expect(v.cards.interestSaved).toBe('$0');
    expect(v.cards.payoffDate).toBe(v.cards.payoffDateWithoutOffset);
    expect(v.points.every((p) => p.withOffset === p.withoutOffset)).toBe(true);
  });

  it('opens at the principal and ends at zero, with the offset line never above', () => {
    const v = buildView(DEFAULT_INPUTS);
    expect(v.points[0]).toMatchObject({ withOffset: 500_000, withoutOffset: 500_000 });
    const last = v.points[v.points.length - 1]!;
    expect(last.withoutOffset).toBe(0);
    expect(last.withOffset).toBe(0);
    expect(v.points.every((p) => p.withOffset <= p.withoutOffset)).toBe(true);
    expect(v.cards.payoffDate).not.toBe(v.cards.payoffDateWithoutOffset);
  });

  it('saves more with a bigger offset', () => {
    const small = buildView({ ...DEFAULT_INPUTS, offsetStart: 50_000 }).result.summary.interestSaved;
    const big = buildView({ ...DEFAULT_INPUTS, offsetStart: 200_000 }).result.summary.interestSaved;
    expect(big).toBeGreaterThan(small);
  });
});

describe('brand header', () => {
  const html = renderToStaticMarkup(<App />);

  it('shows the kame name beside the turtle icon', () => {
    expect(html).toMatch(/<header[^>]*>.*<img[^>]*data-brand="turtle"[^>]*src="\/favicon\.svg".*<h1>kame<\/h1>/);
  });
});
