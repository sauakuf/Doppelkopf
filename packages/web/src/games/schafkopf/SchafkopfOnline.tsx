/** Schafkopf online: Warteraum und Tisch für Gastgeber und Mitspieler. */
import { OnlineChip } from '../../components/Crest';
import { AfterGame } from '../../components/AfterGame';
import { schafkopfHand } from '../saved/from-table';
import { type ReactNode, useEffect, useState } from 'react';
import { type SchafkopfLevel, SCHAFKOPF_LEVELS } from '@doppelkopf/schafkopf-engine';
import { AwayBar, ClientNetNote, HostNetNote, clientJoins, hostJoins } from '../../components/AwayBar';
import { Du, LeaveLobby, LobbyOnly, NotInTurnier, StartButton, useHouseSetup, useLobbyTitle } from '../../components/LobbyMode';
import { Dialog } from '../../components/Dialog';
import { MoveTimeField, MoveTimeNote, TipsCheck } from '../../components/TableExtras';
import { GearMenu, MuteButton } from '../../components/HeaderTools';
import { RoomCode } from '../../components/Lobby';
import type { OnlineSession } from '../../components/Online';
import { ReloadCards, reloadAsHost } from '../../components/ReloadCards';
import { type WatchProps, WatchAllowed, WatchersNote, clientWatch, hostWatch } from '../../components/Watchers';
import { useLobbySound } from '../../hooks';
import type { ToHost, WatchInfo } from '../../net/protocol';
import type { ClientStatus } from '../../net/useClientGame';
import { useHostRoom, useHostUpdates } from '../../net/useHostRoom';
import { onlineLevel, rememberOnlineLevel } from '../../online-level';
import { useWatchLog } from '../../erfolge-log';
import { usePartyStats } from '../PartyStats';
import { type TableExtras, extrasFrom, extrasMessage } from '../table-extras';
import { GameSettingsDialog } from '../GameSettingsDialog';
import { TEMPO_FACTOR, useSkatPrefs } from '../skat/skat-prefs';
import { LevelSelect, RoundsField, RulesDialog, RulesFields, SheetDialog } from './SchafkopfDialogs';
import { type BoardProps, SchafkopfBoard } from './SchafkopfScreen';
import { SchafkopfStats, schafkopfParty } from './SchafkopfStats';
import { type OnlineSchafkopfTable, SCHAFKOPF_PLAYERS, SchafkopfHostCore, newOnlineTable } from './online';
import { type SchafkopfOptions, canRematch, loadSetup, sanitizeLevel, sanitizeRounds, sanitizeRules } from './table';

type HostSession = Extract<OnlineSession, { kind: 'host' }>;
type ClientSession = Extract<OnlineSession, { kind: 'client' }>;
type Start = Pick<SchafkopfOptions, 'rules' | 'rounds'> & { level: SchafkopfLevel } & TableExtras;

/** Warteraum für den, der den Tisch eröffnet hat: Code, wer da ist, Runden, Computer und Regeln. */
function Lobby({ title, s, names, minPlayers, watch, onWatch, note, error, onLeave, onStart }: { title: string; s: OnlineSession; names: string[]; minPlayers: number; watch: WatchInfo; onWatch: (on: boolean) => void; note?: ReactNode; error?: string | null; onLeave: () => void; onStart: (o: Start) => void }) {
  const [o, setO] = useState<Start>(
    useHouseSetup<Start>(
      () => {
        const { rules, rounds } = loadSetup();
        return { rules, rounds, level: onlineLevel('schafkopf', SCHAFKOPF_LEVELS) };
      },
      (h) => ({ rules: sanitizeRules(h.rules), rounds: sanitizeRounds(h.rounds), level: sanitizeLevel(h.level), ...extrasFrom(h) }),
    ),
  );
  return (
    <div className="app skat-app">
      <Dialog title={useLobbyTitle(title)}>
        <RoomCode s={s} game="Schafkopf">
          {note}
        </RoomCode>
        <NotInTurnier>
          <h3 className="sub">Am Tisch</h3>
          <ol className="lobby">
            {names.map((n, i) => (
              <li key={n + i}>
                {n}
                <Du i={i} />
              </li>
            ))}
            {Array.from({ length: SCHAFKOPF_PLAYERS - names.length }, (_, i) => (
              <li key={'c' + i} className="small">
                frei: Computer
              </li>
            ))}
          </ol>
        </NotInTurnier>
        <RoundsField rounds={o.rounds} onChange={(rounds) => setO({ ...o, rounds })} />
        {names.length < SCHAFKOPF_PLAYERS && (
          <label className="field">
            Computer
            <LevelSelect level={o.level} onChange={(level) => setO({ ...o, level })} />
          </label>
        )}
        <MoveTimeField value={o.moveTime ?? 0} onChange={(moveTime) => setO({ ...o, moveTime })} />
        <TipsCheck checked={!!o.tips} onChange={(tips) => setO({ ...o, tips })} />
        <h3 className="sub">Regeln</h3>
        <RulesFields rules={o.rules} onChange={(rules) => setO({ ...o, rules })} />
        <WatchAllowed info={watch} onChange={onWatch} />
        {error && <p className="small share-error">{error}</p>}
        <div className="row end sticky-foot">
          <LeaveLobby onLeave={onLeave} />
          <StartButton disabled={names.length < minPlayers} onStart={() => rememberOnlineLevel('schafkopf', o.level)} onClick={() => onStart(o)} />
        </div>
        {names.length < minPlayers && <LobbyOnly><p className="small">Sobald jemand beigetreten ist, kannst du starten.</p></LobbyOnly>}
      </Dialog>
    </div>
  );
}

/** Server-Tisch: Wer eröffnet hat, wartet hier und startet. Der Server mischt und rechnet. */
export function SchafkopfSecretLobby({ s, names, watch, onLeave }: { s: ClientSession; names: string[]; watch: WatchInfo; onLeave: () => void }) {
  return (
    <Lobby
      title="Dein Schafkopf-Tisch ist offen (geheim)"
      s={s}
      names={names}
      minPlayers={1}
      watch={watch}
      onWatch={(on) => s.link.send({ t: 'watching', on })}
      note={<p className="small">Der Server mischt und rechnet. Niemand, auch du nicht, kann fremde Karten auslesen.</p>}
      onLeave={onLeave}
      onStart={(o) => s.link.send({ t: 'start', rounds: o.rounds, level: o.level, rules: o.rules, ...extrasMessage(o) })}
    />
  );
}

/** Gastgeber: Warteraum, dann der Tisch. */
export function SchafkopfOnlineHost({ s, onLeave }: { s: HostSession; onLeave: () => void }) {
  const { names, netError, leave } = useHostRoom(s, onLeave);
  const [core, setCore] = useState<SchafkopfHostCore | null>(null);
  useLobbySound(names, 'schafkopf', !core);
  useEffect(() => () => core?.stop(), [core]);
  if (core) return <HostGame s={s} core={core} netError={netError} onLeave={leave} />;
  return <Lobby title="Dein Schafkopf-Tisch ist offen" s={s} names={names} minPlayers={2} watch={s.room.watchInfo()} onWatch={(on) => s.room.setWatchAllowed(on)} error={netError} onLeave={leave} onStart={(o) => setCore(new SchafkopfHostCore(s.room, newOnlineTable(s.room.names(), o)))} />;
}

/** Kopfzeile und Tisch aus Sicht von Teilnehmer `me` (-1: Zuschauer); `children` ist die Zeile zu den Verbindungen. */
function OnlineTable({ t, me, watch, code, ready, waiting, leaveLabel, onLeave, onReload, host = false, onRematch, children, ...board }: { onRematch: (on: boolean) => void; host?: boolean; t: OnlineSchafkopfTable; watch: WatchProps; code: string; ready: number[]; waiting: number[]; leaveLabel: string; onLeave: () => void; onReload: () => Promise<boolean>; children: ReactNode } & Pick<BoardProps, 'me' | 'act' | 'onNext' | 'onMore'>) {
  const [prefs] = useSkatPrefs();
  const [open, setOpen] = useState<'settings' | 'sheet' | 'rules' | 'stats' | null>(null);
  useWatchLog(t.session.games.length, me < 0);
  usePartyStats('schafkopf', me >= 0 ? schafkopfParty(t, me) : null, true);
  return (
    <div className="app skat-app" data-cards={prefs.cardSize}>
      <header className="bar">
        <h1>Schafkopf</h1>
        <div className="info">
          <MoveTimeNote table={t} players={t.session.players} />
          <WatchersNote info={watch.info} players={t.session.players} me={me} />
        </div>
        <div className="tools">
          <OnlineChip>{code}</OnlineChip>
          <ReloadCards onReload={onReload} />
          <button onClick={() => setOpen('sheet')}>Spielliste</button>
          <MuteButton />
          <GearMenu>
            <button onClick={() => setOpen('settings')}>Einstellungen</button>
            <button onClick={() => setOpen('stats')}>Statistik</button>
            <button onClick={() => setOpen('rules')}>Regeln lernen</button>
            {watch.menu}
            <button onClick={onLeave}>{leaveLabel}</button>
          </GearMenu>
        </div>
      </header>
      <SchafkopfBoard
        {...board}
        table={t}
        me={me}
        look={watch.look}
        after={<AfterGame hand={schafkopfHand(t, me, prefs.deck)} round={{ party: t.id, no: t.session.games.length + 1 }} me={me} name={(p) => t.session.players[p]!.name} wishes={t.rematch} onRematch={canRematch(t) ? onRematch : undefined} />}
        lookPicker={watch.lookPicker}
        deck={prefs.deck}
        tips={!!t.tips}
        nextLabel={ready.includes(me) && waiting.length ? `Warte auf ${waiting.map((p) => t.session.players[p]!.name).join(', ')}` : undefined}
        onSheet={() => setOpen('sheet')}
      />
      {children}
      {open === 'settings' && <GameSettingsDialog game="schafkopf" online={host ? 'host' : 'guest'} onClose={() => setOpen(null)} />}
      {open === 'sheet' && <SheetDialog session={t.session} me={me} deck={prefs.deck} onClose={() => setOpen(null)} />}
      {open === 'stats' && <SchafkopfStats onClose={() => setOpen(null)} />}
      {open === 'rules' && <RulesDialog deck={prefs.deck} onClose={() => setOpen(null)} />}
    </div>
  );
}

function HostGame({ s, core, netError, onLeave }: { s: HostSession; core: SchafkopfHostCore; netError: string | null; onLeave: () => void }) {
  const [prefs] = useSkatPrefs();
  useHostUpdates(core, s.room);
  core.tempo = TEMPO_FACTOR[prefs.tempo];
  const t = core.table;
  const { players, games } = t.session;
  return (
    <OnlineTable
      t={t}
      me={0}
      watch={hostWatch(s.room)}
      code={s.code}
      ready={core.ready}
      waiting={core.waitingFor().filter((p) => p !== 0)}
      act={(a) => core.act(0, a)}
      onNext={() => core.markReady(0, games.length)}
      onRematch={(on) => core.wishRematch(0, games.length, on)}
      onMore={(rounds) => core.more(0, rounds)}
      leaveLabel="Online-Tisch schließen"
      onLeave={onLeave}
      onReload={() => reloadAsHost(s)}
      host
    >
      <HostNetNote error={netError}>
        <AwayBar
          names={players.map((p) => p.name)}
          me={0}
          gone={players.map((_, i) => i).filter((i) => i > 0 && s.room.players[i] && !s.room.players[i]!.link)}
          isReplaced={(i) => t.standIns.includes(i)}
          joins={hostJoins(s.room)}
          botVote={s.room.botVote}
          onVote={(target, yes) => s.room.botVoteFrom(0, target, yes)}
        />
      </HostNetNote>
    </OnlineTable>
  );
}

/** Mitspieler am Schafkopf-Tisch (am Server-Tisch auch, wer ihn eröffnet hat). */
export function SchafkopfClientGame({ s, st, onLeave }: { s: ClientSession; st: ClientStatus & { player: number }; onLeave: () => void }) {
  const t = st.skat as OnlineSchafkopfTable;
  const { players, games } = t.session;
  const me = st.player;
  const seats = players.map((_, i) => i);
  const send = (m: ToHost) => s.link.send(m);
  const secret = s.secret || st.secret;
  return (
    <OnlineTable
      t={t}
      me={me}
      watch={clientWatch(s, st, players)}
      code={secret ? `${s.code} · geheim` : s.code}
      ready={st.ready}
      waiting={seats.filter((p) => p !== me && !players[p]!.computer && st.online[p] !== false && !st.ready.includes(p))}
      act={(action) => send({ t: 'act', action: action as never })}
      onNext={() => send({ t: 'ready', game: games.length })}
      onRematch={(on) => send({ t: 'rematch', game: games.length, on })}
      onMore={(rounds) => send({ t: 'more', rounds })}
      leaveLabel={me < 0 ? 'Zuschauen beenden' : 'Online-Tisch verlassen'}
      onLeave={onLeave}
      onReload={() => s.link.refresh()}
    >
      <ClientNetNote reconnecting={!!st.reconnecting} hostGone={!secret && st.online.length > 0 && !st.online[0]}>
        <AwayBar
          names={players.map((p) => p.name)}
          me={me}
          readOnly={me < 0}
          gone={seats.filter((i) => i !== me && (secret || i > 0) && st.online[i] === false && (!players[i]!.computer || t.standIns.includes(i)))}
          isReplaced={(i) => t.standIns.includes(i)}
          joins={clientJoins(s, st)}
          botVote={st.botVote}
          onVote={(target, yes) => send({ t: 'botvote', target, yes })}
        />
      </ClientNetNote>
    </OnlineTable>
  );
}
