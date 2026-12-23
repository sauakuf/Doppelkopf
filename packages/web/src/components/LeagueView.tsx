import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { RATING_START } from '@doppelkopf/engine';
import { type Account, liga, loadAccount, login, loginLink, saveAccount } from '../account';
import { normServer } from '../beta';
import { serverBase } from '../error-report';
import { type Audience, DEFAULT_LOOK } from '../profile';
import { startProfile } from '../profile-store';
import { RatingChart, RatingTable, fmtRating as fmt } from './RatingView';
import { seriesStyle, type SeriesStyle } from './LineChart';
import { AUDIENCE_TEXT, Choices } from './Choices';
import { Select } from './Field';
import { DeleteAccount, PrivacyLink } from './AccountPrivacy';

interface Member {
  id: string;
  name: string;
  start: number | null;
  games: number;
}
interface Group {
  id: string;
  name: string;
  code: string;
  season: number;
  owner: string;
  members: Member[];
  votes: string[];
}
interface Standing {
  id: string;
  name: string;
  rating: number;
  games: number;
  computer?: boolean;
}
interface Board {
  scope: string;
  players: Standing[];
  history: Record<string, { t: string; r: number }[]>;
  season?: number;
}

/** Welches Spiel die Ranglisten zeigen (für die Namen der Computerstufen). */
const GameCtx = createContext<'doppelkopf' | 'skat'>('doppelkopf');

/**
 * Online-Rangliste mit Spielerkonto: global, je Gruppe, je Saison und als Dauerwertung.
 * `game`: Skat wird getrennt gewertet (eigene Ranglisten, dasselbe Konto und dieselben Gruppen).
 */
export function LeagueView({ serverUrl, suggestedName, game }: { serverUrl: string; suggestedName: string; game?: 'skat' }) {
  const [account, setAccount] = useState<Account | null>(() => loadAccount(serverUrl));
  if (!account) return <AccountSetup serverUrl={serverUrl} suggestedName={suggestedName} onDone={setAccount} />;
  return (
    <GameCtx.Provider value={game ?? 'doppelkopf'}>
      <LoggedIn
        account={account}
        game={game}
        onLogout={() => {
          saveAccount(null);
          setAccount(null);
        }}
      />
    </GameCtx.Provider>
  );
}

/** Konto anlegen oder anmelden. `intro`: Erklärung, wenn es nicht um die Rangliste geht. */
export function AccountSetup({ serverUrl, suggestedName, onDone, intro }: { serverUrl: string; suggestedName: string; onDone: (a: Account) => void; intro?: string }) {
  const [name, setName] = useState(suggestedName);
  const [audience, setAudience] = useState<Audience>(DEFAULT_LOOK.audience);
  const own = serverBase();
  // Profile gibt es nur auf dem Server dieser App.
  const withProfile = !!own && normServer(own) === normServer(serverUrl);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<Account>) => {
    setBusy(true);
    setError('');
    try {
      onDone(await f());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="league-setup">
      <p className="small">
        {intro ??
          'Für die Online-Rangliste brauchst du ein Spielerkonto. Es hat kein Passwort: Du bekommst einen Anmeldecode, mit dem du dich auch auf anderen Geräten anmeldest. Gewertet werden beendete Runden an Server-Tischen („Server spielt“).'}
      </p>
      <h3 className="sub">Neues Konto</h3>
      <div className="row">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Dein Name" maxLength={20} aria-label="Name für das Konto" />
      </div>
      {withProfile && (
        <>
          <Choices title="Wer sieht mein Profil?" texts={AUDIENCE_TEXT} value={audience} onPick={setAudience} />
          <p className="small">Das Profil zeigt deine Statistik und deine Erfolge. Ändern kannst du das jederzeit unter „Mein Profil“ → „Bearbeiten“.</p>
        </>
      )}
      <div className="row">
        <button className="primary" disabled={busy || !name.trim()} onClick={() => run(async () => {
          const a = await liga<{ id: string; name: string; secret: string }>(serverUrl, 'konto-neu', { name });
          const acc = { server: serverUrl, ...a };
          if (withProfile) startProfile(acc, audience);
          saveAccount(acc);
          return acc;
        })}>
          Konto anlegen
        </button>
      </div>
      <h3 className="sub">Schon ein Konto?</h3>
      <div className="row">
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Anmeldecode, z. B. ABCD-EFGH-…" aria-label="Anmeldecode" autoCapitalize="characters" />
        <button disabled={busy || code.trim().length < 8} onClick={() => run(() => login(serverUrl, code))}>
          Anmelden
        </button>
      </div>
      {error && <p className="small error">{error}</p>}
      <p className="small">
        Was der Server speichert und wie du das Konto wieder löschst: <PrivacyLink server={serverUrl} />
      </p>
    </div>
  );
}

function LoggedIn({ account, onLogout, game }: { account: Account; onLogout: () => void; game?: 'skat' }) {
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [error, setError] = useState('');
  const [view, setView] = useState<string>('global');
  const [season, setSeason] = useState<number | 'dauer' | null>(null);
  const [showCode, setShowCode] = useState(false);
  const call = useCallback(<T,>(op: string, body: Record<string, unknown> = {}) => liga<T>(account.server, op, { secret: account.secret, ...(game ? { game } : {}), ...body }), [account, game]);
  const reload = useCallback(() => {
    call<{ groups: Group[] }>('konto')
      .then((r) => setGroups(r.groups))
      .catch((e: Error) => setError(e.message));
  }, [call]);
  useEffect(reload, [reload]);
  const group = groups?.find((g) => g.id === view) ?? null;
  const updateGroup = (g: Group) => setGroups((gs) => (gs ?? []).map((x) => (x.id === g.id ? g : x)));

  return (
    <div className="league">
      <div className="row league-head">
        <span className="small">
          Angemeldet als <b>{account.name}</b>
        </span>
        <button className="link" onClick={() => setShowCode((x) => !x)}>
          {showCode ? 'Anmeldecode ausblenden' : 'Anmeldecode zeigen'}
        </button>
      </div>
      {showCode && (
        <div className="league-code small">
          <p>
            Anmeldecode: <code>{account.secret}</code>. Damit meldest du dich auf einem anderen Gerät an (Statistik → Rangliste → Online). Gib ihn niemandem, sonst spielt er unter
            deinem Namen.
          </p>
          <div className="row">
            <button onClick={() => void navigator.clipboard?.writeText(loginLink(account))}>Anmeldelink kopieren</button>
            <button onClick={onLogout}>Auf diesem Gerät abmelden</button>
          </div>
          <DeleteAccount account={account} onDone={onLogout} />
        </div>
      )}
      {error && <p className="small error">{error}</p>}
      <div className="row league-pick">
        <label className="field">
          Wertung
          <Select
            value={view}
            options={[['global', 'Global (alle Konten)'], ...(groups ?? []).map((g) => [g.id, `Gruppe ${g.name}`] as const)]}
            onChange={(v) => {
              setView(v);
              setSeason(null);
            }}
          />
        </label>
        {group && (
          <label className="field">
            Zeitraum
            <Select<number | 'dauer'>
              value={season ?? group.season}
              options={[...Array.from({ length: group.season }, (_, i) => group.season - i).map((n) => [n, `Saison ${n}${n === group.season ? ' (läuft)' : ''}`] as const), ['dauer', 'Dauerwertung']]}
              onChange={setSeason}
            />
          </label>
        )}
      </div>
      {group ? (
        <GroupBoard key={`${group.id}:${season}:${group.season}:${group.members.map((m) => `${m.id}=${m.start}`).join()}`} call={call} group={group} season={season} me={account.id} />
      ) : (
        <GlobalBoard call={call} me={account.id} />
      )}
      {group && <GroupAdmin group={group} me={account.id} call={call} onChange={updateGroup} onLeft={() => (setView('global'), reload())} />}
      <GroupJoin
        call={call}
        onJoined={(g) => {
          setGroups((gs) => [...(gs ?? []).filter((x) => x.id !== g.id), g]);
          setView(g.id);
          setSeason(null);
        }}
      />
    </div>
  );
}

function useBoard(load: () => Promise<Board>) {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    load()
      .then(setBoard)
      .catch((e: Error) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { board, error };
}

function GlobalBoard({ call, me }: { call: <T>(op: string, body?: Record<string, unknown>) => Promise<T>; me: string }) {
  const { board, error } = useBoard(() => call<Board>('rangliste', { scope: 'global' }));
  if (error) return <p className="small error">{error}</p>;
  if (!board) return <p className="small">Lade die Rangliste …</p>;
  const humans = board.players.filter((p) => !p.computer);
  return (
    <>
      <RatingChart history={board.history} players={[{ id: me, name: 'Du', mine: true }]} label="Dein globaler Rangwert" />
      {humans.length ? <StandingTable rows={board.players} me={me} /> : <p className="small">Noch keine Runde an Server-Tischen gewertet.</p>}
    </>
  );
}

function GroupBoard({ call, group, season, me }: { call: <T>(op: string, body?: Record<string, unknown>) => Promise<T>; group: Group; season: number | 'dauer' | null; me: string }) {
  const { board, error } = useBoard(() => call<Board>('rangliste', { scope: 'gruppe', group: group.id, ...(season !== null ? { season } : {}) }));
  if (error) return <p className="small error">{error}</p>;
  if (!board) return <p className="small">Lade die Rangliste …</p>;
  const players = group.members.map((m) => ({ id: m.id, name: m.name, mine: m.id === me }));
  const styleOf = new Map(group.members.map((m, i) => [m.id, seriesStyle(i)]));
  return (
    <>
      {group.members.some((m) => board.history[m.id]?.length) ? (
        <RatingChart history={board.history} players={players} label="Rangwerte der Gruppe im Verlauf" />
      ) : (
        <p className="small">In diesem Zeitraum noch keine gewertete Runde. Die Gruppe wertet, wenn mindestens 4 Mitglieder und sonst niemand am Server-Tisch sitzen.</p>
      )}
      <StandingTable rows={board.players} me={me} styleOf={styleOf} />
    </>
  );
}

function StandingTable({ rows, me, styleOf }: { rows: Standing[]; me: string; styleOf?: Map<string, SeriesStyle> }) {
  const game = useContext(GameCtx);
  return <RatingTable rows={rows} mine={me} game={game} unit={game === 'skat' ? 'Listen' : 'Runden'} styleOf={styleOf} />;
}

function GroupAdmin({ group, me, call, onChange, onLeft }: { group: Group; me: string; call: <T>(op: string, body?: Record<string, unknown>) => Promise<T>; onChange: (g: Group) => void; onLeft: () => void }) {
  const [error, setError] = useState('');
  const owner = group.owner === me;
  const voted = group.votes.includes(me);
  const act = (f: Promise<Group | unknown>, done?: (r: unknown) => void) =>
    f.then((r) => (done ? done(r) : onChange(r as Group))).catch((e: Error) => setError(e.message));
  return (
    <details className="league-admin">
      <summary>Gruppe {group.name} verwalten</summary>
      <p className="small">
        Einladungscode: <code>{group.code}</code>. Wer ihn unter „Gruppe beitreten“ eingibt, ist dabei. Gewertet wird für die Gruppe, wenn mindestens 4 Mitglieder und sonst niemand
        am Server-Tisch sitzen.
      </p>
      <h3 className="sub">Startwerte (Saison {group.season})</h3>
      <p className="small">
        {owner
          ? 'Für Mitglieder, die in dieser Saison noch nicht gespielt haben, kannst du einen Startwert festlegen, etwa wenn ihr mitten in einer Saison einsteigt. Leer heißt 120.'
          : 'Startwerte legt fest, wer die Gruppe angelegt hat.'}
      </p>
      <table className="league-members">
        <tbody>
          {group.members.map((m) => (
            <tr key={m.id}>
              <td>
                {m.name}
                {m.id === group.owner ? ' (angelegt)' : ''}
              </td>
              <td className="num">
                {owner && m.games === 0 ? (
                  <input
                    type="number"
                    inputMode="decimal"
                    defaultValue={m.start ?? ''}
                    placeholder="120"
                    aria-label={`Startwert ${m.name}`}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v === String(m.start ?? '')) return;
                      act(call<Group>('startwert', { group: group.id, member: m.id, start: v === '' ? null : Number(v.replace(',', '.')) }));
                    }}
                  />
                ) : (
                  <span className="small">{m.games ? `${m.games} Runden` : `Start ${fmt(m.start ?? RATING_START)}`}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 className="sub">Saison beenden</h3>
      <p className="small">
        Stimmen 4 Mitglieder dafür, endet Saison {group.season}. In der nächsten fangen alle wieder bei 120 an; die Dauerwertung läuft weiter. Bisher dafür: {group.votes.length} von 4
        {group.votes.length ? ` (${group.members.filter((m) => group.votes.includes(m.id)).map((m) => m.name).join(', ')})` : ''}.
      </p>
      <div className="row">
        <button onClick={() => act(call<Group>('saison-ende', { group: group.id, vote: !voted }))}>{voted ? 'Stimme zurücknehmen' : `Für das Ende von Saison ${group.season} stimmen`}</button>
        <button className="link" onClick={() => act(call('gruppe-verlassen', { group: group.id }), onLeft)}>
          Gruppe verlassen
        </button>
      </div>
      {error && <p className="small error">{error}</p>}
    </details>
  );
}

function GroupJoin({ call, onJoined }: { call: <T>(op: string, body?: Record<string, unknown>) => Promise<T>; onJoined: (g: Group) => void }) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const go = (p: Promise<Group>) =>
    p
      .then((g) => {
        setName('');
        setCode('');
        setError('');
        onJoined(g);
      })
      .catch((e: Error) => setError(e.message));
  return (
    <details className="league-admin">
      <summary>Gruppe anlegen oder beitreten</summary>
      <div className="row">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name der Gruppe" maxLength={20} aria-label="Name der neuen Gruppe" />
        <button disabled={!name.trim()} onClick={() => go(call<Group>('gruppe-neu', { name }))}>
          Anlegen
        </button>
      </div>
      <div className="row">
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Einladungscode" aria-label="Einladungscode" autoCapitalize="characters" maxLength={8} />
        <button disabled={code.trim().length < 6} onClick={() => go(call<Group>('gruppe-beitreten', { code }))}>
          Beitreten
        </button>
      </div>
      {error && <p className="small error">{error}</p>}
    </details>
  );
}

