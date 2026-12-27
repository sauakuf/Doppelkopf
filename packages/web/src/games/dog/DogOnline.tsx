/** Dog online: Warteraum und Tisch für Gastgeber und Mitspieler. */
import { DoneButton } from '../../components/StartPage';
import { type ReactNode, useEffect, useState } from 'react';
import { OnlineChip } from '../../components/Crest';
import { AwayBar, ClientNetNote, HostNetNote, clientJoins, hostJoins } from '../../components/AwayBar';
import { Dialog } from '../../components/Dialog';
import { Select } from '../../components/Field';
import { RoomCode } from '../../components/Lobby';
import { Du, LeaveLobby, LobbyOnly, StartButton, useHouseSetup, useLobbyTitle } from '../../components/LobbyMode';
import type { OnlineSession } from '../../components/Online';
import { ReloadCards, reloadAsHost } from '../../components/ReloadCards';
import { MoveTimeField, MoveTimeNote, TipsCheck } from '../../components/TableExtras';
import { type WatchProps, WatchAllowed, WatchersNote, clientWatch, hostWatch } from '../../components/Watchers';
import { useWatchLog } from '../../erfolge-log';
import { useLobbySound } from '../../hooks';
import type { ToHost, WatchInfo } from '../../net/protocol';
import type { ClientStatus } from '../../net/useClientGame';
import { useHostRoom, useHostUpdates } from '../../net/useHostRoom';
import { GameSettingsDialog } from '../GameSettingsDialog';
import { usePartyStats } from '../PartyStats';
import { TEMPO_FACTOR, useSkatPrefs } from '../skat/skat-prefs';
import { type TableExtras, extrasFrom, extrasMessage } from '../table-extras';
import { Frame } from './DogApp';
import { DogBoard } from './DogBoard';
import { DogRules } from './DogRules';
import { SetupFields } from './DogSetup';
import { DogStats, dogParty } from './DogStats';
import type { Action } from './engine';
import { BOT_MATE, DogHostCore, type OnlineDog, type OnlineSetup, mateOf, newOnlineDog, onlineSetup, participants, seatOf } from './online';
import { houseRules, loadSetup, sanitizeSetup, saveSetup } from './table';
import './dog.css';

type HostSession = Extract<OnlineSession, { kind: 'host' }>;
type ClientSession = Extract<OnlineSession, { kind: 'client' }>;

/** Warteraum für den, der den Tisch eröffnet hat. */
function Lobby({ title, s, names, watch, onWatch, note, error, onLeave, onStart }: { title: string; s: OnlineSession; names: string[]; watch: WatchInfo; onWatch: (on: boolean) => void; note?: ReactNode; error?: string | null; onLeave: () => void; onStart: (o: OnlineSetup & TableExtras) => void }) {
  const [o, setO] = useState(useHouseSetup<OnlineSetup & TableExtras>(() => ({ ...loadSetup(), mate: 1 }), (h) => ({ ...onlineSetup(h), ...extrasFrom(h) })));
  const seats = Math.max(o.seats, names.length);
  const mate = mateOf(o.mate, names.length, seats);
  return (
    <div className="app skat-app">
      <Dialog title={useLobbyTitle(title)}>
        <RoomCode s={s} game="Dog">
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
        <SetupFields
          o={o}
          onChange={(next) => setO({ ...o, ...next })}
          humans={names.length}
          mate={
            names.length > 1 && (
              <label className="field">
                {`Partner von ${names[0]}`}
                <Select
                  value={mate < names.length ? mate : BOT_MATE}
                  options={[...names.slice(1).map((n, i) => [i + 1, n] as const), ...(seats > names.length ? [[BOT_MATE, 'ein Computer'] as const] : [])]}
                  onChange={(next) => setO({ ...o, mate: next })}
                />
              </label>
            )
          }
        />
        <MoveTimeField value={o.moveTime ?? 0} onChange={(moveTime) => setO({ ...o, moveTime })} />
        <TipsCheck checked={!!o.tips} onChange={(tips) => setO({ ...o, tips })} />
        <WatchAllowed info={watch} onChange={onWatch} />
        {error && <p className="small share-error">{error}</p>}
        <div className="row end sticky-foot">
          <LeaveLobby onLeave={onLeave} />
          <StartButton
            disabled={names.length < 2}
            onClick={() => {
              saveSetup(sanitizeSetup(o));
              onStart({ ...o, seats });
            }}
          />
        </div>
        {names.length < 2 && (
          <LobbyOnly>
            <p className="small">Sobald jemand beigetreten ist, kannst du starten.</p>
          </LobbyOnly>
        )}
      </Dialog>
    </div>
  );
}

/** Server-Tisch: Wer eröffnet hat, wartet hier und startet. Der Server mischt und rechnet. */
export function DogSecretLobby({ s, names, watch, onLeave }: { s: ClientSession; names: string[]; watch: WatchInfo; onLeave: () => void }) {
  return (
    <Lobby
      title="Dein Dog-Tisch ist offen (geheim)"
      s={s}
      names={names}
      watch={watch}
      onWatch={(on) => s.link.send({ t: 'watching', on })}
      note={<p className="small">Der Server mischt und rechnet. Niemand, auch du nicht, kann fremde Karten auslesen.</p>}
      onLeave={onLeave}
      onStart={(o) => s.link.send({ t: 'start', seats: o.seats, rounds: 1, level: o.level, rules: { ...houseRules(o), mate: o.mate }, ...extrasMessage(o) })}
    />
  );
}

/** Gastgeber: Warteraum, dann der Tisch. */
export function DogOnlineHost({ s, onLeave }: { s: HostSession; onLeave: () => void }) {
  const { names, netError, leave } = useHostRoom(s, onLeave);
  const [core, setCore] = useState<DogHostCore | null>(null);
  useLobbySound(names, 'dog', !core);
  useEffect(() => () => core?.stop(), [core]);
  if (core) return <HostGame s={s} core={core} netError={netError} onLeave={leave} />;
  return <Lobby title="Dein Dog-Tisch ist offen" s={s} names={names} watch={s.room.watchInfo()} onWatch={(on) => s.room.setWatchAllowed(on)} error={netError} onLeave={leave} onStart={(o) => setCore(new DogHostCore(s.room, newOnlineDog(s.room.names(), o)))} />;
}

/** Der Tisch aus Sicht von Teilnehmer `me` (-1: Zuschauer); `waiting`: auf wen die nächste Partie noch wartet. */
function OnlineTable({ t, me, watch, chip, ready, waiting, act, onNext, leaveLabel, onLeave, onReload, host = false, children }: { host?: boolean; t: OnlineDog; me: number; watch: WatchProps; chip: string; ready: number[]; waiting: number[]; act: (a: Action) => void; onNext: () => void; leaveLabel: string; onLeave: () => void; onReload: () => Promise<boolean>; children: ReactNode }) {
  const [dialog, setDialog] = useState<null | 'rules' | 'settings' | 'stats'>(null);
  const over = t.phase === 'finished';
  const people = participants(t);
  useWatchLog(over ? t.no : t.no - 1, me < 0);
  usePartyStats('dog', me >= 0 ? dogParty(t, seatOf(t, me)) : null, true);
  const waits = ready.includes(me) && waiting.length > 0;
  return (
    <Frame
      notes={
        <>
          <MoveTimeNote table={t} players={people} />
          <WatchersNote info={watch.info} players={people} me={me} />
        </>
      }
      tools={
        <>
          <OnlineChip>{chip}</OnlineChip>
          <ReloadCards onReload={onReload} />
        </>
      }
      menu={{
        top: watch.menu,
        onStats: () => setDialog('stats'),
        onSettings: () => setDialog('settings'),
        help: <button onClick={() => setDialog('rules')}>Regeln lernen</button>,
        end: <button onClick={onLeave}>{leaveLabel}</button>,
      }}
    >
      <DogBoard
        s={t}
        me={seatOf(t, me)}
        look={typeof watch.look === 'number' ? seatOf(t, watch.look) : watch.look}
        lookPicker={watch.lookPicker}
        no={t.no}
        tips={!!t.tips}
        paused={dialog !== null}
        act={act}
        end={
          <>
            {me >= 0 && (
              <button className="primary" disabled={waits} onClick={onNext}>
                {waits ? `Warte auf ${waiting.map((p) => people[p]!.name).join(', ')}` : 'Nächste Partie'}
              </button>
            )}
            <DoneButton />
          </>
        }
      />
      {children}
      {dialog === 'settings' && <GameSettingsDialog game="dog" online={host ? 'host' : 'guest'} onClose={() => setDialog(null)} />}
      {dialog === 'stats' && <DogStats onClose={() => setDialog(null)} />}
      {dialog === 'rules' && <DogRules teams={t.teams} rules={t.rules} onClose={() => setDialog(null)} />}
    </Frame>
  );
}

function HostGame({ s, core, netError, onLeave }: { s: HostSession; core: DogHostCore; netError: string | null; onLeave: () => void }) {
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
      onNext={() => core.markReady(0, t.no)}
      leaveLabel="Online-Tisch schließen"
      onLeave={onLeave}
      onReload={() => reloadAsHost(s)}
      host
    >
      <HostNetNote error={netError}>
        <AwayBar
          names={participants(t).map((p) => p.name)}
          me={0}
          gone={s.room.players.flatMap((_, i) => (s.room.isOnline(i) ? [] : [i]))}
          isReplaced={(i) => t.standIns.includes(i)}
          joins={hostJoins(s.room)}
          botVote={s.room.botVote}
          onVote={(target, yes) => s.room.botVoteFrom(0, target, yes)}
        />
      </HostNetNote>
    </OnlineTable>
  );
}

/** Mitspieler am Dog-Tisch (am Server-Tisch auch, wer ihn eröffnet hat). */
export function DogClientGame({ s, st, onLeave }: { s: ClientSession; st: ClientStatus & { player: number }; onLeave: () => void }) {
  const t = st.skat as unknown as OnlineDog;
  const me = st.player;
  const send = (x: ToHost) => s.link.send(x);
  const secret = s.secret || st.secret;
  const people = participants(t);
  const all = people.map((_, i) => i);
  return (
    <OnlineTable
      t={t}
      me={me}
      watch={clientWatch(s, st, people)}
      chip={secret ? `${s.code} · geheim` : s.code}
      ready={st.ready}
      waiting={all.filter((i) => i !== me && !people[i]!.computer && st.online[i] !== false && !st.ready.includes(i))}
      act={(action) => send({ t: 'act', action: action as never })}
      onNext={() => send({ t: 'ready', game: t.no })}
      leaveLabel={me < 0 ? 'Zuschauen beenden' : 'Online-Tisch verlassen'}
      onLeave={onLeave}
      onReload={() => s.link.refresh()}
    >
      <ClientNetNote reconnecting={!!st.reconnecting} hostGone={!secret && st.online.length > 0 && !st.online[0]}>
        <AwayBar
          names={people.map((p) => p.name)}
          me={me}
          readOnly={me < 0}
          gone={all.filter((i) => i !== me && st.online[i] === false)}
          isReplaced={(i) => t.standIns.includes(i)}
          joins={clientJoins(s, st)}
          botVote={st.botVote}
          onVote={(target, yes) => send({ t: 'botvote', target, yes })}
        />
      </ClientNetNote>
    </OnlineTable>
  );
}
