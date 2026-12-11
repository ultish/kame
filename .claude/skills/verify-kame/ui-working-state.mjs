// usage: node ui-working-state.mjs <chrome> <base-url> <profile-dir>
import { spawn } from 'node:child_process';
const [chrome, base, profile] = process.argv.slice(2);

const port = 9950 + Math.floor(Math.random() * 150);
const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' });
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
await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
const stored = async () => { const r = await fetch(`${base}/api/working-state`, { headers: { connection: 'close' } }); return r.status === 200 ? r.json() : r.status; };
const field = (name) => `document.querySelector('form [name=${name}]').value`;
const typeInto = (name, v) => ev(`(()=>{const i=document.querySelector('form [name=${name}]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'${v}');i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
const load = async () => { await cdp('Page.navigate', { url: `${base}/` }); await sleep(400); await until(`!!document.querySelector('form [name=principal]')`, 'form'); };

if ((await stored()) !== 404) fail('working state should start empty (404)');
await load();
if ((await ev(field('principal'))) !== '500000') fail('default principal is not 500000');

for (const v of ['610000', '630000', '650000']) { await typeInto('principal', v); await sleep(60); }
await sleep(150);
if ((await stored()) !== 404) fail('autosave fired on keystrokes instead of waiting for the debounce');
await sleep(1200);
const s1 = await stored();
if (s1.state?.inputs?.principal !== 650000) fail(`debounced save missing: ${JSON.stringify(s1)}`);
await load();
if ((await ev(field('principal'))) !== '650000') fail('reload lost the changed principal');

await until(`!!document.querySelector('[data-tanuki="import"]')`, 'import control');
await ev(`document.querySelector('[data-tanuki="import"]').click()`);
await sleep(200);
const s2 = await stored();
if (s2.state?.inputs?.principal !== 600000 || s2.state?.inputs?.termYears !== 25) fail(`import was not saved immediately: ${JSON.stringify(s2)}`);
await until(`!!document.querySelector('[data-tanuki-strategy="abc"] button')`, 'strategy list');
await sleep(800);
if ((await stored()).state?.strategy) fail('strategy stored before it was picked');
await ev(`document.querySelector('[data-tanuki-strategy="abc"] button').click()`);
await sleep(200);
const s3 = await stored();
if (s3.state?.strategy?.id !== 'abc') fail(`picked strategy was not saved immediately: ${JSON.stringify(s3)}`);
await ev(`document.querySelector('[data-recycling=toggle]').click()`);
await sleep(1200);
await load();
if ((await ev(field('principal'))) !== '600000' || (await ev(field('termYears'))) !== '25' || (await ev(field('offsetStart'))) !== '50000') fail('reload lost the imported values');
if (!(await ev(`document.querySelector('[data-recycling=toggle]').checked`))) fail('reload lost the recycling toggle');
if ((await ev(`document.querySelector('[data-recycling=amountPerPeriod]').value`)) !== '2500') fail('reload lost the recycling amount');
if (!(await ev(`document.querySelector('[data-tanuki-picked]')?.textContent.includes('Recycle 60k')`))) fail('reload lost the picked strategy');

await until(`!!document.querySelector('[data-working-state="reset"]')`, 'reset button');
await ev(`document.querySelector('[data-working-state="reset"]').click()`);
await sleep(300);
if ((await stored()) !== 404) fail('reset did not clear the stored state');
if ((await ev(field('principal'))) !== '500000' || (await ev(`document.querySelector('[data-recycling=toggle]').checked`))) fail('reset did not restore defaults');
await sleep(1000);
await load();
if ((await ev(field('principal'))) !== '500000' || (await ev(field('termYears'))) !== '30' || (await ev(`document.querySelector('[data-recycling=toggle]').checked`))) fail('reload after reset did not show defaults');
if ((await stored()) !== 404) fail('reset state was re-saved');
// Clearing a field: it stays empty while focused, charts and cards stay, nothing junk is stored; blur normalises.
const fields = ['principal', 'ratePct', 'termYears', 'offsetStart', 'offsetContribution'];
const settled = async () => { await sleep(1000); };
for (const name of fields) {
  const before = await ev(field(name));
  await ev(`document.querySelector('form [name=${name}]').focus()`);
  await typeInto(name, '');
  await settled();
  if ((await ev(field(name))) !== '') fail(`${name} snapped back while focused and empty`);
  if (!(await ev(`!!document.querySelector('[data-card="payoff-date"]') && !!document.querySelector('svg') && !document.querySelector('[role=alert]')`))) fail(`${name}: cleared field broke the cards or chart`);
  const mid = await stored();
  if (mid !== 404 && mid.state && Object.values(mid.state.inputs).some((v) => v === '' || (typeof v === 'number' && !Number.isFinite(v)))) fail(`${name}: junk persisted ${JSON.stringify(mid)}`);
  await typeInto(name, '7');
  await ev(`document.querySelector('form [name=${name}]').blur()`);
  await sleep(100);
  if ((await ev(field(name))) !== '7') fail(`${name}: typed number after clearing was not kept`);
  await typeInto(name, before);
}
await ev(`document.querySelector('form [name=offsetContribution]').focus()`);
await typeInto('offsetContribution', '');
await ev(`document.querySelector('form [name=offsetContribution]').blur()`);
await sleep(100);
if ((await ev(field('offsetContribution'))) === '') fail('blurring an empty field left it empty');
console.log('ui working-state ok');
proc.kill(); ws.close(); process.exit(0);
