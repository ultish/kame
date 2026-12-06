import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { createServer as createHttp, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, test } from 'vitest';
import { createServer } from './app';
import { ecosystemUrlsFromEnv } from './ecosystem';

const cleanups: Array<() => void> = [];
afterEach(() => cleanups.splice(0).forEach((c) => c()));

const listen = (s: Server) =>
  new Promise<number>((resolve) => s.listen(0, () => resolve((s.address() as AddressInfo).port)));

async function stub(status: number) {
  const s = createHttp((req, res) => {
    res.writeHead(req.url === '/api/health' ? status : 404, { 'content-type': 'application/json' });
    res.end('{}');
  });
  const port = await listen(s);
  cleanups.push(() => s.close());
  return `http://127.0.0.1:${port}`;
}

async function freeDeadUrl() {
  const s = createHttp();
  const port = await listen(s);
  await new Promise((r) => s.close(r));
  return `http://127.0.0.1:${port}`;
}

async function startKame(ecosystem: { risu: string; tanuki: string }, timeoutMs?: number) {
  const dir = mkdtempSync(join(tmpdir(), 'kame-eco-'));
  mkdirSync(join(dir, 'client'));
  writeFileSync(join(dir, 'client', 'index.html'), 'x');
  const { server, close } = createServer({ dbPath: join(dir, 'k.db'), clientDir: join(dir, 'client'), ecosystem, ecosystemTimeoutMs: timeoutMs });
  const port = await listen(server);
  cleanups.push(() => {
    close();
    rmSync(dir, { recursive: true, force: true });
  });
  return `http://localhost:${port}`;
}

test('/api/ecosystem-status reports a live sibling up and a stopped one down', async () => {
  const up = await stub(200);
  const dead = await freeDeadUrl();
  const base = await startKame({ risu: up, tanuki: dead });
  const res = await fetch(`${base}/api/ecosystem-status`);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ risu: 'up', tanuki: 'down' });
  expect((await fetch(`${base}/api/health`)).status).toBe(200);
});

test('a sibling answering 500 is down', async () => {
  const bad = await stub(500);
  const base = await startKame({ risu: bad, tanuki: bad });
  expect(await (await fetch(`${base}/api/ecosystem-status`)).json()).toEqual({ risu: 'down', tanuki: 'down' });
});

test('a hanging sibling is down after the timeout and does not hang kame', async () => {
  const hang = createHttp(() => {});
  const port = await listen(hang);
  cleanups.push(() => {
    hang.closeAllConnections();
    hang.close();
  });
  const url = `http://127.0.0.1:${port}`;
  const base = await startKame({ risu: url, tanuki: url }, 200);
  const t = Date.now();
  expect(await (await fetch(`${base}/api/ecosystem-status`)).json()).toEqual({ risu: 'down', tanuki: 'down' });
  expect(Date.now() - t).toBeLessThan(1500);
});

test('sibling probe URLs default to hana local addresses and come from env', () => {
  expect(ecosystemUrlsFromEnv({})).toEqual({ risu: 'http://127.0.0.1:8788', tanuki: 'http://127.0.0.1:8790' });
  expect(ecosystemUrlsFromEnv({ ECOSYSTEM_RISU_URL: 'http://localhost:1/', ECOSYSTEM_TANUKI_URL: 'http://localhost:2' })).toEqual({
    risu: 'http://localhost:1',
    tanuki: 'http://localhost:2',
  });
});

test('the status body has only the two siblings, never kame', async () => {
  const up = await stub(200);
  const base = await startKame({ risu: up, tanuki: up });
  expect(Object.keys(await (await fetch(`${base}/api/ecosystem-status`)).json()).sort()).toEqual(['risu', 'tanuki']);
});
