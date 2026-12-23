import { type ReactNode, useState } from 'react';
import { presetOnlineServer } from '../online-choice';
import { betaToken, checkBeta, isNativeApp, loadBeta, normServer, saveBeta } from '../beta';
import { DEFAULT_SERVER } from '../default-server';
import { PrivacyLink } from './AccountPrivacy';

/**
 * Geschlossene Beta in der Android-/iOS-App: Beim ersten Start fragt die App nach dem Passwort, prüft es am
 * Server und merkt es sich auf dem Gerät. Im Browser macht das der Server selbst (Anmeldeseite, Cookie).
 */
export function BetaGate({ children, native = isNativeApp() }: { children: ReactNode; native?: boolean }) {
  const [open, setOpen] = useState(() => !native || !!loadBeta());
  const [server, setServer] = useState(() => loadBeta()?.server || DEFAULT_SERVER);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (open) return <>{children}</>;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const token = await betaToken(key);
    const res = await checkBeta(server, token ?? key, fetch, !!token);
    setBusy(false);
    if (res === 'ok') {
      const s = normServer(server);
      saveBeta(token ? { server: s, key: token, hashed: true } : { server: s, key });
      presetOnlineServer(s);
      setOpen(true);
    } else setError(res === 'wrong' ? 'Falsches Passwort.' : 'Der Server ist nicht erreichbar. Stimmt die Adresse, und bist du online?');
  };
  return (
    <main className="beta-gate">
      <form onSubmit={submit}>
        <h1>Doppelkopf</h1>
        <p>Geschlossene Beta. Bitte gib einmal das Passwort ein, die App merkt es sich dann auf diesem Gerät.</p>
        {error && (
          <p className="err" role="alert">
            {error}
          </p>
        )}
        <label>
          Passwort
          <input type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="current-password" autoFocus required />
        </label>
        <details>
          <summary>Server</summary>
          <label>
            Adresse
            <input value={server} onChange={(e) => setServer(e.target.value)} inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
          </label>
        </details>
        <button className="primary" disabled={busy || !key}>
          {busy ? 'Prüfe …' : 'Freischalten'}
        </button>
        <p>
          <PrivacyLink server={server} />
        </p>
      </form>
    </main>
  );
}
