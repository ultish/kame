export const APPS = ['risu', 'tanuki'] as const;
export type App = (typeof APPS)[number];
export type EcosystemUrls = Record<App, string>;
export type EcosystemStatus = Record<App, 'up' | 'down'>;

const DEFAULTS: EcosystemUrls = {
  risu: 'http://127.0.0.1:8788',
  tanuki: 'http://127.0.0.1:8790',
};

export function ecosystemUrlsFromEnv(env: Record<string, string | undefined>): EcosystemUrls {
  const pick = (app: App) => (env[`ECOSYSTEM_${app.toUpperCase()}_URL`]?.trim() || DEFAULTS[app]).replace(/\/+$/, '');
  return { risu: pick('risu'), tanuki: pick('tanuki') };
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
