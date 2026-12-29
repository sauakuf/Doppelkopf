/**
 * Der gemeinsame Teil der Online-Tische aller Spiele neben Doppelkopf: Warteraum, Gastgeber, Mitspieler und Kopfzeile.
 * Jedes Spiel beschreibt nur, was bei ihm anders ist (`OnlineKit`), und bringt seinen Tisch und seine Einstellungen mit.
 */
import type { Away } from './away';
import { AccountsContext, otherAccounts } from '../table-accounts';
import { type ComponentType, type ReactNode, useEffect, useState } from 'react';
import { AwayBar, ClientNetNote, HostNetNote, clientJoins, hostJoins } from '../components/AwayBar';
import { OnlineChip } from '../components/Crest';
import { Dialog } from '../components/Dialog';
import { LobbyColumns, RoomCode } from '../components/Lobby';
import { Du, LeaveLobby, LobbyOnly, NotInTurnier, StartButton, useLobbyTitle } from '../components/LobbyMode';
import type { OnlineSession } from '../components/Online';
import { ReloadCards, reloadAsHost } from '../components/ReloadCards';
import { MoveTimeNote } from '../components/TableExtras';
import { type WatchProps, WatchAllowed, WatchersNote, clientWatch, hostWatch } from '../components/Watchers';
import { useBroad, useLobbySound } from '../hooks';
import { CARD_GAMES, type CardGame, type ToHost, type WatchInfo } from '../net/protocol';
import type { HostRoom } from '../net/room';
import type { ClientStatus } from '../net/useClientGame';
import { useHostRoom, useHostUpdates } from '../net/useHostRoom';
import { GameFrame } from './GameFrame';
import { GameSettingsDialog } from './GameSettingsDialog';
import type { RematchWishes } from './rematch';
import type { TableHost } from './skat/host-core';
import { TEMPO_FACTOR, useSkatPrefs } from './skat/skat-prefs';
import { type TableExtras, extrasMessage } from './table-extras';

type HostSession = Extract<OnlineSession, { kind: 'host' }>;
type ClientSession = Extract<OnlineSession, { kind: 'client' }>;

export interface HostProps {
  s: HostSession;
  onLeave: () => void;
}
export interface ClientProps {
  s: ClientSession;
  st: ClientStatus & { player: number };
  onLeave: () => void;
}
export interface SecretLobbyProps {
  s: ClientSession;
  names: string[];
  watch: WatchInfo;
  onLeave: () => void;
}

// ---------------------------------------------------------------- Warteraum

/** Was jeder Warteraum braucht, am eigenen Gerät wie am Server-Tisch. */
export interface LobbyProps {
  s: OnlineSession;
  names: string[];
  watch: WatchInfo;
  onWatch: (on: boolean) => void;
  error?: string | null;
  onLeave: () => void;
}

/** Server-Tisch: Wer eröffnet hat, wartet hier und startet. Der Server mischt und rechnet. */
export const secretLobby = ({ s, ...rest }: SecretLobbyProps): LobbyProps => ({ ...rest, s, onWatch: (on) => s.link.send({ t: 'watching', on }) });

/** Startnachricht an den Server. `level` heißt je Spiel anders, geprüft wird sie dort. */
export const sendStart = (s: ClientSession, o: { seats?: number; rounds: number; level: string; rules: unknown; variant?: string }, extras: TableExtras): void =>
  void s.link.send({ t: 'start', ...o, level: o.level as never, ...extrasMessage(extras) });

/** Wer schon da ist und wie viele Plätze (`free`) noch Computer bekommen; `children`: weitere Zeilen. */
export function SeatList({ names, free, children }: { names: string[]; free: number; children?: ReactNode }) {
  return (
    <>
      <h3 className="sub">Am Tisch</h3>
      <ol className="lobby">
        {names.map((n, i) => (
          <li key={n + i}>
            {n}
            <Du i={i} />
          </li>
        ))}
        {Array.from({ length: Math.max(0, free) }, (_, i) => (
          <li key={'c' + i} className="small">
            frei: Computer
          </li>
        ))}
        {children}
      </ol>
    </>
  );
}

/** Warteraum für den, der den Tisch eröffnet hat: Code, wer da ist, Einstellungen (`children`) und Start. */
export function LobbyFrame({
  lobby: { s, names, watch, onWatch, error, onLeave },
  game,
  table = `${CARD_GAMES[game].name}-Tisch`,
  seats,
  min = 2,
  blocked = false,
  waitingFor = 'jemand',
  hidden = 'fremde',
  openOnly,
  onRemember,
  onStart,
  rules,
  children,
}: {
  lobby: LobbyProps;
  game: CardGame;
  /** „Dein … ist offen“. */
  table?: string;
  seats: ReactNode;
  /** So viele Menschen müssen da sein. */
  min?: number;
  /** Aus einem anderen Grund noch nicht startbar. */
  blocked?: boolean;
  waitingFor?: string;
  /** Welche Karten der Server niemandem verrät. */
  hidden?: 'fremde' | 'verdeckte';
  openOnly?: boolean;
  /** Nur beim echten Start, nicht im Editor der Hausregeln. */
  onRemember?: () => void;
  onStart: () => void;
  /** Regeln des Spiels, falls sie eine eigene Spalte brauchen. */
  rules?: ReactNode;
  /** Einstellungen des Tischs. */
  children: ReactNode;
}) {
  const secret = s.kind === 'client';
  const broad = useBroad();
  const wait = names.length < min && (
    <LobbyOnly>
      <p className="small">Sobald {waitingFor} beigetreten ist, kannst du starten.</p>
    </LobbyOnly>
  );
  return (
    <div className="app skat-app">
      <Dialog title={useLobbyTitle(`Dein ${table} ist offen${secret ? ' (geheim)' : ''}`)} wide={broad && 'broad'}>
        <LobbyColumns
          room={
            <RoomCode s={s} game={CARD_GAMES[game].name}>
              {secret && <p className="small">Der Server mischt und rechnet. Niemand, auch du nicht, kann {hidden} Karten auslesen.</p>}
            </RoomCode>
          }
          seats={<NotInTurnier>{seats}</NotInTurnier>}
          rules={rules}
          watch={<WatchAllowed info={watch} openOnly={openOnly} onChange={onWatch} />}
        >
          {children}
        </LobbyColumns>
        {error && <p className="small share-error">{error}</p>}
        <div className="row end sticky-foot">
          {broad && wait}
          <LeaveLobby onLeave={onLeave} />
          <StartButton disabled={names.length < min || blocked} onStart={onRemember} onClick={onStart} />
        </div>
        {!broad && wait}
      </Dialog>
    </div>
  );
}

// ---------------------------------------------------------------- Tisch

type Table = { standIns: number[] } & TableExtras & RematchWishes & Away;
type Player = { name: string; computer: boolean };

/** Der Tisch aus Sicht von Teilnehmer `me` (-1: Zuschauer), gleich für Gastgeber und Mitspieler. */
export interface OnlineTableProps<T, A> {
  t: T;
  me: number;
  players: readonly Player[];
  watch: WatchProps;
  /** Code des Tischs. */
  code: string;
  secret: boolean;
  /** Gastgeber: Er bestimmt das Tempo der Computer. */
  host: boolean;
  act: (a: A) => void;
  onNext: () => void;
  onRematch: (on: boolean) => void;
  onMore: (n: number) => void;
  /** Schon „weiter“ gedrückt: „Warte auf Anna, Ben“. */
  nextLabel?: string;
  leaveLabel: string;
  onLeave: () => void;
  onReload: () => Promise<boolean>;
  /** Zeile zu den Verbindungen, unter dem Tisch. */
  net: ReactNode;
}

/** Was die Spiele unterscheidet. */
export interface OnlineKit<T extends Table, A> {
  /** Nummer des Spiels, für das „weiter“ und die Revanche gelten. */
  no: (t: T) => number;
  /** Teilnehmer in der Reihenfolge des Raums. */
  players: (t: T) => readonly Player[];
  /** Auf wen von den Anwesenden (`here`, man selbst eingeschlossen) das nächste Spiel wartet (sonst: alle). */
  waits?: (t: T, here: number[]) => number[];
  /** Wer in diesem Spiel aussetzt. */
  out?: (t: T) => readonly number[];
  /** Zuschauer: Text zum freien Platz, wenn er nicht dem Computer gehört. */
  free?: (t: T, gone: number[]) => string | undefined;
  Table: ComponentType<OnlineTableProps<T, A>>;
}

const waitLabel = (players: readonly Player[], ready: readonly number[], me: number, waiting: readonly number[]) =>
  ready.includes(me) && waiting.length ? `Warte auf ${waiting.map((p) => players[p]!.name).join(', ')}` : undefined;

/** Gastgeber am eigenen Gerät: Warteraum, dann der Tisch. */
export function OnlineHost<T extends Table, A>({ s, onLeave, game, kit, lobby }: HostProps & { game: CardGame; kit: OnlineKit<T, A>; lobby: (p: LobbyProps, room: HostRoom, open: (core: TableHost<T, A>) => void) => ReactNode }) {
  const { names, netError, leave } = useHostRoom(s, onLeave);
  const [core, setCore] = useState<TableHost<T, A> | null>(null);
  useLobbySound(names, game, !core);
  useEffect(() => () => core?.stop(), [core]);
  if (core) return <HostGame s={s} core={core} kit={kit} netError={netError} onLeave={leave} />;
  return lobby({ s, names, watch: s.room.watchInfo(), onWatch: (on) => s.room.setWatchAllowed(on), error: netError, onLeave: leave }, s.room, setCore);
}

function HostGame<T extends Table, A>({ s, core, kit, netError, onLeave }: HostProps & { core: TableHost<T, A>; kit: OnlineKit<T, A>; netError: string | null }) {
  const [prefs] = useSkatPrefs();
  useHostUpdates(core, s.room);
  core.tempo = TEMPO_FACTOR[prefs.tempo];
  const t = core.table;
  const players = kit.players(t);
  return (
    <AccountsContext.Provider value={otherAccounts(s.room.tags(), 0)}>
    <kit.Table
      t={t}
      me={0}
      players={players}
      watch={hostWatch(s.room)}
      code={s.code}
      secret={false}
      host
      act={(a) => core.act(0, a)}
      onNext={() => core.markReady(0, kit.no(t))}
      onRematch={(on) => core.wishRematch(0, kit.no(t), on)}
      onMore={(n) => core.more(0, n)}
      nextLabel={waitLabel(players, core.ready, 0, core.waitingFor().filter((p) => p !== 0))}
      leaveLabel="Online-Tisch schließen"
      onLeave={onLeave}
      onReload={() => reloadAsHost(s)}
      net={
        <HostNetNote error={netError}>
          <AwayBar
            names={players.map((p) => p.name)}
            me={0}
            gone={s.room.players.flatMap((_, i) => (s.room.isOnline(i) ? [] : [i]))}
            isReplaced={(i) => t.standIns.includes(i)}
            joins={hostJoins(s.room)}
            botVote={s.room.botVote}
            onVote={(target, yes) => s.room.botVoteFrom(0, target, yes)}
          />
        </HostNetNote>
      }
    />
    </AccountsContext.Provider>
  );
}

/** Mitspieler und Zuschauer (`player` -1), am Server-Tisch auch, wer ihn eröffnet hat. */
export function OnlineClient<T extends Table, A>({ s, st, onLeave, kit }: ClientProps & { kit: OnlineKit<T, A> }) {
  const t = st.skat as unknown as T;
  const me = st.player;
  const players = kit.players(t);
  const send = (m: ToHost) => s.link.send(m);
  const secret = !!(s.secret || st.secret);
  const seats = players.map((_, i) => i);
  const here = seats.filter((i) => !players[i]!.computer && st.online[i] !== false);
  // Wer einen Computerplatz verlassen hat, fehlt nicht.
  const gone = seats.filter((i) => i !== me && st.online[i] === false && (!players[i]!.computer || t.standIns.includes(i)));
  const free = kit.free?.(t, gone);
  return (
    <AccountsContext.Provider value={otherAccounts(st.tags, me)}>
    <kit.Table
      t={t}
      me={me}
      players={players}
      watch={clientWatch(s, st, players, kit.out?.(t))}
      code={s.code}
      secret={secret}
      host={false}
      act={(action) => send({ t: 'act', action: action as never })}
      onNext={() => send({ t: 'ready', game: kit.no(t) })}
      onRematch={(on) => send({ t: 'rematch', game: kit.no(t), on })}
      onMore={(rounds) => send({ t: 'more', rounds })}
      nextLabel={waitLabel(players, st.ready, me, (kit.waits?.(t, here) ?? here).filter((i) => i !== me && !st.ready.includes(i)))}
      leaveLabel={me < 0 ? 'Zuschauen beenden' : 'Online-Tisch verlassen'}
      onLeave={onLeave}
      onReload={() => s.link.refresh()}
      net={
        <ClientNetNote reconnecting={!!st.reconnecting} hostGone={!secret && st.online[0] === false}>
          <AwayBar
            names={players.map((p) => p.name)}
            me={me}
            readOnly={me < 0}
            gone={gone}
            isReplaced={(i) => t.standIns.includes(i)}
            joins={{ ...clientJoins(s, st), ...(free === undefined ? {} : { free }) }}
            botVote={st.botVote}
            onVote={(target, yes) => send({ t: 'botvote', target, yes })}
          />
        </ClientNetNote>
      }
    />
    </AccountsContext.Provider>
  );
}

/** Kopfzeile und Zahnrad-Menü wie am eigenen Tisch, dazu der Spielcode; `open`: welcher Dialog offen ist. */
export function OnlineFrame<T extends Table, A, D extends string>({
  online: { t, me, players, watch, code, secret, host, leaveLabel, onLeave, onReload, net },
  game,
  setOpen,
  open,
  tools,
  top,
  stats = true,
  help = <button onClick={() => setOpen('rules')}>Regeln lernen</button>,
  openOnly,
  dialogs,
  children,
}: {
  online: OnlineTableProps<T, A>;
  game: CardGame;
  open: D | 'settings' | 'stats' | 'rules' | null;
  setOpen: (d: 'settings' | 'stats' | 'rules' | null) => void;
  tools?: ReactNode;
  /** Oben im Zahnrad-Menü, über den Punkten zum Tisch. */
  top?: ReactNode;
  stats?: boolean;
  help?: ReactNode;
  /** Zuschauer sehen nur, was ohnehin alle sehen. */
  openOnly?: boolean;
  dialogs?: ReactNode;
  children: ReactNode;
}) {
  return (
    <GameFrame
      game={game}
      notes={
        <>
          <MoveTimeNote table={t} players={players} />
          <WatchersNote info={watch.info} players={players} me={me} openOnly={openOnly} />
        </>
      }
      tools={
        <>
          <OnlineChip>{secret ? `${code} · geheim` : code}</OnlineChip>
          <ReloadCards onReload={onReload} />
          {tools}
        </>
      }
      menu={{
        top: (
          <>
            {top}
            {watch.menu}
          </>
        ),
        onStats: stats ? () => setOpen('stats') : undefined,
        onSettings: () => setOpen('settings'),
        help,
        end: <button onClick={onLeave}>{leaveLabel}</button>,
      }}
    >
      {children}
      {net}
      {dialogs}
      {open === 'settings' && <GameSettingsDialog game={game} online={host ? 'host' : 'guest'} onClose={() => setOpen(null)} />}
    </GameFrame>
  );
}
