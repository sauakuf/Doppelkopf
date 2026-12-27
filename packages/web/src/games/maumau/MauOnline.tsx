/** Mau-Mau online: Warteraum und Tisch für Gastgeber und Mitspieler. */
import { DoneButton } from '../../components/StartPage';
import { AfterGame } from '../../components/AfterGame';
import { mauHand, partyRound } from '../saved/from-table';
import { type ReactNode, useEffect, useState } from 'react';
import { AwayBar, ClientNetNote, HostNetNote, clientJoins, hostJoins } from '../../components/AwayBar';
import { Du, LeaveLobby, LobbyOnly, StartButton, useHouseSetup, useLobbyTitle } from '../../components/LobbyMode';
import { Dialog } from '../../components/Dialog';
import { RoomCode } from '../../components/Lobby';
import type { OnlineSession } from '../../components/Online';
import { MoveTimeField, MoveTimeNote, TipsCheck } from '../../components/TableExtras';
import { PlayOn } from '../../components/PlayOn';
import { reloadAsHost } from '../../components/ReloadCards';
import { type WatchProps, WatchAllowed, WatchersNote, clientWatch, hostWatch } from '../../components/Watchers';
import { useLobbySound } from '../../hooks';
import type { ToHost, WatchInfo } from '../../net/protocol';
import type { ClientStatus } from '../../net/useClientGame';
import { useHostRoom, useHostUpdates } from '../../net/useHostRoom';
import { useWatchLog } from '../../erfolge-log';
import { type TableExtras, extrasFrom, extrasMessage, withExtras } from '../table-extras';
import { usePartyStats } from '../PartyStats';
import { SkatOnlineFrame } from '../skat/SkatOnline';
import { TEMPO_FACTOR, useSkatPrefs } from '../skat/skat-prefs';
import type { MauAction } from './engine';
import { MauBoard } from './MauBoard';
import { MauRulesHelp } from './MauRulesHelp';
import { MauOptionsFields, loadMauSetup, saveMauSetup } from './MauSetup';
import { MauStats, mauParty } from './MauStats';
import { MauHostCore } from './mau-online';
import { type MauOptions, type MauTable, MAU_MORE_GAMES, mauCanRematch, newMauTable, sanitizeMauOptions } from './mau-table';

type HostSession = Extract<OnlineSession, { kind: 'host' }>;
type ClientSession = Extract<OnlineSession, { kind: 'client' }>;

/** Warteraum für den, der den Tisch eröffnet hat: Code, wer da ist, Einstellungen. */
function MauLobby({ title, s, names, watch, onWatch, note, error, onLeave, onStart }: { title: string; s: OnlineSession; names: string[]; watch: WatchInfo; onWatch: (on: boolean) => void; note?: ReactNode; error?: string | null; onLeave: () => void; onStart: (o: MauOptions & TableExtras) => void }) {
  const [o, setO] = useState(useHouseSetup<MauOptions & TableExtras>(loadMauSetup, (h) => ({ ...sanitizeMauOptions({ ...h, games: h.rounds }), ...extrasFrom(h) })));
  const free = Math.max(0, o.seats - names.length);
  return (
    <div className="app skat-app">
      <Dialog title={useLobbyTitle(title)}>
        <RoomCode s={s} game="Mau-Mau">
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
          {Array.from({ length: free }, (_, i) => (
            <li key={'c' + i} className="small">
              frei: Computer
            </li>
          ))}
        </ol>
        <MauOptionsFields o={o} humans={Math.max(2, names.length)} onChange={(next) => setO({ ...o, ...next })} />
        <MoveTimeField value={o.moveTime ?? 0} onChange={(moveTime) => setO({ ...o, moveTime })} />
        <TipsCheck checked={!!o.tips} onChange={(tips) => setO({ ...o, tips })} />
        <WatchAllowed info={watch} onChange={onWatch} />
        {error && <p className="small share-error">{error}</p>}
        <div className="row end sticky-foot">
          <LeaveLobby onLeave={onLeave} />
          <StartButton disabled={names.length < 2} onClick={() => {
              saveMauSetup(sanitizeMauOptions(o));
              onStart(o);
            }} />
        </div>
        {names.length < 2 && <LobbyOnly><p className="small">Sobald jemand beigetreten ist, kannst du starten.</p></LobbyOnly>}
      </Dialog>
    </div>
  );
}

/** Server-Tisch: Wer eröffnet hat, wartet hier und startet. Der Server mischt und rechnet. */
export function MauSecretLobby({ s, names, watch, onLeave }: { s: ClientSession; names: string[]; watch: WatchInfo; onLeave: () => void }) {
  return (
    <MauLobby
      title="Dein Mau-Mau-Tisch ist offen (geheim)"
      s={s}
      names={names}
      watch={watch}
      onWatch={(on) => s.link.send({ t: 'watching', on })}
      note={<p className="small">Der Server mischt und rechnet. Niemand, auch du nicht, kann fremde Karten auslesen.</p>}
      onLeave={onLeave}
      onStart={(o) => s.link.send({ t: 'start', seats: o.seats, rounds: o.games, level: o.level, rules: o.rules, ...extrasMessage(o) })}
    />
  );
}

/** Gastgeber: Warteraum, dann der Tisch. */
export function MauOnlineHost({ s, onLeave }: { s: HostSession; onLeave: () => void }) {
  const { names, netError, leave } = useHostRoom(s, onLeave);
  const [core, setCore] = useState<MauHostCore | null>(null);
  useLobbySound(names, 'maumau', !core);
  useEffect(() => () => core?.stop(), [core]);
  if (core) return <MauHostGame s={s} core={core} netError={netError} onLeave={leave} />;
  return <MauLobby title="Dein Mau-Mau-Tisch ist offen" s={s} names={names} watch={s.room.watchInfo()} onWatch={(on) => s.room.setWatchAllowed(on)} error={netError} onLeave={leave} onStart={(o) => setCore(new MauHostCore(s.room, withExtras(newMauTable(s.room.names(), o), o)))} />;
}

/** Der Tisch aus Sicht von Teilnehmer `me` (-1: Zuschauer), gleich für Gastgeber und Mitspieler; `children` ist die Zeile zu den Verbindungen. */
function OnlineTable({ t, me, watch, chip, ready, waiting, act, onNext, onRematch, onMore, children, ...frame }: { t: MauTable; me: number; watch: WatchProps; chip: string; ready: number[]; waiting: number[]; act: (a: MauAction) => void; onNext: () => void; onRematch: (on: boolean) => void; onMore: (games: number) => void; leaveLabel: string; onLeave: () => void; onReload: () => Promise<boolean>; host?: boolean; children: ReactNode }) {
  const [prefs] = useSkatPrefs();
  const [help, setHelp] = useState(false);
  const [stats, setStats] = useState(false);
  useWatchLog(t.history.length, me < 0);
  usePartyStats('maumau', me >= 0 ? mauParty(t, me) : null, true);
  return (
    <SkatOnlineFrame {...frame} title="Mau-Mau" code={chip} notes={<><MoveTimeNote table={t} players={t.players} /><WatchersNote info={watch.info} players={t.players} me={me} /></>} menu={watch.menu} onStats={() => setStats(true)} onRules={() => setHelp(true)}>
      <MauBoard
        table={t}
        me={me}
        look={watch.look}
        lookPicker={watch.lookPicker}
        act={act}
        onNext={onNext}
        after={<AfterGame hand={mauHand(t, me, prefs.deck)} round={partyRound(t)} me={me} name={(p) => t.players[p]!.name} wishes={t.rematch} onRematch={mauCanRematch(t) ? onRematch : undefined} />}
        nextLabel={ready.includes(me) && waiting.length ? `Warte auf ${waiting.map((p) => t.players[p]!.name).join(', ')}` : undefined}
        deck={prefs.deck}
        tips={!!t.tips}
        end={
          <>
            <div className="row">
              <DoneButton />
            </div>
            {me >= 0 && <PlayOn players={t.players} me={me} more={t.more} games={MAU_MORE_GAMES} onMore={onMore} />}
          </>
        }
      />
      {children}
      {stats && <MauStats onClose={() => setStats(false)} />}
      {help && <MauRulesHelp rules={t.rules} deck={prefs.deck} onClose={() => setHelp(false)} />}
    </SkatOnlineFrame>
  );
}

function MauHostGame({ s, core, netError, onLeave }: { s: HostSession; core: MauHostCore; netError: string | null; onLeave: () => void }) {
  const [prefs] = useSkatPrefs();
  useHostUpdates(core, s.room);
  core.tempo = TEMPO_FACTOR[prefs.tempo];
  const t = core.table;
  return (
    <OnlineTable
      t={t}
      me={0}
      watch={hostWatch(s.room)}
      chip={s.code}
      ready={core.ready}
      waiting={core.waitingFor().filter((p) => p !== 0)}
      act={(a) => core.act(0, a)}
      onNext={() => core.markReady(0, t.history.length)}
      onRematch={(on) => core.wishRematch(0, t.history.length, on)}
      onMore={(n) => core.more(0, n)}
      leaveLabel="Online-Tisch schließen"
      onLeave={onLeave}
      onReload={() => reloadAsHost(s)}
      host
    >
      <HostNetNote error={netError}>
        <AwayBar
          names={t.players.map((p) => p.name)}
          me={0}
          gone={t.players.map((_, i) => i).filter((i) => i > 0 && s.room.players[i] && !s.room.players[i]!.link)}
          isReplaced={(i) => t.standIns.includes(i)}
          joins={hostJoins(s.room)}
          botVote={s.room.botVote}
          onVote={(target, yes) => s.room.botVoteFrom(0, target, yes)}
        />
      </HostNetNote>
    </OnlineTable>
  );
}

/** Mitspieler am Mau-Mau-Tisch (am Server-Tisch auch, wer ihn eröffnet hat). */
export function MauClientGame({ s, st, onLeave }: { s: ClientSession; st: ClientStatus & { player: number }; onLeave: () => void }) {
  const t = st.skat as MauTable;
  const me = st.player;
  const send = (m: ToHost) => s.link.send(m);
  const secret = s.secret || st.secret;
  const gone = t.players.map((_, i) => i).filter((i) => i !== me && st.online[i] === false);
  return (
    <OnlineTable
      t={t}
      me={me}
      watch={clientWatch(s, st, t.players)}
      chip={secret ? `${s.code} · geheim` : s.code}
      ready={st.ready}
      waiting={t.players.flatMap((p, i) => (!p.computer && i !== me && st.online[i] !== false && !st.ready.includes(i) ? [i] : []))}
      act={(action) => send({ t: 'act', action: action as never })}
      onNext={() => send({ t: 'ready', game: t.history.length })}
      onRematch={(on) => send({ t: 'rematch', game: t.history.length, on })}
      onMore={(rounds) => send({ t: 'more', rounds })}
      leaveLabel={me < 0 ? 'Zuschauen beenden' : 'Online-Tisch verlassen'}
      onLeave={onLeave}
      onReload={() => s.link.refresh()}
    >
      <ClientNetNote reconnecting={!!st.reconnecting} hostGone={!secret && gone.includes(0)}>
        <AwayBar names={t.players.map((p) => p.name)} me={me} readOnly={me < 0} gone={gone} isReplaced={(i) => t.standIns.includes(i)} joins={clientJoins(s, st)} botVote={st.botVote} onVote={(target, yes) => send({ t: 'botvote', target, yes })} />
      </ClientNetNote>
    </OnlineTable>
  );
}
