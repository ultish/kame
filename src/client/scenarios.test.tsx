import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { App } from './App';

describe('scenario controls', () => {
  const html = renderToStaticMarkup(<App />);

  it('offers a name field, save button, saved-scenario picker and load button', () => {
    expect(html).toContain('data-scenario="name"');
    expect(html).toContain('data-scenario="save"');
    expect(html).toContain('data-scenario="select"');
    expect(html).toContain('data-scenario="load"');
  });
});
