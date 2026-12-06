import { mkdtempSync, rmSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, test } from 'vitest';
import { createServer } from './app';

const cleanups: Array<() => void> = [];
afterEach(() => cleanups.splice(0).forEach((c) => c()));

function start() {
  const dir = mkdtempSync(join(tmpdir(), 'kame-test-'));
  const clientDir = join(dir, 'client');
  mkdirSync(clientDir);
  writeFileSync(join(clientDir, 'index.html'), '<title>kame</title>');
  const dbPath = join(dir, 'nested', 'kame.db');
  const { server, close } = createServer({ dbPath, clientDir });
  return new Promise<{ base: string; dbPath: string }>((resolve) => {
    server.listen(0, () => {
      cleanups.push(() => {
        close();
        rmSync(dir, { recursive: true, force: true });
      });
      resolve({ base: `http://localhost:${(server.address() as AddressInfo).port}`, dbPath });
    });
  });
}

test('/api/health returns 200 JSON and creates the sqlite file', async () => {
  const { base, dbPath } = await start();
  const res = await fetch(`${base}/api/health`);
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toContain('application/json');
  expect(await res.json()).toEqual({ status: 'ok', db: 'ok' });
  expect(existsSync(dbPath)).toBe(true);
});

test('/ serves the client index', async () => {
  const { base } = await start();
  const res = await fetch(`${base}/`);
  expect(res.status).toBe(200);
  expect(await res.text()).toContain('<title>kame</title>');
});

test('unknown /api path is 404 JSON', async () => {
  const { base } = await start();
  const res = await fetch(`${base}/api/nope`);
  expect(res.status).toBe(404);
});

const INPUTS = {
  principal: 650_000,
  ratePct: 5.5,
  termYears: 25,
  frequency: 'fortnightly',
  offsetStart: 40_000,
  offsetContribution: 200,
};

function send(base: string, method: string, path: string, body?: unknown) {
  return fetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe('scenarios api', () => {
  test('POST then GET list returns the saved scenario', async () => {
    const { base } = await start();
    const created = await send(base, 'POST', '/api/scenarios', { name: 'Base', inputs: INPUTS });
    expect(created.status).toBe(201);
    const made = await created.json();
    expect(made).toMatchObject({ name: 'Base', inputs: INPUTS });
    expect(typeof made.id).toBe('number');
    expect(Date.parse(made.createdAt)).not.toBeNaN();
    expect(Date.parse(made.updatedAt)).not.toBeNaN();

    const list = await (await fetch(`${base}/api/scenarios`)).json();
    expect(list).toEqual([made]);
    const one = await fetch(`${base}/api/scenarios/${made.id}`);
    expect(one.status).toBe(200);
    expect(await one.json()).toEqual(made);
  });

  test('scenarios persist across a server restart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'kame-test-'));
    const clientDir = join(dir, 'client');
    mkdirSync(clientDir);
    const dbPath = join(dir, 'kame.db');
    const boot = () =>
      new Promise<{ base: string; stop: () => void }>((resolve) => {
        const { server, close } = createServer({ dbPath, clientDir });
        server.listen(0, () => resolve({ base: `http://localhost:${(server.address() as AddressInfo).port}`, stop: close }));
      });
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
    const first = await boot();
    await send(first.base, 'POST', '/api/scenarios', { name: 'Keep', inputs: INPUTS });
    first.stop();
    const second = await boot();
    cleanups.push(second.stop);
    const list = await (await fetch(`${second.base}/api/scenarios`)).json();
    expect(list.map((s: { name: string }) => s.name)).toEqual(['Keep']);
    expect(list[0].inputs).toEqual(INPUTS);
  });

  test('PUT updates name and inputs, DELETE removes', async () => {
    const { base } = await start();
    const made = await (await send(base, 'POST', '/api/scenarios', { name: 'A', inputs: INPUTS })).json();
    const next = { ...INPUTS, principal: 700_000 };
    const put = await send(base, 'PUT', `/api/scenarios/${made.id}`, { name: 'B', inputs: next });
    expect(put.status).toBe(200);
    const updated = await put.json();
    expect(updated).toMatchObject({ id: made.id, name: 'B', inputs: next, createdAt: made.createdAt });
    expect(await (await fetch(`${base}/api/scenarios/${made.id}`)).json()).toEqual(updated);

    const del = await send(base, 'DELETE', `/api/scenarios/${made.id}`);
    expect(del.status).toBe(204);
    expect((await fetch(`${base}/api/scenarios/${made.id}`)).status).toBe(404);
    expect(await (await fetch(`${base}/api/scenarios`)).json()).toEqual([]);
  });

  test('unknown ids return 404 for GET, PUT and DELETE', async () => {
    const { base } = await start();
    expect((await fetch(`${base}/api/scenarios/999`)).status).toBe(404);
    expect((await send(base, 'PUT', '/api/scenarios/999', { name: 'x', inputs: INPUTS })).status).toBe(404);
    expect((await send(base, 'DELETE', '/api/scenarios/999')).status).toBe(404);
  });

  test('rejects bad bodies with 400 and stores nothing', async () => {
    const { base } = await start();
    const bad = [
      { name: '', inputs: INPUTS },
      { name: 'x' },
      { name: 'x', inputs: { ...INPUTS, frequency: 'daily' } },
      { name: 'x', inputs: { ...INPUTS, principal: 'lots' } },
    ];
    for (const body of bad) expect((await send(base, 'POST', '/api/scenarios', body)).status).toBe(400);
    const raw = await fetch(`${base}/api/scenarios`, { method: 'POST', body: '{nope' });
    expect(raw.status).toBe(400);
    expect(await (await fetch(`${base}/api/scenarios`)).json()).toEqual([]);
  });
});

describe('working state', () => {
  const state = {
    inputs: { principal: 650000, ratePct: 5.5, termYears: 25, frequency: 'weekly', offsetStart: 20000, offsetContribution: 150 },
    recycling: { on: true, amountPerPeriod: 2500, investmentReturn: 8, taxRate: 30 },
    strategy: { id: 'abc', label: 'Recycle 60k' },
  };
  const put = (base: string, body: unknown) =>
    fetch(`${base}/api/working-state`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  test('GET is 404 when nothing is stored', async () => {
    const { base } = await start();
    expect((await fetch(`${base}/api/working-state`)).status).toBe(404);
  });

  test('PUT then GET round-trips inputs, recycling and strategy, and a later PUT replaces it', async () => {
    const { base } = await start();
    expect((await put(base, state)).status).toBe(200);
    const got = await fetch(`${base}/api/working-state`);
    expect(got.status).toBe(200);
    expect(await got.json()).toEqual(state);
    const next = { ...state, strategy: null, recycling: { ...state.recycling, on: false } };
    await put(base, next);
    expect(await (await fetch(`${base}/api/working-state`)).json()).toEqual(next);
  });

  test('state survives a server restart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'kame-ws-'));
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
    const run = async (fn: (base: string) => Promise<void>) => {
      const { server, close } = createServer({ dbPath: join(dir, 'kame.db'), clientDir: dir });
      await new Promise<void>((r) => server.listen(0, r));
      try {
        await fn(`http://localhost:${(server.address() as AddressInfo).port}`);
      } finally {
        close();
      }
    };
    await run(async (base) => void (await put(base, state)));
    await run(async (base) => expect(await (await fetch(`${base}/api/working-state`)).json()).toEqual(state));
  });

  test('DELETE clears it and leaves named scenarios alone', async () => {
    const { base } = await start();
    const sc = await fetch(`${base}/api/scenarios`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'keep', inputs: state.inputs }),
    });
    expect(sc.status).toBe(201);
    await put(base, state);
    expect((await fetch(`${base}/api/working-state`, { method: 'DELETE' })).status).toBe(204);
    expect((await fetch(`${base}/api/working-state`)).status).toBe(404);
    const list = (await (await fetch(`${base}/api/scenarios`)).json()) as Array<{ name: string }>;
    expect(list.map((s) => s.name)).toEqual(['keep']);
    expect((await fetch(`${base}/api/working-state`, { method: 'DELETE' })).status).toBe(204);
  });

  test('PUT leaves scenarios out of it and rejects malformed bodies', async () => {
    const { base } = await start();
    await put(base, state);
    expect(await (await fetch(`${base}/api/scenarios`)).json()).toEqual([]);
    for (const bad of [{}, { ...state, inputs: { ...state.inputs, frequency: 'daily' } }, { ...state, recycling: { on: 'yes' } }, { ...state, strategy: { id: 3 } }]) {
      expect((await put(base, bad)).status).toBe(400);
    }
    expect(await (await fetch(`${base}/api/working-state`)).json()).toEqual(state);
  });
});
