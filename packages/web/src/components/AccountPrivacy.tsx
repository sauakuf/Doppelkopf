/** Spielerkonto löschen und Link zur Datenschutzerklärung (beides liegt auf dem Server, siehe server/legal.ts). */
import { useState } from 'react';
import { type Account, deleteAccount, loadAccount } from '../account';
import { normServer } from '../beta';
import { DEFAULT_SERVER } from '../default-server';
import { releaseErfolge } from '../erfolge-store';
import { releaseProfile } from '../profile-store';
import { serverBase } from '../error-report';

export function PrivacyLink({ server }: { server?: string }) {
  const base = normServer(server || serverBase() || DEFAULT_SERVER).replace(/^ws/, 'http');
  return (
    <a href={`${base}/datenschutz`} target="_blank" rel="noreferrer">
      Datenschutzerklärung öffnen
    </a>
  );
}

/** Knopf mit Rückfrage. `onDone`: Das Konto ist gelöscht und hier abgemeldet. */
export function DeleteAccount({ account, onDone }: { account: Account; onDone: () => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!asking)
    return (
      <button className="danger" onClick={() => setAsking(true)}>
        Konto löschen
      </button>
    );
  const remove = async () => {
    setBusy(true);
    setError('');
    try {
      await deleteAccount(account);
      releaseErfolge(account.id);
      releaseProfile(account.id);
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <div role="group" aria-label="Konto löschen">
      <p>
        <b>Konto „{account.name}“ endgültig löschen?</b>
      </p>
      <p className="small">
        Rangpunkte, Ergebnisse, Freunde, Gruppen und die Blätter und Erfolge auf dem Server verschwinden sofort und auf allen Geräten. Gruppen, die dir gehören, gehen an ein
        anderes Mitglied über. In der Stammtisch-Statistik und in Turnieren bleiben deine Punkte ohne Namen stehen. Was auf diesem Gerät liegt, bleibt.
      </p>
      {error && (
        <p className="small error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button disabled={busy} onClick={() => setAsking(false)}>
          Behalten
        </button>
        <button className="danger" disabled={busy} onClick={() => void remove()}>
          {busy ? 'Wird gelöscht …' : 'Endgültig löschen'}
        </button>
      </div>
    </div>
  );
}

/** Zeile in den Einstellungen: das Konto löschen, das auf diesem Gerät angemeldet ist. */
export function AccountPrivacy() {
  const [account, setAccount] = useState(() => loadAccount());
  const [gone, setGone] = useState(false);
  if (!account)
    return (
      <p className="small" role={gone ? 'status' : undefined}>
        {gone ? 'Dein Spielerkonto ist gelöscht.' : 'Auf diesem Gerät ist kein Spielerkonto angemeldet.'}
      </p>
    );
  return (
    <>
      <p className="small">
        Angemeldet als <b>{account.name}</b>.
      </p>
      <DeleteAccount
        account={account}
        onDone={() => {
          setGone(true);
          setAccount(null);
        }}
      />
    </>
  );
}
