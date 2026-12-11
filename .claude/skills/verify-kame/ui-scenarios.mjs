// usage: node ui-scenarios.mjs <chrome> <base-url> <model.mjs> <profile-dir>
import { spawn } from 'node:child_process';
const [chrome, base, modelPath, profile] = process.argv.slice(2);
const { todayLocal, buildView, DEFAULT_INPUTS } = await import(modelPath);
const TODAY = todayLocal();

const port = 9300 + Math.floor(Math.random() * 500);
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
const goto = async (url) => { await cdp('Page.navigate', { url }); await sleep(300); await until(`!!document.querySelector('[data-card="years-saved"]')`, 'page render'); };
const setField = (name, value) => ev(`(() => { const el = document.querySelector('[name="${name}"]'); const proto = el.tagName === 'SELECT' ? HTMLSelectElement : HTMLInputElement; Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, ${JSON.stringify(String(value))}); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); })()`);
const snapshot = () => ev(`JSON.stringify({ fields: Object.fromEntries([...document.querySelectorAll('form[aria-label="Loan and offset inputs"] [name]')].map((e) => [e.name, e.value])), cards: ['payoff-date','years-saved','interest-saved'].map((k) => document.querySelector('[data-card="'+k+'"]').textContent), lines: document.querySelectorAll('[data-series]').length })`).then(JSON.parse);

await goto(`${base}/`);
const chosen = { principal: 750000, ratePct: 4.5, termYears: 20, frequency: 'weekly', offsetStart: 60000, offsetContribution: 150 };
for (const [k, v] of Object.entries(chosen)) await setField(k, v);
const before = await snapshot();
const want = buildView({ ...DEFAULT_INPUTS, ...chosen }, null, TODAY).cards;
if (before.cards[1] !== want.yearsSaved) fail(`cards before save ${before.cards} != ${want.yearsSaved}`);

await setField('scenarioName', 'UI drive');
await ev(`document.querySelector('[data-scenario="save"]').click()`);
await until(`[...document.querySelectorAll('[data-scenario="select"] option')].some((o) => o.textContent.includes('UI drive'))`, 'saved scenario in picker');

await sleep(800);
await ev(`document.querySelector('[data-working-state="reset"]').click()`);
await sleep(500);
await goto(`${base}/`);
const fresh = await snapshot();
if (fresh.fields.principal !== '500000') fail(`fresh page should show defaults, got ${fresh.fields.principal}`);
await until(`[...document.querySelectorAll('[data-scenario="select"] option')].some((o) => o.textContent.includes('UI drive'))`, 'picker after reload');
await ev(`(() => { const s = document.querySelector('[data-scenario="select"]'); const o = [...s.options].find((o) => o.textContent.includes('UI drive')); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, o.value); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
await ev(`document.querySelector('[data-scenario="load"]').click()`);
await until(`document.querySelector('[name="principal"]').value === '750000'`, 'form restored');
const after = await snapshot();
if (JSON.stringify(after) !== JSON.stringify(before)) fail(`after load ${JSON.stringify(after)} != before ${JSON.stringify(before)}`);
if (after.lines !== 3) fail(`chart series count ${after.lines}`);
console.log('ui save/load ok', JSON.stringify(after.cards));
proc.kill(); ws.close(); process.exit(0);
