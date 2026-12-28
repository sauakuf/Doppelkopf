/** Bauernskat online: Warteraum und Tisch für Gastgeber und Mitspieler. */
import { DoneButton } from '../../components/StartPage';
import { AfterGame } from '../../components/AfterGame';
import { bauernHand, partyRound } from '../saved/from-table';
import { type ReactNode, useEffect, useState } from 'react';
import { type BauernSeat, otherBauernSeat } from '@doppelkopf/skat-engine';
import { useRoundLog, useWatchLog } from '../../erfolge-log';
import { AwayBar, ClientNetNote, HostNetNote, clientJoins, hostJoins } from '../../components/AwayBar';
import { WatchAllowed, WatchersNote, clientWatch, hostWatch } from '../../components/Watchers';
import { Du, LeaveLobby, LobbyOnly, StartButton, useHouseSetup, useLobbyTitle } from '../../components/LobbyMode';
import { Dialog } from '../../components/Dialog';
import { RoomCode } from '../../components/Lobby';
import type { OnlineSession } from '../../components/Online';
import { MoveTimeField, MoveTimeNote, TipsCheck } from '../../components/TableExtras';
import { PlayOn } from '../../components/PlayOn';
import { reloadAsHost } from '../../components/ReloadCards';
import { useHostRoom, useHostUpdates } from '../../net/useHostRoom';
import { useLobbySound, useNoteFinished } from '../../hooks';
import type { ToHost, WatchInfo } from '../../net/protocol';
import type { ClientStatus } from '../../net/useClientGame';
import { type TableExtras, extrasFrom, extrasMessage } from '../table-extras';
import { BauernBoard, type BauernBoardProps } from './BauernScreen';
import { SkatOnlineFrame } from './SkatOnline';
import { BauernGamesField, BauernRulesEditor, loadBauernSetup } from './SkatSetup';
import { BAUERN_PLAYERS, BauernHostCore, type OnlineBauernTable, newOnlineBauernTable, sanitizeBauernGames, sanitizeBauernRules } from './bauern-online';
import { BAUERN_MORE_GAMES, bauernCanRematch, bauernFinished } from './skat-table';
import { TEMPO_FACTOR, useSkatPrefs } from './skat-prefs';

type HostSession = Extract<OnlineSession, { kind: 'host' }>;
type ClientSession = Extract<OnlineSession, { kind: 'client' }>;

type Start = { rules: OnlineBauernTable['rules']; games: number } & TableExtras;

/** Warteraum für den, der den Tisch eröffnet hat: Code, wer da ist, Spiele und Regeln. */
function BauernLobby({ title, s, names, watch, onWatch, note, error, onLeave, onStart }: { title: string; s: OnlineSession; names: string[]; watch: WatchInfo; onWatch: (on: boolean) => void; note?: ReactNode; error?: string | null; onLeave: () => void; onStart: (o: Start) => void }) {
  const [o, setO] = useState(useHouseSetup<Start>(loadBauernSetup, (h) => ({ rules: sanitizeBauernRules(h.rules), games: sanitizeBauernGames(h.rounds), ...extrasFrom(h) })));
  return (
    <div className="app skat-app">
      <Dialog title={useLobbyTitle(title)}>
        <RoomCode s={s} game="Bauernskat">
          {note}
        </RoomCode>
        <h3 className="sub">Am Tisch</h3>
        <ol className="lobby">
          {names.map((n, i) => (
            <li key={n + i}>
              {n}
              <Du i={i} />
            </li>
          ))}
          {names.length < BAUERN_PLAYERS && <li className="small">frei: dein Gegner</li>}
        </ol>
        <BauernGamesField games={o.games} onChange={(games) => setO({ ...o, games })} />
        <MoveTimeField value={o.moveTime ?? 0} onChange={(moveTime) => setO({ ...o, moveTime })} />
        <TipsCheck checked={!!o.tips} onChange={(tips) => setO({ ...o, tips })} />
        <h3 className="sub">Regeln</h3>
        <BauernRulesEditor rules={o.rules} onChange={(rules) => setO({ ...o, rules })} />
        <WatchAllowed info={watch} openOnly onChange={onWatch} />
        {error && <p className="small share-error">{error}</p>}
        <div className="row end sticky-foot">
          <LeaveLobby onLeave={onLeave} />
          <StartButton disabled={names.length !== BAUERN_PLAYERS} onClick={() => onStart(o)} />
        </div>
        {names.length < BAUERN_PLAYERS && <LobbyOnly><p className="small">Sobald dein Gegner beigetreten ist, kannst du starten.</p></LobbyOnly>}
      </Dialog>
    </div>
  );
}

/** Server-Tisch: Wer eröffnet hat, wartet hier und startet. Der Server mischt und rechnet. */
export function BauernSecretLobby({ s, names, watch, onLeave }: { s: ClientSession; names: string[]; watch: WatchInfo; onLeave: () => void }) {
  return (
    <BauernLobby
      title="Dein Bauernskat-Tisch ist offen (geheim)"
      s={s}
      names={names}
      watch={watch}
      onWatch={(on) => s.link.send({ t: 'watching', on })}
      note={<p className="small">Der Server mischt und rechnet. Niemand, auch du nicht, kann verdeckte Karten auslesen.</p>}
      onLeave={onLeave}
      onStart={(o) => s.link.send({ t: 'start', rounds: o.games, level: 'mittel', rules: o.rules, ...extrasMessage(o) })}
    />
  );
}

/** Gastgeber: Warteraum, dann der Tisch. */
export function BauernOnlineHost({ s, onLeave }: { s: HostSession; onLeave: () => void }) {
  const { names, netError, leave } = useHostRoom(s, onLeave);
  const [core, setCore] = useState<BauernHostCore | null>(null);
  useLobbySound(names, 'bauernskat', !core);
  useEffect(() => () => core?.stop(), [core]);
  if (core) return <BauernHostGame s={s} core={core} netError={netError} onLeave={leave} />;
  return <BauernLobby title="Dein Bauernskat-Tisch ist offen" s={s} names={names} watch={s.room.watchInfo()} onWatch={(on) => s.room.setWatchAllowed(on)} error={netError} onLeave={leave} onStart={(o) => setCore(new BauernHostCore(s.room, newOnlineBauernTable(s.room.names(), o)))} />;
}

/** Der Tisch aus Sicht von Teilnehmer `me`, gleich für Gastgeber und Mitspieler. */
function OnlineBoard({ t, me, ready, waiting, onRematch, onMore, ...board }: { t: OnlineBauernTable; me: BauernSeat; ready: number[]; waiting: boolean; onRematch: (on: boolean) => void; onMore: (games: number) => void } & Pick<BauernBoardProps, 'act' | 'onNext' | 'deck'>) {
  const opponent = t.players[otherBauernSeat(me)]!.name;
  useRoundLog(t.history.length, opponent);
  return (
    <BauernBoard
      {...board}
      table={t}
      me={me}
      opponent={opponent}
      kontraWait={!!t.kontraWait}
      tips={!!t.tips}
      nextLabel={ready.includes(me) && waiting ? `Warte auf ${opponent}` : undefined}
      after={<AfterGame hand={bauernHand(t, me, board.deck, t.players)} round={partyRound(t)} me={me} name={() => opponent} wishes={t.rematch} onRematch={bauernCanRematch(t) ? onRematch : undefined} />}
      end={
          <>
            <div className="row">
              <DoneButton />
            </div>
            <PlayOn players={t.players} me={me} more={t.more} games={BAUERN_MORE_GAMES} onMore={onMore} />
          </>
        }
    />
  );
}

/** Der Tisch für Zuschauer: Teilnehmer 0 sitzt unten. Mehr als die beiden sieht man nicht (`bauernView`). */
function WatchBoard({ t, deck }: { t: OnlineBauernTable } & Pick<BauernBoardProps, 'deck'>) {
  useWatchLog(t.history.length, true);
  return <BauernBoard table={t} watched={t.players[0]!.name} opponent={t.players[1]!.name} kontraWait={!!t.kontraWait} act={() => {}} onNext={() => {}} deck={deck} />;
}

function BauernHostGame({ s, core, netError, onLeave }: { s: HostSession; core: BauernHostCore; netError: string | null; onLeave: () => void }) {
  const [prefs] = useSkatPrefs();
  useHostUpdates(core, s.room);
  core.tempo = TEMPO_FACTOR[prefs.tempo];
  const t = core.table;
  useNoteFinished(bauernFinished(t));
  const gone = s.room.isOnline(1) ? [] : [1];
  const watch = hostWatch(s.room);
  return (
    <SkatOnlineFrame title="Bauernskat" notes={<><MoveTimeNote table={t} players={t.players} /><WatchersNote info={watch.info} players={t.players} me={0} openOnly /></>} menu={watch.menu} code={s.code} leaveLabel="Online-Tisch schließen" onLeave={onLeave} onReload={() => reloadAsHost(s)} host>
      <OnlineBoard t={t} me={0} ready={core.ready} waiting={core.waitingFor().includes(1)} act={(a) => core.act(0, a)} onNext={() => core.markReady(0, t.history.length)} onRematch={(on) => core.wishRematch(0, t.history.length, on)} onMore={(n) => core.more(0, n)} deck={prefs.deck} />
      <HostNetNote error={netError}>
        <AwayBar
          names={t.players.map((p) => p.name)}
          me={0}
          gone={gone}
          isReplaced={(i) => t.standIns.includes(i)}
          joins={hostJoins(s.room)}
          botVote={s.room.botVote}
          onVote={(target, yes) => s.room.botVoteFrom(0, target, yes)}
        />
      </HostNetNote>
    </SkatOnlineFrame>
  );
}

/** Mitspieler und Zuschauer (`player` -1) am Bauernskat-Tisch (am Server-Tisch auch, wer ihn eröffnet hat). */
export function BauernClientGame({ s, st, onLeave }: { s: ClientSession; st: ClientStatus & { player: number }; onLeave: () => void }) {
  const [prefs] = useSkatPrefs();
  const t = st.skat as OnlineBauernTable;
  const watching = st.player < 0;
  useNoteFinished(!watching && bauernFinished(t));
  const me = (watching ? 0 : st.player) as BauernSeat;
  const other = otherBauernSeat(me);
  const send = (m: ToHost) => s.link.send(m);
  const secret = s.secret || st.secret;
  const gone = [0, 1].filter((i) => i !== st.player && st.online[i] === false);
  const watch = clientWatch(s, st, t.players);
  const free = t.standIns.find((i) => gone.includes(i));
  return (
    <SkatOnlineFrame title="Bauernskat" notes={<><MoveTimeNote table={t} players={t.players} /><WatchersNote info={watch.info} players={t.players} me={st.player} openOnly /></>} menu={watch.menu} code={secret ? `${s.code} · geheim` : s.code} leaveLabel={watching ? 'Zuschauen beenden' : 'Online-Tisch verlassen'} onLeave={onLeave} onReload={() => s.link.refresh()}>
      {watching ? (
        <WatchBoard t={t} deck={prefs.deck} />
      ) : (
        <OnlineBoard
          t={t}
          me={me}
          ready={st.ready}
          waiting={!t.players[other]!.computer && !gone.length && !st.ready.includes(other)}
          act={(action) => send({ t: 'act', action: action as never })}
          onNext={() => send({ t: 'ready', game: t.history.length })}
          onRematch={(on) => send({ t: 'rematch', game: t.history.length, on })}
          onMore={(rounds) => send({ t: 'more', rounds })}
          deck={prefs.deck}
        />
      )}
      <ClientNetNote reconnecting={!!st.reconnecting} hostGone={!secret && gone.includes(0)}>
        <AwayBar
          names={t.players.map((p) => p.name)}
          me={st.player}
          readOnly={watching}
          gone={gone}
          isReplaced={(i) => t.standIns.includes(i)}
          joins={{ ...clientJoins(s, st), ...(free === undefined ? {} : { free: `Du kannst den Platz von ${t.players[free]!.name} übernehmen.` }) }}
          botVote={st.botVote}
          onVote={(target, yes) => send({ t: 'botvote', target, yes })}
        />
      </ClientNetNote>
    </SkatOnlineFrame>
  );
}
