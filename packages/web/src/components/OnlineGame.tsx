/** Laufender Online-Tisch: Gastgeber (spielt auf diesem Gerät) und Mitspieler (aus Online.tsx ausgelagert). */
import { leaveTable } from '../net/leave-table';
import { type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { useSitAt } from '../at-table';
import { OnlineChip } from './Crest';
import { LeaveLobby, LobbyOnly, StartButton, useLobbyTitle } from './LobbyMode';
import { Dialog } from './Dialog';
import { useShowGame } from '../look';
import { GameScreen } from './GameScreen';
import { DokoLobbySettings, RoomCode, onlineSetup, useDokoLobbyChoice } from './Lobby';
import type { Prefs } from '../prefs';
import { useBroad, useLobbySound, useNoteFinished } from '../hooks';
import { isStandingIn } from '@doppelkopf/engine';
import { type Table, startOnlineTable } from '../table-logic';
import { sittersOf } from '../table-info';
import { ruleErrors } from '../rules';
import { AwayBar, ClientNetNote, HostNetNote, clientJoins, hostJoins, tableOf } from './AwayBar';
import { ReloadCards, reloadAsHost } from './ReloadCards';
import { EmojiButton, EmojiContext, type EmojiMap, addEmoji } from './Emojis';
import { ChatContext, type OnlineChat } from './Chat';
import { LobbyWatchers, LookPicker, WatchAllowed, WatchAllowedButton, WatchersNote } from './Watchers';
import { CARD_GAMES, type ChatMsg, type WaitingView, type WatchInfo } from '../net/protocol';
import { useHostGame } from '../net/useHostGame';
import { useHostRoom, useOnlineErrorContext } from '../net/useHostRoom';
import { SERVER_BOT_LEVELS } from '../net/host-core';
import { type ClientStatus, useClientConnection, useClientControl } from '../net/useClientGame';
import { ensurePushFor, onPushChange, pushHello } from '../push';
import { AccountsContext, otherAccounts } from '../table-accounts';
import { FiguresContext } from '../table-figures';
import { onFigureChange, ownFigure } from '../profile-store';
import { type Account, liga } from '../account';
import { friendsServer } from '../friends';
import { AskAccount, KontoFrage, type KontoSchritt } from './KontoFrage';
import { StammtischLobby } from './StammtischLobby';
import { AtTurnier, OpenTurniere } from './TurnierContext';
import { TurnierLobby } from './TurnierLobby';
import { type OnlineSession, joinTable } from './Online';
import { loadOnline } from '../online-choice';
import { rememberOnlineLevel } from '../online-level';
import { Loading, lazyNamed } from '../lazy';

const loadSkatOnline = () => import('../games/skat/SkatOnline');
const loadSchafkopfOnline = () => import('../games/schafkopf/SchafkopfOnline');
const loadBauernOnline = () => import('../games/skat/BauernOnline');
const loadMauOnline = () => import('../games/maumau/MauOnline');
const loadStOnline = () => import('../games/stiche/StOnline');
const SkatClientGame = lazyNamed(loadSkatOnline, 'SkatClientGame');
const SkatSecretLobby = lazyNamed(loadSkatOnline, 'SkatSecretLobby');
const SchafkopfClientGame = lazyNamed(loadSchafkopfOnline, 'SchafkopfClientGame');
const SchafkopfSecretLobby = lazyNamed(loadSchafkopfOnline, 'SchafkopfSecretLobby');
const loadSchwimmenOnline = () => import('../games/schwimmen/SchwimmenOnline');
const SchwimmenClientGame = lazyNamed(loadSchwimmenOnline, 'SchwimmenClientGame');
const SchwimmenSecretLobby = lazyNamed(loadSchwimmenOnline, 'SchwimmenSecretLobby');
const loadRommeOnline = () => import('../games/romme/RommeOnline');
const RommeClientGame = lazyNamed(loadRommeOnline, 'RommeClientGame');
const RommeSecretLobby = lazyNamed(loadRommeOnline, 'RommeSecretLobby');
const BauernClientGame = lazyNamed(loadBauernOnline, 'BauernClientGame');
const BauernSecretLobby = lazyNamed(loadBauernOnline, 'BauernSecretLobby');
const MauClientGame = lazyNamed(loadMauOnline, 'MauClientGame');
const MauSecretLobby = lazyNamed(loadMauOnline, 'MauSecretLobby');
const StClientGame = lazyNamed(loadStOnline, 'StClientGame');
const StSecretLobby = lazyNamed(loadStOnline, 'StSecretLobby');
const loadDogOnline = () => import('../games/dog/DogOnline');
const DogClientGame = lazyNamed(loadDogOnline, 'DogClientGame');
const DogSecretLobby = lazyNamed(loadDogOnline, 'DogSecretLobby');
/** Mitspieler-Ansicht und Warteraum je Spiel. */
const CLIENT_GAME = { skat: SkatClientGame, bauernskat: BauernClientGame, schafkopf: SchafkopfClientGame, maumau: MauClientGame, stiche: StClientGame, schwimmen: SchwimmenClientGame, romme: RommeClientGame, dog: DogClientGame };
const SECRET_LOBBY = { skat: SkatSecretLobby, bauernskat: BauernSecretLobby, schafkopf: SchafkopfSecretLobby, maumau: MauSecretLobby, stiche: StSecretLobby, schwimmen: SchwimmenSecretLobby, romme: RommeSecretLobby, dog: DogSecretLobby };
/** Dieselben Warteräume als Editor für die Hausregeln am Stammtisch und die Regeln eines Turniers. */
export const EDITORS = { ...SECRET_LOBBY, doppelkopf: SecretLobby };

/** Gastgeber: Warteraum, dann das Spiel. */
export function OnlineHost({ s, prefs, paused, menu, onLeave }: { s: Extract<OnlineSession, { kind: 'host' }>; prefs: Prefs; paused: boolean; menu: ReactNode; onLeave: () => void }) {
  const { names, netError, leave } = useHostRoom(s, onLeave);
  const [table, setTable] = useState<Table | null>(null);
  useLobbySound(names, 'doppelkopf', !table);
  const [choice, setChoice] = useDokoLobbyChoice();
  const broad = useBroad();
  if (table)
    return <HostGame s={s} table={table} prefs={prefs} paused={paused} menu={menu} onLeave={leave} netError={netError} />;
  const start = () => {
    s.room.started = true;
    setTable(startOnlineTable(s.room.names(), onlineSetup(choice, s.room.names())));
  };
  const wait = names.length < 2 && <LobbyOnly><p className="small">Sobald jemand beigetreten ist, kannst du starten.</p></LobbyOnly>;
  return (
    <div className="app">
      <Dialog title="Dein Tisch ist offen" wide={broad && 'broad'}>
        <DokoLobbySettings
          names={names}
          choice={choice}
          onChange={setChoice}
          room={<RoomCode s={s} game="Doppelkopf" />}
          watch={<WatchAllowed info={s.room.watchInfo()} onChange={(on) => s.room.setWatchAllowed(on)} />}
        />
        {netError && <p className="small share-error">{netError}</p>}
        <div className={`row end${broad ? ' sticky-foot' : ''}`}>
          {broad && wait}
          <LeaveLobby onLeave={leave} />
          <StartButton disabled={names.length < 2} invalid={ruleErrors(choice.rules).length > 0} onStart={() => rememberOnlineLevel('doppelkopf', choice.level)} onClick={start} />
        </div>
        {!broad && wait}
      </Dialog>
    </div>
  );
}

function HostGame({
  s,
  table,
  prefs,
  paused,
  menu,
  onLeave,
  netError,
}: {
  s: Extract<OnlineSession, { kind: 'host' }>;
  table: Table;
  prefs: Prefs;
  paused: boolean;
  menu: ReactNode;
  onLeave: () => void;
  netError: string | null;
}) {
  const ctl = useHostGame(s.room, () => table, { blockMs: prefs.blockSeconds * 1000, reveal: true, paused });
  useNoteFinished(ctl.table.session.finished);
  const [emojis, setEmojis] = useState<EmojiMap>({});
  useEffect(() => s.room.onEmoji((p, e) => setEmojis((m) => addEmoji(m, p, e))), [s.room]);
  const [chatLines, setChatLines] = useState<ChatMsg[]>(() => s.room.chatLines());
  useEffect(() => s.room.onChat((l) => setChatLines((ls) => [...ls, l].slice(-100))), [s.room]);
  const chat = useMemo<OnlineChat>(() => ({ lines: chatLines, me: 0, send: (text) => s.room.chat(0, text) }), [chatLines, s.room]);
  const [, setMeta] = useState(0);
  useEffect(() => s.room.onMeta(() => setMeta((n) => n + 1)), [s.room]);
  const players = ctl.table.session.players;
  const gone = players.map((_p, i) => i).filter((i) => i > 0 && s.room.players[i] && !s.room.players[i]!.link);
  const brb = players.map((_p, i) => i).filter((i) => s.room.players[i]?.brb && s.room.isOnline(i));
  const watch = s.room.watchInfo();
  return (
    <>
      <EmojiContext.Provider value={emojis}>
      <ChatContext.Provider value={chat}>
      <FiguresContext.Provider value={s.room.figures()}>
      <AccountsContext.Provider value={otherAccounts(s.room.tags(), 0)}>
      <GameScreen
        ctl={ctl}
        statsMode="gastgeber"
        prefs={prefs}
        paused={paused}
        notes={<WatchersNote info={watch} players={players} me={0} />}
        tools={
          <>
            <OnlineChip>{s.code}</OnlineChip>
            <ReloadCards onReload={() => reloadAsHost(s)} />
          </>
        }
        seatTools={<EmojiButton onPick={(e) => s.room.emoji(0, e)} />}
        menu={{
          top: (
            <>
              {menu}
              <BrbButton disabled={!!s.room.botVote || brb.includes(0) || ctl.table.session.finished} onClick={() => s.room.brbFrom(0, true)} />
              <WatchAllowedButton info={watch} onChange={(on) => s.room.setWatchAllowed(on)} />
            </>
          ),
          end: <button onClick={onLeave}>Online-Tisch schließen</button>,
        }}
        onNewRound={onLeave}
      />
      </AccountsContext.Provider>
      </FiguresContext.Provider>
      </ChatContext.Provider>
      </EmojiContext.Provider>
      <HostNetNote error={netError}>
        <AwayBar
          names={players.map((p) => p.name)}
          me={0}
          gone={gone}
          isReplaced={(i) => !!players[i]!.computer}
          brb={brb}
          joins={hostJoins(s.room)}
          botVote={s.room.botVote}
          onVote={(target, yes) => s.room.botVoteFrom(0, target, yes)}
          onBrb={(on) => s.room.brbFrom(0, on)}
          levelVote={s.room.levelVote}
          onLevelVote={(yes) => s.room.levelVote && s.room.levelVoteFrom(0, s.room.levelVote.target, s.room.levelVote.level, yes)}
        />
      </HostNetNote>
    </>
  );
}

type ClientProps = { s: Extract<OnlineSession, { kind: 'client' }>; prefs: Prefs; paused: boolean; menu: ReactNode; onLeave: () => void; /** Das Spiel läuft schon: stattdessen als Zuschauer verbunden. */ onWatch?: (s: OnlineSession) => void };

/**
 * Mitspieler am Tisch. Der Vorschlag für ein Spielerkonto liegt daneben und nicht im Warteraum: Startet jemand das Spiel,
 * während man gerade sein Konto anlegt, geht nichts verloren.
 */
export function OnlineClient(props: ClientProps) {
  const { s } = props;
  const [step, setStep] = useState<KontoSchritt>(null);
  const [table, setTable] = useState('');
  const server = s.cfg.way === 'server' ? friendsServer(s.cfg) : null;
  const ask = useMemo(
    () => (next: KontoSchritt, name?: string) => {
      if (name) setTable(name);
      // Mit dem Warteraum verschwindet die Frage, nicht aber ein angefangenes Konto.
      setStep((now) => (next === null && now === 'anlegen' ? now : next));
    },
    [],
  );
  const member = async (a: Account) => {
    // Auch wenn das Beitreten nicht klappt, sitzt man ab jetzt mit Konto am Tisch.
    s.cfg.account = a.secret;
    try {
      await liga(a.server, 'gruppe-beitreten', { secret: a.secret, code: s.code });
    } finally {
      await s.link.renew();
    }
  };
  return (
    <AskAccount.Provider value={server ? ask : null}>
      <ClientTable {...props} />
      {server && step && <KontoFrage server={server} name={loadOnline().name.trim()} stammtisch={table} step={step} onStep={setStep} onAccount={member} onClose={() => setStep(null)} />}
    </AskAccount.Provider>
  );
}

/** Mitspieler: warten, dann das Spiel. */
function ClientTable({ s, prefs, paused, menu, onLeave, onWatch }: ClientProps) {
  const st = useClientConnection(s.link, s.code);
  useShowGame(st.game ?? 'doppelkopf');
  useSitAt(st.closed ? null : st.lobbyOpen ? st.stammtisch : st.atStammtisch);
  const [watchNote, setWatchNote] = useState<string | null>(null);
  useLobbySound(st.lobby, st.game ?? 'doppelkopf', !st.table && !st.skat && !st.closed);
  // Benachrichtigungen ein- oder ausgeschaltet, oder Abo für diesen Server neu angemeldet: dem Tisch sagen.
  useEffect(() => {
    const send = () => s.link.send({ t: 'push', ...pushHello(s.cfg.serverUrl) });
    void ensurePushFor(s.cfg.serverUrl);
    return onPushChange(send);
  }, [s]);
  useEffect(() => onFigureChange(() => s.link.send({ t: 'figure', figure: ownFigure() })), [s]);
  useOnlineErrorContext(s.code, s.secret ? 'Mitspieler (Server-Tisch)' : 'Mitspieler', st.game);
  // Am Stammtisch: Ergebnis zu Ende gelesen, weiter in den Warteraum.
  const [goOn, setGoOn] = useState(false);
  useEffect(() => setGoOn(false), [st.round]);
  const leave = () => {
    leaveTable(s);
    onLeave();
  };
  // Im Turnier führt jeder Weg vom Tisch dorthin zurück.
  const openTurniere = useContext(OpenTurniere);
  const turnier = st.turnier?.id ?? st.atTurnier?.id;
  const toTurnier = () => {
    leave();
    openTurniere?.(turnier);
  };
  const watch = () => {
    const { name, token } = loadOnline();
    setWatchNote('Verbinde …');
    joinTable(s.cfg, s.code, name, token, true).then(onWatch, (e: Error) => setWatchNote(e.message));
  };
  if (st.waiting && !st.closed) return <WaitingRoom s={s} st={st} waiting={st.waiting} onLeave={leave} />;
  if (st.closed)
    return (
      <div className="app">
        <Dialog title={st.mayWatch ? 'Das Spiel läuft schon' : 'Online-Spiel beendet'}>
          <p>{st.closed}</p>
          {watchNote && (
            <p className="small" role="status">
              {watchNote}
            </p>
          )}
          <div className="row end">
            <button className={st.mayWatch && onWatch ? undefined : 'primary'} onClick={onLeave}>
              Zurück
            </button>
            {st.mayWatch && onWatch && (
              <button className="primary" disabled={watchNote === 'Verbinde …'} onClick={watch}>
                Zuschauen
              </button>
            )}
          </div>
        </Dialog>
      </div>
    );
  if (st.lobbyOpen && st.stammtisch && st.player != null && (goOn || (!st.table && !st.skat))) return <StammtischLobby s={s} view={st.stammtisch} names={st.lobby} me={st.player} watch={st.watch} reconnecting={!!st.reconnecting} lobbies={EDITORS} onLeave={leave} />;
  if (st.lobbyOpen && st.turnier && st.player != null) return <TurnierLobby s={s} view={st.turnier} names={st.lobby} me={st.player} watch={st.watch} reconnecting={!!st.reconnecting} onLeave={toTurnier} />;
  const again =
    st.player != null && (st.lobbyOpen ? st.stammtisch : st.atStammtisch?.done && st.player >= 0)
      ? () => {
          setGoOn(true);
          if (!st.lobbyOpen) s.link.send({ t: 'again' });
        }
      : undefined;
  const againBar = st.atTurnier?.done ? (
    <div className="again-bar" role="status">
      <span>
        {st.atTurnier.name}: Runde {st.atTurnier.round} von {st.atTurnier.rounds} ist an diesem Tisch zu Ende.
      </span>
      <button className="primary" onClick={toTurnier}>
        Zum Turnier
      </button>
    </div>
  ) : again && (
    <div className="again-bar" role="status">
      <span>{st.lobbyOpen ? `${st.stammtisch!.name}: Die anderen sind schon zurück am Stammtisch.` : 'Das Spiel ist zu Ende.'}</span>
      <button className="primary" onClick={again}>
        Zurück an den Stammtisch
      </button>
    </div>
  );
  if (st.game && st.skat && st.player != null) {
    const Game = CLIENT_GAME[st.game];
    return (
      <Loading fallback={<p className="loading-part">Lädt …</p>}>
        {againBar}
        <AtTurnier.Provider value={!!turnier}>
          <Game key={`${st.round}${st.player < 0 ? ' zuschauen' : ''}`} s={s} st={{ ...st, player: st.player }} onLeave={turnier ? toTurnier : leave} />
        </AtTurnier.Provider>
      </Loading>
    );
  }
  if (st.table && st.player != null)
    return (
      <>
        {againBar}
        <AtTurnier.Provider value={!!turnier}>
          <ClientGame key={`${st.round}${st.player < 0 ? ' zuschauen' : ''}`} s={s} st={{ ...st, table: st.table, player: st.player }} prefs={prefs} paused={paused} menu={menu} onLeave={turnier ? toTurnier : leave} onAgain={again} />
        </AtTurnier.Provider>
      </>
    );
  if ((s.secret || st.secret) && st.player === 0 && st.game) {
    const Lobby = SECRET_LOBBY[st.game];
    return (
      <Loading fallback={<p className="loading-part">Lädt …</p>}>
        <Lobby s={s} names={st.lobby} watch={st.watch} onLeave={leave} />
      </Loading>
    );
  }
  if ((s.secret || st.secret) && st.player === 0) return <SecretLobby s={s} names={st.lobby} watch={st.watch} onLeave={leave} />;
  return (
    <div className="app">
      <Dialog title={`${!st.game ? 'Tisch' : st.game === 'stiche' ? 'Stiche ansagen, Tisch' : `${CARD_GAMES[st.game].name}-Tisch`} ${s.code}`}>
        <p>{st.reconnecting ? 'Verbindung unterbrochen, verbinde neu …' : st.player === -1 ? 'Du bist als Zuschauer verbunden.' : 'Du bist verbunden.'} {s.secret || st.secret ? 'Wer den Tisch eröffnet hat' : 'Der Gastgeber'} startet das Spiel.</p>
        <h3 className="sub">Am Tisch</h3>
        <ol className="lobby">
          {st.lobby.map((n, i) => (
            <li key={n + i}>
              {n}
              {i === st.player ? ' (du)' : i === 0 ? ' (Gastgeber)' : ''}
            </li>
          ))}
        </ol>
        <LobbyWatchers info={st.watch} />
        <div className="row end">
          <button onClick={leave}>Verlassen</button>
        </div>
      </Dialog>
    </div>
  );
}

/**
 * Das Spiel läuft schon. Ist ein Computerplatz frei: warten bis zum nächsten Geben, oder die anderen fragen, ob man sofort
 * darf. Sonst (`extra`) stimmt der Tisch ab, ob man zusätzlich mitspielt.
 */
function WaitingRoom({ s, st, waiting: w, onLeave }: { s: Extract<OnlineSession, { kind: 'client' }>; st: ClientStatus; waiting: WaitingView; onLeave: () => void }) {
  const ask = (now: boolean) => s.link.send({ t: 'join', on: true, now });
  return (
    <div className="app">
      <Dialog title="Das Spiel läuft schon">
        {st.reconnecting && <p role="status">Verbindung unterbrochen, verbinde neu …</p>}
        {w.extra ? (
          <p>
            {w.extra === 'ja'
              ? `Alle sind einverstanden. ${w.over ? 'Das letzte Spiel wird gerade abgerechnet, beim' : 'Beim'} nächsten Geben bist du dabei und fängst bei 0 Punkten an.`
              : `Am Tisch ist kein Platz frei. Stimmen alle zu, spielst du ab dem nächsten Geben mit. Dann seid ihr ${tableOf(w.names.length + 1)}.`}
          </p>
        ) : (
        <p>
          Du übernimmst den Platz und den Punktestand von <b>{w.replaces}</b> ({w.vacant ? 'nicht verbunden, ein Computer vertritt' : 'Computer'}). {w.over ? 'Das letzte Spiel wird gerade abgerechnet, beim nächsten Geben bist du dabei.' : 'Beim nächsten Geben bist du dabei.'}
        </p>
        )}
        {w.vacant && <p>Kommt {w.replaces} vorher zurück, bleibt der Platz besetzt.</p>}
        <p className="small">Am Tisch: {w.names.join(', ')}</p>
        <div role="status">
          {w.extra === 'gefragt' && <p>Wir haben die anderen gefragt. Es fehlt noch: {w.open.join(', ')}.</p>}
          {w.extra === 'wartet' && <p>Der Tisch stimmt gerade noch über jemand anderen ab, danach bist du dran.</p>}
          {w.now === 'gefragt' && <p>Du hast gefragt, ob du sofort einsteigen darfst. Es fehlt noch: {w.open.join(', ')}.</p>}
          {w.refused && <p>Die anderen möchten dieses Spiel erst zu Ende spielen.</p>}
        </div>
        <div className="row end">
          <button onClick={onLeave}>Verlassen</button>
          {w.mayWatch && (
            <button onClick={() => s.link.send({ t: 'look', look: 'all' })} title={w.extra ? undefined : 'Wer zuschaut, sieht alle Karten und kann deshalb erst beim nächsten Geben einsteigen.'}>
              Bis dahin zuschauen
            </button>
          )}
          {w.now === 'gefragt' && <button onClick={() => ask(false)}>Doch bis zum nächsten Geben warten</button>}
          {w.now === 'frei' && (
            <button className="primary" onClick={() => ask(true)}>
              Sofort mitspielen (die anderen fragen)
            </button>
          )}
        </div>
      </Dialog>
    </div>
  );
}

function ClientGame({
  s,
  st,
  prefs,
  paused,
  menu,
  onLeave,
  onAgain,
}: {
  /** Am Stammtisch nach dem Rundenende: zurück in den Warteraum. */
  onAgain?: () => void;
  s: Extract<OnlineSession, { kind: 'client' }>;
  st: ClientStatus & { table: Table; player: number };
  prefs: Prefs;
  paused: boolean;
  menu: ReactNode;
  onLeave: () => void;
}) {
  const ctl = useClientControl(s.link, st);
  useNoteFinished(st.table.session.finished && st.player >= 0);
  // Nur Zuschauer: kein Platz am Tisch, keine Stimme, kein Chat.
  const spectator = st.player < 0;
  // Am Server-Tisch ist auch Teilnehmer 0 nur ein Mitspieler; sonst ist er der Gastgeber.
  const secret = s.secret || st.secret;
  const hostGone = !secret && st.online.length > 0 && !st.online[0];
  const players = st.table.session.players;
  const gone = useMemo(() => players.map((_, i) => i).filter((i) => i !== st.player && (secret || i > 0) && st.online[i] === false), [players, st.online, st.player, secret]);
  // Verbunden und doch vom Computer vertreten: „kurz weg“.
  const brb = players.map((_, i) => i).filter((i) => st.online[i] !== false && isStandingIn(st.table.session, i));
  const chat = useMemo<OnlineChat>(() => ({ lines: st.chat ?? [], me: st.player, ...(spectator ? {} : { pending: st.chatPending, send: st.sendChat }) }), [st.chat, st.chatPending, st.sendChat, st.player, spectator]);
  return (
    <>
      <EmojiContext.Provider value={st.emojis ?? {}}>
      <ChatContext.Provider value={chat}>
      <FiguresContext.Provider value={st.figures}>
      <AccountsContext.Provider value={otherAccounts(st.tags, st.player)}>
      <GameScreen
        ctl={ctl}
        statsMode={secret ? 'server' : 'mitspieler'}
        prefs={prefs}
        paused={paused}
        notes={<WatchersNote info={st.watch} players={players} me={st.player} />}
        look={
          spectator ? (
            <LookPicker
              players={players}
              out={sittersOf(st.table)}
              look={st.table.look ?? 'all'}
              onLook={(look) => {
                if (s.watch) s.watch.look = look;
                s.link.send({ t: 'look', look });
              }}
            />
          ) : undefined
        }
        tools={
          <>
            <OnlineChip>{s.code}{s.secret || st.secret ? ' · geheim' : ''}</OnlineChip>
            <ReloadCards onReload={() => s.link.refresh()} />
          </>
        }
        seatTools={spectator ? undefined : <EmojiButton onPick={(e) => s.link.send({ t: 'emoji', e })} />}
        menu={{
          top: (
            <>
              {menu}
              {!spectator && <BrbButton disabled={!!st.botVote || brb.includes(st.player) || st.table.session.finished} onClick={() => s.link.send({ t: 'brb', on: true })} />}
              {secret && st.player === 0 && <WatchAllowedButton info={st.watch} onChange={(on) => s.link.send({ t: 'watching', on })} />}
            </>
          ),
          end: <button onClick={onLeave}>{spectator ? 'Zuschauen beenden' : 'Online-Tisch verlassen'}</button>,
        }}
        onNewRound={onAgain ?? onLeave}
      />
      </AccountsContext.Provider>
      </FiguresContext.Provider>
      </ChatContext.Provider>
      </EmojiContext.Provider>
      <ClientNetNote reconnecting={!!st.reconnecting} hostGone={hostGone}>
        <AwayBar
          names={players.map((p) => p.name)}
          me={st.player}
          gone={gone}
          isReplaced={(i) => !!players[i]!.computer}
          brb={brb}
          readOnly={spectator}
          joins={clientJoins(s, st)}
          botVote={st.botVote}
          onVote={(target, yes) => s.link.send({ t: 'botvote', target, yes })}
          onBrb={(on) => s.link.send({ t: 'brb', on })}
          levelVote={st.levelVote}
          onLevelVote={(yes) => st.levelVote && s.link.send({ t: 'levelvote', target: st.levelVote.target, level: st.levelVote.level, yes })}
        />
      </ClientNetNote>
    </>
  );
}

/** Menüpunkt „Kurz weg“: bittet die anderen, dass ein Computer für einen spielt, bis man zurück ist. */
function BrbButton({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  return (
    <button disabled={disabled} onClick={onClick} title="Die anderen müssen zustimmen. Mit „Ich bin zurück“ spielst du jederzeit selbst weiter.">
      Kurz weg: Computer spielt für mich
    </button>
  );
}

/** Server-Tisch: Wer eröffnet hat, wartet hier auf die anderen und startet. */
function SecretLobby({ s, names, watch, onLeave }: { s: Extract<OnlineSession, { kind: 'client' }>; names: string[]; watch: WatchInfo; onLeave: () => void }) {
  const [choice, setChoice] = useDokoLobbyChoice();
  const broad = useBroad();
  const start = () => s.link.send({ t: 'start', ...onlineSetup(choice, names) });
  return (
    <div className="app">
      <Dialog title={useLobbyTitle('Dein Tisch ist offen (geheim)')} wide={broad && 'broad'}>
        <DokoLobbySettings
          names={names}
          choice={choice}
          onChange={setChoice}
          levels={SERVER_BOT_LEVELS}
          room={
            <RoomCode s={s} game="Doppelkopf">
              <p className="small">Der Server mischt und rechnet. Kein Mitspieler, auch du nicht, kann fremde Karten auslesen.</p>
            </RoomCode>
          }
          watch={<WatchAllowed info={watch} onChange={(on) => s.link.send({ t: 'watching', on })} />}
        />
        <div className={`row end${broad ? ' sticky-foot' : ''}`}>
          <LeaveLobby onLeave={onLeave} />
          <StartButton invalid={ruleErrors(choice.rules).length > 0} onStart={() => rememberOnlineLevel('doppelkopf', choice.level)} onClick={start} />
        </div>
      </Dialog>
    </div>
  );
}
