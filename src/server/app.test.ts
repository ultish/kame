import { mkdtempSync, rmSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, test } from 'vitest';
import Database from 'better-sqlite3';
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
  const STATE = {
    version: 1,
    state: {
      inputs: INPUTS,
      recycleOn: true,
      recycle: { amountPerPeriod: 250, investmentReturn: 8, taxRate: 45 },
      strategy: { id: 'abc', label: 'Recycle 60k' },
    },
  };

  test('GET is 404 until something is saved', async () => {
    const { base } = await start();
    expect((await send(base, 'GET', '/api/working-state')).status).toBe(404);
  });

  test('PUT stores one record, GET returns it, a second PUT replaces it', async () => {
    const { base } = await start();
    const put = await send(base, 'PUT', '/api/working-state', STATE);
    expect(put.status).toBe(200);
    const got = await (await send(base, 'GET', '/api/working-state')).json();
    expect(got.version).toBe(1);
    expect(got.state).toEqual(STATE.state);
    const next = { ...STATE, state: { ...STATE.state, recycleOn: false } };
    await send(base, 'PUT', '/api/working-state', next);
    expect((await (await send(base, 'GET', '/api/working-state')).json()).state.recycleOn).toBe(false);
  });

  test('DELETE clears it and is idempotent', async () => {
    const { base } = await start();
    await send(base, 'PUT', '/api/working-state', STATE);
    expect((await send(base, 'DELETE', '/api/working-state')).status).toBe(204);
    expect((await send(base, 'GET', '/api/working-state')).status).toBe(404);
    expect((await send(base, 'DELETE', '/api/working-state')).status).toBe(204);
  });

  test('PUT rejects a bad body and keeps the earlier record', async () => {
    const { base } = await start();
    await send(base, 'PUT', '/api/working-state', STATE);
    for (const bad of [{ ...STATE, version: 2 }, { version: 1, state: { ...STATE.state, inputs: { ...INPUTS, principal: 'x' } } }, 'junk', { version: 1 }]) {
      expect((await send(base, 'PUT', '/api/working-state', bad)).status).toBe(400);
    }
    expect((await (await send(base, 'GET', '/api/working-state')).json()).state.inputs.principal).toBe(650_000);
  });

  test('GET treats a corrupt or unknown-version stored row as missing', async () => {
    const { base, dbPath } = await start();
    await send(base, 'PUT', '/api/working-state', STATE);
    const db = new Database(dbPath);
    db.prepare('update working_state set state = ?').run('{not json');
    expect((await send(base, 'GET', '/api/working-state')).status).toBe(404);
    db.prepare('update working_state set state = ?, version = 0').run('{}');
    expect((await send(base, 'GET', '/api/working-state')).status).toBe(404);
    db.close();
  });

  test('lives in the same sqlite file as scenarios and leaves them alone', async () => {
    const { base, dbPath } = await start();
    await send(base, 'POST', '/api/scenarios', { name: 'keep', inputs: INPUTS });
    await send(base, 'PUT', '/api/working-state', STATE);
    await send(base, 'DELETE', '/api/working-state');
    expect((await (await send(base, 'GET', '/api/scenarios')).json()).length).toBe(1);
    const db = new Database(dbPath, { readonly: true });
    const tables = (db.prepare("select name from sqlite_master where type='table'").all() as { name: string }[]).map((t) => t.name);
    db.close();
    expect(tables).toEqual(expect.arrayContaining(['scenarios', 'working_state']));
  });
});
