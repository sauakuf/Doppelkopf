/** Laufender Online-Tisch: Gastgeber (spielt auf diesem Gerät) und Mitspieler (aus Online.tsx ausgelagert). */
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { Dialog } from './Dialog';
import { GameScreen } from './GameScreen';
import { DokoLobbySettings, RoomCode, useDokoLobbyChoice } from './Lobby';
import type { Prefs } from '../prefs';
import { useLobbySound } from '../hooks';
import { isStandingIn } from '@doppelkopf/engine';
import { type Table, newOnlineTable } from '../useTable';
import { onlineRules } from '../table-logic';
import { ruleErrors } from '../rules';
import { withOwnTag } from '../own-rules';
import { setErrorContext } from '../error-report';
import { AwayBar, ClientNetNote } from './AwayBar';
import { ReloadCards, reloadAsHost } from './ReloadCards';
import { EmojiButton, EmojiContext, type EmojiMap, addEmoji } from './Emojis';
import { ChatContext, type OnlineChat } from './Chat';
import { LobbyWatchers, LookPicker, WatchAllowed, WatchAllowedButton, WatchersNote } from './Watchers';
import type { ChatMsg, WatchInfo } from '../net/protocol';
import { type NetConfig } from '../net/transport';
import { useHostGame } from '../net/useHostGame';
import { MAX_BOTS, SERVER_BOT_LEVELS } from '../net/host-core';
import { type ClientStatus, useClientConnection, useClientControl } from '../net/useClientGame';
import { ensurePushFor, onPushChange, pushHello } from '../push';
import { type OnlineSession, hidden } from './Online';
import { Loading, lazyNamed } from '../lazy';

const SkatClientGame = lazyNamed(() => import('../games/skat/SkatOnline'), 'SkatClientGame');
const loadBauernOnline = () => import('../games/skat/BauernOnline');
const BauernClientGame = lazyNamed(loadBauernOnline, 'BauernClientGame');
const BauernSecretLobby = lazyNamed(loadBauernOnline, 'BauernSecretLobby');
const SkatSecretLobby = lazyNamed(() => import('../games/skat/SkatOnline'), 'SkatSecretLobby');

export function inviteText(code: string, cfg: NetConfig) {
  return cfg.way === 'server'
    ? `Komm an meinen Doppelkopf-Tisch! Zahnrad → „Online spielen“ → „Über eigenen Server“ mit der Adresse ${cfg.serverUrl.trim()} → Code ${code}`
    : `Komm an meinen Doppelkopf-Tisch! Zahnrad → „Online spielen“ → Code ${code}`;
}

/** Gastgeber: Warteraum, dann das Spiel. */
export function OnlineHost({ s, prefs, paused, menu, onLeave }: { s: Extract<OnlineSession, { kind: 'host' }>; prefs: Prefs; paused: boolean; menu: ReactNode; onLeave: () => void }) {
  const [names, setNames] = useState<string[]>(s.room.names());
  const [table, setTable] = useState<Table | null>(null);
  useLobbySound(names, 'doppelkopf', !table);
  const [choice, setChoice] = useDokoLobbyChoice();
  const [netError, setNetError] = useState<string | null>(null);
  useEffect(() => {
    s.room.setHandlers({ lobby: setNames, act() {}, ready() {}, quit() {}, vote() {}, withdraw() {}, presence() {} });
    s.endpoint.onError((t) => setNetError(t || null));
    // Nach einer kurzen Unterbrechung bekommen alle den letzten Stand noch einmal.
    s.endpoint.onResume?.(() => s.room.resend());
    setErrorContext(`Online-Tisch ${s.code}, Gastgeber`);
    return () => setErrorContext('');
  }, [s]);
  // Benachrichtigungen für den Gastgeber selbst: eingeschaltet? Seite im Hintergrund?
  useEffect(() => {
    const sync = () => s.room.setSelf({ push: undefined, nudge: undefined, ...pushHello(s.cfg.serverUrl), away: hidden() });
    sync();
    void ensurePushFor(s.cfg.serverUrl);
    document.addEventListener('visibilitychange', sync);
    const off = onPushChange(sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      off();
    };
  }, [s]);
  const leave = () => {
    s.room.kickAll('Der Gastgeber hat den Tisch geschlossen.');
    s.endpoint.close();
    onLeave();
  };
  if (table)
    return <HostGame s={s} table={table} prefs={prefs} paused={paused} menu={menu} onLeave={leave} netError={netError} />;
  const start = () => {
    s.room.started = true;
    const { seats, rounds, level, style, winChance, moveTime, rules, tips } = choice;
    setTable(newOnlineTable(s.room.names(), rounds, undefined, { seats, levels: MAX_BOTS.map(() => level), styles: MAX_BOTS.map(() => style), rules: onlineRules(winChance, moveTime, withOwnTag(rules), tips) }));
  };
  return (
    <div className="app">
      <Dialog title="Dein Tisch ist offen">
        <RoomCode code={s.code} invite={inviteText(s.code, s.cfg)} />
        <DokoLobbySettings names={names} choice={choice} onChange={setChoice} />
        <WatchAllowed info={s.room.watchInfo()} onChange={(on) => s.room.setWatchAllowed(on)} />
        {netError && <p className="small share-error">{netError}</p>}
        <div className="row end">
          <button onClick={leave}>Tisch schließen</button>
          <button className="primary" disabled={names.length < 2 || ruleErrors(choice.rules).length > 0} onClick={start}>
            Spiel starten
          </button>
        </div>
        {names.length < 2 && <p className="small">Sobald jemand beigetreten ist, kannst du starten.</p>}
      </Dialog>
    </div>
  );
}

function HostGame({
  s,
  table,
  prefs,
  paused,
  menu,
  onLeave,
  netError,
}: {
  s: Extract<OnlineSession, { kind: 'host' }>;
  table: Table;
  prefs: Prefs;
  paused: boolean;
  menu: ReactNode;
  onLeave: () => void;
  netError: string | null;
}) {
  const ctl = useHostGame(s.room, () => table, { blockMs: prefs.blockSeconds * 1000, paused });
  const [emojis, setEmojis] = useState<EmojiMap>({});
  useEffect(() => s.room.onEmoji((p, e) => setEmojis((m) => addEmoji(m, p, e))), [s.room]);
  const [chatLines, setChatLines] = useState<ChatMsg[]>(() => s.room.chatLines());
  useEffect(() => s.room.onChat((l) => setChatLines((ls) => [...ls, l].slice(-100))), [s.room]);
  const chat = useMemo<OnlineChat>(() => ({ lines: chatLines, me: 0, send: (text) => s.room.chat(0, text) }), [chatLines, s.room]);
  const [, setMeta] = useState(0);
  useEffect(() => s.room.onMeta(() => setMeta((n) => n + 1)), [s.room]);
  const players = ctl.table.session.players;
  const gone = players.map((_p, i) => i).filter((i) => i > 0 && s.room.players[i] && !s.room.players[i]!.link);
  const brb = players.map((_p, i) => i).filter((i) => s.room.players[i]?.brb && s.room.isOnline(i));
  const watch = s.room.watchInfo();
  return (
    <>
      <EmojiContext.Provider value={emojis}>
      <ChatContext.Provider value={chat}>
      <GameScreen
        ctl={ctl}
        statsMode="gastgeber"
        prefs={prefs}
        paused={paused}
        notes={<WatchersNote info={watch} players={players} me={0} />}
        tools={
          <>
            <span className="online-chip">Online · {s.code}</span>
            <ReloadCards onReload={() => reloadAsHost(s)} />
          </>
        }
        seatTools={<EmojiButton onPick={(e) => s.room.emoji(0, e)} />}
        menu={
          <>
            {menu}
            <BrbButton disabled={!!s.room.botVote || brb.includes(0) || ctl.table.session.finished} onClick={() => s.room.brbFrom(0, true)} />
            <WatchAllowedButton info={watch} onChange={(on) => s.room.setWatchAllowed(on)} />
            <button onClick={onLeave}>Online-Tisch schließen</button>
          </>
        }
        onNewRound={onLeave}
      />
      </ChatContext.Provider>
      </EmojiContext.Provider>
      {netError ? (
        <div className="net-note" role="status">
          {netError}
        </div>
      ) : (
        <AwayBar
          names={players.map((p) => p.name)}
          me={0}
          away={gone.filter((i) => !players[i]!.computer)}
          replaced={gone.filter((i) => players[i]!.computer)}
          brb={brb}
          botVote={s.room.botVote}
          onVote={(target, yes) => s.room.botVoteFrom(0, target, yes)}
          onBrb={(on) => s.room.brbFrom(0, on)}
          levelVote={s.room.levelVote}
          onLevelVote={(yes) => s.room.levelVote && s.room.levelVoteFrom(0, s.room.levelVote.target, s.room.levelVote.level, yes)}
        />
      )}
    </>
  );
}

/** Mitspieler: warten, dann das Spiel. */
export function OnlineClient({ s, prefs, paused, menu, onLeave }: { s: Extract<OnlineSession, { kind: 'client' }>; prefs: Prefs; paused: boolean; menu: ReactNode; onLeave: () => void }) {
  const st = useClientConnection(s.link, s.code);
  useLobbySound(st.lobby, st.game ?? 'doppelkopf', !st.table && !st.skat && !st.closed);
  // Benachrichtigungen ein- oder ausgeschaltet, oder Abo für diesen Server neu angemeldet: dem Tisch sagen.
  useEffect(() => {
    const send = () => s.link.send({ t: 'push', ...pushHello(s.cfg.serverUrl) });
    void ensurePushFor(s.cfg.serverUrl);
    return onPushChange(send);
  }, [s]);
  useEffect(() => {
    setErrorContext(`Online-Tisch ${s.code}${s.secret ? ' (Server)' : ''}, Mitspieler`);
    return () => setErrorContext('');
  }, [s]);
  const leave = () => {
    s.link.close();
    onLeave();
  };
  if (st.closed)
    return (
      <div className="app">
        <Dialog title="Online-Spiel beendet">
          <p>{st.closed}</p>
          <div className="row end">
            <button className="primary" onClick={onLeave}>
              Zurück
            </button>
          </div>
        </Dialog>
      </div>
    );
  if (st.game && st.skat && st.player != null) {
    const Game = st.game === 'skat' ? SkatClientGame : BauernClientGame;
    return (
      <Loading fallback={<p className="loading-part">Lädt …</p>}>
        <Game s={s} st={{ ...st, player: st.player }} onLeave={leave} />
      </Loading>
    );
  }
  if (st.table && st.player != null) return <ClientGame s={s} st={{ ...st, table: st.table, player: st.player }} prefs={prefs} paused={paused} menu={menu} onLeave={leave} />;
  if (s.secret && st.player === 0 && st.game) {
    const Lobby = st.game === 'skat' ? SkatSecretLobby : BauernSecretLobby;
    return (
      <Loading fallback={<p className="loading-part">Lädt …</p>}>
        <Lobby s={s} names={st.lobby} onLeave={leave} />
      </Loading>
    );
  }
  if (s.secret && st.player === 0) return <SecretLobby s={s} names={st.lobby} watch={st.watch} onLeave={leave} />;
  return (
    <div className="app">
      <Dialog title={`${st.game === 'skat' ? 'Skat-Tisch' : st.game === 'bauernskat' ? 'Bauernskat-Tisch' : 'Tisch'} ${s.code}`}>
        <p>{st.reconnecting ? 'Verbindung unterbrochen, verbinde neu …' : st.player === -1 ? 'Du bist als Zuschauer verbunden.' : 'Du bist verbunden.'} {s.secret ? 'Wer den Tisch eröffnet hat' : 'Der Gastgeber'} startet das Spiel.</p>
        <h3 className="sub">Am Tisch</h3>
        <ol className="lobby">
          {st.lobby.map((n, i) => (
            <li key={n + i}>
              {n}
              {i === st.player ? ' (du)' : i === 0 ? ' (Gastgeber)' : ''}
            </li>
          ))}
        </ol>
        <LobbyWatchers info={st.watch} />
        <div className="row end">
          <button onClick={leave}>Verlassen</button>
        </div>
      </Dialog>
    </div>
  );
}

function ClientGame({
  s,
  st,
  prefs,
  paused,
  menu,
  onLeave,
}: {
  s: Extract<OnlineSession, { kind: 'client' }>;
  st: ClientStatus & { table: Table; player: number };
  prefs: Prefs;
  paused: boolean;
  menu: ReactNode;
  onLeave: () => void;
}) {
  const ctl = useClientControl(s.link, st);
  // Nur Zuschauer: kein Platz am Tisch, keine Stimme, kein Chat.
  const spectator = st.player < 0;
  // Am Server-Tisch ist auch Teilnehmer 0 nur ein Mitspieler; sonst ist er der Gastgeber.
  const secret = s.secret || st.secret;
  const hostGone = !secret && st.online.length > 0 && !st.online[0];
  const players = st.table.session.players;
  const gone = useMemo(() => players.map((_, i) => i).filter((i) => i !== st.player && (secret || i > 0) && st.online[i] === false), [players, st.online, st.player, secret]);
  // Verbunden und doch vom Computer vertreten: „kurz weg“.
  const brb = players.map((_, i) => i).filter((i) => st.online[i] !== false && isStandingIn(st.table.session, i));
  const chat = useMemo<OnlineChat>(() => ({ lines: st.chat ?? [], me: st.player, ...(spectator ? {} : { send: (text: string) => s.link.send({ t: 'chat', text }) }) }), [st.chat, st.player, s.link]);
  return (
    <>
      <EmojiContext.Provider value={st.emojis ?? {}}>
      <ChatContext.Provider value={chat}>
      <GameScreen
        ctl={ctl}
        statsMode={secret ? 'server' : 'mitspieler'}
        prefs={prefs}
        paused={paused}
        notes={<WatchersNote info={st.watch} players={players} me={st.player} />}
        look={
          spectator ? (
            <LookPicker
              table={st.table}
              look={st.table.look ?? 'all'}
              onLook={(look) => {
                if (s.watch) s.watch.look = look;
                s.link.send({ t: 'look', look });
              }}
            />
          ) : undefined
        }
        tools={
          <>
            <span className="online-chip">Online · {s.code}{s.secret || st.secret ? ' · geheim' : ''}</span>
            <ReloadCards onReload={() => s.link.refresh()} />
          </>
        }
        seatTools={spectator ? undefined : <EmojiButton onPick={(e) => s.link.send({ t: 'emoji', e })} />}
        menu={
          <>
            {menu}
            {!spectator && <BrbButton disabled={!!st.botVote || brb.includes(st.player) || st.table.session.finished} onClick={() => s.link.send({ t: 'brb', on: true })} />}
            {secret && st.player === 0 && <WatchAllowedButton info={st.watch} onChange={(on) => s.link.send({ t: 'watching', on })} />}
            <button onClick={onLeave}>{spectator ? 'Zuschauen beenden' : 'Online-Tisch verlassen'}</button>
          </>
        }
        onNewRound={onLeave}
      />
      </ChatContext.Provider>
      </EmojiContext.Provider>
      <ClientNetNote reconnecting={!!st.reconnecting} hostGone={hostGone}>
        <AwayBar
          names={players.map((p) => p.name)}
          me={st.player}
          away={gone.filter((i) => !players[i]!.computer)}
          replaced={gone.filter((i) => players[i]!.computer)}
          brb={brb}
          readOnly={spectator}
          botVote={st.botVote}
          onVote={(target, yes) => s.link.send({ t: 'botvote', target, yes })}
          onBrb={(on) => s.link.send({ t: 'brb', on })}
          levelVote={st.levelVote}
          onLevelVote={(yes) => st.levelVote && s.link.send({ t: 'levelvote', target: st.levelVote.target, level: st.levelVote.level, yes })}
        />
      </ClientNetNote>
    </>
  );
}

/** Menüpunkt „Kurz weg“: bittet die anderen, dass ein Computer für einen spielt, bis man zurück ist. */
function BrbButton({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  return (
    <button disabled={disabled} onClick={onClick} title="Die anderen müssen zustimmen. Mit „Ich bin zurück“ spielst du jederzeit selbst weiter.">
      Kurz weg: Computer spielt für mich
    </button>
  );
}

/** Server-Tisch: Wer eröffnet hat, wartet hier auf die anderen und startet. */
function SecretLobby({ s, names, watch, onLeave }: { s: Extract<OnlineSession, { kind: 'client' }>; names: string[]; watch: WatchInfo; onLeave: () => void }) {
  const [choice, setChoice] = useDokoLobbyChoice();
  const start = () => {
    const { seats, rounds, level, style, winChance, moveTime, rules, tips } = choice;
    s.link.send({ t: 'start', seats, rounds, level, winChance, moveTime, style, rules: withOwnTag(rules), tips });
  };
  return (
    <div className="app">
      <Dialog title="Dein Tisch ist offen (geheim)">
        <RoomCode code={s.code} invite={inviteText(s.code, s.cfg)}>
          <p className="small">Der Server mischt und rechnet. Kein Mitspieler, auch du nicht, kann fremde Karten auslesen.</p>
        </RoomCode>
        <DokoLobbySettings names={names} choice={choice} onChange={setChoice} levels={SERVER_BOT_LEVELS} />
        <WatchAllowed info={watch} onChange={(on) => s.link.send({ t: 'watching', on })} />
        <div className="row end">
          <button onClick={onLeave}>Tisch schließen</button>
          <button className="primary" disabled={ruleErrors(choice.rules).length > 0} onClick={start}>
            Spiel starten
          </button>
        </div>
      </Dialog>
    </div>
  );
}
