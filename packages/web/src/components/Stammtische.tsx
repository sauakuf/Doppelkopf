/** Übersicht „Stammtische“: die eigenen festen Tische, wer gerade dort ist, Hineingehen, Statistik zum Einblenden. */
import { useCallback, useEffect, useState } from 'react';
import { type Account, liga, loadAccount } from '../account';
import { isNativeApp, loadBeta } from '../beta';
import { shortDate } from '../format';
import { hasPoints, tableGameName } from '../net/stammtisch';
import { unlockSound } from '../notify';
import { loadOnline, savedServerUrl } from '../online-choice';
import { formatPoints } from '../points';
import { type GameStats, type MyTable, hereText, setStatsShown, shownStats } from '../stammtisch';
import { tableLink } from '../table-link';
import { Crest } from './Crest';
import { Dialog } from './Dialog';
import { Select } from './Field';
import { AccountSetup } from './AccountSetup';
import { type OnlineSession, joinTable, netConfig } from './Online';
import { TableLookDialog } from './TableLookDialog';
import { TextShareButton } from './Share';
import { dealUnit } from '../stammtisch-day';
import { Mitglieder } from './Mitglieder';
import { stammtischInvite } from './StammtischLobby';
import { StammtischDay } from './StammtischDay';
import { StammtischRekorde } from './StammtischRekorde';

/** So oft wird nachgesehen, wer gerade da ist. */
const REFRESH_MS = 10_000;

/** Der Server mit den Konten: der des Kontos, der eingetragene, der der App, sonst der, von dem diese Seite kommt. `undefined`: wird noch gesucht. */
export function useServer(): string | null | undefined {
  const [url, setUrl] = useState<string | null | undefined>(() => loadAccount()?.server || savedServerUrl() || (isNativeApp() ? (loadBeta()?.server ?? null) : undefined));
  useEffect(() => {
    if (url !== undefined) return;
    fetch(new URL('./server-info', location.href), { signal: AbortSignal.timeout(3000) })
      .then((r) => r.json() as Promise<{ doppelkopf?: number }>)
      .then((j) => setUrl(j.doppelkopf ? location.origin : null))
      .catch(() => setUrl(null));
  }, []);
  return url;
}

export function Stammtische({ onClose, onReady }: { onClose: () => void; onReady: (s: OnlineSession) => void }) {
  const server = useServer();
  const [account, setAccount] = useState<Account | null>(() => loadAccount());
  const [open, setOpen] = useState<{ what: 'tag' | 'rekorde'; table: MyTable } | null>(null);
  const [styling, setStyling] = useState<MyTable | null>(null);
  if (open && account) {
    const View = open.what === 'tag' ? StammtischDay : StammtischRekorde;
    return <View account={account} group={open.table.id} name={open.table.name} onClose={() => setOpen(null)} />;
  }
  if (styling && account)
    return <TableLookDialog name={styling.name} look={styling.look} onSave={(look) => liga(account.server, 'stammtisch-aussehen', { secret: account.secret, group: styling.id, look })} onClose={() => setStyling(null)} />;
  return (
    <Dialog title="Stammtische" onClose={onClose}>
      {server === undefined ? (
        <p className="small">Suche den Server …</p>
      ) : server === null ? (
        <p>Stammtische liegen auf eurem eigenen Server. Trage ihn unter „Online spielen“ → „Über eigenen Server“ ein.</p>
      ) : account ? (
        <Tables account={account} onReady={onReady} onOpen={(what, table) => setOpen({ what, table })} onStyle={setStyling} />
      ) : (
        <AccountSetup
          serverUrl={server}
          suggestedName={loadOnline().name}
          onDone={setAccount}
          intro="Ein Stammtisch ist ein fester Tisch für eure Gruppe. Er behält seinen Link und Code, jedes Mitglied kann jederzeit hineingehen und auf die anderen warten. Dafür brauchst du ein Spielerkonto. Es hat kein Passwort: Du bekommst einen Anmeldecode, mit dem du dich auch auf anderen Geräten anmeldest."
        />
      )}
      <div className="row end">
        <button onClick={onClose}>Schließen</button>
      </div>
    </Dialog>
  );
}

function Tables({ account, onReady, onOpen, onStyle }: { account: Account; onReady: (s: OnlineSession) => void; onOpen: (what: 'tag' | 'rekorde', t: MyTable) => void; onStyle: (t: MyTable) => void }) {
  const [tables, setTables] = useState<MyTable[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [stats, setStats] = useState(shownStats);
  /** Welcher Stammtisch gerade umbenannt wird. */
  const [naming, setNaming] = useState<{ id: string; name: string } | null>(null);
  /** Bei welchem Stammtisch die Mitglieder aufgeklappt sind. */
  const [managing, setManaging] = useState<string | null>(null);
  const call = useCallback(<T,>(op: string, body: Record<string, unknown> = {}) => liga<T>(account.server, op, { secret: account.secret, ...body }), [account]);
  const reload = useCallback(
    () =>
      call<{ tables: MyTable[] }>('stammtische').then(
        (r) => {
          setTables(r.tables);
          setError('');
        },
        (e: Error) => setError(e.message),
      ),
    [call],
  );
  useEffect(() => {
    void reload();
    const t = setInterval(() => document.visibilityState === 'visible' && void reload(), REFRESH_MS);
    return () => clearInterval(t);
  }, [reload]);
  const { cfg } = netConfig('server', account.server);
  const enter = async (t: MyTable) => {
    unlockSound();
    setBusy(true);
    setError('');
    try {
      onReady(await joinTable(cfg, t.code, account.name, loadOnline().token));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const add = (op: 'gruppe-neu' | 'gruppe-beitreten', body: Record<string, unknown>) =>
    call(op, body)
      .then(() => {
        setName('');
        setCode('');
        return reload();
      })
      .catch((e: Error) => setError(e.message));
  const rename = (t: { id: string; name: string }) =>
    call('gruppe-name', { group: t.id, name: t.name })
      .then(() => {
        setNaming(null);
        return reload();
      })
      .catch((e: Error) => setError(e.message));

  return (
    <>
      {!tables && !error && <p className="small">Lade deine Stammtische …</p>}
      {tables?.length === 0 && <p>Du hast noch keinen Stammtisch. Lege einen an, oder gib den Code ein, den du bekommen hast.</p>}
      <ul className="stammtische">
        {tables?.map((t) => (
          <li key={t.id}>
            <div className="stammtisch-head">
              {t.look && <Crest look={t.look} name={t.name} />}
              <div>
                <b>{t.name}</b>
                <span className={t.here.length ? 'here some' : 'here'}>{hereText(t)}</span>
                {t.here.length > 0 && <span className="small">{t.here.join(', ')}</span>}
                <span className="small">
                  {tableGameName(t.game)} · {t.members.length} {t.members.length === 1 ? 'Mitglied' : 'Mitglieder'} · Code <code>{t.code}</code>{t.closed && ' · geschlossen'}
                </span>
              </div>
              <button className="primary" disabled={busy} aria-label={`${t.name}: Hineingehen`} onClick={() => void enter(t)}>
                Hineingehen
              </button>
            </div>
            <div className="row">
              <button aria-expanded={stats.includes(t.id)} onClick={() => setStats(setStatsShown(t.id, !stats.includes(t.id)))}>
                {stats.includes(t.id) ? 'Statistik ausblenden' : 'Statistik einblenden'}
              </button>
              <button onClick={() => onOpen('rekorde', t)}>Bestenliste</button>
              <button onClick={() => onOpen('tag', t)}>Tagesrückblick</button>
              <button aria-expanded={managing === t.id} onClick={() => setManaging(managing === t.id ? null : t.id)}>
                Mitglieder{t.voting && ' (Abstimmung läuft)'}
              </button>
              <button aria-expanded={naming?.id === t.id} onClick={() => setNaming(naming?.id === t.id ? null : { id: t.id, name: t.name })}>
                Umbenennen
              </button>
              <button onClick={() => onStyle(t)}>Aussehen</button>
              <TextShareButton title={t.name} label="Link teilen" text={() => stammtischInvite(t.name, t.code, tableLink(t.code, cfg))} />
            </div>
            {naming?.id === t.id && (
              <form
                className="row stammtisch-name"
                onSubmit={(e) => {
                  e.preventDefault();
                  void rename(naming);
                }}
              >
                <input value={naming.name} onChange={(e) => setNaming({ ...naming, name: e.target.value })} onFocus={(e) => e.target.select()} autoFocus maxLength={20} aria-label="Neuer Name" />
                <button className="primary" disabled={!naming.name.trim() || naming.name.trim() === t.name}>
                  Speichern
                </button>
              </form>
            )}
            {managing === t.id && (
              <Mitglieder
                call={call}
                table={t}
                me={account.id}
                onChange={() => void reload()}
                onLeft={() => {
                  setManaging(null);
                  void reload();
                }}
              />
            )}
            {stats.includes(t.id) && <Stats call={call} id={t.id} />}
          </li>
        ))}
      </ul>
      {error && <p className="small share-error">{error}</p>}
      <h3 className="sub">Neuer Stammtisch</h3>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          void add('gruppe-neu', { name });
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, z. B. Donnerstagsrunde" maxLength={20} aria-label="Name des Stammtischs" />
        <button disabled={!name.trim()}>Anlegen</button>
      </form>
      <h3 className="sub">Mit Code beitreten</h3>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          void add('gruppe-beitreten', { code });
        }}
      >
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Code" maxLength={8} aria-label="Code des Stammtischs" autoCapitalize="characters" />
        <button disabled={code.trim().length < 6}>Beitreten</button>
      </form>
    </>
  );
}

/** Alle Partien an diesem Tisch, je Spiel. */
function Stats({ call, id }: { call: <T>(op: string, body?: Record<string, unknown>) => Promise<T>; id: string }) {
  const [games, setGames] = useState<GameStats[] | null>(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    call<{ games: GameStats[] }>('stammtisch-statistik', { group: id }).then((r) => setGames(r.games), (e: Error) => setError(e.message));
  }, [call, id]);
  if (error) return <p className="small share-error">{error}</p>;
  if (!games) return <p className="small">Lade die Statistik …</p>;
  const g = games.find((x) => x.game === picked) ?? games[0];
  if (!g) return <p className="small">Hier wurde noch keine Partie zu Ende gespielt.</p>;
  const points = hasPoints(g.game);
  return (
    <div className="stammtisch-stats">
      {games.length > 1 && (
        <label className="field">
          Spiel
          <Select value={g.game} options={games.map((x) => [x.game, tableGameName(x.game)] as const)} onChange={setPicked} />
        </label>
      )}
      <table>
        <thead>
          <tr>
            <th>{tableGameName(g.game)}</th>
            <th className="num">Partien</th>
            <th className="num">Siege</th>
            {points && <th className="num">Punkte</th>}
          </tr>
        </thead>
        <tbody>
          {g.players.map((p) => (
            <tr key={p.id}>
              <td>
                {p.name}
                {p.guest ? ' (Gast)' : ''}
              </td>
              <td className="num">{p.rounds}</td>
              <td className="num">{p.wins}</td>
              {points && <td className="num">{formatPoints(p.points)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="small">{g.game === 'maumau' || g.game === 'romme' ? 'Punkte sind hier Minuspunkte. ' : ''}Gezählt wird jede zu Ende gespielte Partie an diesem Tisch, auch mit Gästen und Computern.</p>
      <details>
        <summary>Letzte Partien</summary>
        <ul className="small">
          {g.recent.map((r) => (
            <li key={r.t}>
              {shortDate(r.t)}, {r.deals} {dealUnit(g.game, r.deals)}: {r.players.map((p) => (points ? `${p.name} ${formatPoints(p.points)}` : p.name)).join(', ')}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
