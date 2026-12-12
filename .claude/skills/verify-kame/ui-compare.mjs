// usage: node ui-compare.mjs <chrome> <base-url> <model.mjs> <profile-dir> <compare.mjs>
import { spawn } from 'node:child_process';
const [chrome, base, modelPath, profile, comparePath] = process.argv.slice(2);
const { compareScenarios } = await import(comparePath);
const { DEFAULT_INPUTS, todayLocal } = await import(modelPath);

const port = 9800 + Math.floor(Math.random() * 150);
const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-sandbox', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (m) => { console.error('FAIL:', m); proc.kill(); process.exit(1); };

const mk = async (name, inputs) => {
  const r = await fetch(`${base}/api/scenarios`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, inputs }) });
  if (r.status !== 201) fail(`create ${name}: ${r.status}`);
  return r.json();
};
const saved = [
  await mk('Cmp base', DEFAULT_INPUTS),
  await mk('Cmp cheap', { ...DEFAULT_INPUTS, ratePct: 4, offsetStart: 50000, frequency: 'fortnightly' }),
  await mk('Cmp short', { ...DEFAULT_INPUTS, termYears: 15, offsetContribution: 300 }),
];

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
const pick = (name) => ev(`document.querySelector('[data-compare-pick="${name}"]').click()`);
const count = (sel) => ev(`document.querySelectorAll('${sel}').length`);

await cdp('Page.navigate', { url: `${base}/` });
await until(`!!document.querySelector('[data-compare-pick="Cmp base"]')`, 'compare picks');
if (await count('[data-compare-line]') !== 0) fail('lines drawn before selecting');

await pick('Cmp base');
if (await count('[data-compare-line]') !== 0) fail('one scenario should not draw a comparison');
await pick('Cmp cheap');
await until(`document.querySelectorAll('[data-compare-line]').length === 2`, 'two lines');
await pick('Cmp short');
await until(`document.querySelectorAll('[data-compare-line]').length === 3`, 'three lines');
if (await count('[data-compare-legend]') !== 3) fail('legend entries != 3');
if (await count('[data-compare-row]') !== 3) fail('table rows != 3');

const dom = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('[data-compare-row]')].map((tr) => ({ name: tr.dataset.compareRow, payoff: tr.querySelector('[data-cell=payoff]').textContent, interest: tr.querySelector('[data-cell=interest]').textContent, saved: tr.querySelector('[data-cell=saved]').textContent })))`));
const money = (v) => `$${Math.round(v).toLocaleString('en-US')}`;
const want = compareScenarios(saved, todayLocal()).map((r) => ({ name: r.name, payoff: r.payoffDate, interest: money(r.totalInterest), saved: money(r.interestSaved) }));
if (JSON.stringify(dom) !== JSON.stringify(want)) fail(`table ${JSON.stringify(dom)} != engine ${JSON.stringify(want)}`);

await pick('Cmp short');
await until(`document.querySelectorAll('[data-compare-line]').length === 2`, 'two lines after untick');
console.log('ui compare ok', JSON.stringify(dom));
proc.kill(); ws.close(); process.exit(0);
