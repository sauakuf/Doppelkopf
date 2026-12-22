/** Bauernskat online: Warteraum und Tisch für Gastgeber und Mitspieler. */
import { type ReactNode, useEffect, useState } from 'react';
import { type BauernSeat, otherBauernSeat } from '@doppelkopf/skat-engine';
import { AwayBar, ClientNetNote } from '../../components/AwayBar';
import { Dialog } from '../../components/Dialog';
import { RoomCode } from '../../components/Lobby';
import type { OnlineSession } from '../../components/Online';
import { PlayOn } from '../../components/PlayOn';
import { reloadAsHost } from '../../components/ReloadCards';
import { setErrorContext } from '../../error-report';
import { useLobbySound } from '../../hooks';
import type { ToHost } from '../../net/protocol';
import type { ClientStatus } from '../../net/useClientGame';
import { BauernBoard, type BauernBoardProps } from './BauernScreen';
import { SkatOnlineFrame, skatInviteText } from './SkatOnline';
import { BauernGamesField, BauernRulesEditor, loadBauernSetup } from './SkatSetup';
import { BAUERN_PLAYERS, BauernHostCore, type OnlineBauernTable, newOnlineBauernTable } from './bauern-online';
import { BAUERN_MORE_GAMES } from './skat-table';
import { TEMPO_FACTOR, useSkatPrefs } from './skat-prefs';

type HostSession = Extract<OnlineSession, { kind: 'host' }>;
type ClientSession = Extract<OnlineSession, { kind: 'client' }>;

/** Warteraum für den, der den Tisch eröffnet hat: Code, wer da ist, Spiele und Regeln. */
function BauernLobby({ title, s, names, note, error, onLeave, onStart }: { title: string; s: OnlineSession; names: string[]; note?: ReactNode; error?: string | null; onLeave: () => void; onStart: (o: { rules: OnlineBauernTable['rules']; games: number }) => void }) {
  const [o, setO] = useState(loadBauernSetup);
  return (
    <div className="app skat-app">
      <Dialog title={title}>
        <RoomCode code={s.code} invite={skatInviteText(s.code, s.cfg, 'Bauernskat')}>
          {note}
        </RoomCode>
        <h3 className="sub">Am Tisch</h3>
        <ol className="lobby">
          {names.map((n, i) => (
            <li key={n + i}>
              {n}
              {i === 0 ? ' (du)' : ''}
            </li>
          ))}
          {names.length < BAUERN_PLAYERS && <li className="small">frei: dein Gegner</li>}
        </ol>
        <BauernGamesField games={o.games} onChange={(games) => setO({ ...o, games })} />
        <h3 className="sub">Regeln</h3>
        <BauernRulesEditor rules={o.rules} onChange={(rules) => setO({ ...o, rules })} />
        {error && <p className="small share-error">{error}</p>}
        <div className="row end sticky-foot">
          <button onClick={onLeave}>Tisch schließen</button>
          <button className="primary" disabled={names.length !== BAUERN_PLAYERS} onClick={() => onStart(o)}>
            Spiel starten
          </button>
        </div>
        {names.length < BAUERN_PLAYERS && <p className="small">Sobald dein Gegner beigetreten ist, kannst du starten.</p>}
      </Dialog>
    </div>
  );
}

/** Server-Tisch: Wer eröffnet hat, wartet hier und startet. Der Server mischt und rechnet. */
export function BauernSecretLobby({ s, names, onLeave }: { s: ClientSession; names: string[]; onLeave: () => void }) {
  return (
    <BauernLobby
      title="Dein Bauernskat-Tisch ist offen (geheim)"
      s={s}
      names={names}
      note={<p className="small">Der Server mischt und rechnet. Niemand, auch du nicht, kann verdeckte Karten auslesen.</p>}
      onLeave={onLeave}
      onStart={(o) => s.link.send({ t: 'start', rounds: o.games, level: 'mittel', rules: o.rules })}
    />
  );
}

/** Gastgeber: Warteraum, dann der Tisch. */
export function BauernOnlineHost({ s, onLeave }: { s: HostSession; onLeave: () => void }) {
  const [names, setNames] = useState<string[]>(s.room.names());
  const [core, setCore] = useState<BauernHostCore | null>(null);
  useLobbySound(names, 'bauernskat', !core);
  const [netError, setNetError] = useState<string | null>(null);
  useEffect(() => {
    s.room.setHandlers({ lobby: setNames, act() {}, ready() {}, quit() {}, vote() {}, withdraw() {}, presence() {} });
    s.endpoint.onError((t) => setNetError(t || null));
    s.endpoint.onResume?.(() => s.room.resend());
    setErrorContext(`Bauernskat-Online-Tisch ${s.code}, Gastgeber`);
    return () => setErrorContext('');
  }, [s]);
  useEffect(() => () => core?.stop(), [core]);
  const leave = () => {
    core?.stop();
    s.room.kickAll('Der Gastgeber hat den Tisch geschlossen.');
    s.endpoint.close();
    onLeave();
  };
  if (core) return <BauernHostGame s={s} core={core} netError={netError} onLeave={leave} />;
  return <BauernLobby title="Dein Bauernskat-Tisch ist offen" s={s} names={names} error={netError} onLeave={leave} onStart={(o) => setCore(new BauernHostCore(s.room, newOnlineBauernTable(s.room.names(), o)))} />;
}

/** Der Tisch aus Sicht von Teilnehmer `me`, gleich für Gastgeber und Mitspieler. */
function OnlineBoard({ t, me, ready, waiting, onMore, ...board }: { t: OnlineBauernTable; me: BauernSeat; ready: number[]; waiting: boolean; onMore: (games: number) => void } & Pick<BauernBoardProps, 'act' | 'onNext' | 'deck'>) {
  const opponent = t.players[otherBauernSeat(me)]!.name;
  return (
    <BauernBoard
      {...board}
      table={t}
      me={me}
      opponent={opponent}
      kontraWait={!!t.kontraWait}
      nextLabel={ready.includes(me) && waiting ? `Warte auf ${opponent}` : undefined}
      end={<PlayOn players={t.players} me={me} more={t.more} games={BAUERN_MORE_GAMES} onMore={onMore} />}
    />
  );
}

function BauernHostGame({ s, core, netError, onLeave }: { s: HostSession; core: BauernHostCore; netError: string | null; onLeave: () => void }) {
  const [prefs] = useSkatPrefs();
  const [, setTick] = useState(0);
  useEffect(() => core.subscribe(() => setTick((n) => n + 1)), [core]);
  useEffect(() => s.room.onMeta(() => setTick((n) => n + 1)), [s.room]);
  core.tempo = TEMPO_FACTOR[prefs.tempo];
  const t = core.table;
  const gone = s.room.isOnline(1) ? [] : [1];
  return (
    <SkatOnlineFrame title="Bauernskat" code={s.code} leaveLabel="Online-Tisch schließen" onLeave={onLeave} onReload={() => reloadAsHost(s)}>
      <OnlineBoard t={t} me={0} ready={core.ready} waiting={core.waitingFor().includes(1)} act={(a) => core.act(0, a)} onNext={() => core.markReady(0, t.history.length)} onMore={(n) => core.more(0, n)} deck={prefs.deck} />
      {netError ? (
        <div className="net-note" role="status">
          {netError}
        </div>
      ) : (
        <AwayBar
          names={t.players.map((p) => p.name)}
          me={0}
          away={gone.filter((i) => !t.standIns.includes(i))}
          replaced={gone.filter((i) => t.standIns.includes(i))}
          botVote={s.room.botVote}
          onVote={(target, yes) => s.room.botVoteFrom(0, target, yes)}
        />
      )}
    </SkatOnlineFrame>
  );
}

/** Mitspieler am Bauernskat-Tisch (am Server-Tisch auch, wer ihn eröffnet hat). */
export function BauernClientGame({ s, st, onLeave }: { s: ClientSession; st: ClientStatus & { player: number }; onLeave: () => void }) {
  const [prefs] = useSkatPrefs();
  const t = st.skat as OnlineBauernTable;
  const me = st.player as BauernSeat;
  const other = otherBauernSeat(me);
  const send = (m: ToHost) => s.link.send(m);
  useEffect(() => {
    setErrorContext(`Bauernskat-Online-Tisch ${s.code}, Mitspieler`);
    return () => setErrorContext('');
  }, [s]);
  const secret = s.secret || st.secret;
  const gone = st.online[other] === false ? [other] : [];
  return (
    <SkatOnlineFrame title="Bauernskat" code={secret ? `${s.code} · geheim` : s.code} leaveLabel="Online-Tisch verlassen" onLeave={onLeave} onReload={() => s.link.refresh()}>
      <OnlineBoard
        t={t}
        me={me}
        ready={st.ready}
        waiting={!t.players[other]!.computer && !gone.length && !st.ready.includes(other)}
        act={(action) => send({ t: 'act', action: action as never })}
        onNext={() => send({ t: 'ready', game: t.history.length })}
        onMore={(rounds) => send({ t: 'more', rounds })}
        deck={prefs.deck}
      />
      <ClientNetNote reconnecting={!!st.reconnecting} hostGone={!secret && gone.includes(0)}>
        <AwayBar
          names={t.players.map((p) => p.name)}
          me={me}
          away={gone.filter((i) => !t.standIns.includes(i))}
          replaced={gone.filter((i) => t.standIns.includes(i))}
          botVote={st.botVote}
          onVote={(target, yes) => send({ t: 'botvote', target, yes })}
        />
      </ClientNetNote>
    </SkatOnlineFrame>
  );
}
