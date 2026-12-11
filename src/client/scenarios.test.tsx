import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { App } from './App';

const D = '2026-01-01';

describe('scenario controls', () => {
  const html = renderToStaticMarkup(<App today={D} />);

  it('offers a name field, save button, saved-scenario picker and load button', () => {
    expect(html).toContain('data-scenario="name"');
    expect(html).toContain('data-scenario="save"');
    expect(html).toContain('data-scenario="select"');
    expect(html).toContain('data-scenario="load"');
  });
});
