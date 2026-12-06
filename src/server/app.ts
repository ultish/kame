import { createServer as createHttpServer } from 'node:http';
import { mkdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import Database from 'better-sqlite3';
import { ecosystemStatus, ecosystemUrlsFromEnv, tanukiUrlFromEnv, type EcosystemUrls } from './ecosystem';
import { createTanukiAdapter, type TanukiAdapter } from './tanuki';

const FREQUENCIES = ['weekly', 'fortnightly', 'monthly'];
const NUMERIC = ['principal', 'ratePct', 'termYears', 'offsetStart', 'offsetContribution'] as const;

interface ScenarioRow {
  id: number;
  name: string;
  inputs: string;
  created_at: string;
  updated_at: string;
}

const toScenario = (r: ScenarioRow) => ({
  id: r.id,
  name: r.name,
  inputs: JSON.parse(r.inputs),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

function parseScenarioBody(raw: string): { name: string; inputs: Record<string, unknown> } | null {
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof body !== 'object' || body === null) return null;
  const { name, inputs } = body as Record<string, unknown>;
  if (typeof name !== 'string' || name.trim() === '') return null;
  if (typeof inputs !== 'object' || inputs === null) return null;
  const i = inputs as Record<string, unknown>;
  for (const k of NUMERIC) if (typeof i[k] !== 'number' || !Number.isFinite(i[k])) return null;
  if (!FREQUENCIES.includes(i.frequency as string)) return null;
  const clean = { ...Object.fromEntries(NUMERIC.map((k) => [k, i[k]])), frequency: i.frequency };
  return { name: name.trim(), inputs: clean };
}

const RECYCLING_NUMERIC = ['amountPerPeriod', 'investmentReturn', 'taxRate'] as const;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function parseWorkingState(raw: string): Record<string, unknown> | null {
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof body !== 'object' || body === null) return null;
  const { inputs, recycling, strategy } = body as Record<string, unknown>;
  if (typeof inputs !== 'object' || inputs === null) return null;
  const i = inputs as Record<string, unknown>;
  for (const k of NUMERIC) if (!isNum(i[k])) return null;
  if (!FREQUENCIES.includes(i.frequency as string)) return null;
  if (typeof recycling !== 'object' || recycling === null) return null;
  const r = recycling as Record<string, unknown>;
  if (typeof r.on !== 'boolean') return null;
  for (const k of RECYCLING_NUMERIC) if (!isNum(r[k])) return null;
  let picked: { id: string; label: string } | null = null;
  if (strategy !== null && strategy !== undefined) {
    const s = strategy as Record<string, unknown>;
    if (typeof s !== 'object' || typeof s.id !== 'string' || typeof s.label !== 'string') return null;
    picked = { id: s.id, label: s.label };
  }
  return {
    inputs: { ...Object.fromEntries(NUMERIC.map((k) => [k, i[k]])), frequency: i.frequency },
    recycling: { on: r.on, ...Object.fromEntries(RECYCLING_NUMERIC.map((k) => [k, r[k]])) },
    strategy: picked,
  };
}

export interface ServerOptions {
  dbPath: string;
  clientDir: string;
  tanuki?: TanukiAdapter;
  ecosystem?: EcosystemUrls;
  ecosystemTimeoutMs?: number;
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

export function createServer({ dbPath, clientDir, ecosystem = ecosystemUrlsFromEnv(process.env), ecosystemTimeoutMs = 1500, tanuki = createTanukiAdapter({ baseUrl: tanukiUrlFromEnv(process.env), token: process.env.TANUKI_API_TOKEN }) }: ServerOptions) {
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.exec(`create table if not exists scenarios (
    id integer primary key autoincrement,
    name text not null,
    inputs text not null,
    created_at text not null,
    updated_at text not null
  )`);
  db.exec(`create table if not exists working_state (
    id integer primary key check (id = 1),
    state text not null,
    updated_at text not null
  )`);
  const getRow = db.prepare('select * from scenarios where id = ?');

  function scenarios(method: string, id: number | null, raw: string, json: (s: number, b: unknown) => void, end: (s: number) => void) {
    const now = new Date().toISOString();
    if (id === null) {
      if (method === 'GET') {
        return json(200, (db.prepare('select * from scenarios order by id').all() as ScenarioRow[]).map(toScenario));
      }
      if (method !== 'POST') return json(405, { error: 'method not allowed' });
      const body = parseScenarioBody(raw);
      if (!body) return json(400, { error: 'invalid scenario' });
      const info = db
        .prepare('insert into scenarios (name, inputs, created_at, updated_at) values (?, ?, ?, ?)')
        .run(body.name, JSON.stringify(body.inputs), now, now);
      return json(201, toScenario(getRow.get(info.lastInsertRowid) as ScenarioRow));
    }
    const row = getRow.get(id) as ScenarioRow | undefined;
    if (!row) return json(404, { error: 'not found' });
    if (method === 'GET') return json(200, toScenario(row));
    if (method === 'DELETE') {
      db.prepare('delete from scenarios where id = ?').run(id);
      return end(204);
    }
    if (method === 'PUT') {
      const body = parseScenarioBody(raw);
      if (!body) return json(400, { error: 'invalid scenario' });
      db.prepare('update scenarios set name = ?, inputs = ?, updated_at = ? where id = ?').run(body.name, JSON.stringify(body.inputs), now, id);
      return json(200, toScenario(getRow.get(id) as ScenarioRow));
    }
    return json(405, { error: 'method not allowed' });
  }

  const server = createHttpServer(async (req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    if (path === '/api/health') {
      const ok = db.prepare('select 1 as ok').get() as { ok: number };
      return json(200, { status: 'ok', db: ok.ok === 1 ? 'ok' : 'error' });
    }
    if (path === '/api/ecosystem-status') {
      if (req.method !== 'GET') return json(405, { error: 'method not allowed' });
      return json(200, await ecosystemStatus(ecosystem, ecosystemTimeoutMs));
    }
    if (path === '/api/tanuki/status' || path === '/api/tanuki/import') {
      if (req.method !== 'GET') return json(405, { error: 'method not allowed' });
      if (path.endsWith('status')) return json(200, await tanuki.status());
      const result = await tanuki.importData();
      return json(result.available ? 200 : 503, result);
    }
    if (path === '/api/working-state') {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        if (req.method === 'GET') {
          const row = db.prepare('select state from working_state where id = 1').get() as { state: string } | undefined;
          return row ? json(200, JSON.parse(row.state)) : json(404, { error: 'not found' });
        }
        if (req.method === 'PUT') {
          const body = parseWorkingState(raw);
          if (!body) return json(400, { error: 'invalid working state' });
          db.prepare(
            'insert into working_state (id, state, updated_at) values (1, ?, ?) on conflict(id) do update set state = excluded.state, updated_at = excluded.updated_at',
          ).run(JSON.stringify(body), new Date().toISOString());
          return json(200, body);
        }
        if (req.method === 'DELETE') {
          db.prepare('delete from working_state where id = 1').run();
          res.writeHead(204);
          return res.end();
        }
        json(405, { error: 'method not allowed' });
      });
      return;
    }
    const m = path.match(/^\/api\/scenarios(?:\/(\d+))?$/);
    if (m) {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        scenarios(req.method ?? 'GET', m[1] ? Number(m[1]) : null, raw, json, (status) => {
          res.writeHead(status);
          res.end();
        });
      });
      return;
    }
    if (path.startsWith('/api/')) return json(404, { error: 'not found' });

    const rel = normalize(path).replace(/^(\.\.[/\\])+/, '');
    let file = join(clientDir, rel);
    if (!file.startsWith(clientDir) || !existsSync(file) || !statSync(file).isFile()) {
      file = join(clientDir, 'index.html');
    }
    if (!existsSync(file)) return json(404, { error: 'client not built' });
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });

  return {
    server,
    close() {
      server.close();
      db.close();
    },
  };
}
