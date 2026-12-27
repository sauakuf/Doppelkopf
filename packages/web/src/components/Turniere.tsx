/** Turniere: Übersicht, Anmeldung mit Setzliste, laufende Runde, Gesamtwertung und Siegerbild. */
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { type Account, liga, loadAccount } from '../account';
import { tableGameName } from '../net/stammtisch';
import { type ToHost, normalizeCode } from '../net/protocol';
import { playReminderSound, playSound, unlockSound } from '../notify';
import { loadOnline } from '../online-choice';
import { formatPoints } from '../points';
import { PrefsCtx } from '../prefs-context';
import { rulesSummary, sanitizeRules } from '../rules';
import { parseTurnierLink, turnierLink } from '../table-link';
import { TABLE_SIZE, TURNIER_GAMES, TURNIER_MODES, TURNIER_PLAYERS, TURNIER_ROUNDS, type Turnier, type TurnierEntry, type TurnierMode, type TurnierTable, dealsPerRound, myTable, standings, tableSizes } from '../turnier';
import { turnierImage, turnierText, winners } from '../turnier-image';
import { AccountSetup } from './AccountSetup';
import { Dialog } from './Dialog';
import { Select } from './Field';
import { ImageDialog } from './ImageDialog';
import { type LobbyMode, LobbyModeCtx } from './LobbyMode';
import { type OnlineSession, joinTable, netConfig } from './Online';
import { EDITORS } from './OnlineGame';
import { TextShareButton } from './Share';
import { useServer } from './Stammtische';

/** So oft wird nachgesehen, ob sich etwas getan hat. */
const REFRESH_MS = 5_000;

type Call = <T>(op: string, body?: Record<string, unknown>) => Promise<T>;
type Ready = (s: OnlineSession) => void;

export function Turniere({ start, onClose, onReady }: { /** Gleich dieses Turnier zeigen (Link, oder zurück vom Tisch). */ start?: string; onClose: () => void; onReady: Ready }) {
  const server = useServer();
  const [account, setAccount] = useState<Account | null>(() => loadAccount());
  const [open, setOpen] = useState(start);
  if (account && open) return <OneTurnier key={open} account={account} id={open} onBack={() => setOpen(undefined)} onClose={onClose} onReady={onReady} />;
  return (
    <Dialog title="Turniere" onClose={onClose}>
      {server === undefined ? (
        <p className="small">Suche den Server …</p>
      ) : server === null ? (
        <p>Turniere laufen auf eurem eigenen Server. Trage ihn unter „Online spielen“ → „Über eigenen Server“ ein.</p>
      ) : account ? (
        <Overview account={account} onOpen={setOpen} />
      ) : (
        <AccountSetup
          serverUrl={server}
          suggestedName={loadOnline().name}
          onDone={setAccount}
          intro={`${open ? 'Du bist zu einem Turnier eingeladen. ' : ''}In einem Turnier spielt ihr mehrere Runden an einem oder mehreren Tischen, und am Ende gibt es eine Gesamtwertung. Dafür brauchst du ein Spielerkonto. Es hat kein Passwort: Du bekommst einen Anmeldecode, mit dem du dich auch auf anderen Geräten anmeldest.`}
        />
      )}
      <div className="row end">
        <button onClick={onClose}>Schließen</button>
      </div>
    </Dialog>
  );
}

const useCall = (account: Account): Call => useCallback((op, body = {}) => liga(account.server, op, { secret: account.secret, ...body }), [account]);

/** Jetzt laden und dann regelmäßig, solange die Seite zu sehen ist. */
function useRefresh(load: () => Promise<unknown>, on: boolean) {
  useEffect(() => {
    if (!on) return;
    void load();
    const again = () => document.visibilityState === 'visible' && void load();
    const t = setInterval(again, REFRESH_MS);
    document.addEventListener('visibilitychange', again);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', again);
    };
  }, [load, on]);
}

const stateText = (e: TurnierEntry) => (e.state === 'offen' ? 'Anmeldung läuft' : e.state === 'ende' ? 'beendet' : `Runde ${e.round} von ${e.rounds}`);

function Overview({ account, onOpen }: { account: Account; onOpen: (id: string) => void }) {
  const call = useCall(account);
  const [list, setList] = useState<TurnierEntry[] | null>(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const load = useCallback(
    () =>
      call<{ list: TurnierEntry[] }>('turniere').then(
        (r) => {
          setList(r.list);
          setError('');
        },
        (e: Error) => setError(e.message),
      ),
    [call],
  );
  useRefresh(load, true);
  const go = (op: string, body: Record<string, unknown>) =>
    call<Turnier>(op, body).then(
      (t) => onOpen(t.id),
      (e: Error) => setError(e.message),
    );
  return (
    <>
      {!list && !error && <p className="small">Lade deine Turniere …</p>}
      {list?.length === 0 && <p>Mehrere Runden an einem oder mehreren Tischen, mit Setzliste, Gesamtwertung und Siegerbild. Lege ein Turnier an, oder gib den Code ein, den du bekommen hast.</p>}
      <ul className="stammtische">
        {list?.map((e) => (
          <li key={e.id}>
            <div className="stammtisch-head">
              <div>
                <b>{e.name}</b>
                <span className={e.waiting ? 'here some' : 'here'}>{e.waiting ? `${stateText(e)}, du bist dran` : stateText(e)}</span>
                <span className="small">
                  {tableGameName(e.game)} · {e.players} Spieler
                </span>
              </div>
              <button className={e.state === 'ende' ? undefined : 'primary'} aria-label={`${e.name}: Öffnen`} onClick={() => onOpen(e.id)}>
                Öffnen
              </button>
            </div>
          </li>
        ))}
      </ul>
      {error && (
        <p className="small share-error" role="alert">
          {error}
        </p>
      )}
      <h3 className="sub">Neues Turnier</h3>
      <form
        className="row turnier-form"
        onSubmit={(e) => {
          e.preventDefault();
          void go('turnier-neu', { name });
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, z. B. Weihnachtsturnier" maxLength={30} aria-label="Name des Turniers" />
        <button disabled={!name.trim()}>Anlegen</button>
      </form>
      <h3 className="sub">Mit Code beitreten</h3>
      <form
        className="row turnier-form"
        onSubmit={(e) => {
          e.preventDefault();
          void go('turnier-beitreten', { id: code });
        }}
      >
        <input value={code} onChange={(e) => setCode(parseTurnierLink(e.target.value) ?? normalizeCode(e.target.value))} placeholder="Code oder Link" aria-label="Code des Turniers" autoCapitalize="characters" />
        <button disabled={code.length < 6}>Beitreten</button>
      </form>
    </>
  );
}

function OneTurnier({ account, id, onBack, onClose, onReady }: { account: Account; id: string; onBack: () => void; onClose: () => void; onReady: Ready }) {
  const call = useCall(account);
  const [t, setT] = useState<Turnier | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [picture, setPicture] = useState(false);
  const [sure, setSure] = useState<{ text: string; yes: string; op: string; body?: Record<string, unknown> } | null>(null);
  // Eine Antwort, die vor der letzten Änderung losgeschickt wurde, zeigt noch den alten Stand.
  const turn = useRef(0);
  const load = useCallback(() => {
    const mine = turn.current;
    return call<Turnier>('turnier', { id }).then(
      (x) => {
        if (mine !== turn.current) return;
        setT(x);
        setError('');
      },
      (e: Error) => mine === turn.current && setError(e.message),
    );
  }, [call, id]);
  useRefresh(load, t?.state !== 'ende' && !editing);
  useTableCall(t, account.id);
  const run = async (op: string, body: Record<string, unknown> = {}) => {
    turn.current++;
    setBusy(true);
    setError('');
    try {
      const x = await call<Turnier | { gone: true }>(op, { id, ...body });
      turn.current++;
      if ('gone' in x) return onBack();
      setT(x);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const enter = async (table: TurnierTable, watching: boolean) => {
    unlockSound();
    setBusy(true);
    setError('');
    try {
      onReady(await joinTable(netConfig('server', account.server).cfg, table.code, account.name, loadOnline().token, watching));
    } catch (e) {
      const text = (e as Error).message;
      setError(text.includes('kein Tisch offen') ? 'An diesem Tisch ist die Runde schon zu Ende.' : text);
      setBusy(false);
      void load();
    }
  };

  if (t && editing)
    return (
      <SetupEditor
        t={t}
        account={account}
        onClose={() => setEditing(false)}
        onSave={(setup) => {
          setEditing(false);
          void run('turnier-einstellen', { setup });
        }}
      />
    );
  if (t && picture) return <WinnerPicture t={t} onClose={() => setPicture(false)} />;
  const lead = t?.owner === account.id;
  const me = t?.players.find((p) => p.id === account.id);
  return (
    <Dialog title={t?.name ?? 'Turnier'} wide={!!t && t.state !== 'offen'} onClose={onClose}>
      {!t && !error && <p className="small">Lade das Turnier …</p>}
      {t?.state === 'offen' && <SignUp t={t} me={account.id} lead={lead} busy={busy} run={run} onEdit={() => setEditing(true)} server={account.server} />}
      {t?.state === 'laeuft' && <Running t={t} me={account.id} busy={busy} onEnter={(x, w) => void enter(x, w)} onSkip={lead ? (x, no) => setSure({ text: `Tisch ${no} ohne Ergebnis beenden? Alle dort bekommen in dieser Runde 0 Punkte.`, yes: 'Tisch beenden', op: 'turnier-tisch-beenden', body: { code: x.code } }) : undefined} />}
      {t?.state === 'ende' && (
        <p className="turnier-winner">
          <span aria-hidden="true">🏆</span> <b>{winners(standings(t))}</b> {standings(t).filter((r) => r.place === 1).length > 1 ? 'gewinnen' : 'gewinnt'} das Turnier.
        </p>
      )}
      {t && t.state !== 'offen' && <Standings t={t} me={account.id} />}
      {error && (
        <p className="small share-error" role="alert">
          {error}
        </p>
      )}
      {sure && (
        <div className="proposal" role="alertdialog" aria-label="Sicher?">
          <p>{sure.text}</p>
          <div className="row">
            <button
              className="primary"
              disabled={busy}
              onClick={() => {
                setSure(null);
                void run(sure.op, sure.body);
              }}
            >
              {sure.yes}
            </button>
            <button onClick={() => setSure(null)}>Doch nicht</button>
          </div>
        </div>
      )}
      <div className="row end sticky-foot">
        <button onClick={onBack}>Alle Turniere</button>
        {t && lead && !sure && t.state !== 'laeuft' && <button onClick={() => setSure({ text: `„${t.name}“ für alle löschen?`, yes: 'Turnier löschen', op: 'turnier-loeschen' })}>Löschen</button>}
        {t && me && !me.out && !sure && (t.state === 'laeuft' || (t.state === 'offen' && !lead)) && (
          <button
            onClick={() =>
              t.state === 'offen'
                ? void run('turnier-verlassen')
                : setSure({ text: `Aus dem Turnier aussteigen? Ab der nächsten Runde bist du nicht mehr gesetzt, deine Punkte bleiben stehen.${lead ? ' Die Leitung geht an den Nächsten auf der Setzliste.' : ''}`, yes: 'Aussteigen', op: 'turnier-verlassen' })
            }
          >
            {t.state === 'offen' ? 'Abmelden' : 'Aussteigen'}
          </button>
        )}
        {t?.state === 'offen' && !me && (
          <button className="primary" disabled={busy} onClick={() => void run('turnier-beitreten')}>
            Mitspielen
          </button>
        )}
        {t?.state === 'offen' && lead && (
          <button className="primary" disabled={busy || t.players.length < TURNIER_PLAYERS.min} onClick={() => void run('turnier-start')}>
            Turnier starten
          </button>
        )}
        {t?.state === 'ende' && (
          <button className="primary" onClick={() => setPicture(true)}>
            Siegerbild
          </button>
        )}
      </div>
    </Dialog>
  );
}

/** Ton, sobald der eigene Tisch der nächsten Runde bereitsteht, während man hier wartet. */
function useTableCall(t: Turnier | null, me: string) {
  const { reminderSound, sounds } = useContext(PrefsCtx);
  const code = t ? (myTable(t, me)?.table.code ?? '') : null;
  const before = useRef<string | null>(null);
  useEffect(() => {
    const prev = before.current;
    before.current = code;
    if (prev === null || !code || code === prev) return;
    if (sounds.warteraum === 'erinnerung') playReminderSound(reminderSound);
    else playSound(sounds.warteraum);
  }, [code]);
}

function tablesText(t: Turnier): string {
  const size = TABLE_SIZE[t.game];
  const sizes = tableSizes(t.players.length, size);
  const computers = sizes.length * size - t.players.length;
  return `${sizes.length} ${sizes.length === 1 ? 'Tisch' : 'Tische'} zu ${size}${computers ? `, dabei ${computers} Computer` : ''}`;
}

const invite = (t: Turnier, link: string | null) => `Spiel mit bei unserem ${tableGameName(t.game)}-Turnier „${t.name}“! ${link ? `${link}\nOder unter „Turniere“ den Code ${t.id} eingeben.` : `Zahnrad → „Mit anderen spielen“ → „Turniere“ → Code ${t.id}.`}`;

/** Vor dem Start: einladen, Setzliste, Einstellungen. */
function SignUp({ t, me, lead, busy, run, onEdit, server }: { t: Turnier; me: string; lead: boolean; busy: boolean; run: (op: string, body?: Record<string, unknown>) => Promise<void>; onEdit: () => void; server: string }) {
  const link = turnierLink(t.id, netConfig('server', server).cfg);
  const set = (body: Record<string, unknown>) => void run('turnier-einstellen', body);
  const move = (i: number, by: number) => {
    const ids = t.players.map((p) => p.id);
    [ids[i], ids[i + by]] = [ids[i + by]!, ids[i]!];
    set({ order: ids });
  };
  const leader = t.players.find((p) => p.id === t.owner)?.name;
  const rules = t.game === 'doppelkopf' ? rulesSummary(sanitizeRules(t.setup.rules)) : [];
  return (
    <>
      <div className="row">
        <span>
          Code <code aria-label="Turniercode">{t.id}</code>
        </span>
        <TextShareButton title={t.name} label={link ? 'Link teilen' : 'Einladung teilen'} text={() => invite(t, link)} />
      </div>
      {!lead && <p className="small">{leader} leitet das Turnier und startet es, sobald alle da sind.</p>}
      <h3 className="sub">Setzliste ({t.players.length})</h3>
      <p className="small">{t.players.length > TABLE_SIZE[t.game] ? 'In der ersten Runde sitzen die Obersten an verschiedenen Tischen. ' : ''}{tablesText(t)}.</p>
      <ol className="turnier-seeds">
        {t.players.map((p, i) => (
          <li key={p.id}>
            <span>
              {i + 1}. {p.name}
              {p.id === me ? ' (du)' : ''}
            </span>
            {lead && (
              <span className="seed-tools">
                <button disabled={busy || i === 0} aria-label={`${p.name} nach oben`} onClick={() => move(i, -1)}>
                  ▲
                </button>
                <button disabled={busy || i === t.players.length - 1} aria-label={`${p.name} nach unten`} onClick={() => move(i, 1)}>
                  ▼
                </button>
                <button disabled={busy || p.id === me} aria-label={`${p.name} entfernen`} onClick={() => void run('turnier-entfernen', { player: p.id })}>
                  ✕
                </button>
              </span>
            )}
          </li>
        ))}
      </ol>
      {lead && t.players.length > 1 && (
        <div className="row">
          <button disabled={busy} onClick={() => set({ order: 'zufall' })}>
            Auslosen
          </button>
          <button disabled={busy} onClick={() => set({ order: 'rangliste' })}>
            Nach Rangliste
          </button>
        </div>
      )}
      <h3 className="sub">Ablauf</h3>
      {lead ? (
        <>
          <label className="field">
            Spiel
            <Select value={t.game} options={TURNIER_GAMES.map((g) => [g, tableGameName(g)] as const)} onChange={(game) => set({ game })} />
          </label>
          <label className="field">
            Runden
            <Select value={t.rounds} options={Array.from({ length: TURNIER_ROUNDS.max }, (_, i) => [i + 1, `${i + 1} (je ${dealsPerRound(t)} Spiele am Tisch)`] as const)} onChange={(rounds) => set({ rounds })} />
          </label>
          <label className="field">
            Auslosung
            <Select value={t.mode} options={(Object.keys(TURNIER_MODES) as TurnierMode[]).map((m) => [m, TURNIER_MODES[m].name] as const)} onChange={(mode) => set({ mode })} />
          </label>
        </>
      ) : (
        <p>
          <b>{tableGameName(t.game)}</b>, {t.rounds} {t.rounds === 1 ? 'Runde' : 'Runden'} zu {dealsPerRound(t)} Spielen
        </p>
      )}
      <p className="small">{TURNIER_MODES[t.mode].text}</p>
      {rules.length > 0 && (
        <details>
          <summary>Regeln</summary>
          <ul className="small">
            {rules.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </details>
      )}
      {lead && (
        <div className="row">
          <button disabled={busy} onClick={onEdit}>
            Regeln und Spiele je Runde
          </button>
        </div>
      )}
      <p className="small">Gewertet werden die Spielpunkte aller Runden. Bei Gleichstand zählen die gewonnenen Tische, dann die beste einzelne Runde.</p>
    </>
  );
}

/** Der Warteraum des Spiels als Editor für die Regeln, die an allen Tischen gelten. */
function SetupEditor({ t, account, onSave, onClose }: { t: Turnier; account: Account; onSave: (setup: Record<string, unknown>) => void; onClose: () => void }) {
  const Editor = EDITORS[t.game];
  const mode: LobbyMode = { me: 0, title: `${tableGameName(t.game)} im Turnier`, setup: t.setup, readOnly: false, turnier: true };
  const send = (m: unknown) => {
    const x = m as ToHost;
    // Tipps gelten außer bei Doppelkopf für alle; dafür genügt ein Eintrag.
    if (x.t === 'start') onSave({ rounds: x.rounds, level: x.level, style: x.style, moveTime: x.moveTime, rules: x.rules, tips: x.tips?.length ? ['alle'] : [] });
  };
  const s = { kind: 'client', code: '', cfg: netConfig('server', account.server).cfg, link: { send } } as unknown as Extract<OnlineSession, { kind: 'client' }>;
  return (
    <LobbyModeCtx.Provider value={mode}>
      <Editor s={s} names={[account.name]} watch={{}} onLeave={onClose} />
    </LobbyModeCtx.Provider>
  );
}

/** Laufende Runde: der eigene Tisch zuerst, dann die anderen. */
function Running({ t, me, busy, onEnter, onSkip }: { t: Turnier; me: string; busy: boolean; onEnter: (table: TurnierTable, watching: boolean) => void; onSkip?: (table: TurnierTable, no: number) => void }) {
  const round = t.played.at(-1)!;
  const mine = myTable(t, me);
  const names = new Map(t.players.map((p) => [p.id, p.name]));
  const final = t.mode === 'finale' && t.rounds > 1 && t.played.length === t.rounds;
  const open = round.tables.filter((x) => !x.done).length;
  return (
    <>
      <p>
        <b>
          Runde {t.played.length} von {t.rounds}
          {final ? ', Finale' : ''}
        </b>
        {mine?.table.done && ` · Dein Tisch ist fertig. Die nächste Runde beginnt, sobald ${open === 1 ? 'der letzte Tisch' : `die anderen ${open} Tische`} fertig ${open === 1 ? 'ist' : 'sind'}.`}
      </p>
      <ul className="stammtische turnier-tables">
        {round.tables.map((x, i) => {
          const own = mine?.table === x;
          return (
            <li key={x.code} className={own ? 'mine' : undefined}>
              <div className="stammtisch-head">
                <div>
                  <b>
                    Tisch {i + 1}
                    {own ? ', dein Tisch' : ''}
                  </b>
                  <span className="small">
                    {x.players.map((p) => `${names.get(p)}${x.points ? ` ${formatPoints(x.points[p] ?? 0)}` : ''}`).join(', ')}
                    {x.players.length < TABLE_SIZE[t.game] ? ' und Computer' : ''}
                  </span>
                  {x.done && <span className="here">{x.skipped ? 'ohne Ergebnis beendet' : 'fertig'}</span>}
                </div>
                {!x.done && (
                  <button className={own ? 'primary' : undefined} disabled={busy} aria-label={own ? undefined : `Tisch ${i + 1}: Zuschauen`} onClick={() => onEnter(x, !own)}>
                    {own ? 'An den Tisch' : 'Zuschauen'}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {onSkip && (
        <details>
          <summary>Ein Tisch kommt nicht weiter?</summary>
          <p className="small">Als Turnierleitung kannst du ihn ohne Ergebnis beenden. Alle dort bekommen in dieser Runde 0 Punkte, und das Turnier geht weiter.</p>
          <div className="row">
            {round.tables.map(
              (x, i) =>
                !x.done && (
                  <button key={x.code} disabled={busy} onClick={() => onSkip(x, i + 1)}>
                    Tisch {i + 1} ohne Ergebnis beenden
                  </button>
                ),
            )}
          </div>
        </details>
      )}
    </>
  );
}

/** Gesamtwertung mit den Punkten jeder Runde. */
function Standings({ t, me }: { t: Turnier; me: string }) {
  const rows = standings(t);
  const rounds = t.played.map((_, i) => i);
  const started = rows.some((r) => r.rounds.some((x) => x !== null));
  return (
    <>
      <h3 className="sub">Gesamtwertung</h3>
      <div className="turnier-table">
        <table>
          <thead>
            <tr>
              <th className="num">Platz</th>
              <th>Name</th>
              {rounds.map((i) => (
                <th key={i} className="num" title={`Runde ${i + 1}`}>
                  R{i + 1}
                </th>
              ))}
              <th className="num">Gesamt</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={r.id === me ? 'mine' : undefined}>
                <td className="num">{started ? `${r.place}.` : '–'}</td>
                <td>
                  {r.name}
                  {r.out ? ' (ausgestiegen)' : ''}
                </td>
                {rounds.map((i) => (
                  <td key={i} className="num">
                    {r.rounds[i] == null ? '–' : formatPoints(r.rounds[i])}
                  </td>
                ))}
                <td className="num">
                  <b>{formatPoints(r.points)}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function WinnerPicture({ t, onClose }: { t: Turnier; onClose: () => void }) {
  const draw = useCallback(() => turnierImage(t), [t]);
  return <ImageDialog title="Siegerbild" alt={turnierText(t)} shareTitle={t.name} draw={draw} onClose={onClose} />;
}
