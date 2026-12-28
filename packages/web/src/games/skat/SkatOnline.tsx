/** Skat online: Warteraum und Tisch für Gastgeber und Mitspieler. */
import { OnlineChip } from '../../components/Crest';
import { AfterGame } from '../../components/AfterGame';
import { skatHand, skatRound } from '../saved/from-table';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type GameAction, type SkatBotLevel, SKAT_BOT_LEVELS, formatOf, tablePlaces } from '@doppelkopf/skat-engine';
import { Du, LeaveLobby, LobbyOnly, NotInTurnier, StartButton, useHouseSetup, useLobbyTitle } from '../../components/LobbyMode';
import { Dialog } from '../../components/Dialog';
import { MoveTimeField, MoveTimeNote, TipsCheck } from '../../components/TableExtras';
import { GearMenu, MuteButton } from '../../components/HeaderTools';
import { AwayBar, ClientNetNote, HostNetNote, clientJoins, hostJoins } from '../../components/AwayBar';
import { ReloadCards, reloadAsHost } from '../../components/ReloadCards';
import { RoomCode } from '../../components/Lobby';
import type { OnlineSession } from '../../components/Online';
import type { ClientStatus } from '../../net/useClientGame';
import { LookPicker, WatchAllowed, WatchAllowedButton, WatchersNote } from '../../components/Watchers';
import type { Look, ToHost, WatchInfo } from '../../net/protocol';
import { useHostRoom, useHostUpdates } from '../../net/useHostRoom';
import { useLobbySound, useNoteFinished } from '../../hooks';
import { type TableExtras, extrasFrom, extrasMessage } from '../table-extras';
import { GameSettingsDialog } from '../GameSettingsDialog';
import { ReizHilfe } from './ReizHilfe';
import { skatCanRematch } from './skat-table';
import { ScoreSheet } from './ScoreSheet';
import { SkatBoard } from './SkatScreen';
import { onlineLevel, rememberOnlineLevel } from '../../online-level';
import { RoundsField, SkatLevelSelect, ROUND_CHOICES, SkatRulesEditor, VariantChoice, loadSetup } from './SkatSetup';
import { TEMPO_FACTOR, useSkatPrefs } from './skat-prefs';
import { type OnlineSkatTable, SkatHostCore, maxHumans, newOnlineSkatTable, sanitizeSkatLevel, sanitizeSkatRules, sanitizeSkatVariant } from './skat-online';
import { logSkatErfolge, useWatchLog } from '../../erfolge-log';
import { listId, recordSkatList } from './skat-stats';
import { SkatStats } from './SkatStats';

/** Erfolge nach jedem Spiel zählen, die beendete Online-Liste in die eigene Statistik übernehmen (einmal je Liste; Zuschauer haben nicht mitgespielt). */
function useRecordList(t: OnlineSkatTable, me: number, code: string) {
  const first = useRef(true);
  useEffect(() => {
    if (me >= 0) logSkatErfolge(t.session, me, t.levels, first.current, true);
    first.current = false;
  }, [t.session.games.length, t.session.finished]);
  useEffect(() => {
    if (t.session.finished && me >= 0) recordSkatList(t.session, me, t.levels, true, `online:${code}:${listId(t.session)}`);
  }, [t.session.finished]);
  useNoteFinished(t.session.finished && me >= 0);
}

const FRAME_GAME = { Skat: 'skat', Bauernskat: 'bauernskat', 'Mau-Mau': 'maumau', Rommé: 'romme' } as const;

/** Kopfzeile und Zahnrad-Menü wie am lokalen Skat-Tisch, dazu der Spielcode. */
export function SkatOnlineFrame({ title = 'Skat', code, notes, menu, onSheet, onHelp, onStats, onRules, leaveLabel, onLeave, onReload, host = false, children }: { title?: keyof typeof FRAME_GAME; /** Gastgeber: Er bestimmt das Tempo der Computer. */ host?: boolean; code: string; /** Hinweise in der Kopfzeile, z. B. wer zuschaut. */ notes?: ReactNode; /** Punkte zum Tisch, oben im Zahnrad-Menü. */ menu?: ReactNode; onSheet?: () => void; onHelp?: () => void; onStats?: () => void; onRules?: () => void; leaveLabel: string; onLeave: () => void; onReload: () => Promise<boolean>; children: ReactNode }) {
  const [prefs] = useSkatPrefs();
  const [settings, setSettings] = useState(false);
  const [stats, setStats] = useState(false);
  return (
    <div className="app skat-app" data-cards={prefs.cardSize}>
      <header className="bar">
        <h1>{title}</h1>
        <div className="info">{notes}</div>
        <div className="tools">
          <OnlineChip>{code}</OnlineChip>
          <ReloadCards onReload={onReload} />
          {onSheet && <button onClick={onSheet}>Spielliste</button>}
          <MuteButton />
          <GearMenu
            top={menu}
            onStats={onStats ?? (title === 'Skat' ? () => setStats(true) : undefined)}
            onSettings={() => setSettings(true)}
            help={
              <>
                {onHelp && <button onClick={onHelp}>Reizhilfe</button>}
                {onRules && <button onClick={onRules}>Regeln lernen</button>}
              </>
            }
            end={<button onClick={onLeave}>{leaveLabel}</button>}
          />
        </div>
      </header>
      {children}
      {stats && <SkatStats onClose={() => setStats(false)} />}
      {settings && <GameSettingsDialog game={FRAME_GAME[title]} online={host ? 'host' : 'guest'} onClose={() => setSettings(false)} />}
    </div>
  );
}

/** Runden, Computer und Regeln im Warteraum (Gastgeber am eigenen Gerät und Server-Tisch). */
function LobbySettings({ names, setup, setSetup, level, setLevel, extras, setExtras }: { names: string[]; setup: ReturnType<typeof loadSetup>; setSetup: (o: ReturnType<typeof loadSetup>) => void; level: SkatBotLevel; setLevel: (l: SkatBotLevel) => void; extras: TableExtras; setExtras: (x: TableExtras) => void }) {
  const variant = setup.variant ?? 'normal';
  const places = tablePlaces(variant);
  const seats = Math.max(places, names.length);
  return (
    <>
      <NotInTurnier>
        <VariantChoice variant={variant} onChange={(v) => setSetup({ ...setup, variant: v })} />
        <h3 className="sub">Am Tisch</h3>
        <ol className="lobby">
          {names.map((n, i) => (
            <li key={n + i}>
              {n}
              <Du i={i} />
            </li>
          ))}
          {Array.from({ length: Math.max(0, places - names.length) }, (_, i) => (
            <li key={'c' + i} className="small">
              frei: Computer
            </li>
          ))}
          {variant === 'normal' && names.length === 3 && <li className="small">frei: noch ein Mensch (zu viert setzt der Geber aus)</li>}
        </ol>
        {names.length > maxHumans(variant) && <p className="small re">Zu dritt spielen höchstens vier Menschen. Wählt „Zu fünft“ oder einer geht.</p>}
      </NotInTurnier>
      <RoundsField rounds={setup.rounds} seats={seats} onChange={(rounds) => setSetup({ ...setup, rounds })} />
      {names.length < places && (
        <label className="field">
          Computer
          <SkatLevelSelect level={level} onChange={setLevel} />
        </label>
      )}
      <MoveTimeField value={extras.moveTime ?? 0} onChange={(moveTime) => setExtras({ ...extras, moveTime })} />
      <TipsCheck checked={!!extras.tips} onChange={(tips) => setExtras({ ...extras, tips })} />
      <h3 className="sub">Regeln</h3>
      <SkatRulesEditor variant={variant} rules={setup.rules} onChange={(rules) => setSetup({ ...setup, rules })} />
    </>
  );
}

/** Server-Tisch: Wer eröffnet hat, wartet hier auf die anderen und startet. Der Server mischt und rechnet. */
export function SkatSecretLobby({ s, names, watch, onLeave }: { s: Extract<OnlineSession, { kind: 'client' }>; names: string[]; watch: WatchInfo; onLeave: () => void }) {
  const [setup, setSetup] = useState(useHouseSetup(loadSetup, (h) => ({ ...loadSetup(), rules: sanitizeSkatRules(h.rules), rounds: ROUND_CHOICES.includes(h.rounds ?? 0) ? h.rounds! : 4, variant: sanitizeSkatVariant(h.variant) })));
  const [level, setLevel] = useState<SkatBotLevel>(useHouseSetup<SkatBotLevel>(() => onlineLevel('skat', SKAT_BOT_LEVELS), (h) => sanitizeSkatLevel(h.level)));
  const [extras, setExtras] = useState(useHouseSetup<TableExtras>(() => ({}), extrasFrom));
  return (
    <div className="app skat-app">
      <Dialog title={useLobbyTitle('Dein Skat-Tisch ist offen (geheim)')}>
        <RoomCode s={s} game="Skat">
          <p className="small">Der Server mischt und rechnet. Niemand, auch du nicht, kann fremde Karten auslesen.</p>
        </RoomCode>
        <LobbySettings names={names} setup={setup} setSetup={setSetup} level={level} setLevel={setLevel} extras={extras} setExtras={setExtras} />
        <WatchAllowed info={watch} onChange={(on) => s.link.send({ t: 'watching', on })} />
        <div className="row end sticky-foot">
          <LeaveLobby onLeave={onLeave} />
          <StartButton disabled={names.length > maxHumans(setup.variant)} onStart={() => rememberOnlineLevel('skat', level)} onClick={() => s.link.send({ t: 'start', rounds: setup.rounds, level: level as never, rules: setup.rules, ...extrasMessage(extras), variant: setup.variant ?? 'normal' })} />
        </div>
      </Dialog>
    </div>
  );
}

/** Gastgeber: Warteraum (Code, wer da ist, Regeln), dann der Tisch. */
export function SkatOnlineHost({ s, onLeave }: { s: Extract<OnlineSession, { kind: 'host' }>; onLeave: () => void }) {
  const { names, netError, leave } = useHostRoom(s, onLeave);
  const [core, setCore] = useState<SkatHostCore | null>(null);
  useLobbySound(names, 'skat', !core);
  const [setup, setSetup] = useState(loadSetup);
  const [level, setLevel] = useState<SkatBotLevel>(() => onlineLevel('skat', SKAT_BOT_LEVELS));
  const [extras, setExtras] = useState<TableExtras>({});
  useEffect(() => () => core?.stop(), [core]);
  if (core) return <SkatHostGame s={s} core={core} netError={netError} onLeave={leave} />;
  const start = () => setCore(new SkatHostCore(s.room, newOnlineSkatTable(s.room.names(), { rules: setup.rules, rounds: setup.rounds, level, ...extras, variant: setup.variant ?? 'normal' })));
  return (
    <div className="app skat-app">
      <Dialog title="Dein Skat-Tisch ist offen">
        <RoomCode s={s} game="Skat" />
        <LobbySettings names={names} setup={setup} setSetup={setSetup} level={level} setLevel={setLevel} extras={extras} setExtras={setExtras} />
        <WatchAllowed info={s.room.watchInfo()} onChange={(on) => s.room.setWatchAllowed(on)} />
        {netError && <p className="small share-error">{netError}</p>}
        <div className="row end sticky-foot">
          <LeaveLobby onLeave={leave} />
          <StartButton disabled={names.length < 2 || names.length > maxHumans(setup.variant)} onStart={() => rememberOnlineLevel('skat', level)} onClick={start} />
        </div>
        {names.length < 2 && <LobbyOnly><p className="small">Sobald jemand beigetreten ist, kannst du starten.</p></LobbyOnly>}
      </Dialog>
    </div>
  );
}

/** Der Tisch aus Sicht von Teilnehmer `me` (-1: Zuschauer, dann mit `look`), gleich für Gastgeber und Mitspieler; `children` ist die Zeile zu den Verbindungen. */
function OnlineTable({ t, me, watch, look, onLook, code, chip = code, ready, waiting, act, onNext, onRematch, onMore, children, ...frame }: { t: OnlineSkatTable; me: number; watch: WatchInfo; look?: Look; onLook?: (l: Look) => void; menu?: ReactNode; code: string; chip?: string; ready: number[]; waiting: number[]; act: (a: GameAction) => void; onNext: () => void; onRematch: (on: boolean) => void; onMore: (rounds: number) => void; leaveLabel: string; onLeave: () => void; onReload: () => Promise<boolean>; host?: boolean; children: ReactNode }) {
  const [prefs] = useSkatPrefs();
  const [sheet, setSheet] = useState(false);
  const [help, setHelp] = useState(false);
  useRecordList(t, me, code);
  useWatchLog(t.session.games.length, me < 0);
  const players = t.session.players;
  return (
    <SkatOnlineFrame {...frame} notes={<><MoveTimeNote table={t} players={players} /><WatchersNote info={watch} players={players} me={me} /></>} code={chip} onSheet={() => setSheet(true)} onHelp={() => setHelp(true)}>
      <SkatBoard
        table={t}
        me={me}
        look={look}
        lookPicker={look !== undefined && onLook && <LookPicker players={players} out={players.flatMap((_, i) => (t.next.seatPlayers.includes(i) ? [] : [i]))} look={look} onLook={onLook} />}
        act={act}
        onNext={onNext}
        after={<AfterGame hand={skatHand(t, me, prefs.deck)} round={skatRound(t)} me={me} name={(p) => players[p]!.name} wishes={t.rematch} onRematch={skatCanRematch(t) && t.next.seatPlayers.includes(me) ? onRematch : undefined} />}
        onMore={onMore}
        nextLabel={ready.includes(me) && waiting.length ? `Warte auf ${waiting.map((p) => players[p]!.name).join(', ')}` : undefined}
        deck={prefs.deck}
        onSheet={() => setSheet(true)}
        onHelp={() => setHelp(true)}
        tips={!!t.tips}
      />
      {children}
      {help && <ReizHilfe format={formatOf(t.game)} deck={prefs.deck} onClose={() => setHelp(false)} />}
      {sheet && <ScoreSheet session={t.session} deck={prefs.deck} onClose={() => setSheet(false)} />}
    </SkatOnlineFrame>
  );
}

function SkatHostGame({ s, core, netError, onLeave }: { s: Extract<OnlineSession, { kind: 'host' }>; core: SkatHostCore; netError: string | null; onLeave: () => void }) {
  const [prefs] = useSkatPrefs();
  useHostUpdates(core, s.room);
  core.tempo = TEMPO_FACTOR[prefs.tempo];
  const t = core.table;
  const players = t.session.players;
  const watch = s.room.watchInfo();
  return (
    <OnlineTable
      t={t}
      me={0}
      watch={watch}
      menu={<WatchAllowedButton info={watch} onChange={(on) => s.room.setWatchAllowed(on)} />}
      code={s.code}
      ready={core.ready}
      waiting={core.waitingFor().filter((p) => p !== 0)}
      act={(a) => core.act(0, a)}
      onNext={() => core.markReady(0, t.session.games.length)}
      onRematch={(on) => core.wishRematch(0, t.session.games.length, on)}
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

/** Mitspieler am Skat-Tisch (Warteraum zeigt die allgemeine Online-Ansicht). */
export function SkatClientGame({ s, st, onLeave }: { s: Extract<OnlineSession, { kind: 'client' }>; st: ClientStatus & { player: number }; onLeave: () => void }) {
  const t = st.skat as OnlineSkatTable;
  const players = t.session.players;
  const seats = players.map((_, i) => i);
  const send = (m: ToHost) => s.link.send(m);
  const secret = s.secret || st.secret;
  // Nur Zuschauer: kein Platz am Tisch, keine Stimme.
  const spectator = st.player < 0;
  return (
    <OnlineTable
      t={t}
      me={st.player}
      watch={st.watch}
      look={spectator ? (st.look ?? 'all') : undefined}
      onLook={(look) => {
        if (s.watch) s.watch.look = look;
        send({ t: 'look', look });
      }}
      menu={secret && st.player === 0 && <WatchAllowedButton info={st.watch} onChange={(on) => send({ t: 'watching', on })} />}
      code={s.code}
      chip={secret ? `${s.code} · geheim` : s.code}
      ready={st.ready}
      waiting={seats.filter((h) => !players[h]!.computer && h !== st.player && st.online[h] !== false && !st.ready.includes(h))}
      act={(action) => send({ t: 'act', action: action as never })}
      onNext={() => send({ t: 'ready', game: t.session.games.length })}
      onRematch={(on) => send({ t: 'rematch', game: t.session.games.length, on })}
      onMore={(rounds) => send({ t: 'more', rounds })}
      leaveLabel={spectator ? 'Zuschauen beenden' : 'Online-Tisch verlassen'}
      onLeave={onLeave}
      onReload={() => s.link.refresh()}
    >
      <ClientNetNote reconnecting={!!st.reconnecting} hostGone={!secret && st.online.length > 0 && !st.online[0]}>
        <AwayBar
          names={players.map((p) => p.name)}
          me={st.player}
          gone={seats.filter((i) => i !== st.player && st.online[i] === false)}
          isReplaced={(i) => !!t.standIns?.includes(i)}
          readOnly={spectator}
          joins={clientJoins(s, st)}
          botVote={st.botVote}
          onVote={(target, yes) => send({ t: 'botvote', target, yes })}
        />
      </ClientNetNote>
    </OnlineTable>
  );
}
