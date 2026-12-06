import { createServer as createHttp, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createTanukiAdapter } from './tanuki';
import { createServer } from './app';

const FINANCES = {
  version: 1,
  loan: { balance: 600000, annualRate: 0.06, offsetBalance: 50000, remainingYears: 25, interestOnly: false },
  people: [],
};
const STRATEGY = {
  id: 'abc',
  label: 'Recycle 60k',
  scenarioLabel: 'Custom',
  startDate: '2027-01-01',
  horizonYears: 2,
  allocation: { offset: 40000, debt_recycle_you_growth: 60000 },
  debtRecycledAmount: 60000,
  investmentLoanRate: null,
  targets: { months: 24, final: { date: '2028-12-01', netWealth: 43041.27, homeLoan: 491642.78 } },
};

const stops: Array<() => void> = [];
afterEach(() => stops.splice(0).forEach((s) => s()));

type Handler = (url: string, auth: string | undefined) => { status: number; body: unknown };

async function stub(handler: Handler): Promise<string> {
  const server: Server = createHttp((req, res) => {
    const r = handler(req.url ?? '', req.headers.authorization);
    res.writeHead(r.status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(r.body));
  });
  await new Promise<void>((r) => server.listen(0, r));
  stops.push(() => server.close());
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const ok: Handler = (url) => {
  if (url === '/api/health') return { status: 200, body: { ok: true, service: 'tanuki' } };
  if (url === '/api/v1/finances') return { status: 200, body: FINANCES };
  if (url === '/api/v1/strategies') return { status: 200, body: { version: 1, strategies: [STRATEGY] } };
  return { status: 404, body: {} };
};

test('status is unavailable when no base URL is configured', async () => {
  expect(await createTanukiAdapter({ baseUrl: undefined }).status()).toEqual({ available: false });
});

test('status is unavailable when tanuki refuses connections', async () => {
  const base = await stub(ok);
  stops.pop()!();
  expect(await createTanukiAdapter({ baseUrl: base, timeoutMs: 500 }).status()).toEqual({ available: false });
});

test('status is unavailable when tanuki hangs past the timeout', async () => {
  const server = createHttp(() => {});
  await new Promise<void>((r) => server.listen(0, r));
  stops.push(() => server.closeAllConnections() ?? server.close());
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const t0 = Date.now();
  expect(await createTanukiAdapter({ baseUrl, timeoutMs: 200 }).status()).toEqual({ available: false });
  expect(Date.now() - t0).toBeLessThan(2000);
});

test('status is available when tanuki answers health', async () => {
  const baseUrl = await stub(ok);
  expect(await createTanukiAdapter({ baseUrl }).status()).toEqual({ available: true });
});

test('import maps finances to kame inputs and lists strategies', async () => {
  const baseUrl = await stub(ok);
  const r = await createTanukiAdapter({ baseUrl }).importData();
  expect(r.available).toBe(true);
  if (!r.available) return;
  expect(r.inputs).toMatchObject({
    principal: 600000,
    ratePct: 6,
    termYears: 25,
    frequency: 'monthly',
    offsetStart: 50000,
    offsetContribution: 0,
  });
  expect(r.repayment.frequency).toBe('monthly');
  // 600k at 6% over 25 years, monthly: standard amortisation payment
  expect(r.repayment.amount).toBeCloseTo(3865.81, 2);
  expect(r.strategies).toEqual([
    {
      id: 'abc',
      label: 'Recycle 60k',
      startDate: '2027-01-01',
      horizonYears: 2,
      debtRecycledAmount: 60000,
      allocation: { offset: 40000, debt_recycle_you_growth: 60000 },
      finalNetWealth: 43041.27,
      isDebtRecycling: true,
    },
  ]);
});

test('zero rate loan repays principal evenly', async () => {
  const baseUrl = await stub((u) =>
    u === '/api/v1/finances'
      ? { status: 200, body: { ...FINANCES, loan: { ...FINANCES.loan, balance: 120000, annualRate: 0, remainingYears: 10 } } }
      : ok(u, undefined),
  );
  const r = await createTanukiAdapter({ baseUrl }).importData();
  expect(r.available && r.repayment.amount).toBe(1000);
});

test('sends bearer token when configured', async () => {
  const seen: Array<string | undefined> = [];
  const baseUrl = await stub((u, a) => {
    seen.push(a);
    return ok(u, a);
  });
  await createTanukiAdapter({ baseUrl, token: 's3' }).importData();
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.every((a) => a === 'Bearer s3')).toBe(true);
});

test.each([
  ['401', () => ({ status: 401, body: { error: 'x' } })],
  ['wrong version', () => ({ status: 200, body: { version: 2 } })],
  ['malformed body', () => ({ status: 200, body: { version: 1, loan: 'nope' } })],
])('import is unavailable on %s', async (_n, bad) => {
  const baseUrl = await stub((u) => (u === '/api/v1/finances' ? bad() : ok(u, undefined)));
  expect(await createTanukiAdapter({ baseUrl }).importData()).toEqual({ available: false });
});

async function boot(tanukiUrl: string | undefined) {
  const dir = mkdtempSync(join(tmpdir(), 'kame-tanuki-'));
  mkdirSync(join(dir, 'client'));
  const { server, close } = createServer({
    dbPath: join(dir, 'kame.db'),
    clientDir: join(dir, 'client'),
    tanuki: createTanukiAdapter({ baseUrl: tanukiUrl, timeoutMs: 500 }),
  });
  await new Promise<void>((r) => server.listen(0, r));
  stops.push(() => {
    close();
    rmSync(dir, { recursive: true, force: true });
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

test('GET /api/tanuki/status over HTTP', async () => {
  const down = await boot(undefined);
  const r = await fetch(`${down}/api/tanuki/status`);
  expect(r.status).toBe(200);
  expect(await r.json()).toEqual({ available: false });
  const up = await boot(await stub(ok));
  expect(await (await fetch(`${up}/api/tanuki/status`)).json()).toEqual({ available: true });
});

test('GET /api/tanuki/import returns 503 when down and leaves the rest working', async () => {
  const base = await boot(undefined);
  const r = await fetch(`${base}/api/tanuki/import`);
  expect(r.status).toBe(503);
  expect(await r.json()).toEqual({ available: false });
  expect((await fetch(`${base}/api/health`)).status).toBe(200);
  expect(await (await fetch(`${base}/api/scenarios`)).json()).toEqual([]);
});

test('GET /api/tanuki/import returns mapped data over HTTP', async () => {
  const base = await boot(await stub(ok));
  const r = await fetch(`${base}/api/tanuki/import`);
  expect(r.status).toBe(200);
  const body = await r.json();
  expect(body.inputs.principal).toBe(600000);
  expect(body.strategies).toHaveLength(1);
});

async function bootFromEnv(env: Record<string, string>) {
  const keys = ['TANUKI_URL', 'TANUKI_API_TOKEN', 'ECOSYSTEM_TANUKI_URL', 'ECOSYSTEM_RISU_URL'];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  keys.forEach((k) => delete process.env[k]);
  Object.assign(process.env, env);
  const dir = mkdtempSync(join(tmpdir(), 'kame-tanuki-env-'));
  mkdirSync(join(dir, 'client'));
  const { server, close } = createServer({ dbPath: join(dir, 'kame.db'), clientDir: join(dir, 'client') });
  keys.forEach((k) => (saved[k] === undefined ? delete process.env[k] : (process.env[k] = saved[k])));
  await new Promise<void>((r) => server.listen(0, r));
  stops.push(() => {
    close();
    rmSync(dir, { recursive: true, force: true });
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

test.each([
  ['TANUKI_URL alone', (u: string) => ({ TANUKI_URL: u })],
  ['ECOSYSTEM_TANUKI_URL alone', (u: string) => ({ ECOSYSTEM_TANUKI_URL: u })],
])('%s drives both the import and the nav status dot', async (_n, env) => {
  const tanuki = await stub(ok);
  const base = await bootFromEnv(env(tanuki));
  expect(await (await fetch(`${base}/api/tanuki/status`)).json()).toEqual({ available: true });
  const imp = await (await fetch(`${base}/api/tanuki/import`)).json();
  expect(imp.available).toBe(true);
  expect(imp.inputs.principal).toBe(FINANCES.loan.balance);
  expect((await (await fetch(`${base}/api/ecosystem-status`)).json()).tanuki).toBe('up');
});

test('TANUKI_API_TOKEN from env is sent to tanuki', async () => {
  const tanuki = await stub((u, auth) => (auth === 'Bearer s3cret' ? ok(u, auth) : { status: 401, body: {} }));
  const base = await bootFromEnv({ TANUKI_URL: tanuki, TANUKI_API_TOKEN: 's3cret' });
  expect((await (await fetch(`${base}/api/tanuki/import`)).json()).available).toBe(true);
});
