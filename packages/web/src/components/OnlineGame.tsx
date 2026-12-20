/** Laufender Online-Tisch: Gastgeber (spielt auf diesem Gerät) und Mitspieler (aus Online.tsx ausgelagert). */
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { type BotLevel, BOT_LEVELS, type BotStyle, BOT_STYLES, type RuleSet } from '@doppelkopf/engine';
import { Dialog } from './Dialog';

import { GameScreen } from './GameScreen';
import { LEVEL_LABEL, LevelHelp, STYLE_LABEL } from './Setup';
import type { Prefs } from '../prefs';
import { type Table, newOnlineTable } from '../useTable';
import { onlineRules } from '../table-logic';
import { PRESETS, ruleErrors } from '../rules';
import { RulesEditor } from './RulesEditor';
import { withOwnTag } from '../own-rules';

import { setErrorContext } from '../error-report';
import { AwayBar } from './AwayBar';
import { EmojiButton, EmojiContext, type EmojiMap, addEmoji } from './Emojis';
import { type NetConfig } from '../net/transport';
import { useHostGame } from '../net/useHostGame';
import { type ClientStatus, useClientConnection, useClientControl } from '../net/useClientGame';
import { ensurePushFor, onPushChange, pushHello } from '../push';
import { type OnlineSession, hidden } from './Online';
import { Loading, lazyNamed } from '../lazy';

const SkatClientGame = lazyNamed(() => import('../games/skat/SkatOnline'), 'SkatClientGame');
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
  if (st.game === 'skat' && st.skat && st.player != null)
    return (
      <Loading fallback={<p className="loading-part">Lädt …</p>}>
        <SkatClientGame s={s} st={{ ...st, player: st.player }} onLeave={leave} />
      </Loading>
    );
  if (st.table && st.player != null) return <ClientGame s={s} st={{ ...st, table: st.table, player: st.player }} prefs={prefs} paused={paused} menu={menu} onLeave={leave} />;
  if (s.secret && st.player === 0 && st.game === 'skat')
    return (
      <Loading fallback={<p className="loading-part">Lädt …</p>}>
        <SkatSecretLobby s={s} names={st.lobby} onLeave={leave} />
      </Loading>
    );
  if (s.secret && st.player === 0) return <SecretLobby s={s} names={st.lobby} onLeave={leave} />;
  return (
    <div className="app">
      <Dialog title={`${st.game === 'skat' ? 'Skat-Tisch' : 'Tisch'} ${s.code}`}>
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
