// usage: node ui-ecosystem.mjs <chrome> <base-url> <profile-dir> <app=up|down,...>
import { spawn } from 'node:child_process';
const [chrome, base, profile, expectArg] = process.argv.slice(2);
const expected = Object.fromEntries(expectArg.split(',').map((p) => p.split('=')));

const port = 9950 + Math.floor(Math.random() * 150);
const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-sandbox', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (m) => { console.error('FAIL:', m); proc.kill(); process.exit(1); };

let target;
for (let i = 0; i < 50 && !target; i++) {
  try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {}
  if (!target) await sleep(200);
}
if (!target) fail('chrome did not start');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0; const waiting = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m); };
const cdp = (method, params = {}) => new Promise((r) => { const id = ++n; waiting.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expression) => {
  const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails) fail(JSON.stringify(r.result.exceptionDetails));
  return r.result.result.value;
};
const until = async (expression, what) => {
  for (let i = 0; i < 80; i++) { if (await ev(expression)) return; await sleep(100); }
  fail(`timed out waiting for ${what}`);
};

for (const width of [1100, 360]) {
  await cdp('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: width < 600 });
  await cdp('Page.navigate', { url: `${base}/` });
  await until(`!!document.querySelector('figure.chart')`, 'hero chart');
  await until(`!document.querySelector('.ecosystem-nav [data-status="unknown"]')`, 'bar to leave unknown');
  const got = await ev(`JSON.stringify(Object.fromEntries([...document.querySelectorAll('.ecosystem-nav .dot')].map((d) => [d.dataset.app, d.dataset.status])))`).then(JSON.parse);
  if (JSON.stringify(Object.keys(got).sort()) !== JSON.stringify(Object.keys(expected).sort()) || Object.keys(expected).some((k) => got[k] !== expected[k])) fail(`dots ${JSON.stringify(got)} != ${expectArg}`);
  if (got.kame !== undefined) fail('kame must have no dot');
  const self = await ev(`JSON.stringify([...document.querySelectorAll('.ecosystem-nav a[aria-current="page"]')].map((a) => [a.textContent, a.querySelector('.dot') === null, getComputedStyle(a).backgroundColor !== 'rgba(0, 0, 0, 0)']))`).then(JSON.parse);
  if (JSON.stringify(self) !== JSON.stringify([['kame', true, true]])) fail(`kame link not a highlighted plain link: ${JSON.stringify(self)}`);
  const hrefs = await ev(`JSON.stringify([...document.querySelectorAll('.ecosystem-nav a')].map((a) => [a.textContent, a.getAttribute('href')]))`).then(JSON.parse);
  const want = [['risu', 'http://risu.hana-server'], ['tanuki', 'http://tanuki.hana-server'], ['kame', 'http://kame.hana-server']];
  if (JSON.stringify(hrefs) !== JSON.stringify(want)) fail(`links ${JSON.stringify(hrefs)}`);
  const geo = await ev(`JSON.stringify({navBottom: document.querySelector('.ecosystem-nav').getBoundingClientRect().bottom, chartTop: document.querySelector('figure.chart').getBoundingClientRect().top + scrollY, navTop: document.querySelector('.ecosystem-nav').getBoundingClientRect().top, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, name: document.querySelector('.ecosystem-brand').textContent})`).then(JSON.parse);
  if (geo.name !== 'hana') fail('brand name');
  if (geo.navTop !== 0 || geo.navBottom > geo.chartTop) fail(`bar not above chart: ${JSON.stringify(geo)}`);
  if (geo.overflow > 0) fail(`horizontal overflow at ${width}px: ${geo.overflow}`);
  console.log(`ui ecosystem ok at ${width}px`, JSON.stringify(got));
}
proc.kill(); ws.close(); process.exit(0);
