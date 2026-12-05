export const APPS = ['risu', 'tanuki', 'kame'] as const;
export type App = (typeof APPS)[number];
export type EcosystemUrls = Record<App, string>;
export type EcosystemStatus = Record<App, 'up' | 'down'>;

const DEFAULTS: EcosystemUrls = {
  risu: 'http://risu.hana-server',
  tanuki: 'http://tanuki.hana-server',
  kame: 'http://kame.hana-server',
};

export function ecosystemUrlsFromEnv(env: Record<string, string | undefined>): EcosystemUrls {
  const pick = (app: App) => (env[`ECOSYSTEM_${app.toUpperCase()}_URL`]?.trim() || DEFAULTS[app]).replace(/\/+$/, '');
  return { risu: pick('risu'), kame: pick('kame'), tanuki: pick('tanuki') };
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
