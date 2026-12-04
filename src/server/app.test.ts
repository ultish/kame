import { mkdtempSync, rmSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, test } from 'vitest';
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
