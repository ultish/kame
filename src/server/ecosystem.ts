export const APPS = ['risu', 'tanuki'] as const;
export type App = (typeof APPS)[number];
export type EcosystemUrls = Record<App, string>;
export type EcosystemStatus = Record<App, 'up' | 'down'>;

const DEFAULTS: EcosystemUrls = {
  risu: 'http://127.0.0.1:8788',
  tanuki: 'http://127.0.0.1:8790',
};

type Env = Record<string, string | undefined>;

// TANUKI_URL is the single tanuki setting; ECOSYSTEM_TANUKI_URL is an alias so
// the import adapter and the nav status probe always agree.
export function tanukiUrlFromEnv(env: Env): string | undefined {
  return env.TANUKI_URL?.trim() || env.ECOSYSTEM_TANUKI_URL?.trim() || undefined;
}

export function ecosystemUrlsFromEnv(env: Env): EcosystemUrls {
  const strip = (u: string) => u.replace(/\/+$/, '');
  return {
    risu: strip(env.ECOSYSTEM_RISU_URL?.trim() || DEFAULTS.risu),
    tanuki: strip(tanukiUrlFromEnv(env) || DEFAULTS.tanuki),
  };
}

async function probe(baseUrl: string, timeoutMs: number): Promise<'up' | 'down'> {
  try {
    const res = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(timeoutMs) });
    await res.body?.cancel();
    return res.ok ? 'up' : 'down';
  } catch {
    return 'down';
  }
}

export async function ecosystemStatus(urls: EcosystemUrls, timeoutMs: number): Promise<EcosystemStatus> {
  const entries = await Promise.all(APPS.map(async (app) => [app, await probe(urls[app], timeoutMs)] as const));
  return Object.fromEntries(entries) as EcosystemStatus;
}
