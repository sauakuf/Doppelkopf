/** Freunde einladen und verwalten, dazu die Einladung, die in der offenen App erscheint. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { type Account, loadAccount } from '../account';
import { type Friend, type FriendsList, type Inbox, type InviteTable, accountHelp, ask, closeInvite, inviteLine, loadInbox } from '../friends';
import { loadOnline } from '../online-choice';
import { type TableLink, parseTableLink } from '../table-link';
import { Dialog } from './Dialog';
import { AccountSetup } from './AccountSetup';
import { NewCodeWarning } from './NewCode';
import { OtherProfile } from './Profile';
import { PushSettings } from './SettingsParts';
import { TextShareButton } from './Share';

const INTRO =
  'Zum Einladen braucht ihr beide ein Spielerkonto, damit nur Freunde dich einladen können. Es hat kein Passwort: Du bekommst einen Anmeldecode, mit dem du dich auch auf anderen Geräten anmeldest.';

/** Mit `table`: Antippen eines Namens lädt an diesen Tisch ein. Ohne: nur verwalten. */
export function FriendsDialog({ server, table, onClose }: { server: string; table?: InviteTable; onClose: () => void }) {
  const [account, setAccount] = useState<Account | null>(() => loadAccount(server));
  const [profile, setProfile] = useState<Friend | null>(null);
  if (profile) return <OtherProfile id={profile.id} name={profile.name} onBack={() => setProfile(null)} />;
  return (
    <Dialog title={table ? 'Freunde einladen' : 'Freunde'} onClose={onClose}>
      {account ? <FriendsView account={account} table={table} onProfile={setProfile} /> : <AccountSetup serverUrl={server} suggestedName={loadOnline().name.trim()} onDone={setAccount} intro={INTRO} />}
      <div className="row end">
        <button onClick={onClose}>Fertig</button>
      </div>
    </Dialog>
  );
}

function FriendsView({ account, table, onProfile }: { account: Account; table?: InviteTable; onProfile: (f: Friend) => void }) {
  const [list, setList] = useState<FriendsList | null>(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  /** Zum angefragten Namen gibt es kein Konto. */
  const [unknown, setUnknown] = useState(false);
  /** Je Person, was beim Einladen herauskam. */
  const [result, setResult] = useState<Record<string, { ok: boolean; text: string }>>({});
  const act = useCallback(
    async (op: string, body: Record<string, unknown> = {}) => {
      setUnknown(false);
      try {
        setList(await ask<FriendsList>(account, op, body));
        setError('');
        return true;
      } catch (e) {
        setError((e as Error).message);
        setUnknown(op === 'freund-anfragen' && (e as { status?: number }).status === 404);
        return false;
      }
    },
    [account],
  );
  useEffect(() => void act('freunde'), [act]);

  const invite = async (f: Friend) => {
    const tell = (ok: boolean, text: string) => setResult((r) => ({ ...r, [f.id]: { ok, text } }));
    tell(true, 'Wird eingeladen …');
    try {
      const r = await ask<{ push: boolean }>(account, 'einladen', { id: f.id, ...table });
      tell(true, r.push ? '✓ Eingeladen' : '✓ Eingeladen, aber ohne Benachrichtigung. Schick am besten auch den Link.');
    } catch (e) {
      tell(false, (e as Error).message);
    }
  };
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim() && (await act('freund-anfragen', { name }))) setName('');
  };

  if (!list) return <p className="small">{error || 'Lade deine Freunde …'}</p>;
  return (
    <div className="friends">
      {list.requests.length > 0 && (
        <>
          <h3 className="sub">Möchte mit dir befreundet sein</h3>
          <ul className="friend-list ask">
            {list.requests.map((r) => (
              <li key={r.id}>
                <b>{r.name}</b>
                <button aria-label={`${r.name} annehmen`} className="primary" onClick={() => void act('freund-antwort', { id: r.id, yes: true })}>
                  Annehmen
                </button>
                <button aria-label={`${r.name} ablehnen`} onClick={() => void act('freund-antwort', { id: r.id, yes: false })}>
                  Ablehnen
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {table &&
        (list.friends.length ? (
          <>
            <p className="small">Wähle einen Namen, dann bekommt die Person eine Benachrichtigung mit dem Link zu deinem Tisch.</p>
            <div className="friend-picks">
              {list.friends.map((f) => {
                const r = result[f.id];
                return (
                  <button key={f.id} className="choice" disabled={r?.ok} onClick={() => void invite(f)}>
                    <b>{f.name}</b>
                    <span className={`small${r && !r.ok ? ' share-error' : ''}`} role={r ? 'status' : undefined}>
                      {r?.text ?? (f.push ? 'Bekommt eine Benachrichtigung' : 'Sieht die Einladung erst beim Öffnen der App')}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <p>Du hast hier noch niemanden zum Einladen. Füge zuerst Freunde hinzu.</p>
        ))}
      <h3 className="sub">Freund hinzufügen</h3>
      <form className="row" onSubmit={add}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name des Spielerkontos" maxLength={20} aria-label="Name des Spielerkontos" />
        <button disabled={!name.trim()}>Anfragen</button>
      </form>
      {error && (
        <p className="small share-error" role="alert">
          {error}
        </p>
      )}
      {unknown && (
        <>
          <p className="small">Zum Hinzufügen braucht die Person zuerst ein eigenes Spielerkonto. Der Name unter „Online spielen“ allein reicht nicht.</p>
          <div className="row">
            <TextShareButton title="Anleitung für ein Spielerkonto" label="Anleitung schicken" text={() => accountHelp(account)} />
          </div>
        </>
      )}
      <p className="small">Die Person findet deine Anfrage unter „Online spielen“ → „Freunde“ und muss sie annehmen. Mitglieder deiner Gruppen kannst du auch so einladen.</p>
      {list.waiting.length > 0 && (
        <ul className="friend-list">
          {list.waiting.map((w) => (
            <li key={w.id}>
              <span>{w.name}: noch nicht angenommen</span>
              <button className="link" aria-label={`Anfrage an ${w.name} zurücknehmen`} onClick={() => void act('freund-entfernen', { id: w.id })}>
                Zurücknehmen
              </button>
            </li>
          ))}
        </ul>
      )}
      {list.friends.length > 0 && (
        <details className="league-admin" open={!table}>
          <summary>Freunde verwalten</summary>
          <ul className="friend-list">
            {list.friends.map((f) => (
              <li key={f.id}>
                <span>
                  {f.name}
                  {!f.friend && <span className="small"> (aus deiner Gruppe)</span>}
                </span>
                <button className="link" aria-label={`Profil von ${f.name}`} onClick={() => onProfile(f)}>
                  Profil
                </button>
                <button className="link" aria-pressed={f.muted} aria-label={`Einladungen von ${f.name} stummschalten`} onClick={() => void act('freund-stumm', { id: f.id, on: !f.muted })}>
                  {f.muted ? 'Stumm, wieder erlauben' : 'Stummschalten'}
                </button>
                {f.friend && (
                  <button className="link" aria-label={`${f.name} entfernen`} onClick={() => void act('freund-entfernen', { id: f.id })}>
                    Entfernen
                  </button>
                )}
              </li>
            ))}
          </ul>
          <p className="small">Von stummgeschalteten Personen bekommst du keine Einladungen mehr. Sie erfahren davon nichts.</p>
        </details>
      )}
      <details className="league-admin">
        <summary>Selbst benachrichtigt werden</summary>
        <PushSettings />
      </details>
    </div>
  );
}

/** Knopf unter „Online spielen“, mit der Zahl offener Anfragen. */
export function FriendsButton({ onClick }: { onClick: () => void }) {
  const [n, setN] = useState(0);
  useEffect(() => void loadInbox().then((i) => setN(i?.requests ?? 0)), []);
  return <button onClick={onClick}>{n ? `Freunde (${n} ${n === 1 ? 'Anfrage' : 'Anfragen'})` : 'Freunde'}</button>;
}

/** So oft schaut die offene App nach neuen Einladungen (dazu beim Start und beim Zurückkommen). */
const POLL_MS = 2 * 60_000;

/**
 * Offene Einladung am oberen Rand (unten liegt die Hand). `busy`: Man sitzt schon an einem Online-Tisch; dann erscheint sie nur, wenn man
 * die Benachrichtigung angetippt hat, und führt nicht vom Tisch weg.
 */
export function InviteBar({ busy, onJoin }: { busy: boolean; onJoin: (link: TableLink) => void }) {
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [tapped, setTapped] = useState(false);
  /** Der weggetippte Hinweis auf eine Anfrage nach einem neuen Anmeldecode; beim nächsten Start der App kommt er wieder. */
  const later = useRef(0);
  useEffect(() => {
    if (busy) return;
    setTapped(false);
    let last = 0;
    const load = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 10_000) return;
      last = Date.now();
      void loadInbox().then((x) => setInbox(x?.newCode && x.newCode.t === later.current ? { ...x, newCode: null } : x));
    };
    load();
    const t = setInterval(load, POLL_MS);
    document.addEventListener('visibilitychange', load);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', load);
    };
  }, [busy]);
  // Benachrichtigung angetippt, während die App offen ist (sw-template.js).
  useEffect(() => {
    const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
    const onMessage = (e: MessageEvent) => {
      const m = e.data as { type?: string; url?: string } | null;
      const link = m?.type === 'einladung' && typeof m.url === 'string' ? parseTableLink(m.url) : null;
      if (!link) return;
      if (busy) return setTapped(true);
      closeInvite(link.code);
      onJoin(link);
    };
    sw?.addEventListener('message', onMessage);
    return () => sw?.removeEventListener('message', onMessage);
  });
  if (busy)
    return tapped ? (
      <div className="invite-bar" role="status">
        <span>Du sitzt noch an einem Tisch. Verlasse ihn, dann kannst du die Einladung annehmen.</span>
        <button onClick={() => setTapped(false)}>Verstanden</button>
      </div>
    ) : null;
  const warning = inbox?.newCode;
  if (warning) return <NewCodeWarning key={warning.t} warning={warning} onClose={() => {
    later.current = warning.t;
    setInbox((x) => x && { ...x, newCode: null });
  }} />;
  const i = inbox?.invites[0];
  if (!i) return null;
  const done = () => {
    closeInvite(i.code);
    setInbox((x) => x && { ...x, invites: x.invites.filter((y) => y.code !== i.code) });
  };
  return (
    <div className="invite-bar" role="status">
      <span>{inviteLine(i)}</span>
      <button
        className="primary"
        onClick={() => {
          const server = loadAccount()?.server;
          done();
          onJoin({ code: i.code, way: i.way, ...(server ? { server } : {}) });
        }}
      >
        Mitspielen
      </button>
      <button onClick={done}>Nein danke</button>
    </div>
  );
}
