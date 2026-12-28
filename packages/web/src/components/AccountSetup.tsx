/** Spielerkonto anlegen (Name, Wappen, Sichtbarkeit; danach Anmeldecode sichern und weitere Einstellungen) oder anmelden. */
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type Account, liga, login, loginLink, saveAccount } from '../account';
import { normServer } from '../beta';
import { initErfolge } from '../erfolge-log';
import { serverBase } from '../error-report';
import { useFlash } from '../hooks';
import { type Audience, DEFAULT_LOOK, bestFirst, showcase } from '../profile';
import { pendingCode, withdrawCode } from '../new-code';
import { ownProfile, ownedCards, startProfile } from '../profile-store';
import { PrivacyLink } from './AccountPrivacy';
import { AUDIENCE_TEXT, Choices, EmblemPick } from './Choices';
import { CodePending, CodeRequest } from './NewCode';
import { PushSettings, SyncSettings } from './SettingsParts';
import { TextShareButton } from './Share';

/** `intro`: Erklärung, wenn es nicht um die Rangliste geht. `onDone` kommt nach dem Anmelden, bei neuen Konten nach der letzten Seite. `emblem` false: Das Wappen wählt man schon daneben. `invite` false: nicht nach dem Code eines Stammtischs fragen. `onCreated`: Das Konto gibt es, die Seiten danach kommen noch. */
export function AccountSetup({ serverUrl, suggestedName, onDone, intro, emblem = true, invite = true, onCreated }: { serverUrl: string; suggestedName: string; onDone: (a: Account) => void; intro?: string; emblem?: boolean; invite?: boolean; onCreated?: () => void }) {
  const [fresh, setFresh] = useState<Account | null>(null);
  /** Kein neues Konto, sondern ein neuer Code für ein altes. */
  const [renewed, setRenewed] = useState(false);
  const [page, setPage] = useState<'code' | 'mehr'>('code');
  const begin = (a: Account) => {
    setFresh(a);
    onCreated?.();
  };
  if (!fresh) return <Start serverUrl={serverUrl} suggestedName={suggestedName} onLogin={onDone} onCreated={begin} onRenewed={(a) => (setRenewed(true), begin(a))} intro={intro} pickEmblem={emblem} />;
  if (page === 'code') return <SaveCode key="code" account={fresh} renewed={renewed} onNext={() => (renewed ? onDone(fresh) : setPage('mehr'))} />;
  return <Extras key="mehr" account={fresh} invite={invite} onDone={() => onDone(fresh)} />;
}

/** Profil und Einstellungen gibt es nur auf dem Server dieser App. */
const isOwnServer = (url: string) => {
  const own = serverBase();
  return !!own && normServer(own) === normServer(url);
};

function Start({ serverUrl, suggestedName, onLogin, onCreated, onRenewed, intro, pickEmblem }: { serverUrl: string; suggestedName: string; onLogin: (a: Account) => void; onCreated: (a: Account) => void; onRenewed: (a: Account) => void; intro?: string; pickEmblem: boolean }) {
  const [name, setName] = useState(suggestedName);
  const [audience, setAudience] = useState<Audience>(DEFAULT_LOOK.audience);
  const [cards] = useState(() => bestFirst(ownedCards(initErfolge().data)));
  const [picked, setPicked] = useState<string | null>(null);
  const emblem = picked ?? showcase(cards, ownProfile().look).emblem?.id ?? null;
  const withProfile = isOwnServer(serverUrl);
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(() => pendingCode(serverUrl));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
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
  const create = async () => {
    const a = await liga<{ id: string; name: string; secret: string }>(serverUrl, 'konto-neu', { name });
    const account = { server: serverUrl, ...a };
    if (withProfile) startProfile(account, { audience, ...(pickEmblem && picked ? { emblem: picked } : {}) });
    saveAccount(account);
    onCreated(account);
  };
  return (
    <div className="league-setup">
      {pending && <CodePending pending={pending} onDone={onRenewed} onGone={() => setPending(null)} />}
      <p className="small">
        {intro ??
          'Für die Online-Rangliste brauchst du ein Spielerkonto. Es hat kein Passwort: Du bekommst einen Anmeldecode, mit dem du dich auch auf anderen Geräten anmeldest. Gewertet werden beendete Spiele an Server-Tischen („Server spielt“).'}
      </p>
      <h3 className="sub">Neues Konto</h3>
      <div className="row">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Dein Name" maxLength={20} aria-label="Name für das Konto" />
      </div>
      {withProfile && (
        <>
          {pickEmblem && cards.length > 0 && (
            <>
              <h3 className="sub">Dein Wappen</h3>
              <EmblemPick cards={cards} chosen={emblem} onPick={setPicked} />
            </>
          )}
          <Choices title="Wer sieht mein Profil?" texts={AUDIENCE_TEXT} value={audience} onPick={setAudience} />
          <p className="small">Das Profil zeigt deine Statistik und deine Erfolge. Ändern kannst du das jederzeit unter „Mein Profil“ → „Bearbeiten“.</p>
        </>
      )}
      <div className="row">
        <button className="primary" disabled={busy || !name.trim()} onClick={() => void run(create)}>
          Konto anlegen
        </button>
      </div>
      <h3 className="sub">Schon ein Konto?</h3>
      <div className="row">
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Anmeldecode, z. B. ABCD-EFGH-…" aria-label="Anmeldecode" autoCapitalize="characters" />
        <button disabled={busy || code.trim().length < 8} onClick={() =>
            void run(async () => {
              const a = await login(serverUrl, code);
              // Der Code ist wieder da, die Anfrage hat sich erledigt.
              if (pending) void withdrawCode(pending).catch(() => undefined);
              onLogin(a);
            })
          }>
          Anmelden
        </button>
      </div>
      {!pending && <CodeRequest serverUrl={serverUrl} onAsked={setPending} />}
      {error && (
        <p className="small error" role="alert">
          {error}
        </p>
      )}
      <p className="small">
        Was der Server speichert und wie du das Konto wieder löschst: <PrivacyLink server={serverUrl} />
      </p>
    </div>
  );
}

/** Seite nach dem Anlegen: Sie holt den Fokus, damit auch Vorlesegeräte sie bemerken. */
function Page({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  return (
    <div className="league-setup" ref={ref} tabIndex={-1} role="group" aria-label={title}>
      <h3 className="sub">{title}</h3>
      {children}
    </div>
  );
}

function SaveCode({ account, renewed, onNext }: { account: Account; renewed: boolean; onNext: () => void }) {
  const [copied, setCopied] = useFlash(2500);
  const [safe, setSafe] = useState(false);
  const copy = () =>
    navigator.clipboard
      ? navigator.clipboard.writeText(account.secret).then(
          () => setCopied('Kopiert'),
          () => setCopied('Bitte markieren'),
        )
      : setCopied('Bitte markieren');
  return (
    <Page title="Sichere deinen Anmeldecode">
      <p>
        {renewed ? `Du bist wieder als „${account.name}“ angemeldet. Dein alter Code gilt nicht mehr.` : `Dein Konto „${account.name}“ ist angelegt.`}
      </p>
      <p className="account-warn">
        <b>Ohne diesen Code kommst du nicht mehr in dein Konto</b>, wenn du das Gerät wechselst, die App löschst oder die Browserdaten leerst. Es gibt kein Passwort, und wir können dir den Code nicht zuschicken.
      </p>
      <code className="account-code">{account.secret}</code>
      <div className="row">
        <button className="primary" onClick={() => void copy()}>{copied ?? 'Kopieren'}</button>
        <TextShareButton title="Anmeldecode" label="Teilen" text={() => `Mein Anmeldecode für „${account.name}“: ${account.secret}\nAuf einem anderen Gerät anmelden: ${loginLink(account)}`} />
      </div>
      <p className="small">Speichere ihn zum Beispiel in deinen Notizen oder im Passwortmanager, oder schick ihn dir selbst. Gib ihn niemandem: Wer ihn kennt, spielt unter deinem Namen. Solange du hier angemeldet bist, steht er auch unter Statistik → Rangliste → Online.</p>
      <label className="check">
        <input type="checkbox" checked={safe} onChange={(e) => setSafe(e.target.checked)} /> Ich habe den Code gesichert
      </label>
      <div className="row end">
        <button className="primary" disabled={!safe} onClick={onNext}>
          Weiter
        </button>
      </div>
    </Page>
  );
}

/** Alles hier geht auch später in den Einstellungen und unter „Stammtische“. */
function Extras({ account, invite, onDone }: { account: Account; invite: boolean; onDone: () => void }) {
  const [code, setCode] = useState('');
  const [joined, setJoined] = useState('');
  const [error, setError] = useState('');
  const join = async () => {
    setError('');
    try {
      const g = await liga<{ name: string }>(account.server, 'gruppe-beitreten', { secret: account.secret, code });
      setJoined(g.name);
      setCode('');
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Page title="Noch etwas einrichten?">
      <p className="small">Das kannst du überspringen und jederzeit nachholen.</p>
      {isOwnServer(account.server) && (
        <>
          <h3 className="sub">Einstellungen</h3>
          <SyncSettings />
        </>
      )}
      <h3 className="sub">Benachrichtigungen</h3>
      <PushSettings />
      {invite && (
        <>
          <h3 className="sub">Einladungscode eines Stammtischs</h3>
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              void join();
            }}
          >
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Code" maxLength={8} aria-label="Einladungscode" autoCapitalize="characters" />
            <button disabled={code.trim().length < 6}>Beitreten</button>
          </form>
        </>
      )}
      {joined && (
        <p className="small" role="status">
          Du bist jetzt im Stammtisch „{joined}“.
        </p>
      )}
      {error && (
        <p className="small error" role="alert">
          {error}
        </p>
      )}
      <div className="row end">
        <button className="primary" onClick={onDone}>
          Einrichtung abschließen
        </button>
      </div>
    </Page>
  );
}
