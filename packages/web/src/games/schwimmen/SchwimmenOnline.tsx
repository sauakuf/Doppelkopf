/** Schwimmen online: Warteraum und Tisch für Gastgeber und Mitspieler. */
import { OnlineChip } from '../../components/Crest';
import { AfterGame } from '../../components/AfterGame';
import { schwimmenHand } from '../saved/from-table';
import { type ReactNode, useEffect, useState } from 'react';
import { AwayBar, ClientNetNote, HostNetNote, clientJoins, hostJoins } from '../../components/AwayBar';
import { Du, LeaveLobby, LobbyOnly, StartButton, useHouseSetup, useLobbyTitle } from '../../components/LobbyMode';
import { Dialog } from '../../components/Dialog';
import { RoomCode } from '../../components/Lobby';
import type { OnlineSession } from '../../components/Online';
import { MoveTimeField, MoveTimeNote, TipsCheck } from '../../components/TableExtras';
import { ReloadCards, reloadAsHost } from '../../components/ReloadCards';
import { type WatchProps, WatchAllowed, WatchersNote, clientWatch, hostWatch } from '../../components/Watchers';
import { useLobbySound } from '../../hooks';
import type { ToHost, WatchInfo } from '../../net/protocol';
import type { ClientStatus } from '../../net/useClientGame';
import { useHostRoom, useHostUpdates } from '../../net/useHostRoom';
import { useWatchLog } from '../../erfolge-log';
import { GameSettingsDialog } from '../GameSettingsDialog';
import { type TableExtras, extrasFrom, extrasMessage } from '../table-extras';
import { usePartyStats } from '../PartyStats';
import { TEMPO_FACTOR, useSkatPrefs } from '../skat/skat-prefs';
import { type Action, canRematch, isAlive } from './engine';
import { SchwimmenBoard } from './SchwimmenBoard';
import { Frame } from './SchwimmenApp';
import { SchwimmenRules } from './SchwimmenRules';
import { SchwimmenStats, schwimmenParty } from './SchwimmenStats';
import { SetupFields } from './SchwimmenSetup';
import { type OnlineMatch, SchwimmenHostCore, newOnlineMatch } from './online';
import { type Setup, loadSetup, sanitizeLevel, sanitizeRules, sanitizeSeats, saveSetup } from './table';

type HostSession = Extract<OnlineSession, { kind: 'host' }>;
type ClientSession = Extract<OnlineSession, { kind: 'client' }>;

/** Warteraum für den, der den Tisch eröffnet hat. */
function Lobby({ title, s, names, watch, onWatch, note, error, onLeave, onStart }: { title: string; s: OnlineSession; names: string[]; watch: WatchInfo; onWatch: (on: boolean) => void; note?: ReactNode; error?: string | null; onLeave: () => void; onStart: (o: Setup & TableExtras) => void }) {
  const [o, setO] = useState(useHouseSetup<Setup & TableExtras>(loadSetup, (h) => ({ seats: sanitizeSeats(h.seats), level: sanitizeLevel(h.level), rules: sanitizeRules(h.rules), ...extrasFrom(h) })));
  const seats = Math.max(o.seats, names.length);
  return (
    <div className="app skat-app">
      <Dialog title={useLobbyTitle(title)}>
        <RoomCode s={s} game="Schwimmen">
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
          {Array.from({ length: seats - names.length }, (_, i) => (
            <li key={'c' + i} className="small">
              frei: Computer
            </li>
          ))}
        </ol>
        <SetupFields o={o} onChange={(next) => setO({ ...o, ...next })} humans={names.length} />
        <MoveTimeField value={o.moveTime ?? 0} onChange={(moveTime) => setO({ ...o, moveTime })} />
        <TipsCheck checked={!!o.tips} onChange={(tips) => setO({ ...o, tips })} />
        <WatchAllowed info={watch} onChange={onWatch} />
        {error && <p className="small share-error">{error}</p>}
        <div className="row end sticky-foot">
          <LeaveLobby onLeave={onLeave} />
          <StartButton disabled={names.length < 2} onClick={() => {
              saveSetup({ seats: o.seats, level: o.level, rules: o.rules });
              onStart({ ...o, seats });
            }} />
        </div>
        {names.length < 2 && <LobbyOnly><p className="small">Sobald jemand beigetreten ist, kannst du starten.</p></LobbyOnly>}
      </Dialog>
    </div>
  );
}

/** Server-Tisch: Wer eröffnet hat, wartet hier und startet. Der Server mischt und rechnet. */
export function SchwimmenSecretLobby({ s, names, watch, onLeave }: { s: ClientSession; names: string[]; watch: WatchInfo; onLeave: () => void }) {
  return (
    <Lobby
      title="Dein Schwimmen-Tisch ist offen (geheim)"
      s={s}
      names={names}
      watch={watch}
      onWatch={(on) => s.link.send({ t: 'watching', on })}
      note={<p className="small">Der Server mischt und rechnet. Niemand, auch du nicht, kann fremde Karten auslesen.</p>}
      onLeave={onLeave}
      onStart={(o) => s.link.send({ t: 'start', seats: o.seats, rounds: 1, level: o.level, rules: o.rules, ...extrasMessage(o) })}
    />
  );
}

/** Gastgeber: Warteraum, dann der Tisch. */
export function SchwimmenOnlineHost({ s, onLeave }: { s: HostSession; onLeave: () => void }) {
  const { names, netError, leave } = useHostRoom(s, onLeave);
  const [core, setCore] = useState<SchwimmenHostCore | null>(null);
  useLobbySound(names, 'schwimmen', !core);
  useEffect(() => () => core?.stop(), [core]);
  if (core) return <HostGame s={s} core={core} netError={netError} onLeave={leave} />;
  return <Lobby title="Dein Schwimmen-Tisch ist offen" s={s} names={names} watch={s.room.watchInfo()} onWatch={(on) => s.room.setWatchAllowed(on)} error={netError} onLeave={leave} onStart={(o) => setCore(new SchwimmenHostCore(s.room, newOnlineMatch(s.room.names(), o)))} />;
}

/** Der Tisch aus Sicht von Teilnehmer `me` (-1: Zuschauer); `waiting`: auf wen das nächste Spiel noch wartet. */
function OnlineTable({ m, me, watch, chip, ready, waiting, act, onNext, onRematch, leaveLabel, onLeave, onReload, host = false, children }: { host?: boolean; m: OnlineMatch; me: number; watch: WatchProps; chip: string; ready: number[]; waiting: number[]; act: (a: Action) => void; onNext: () => void; onRematch: (on: boolean) => void; leaveLabel: string; onLeave: () => void; onReload: () => Promise<boolean>; children: ReactNode }) {
  const [prefs] = useSkatPrefs();
  const [rules, setRules] = useState(false);
  const [settings, setSettings] = useState(false);
  const [stats, setStats] = useState(false);
  useWatchLog(m.round.phase === 'finished' ? m.no : m.no - 1, me < 0);
  usePartyStats('schwimmen', me >= 0 ? schwimmenParty(m, me) : null, true);
  const humanLeft = m.players.some((p, i) => isAlive(p) && (!p.computer || m.standIns.includes(i)));
  return (
    <Frame
      notes={<><MoveTimeNote table={m} players={m.players} /><WatchersNote info={watch.info} players={m.players} me={me} /></>}
      tools={
        <>
          <OnlineChip>{chip}</OnlineChip>
          <ReloadCards onReload={onReload} />
        </>
      }
      menu={
        <>
          <button onClick={() => setSettings(true)}>Einstellungen</button>
          <button onClick={() => setStats(true)}>Statistik</button>
          <button onClick={() => setRules(true)}>Regeln lernen</button>
          {watch.menu}
          <button onClick={onLeave}>{leaveLabel}</button>
        </>
      }
    >
      <SchwimmenBoard
        m={m}
        me={me}
        look={watch.look}
        lookPicker={watch.lookPicker}
        deck={prefs.deck}
        tips={!!m.tips}
        act={act}
        onNext={onNext}
        after={<AfterGame hand={schwimmenHand(m, me, prefs.deck)} round={{ party: m.id, no: m.no }} me={me} name={(p) => m.players[p]!.name} wishes={m.rematch} onRematch={canRematch(m) && me >= 0 && isAlive(m.players[me]!) ? onRematch : undefined} />}
        canNext={me >= 0 && (m.winner !== null || isAlive(m.players[me]!) || !humanLeft)}
        nextLabel={ready.includes(me) && waiting.length ? `Warte auf ${waiting.map((p) => m.players[p]!.name).join(', ')}` : undefined}
      />
      {children}
      {settings && <GameSettingsDialog game="schwimmen" online={host ? 'host' : 'guest'} onClose={() => setSettings(false)} />}
      {stats && <SchwimmenStats onClose={() => setStats(false)} />}
      {rules && <SchwimmenRules rules={m.rules} deck={prefs.deck} onClose={() => setRules(false)} />}
    </Frame>
  );
}

function HostGame({ s, core, netError, onLeave }: { s: HostSession; core: SchwimmenHostCore; netError: string | null; onLeave: () => void }) {
  const [prefs] = useSkatPrefs();
  useHostUpdates(core, s.room);
  core.tempo = TEMPO_FACTOR[prefs.tempo];
  const m = core.table;
  return (
    <OnlineTable
      m={m}
      me={0}
      watch={hostWatch(s.room)}
      chip={s.code}
      ready={core.ready}
      waiting={core.waitingFor().filter((p) => p !== 0)}
      act={(a) => core.act(0, a)}
      onNext={() => core.markReady(0, m.no)}
      onRematch={(on) => core.wishRematch(0, m.no, on)}
      leaveLabel="Online-Tisch schließen"
      onLeave={onLeave}
      onReload={() => reloadAsHost(s)}
      host
    >
      <HostNetNote error={netError}>
        <AwayBar
          names={m.players.map((p) => p.name)}
          me={0}
          gone={s.room.players.flatMap((_, i) => (s.room.isOnline(i) ? [] : [i]))}
          isReplaced={(i) => m.standIns.includes(i)}
          joins={hostJoins(s.room)}
          botVote={s.room.botVote}
          onVote={(target, yes) => s.room.botVoteFrom(0, target, yes)}
        />
      </HostNetNote>
    </OnlineTable>
  );
}

/** Mitspieler am Schwimmen-Tisch (am Server-Tisch auch, wer ihn eröffnet hat). */
export function SchwimmenClientGame({ s, st, onLeave }: { s: ClientSession; st: ClientStatus & { player: number }; onLeave: () => void }) {
  const m = st.skat as OnlineMatch;
  const me = st.player;
  const send = (x: ToHost) => s.link.send(x);
  const secret = s.secret || st.secret;
  const seats = m.players.map((_, i) => i);
  const here = seats.filter((i) => !m.players[i]!.computer && st.online[i] !== false);
  const playing = here.filter((i) => isAlive(m.players[i]!));
  return (
    <OnlineTable
      m={m}
      me={me}
      watch={clientWatch(s, st, m.players)}
      chip={secret ? `${s.code} · geheim` : s.code}
      ready={st.ready}
      waiting={(m.winner === null && playing.length ? playing : here).filter((i) => i !== me && !st.ready.includes(i))}
      act={(action) => send({ t: 'act', action: action as never })}
      onNext={() => send({ t: 'ready', game: m.no })}
      onRematch={(on) => send({ t: 'rematch', game: m.no, on })}
      leaveLabel={me < 0 ? 'Zuschauen beenden' : 'Online-Tisch verlassen'}
      onLeave={onLeave}
      onReload={() => s.link.refresh()}
    >
      <ClientNetNote reconnecting={!!st.reconnecting} hostGone={!secret && st.online.length > 0 && !st.online[0]}>
        <AwayBar
          names={m.players.map((p) => p.name)}
          me={me}
          readOnly={me < 0}
          gone={seats.filter((i) => i !== me && st.online[i] === false)}
          isReplaced={(i) => m.standIns.includes(i)}
          joins={clientJoins(s, st)}
          botVote={st.botVote}
          onVote={(target, yes) => send({ t: 'botvote', target, yes })}
        />
      </ClientNetNote>
    </OnlineTable>
  );
}
