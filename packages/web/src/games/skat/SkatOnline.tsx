/** Skat online: Warteraum und Tisch für Gastgeber und Mitspieler. */
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { type GameAction, SKAT_BOT_LEVELS, type SkatBotLevel, formatOf, tablePlaces } from '@doppelkopf/skat-engine';
import { Dialog } from '../../components/Dialog';
import { GearMenu } from '../../components/GameScreen';
import { AwayBar, ClientNetNote } from '../../components/AwayBar';
import { ReloadCards, reloadAsHost } from '../../components/ReloadCards';
import { RoomCode } from '../../components/Lobby';
import type { OnlineSession } from '../../components/Online';
import type { NetConfig } from '../../net/transport';
import type { ClientStatus } from '../../net/useClientGame';
import type { ToHost } from '../../net/protocol';
import { setErrorContext } from '../../error-report';
import { useLobbySound } from '../../hooks';
import { SKAT_DECKS } from './cards';
import { ReizHilfe } from './ReizHilfe';
import { ScoreSheet } from './ScoreSheet';
import { SkatBoard } from './SkatScreen';
import { SKAT_LEVEL_LABEL, SKAT_VARIANTS, SkatRulesEditor, loadSetup } from './SkatSetup';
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

export function skatInviteText(code: string, cfg: NetConfig, game: 'Skat' | 'Bauernskat' = 'Skat') {
  return cfg.way === 'server'
    ? `Komm an meinen ${game}-Tisch! Zahnrad → „Online spielen“ → „Über eigenen Server“ mit der Adresse ${cfg.serverUrl.trim()} → Code ${code}`
    : `Komm an meinen ${game}-Tisch! Zahnrad → „Online spielen“ → Code ${code}`;
}

/** Kopfzeile und Zahnrad-Menü wie am lokalen Skat-Tisch, dazu der Spielcode. */
export function SkatOnlineFrame({ title = 'Skat', code, onSheet, onHelp, leaveLabel, onLeave, onReload, children }: { title?: 'Skat' | 'Bauernskat'; code: string; onSheet?: () => void; onHelp?: () => void; leaveLabel: string; onLeave: () => void; onReload: () => Promise<boolean>; children: ReactNode }) {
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
                <label className="check">
                  <input type="checkbox" checked={prefs.bidInput} onChange={(e) => updatePrefs({ bidInput: e.target.checked })} />
                  <span>Beim Reizen Zahl eintippen</span>
                </label>
                <label className="check">
                  <input type="checkbox" checked={prefs.bidAdvice} onChange={(e) => updatePrefs({ bidAdvice: e.target.checked })} />
                  <span>
                    Reizempfehlung zeigen
                    <span className="small"> (nur wenn der Tisch Tipps erlaubt; nicht zu fünft)</span>
                  </span>
                </label>
                {onHelp && <button onClick={onHelp}>Reizhilfe</button>}
                <button onClick={() => setStats(true)}>Statistik</button>
              </>
            )}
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
      <div className="choices" role="group" aria-label="Tisch">
        {SKAT_VARIANTS.map((v) => (
          <button key={v.id} type="button" className="choice" aria-pressed={variant === v.id} onClick={() => setSetup({ ...setup, variant: v.id })}>
            <b>{v.name}</b>
            <span className="small">{v.text}</span>
          </button>
        ))}
      </div>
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
      <label className="field">
        Runden
        <select value={setup.rounds} onChange={(e) => setSetup({ ...setup, rounds: Number(e.target.value) })}>
          {[2, 4, 8, 12].map((n) => (
            <option key={n} value={n}>
              {n} ({n * seats} Spiele)
            </option>
          ))}
        </select>
      </label>
      {names.length < places && (
        <label className="field">
          Computer
          <select value={level} onChange={(e) => setLevel(e.target.value as SkatBotLevel)}>
            {SKAT_BOT_LEVELS.map((b) => (
              <option key={b} value={b}>
                {SKAT_LEVEL_LABEL[b]}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="check">
        <input type="checkbox" checked={tips} onChange={(e) => setTips(e.target.checked)} />
        <span>Tipps erlaubt (Knopf „💡 Tipp“ für alle)</span>
      </label>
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
        <RoomCode code={s.code} invite={skatInviteText(s.code, s.cfg)}>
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
  const [names, setNames] = useState<string[]>(s.room.names());
  const [core, setCore] = useState<SkatHostCore | null>(null);
  useLobbySound(names, 'skat', !core);
  const [netError, setNetError] = useState<string | null>(null);
  const [setup, setSetup] = useState(loadSetup);
  const [level, setLevel] = useState<SkatBotLevel>('mittel');
  const [tips, setTips] = useState(false);
  useEffect(() => {
    s.room.setHandlers({ lobby: setNames, act() {}, ready() {}, quit() {}, vote() {}, withdraw() {}, presence() {} });
    s.endpoint.onError((t) => setNetError(t || null));
    s.endpoint.onResume?.(() => s.room.resend());
    setErrorContext(`Skat-Online-Tisch ${s.code}, Gastgeber`);
    return () => setErrorContext('');
  }, [s]);
  useEffect(() => () => core?.stop(), [core]);
  const leave = () => {
    core?.stop();
    s.room.kickAll('Der Gastgeber hat den Tisch geschlossen.');
    s.endpoint.close();
    onLeave();
  };
  if (core) return <SkatHostGame s={s} core={core} netError={netError} onLeave={leave} />;
  const start = () => setCore(new SkatHostCore(s.room, newOnlineSkatTable(s.room.names(), { rules: setup.rules, rounds: setup.rounds, level, tips, variant: setup.variant ?? 'normal' })));
  return (
    <div className="app skat-app">
      <Dialog title="Dein Skat-Tisch ist offen">
        <RoomCode code={s.code} invite={skatInviteText(s.code, s.cfg)} />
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

function SkatHostGame({ s, core, netError, onLeave }: { s: Extract<OnlineSession, { kind: 'host' }>; core: SkatHostCore; netError: string | null; onLeave: () => void }) {
  const [prefs] = useSkatPrefs();
  const [, setTick] = useState(0);
  const [sheet, setSheet] = useState(false);
  const [help, setHelp] = useState(false);
  useEffect(() => core.subscribe(() => setTick((n) => n + 1)), [core]);
  useEffect(() => s.room.onMeta(() => setTick((n) => n + 1)), [s.room]);
  core.tempo = TEMPO_FACTOR[prefs.tempo];
  const t = core.table;
  useRecordList(t, 0, s.code);
  const names = t.session.players.map((p) => p.name);
  const waiting = core.waitingFor().filter((p) => p !== 0);
  const gone = names.map((_, i) => i).filter((i) => i > 0 && s.room.players[i] && !s.room.players[i]!.link);
  return (
    <SkatOnlineFrame code={s.code} onSheet={() => setSheet(true)} onHelp={() => setHelp(true)} leaveLabel="Online-Tisch schließen" onLeave={onLeave} onReload={() => reloadAsHost(s)}>
      <SkatBoard
        table={t}
        me={0}
        act={(a) => core.act(0, a)}
        onNext={() => core.markReady(0, t.session.games.length)}
        onMore={(rounds) => core.more(0, rounds)}
        nextLabel={core.ready.includes(0) && waiting.length ? `Warte auf ${waiting.map((p) => names[p]).join(', ')}` : undefined}
        deck={prefs.deck}
        onSheet={() => setSheet(true)}
        onHelp={() => setHelp(true)}
        tips={!!t.tips}
      />
      {netError ? (
        <div className="net-note" role="status">
          {netError}
        </div>
      ) : (
        <AwayBar
          names={names}
          me={0}
          away={gone.filter((i) => !t.standIns.includes(i))}
          replaced={gone.filter((i) => t.standIns.includes(i))}
          botVote={s.room.botVote}
          onVote={(target, yes) => s.room.botVoteFrom(0, target, yes)}
        />
      )}
      {help && <ReizHilfe format={formatOf(t.game)} deck={prefs.deck} onClose={() => setHelp(false)} />}
      {sheet && <ScoreSheet session={t.session} deck={prefs.deck} onClose={() => setSheet(false)} />}
    </SkatOnlineFrame>
  );
}

/** Mitspieler am Skat-Tisch (Warteraum zeigt die allgemeine Online-Ansicht). */
export function SkatClientGame({ s, st, onLeave }: { s: Extract<OnlineSession, { kind: 'client' }>; st: ClientStatus & { player: number }; onLeave: () => void }) {
  const [prefs] = useSkatPrefs();
  const [sheet, setSheet] = useState(false);
  const [help, setHelp] = useState(false);
  const t = st.skat as OnlineSkatTable;
  const send = (m: ToHost) => s.link.send(m);
  useRecordList(t, st.player, s.code);
  useEffect(() => {
    setErrorContext(`Skat-Online-Tisch ${s.code}, Mitspieler`);
    return () => setErrorContext('');
  }, [s]);
  const names = t.session.players.map((p) => p.name);
  const humans = useMemo(() => t.session.players.flatMap((p, i) => (!p.computer ? [i] : [])), [t]);
  const waiting = humans.filter((h) => h !== st.player && st.online[h] !== false && !st.ready.includes(h));
  const gone = names.map((_, i) => i).filter((i) => i !== st.player && st.online[i] === false);
  const secret = s.secret || st.secret;
  const hostGone = !secret && st.online.length > 0 && !st.online[0];
  return (
    <SkatOnlineFrame code={secret ? `${s.code} · geheim` : s.code} onSheet={() => setSheet(true)} onHelp={() => setHelp(true)} leaveLabel="Online-Tisch verlassen" onLeave={onLeave} onReload={() => s.link.refresh()}>
      <SkatBoard
        table={t}
        me={st.player}
        act={(action: GameAction) => send({ t: 'act', action: action as never })}
        onNext={() => send({ t: 'ready', game: t.session.games.length })}
        onMore={(rounds) => send({ t: 'more', rounds })}
        nextLabel={st.ready.includes(st.player) && waiting.length ? `Warte auf ${waiting.map((p) => names[p]).join(', ')}` : undefined}
        deck={prefs.deck}
        onSheet={() => setSheet(true)}
        onHelp={() => setHelp(true)}
        tips={!!t.tips}
      />
      <ClientNetNote reconnecting={!!st.reconnecting} hostGone={hostGone}>
        <AwayBar
          names={names}
          me={st.player}
          away={gone.filter((i) => !t.standIns?.includes(i))}
          replaced={gone.filter((i) => t.standIns?.includes(i))}
          botVote={st.botVote}
          onVote={(target, yes) => send({ t: 'botvote', target, yes })}
        />
      </ClientNetNote>
      {help && <ReizHilfe format={formatOf(t.game)} deck={prefs.deck} onClose={() => setHelp(false)} />}
      {sheet && <ScoreSheet session={t.session} deck={prefs.deck} onClose={() => setSheet(false)} />}
    </SkatOnlineFrame>
  );
}
