import { createServer as createHttpServer } from 'node:http';
import { mkdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import Database from 'better-sqlite3';

export interface ServerOptions {
  dbPath: string;
  clientDir: string;
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

export function createServer({ dbPath, clientDir }: ServerOptions) {
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');

  const server = createHttpServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    if (path === '/api/health') {
      const ok = db.prepare('select 1 as ok').get() as { ok: number };
      return json(200, { status: 'ok', db: ok.ok === 1 ? 'ok' : 'error' });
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
