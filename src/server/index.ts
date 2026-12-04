import { resolve } from 'node:path';
import { createServer } from './app';

const port = Number(process.env.PORT ?? 3000);
const dbPath = resolve(process.env.KAME_DB ?? 'kame.db');
const clientDir = resolve('dist/client');

const { server, close } = createServer({ dbPath, clientDir });
server.listen(port, () => console.log(`kame listening on http://localhost:${port}`));

for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { close(); process.exit(0); });
