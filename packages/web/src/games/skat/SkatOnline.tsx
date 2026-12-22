/** Skat online: Warteraum und Tisch für Gastgeber und Mitspieler. */
import { type ReactNode, useEffect, useState } from 'react';
import { type GameAction, type SkatBotLevel, formatOf, tablePlaces } from '@doppelkopf/skat-engine';
import { Dialog } from '../../components/Dialog';
import { Check } from '../../components/Field';
import { GearMenu } from '../../components/HeaderTools';
import { AwayBar, ClientNetNote, HostNetNote } from '../../components/AwayBar';
import { ReloadCards, reloadAsHost } from '../../components/ReloadCards';
import { RoomCode } from '../../components/Lobby';
import type { OnlineSession } from '../../components/Online';
import type { ClientStatus } from '../../net/useClientGame';
import type { ToHost } from '../../net/protocol';
import { useHostRoom, useHostUpdates } from '../../net/useHostRoom';
import { useLobbySound } from '../../hooks';
import { SKAT_DECKS } from './cards';
import { ReizHilfe } from './ReizHilfe';
import { ScoreSheet } from './ScoreSheet';
import { SkatBoard } from './SkatScreen';
import { RoundsField, SkatLevelSelect, SkatRulesEditor, VariantChoice, loadSetup } from './SkatSetup';
import { TEMPO_FACTOR, useSkatPrefs } from './skat-prefs';
import { type OnlineSkatTable, SkatHostCore, maxHumans, newOnlineSkatTable } from './skat-online';
import { listId, recordSkatList } from './skat-stats';
import { SkatStats } from './SkatStats';

/** Beendete Online-Liste in die eigene Statistik übernehmen (einmal je Liste). */
function useRecordList(t: OnlineSkatTable, me: number, code: string) {
  useEffect(() => {
    if (t.session.finished) recordSkatList(t.session, me, t.levels, true, `online:${code}:${listId(t.session)}`);
  }, [t.session.finished]);
}

/** Kopfzeile und Zahnrad-Menü wie am lokalen Skat-Tisch, dazu der Spielcode. */
export function SkatOnlineFrame({ title = 'Skat', code, onSheet, onHelp, onRules, leaveLabel, onLeave, onReload, children }: { title?: 'Skat' | 'Bauernskat' | 'Mau-Mau'; code: string; onSheet?: () => void; onHelp?: () => void; onRules?: () => void; leaveLabel: string; onLeave: () => void; onReload: () => Promise<boolean>; children: ReactNode }) {
  const [prefs, updatePrefs] = useSkatPrefs();
  const [stats, setStats] = useState(false);
  return (
    <div className="app skat-app">
      <header className="bar">
        <h1>{title}</h1>
        <div className="info" />
        <div className="tools">
          <span className="online-chip">Online · {code}</span>
          <ReloadCards onReload={onReload} />
          {onSheet && <button onClick={onSheet}>Spielliste</button>}
          <GearMenu>
            <div className="gear-row" role="group" aria-label="Blatt">
              <span className="small">Blatt:</span>
              {SKAT_DECKS.map((d) => (
                <button key={d.id} aria-pressed={prefs.deck === d.id} onClick={() => updatePrefs({ deck: d.id })}>
                  {d.name}
                </button>
              ))}
            </div>
            {title === 'Skat' && (
              <>
                <Check checked={prefs.bidInput} onChange={(bidInput) => updatePrefs({ bidInput })}>Beim Reizen Zahl eintippen</Check>
                <Check checked={prefs.bidAdvice} hint="nur wenn der Tisch Tipps erlaubt; nicht zu fünft" onChange={(bidAdvice) => updatePrefs({ bidAdvice })}>
                  Reizempfehlung zeigen
                </Check>
                {onHelp && <button onClick={onHelp}>Reizhilfe</button>}
                <button onClick={() => setStats(true)}>Statistik</button>
              </>
            )}
            {onRules && <button onClick={onRules}>Regeln lernen</button>}
            <button onClick={onLeave}>{leaveLabel}</button>
          </GearMenu>
        </div>
      </header>
      {children}
      {stats && <SkatStats onClose={() => setStats(false)} />}
    </div>
  );
}

/** Runden, Computer und Regeln im Warteraum (Gastgeber am eigenen Gerät und Server-Tisch). */
function LobbySettings({ names, setup, setSetup, level, setLevel, tips, setTips }: { names: string[]; setup: ReturnType<typeof loadSetup>; setSetup: (o: ReturnType<typeof loadSetup>) => void; level: SkatBotLevel; setLevel: (l: SkatBotLevel) => void; tips: boolean; setTips: (v: boolean) => void }) {
  const variant = setup.variant ?? 'normal';
  const places = tablePlaces(variant);
  const seats = Math.max(places, names.length);
  return (
    <>
      <VariantChoice variant={variant} onChange={(v) => setSetup({ ...setup, variant: v })} />
      <h3 className="sub">Am Tisch</h3>
      <ol className="lobby">
        {names.map((n, i) => (
          <li key={n + i}>
            {n}
            {i === 0 ? ' (du)' : ''}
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
      <RoundsField rounds={setup.rounds} seats={seats} onChange={(rounds) => setSetup({ ...setup, rounds })} />
      {names.length < places && (
        <label className="field">
          Computer
          <SkatLevelSelect level={level} onChange={setLevel} />
        </label>
      )}
      <Check checked={tips} onChange={setTips}>Tipps erlaubt (Knopf „💡 Tipp“ für alle)</Check>
      <h3 className="sub">Regeln</h3>
      <SkatRulesEditor variant={variant} rules={setup.rules} onChange={(rules) => setSetup({ ...setup, rules })} />
    </>
  );
}

/** Server-Tisch: Wer eröffnet hat, wartet hier auf die anderen und startet. Der Server mischt und rechnet. */
export function SkatSecretLobby({ s, names, onLeave }: { s: Extract<OnlineSession, { kind: 'client' }>; names: string[]; onLeave: () => void }) {
  const [setup, setSetup] = useState(loadSetup);
  const [level, setLevel] = useState<SkatBotLevel>('mittel');
  const [tips, setTips] = useState(false);
  return (
    <div className="app skat-app">
      <Dialog title="Dein Skat-Tisch ist offen (geheim)">
        <RoomCode s={s} game="Skat">
          <p className="small">Der Server mischt und rechnet. Niemand, auch du nicht, kann fremde Karten auslesen.</p>
        </RoomCode>
        <LobbySettings names={names} setup={setup} setSetup={setSetup} level={level} setLevel={setLevel} tips={tips} setTips={setTips} />
        <div className="row end sticky-foot">
          <button onClick={onLeave}>Tisch schließen</button>
          <button className="primary" disabled={names.length > maxHumans(setup.variant)} onClick={() => s.link.send({ t: 'start', rounds: setup.rounds, level: level as never, rules: setup.rules, tips: tips ? [0] : [], variant: setup.variant ?? 'normal' })}>
            Spiel starten
          </button>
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
  const [level, setLevel] = useState<SkatBotLevel>('mittel');
  const [tips, setTips] = useState(false);
  useEffect(() => () => core?.stop(), [core]);
  if (core) return <SkatHostGame s={s} core={core} netError={netError} onLeave={leave} />;
  const start = () => setCore(new SkatHostCore(s.room, newOnlineSkatTable(s.room.names(), { rules: setup.rules, rounds: setup.rounds, level, tips, variant: setup.variant ?? 'normal' })));
  return (
    <div className="app skat-app">
      <Dialog title="Dein Skat-Tisch ist offen">
        <RoomCode s={s} game="Skat" />
        <LobbySettings names={names} setup={setup} setSetup={setSetup} level={level} setLevel={setLevel} tips={tips} setTips={setTips} />
        {netError && <p className="small share-error">{netError}</p>}
        <div className="row end sticky-foot">
          <button onClick={leave}>Tisch schließen</button>
          <button className="primary" disabled={names.length < 2 || names.length > maxHumans(setup.variant)} onClick={start}>
            Spiel starten
          </button>
        </div>
        {names.length < 2 && <p className="small">Sobald jemand beigetreten ist, kannst du starten.</p>}
      </Dialog>
    </div>
  );
}

/** Der Tisch aus Sicht von Teilnehmer `me`, gleich für Gastgeber und Mitspieler; `children` ist die Zeile zu den Verbindungen. */
function OnlineTable({ t, me, code, chip = code, ready, waiting, act, onNext, onMore, children, ...frame }: { t: OnlineSkatTable; me: number; code: string; chip?: string; ready: number[]; waiting: number[]; act: (a: GameAction) => void; onNext: () => void; onMore: (rounds: number) => void; leaveLabel: string; onLeave: () => void; onReload: () => Promise<boolean>; children: ReactNode }) {
  const [prefs] = useSkatPrefs();
  const [sheet, setSheet] = useState(false);
  const [help, setHelp] = useState(false);
  useRecordList(t, me, code);
  return (
    <SkatOnlineFrame {...frame} code={chip} onSheet={() => setSheet(true)} onHelp={() => setHelp(true)}>
      <SkatBoard
        table={t}
        me={me}
        act={act}
        onNext={onNext}
        onMore={onMore}
        nextLabel={ready.includes(me) && waiting.length ? `Warte auf ${waiting.map((p) => t.session.players[p]!.name).join(', ')}` : undefined}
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
  return (
    <OnlineTable
      t={t}
      me={0}
      code={s.code}
      ready={core.ready}
      waiting={core.waitingFor().filter((p) => p !== 0)}
      act={(a) => core.act(0, a)}
      onNext={() => core.markReady(0, t.session.games.length)}
      onMore={(rounds) => core.more(0, rounds)}
      leaveLabel="Online-Tisch schließen"
      onLeave={onLeave}
      onReload={() => reloadAsHost(s)}
    >
      <HostNetNote error={netError}>
        <AwayBar
          names={players.map((p) => p.name)}
          me={0}
          gone={players.map((_, i) => i).filter((i) => i > 0 && s.room.players[i] && !s.room.players[i]!.link)}
          isReplaced={(i) => t.standIns.includes(i)}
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
  return (
    <OnlineTable
      t={t}
      me={st.player}
      code={s.code}
      chip={secret ? `${s.code} · geheim` : s.code}
      ready={st.ready}
      waiting={seats.filter((h) => !players[h]!.computer && h !== st.player && st.online[h] !== false && !st.ready.includes(h))}
      act={(action) => send({ t: 'act', action: action as never })}
      onNext={() => send({ t: 'ready', game: t.session.games.length })}
      onMore={(rounds) => send({ t: 'more', rounds })}
      leaveLabel="Online-Tisch verlassen"
      onLeave={onLeave}
      onReload={() => s.link.refresh()}
    >
      <ClientNetNote reconnecting={!!st.reconnecting} hostGone={!secret && st.online.length > 0 && !st.online[0]}>
        <AwayBar
          names={players.map((p) => p.name)}
          me={st.player}
          gone={seats.filter((i) => i !== st.player && st.online[i] === false)}
          isReplaced={(i) => !!t.standIns?.includes(i)}
          botVote={st.botVote}
          onVote={(target, yes) => send({ t: 'botvote', target, yes })}
        />
      </ClientNetNote>
    </OnlineTable>
  );
}
