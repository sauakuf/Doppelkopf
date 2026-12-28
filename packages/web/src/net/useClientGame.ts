import { useEffect, useMemo, useRef, useState } from 'react';
import type { BotLevel, GameAction, QuitChoice, Seat } from '@doppelkopf/engine';
import { type Speed, type Table, type TableControl, announcementTracker, gameKeyOf, moreAgreed, readyNeeded } from '../useTable';
import type { Figure } from '../figure';
import type { TableView } from './redact';
import type { TableLook } from './table-look';
import type { Link } from './transport';
import type { LiveLink } from './reconnect';
import { type BotVote, type CardGame, type ChatMsg, type JoinInfo, type LevelVote, type WaitingView, type Look, type StammtischView, type ToClient, type TurnierTableView, type TurnierTag, type WatchInfo, type ToHost, cleanChat, mergeChat } from './protocol';
import { showLocalNotice } from '../push';

export interface ClientStatus {
  /** Eigene Teilnehmer-Nummer, sobald der Gastgeber uns aufgenommen hat (-1: nur Zuschauer). */
  player: number | null;
  /** Wer zuschaut und ob das erlaubt ist. */
  watch: WatchInfo;
  lobby: string[];
  /** Stammtisch: Spiel, Hausregeln und Abstimmung im Warteraum. */
  stammtisch?: StammtischView;
  /** Am Stammtisch während des Spiels: sein Name, sein Aussehen und ob die Runde zu Ende ist. */
  atStammtisch?: { name: string; done: boolean; look?: TableLook };
  /** Turniertisch im Warteraum. */
  turnier?: TurnierTableView;
  /** Turniertisch während des Spiels. */
  atTurnier?: TurnierTag;
  /** Der Warteraum ist offen. Am Stammtisch kann daneben noch das Ergebnis der letzten Runde stehen. */
  lobbyOpen?: boolean;
  /** Zählt die Runden an diesem Tisch (steigt, wenn nach dem Warteraum ein Spiel beginnt). */
  round: number;
  table: Table | null;
  ready: number[];
  votes: number[];
  online: boolean[];
  /** Der Tisch läuft auf dem Server (niemand sieht fremde Karten). */
  secret?: boolean;
  /** Verbindung beendet, mit Grund. */
  closed: string | null;
  /** Abgewiesen, weil das Spiel schon läuft; zuschauen darf man. */
  mayWatch?: boolean;
  /** Laufende Abstimmung, einen Spieler ohne Verbindung durch einen Computer zu ersetzen. */
  botVote?: BotVote | null;
  /** Laufende Abstimmung über die Spielstärke eines Computers. */
  levelVote?: LevelVote | null;
  /** Wer am laufenden Tisch einsteigen möchte. */
  joins?: JoinInfo;
  /** Gewählte Figuren je Teilnehmer. */
  figures?: (Figure | null)[];
  tags?: (string | null)[];
  /** Nur Zuschauer: fürs nächste Geben vorgemerkt (true), Platz wäre frei (false), sonst keiner frei. */
  joining?: boolean;
  joinExtra?: 'fragen' | 'nein';
  /** Das Spiel läuft schon, wir warten auf einen Platz (und sehen den Tisch nicht). */
  waiting?: WaitingView | null;
  /** Verbindung kurz weg, es wird neu verbunden. */
  reconnecting?: boolean;
  /** Welches Spiel am Tisch läuft (ohne Angabe Doppelkopf). */
  game?: CardGame;
  /** Alle Spiele außer Doppelkopf: der Tisch aus eigener Sicht, wie der Gastgeber ihn schickt (statt `table`). */
  skat?: unknown;
  /** Nur Zuschauer: wessen Karten der Stand in `skat` zeigt (bei Doppelkopf steht das im Tisch). */
  look?: Look;
  /** Schnell-Emojis: je Teilnehmer das zuletzt geschickte, mit fortlaufender Nummer. */
  emojis?: Record<number, { e: string; n: number }>;
  /** Chatzeilen am Tisch. */
  chat?: ChatMsg[];
  /** Eigene Nachrichten, die der Tisch noch nicht bestätigt hat. */
  chatPending?: PendingChat[];
  /** Chatnachricht schicken; mit `n` eine unbestätigte noch einmal. */
  sendChat?(text: string, n?: string): void;
}

/** Eigene Chatnachricht ohne Bestätigung. Sie bleibt sichtbar und geht nach jedem Neuverbinden noch einmal hinaus. */
export interface PendingChat {
  n: string;
  text: string;
  /** Zu lange keine Antwort: Der Chat bietet „Noch einmal senden“ an. */
  late?: boolean;
}

/** So lange gilt eine Chatnachricht als unterwegs. */
export const CHAT_WAIT_MS = 10_000;

/** Unbestätigte Nachrichten, die in `lines` nicht vorkommen. Ältere Gastgeber schicken kein Kennzeichen zurück, dann zählt der Text. */
const stillPending = (pending: PendingChat[], lines: ChatMsg[], me: number | null) => {
  const left = [...pending];
  for (const l of lines) {
    if (l?.player !== me) continue;
    const i = left.findIndex((p) => (l.n ? p.n === l.n : p.text === l.text));
    if (i >= 0) left.splice(i, 1);
  }
  return left;
};

/** Online als Mitspieler: Stand vom Gastgeber anzeigen, eigene Züge hinschicken. */
export function useClientConnection(link: Link & Partial<Pick<LiveLink, 'onStatus' | 'retryNow'>>, code = ''): ClientStatus {
  const [s, setS] = useState<ClientStatus>({ round: 0, player: null, watch: {}, lobby: [], table: null, ready: [], votes: [], online: [], closed: null });
  const player = useRef<number | null>(null);
  const game = useRef<CardGame | undefined>(undefined);
  const [chatPending, setChatPending] = useState<PendingChat[]>([]);
  // Beim Neuverbinden braucht der Empfänger den aktuellen Stand, bevor React neu zeichnet.
  const pending = useRef<PendingChat[]>([]);
  const chatTimers = useRef(new Map<string, number>());
  const { setPending, sendChat } = useMemo(() => {
    const setPending = (next: PendingChat[]) => {
      if (next.length === pending.current.length && next.every((p, i) => p === pending.current[i])) return;
      pending.current = next;
      setChatPending(next);
    };
    const sendChat = (raw: string, again?: string) => {
      const text = cleanChat(raw);
      if (!text) return;
      const n = again ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
      const msg = { n, text };
      setPending(again ? pending.current.map((p) => (p.n === n ? msg : p)) : [...pending.current, msg]);
      window.clearTimeout(chatTimers.current.get(n));
      chatTimers.current.set(
        n,
        window.setTimeout(() => {
          chatTimers.current.delete(n);
          setPending(pending.current.map((p) => (p.n === n ? { ...p, late: true } : p)));
        }, CHAT_WAIT_MS),
      );
      link.send({ t: 'chat', text, n } satisfies ToHost);
    };
    return { setPending, sendChat };
  }, [link]);
  useEffect(() => {
    const timers = chatTimers.current;
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, []);
  useEffect(() => {
    link.onMessage((raw) => {
      const m = raw as ToClient;
      if (!m || typeof m !== 'object') return;
      if (m.t === 'welcome') {
        player.current = m.player;
        game.current = m.game;
        setS((x) => ({ ...x, player: m.player, waiting: null, ...(m.game ? { game: m.game } : {}) }));
        // Wieder am Platz: Was unterwegs verloren ging, noch einmal schicken. Doppelte erkennt der Tisch am Kennzeichen.
        if (m.player >= 0) for (const p of pending.current) link.send({ t: 'chat', text: p.text, n: p.n } satisfies ToHost);
      } else if (m.t === 'waiting') {
        const { t: _, game: g, ...waiting } = m;
        // Einen Platz gibt es erst wieder: Was vorher auf dem Schirm war, gilt nicht mehr.
        player.current = null;
        setS((x) => ({ ...x, player: null, table: null, skat: undefined, lobbyOpen: false, game: g, waiting }));
      } else if (m.t === 'lobby') {
        game.current = m.game;
        // Am Stammtisch bleibt das Ergebnis der letzten Runde stehen, bis man weitergeht; das Spiel dazu auch.
        setS((x) => ({ ...x, lobby: m.names, watch: watchOf(m), secret: !!m.secret, stammtisch: m.stammtisch, turnier: m.turnier, lobbyOpen: true, ...(m.game && !m.stammtisch ? { game: m.game } : {}) }));
      } else if (m.t === 'state' && game.current) {
        if (m.table && typeof m.table === 'object') setS((x) => ({ ...x, ...begun(x, m), game: game.current, table: null, skat: m.table, look: m.look, watch: watchOf(m), ready: m.ready, votes: m.votes, online: m.online, secret: !!m.secret, botVote: m.botVote ?? null, joins: m.joins, figures: m.figures, tags: m.tags, joining: m.joining }));
      } else if (m.t === 'state') {
        const t = toTable(m.table, player.current ?? 0, m.look);
        if (t) setS((x) => ({ ...x, ...begun(x, m), game: undefined, skat: undefined, table: t, watch: watchOf(m), ready: m.ready, votes: m.votes, online: m.online, secret: !!m.secret, botVote: m.botVote ?? null, levelVote: m.levelVote ?? null, joins: m.joins, figures: m.figures, tags: m.tags, joining: m.joining, joinExtra: m.joinExtra }));
      } else if (m.t === 'emoji') setS((x) => ({ ...x, emojis: { ...x.emojis, [m.player]: { e: m.e, n: (x.emojis?.[m.player]?.n ?? 0) + 1 } } }));
      else if (m.t === 'chat' && Array.isArray(m.lines)) {
        setPending(stillPending(pending.current, m.lines, player.current));
        setS((x) => ({ ...x, chat: mergeChat(x.chat, m.lines) }));
      }
      else if (m.t === 'bye') setS((x) => ({ ...x, closed: m.text, mayWatch: !!m.mayWatch }));
      // Der Tisch braucht uns, die Seite/App liegt im Hintergrund: selbst eine Meldung zeigen.
      else if (m.t === 'nudge') void showLocalNotice(m.kind, code);
    });
    link.onClose(() => setS((x) => ({ ...x, closed: x.closed ?? 'Die Verbindung zum Tisch ist abgebrochen und kam nicht wieder.' })));
    link.onStatus?.((st) => setS((x) => ({ ...x, reconnecting: st === 'reconnecting' })));
    // Gerät wieder online oder App wieder im Vordergrund: gleich neu verbinden statt zu warten.
    const kick = () => link.retryNow?.();
    const vis = () => {
      // Für Benachrichtigungen: Der Tisch weiß so, ob wir gerade hinschauen.
      link.send({ t: 'away', away: document.visibilityState === 'hidden' } satisfies ToHost);
      if (document.visibilityState === 'visible') kick();
    };
    window.addEventListener('online', kick);
    document.addEventListener('visibilitychange', vis);
    return () => {
      window.removeEventListener('online', kick);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [link, code, setPending]);
  return useMemo(() => ({ ...s, chatPending, sendChat }), [s, chatPending, sendChat]);
}

/** Ein Spielstand ist da: Der Warteraum ist vorbei. */
const begun = (x: ClientStatus, m: { stammtisch?: ClientStatus['atStammtisch']; turnier?: TurnierTag }) => ({ lobbyOpen: false, round: x.lobbyOpen ? x.round + 1 : x.round, atStammtisch: m.stammtisch, atTurnier: m.turnier });

const watchOf = (m: WatchInfo): WatchInfo => ({ watchers: m.watchers ?? [], watchAllowed: m.watchAllowed });

function toTable(view: TableView, me: number, look?: Look): Table | null {
  if (!view?.game || !view.next) return null;
  return { ...view, me, human: view.next.seatPlayers.indexOf(me) as Seat, ...(me < 0 ? { look: look ?? 'all' } : {}) };
}

/** Steuerung wie bei einem lokalen Tisch, nur dass alles an den Gastgeber geht. */
export function useClientControl(link: Link, st: ClientStatus & { table: Table; player: number }): TableControl {
  const { table, player } = st;
  const send = (m: ToHost) => link.send(m);
  const [speed, setSpeed] = useState<Speed>('normal');
  const [error, setError] = useState<string | null>(null);
  const [blockUntil, setBlockUntil] = useState(0);
  const tracker = useRef(announcementTracker());
  const key = gameKeyOf(table);
  const annCount = table.game.announcements.length;
  useEffect(() => {
    if (tracker.current(key, annCount)) setBlockUntil(Date.now() + 2000);
  }, [key, annCount]);
  const noop = () => {};
  const humans = table.session.players.flatMap((p, i) => (p.computer ? [] : [i]));
  const name = (ps: number[]) => ps.map((p) => table.session.players[p]!.name).join(', ');
  const spectator = player < 0;
  const here = humans.filter((h) => st.online[h] !== false);
  const waitingFor = readyNeeded(table, here).filter((h) => !st.ready.includes(h));
  return useMemo(
    () =>
      ({
        table,
        undo: noop,
        skipGame: noop,
        skipping: false,
        act: (action: GameAction) => send({ t: 'act', action }),
        setHold: noop as (on: boolean) => void,
        error,
        setError,
        speed,
        setSpeed,
        continueSession: () => send({ t: 'ready', game: table.session.games.length }),
        rematch: (on: boolean) => send({ t: 'rematch', game: table.session.games.length, on }),
        more: (rounds: number) => send({ t: 'more', rounds }),
        playingOn: moreAgreed(table, here),
        restart: noop,
        blockUntil,
        vote: (choice: QuitChoice) => send({ t: 'vote', choice }),
        withdraw: () => send({ t: 'withdraw' }),
        toggleQuitRequest: () => send({ t: 'quit', wanted: !(table.session.quitRequested?.[player] ?? false) }),
        quitNow: noop,
        changeLevel: noop,
        replace: noop,
        actRemote: noop,
        update: noop,
        nextLabel: st.ready.includes(player) && waitingFor.length ? `Warte auf ${name(waitingFor)}` : undefined,
        voteWaiting: st.votes.includes(player) ? `Deine Stimme ist abgegeben. Warte auf ${name(humans.filter((h) => !st.votes.includes(h)))}.` : undefined,
        remote: true,
        proposeLevel: spectator ? undefined : (target: number, level: BotLevel) => send({ t: 'levelvote', target, level, yes: true }),
        levelVote: st.levelVote ?? null,
      }) as TableControl,
    [table, st.ready, st.online, st.votes, st.levelVote, error, speed, blockUntil, player],
  );
}
