import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { NavBar } from './NavBar';

it('renders hana branding, three links and a dot per app with its status', () => {
  const html = renderToStaticMarkup(<NavBar status={{ risu: 'up', kame: 'up', tanuki: 'down' }} />);
  expect(html).toContain('hana');
  expect(html).toMatch(/<a[^>]*href="http:\/\/risu\.hana-server"/);
  expect(html).toMatch(/<a[^>]*href="http:\/\/tanuki\.hana-server"/);
  expect(html).toMatch(/<a[^>]*href="http:\/\/kame\.hana-server"/);
  expect(html).toMatch(/data-app="tanuki"[^>]*data-status="down"/);
  expect(html).toMatch(/data-app="risu"[^>]*data-status="up"/);
});

it('shows unknown dots before the first poll', () => {
  const html = renderToStaticMarkup(<NavBar status={null} />);
  expect(html.match(/data-status="unknown"/g)).toHaveLength(3);
});
