import { useEffect, useState } from 'react';

export type AppName = 'risu' | 'tanuki' | 'kame';
export type DotStatus = 'up' | 'down' | 'unknown';
export type Sibling = Exclude<AppName, 'kame'>;
export type EcosystemStatus = Record<Sibling, 'up' | 'down'>;

const LINKS: Array<{ app: AppName; href: string }> = [
  { app: 'risu', href: 'http://risu.hana-server' },
  { app: 'tanuki', href: 'http://tanuki.hana-server' },
  { app: 'kame', href: 'http://kame.hana-server' },
];

const POLL_MS = 30_000;

export function useEcosystemStatus(): EcosystemStatus | null {
  const [status, setStatus] = useState<EcosystemStatus | null>(null);
  useEffect(() => {
    let live = true;
    const poll = () =>
      fetch('/api/ecosystem-status')
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((s: EcosystemStatus) => live && setStatus(s))
        .catch(() => live && setStatus(null));
    void poll();
    const id = setInterval(poll, POLL_MS);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, []);
  return status;
}

export function NavBar({ status }: { status: EcosystemStatus | null }) {
  return (
    <nav className="ecosystem-nav" aria-label="hana apps">
      <span className="ecosystem-brand">hana</span>
      <ul>
        {LINKS.map(({ app, href }) => {
          if (app === 'kame') {
            return (
              <li key={app}>
                <a href={href} aria-current="page" className="ecosystem-self">
                  {app}
                </a>
              </li>
            );
          }
          const s: DotStatus = status?.[app] ?? 'unknown';
          return (
            <li key={app}>
              <a href={href}>
                <span className="dot" data-app={app} data-status={s} role="img" aria-label={`${app} ${s}`} />
                {app}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function EcosystemBar() {
  return <NavBar status={useEcosystemStatus()} />;
}
