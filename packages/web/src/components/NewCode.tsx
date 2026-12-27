/** Anmeldecode verloren: auf dem Gerät ohne Code anfragen und abholen, als Mitglied zustimmen, auf angemeldeten Geräten ablehnen. */
import { useEffect, useState } from 'react';
import { type Account, liga, loadAccount } from '../account';
import { CODE_MEMBER_DAYS, CODE_WAIT_DAYS, type CodeStatus, type CodeWarning, type LostCode } from '../net/new-code-rules';
import { type PendingCode, claimCode, codeStatus, forgetCode, requestCode, withdrawCode } from '../new-code';
import type { MemberList } from '../stammtisch';

/** So oft wird nachgesehen, ob genug Mitglieder zugestimmt haben. */
const REFRESH_MS = 20_000;

const dayAndTime = (t: number) => `${new Date(t).toLocaleString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })} Uhr`;

function ErrorLine({ text }: { text: string }) {
  return text ? (
    <p className="small error" role="alert">
      {text}
    </p>
  ) : null;
}

export function CodeRequest({ serverUrl, onAsked }: { serverUrl: string; onAsked: (p: PendingCode) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!open)
    return (
      <button className="link" onClick={() => setOpen(true)}>
        Anmeldecode verloren?
      </button>
    );
  const send = async () => {
    setBusy(true);
    setError('');
    try {
      onAsked(await requestCode(serverUrl, name, code));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <form
      className="proposal"
      aria-label="Neuen Anmeldecode anfragen"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <b>Neuen Code über den Stammtisch bekommen</b>
      <p className="small">
        Bist du noch auf einem anderen Gerät angemeldet, steht dein Code dort unter Statistik → Rangliste → Online. Sonst können dir die Mitglieder deines Stammtischs gemeinsam einen neuen
        freigeben. Das dauert mindestens {CODE_WAIT_DAYS} Tage.
      </p>
      <div className="row">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Kontoname" maxLength={20} aria-label="Name deines Kontos" />
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Stammtisch-Code" maxLength={8} aria-label="Code deines Stammtischs" autoCapitalize="characters" />
      </div>
      <p className="small">Den Stammtisch-Code kennt jedes Mitglied. Er steht unter „Stammtische“ und im Link zum Tisch.</p>
      <ErrorLine text={error} />
      <div className="row">
        <button type="button" disabled={busy} onClick={() => setOpen(false)}>
          Abbrechen
        </button>
        <button className="primary" disabled={busy || !name.trim() || code.trim().length < 6}>
          Neuen Code anfragen
        </button>
      </div>
    </form>
  );
}

/** Laufende Anfrage dieses Geräts. `onGone`: zurückgezogen, abgelehnt oder abgelaufen und weggetippt. */
export function CodePending({ pending, onDone, onGone }: { pending: PendingCode; onDone: (a: Account) => void; onGone: () => void }) {
  const [status, setStatus] = useState<CodeStatus | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let gone = false;
    const load = () =>
      codeStatus(pending).then(
        (s) => {
          if (gone) return;
          setStatus(s);
          setError('');
        },
        (e: Error) => !gone && setError(e.message),
      );
    void load();
    const t = setInterval(() => document.visibilityState === 'visible' && void load(), REFRESH_MS);
    return () => {
      gone = true;
      clearInterval(t);
    };
  }, [pending]);
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await f();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const over = status && status.state !== 'offen';
  return (
    <div className="proposal" role="group" aria-label="Neuer Anmeldecode">
      <b>Neuer Anmeldecode für „{pending.name}“</b>
      {!status ? (
        !error && <p className="small">Sehe nach, wie es steht …</p>
      ) : over ? (
        <p>
          {status.state === 'abgelehnt'
            ? 'Die Anfrage wurde abgelehnt, und zwar auf einem Gerät, auf dem das Konto noch angemeldet ist. Ist es deins, steht dein Code dort unter Statistik → Rangliste → Online.'
            : 'Diese Anfrage gilt nicht mehr. Du kannst eine neue stellen.'}
        </p>
      ) : status.ready ? (
        <p>Dein Stammtisch hat zugestimmt. Du kannst den neuen Code jetzt holen, der alte gilt danach nicht mehr.</p>
      ) : (
        <>
          <p className="small">Nenne den Mitgliedern deines Stammtischs diese Kennzahl, am besten am Telefon. Damit wissen sie, dass wirklich du fragst.</p>
          <code className="account-code">{pending.number}</code>
          <p className="small">
            Zustimmen können sie unter „Stammtische“ → „Mitglieder“. Bisher dafür: <b>{status.votes} von {status.needed}</b> nötigen Mitgliedern.
          </p>
          <p className="small">
            Den neuen Code bekommst nur du, auf diesem Gerät an dieser Stelle, frühestens am {dayAndTime(status.readyAt)}. Bis dahin kann ihn ablehnen, wer mit dem Konto noch angemeldet ist.
          </p>
        </>
      )}
      <ErrorLine text={error} />
      <div className="row">
        {over ? (
          <button
            onClick={() => {
              forgetCode();
              onGone();
            }}
          >
            Verstanden
          </button>
        ) : (
          <>
            <button disabled={busy} onClick={() => void run(async () => (await withdrawCode(pending), onGone()))}>
              Anfrage zurückziehen
            </button>
            {status?.ready && (
              <button className="primary" disabled={busy} onClick={() => void run(async () => onDone(await claimCode(pending)))}>
                Neuen Code holen
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** In der Mitgliederliste: zustimmen, beim eigenen Konto ablehnen. */
export function LostCodeVote({ member, lost, mine, me, nameOf, busy, act }: { member: { id: string; name: string }; lost: LostCode; mine: boolean; me: string; nameOf: (id: string) => string; busy: boolean; act: (op: string, body: Record<string, unknown>, done: (r: MemberList) => string) => Promise<void> }) {
  const [number, setNumber] = useState('');
  const votes = `Dafür: ${lost.votes.length ? `${lost.votes.map(nameOf).join(', ')} (${lost.votes.length} von ${lost.needed} nötigen Stimmen)` : `noch niemand, nötig sind ${lost.needed} Stimmen`}.`;
  return (
    <div className="proposal" role="group" aria-label={`Neuer Anmeldecode für ${member.name}`}>
      <b>{mine ? 'Jemand möchte einen neuen Anmeldecode für dein Konto' : `Neuer Anmeldecode für ${member.name}?`}</b>
      {mine ? (
        <>
          <p className="small">Warst du das nicht, lehne ab. Du brauchst auch selbst keinen neuen: Dein Code steht auf diesem Gerät unter Statistik → Rangliste → Online. {votes}</p>
          <div className="row">
            <button className="danger" disabled={busy} onClick={() => void act('mitglied-code-ablehnen', {}, () => 'Abgelehnt. Dein Anmeldecode bleibt, wie er ist.')}>
              Ablehnen
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="small">
            Jemand hat angegeben, den Code von {member.name} verloren zu haben. Sprich mit {member.name} und lass dir die Kennzahl nennen. Stimme nicht zu, wenn sie dir nur jemand schreibt, den du nicht erkennst.
          </p>
          <p className="small">{votes} Den neuen Code sieht hier niemand.</p>
          {!lost.may ? (
            <p className="small">Zustimmen darf nur, wer bei der Anfrage schon {CODE_MEMBER_DAYS} Tage dabei war.</p>
          ) : lost.votes.includes(me) ? (
            <div className="row">
              <button disabled={busy} onClick={() => void act('mitglied-code', { member: member.id, vote: false }, () => 'Deine Stimme ist zurückgenommen.')}>
                Stimme zurücknehmen
              </button>
            </div>
          ) : (
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                void act('mitglied-code', { member: member.id, number }, () => 'Deine Stimme zählt.');
              }}
            >
              <input className="code-number" value={number} onChange={(e) => setNumber(e.target.value.replace(/\D/g, ''))} inputMode="numeric" maxLength={4} placeholder="Kennzahl" aria-label={`Kennzahl von ${member.name}`} autoComplete="off" />
              <button className="primary" disabled={busy || number.length < 4}>
                Zustimmen
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
}

/** Leiste auf jedem Gerät, auf dem das Konto noch angemeldet ist. */
export function NewCodeWarning({ warning, onClose }: { warning: CodeWarning; onClose: () => void }) {
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const decline = async () => {
    const a = loadAccount();
    if (!a) return onClose();
    setError('');
    try {
      await liga(a.server, 'code-ablehnen', { secret: a.secret });
      setDone(true);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  if (done)
    return (
      <div className="invite-bar" role="status">
        <span>Abgelehnt. Dein Anmeldecode bleibt, wie er ist.</span>
        <button onClick={onClose}>Schließen</button>
      </div>
    );
  return (
    <div className="invite-bar" role="alert">
      <span>
        Jemand möchte über den Stammtisch „{warning.group}“ einen neuen Anmeldecode für dein Konto. Warst du das nicht, lehne ab.
        {error && ` ${error}`}
      </span>
      <button className="danger" onClick={() => void decline()}>
        Ablehnen
      </button>
      <button onClick={onClose}>Später</button>
    </div>
  );
}
