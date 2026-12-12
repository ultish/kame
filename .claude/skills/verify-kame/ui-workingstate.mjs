// usage: node ui-workingstate.mjs <chrome> <base-url> <model.mjs> <profile-dir> <db-path> <repo-root>
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const [chrome, base, modelPath, profile, dbPath, root] = process.argv.slice(2);
const Database = createRequire(`${root}/package.json`)('better-sqlite3');
const { todayLocal, buildView, DEFAULT_INPUTS, DEFAULT_RECYCLING } = await import(modelPath);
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
let n = 0; const waiting = new Map(); const errors = [];
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(m.params.exceptionDetails)); waiting.get(m.id)?.(m); };
const cdp = (method, params = {}) => new Promise((r) => { const id = ++n; waiting.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
await cdp('Runtime.enable');
await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
const ev = async (expression) => {
  const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails) fail(JSON.stringify(r.result.exceptionDetails));
  return r.result.result.value;
};
const until = async (expression, what) => {
  for (let i = 0; i < 60; i++) { if (await ev(expression)) return; await sleep(100); }
  fail(`timed out waiting for ${what}`);
};
const goto = async () => { await cdp('Page.navigate', { url: `${base}/` }); await sleep(300); await until(`!!document.querySelector('[data-card="years-saved"]') && !document.querySelector('main[data-restoring]')`, 'page restored'); };
const setField = (name, value) => ev(`(() => { const el = document.querySelector('[name="${name}"]'); el.focus(); const proto = el.tagName === 'SELECT' ? HTMLSelectElement : HTMLInputElement; Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, ${JSON.stringify(String(value))}); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); })()`);
const snap = () => ev(`JSON.stringify({ fields: Object.fromEntries([...document.querySelectorAll('form[aria-label="Loan and offset inputs"] [name]')].map((e) => [e.name, e.value])), recycleOn: document.querySelector('[data-recycling="toggle"]').checked, recycle: Object.fromEntries([...document.querySelectorAll('input[data-recycling]:not([data-recycling="toggle"])')].map((e) => [e.name, e.value])), mode: document.querySelector('figure.chart').dataset.chartMode, cards: ['payoff-date','years-saved','interest-saved'].map((k) => document.querySelector('[data-card="'+k+'"]').textContent), picked: document.querySelector('[data-tanuki-picked]')?.textContent ?? null, series: document.querySelectorAll('[data-series]').length })`).then(JSON.parse);
const api = (m) => fetch(`${base}/api/working-state`, { method: m });
const same = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${what}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`); };
const click = (sel) => ev(`(() => { document.activeElement?.blur(); document.querySelector('${sel}').click(); })()`);

await goto();
const defaults = await snap();
if (defaults.fields.principal !== '500000' || defaults.recycleOn) fail('no saved state should show defaults');
if ((await api('GET')).status !== 404) fail('GET should be 404 before any edit');

const chosen = { principal: 750000, ratePct: 4.5, termYears: 20, frequency: 'weekly', offsetStart: 60000, offsetContribution: 150 };
for (const [k, v] of Object.entries(chosen)) await setField(k, v);
await click('[data-recycling="toggle"]');
await setField('amountPerPeriod', 300); await setField('investmentReturn', 8); await setField('taxRate', 45);
const edited = await snap();
await sleep(1000);
await goto();
same(await snap(), edited, 'edits after reload');
const want = buildView({ ...DEFAULT_INPUTS, ...chosen }, { amountPerPeriod: 300, investmentReturn: 8, taxRate: 45 }, TODAY);
if ((await snap()).cards[1] !== want.cards.yearsSaved) fail('restored cards differ from engine');
if ((await snap()).mode !== 'recycling') fail('recycling mode not restored');

await click('[data-recycling="toggle"]');
await sleep(1000);
await goto();
if ((await snap()).recycleOn !== false) fail('toggle off is not restored');

await click('[data-tanuki="import"]');
await until(`document.querySelector('[name="principal"]').value === '600000'`, 'tanuki import applied');
await goto();
const imported = await snap();
if (imported.fields.principal !== '600000') fail('import was not saved immediately');
await click('[data-tanuki="import"]');
await until(`!!document.querySelector('[data-tanuki-strategy="abc"] button')`, 'strategy list');
await ev(`document.querySelector('[data-tanuki-strategy="abc"] button').click()`);
await click('[data-recycling="toggle"]');
const picked = await snap();
if (!picked.picked?.includes('Recycle 60k')) fail('picked strategy not shown');
await sleep(1200);
await goto();
same(await snap(), picked, 'picked strategy after reload');

await fetch(`${base}/api/scenarios`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'kept', inputs: chosen }) });
const db = new Database(dbPath);
db.prepare('update working_state set state = ?').run('{corrupt');
await goto();
same((await snap()).fields, defaults.fields, 'corrupt record shows defaults');
db.prepare('update working_state set state = ?, version = 99').run('{}');
await goto();
same((await snap()).fields, defaults.fields, 'unknown version shows defaults');
if (errors.length) fail(`page errors: ${errors}`);

await setField('principal', 910000);
await sleep(1000);
await click('[data-working-state="reset"]');
await until(`document.querySelector('[name="principal"]').value === '500000'`, 'reset shows defaults');
await sleep(1000);
if ((await api('GET')).status !== 404) fail('reset must leave no saved state (autosave must not rewrite defaults)');
if (db.prepare('select count(*) c from working_state').get().c !== 0) fail('row remains');
await goto();
same(await snap(), defaults, 'reload after reset');
const list = await (await fetch(`${base}/api/scenarios`)).json();
if (list.length !== 1 || list[0].name !== 'kept') fail('scenarios changed');
db.close();
console.log('working state ui ok');
proc.kill(); ws.close(); process.exit(0);
