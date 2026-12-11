// usage: node ui-tanuki.mjs <chrome> <base-url> <model.mjs> <profile-dir> <up|down>
import { spawn } from 'node:child_process';
const [chrome, base, modelPath, profile, mode] = process.argv.slice(2);
const { todayLocal, buildView, DEFAULT_INPUTS, DEFAULT_RECYCLING } = await import(modelPath);
const TODAY = todayLocal();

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
  for (let i = 0; i < 50; i++) { if (await ev(expression)) return; await sleep(100); }
  fail(`timed out waiting for ${what}`);
};

await cdp('Page.navigate', { url: `${base}/` });
await until(`!!document.querySelector('form [name=principal]')`, 'form');
await sleep(600);
const field = (n) => `document.querySelector('form [name=${n}]').value`;
const fields = () => ev(`JSON.stringify({principal:+${field('principal')},ratePct:+${field('ratePct')},termYears:+${field('termYears')},frequency:${field('frequency')},offsetStart:+${field('offsetStart')},offsetContribution:+${field('offsetContribution')}})`).then(JSON.parse);

if (mode === 'down') {
  if (await ev(`!!document.querySelector('[data-tanuki="import"]:not([disabled])')`)) fail('import control enabled while tanuki is down');
  if (await ev(`!!document.querySelector('[role=alert]') || /error|fail/i.test(document.querySelector('[data-tanuki-panel]')?.textContent ?? '')`)) fail('error shown while tanuki is down');
  await ev(`(()=>{const i=document.querySelector('form [name=principal]');const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;s.call(i,'300000');i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await sleep(300);
  const want = buildView({ ...DEFAULT_INPUTS, principal: 300000 }, null, TODAY).cards;
  const got = await ev(`document.querySelector('[data-card=payoff-date]').textContent`);
  if (got !== want.payoffDate) fail(`manual entry broken: ${got} != ${want.payoffDate}`);
  console.log('ui tanuki down ok');
  proc.kill(); ws.close(); process.exit(0);
}

await until(`!!document.querySelector('[data-tanuki="import"]')`, 'import control');
await ev(`document.querySelector('[data-tanuki="import"]').click()`);
await until(`document.querySelector('form [name=principal]').value === '600000'`, 'imported principal');
const f = await fields();
const imported = { principal: 600000, ratePct: 6, termYears: 25, frequency: 'monthly', offsetStart: 50000, offsetContribution: 0 };
if (JSON.stringify(f) !== JSON.stringify(imported)) fail(`fields ${JSON.stringify(f)} != ${JSON.stringify(imported)}`);
const want = buildView(imported, null, TODAY).cards;
const cards = await ev(`JSON.stringify({p:document.querySelector('[data-card=payoff-date]').textContent,y:document.querySelector('[data-card=years-saved]').textContent,i:document.querySelector('[data-card=interest-saved]').textContent})`).then(JSON.parse);
if (cards.p !== want.payoffDate || cards.y !== want.yearsSaved || cards.i !== want.interestSaved) fail(`cards ${JSON.stringify(cards)} != ${JSON.stringify(want)}`);
const wantPath = await ev(`document.querySelector('[data-series=with-offset]').getAttribute('d')`);
if (!wantPath) fail('no chart path');

const rows = await ev(`document.querySelectorAll('[data-tanuki-strategy]').length`);
if (rows !== 1) fail(`expected 1 strategy, got ${rows}`);
if (await ev(`!!document.querySelector('[data-tanuki-panel] input, [data-tanuki-panel] textarea')`)) fail('strategy list is not read-only');
await ev(`document.querySelector('[data-tanuki-strategy="abc"] button').click()`);
await sleep(300);
if (await ev(`document.querySelector('[data-recycling=toggle]').checked`)) fail('picking a strategy enabled the toggle');
if (await ev(`document.querySelector('figure.chart').dataset.chartMode`) !== 'plain') fail('chart left plain mode');
await ev(`document.querySelector('[data-recycling=toggle]').click()`);
await until(`!!document.querySelector('[data-recycling=amountPerPeriod]')`, 'recycling fields');
const amt = await ev(`+document.querySelector('[data-recycling=amountPerPeriod]').value`);
if (amt !== 2500) fail(`amountPerPeriod ${amt} != 2500`);
const rcInputs = { ...imported };
const rcWant = buildView(rcInputs, { ...DEFAULT_RECYCLING, amountPerPeriod: 2500 }, TODAY);
const probe = () => ev(`JSON.stringify({ figs: [...document.querySelectorAll('[data-rc-chart]')].map((f) => f.dataset.rcChart), interest: document.querySelector('[data-card=investment-interest]')?.textContent, net: document.querySelector('[data-card=net-position]')?.textContent, portfolio: document.querySelector('[data-card=portfolio]')?.textContent, last: document.querySelector('[data-rc-chart=balances] tbody tr:last-child [data-rc-cell=portfolio]')?.textContent })`).then(JSON.parse);
const rc = await probe();
if (JSON.stringify(rc.figs) !== '["balances","flows","net"]') fail(`tanuki strategy did not drive the recycling charts: ${JSON.stringify(rc)}`);
if (rc.interest !== rcWant.recycling.investmentInterest || rc.net !== rcWant.recycling.netPosition || rc.portfolio !== rcWant.recycling.portfolioValue || rc.last !== rcWant.recycling.portfolioValue) fail(`recycling cards ${JSON.stringify(rc)} != ${JSON.stringify(rcWant.recycling)}`);
console.log('ui tanuki up ok', JSON.stringify({ cards, amt }));
proc.kill(); ws.close(); process.exit(0);
