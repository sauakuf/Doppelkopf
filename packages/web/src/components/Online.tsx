import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { type BotLevel, BOT_LEVELS, type BotStyle, BOT_STYLES, type RuleSet } from '@doppelkopf/engine';
import { Dialog } from './Dialog';
import { loadAccount } from '../account';
import { GameScreen } from './GameScreen';
import { LEVEL_LABEL, LevelHelp, STYLE_LABEL } from './Setup';
import type { Prefs } from '../prefs';
import { type Table, newOnlineTable } from '../useTable';
import { onlineRules } from '../table-logic';
import { PRESETS, ruleErrors } from '../rules';
import { RulesEditor } from './RulesEditor';
import { withOwnTag } from '../own-rules';
import { HostRoom } from '../net/room';
import { type LiveLink, reconnecting } from '../net/reconnect';
import { setErrorContext } from '../error-report';
import { AwayBar } from './AwayBar';
import { EmojiButton, EmojiContext, type EmojiMap, addEmoji } from './Emojis';
import { type HostEndpoint, type NetConfig, type Way, joinHost, openHost } from '../net/transport';
import { newRoomCode, normalizeCode } from '../net/protocol';
import { useHostGame } from '../net/useHostGame';
import { type ClientStatus, useClientConnection, useClientControl } from '../net/useClientGame';
import { ensurePushFor, onPushChange, pushHello, sendPush, showLocalNotice } from '../push';

const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

const KEY = 'doppelkopf.online.v1';
interface OnlineChoice {
  name: string;
  way: Way;
  serverUrl: string;
  token: string;
  /** Über den Server: der Server spielt, niemand (auch nicht der Gastgeber) kann fremde Karten sehen. */
  secret: boolean;
}
export function loadOnline(): OnlineChoice {
  let r: Partial<OnlineChoice> = {};
  try {
    r = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<OnlineChoice>;
  } catch {
    r = {};
  }
  return {
    name: typeof r.name === 'string' ? r.name : '',
    way: r.way === 'server' ? 'server' : 'p2p',
    serverUrl: typeof r.serverUrl === 'string' ? r.serverUrl : '',
    token: tabToken(),
    secret: r.secret === true,
  };
}
/**
 * Erkennungszeichen für den Tisch, je Browser-Tab: So kommen mehrere Tabs am selben Rechner als
 * verschiedene Spieler an einen Tisch, und ein neu geladener Tab bekommt seinen Platz zurück.
 */
function tabToken(): string {
  const k = 'doppelkopf.online.tab';
  try {
    const t = sessionStorage.getItem(k);
    if (t) return t;
    const n = Math.random().toString(36).slice(2) + Date.now().toString(36);
    sessionStorage.setItem(k, n);
    return n;
  } catch {
    return Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
}
function saveOnline(c: OnlineChoice) {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    // egal
  }
}

/** Testhilfe: eigener PeerJS-Vermittler über ?peer=host:port */
function testPeerServer(): NetConfig['peerServer'] {
  const m = /[?&]peer=([^&#]+)/.exec(location.search);
  if (!m) return undefined;
  const [host, port] = decodeURIComponent(m[1]!).split(':');
  return { host: host!, port: Number(port || 9000), path: '/', secure: false };
}

export type OnlineSession =
  | { kind: 'host'; room: HostRoom; endpoint: HostEndpoint; code: string; cfg: NetConfig }
  | { kind: 'client'; link: LiveLink; code: string; cfg: NetConfig; secret?: boolean };

/** Einstieg: Name, Weg, Tisch eröffnen oder mit Code beitreten. */
export function OnlineStart({ onClose, onReady, initialCode }: { onClose: () => void; onReady: (s: OnlineSession) => void; initialCode?: string }) {
  const [c, setC] = useState(loadOnline);
  const [code, setCode] = useState(initialCode ?? '');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const update = (x: Partial<OnlineChoice>) => {
    const n = { ...c, ...x };
    setC(n);
    saveOnline(n);
  };
  // Kommt die App von unserem eigenen Server, ist der gleich als Adresse eingetragen.
  useEffect(() => {
    if (c.serverUrl || !/^https?:$/.test(location.protocol)) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 3000);
    fetch(new URL('./server-info', location.href), { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { doppelkopf?: number } | null) => {
        if (j?.doppelkopf) update({ serverUrl: new URL('.', location.href).origin, way: 'server' });
      })
      .catch(() => {})
      .finally(() => clearTimeout(t));
    return () => ctrl.abort();
  }, []);
  const embedded = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();
  // Spielerkonto für diesen Server: nur über den eigenen Server, und dort wertet es nur der Server-Tisch.
  const account = c.way === 'server' ? loadAccount(c.serverUrl) : null;
  const cfg: NetConfig = { way: c.way, serverUrl: c.serverUrl, peerServer: testPeerServer(), ...(account ? { account: account.secret } : {}) };
  const name = c.name.trim();

  const host = async () => {
    setError(null);
    setBusy('Tisch wird eröffnet …');
    for (let attempt = 0; attempt < 3; attempt++) {
      const roomCode = newRoomCode();
      try {
        if (c.way === 'server' && c.secret) {
          const first = await joinHost(cfg, roomCode, true);
          const link = reconnecting(first, () => joinHost(cfg, roomCode), () => ({ t: 'hello', name, token: c.token, ...pushHello(cfg.serverUrl), away: hidden() }));
          onReady({ kind: 'client', link, code: roomCode, cfg, secret: true });
          return;
        }
        const endpoint = await openHost(cfg, roomCode);
        const room = new HostRoom(name, { lobby() {}, act() {}, ready() {}, quit() {}, vote() {}, withdraw() {}, presence() {} }, {
          notify: { push: (id, kind) => sendPush(cfg.serverUrl, id, kind, roomCode), self: (kind) => void showLocalNotice(kind, roomCode) },
        });
        endpoint.onLink((l) => room.attach(l));
        onReady({ kind: 'host', room, endpoint, code: roomCode, cfg });
        return;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (!msg.includes('vergeben') || attempt === 2) {
          setError(msg);
          break;
        }
      }
    }
    setBusy(null);
  };
  const join = async () => {
    setError(null);
    setBusy('Verbinde …');
    try {
      const roomCode = normalizeCode(code);
      const first = await joinHost(cfg, roomCode);
      const link = reconnecting(first, () => joinHost(cfg, roomCode), () => ({ t: 'hello', name, token: c.token, ...pushHello(cfg.serverUrl), away: hidden() }));
      onReady({ kind: 'client', link, code: roomCode, cfg });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  };
  const serverMissing = c.way === 'server' && !c.serverUrl.trim();
  return (
    <Dialog title="Online spielen" onClose={busy ? undefined : onClose}>
      {embedded && (
        <p className="small share-error">
          In der Vorschau auf claude.ai sind Verbindungen nach außen gesperrt. Online-Spielen klappt in der App oder unter der eigenen Webadresse.
        </p>
      )}
      <label className="field">
        Dein Name
        <input value={c.name} maxLength={20} onChange={(e) => update({ name: e.target.value })} placeholder="z. B. Till" />
      </label>
      {account ? (
        <p className="small">
          Spielerkonto <b>{account.name}</b>: Runden am Server-Tisch („Server spielt“) zählen für deine Rangliste.
        </p>
      ) : (
        c.way === 'server' && <p className="small">Mit einem Spielerkonto (Statistik → Rangliste → Online) zählen Runden am Server-Tisch für die Rangliste.</p>
      )}
      <h3 className="sub">Verbindung</h3>
      <div className="choices">
        <button className="choice" aria-pressed={c.way === 'p2p'} onClick={() => update({ way: 'p2p' })}>
          <b>Direkt von Gerät zu Gerät</b>
          <span className="small">Ohne eigenen Server. Klappt in manchen Netzen nicht (z. B. Firmen-WLAN, manche Mobilfunknetze).</span>
        </button>
        <button className="choice" aria-pressed={c.way === 'server'} onClick={() => update({ way: 'server' })}>
          <b>Über eigenen Server</b>
          <span className="small">Zuverlässiger. Alle am Tisch brauchen dieselbe Serveradresse.</span>
        </button>
      </div>
      {c.way === 'server' && (
        <label className="field">
          Serveradresse
          <input value={c.serverUrl} onChange={(e) => update({ serverUrl: e.target.value })} placeholder="https://doppelkopf.….workers.dev" inputMode="url" />
        </label>
      )}
      {c.way === 'server' && (
        <>
          <h3 className="sub">Wer mischt und rechnet? (beim Eröffnen)</h3>
          <div className="choices">
            <button className="choice" aria-pressed={!c.secret} onClick={() => update({ secret: false })}>
              <b>Dein Gerät</b>
              <span className="small">Wie bisher. Mitspieler sehen nur ihre Karten, dein Gerät kennt technisch alle.</span>
            </button>
            <button className="choice" aria-pressed={c.secret} onClick={() => update({ secret: true })}>
              <b>Der Server (geheim)</b>
              <span className="small">Niemand kann fremde Karten auslesen, auch du nicht. Die Computer rechnet der Server.</span>
            </button>
          </div>
        </>
      )}
      <h3 className="sub">Tisch</h3>
      <div className="row">
        <button className="primary" disabled={!name || !!busy || serverMissing} onClick={() => void host()}>
          Tisch eröffnen
        </button>
      </div>
      <div className="row">
        <input
          className="code-input"
          value={code}
          onChange={(e) => setCode(normalizeCode(e.target.value))}
          placeholder="Code"
          aria-label="Spielcode"
          autoCapitalize="characters"
        />
        <button disabled={!name || code.length !== 6 || !!busy || serverMissing} onClick={() => void join()}>
          Beitreten
        </button>
      </div>
      {!name && <p className="small">Gib zuerst deinen Namen ein.</p>}
      {busy && <p className="small">{busy}</p>}
      {error && <p className="small share-error">{error}</p>}
      <p className="small">
        {c.way === 'server' && c.secret ? 'Der Server spielt die Partie, alle verbinden sich mit dem Code.' : 'Der Gastgeber spielt die Partie auf seinem Gerät, die anderen verbinden sich mit dem Code.'} Freie Plätze übernehmen Computer. Wer die Verbindung verliert,
        wird vertreten, bis er wieder da ist.
      </p>
      <div className="row end">
        <button onClick={onClose} disabled={!!busy}>
          Abbrechen
        </button>
      </div>
    </Dialog>
  );
}

function inviteText(code: string, cfg: NetConfig) {
  return cfg.way === 'server'
    ? `Komm an meinen Doppelkopf-Tisch! Zahnrad → „Online spielen“ → „Über eigenen Server“ mit der Adresse ${cfg.serverUrl.trim()} → Code ${code}`
    : `Komm an meinen Doppelkopf-Tisch! Zahnrad → „Online spielen“ → Code ${code}`;
}

/** Gastgeber: Warteraum, dann das Spiel. */
export function OnlineHost({ s, prefs, paused, menu, onLeave }: { s: Extract<OnlineSession, { kind: 'host' }>; prefs: Prefs; paused: boolean; menu: ReactNode; onLeave: () => void }) {
  const [names, setNames] = useState<string[]>(s.room.names());
  const [table, setTable] = useState<Table | null>(null);
  const [rounds, setRounds] = useState(4);
  const [level, setLevel] = useState<BotLevel>('mittel');
  const [style, setStyle] = useState<BotStyle>('normal');
  const [winChance, setWinChance] = useState<number[]>([]);
  const [tips, setTips] = useState<number[]>([]);
  const [rules, setRules] = useState<RuleSet>(() => JSON.parse(JSON.stringify(PRESETS[0]!.rules)) as RuleSet);
  const [moveTime, setMoveTime] = useState(0);
  const [netError, setNetError] = useState<string | null>(null);
  useEffect(() => {
    s.room.setHandlers({ lobby: setNames, act() {}, ready() {}, quit() {}, vote() {}, withdraw() {}, presence() {} });
    s.endpoint.onError((t) => setNetError(t || null));
    // Nach einer kurzen Unterbrechung bekommen alle den letzten Stand noch einmal.
    s.endpoint.onResume?.(() => s.room.resend());
    setErrorContext(`Online-Tisch ${s.code}, Gastgeber`);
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
    setTable(newOnlineTable(s.room.names(), rounds, undefined, { levels: [level, level, level], styles: [style, style, style], rules: onlineRules(winChance, moveTime, withOwnTag(rules), tips) }));
  };
  const share = async () => {
    const text = inviteText(s.code, s.cfg);
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ text });
      else await navigator.clipboard.writeText(text);
    } catch {
      // abgebrochen
    }
  };
  return (
    <div className="app">
      <Dialog title="Dein Tisch ist offen">
        <p>Gib deinen Mitspielern diesen Code:</p>
        <p className="room-code" aria-label="Spielcode">
          {s.code}
        </p>
        <div className="row">
          <button onClick={() => void share()}>Einladung teilen</button>
        </div>
        <h3 className="sub">Am Tisch</h3>
        <ol className="lobby">
          {names.map((n, i) => (
            <li key={n + i} className="lobby-player">
              <span>
                {n}
                {i === 0 ? ' (du)' : ''}
              </span>
              <label className="check small">
                <input type="checkbox" checked={winChance.includes(i)} onChange={(e) => setWinChance(e.target.checked ? [...winChance, i] : winChance.filter((x) => x !== i))} />
                Gewinnchance
              </label>
              <label className="check small">
                <input type="checkbox" checked={tips.includes(i)} onChange={(e) => setTips(e.target.checked ? [...tips, i] : tips.filter((x) => x !== i))} />
                Tipps
              </label>
            </li>
          ))}
          {Array.from({ length: 4 - names.length }, (_, i) => (
            <li key={'c' + i} className="small">
              frei: Computer
            </li>
          ))}
        </ol>
        <p className="small">Gewinnchance: zeigt diesem Spieler bei der Solowahl, wie gut seine Karten für jedes Solo sind. Tipps: Dieser Spieler bekommt den Knopf „💡 Tipp“.</p>
        <label className="field">
          Zeitlimit je Zug
          <select value={moveTime} onChange={(e) => setMoveTime(Number(e.target.value))}>
            {[0, 30, 60, 120].map((x) => (
              <option key={x} value={x}>
                {x === 0 ? 'aus' : `${x} s, dann zieht der Computer`}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Runden
          <select value={rounds} onChange={(e) => setRounds(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6, 8, 10].map((r) => (
              <option key={r} value={r}>
                {r} ({r * 4} Spiele)
              </option>
            ))}
          </select>
        </label>
        {names.length < 4 && (
          <label className="field">
            Computer
            <select value={level} onChange={(e) => setLevel(e.target.value as BotLevel)}>
              {BOT_LEVELS.map((b) => (
                <option key={b} value={b}>
                  {LEVEL_LABEL[b]}
                </option>
              ))}
            </select>
            <select aria-label="Spielweise der Computer" value={style} onChange={(e) => setStyle(e.target.value as BotStyle)}>
              {BOT_STYLES.map((x) => (
                <option key={x} value={x}>
                  {STYLE_LABEL[x]}
                </option>
              ))}
            </select>
          </label>
        )}
        {names.length < 4 && <LevelHelp />}
        <h3 className="sub">Regeln</h3>
        <RulesEditor rules={rules} onChange={setRules} />
        {netError && <p className="small share-error">{netError}</p>}
        <div className="row end">
          <button onClick={leave}>Tisch schließen</button>
          <button className="primary" disabled={names.length < 2 || ruleErrors(rules).length > 0} onClick={start}>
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
  const [, setMeta] = useState(0);
  useEffect(() => s.room.onMeta(() => setMeta((n) => n + 1)), [s.room]);
  const players = ctl.table.session.players;
  const gone = players.map((_p, i) => i).filter((i) => i > 0 && s.room.players[i] && !s.room.players[i]!.link);
  return (
    <>
      <EmojiContext.Provider value={emojis}>
      <GameScreen
        ctl={ctl}
        statsMode="gastgeber"
        prefs={prefs}
        paused={paused}
        tools={
          <>
            <span className="online-chip">Online · {s.code}</span>
            <EmojiButton onPick={(e) => s.room.emoji(0, e)} />
          </>
        }
        menu={
          <>
            {menu}
            <button onClick={onLeave}>Online-Tisch schließen</button>
          </>
        }
        onNewRound={onLeave}
      />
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
          botVote={s.room.botVote}
          onVote={(target, yes) => s.room.botVoteFrom(0, target, yes)}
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
  if (st.table && st.player != null) return <ClientGame s={s} st={{ ...st, table: st.table, player: st.player }} prefs={prefs} paused={paused} menu={menu} onLeave={leave} />;
  if (s.secret && st.player === 0) return <SecretLobby s={s} names={st.lobby} onLeave={leave} />;
  return (
    <div className="app">
      <Dialog title={`Tisch ${s.code}`}>
        <p>{st.reconnecting ? 'Verbindung unterbrochen, verbinde neu …' : 'Du bist verbunden.'} {s.secret ? 'Wer den Tisch eröffnet hat' : 'Der Gastgeber'} startet das Spiel.</p>
        <h3 className="sub">Am Tisch</h3>
        <ol className="lobby">
          {st.lobby.map((n, i) => (
            <li key={n + i}>
              {n}
              {i === st.player ? ' (du)' : i === 0 ? ' (Gastgeber)' : ''}
            </li>
          ))}
        </ol>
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
  // Am Server-Tisch ist auch Teilnehmer 0 nur ein Mitspieler; sonst ist er der Gastgeber.
  const secret = s.secret || st.secret;
  const hostGone = !secret && st.online.length > 0 && !st.online[0];
  const players = st.table.session.players;
  const gone = useMemo(() => players.map((_, i) => i).filter((i) => i !== st.player && (secret || i > 0) && st.online[i] === false), [players, st.online, st.player, secret]);
  return (
    <>
      <EmojiContext.Provider value={st.emojis ?? {}}>
      <GameScreen
        ctl={ctl}
        statsMode={secret ? 'server' : 'mitspieler'}
        prefs={prefs}
        paused={paused}
        tools={
          <>
            <span className="online-chip">Online · {s.code}{s.secret || st.secret ? ' · geheim' : ''}</span>
            <EmojiButton onPick={(e) => s.link.send({ t: 'emoji', e })} />
          </>
        }
        menu={
          <>
            {menu}
            <button onClick={onLeave}>Online-Tisch verlassen</button>
          </>
        }
        onNewRound={onLeave}
      />
      </EmojiContext.Provider>
      {st.reconnecting ? (
        <div className="net-note" role="status">
          Verbindung unterbrochen, verbinde neu … Du behältst deinen Platz und deine Karten.
        </div>
      ) : (
        hostGone ? (
          <div className="net-note" role="status">
            Der Gastgeber ist gerade nicht verbunden. Sobald er zurück ist, geht es weiter.
          </div>
        ) : (
          <AwayBar
            names={players.map((p) => p.name)}
            me={st.player}
            away={gone.filter((i) => !players[i]!.computer)}
            replaced={gone.filter((i) => players[i]!.computer)}
            botVote={st.botVote}
            onVote={(target, yes) => s.link.send({ t: 'botvote', target, yes })}
            levelVote={st.levelVote}
            onLevelVote={(yes) => st.levelVote && s.link.send({ t: 'levelvote', target: st.levelVote.target, level: st.levelVote.level, yes })}
          />
        )
      )}
    </>
  );
}

/** Server-Tisch: Wer eröffnet hat, wartet hier auf die anderen und startet. */
function SecretLobby({ s, names, onLeave }: { s: Extract<OnlineSession, { kind: 'client' }>; names: string[]; onLeave: () => void }) {
  const [rounds, setRounds] = useState(4);
  const [level, setLevel] = useState<BotLevel>('mittel');
  const [style, setStyle] = useState<BotStyle>('normal');
  const [winChance, setWinChance] = useState<number[]>([]);
  const [tips, setTips] = useState<number[]>([]);
  const [rules, setRules] = useState<RuleSet>(() => JSON.parse(JSON.stringify(PRESETS[0]!.rules)) as RuleSet);
  const [moveTime, setMoveTime] = useState(0);
  const share = async () => {
    const text = inviteText(s.code, s.cfg);
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ text });
      else await navigator.clipboard.writeText(text);
    } catch {
      // abgebrochen
    }
  };
  return (
    <div className="app">
      <Dialog title="Dein Tisch ist offen (geheim)">
        <p>Gib deinen Mitspielern diesen Code:</p>
        <p className="room-code" aria-label="Spielcode">
          {s.code}
        </p>
        <div className="row">
          <button onClick={() => void share()}>Einladung teilen</button>
        </div>
        <p className="small">Der Server mischt und rechnet. Niemand, auch du nicht, kann fremde Karten auslesen.</p>
        <h3 className="sub">Am Tisch</h3>
        <ol className="lobby">
          {names.map((n, i) => (
            <li key={n + i} className="lobby-player">
              <span>
                {n}
                {i === 0 ? ' (du)' : ''}
              </span>
              <label className="check small">
                <input type="checkbox" checked={winChance.includes(i)} onChange={(e) => setWinChance(e.target.checked ? [...winChance, i] : winChance.filter((x) => x !== i))} />
                Gewinnchance
              </label>
              <label className="check small">
                <input type="checkbox" checked={tips.includes(i)} onChange={(e) => setTips(e.target.checked ? [...tips, i] : tips.filter((x) => x !== i))} />
                Tipps
              </label>
            </li>
          ))}
          {Array.from({ length: Math.max(0, 4 - names.length) }, (_, i) => (
            <li key={'c' + i} className="small">
              frei: Computer
            </li>
          ))}
        </ol>
        <p className="small">Gewinnchance: zeigt diesem Spieler bei der Solowahl, wie gut seine Karten für jedes Solo sind. Tipps: Dieser Spieler bekommt den Knopf „💡 Tipp“.</p>
        <label className="field">
          Zeitlimit je Zug
          <select value={moveTime} onChange={(e) => setMoveTime(Number(e.target.value))}>
            {[0, 30, 60, 120].map((x) => (
              <option key={x} value={x}>
                {x === 0 ? 'aus' : `${x} s, dann zieht der Computer`}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Runden
          <select value={rounds} onChange={(e) => setRounds(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6, 8, 10].map((r) => (
              <option key={r} value={r}>
                {r} ({r * 4} Spiele)
              </option>
            ))}
          </select>
        </label>
        {names.length < 4 && (
          <label className="field">
            Computer
            <select value={level} onChange={(e) => setLevel(e.target.value as BotLevel)}>
              {BOT_LEVELS.filter((b) => b === 'leicht' || b === 'mittel' || b === 'schwer' || b === 'profi' || b === 'profi2' || b === 'gott').map((b) => (
                <option key={b} value={b}>
                  {LEVEL_LABEL[b]}
                </option>
              ))}
            </select>
            <select aria-label="Spielweise der Computer" value={style} onChange={(e) => setStyle(e.target.value as BotStyle)}>
              {BOT_STYLES.map((x) => (
                <option key={x} value={x}>
                  {STYLE_LABEL[x]}
                </option>
              ))}
            </select>
          </label>
        )}
        {names.length < 4 && <LevelHelp levels={['leicht', 'mittel', 'schwer', 'profi', 'profi2', 'gott']} />}
        <h3 className="sub">Regeln</h3>
        <RulesEditor rules={rules} onChange={setRules} />
        <div className="row end">
          <button onClick={onLeave}>Tisch schließen</button>
          <button className="primary" disabled={ruleErrors(rules).length > 0} onClick={() => s.link.send({ t: 'start', rounds, level, winChance, moveTime, style, rules: withOwnTag(rules), tips })}>
            Spiel starten
          </button>
        </div>
      </Dialog>
    </div>
  );
}
