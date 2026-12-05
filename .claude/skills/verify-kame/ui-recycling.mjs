// usage: node ui-recycling.mjs <chrome> <base-url> <model.mjs> <profile-dir>
import { spawn } from 'node:child_process';
const [chrome, base, modelPath, profile] = process.argv.slice(2);
const { buildView, DEFAULT_INPUTS, DEFAULT_RECYCLING } = await import(modelPath);

const port = 9800 + Math.floor(Math.random() * 150);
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
  for (let i = 0; i < 50; i++) { if (await ev(expression)) return; await sleep(100); }
  fail(`timed out waiting for ${what}`);
};
const snap = () => ev(`JSON.stringify({ mode: document.querySelector('figure.chart').dataset.chartMode, payoff: document.querySelector('[data-card=payoff-date]').textContent, path: document.querySelector('[data-series=with-offset]').getAttribute('d'), portfolio: document.querySelector('[data-card=portfolio]')?.textContent ?? null, refunds: document.querySelector('[data-card=tax-refunds]')?.textContent ?? null })`).then(JSON.parse);

await cdp('Page.navigate', { url: `${base}/` });
await until(`!!document.querySelector('[data-recycling=toggle]')`, 'toggle');
const off = await snap();
const plain = buildView(DEFAULT_INPUTS);
if (off.mode !== 'plain' || off.payoff !== plain.cards.payoffDate || off.portfolio !== null) fail(`off state wrong: ${JSON.stringify(off)}`);

await ev(`document.querySelector('[data-recycling=toggle]').click()`);
await until(`document.querySelector('figure.chart').dataset.chartMode === 'recycling'`, 'recycling mode');
const on = await snap();
const want = buildView(DEFAULT_INPUTS, DEFAULT_RECYCLING);
if (on.payoff !== want.cards.payoffDate || on.portfolio !== want.recycling.portfolioValue || on.refunds !== want.recycling.taxRefunds) fail(`on state ${JSON.stringify(on)} != engine ${JSON.stringify(want.cards)} ${JSON.stringify(want.recycling)}`);
if (on.path === off.path || on.payoff === off.payoff) fail('hero chart did not change when toggled on');

await ev(`document.querySelector('[data-recycling=toggle]').click()`);
await until(`document.querySelector('figure.chart').dataset.chartMode === 'plain'`, 'plain mode');
const back = await snap();
if (JSON.stringify(back) !== JSON.stringify(off)) fail('toggling off did not restore the original chart');
console.log('ui recycling ok', JSON.stringify({ off: off.payoff, on: on.payoff, portfolio: on.portfolio }));
proc.kill(); ws.close(); process.exit(0);
