import { useEffect, useState } from 'react';

interface UsageInfo {
  workerRequests: number;
  doRequests: number;
  gbSeconds: number;
  limits: { workerRequests: number; doRequests: number; gbSeconds: number };
}

const fmt = (n: number) => Math.round(n).toLocaleString('de-DE');
const pct = (n: number, of: number) => `${Math.min(100, (100 * n) / of).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`;

/**
 * Zeigt, wie viel vom heutigen Gratis-Kontingent des eigenen Cloudflare-Servers verbraucht ist (ungefähr).
 * Erscheint nur, wenn die Seite von diesem Server kommt.
 */
export function ServerUsage() {
  const [u, setU] = useState<UsageInfo | null>(null);
  useEffect(() => {
    if (!/^https?:$/.test(location.protocol)) return;
    const ctrl = new AbortController();
    fetch(new URL('/usage', location.href), { signal: ctrl.signal, cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<UsageInfo>) : null))
      .then((j: UsageInfo | null) => {
        if (j && typeof j.workerRequests === 'number' && j.limits) setU(j);
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, []);
  if (!u) return null;
  const reset = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() + 1));
  const resetAt = reset.toLocaleTimeString('de-DE', { hour: 'numeric', minute: '2-digit' });
  const hours = u.gbSeconds / 0.128 / 3600;
  const maxHours = u.limits.gbSeconds / 0.128 / 3600;
  return (
    <div className="server-usage small">
      <div>Gratis-Kontingent des Servers heute (ungefähr, neu ab {resetAt} Uhr):</div>
      <div>
        Aufrufe {fmt(Math.max(u.workerRequests, u.doRequests))} von {fmt(u.limits.workerRequests)} ({pct(Math.max(u.workerRequests, u.doRequests), u.limits.workerRequests)})
      </div>
      <div>
        Tischzeit {hours.toLocaleString('de-DE', { maximumFractionDigits: 1 })} von {Math.round(maxHours)} Stunden ({pct(u.gbSeconds, u.limits.gbSeconds)})
      </div>
    </div>
  );
}
