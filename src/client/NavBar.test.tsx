import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { NavBar } from './NavBar';

it('renders hana branding, three links and a dot for risu and tanuki only', () => {
  const html = renderToStaticMarkup(<NavBar status={{ risu: 'up', tanuki: 'down' }} />);
  expect(html).toContain('hana');
  expect(html).toMatch(/<a[^>]*href="http:\/\/risu\.hana-server"/);
  expect(html).toMatch(/<a[^>]*href="http:\/\/tanuki\.hana-server"/);
  expect(html).toMatch(/<a[^>]*href="http:\/\/kame\.hana-server"/);
  expect(html).toMatch(/data-app="tanuki"[^>]*data-status="down"/);
  expect(html).toMatch(/data-app="risu"[^>]*data-status="up"/);
  expect(html).not.toMatch(/data-app="kame"/);
  expect(html.match(/class="dot"/g)).toHaveLength(2);
});

it('marks kame as the current page, as a plain link without a dot', () => {
  const html = renderToStaticMarkup(<NavBar status={{ risu: 'up', tanuki: 'up' }} />);
  expect(html).toMatch(/<a[^>]*href="http:\/\/kame\.hana-server"[^>]*aria-current="page"[^>]*>kame<\/a>/);
});

it('shows unknown dots before the first poll', () => {
  const html = renderToStaticMarkup(<NavBar status={null} />);
  expect(html.match(/data-status="unknown"/g)).toHaveLength(2);
});
