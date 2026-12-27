/** „Stiche ansagen“ online: Warteraum und Tisch für Gastgeber und Mitspieler. */
import { OnlineChip } from '../../components/Crest';
import { AfterGame } from '../../components/AfterGame';
import { stHand, partyRound } from '../saved/from-table';
import { type ReactNode, useEffect, useState } from 'react';
import { type Action, MAX_PLAYERS, canRematch, matchFinished } from '@doppelkopf/stiche-engine';
import { AwayBar, ClientNetNote, HostNetNote, clientJoins, hostJoins } from '../../components/AwayBar';
import { Du, LeaveLobby, LobbyOnly, StartButton, useHouseSetup, useLobbyTitle } from '../../components/LobbyMode';
import { Dialog } from '../../components/Dialog';
import { GearMenu, MuteButton } from '../../components/HeaderTools';
import { RoomCode } from '../../components/Lobby';
import type { OnlineSession } from '../../components/Online';
import { MoveTimeField, MoveTimeNote } from '../../components/TableExtras';
import { PlayOn } from '../../components/PlayOn';
import { ReloadCards, reloadAsHost } from '../../components/ReloadCards';
import { DoneButton } from '../../components/StartPage';
import { type WatchProps, WatchAllowed, WatchersNote, clientWatch, hostWatch } from '../../components/Watchers';
import { useLobbySound } from '../../hooks';
import type { ToHost, WatchInfo } from '../../net/protocol';
import type { ClientStatus } from '../../net/useClientGame';
import { useHostRoom, useHostUpdates } from '../../net/useHostRoom';
import { useWatchLog } from '../../erfolge-log';
import { GameSettingsDialog } from '../GameSettingsDialog';
import { type TableExtras, extrasFrom, extrasMessage, withExtras } from '../table-extras';
import { usePartyStats } from '../PartyStats';
import { TEMPO_FACTOR, useSkatPrefs } from '../skat/skat-prefs';
import { StBoard } from './StBoard';
import { OptionsFields, StSheet } from './StDialogs';
import { StRules } from './StRules';
import { StStats, stParty } from './StStats';
import { StHostCore } from './st-online';
import { MORE_GAMES, type StOptions, type StTable, loadOptions, newStTable, sanitizeOptions, saveOptions } from './st-table';

type HostSession = Extract<OnlineSession, { kind: 'host' }>;
type ClientSession = Extract<OnlineSession, { kind: 'client' }>;

/** Warteraum für den, der den Tisch eröffnet hat. */
function StLobby({ title, s, names, watch, onWatch, note, error, onLeave, onStart }: { title: string; s: OnlineSession; names: string[]; watch: WatchInfo; onWatch: (on: boolean) => void; note?: ReactNode; error?: string | null; onLeave: () => void; onStart: (o: StOptions, extras: TableExtras) => void }) {
  const [o, setO] = useState(useHouseSetup(loadOptions, (h) => sanitizeOptions(h.rules)));
  const [extras, setExtras] = useState(useHouseSetup<TableExtras>(() => ({}), extrasFrom));
  const free = Math.max(0, o.seats - names.length);
  return (
    <div className="app skat-app">
      <Dialog title={useLobbyTitle(title)}>
        <RoomCode s={s} game="Stiche ansagen">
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
        <OptionsFields o={o} humans={names.length} onChange={setO} />
        <MoveTimeField value={extras.moveTime ?? 0} onChange={(moveTime) => setExtras({ moveTime })} />
        <WatchAllowed info={watch} onChange={onWatch} />
        {error && <p className="small share-error">{error}</p>}
        <div className="row end sticky-foot">
          <LeaveLobby onLeave={onLeave} />
          <StartButton disabled={names.length < 2 || names.length > MAX_PLAYERS} onClick={() => {
              saveOptions(o);
              onStart(o, extras);
            }} />
        </div>
        {names.length < 2 && <LobbyOnly><p className="small">Sobald jemand beigetreten ist, kannst du starten.</p></LobbyOnly>}
      </Dialog>
    </div>
  );
}

/** Server-Tisch: Wer eröffnet hat, wartet hier und startet. Der Server mischt und rechnet. */
export function StSecretLobby({ s, names, watch, onLeave }: { s: ClientSession; names: string[]; watch: WatchInfo; onLeave: () => void }) {
  return (
    <StLobby
      title="Dein Tisch „Stiche ansagen“ ist offen (geheim)"
      s={s}
      names={names}
      watch={watch}
      onWatch={(on) => s.link.send({ t: 'watching', on })}
      note={<p className="small">Der Server mischt und rechnet. Niemand, auch du nicht, kann fremde Karten auslesen.</p>}
      onLeave={onLeave}
      onStart={(o, extras) => s.link.send({ t: 'start', rounds: 0, level: o.level, rules: o, ...extrasMessage(extras) })}
    />
  );
}

/** Gastgeber: Warteraum, dann der Tisch. */
export function StOnlineHost({ s, onLeave }: { s: HostSession; onLeave: () => void }) {
  const { names, netError, leave } = useHostRoom(s, onLeave);
  const [core, setCore] = useState<StHostCore | null>(null);
  useLobbySound(names, 'stiche', !core);
  useEffect(() => () => core?.stop(), [core]);
  if (core) return <StHostGame s={s} core={core} netError={netError} onLeave={leave} />;
  return <StLobby title="Dein Tisch „Stiche ansagen“ ist offen" s={s} names={names} watch={s.room.watchInfo()} onWatch={(on) => s.room.setWatchAllowed(on)} error={netError} onLeave={leave} onStart={(o, extras) => setCore(new StHostCore(s.room, withExtras(newStTable(s.room.names(), o), extras)))} />;
}

/** Der Tisch aus Sicht von Spieler `me` (-1: Zuschauer), gleich für Gastgeber und Mitspieler; `children` ist die Zeile zu den Verbindungen. */
function OnlineTable({ t, me, watch, code, ready, waiting, act, onNext, onRematch, onMore, leaveLabel, onLeave, onReload, host = false, children }: { host?: boolean; t: StTable; me: number; watch: WatchProps; code: string; ready: number[]; waiting: number[]; act: (a: Action) => void; onNext: () => void; onRematch: (on: boolean) => void; onMore: (games: number) => void; leaveLabel: string; onLeave: () => void; onReload: () => Promise<boolean>; children: ReactNode }) {
  const [open, setOpen] = useState<'settings' | 'sheet' | 'rules' | 'stats' | null>(null);
  const [prefs] = useSkatPrefs();
  useWatchLog(t.history.length, me < 0);
  usePartyStats('stiche', me >= 0 ? stParty(t, me) : null, true);
  return (
    <div className="app skat-app" data-cards={prefs.cardSize}>
      <header className="bar">
        <h1>Stiche ansagen</h1>
        <div className="info">
          <MoveTimeNote table={t} players={t.players} />
          <WatchersNote info={watch.info} players={t.players} me={me} />
        </div>
        <div className="tools">
          <OnlineChip>{code}</OnlineChip>
          <ReloadCards onReload={onReload} />
          <MuteButton />
          <GearMenu
            top={
              <>
                <button onClick={() => setOpen('sheet')}>Punkteblatt</button>
                {watch.menu}
              </>
            }
            onStats={() => setOpen('stats')}
            onSettings={() => setOpen('settings')}
            help={<button onClick={() => setOpen('rules')}>Regeln lernen</button>}
            end={<button onClick={onLeave}>{leaveLabel}</button>}
          />
        </div>
      </header>
      <StBoard
        table={t}
        me={me}
        look={watch.look}
        lookPicker={watch.lookPicker}
        act={act}
        onNext={onNext}
        after={<AfterGame hand={stHand(t, me)} round={partyRound(t)} me={me} name={(p) => t.players[p]!.name} wishes={t.rematch} onRematch={canRematch(t) ? onRematch : undefined} />}
        onSheet={() => setOpen('sheet')}
        nextLabel={!matchFinished(t) && ready.includes(me) && waiting.length ? `Warte auf ${waiting.map((p) => t.players[p]!.name).join(', ')}` : undefined}
        end={
          <>
            <div className="row">
              <DoneButton />
            </div>
            {me >= 0 && <PlayOn compact players={t.players} me={me} more={t.more} games={MORE_GAMES} onMore={onMore} />}
          </>
        }
      />
      {children}
      {open === 'settings' && <GameSettingsDialog game="stiche" online={host ? 'host' : 'guest'} onClose={() => setOpen(null)} />}
      {open === 'sheet' && <StSheet table={t} me={me} onClose={() => setOpen(null)} />}
      {open === 'stats' && <StStats onClose={() => setOpen(null)} />}
      {open === 'rules' && <StRules rules={t.rules} plan={t.plan} onClose={() => setOpen(null)} />}
    </div>
  );
}

function StHostGame({ s, core, netError, onLeave }: { s: HostSession; core: StHostCore; netError: string | null; onLeave: () => void }) {
  const [prefs] = useSkatPrefs();
  useHostUpdates(core, s.room);
  core.tempo = TEMPO_FACTOR[prefs.tempo];
  const t = core.table;
  return (
    <OnlineTable
      t={t}
      me={0}
      watch={hostWatch(s.room)}
      code={s.code}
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
          gone={s.room.players.flatMap((_, i) => (i > 0 && !s.room.isOnline(i) ? [i] : []))}
          isReplaced={(i) => t.standIns.includes(i)}
          joins={hostJoins(s.room)}
          botVote={s.room.botVote}
          onVote={(target, yes) => s.room.botVoteFrom(0, target, yes)}
        />
      </HostNetNote>
    </OnlineTable>
  );
}

/** Mitspieler (am Server-Tisch auch, wer ihn eröffnet hat). */
export function StClientGame({ s, st, onLeave }: { s: ClientSession; st: ClientStatus & { player: number }; onLeave: () => void }) {
  const t = st.skat as StTable;
  const me = st.player;
  const send = (m: ToHost) => s.link.send(m);
  const secret = s.secret || st.secret;
  const gone = t.players.flatMap((_, i) => (i !== me && st.online[i] === false ? [i] : []));
  return (
    <OnlineTable
      t={t}
      me={me}
      watch={clientWatch(s, st, t.players)}
      code={secret ? `${s.code} · geheim` : s.code}
      ready={st.ready}
      waiting={t.players.flatMap((p, i) => (p.computer || i === me || gone.includes(i) || st.ready.includes(i) ? [] : [i]))}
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
