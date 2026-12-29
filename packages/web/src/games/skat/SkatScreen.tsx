import { useAutoPlay } from '../../auto-play';
import { DoneButton } from '../../components/StartPage';
import { AfterGame } from '../../components/AfterGame';
import { skatHand, skatRound } from '../saved/from-table';
import { type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { PrefsCtx } from '../../prefs-context';
import { useSpeaking } from '../../speech';
import { sideByValue } from '../../sort';
import { GameCardMark } from '../GameCardMark';
import { KontraBanner } from '../KontraBanner';
import { kontraPause, useKontra, useTableFeel } from '../table-feel';
import { useSkatNews } from './skat-news';
import { BidAdviceLine } from './BidAdviceLine';
import { loadSkatPrefs } from './skat-prefs';
import {
  type Card,
  type Declaration,
  type GameAction,
  type GameState,
  type Seat,
  type SkatBotLevel,
  type Suit,
  RANKS,
  SKAT_BOT_LEVELS,
  canSchieben,
  cardId,
  checkDeclaration,
  currentWinningPlayIndex,
  formatOf,
  hinterhandOf,
  isTrump,
  kindsOf,
  knownPartner,
  legalBids,
  legalCalls,
  legalKontra,
  legalPlays,
  maxBid,
  minBidOf,
  partnerOf,
  partnerRule,
  sameCard,
  sortHand,
  totalDeals,
  winAtOf,
} from '@doppelkopf/skat-engine';
import { UpdateHint } from '../../components/UpdateHint';
import { backSrc } from '../../table-info';
import { type SkatDeck, jackName, skatCardLabel, skatCardSrc } from './cards';
import { KONTRA_LABEL, declarationLabel, kindName, minimumValue, minus, resultText, roleOf } from './labels';
import { type SkatTable, botDelay, humanSeat, playerAt, queueSkatLevel, skatAct, skatCanRematch, isSlowJob, runSkatBotJob, skatBotJob, skatLastCard, skatName, skatNextGame, skatPlayOn } from './skat-table';
import { computeSkatMove } from '../../bot-client';
import { SKAT_LEVEL_LABEL, SKAT_LEVEL_TEXT, rememberSkatLevel } from './SkatSetup';
import { PlayOn } from '../../components/PlayOn';
import { LevelMenu } from '../../components/LevelMenu';
import type { SingleGame } from '../single';
import { useBotLoop, useLastCard } from './useBotLoop';
import { TrickZone, shownTrick } from './TrickZone';
import { TrumpSign } from './TrumpSign';
import { type SkatTip, skatTip } from './skat-tips';
import { Check, Select } from '../../components/Field';
import { signed } from '../../format';
import type { Look } from '../../net/protocol';

export function CardImg({ card, deck, className }: { card: Card; deck: SkatDeck; className?: string }) {
  return <img className={className} src={skatCardSrc(card, deck)} alt="" draggable={false} />;
}

/** Bildschirmposition eines Sitzes aus Sicht des Menschen, je nach Zahl der aktiven Spieler. */
const POS: Record<number, readonly string[]> = {
  3: ['bottom', 'left', 'right'],
  4: ['bottom', 'left', 'top', 'right'],
  5: ['bottom', 'left', 'topl', 'topr', 'right'],
};
const posOf = (seat: number, human: number, n: number) => POS[n]![(seat - human + n) % n]!;
const TRICK_CLASS: Record<number, string> = { 3: 'three', 4: 'four', 5: 'five' };
const NUM_WORD = ['null', 'eine', 'zwei', 'drei', 'vier', 'fünf'];

/** Was ein Sitz beim Reizen zuletzt gesagt hat. */
function bidStatus(g: GameState, s: Seat): string {
  if (g.bidding.passed.includes(s)) return 'passe';
  const last = [...g.actions].reverse().find((a) => (a.type === 'bid' || a.type === 'hold') && a.seat === s);
  if (!last) return '';
  return last.type === 'bid' ? `sagt ${last.value}` : `hält ${g.bidding.reached[s]}`;
}

export const slowTable = (t: SkatTable) => {
  const job = skatBotJob(t);
  return !!job && isSlowJob(job);
};
/** Zug eines Computers: die stärkste Stufe rechnet im Hintergrund, damit der Tisch flüssig bleibt. */
export const skatMoveOf = (t: SkatTable) => {
  const job = skatBotJob(t);
  return job && (isSlowJob(job) ? computeSkatMove(job) : runSkatBotJob(job));
};

/** Besonderheiten beim Blatt des Tages: ein einzelnes Spiel, für alle gleich, also mit eigenen, festen Computern. */
export interface DailySkatOptions extends SingleGame {
  onGameEnd: () => void;
  move: (t: SkatTable) => GameAction | null;
}

/** Skat gegen den Computer an diesem Gerät: Die Computer ziehen hier. */
export function SkatScreen({ table, setTable, deck, paused, tempo = 1, onNew, onSheet, onHelp, tips, onTip, daily }: { table: SkatTable; setTable: (t: SkatTable) => void; deck: SkatDeck; paused: boolean; tempo?: number; onNew?: () => void; onSheet?: () => void; onHelp: () => void; tips?: boolean; onTip?: () => void; daily?: DailySkatOptions }) {
  const prefs = useContext(PrefsCtx);
  const speaking = useSpeaking();
  // Mit „Vorlesen“ und „Computer warten“: erst weiter, wenn fertig vorgelesen ist.
  const waiting = paused || (prefs.speech && prefs.speechWait && speaking);
  useBotLoop(table, waiting, daily?.move ?? skatMoveOf, (a) => setTable(skatAct(table, a)), (t) => kontraPause(t.game.actions, prefs.blockSeconds, botDelay(t.game) * tempo), (t) => !daily && slowTable(t));
  useLastCard(table, waiting, skatLastCard, (a) => setTable(skatAct(table, a)));
  const board = { table, act: (a: GameAction) => setTable(skatAct(table, a)), deck, onHelp, paused };
  if (daily) return <SkatBoard {...board} single={daily} onNext={daily.onGameEnd} />;
  // Neue Stärke eines Computers gilt erst ab dem nächsten Geben und bleibt für die nächste Liste.
  const changeLevel = (p: number, l: SkatBotLevel) => {
    setTable(queueSkatLevel(table, p, l));
    rememberSkatLevel(p, l);
  };
  return <SkatBoard {...board} onNext={() => setTable(skatNextGame(table))} after={<AfterGame hand={skatHand(table, 0, deck)} round={skatRound(table)} me={0} name={(p) => table.session.players[p]!.name} onRematch={skatCanRematch(table) ? () => setTable(skatNextGame(table, true)) : undefined} />} onMore={(n) => setTable(skatPlayOn(table, n))} onNew={onNew} onSheet={onSheet} tips={tips} onTip={onTip} advice onLevel={changeLevel} />;
}

export interface SkatBoardProps {
  /** Tisch aus Sicht von `me` (online: nur die eigenen Karten sind echt). */
  table: SkatTable;
  /** Eigene Tischspieler-Nummer (lokal immer 0, nur Zuschauer -1). */
  me?: number;
  /** Nur Zuschauer am Online-Tisch: wessen Karten offen liegen. */
  look?: Look;
  /** Nur Zuschauer: Auswahl dazu, steht unten am Tisch. */
  lookPicker?: ReactNode;
  act: (a: GameAction) => void;
  /** Nach dem Spiel: weiter (lokal sofort, online sobald alle bereit sind). */
  onNext: () => void;
  /** Nach dem Ende der Liste: noch so viele Runden weiterspielen (online: dafür stimmen, 0 = doch nicht). */
  onMore?: (rounds: number) => void;
  /** Online: Man hat schon „weiter“ gedrückt und wartet auf andere. */
  nextLabel?: string;
  deck: SkatDeck;
  /** Neue Liste nach dem Ende (lokal; online nicht). */
  onNew?: () => void;
  /** Spielliste öffnen (fehlt beim einzelnen Spiel). */
  onSheet?: () => void;
  /** Ein Dialog ist offen: nicht erinnern. */
  paused?: boolean;
  /** Reizhilfe öffnen (Knopf für alle, solange noch nicht gespielt wird). */
  onHelp: () => void;
  /** Knopf „💡 Tipp“ anbieten. */
  tips?: boolean;
  /** Gleich, wenn ein Tipp verlangt wird. */
  onTip?: () => void;
  /** Darf beim Reizen eine Empfehlung stehen (wenn man sie eingeschaltet hat)? Ohne Angabe wie `tips`. */
  advice?: boolean;
  /** Gegen Computer: Stärke eines Computers für das nächste Geben vormerken (Menü neben dem Namen). */
  onLevel?: (player: number, level: SkatBotLevel) => void;
  single?: SingleGame;
  /** Weitere Knöpfe nach dem Spiel (Blatt speichern, Revanche). */
  after?: ReactNode;
}

/** Der Skat-Tisch selbst: Anzeige und eigene Züge, ohne Computer und ohne Speichern. */
export function SkatBoard({ table, me = 0, look, lookPicker, act, onNext, onMore, nextLabel, deck, onNew, onSheet, onHelp, tips = false, onTip, advice = tips, onLevel, single, after, paused }: SkatBoardProps) {
  const g = table.game;
  const h = humanSeat(table, me);
  const name = useCallback((s: number) => (s === h ? 'Du' : skatName(table, s)), [h, table]);
  const prefs = useContext(PrefsCtx);
  const news = useSkatNews(g, table.session.dealsDone, h, name, deck, prefs);
  const [picked, setPicked] = useState<string[]>([]);
  // „Karte legen mit Bestätigung“: erster Tipp hebt die Karte an, zweiter legt sie.
  const [lifted, setLifted] = useState<string | null>(null);
  useEffect(() => setLifted(null), [g.actions.length]);
  const [handDeclare, setHandDeclare] = useState(false);
  useEffect(() => {
    setPicked([]);
    setHandDeclare(false);
  }, [g.phase, table.session.dealsDone, g.config.dealer]);
  const [tip, setTip] = useState<SkatTip | null>(null);
  const [thinking, setThinking] = useState(false);
  // Zählt mit jedem Zug hoch: Ein Tipp, der erst danach fertig wird, kommt zu spät und zählt nicht mehr.
  const moment = useRef(0);
  useEffect(() => {
    moment.current++;
    setTip(null);
    setThinking(false);
  }, [g.actions.length, table.session.dealsDone]);
  const askTip = () => {
    onTip?.();
    const at = moment.current;
    setThinking(true);
    void skatTip(g, h, deck).then((t) => {
      if (moment.current !== at) return;
      setTip(t);
      setThinking(false);
    });
  };

  const f = formatOf(g);
  const n = f.players;
  // Setzt der Geber aus (zu viert, Skat zu fünft mit vier Spielern), schaut er zu; unten sitzt dann Hinterhand.
  // Bei Zuschauern sitzt unten, wem sie zusehen.
  const watching = h < 0;
  const spectator = look !== undefined;
  const lookSeat = typeof look === 'number' ? humanSeat(table, look) : -1;
  const pov = (!watching ? h : lookSeat >= 0 ? lookSeat : n - 1) as Seat;
  const dealerPlays = g.config.tableSize <= n;
  const myTurn = !watching && g.turn === h;
  const lastKontra = g.kontra[g.kontra.length - 1];
  // Nach dem Ende der Liste bleibt das letzte Spiel stehen, obwohl es schon eingetragen ist.
  const feelKey = table.session.dealsDone - (table.session.finished ? 1 : 0);
  const { banner, locked } = useKontra(feelKey, g.kontra.length, lastKontra ? { text: `${name(lastKontra.seat)}: ${KONTRA_LABEL[lastKontra.level]}!`, party: lastKontra.level === 'kontra' || lastKontra.level === 'bock' ? 'kontra' : 're' } : null);
  const nudge = useTableFeel({ mine: myTurn && g.phase !== 'finished', declaring: g.phase !== 'playing', step: `${feelKey}:${g.actions.length}`, won: watching ? 0 : g.tricks.filter((t) => t.winner === h).length, events: { game: feelKey, laid: g.tricks.reduce((n, t) => n + t.plays.length, g.currentTrick?.plays.length ?? 0), tricks: g.tricks.length, over: g.phase === 'finished' }, paused });
  const legal = g.phase === 'playing' && myTurn ? legalPlays(g) : [];
  const sorted = watching ? [] : sortHand(g.hands[h]!, g.kind);
  // Bei Null zählt die 10 zwischen Bube und 9.
  const hand = prefs.sideSort === 'wert' ? sideByValue(sorted, (c) => isTrump(c, g.kind ?? 'grand'), g.kind === 'null' ? ['A', 'K', 'D', 'B', '10', '9', '8', '7'] : RANKS) : sorted;
  const others = Array.from({ length: n }, (_, i) => i).filter((s) => s !== pov);
  const canTip = tips && myTurn && g.phase !== 'finished';
  // Reizhilfe für jeden am Tisch, auch wer gerade wartet oder aussetzt (Zuschauer finden sie im Menü); bei Ramsch wird nicht gereizt.
  const beforePlay = !spectator && g.kind !== 'ramsch' && ['bidding', 'skat', 'discard', 'declare'].includes(g.phase);

  useAutoPlay({ prefs, turn: `${feelKey}:${g.actions.length - g.kontra.length}`, legal: g.phase === 'playing' ? legal.map(cardId) : [], handSize: hand.length, paused: !!paused || locked, play: (card) => act({ type: 'play', seat: h, card }) });
  const onCard = (c: Card) => {
    if (locked) return;
    if (g.phase === 'playing' && myTurn && legal.some((x) => sameCard(x, c))) {
      const id = cardId(c);
      if (prefs.confirmPlay && lifted !== id) {
        setLifted(id);
        return;
      }
      setLifted(null);
      act({ type: 'play', seat: h, card: id });
    }
    else if (g.phase === 'discard' && myTurn) {
      if (g.kind === 'ramsch' && !canSchieben(g, c)) return;
      const id = cardId(c);
      setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < f.skatSize ? [...p, id] : [...p.slice(1), id]));
    }
  };

  const ouvert = !!g.declaration?.ouvert && g.phase !== 'skat' && g.phase !== 'bidding';
  const { plays, last, showingLast } = shownTrick(g);
  const best = showingLast ? plays.findIndex((p) => p.seat === last.winner) : g.phase === 'playing' && prefs.highlightHighest ? currentWinningPlayIndex(g) : null;

  // Nur zeigen, was man selbst wissen darf: man ist selbst der Partner, oder das gerufene Ass ist gefallen.
  // Zuschauer wissen so viel wie der, dem sie zusehen; mit allen Karten sehen sie den Partner gleich.
  const partner = look === 'all' ? partnerOf(g) : knownPartner(g, spectator ? (lookSeat as Seat) : h);

  let status = '';
  if (g.phase === 'playing') {
    const who = myTurn ? 'Du bist dran' : g.turn !== null ? `${name(g.turn)} spielt …` : '';
    status = showingLast ? `Stich an ${last.winner === h ? 'dich' : name(last.winner)} (${last.eyes} Augen). ${who}` : who;
  } else if (g.phase !== 'finished' && !myTurn && g.turn !== null) status = `${name(g.turn)} überlegt …`;

  const isOpen = (s: Seat) => look === 'all' || (spectator && s === lookSeat) || (ouvert && g.soloist === s);
  // Wer alle Karten sieht, sieht auch den Skat und was gedrückt wurde.
  const openSkat = g.phase === 'finished' ? g.initialSkat : look === 'all' ? (g.skat.length ? g.skat : g.discarded) : [];
  const seatLine = (s: Seat) => (
    <>
      <span className="badges">
        <span className="badge quiet">{roleOf(g, s)}</span>
        {s === hinterhandOf(g) && dealerPlays && <span className="badge quiet">gibt</span>}
        {g.phase === 'bidding' && bidStatus(g, s) && <span className="badge said">{bidStatus(g, s)}</span>}
        {g.soloist === s && g.phase !== 'bidding' && <span className="badge lead">Alleinspieler</span>}
        {partner === s && <span className="badge lead">Partner</span>}
      </span>
      <span className="tricks">{g.tricks.filter((t) => t.winner === s).length} Stiche</span>
    </>
  );
  const handOf = (s: Seat, fan = false) =>
    isOpen(s) ? (
      <div className={fan ? 'openhand fan' : 'open-hand'} role="group" aria-label={`Karten von ${name(s)}`}>
        {sortHand(g.hands[s]!, g.kind).map((c) => (
          <span key={cardId(c)} role="img" aria-label={skatCardLabel(c, deck)}>
            <CardImg card={c} deck={deck} />
          </span>
        ))}
      </div>
    ) : (
      <div className="backs" role="img" aria-label={`${g.hands[s]!.length} Karten`}>
        {g.hands[s]!.map((_, i) => (
          <img key={i} src={backSrc()} alt="" />
        ))}
      </div>
    );

  const gameNo = Math.min(table.session.dealsDone + 1, totalDeals(table.session));
  return (
    <main className="layout skat-layout">
      <section className={`table skat${n}`} aria-label="Spieltisch">
        <KontraBanner banner={banner} />
        <div className="skat-info" aria-live="polite">
          <span>
            {single ? single.title : table.session.finished ? `Liste beendet nach ${table.session.games.length} Spielen` : `Spiel ${gameNo} von ${totalDeals(table.session)}`}
          </span>
          <UpdateHint />
          {table.next.rematch && <span>Revanche: gleiche Karten</span>}
          {!dealerPlays && (!watching || spectator) && <span>{table.session.players[table.session.dealer]?.name} gibt und setzt aus</span>}
          {g.config.bockFactor > 1 && <span className="badge kontra">Bock ×{g.config.bockFactor}</span>}
          {g.config.forceRamsch && <span className="badge">Ramschrunde</span>}
          {g.declaration && g.soloist !== null && (
            <span className="contract">
              {name(g.soloist)} {g.soloist === h ? 'spielst' : 'spielt'} {declarationLabel(g.declaration, deck)}, gereizt bis {g.bid}
              {g.config.variant === 'fuenf-alle-spielen' && g.kind !== 'null' && `, gewonnen ab ${winAtOf(g)}`}
            </span>
          )}
          {partner !== null && partner === h && g.phase !== 'finished' && <span className="contract">Du bist der Partner</span>}
          {g.kind === 'ramsch' && <span className="contract">Ramsch{g.schieben.some((x) => x.geschoben) ? `, ${g.schieben.filter((x) => x.geschoben).length}× geschoben` : ''}</span>}
          {g.kontra.map((k, i) => (
            <span key={i} className={`badge ${k.level === 'kontra' || k.level === 'bock' ? 'kontra' : 're'}`}>
              {name(k.seat)}: {KONTRA_LABEL[k.level]}
            </span>
          ))}
        </div>
        <div className="skat-pile" aria-label={openSkat.length || g.skat.length ? 'Skat' : undefined}>
          {g.phase === 'playing' && g.kind && <TrumpSign kind={g.kind} deck={deck} />}
          {openSkat.length > 0 ? (
            <>
              <span className="small">{g.phase !== 'finished' && !g.skat.length && g.pickedUp ? 'Gedrückt' : 'Skat'}</span>
              {openSkat.map((c) => (
                <span key={cardId(c)} role="img" aria-label={skatCardLabel(c, deck)}>
                  <CardImg card={c} deck={deck} />
                </span>
              ))}
            </>
          ) : g.skat.length > 0 ? (
            <>
              <span className="small">Skat</span>
              {g.skat.map((_, i) => (
                <img key={i} src={backSrc()} alt="" />
              ))}
            </>
          ) : null}
        </div>
        {others.map((s) => (
          <div key={s} className={`opp ${posOf(s, pov, n)}`}>
            <div className={`seatinfo ${g.turn === s ? 'active' : ''}`}>
              <b>{name(s)}</b>
              {onLevel && table.session.players[playerAt(table, s)]?.computer && table.levels[playerAt(table, s) - 1] && (
                <LevelMenu
                  name={name(s)}
                  level={table.levels[playerAt(table, s) - 1]!}
                  pending={table.pendingLevels?.[playerAt(table, s)]}
                  levels={SKAT_BOT_LEVELS}
                  labels={SKAT_LEVEL_LABEL}
                  hints={SKAT_LEVEL_TEXT}
                  onPick={(l) => onLevel(playerAt(table, s), l)}
                />
              )}
              {seatLine(s)}
            </div>
            {handOf(s)}
          </div>
        ))}
        <TrickZone
          plays={plays}
          showingLast={showingLast}
          best={best}
          place={(seat) => posOf(seat, pov, n)}
          name={name}
          deck={deck}
          className={TRICK_CLASS[n] ?? ''}
          status={status}
          trickNo={g.phase === 'playing' ? Math.min(g.tricks.length + 1, f.handSize) : null}
        />
        <div className={`me ${watching ? 'watching' : ''} ${nudge ? 'nudge' : ''}`}>
          {watching && (
            <>
              {!spectator && <p className="status sitout">Du gibst und setzt dieses Spiel aus.</p>}
              <div className={`seatinfo ${g.turn === pov ? 'active' : ''}`}>
                <b>{name(pov)}</b>
                {seatLine(pov)}
              </div>
              {handOf(pov, true)}
              {lookPicker && <div className="sitout">{lookPicker}</div>}
            </>
          )}
          {!watching && (
          <div className={`seatinfo ${myTurn ? 'active' : ''}`}>
            <b>Du</b>
            <span className="badges">
              <span className="badge quiet">{roleOf(g, h)}</span>
              {h === hinterhandOf(g) && dealerPlays && <span className="badge quiet">gibst</span>}
              {g.phase === 'bidding' && bidStatus(g, h) && <span className="badge said">{bidStatus(g, h).replace('sagt', 'sagst').replace('hält', 'hältst')}</span>}
              {g.soloist === h && g.phase !== 'bidding' && <span className="badge lead">Alleinspieler</span>}
              {partner === h && <span className="badge lead">Partner</span>}
            </span>
            <span className="tricks">{g.tricks.filter((t) => t.winner === h).length} Stiche</span>
          </div>
          )}
          {(canTip || beforePlay) && (
            <div className="tipbar">
              {canTip && <button disabled={thinking} onClick={askTip}>💡 Tipp</button>}
              {beforePlay && <button onClick={onHelp}>Reizhilfe</button>}
              {thinking && <span className="small">Ich rechne …</span>}
              {tip && <span className="small" role="status">{tip.text}</span>}
            </div>
          )}
          <ActionPanel table={table} me={me} spectator={spectator} act={act} onNext={onNext} onMore={onMore} nextLabel={nextLabel} endLabel={single?.endLabel} after={after} picked={picked} handDeclare={handDeclare} setHandDeclare={setHandDeclare} deck={deck} name={name} onNew={onNew} onSheet={onSheet} tips={advice} />
          {locked && myTurn && <p className="blocked">Nach der Ansage kurz gesperrt</p>}
          {!watching && <div className="hand skat-hand" role="group" aria-label="Deine Karten">
            {hand.map((c) => {
              const id = cardId(c);
              const playable = legal.some((x) => sameCard(x, c));
              const selectable = g.phase === 'discard' && myTurn && (g.kind !== 'ramsch' || canSchieben(g, c));
              const isPicked = picked.includes(id);
              const fromSkat = g.phase === 'discard' && g.initialSkat.some((x) => sameCard(x, c)) && g.kind !== 'ramsch';
              return (
                <button
                  key={id}
                  className={`card ${(playable && !locked) || selectable ? 'playable' : ''} ${lifted === id && playable ? 'lifted' : ''} ${tip?.cards.includes(id) ? 'tip' : ''} ${isPicked ? 'picked' : ''} ${g.phase === 'playing' && myTurn && !playable ? 'dim' : ''}`}
                  aria-label={`${skatCardLabel(c, deck)}${fromSkat ? ', aus dem Skat' : ''}${isPicked ? ', ausgewählt' : ''}${lifted === id && playable ? ', angehoben: noch einmal wählen zum Legen' : ''}`}
                  aria-pressed={selectable ? isPicked : undefined}
                  disabled={!playable && !selectable}
                  onClick={() => onCard(c)}
                >
                  <CardImg card={c} deck={deck} />
                  <GameCardMark card={c} deck={deck} />
                  {fromSkat && <span className="from-skat" aria-hidden="true">Skat</span>}
                </button>
              );
            })}
          </div>}
        </div>
      </section>
      <div className="sr-only" aria-live="polite" aria-relevant="additions">
        {news.map((l) => (
          <p key={l.id}>{l.text}</p>
        ))}
      </div>
    </main>
  );
}

function ActionPanel({
  table,
  me,
  spectator,
  act,
  onNext,
  onMore,
  nextLabel,
  endLabel,
  after,
  picked,
  handDeclare,
  setHandDeclare,
  deck,
  name,
  onNew,
  onSheet,
  tips,
}: {
  /** Darf beim Reizen eine Empfehlung stehen? */
  tips: boolean;
  onNew?: () => void;
  onSheet?: () => void;
  table: SkatTable;
  me: number;
  /** Nur Zuschauer: Ergebnis ansehen, aber nichts entscheiden. */
  spectator: boolean;
  act: (a: GameAction) => void;
  onNext: () => void;
  onMore?: (rounds: number) => void;
  nextLabel?: string;
  endLabel?: string;
  after?: ReactNode;
  picked: string[];
  handDeclare: boolean;
  setHandDeclare: (v: boolean) => void;
  deck: SkatDeck;
  name: (s: number) => string;
}) {
  const g = table.game;
  const f = formatOf(g);
  const h = humanSeat(table, me);
  const myTurn = h >= 0 && g.turn === h;
  const hand = g.hands[h] ?? [];

  if (g.phase === 'finished') {
    const r = g.result!;
    const mine = h >= 0 ? r.scores[h]! : null;
    const done = table.session.finished;
    return (
      <div className="panel skat-result" role="status">
        <p>
          <b>{resultText(r, name, deck)}</b>
        </p>
        {r.type === 'spiel' && (
          <p className="small">
            Spielwert {r.value}
            {r.kontraFactor > 1 ? ` (mit Kontra ×${r.kontraFactor})` : ''}
            {r.bockFactor > 1 ? ` (Bock ×${r.bockFactor})` : ''}.{mine !== null && ` Für dich: ${signed(mine)}.`}
          </p>
        )}
        {r.type === 'ramsch' && mine !== null && <p className="small">Für dich: {signed(mine)}.</p>}
        {done ? (
          <>
            <p>
              <b>Die Liste ist beendet.</b> {table.session.players.map((p, i) => `${i === me ? 'Du' : p.name} ${minus(table.session.totals[i]!)}`).join(' · ')}
            </p>
            <div className="row">
              <button className="primary" autoFocus onClick={onSheet}>
                Spielliste
              </button>
              {onNew && <button onClick={onNew}>Neue Liste</button>}
              <DoneButton />
            </div>
            {!spectator && onMore && <PlayOn compact players={table.session.players} me={me} more={table.session.more} onMore={onMore} />}
          </>
        ) : (
          <div className="row">
            {!spectator && (
              <button className="primary" autoFocus disabled={!!nextLabel} onClick={onNext}>
                {nextLabel ?? endLabel ?? (table.session.dealsDone + 1 >= totalDeals(table.session) ? 'Liste abschließen' : 'Nächstes Spiel')}
              </button>
            )}
            {onSheet && <button onClick={onSheet}>Spielliste</button>}
            {after}
          </div>
        )}
      </div>
    );
  }

  if (g.phase === 'playing') {
    if (h < 0) return null;
    const k = legalKontra(g, h);
    if (k.length === 0) return null;
    return (
      <div className="announce">
        {k.map((level) => (
          <button key={level} className={`ann ${level === 'kontra' || level === 'bock' ? 'kontra' : 're'}`} onClick={() => act({ type: 'kontra', seat: h, level })}>
            {KONTRA_LABEL[level]}
          </button>
        ))}
      </div>
    );
  }

  if (!myTurn) return null;

  if (g.phase === 'bidding') {
    const b = g.bidding;
    const est = maxBid(hand, f, partnerRule(g.config));
    const min = minBidOf(f);
    const tip =
      tips && f.variant === 'normal' && loadSkatPrefs().bidAdvice ? (
        <BidAdviceLine game={g} seat={h} />
      ) : (
        <p className="small">Schätzung für dein Blatt: {est >= min ? `bis etwa ${est}` : 'eher passen'}.</p>
      );
    if (b.awaitingAnswer) {
      return (
        <div className="panel bid-panel">
          <p>
            {name(b.sayer!)} sagt <b>{b.value}</b>. Hältst du?
          </p>
          {tip}
          <div className="row">
            <button className="primary" onClick={() => act({ type: 'hold', seat: h })}>
              Ja ({b.value})
            </button>
            <button onClick={() => act({ type: 'pass', seat: h })}>Passe</button>
          </div>
        </div>
      );
    }
    if (b.stage === 3) {
      return (
        <div className="panel bid-panel">
          <p>Die anderen haben gepasst. Möchtest du spielen?</p>
          {tip}
          <div className="row">
            <button className="primary" onClick={() => act({ type: 'bid', seat: h, value: min })}>
              Ich spiele ({min})
            </button>
            <button onClick={() => act({ type: 'pass', seat: h })}>{g.config.rules.ramsch ? 'Passe (Ramsch)' : 'Passe (neu geben)'}</button>
          </div>
        </div>
      );
    }
    return (
      <div className="panel bid-panel">
        <p>
          Du reizt {name(b.listener)}
          {b.value > 0 ? `, zuletzt ${b.value}` : ''}.
        </p>
        {tip}
        <BidChoice values={legalBids(g)} bid={(v) => act({ type: 'bid', seat: h, value: v })} pass={() => act({ type: 'pass', seat: h })} />
      </div>
    );
  }

  if (g.phase === 'skat' && !handDeclare) {
    return (
      <div className="panel">
        <p>
          Du spielst, gereizt bis <b>{g.bid}</b>. Skat aufnehmen oder Hand spielen?
        </p>
        <div className="row">
          <button className="primary" onClick={() => act({ type: 'pickup', seat: h })}>
            Skat aufnehmen
          </button>
          <button onClick={() => setHandDeclare(true)}>Hand spielen</button>
        </div>
      </div>
    );
  }

  if (g.phase === 'schieben') {
    const n = g.schieben.filter((x) => x.geschoben).length;
    return (
      <div className="panel">
        <p>
          Schieberamsch{n ? ` (schon ${n}× geschoben)` : ''}: Skat aufnehmen und {NUM_WORD[f.skatSize]} Karten weiterschieben, oder ungesehen weitergeben?
        </p>
        <div className="row">
          <button className="primary" onClick={() => act({ type: 'pickup', seat: h })}>
            Aufnehmen
          </button>
          <button onClick={() => act({ type: 'schieben', seat: h })}>Weitergeben</button>
        </div>
      </div>
    );
  }

  if (g.phase === 'discard') {
    const ramsch = g.kind === 'ramsch';
    const k = f.skatSize;
    return (
      <div className="panel">
        <p>
          {ramsch
            ? `Wähle ${NUM_WORD[k]} Karten zum Weiterschieben${g.config.rules.schiebenBuben ? '' : ` (keine ${jackName(deck)})`}.`
            : `Wähle ${NUM_WORD[k]} Karten zum Drücken. Ihre Augen zählen für dich.`}
        </p>
        <div className="row">
          <button
            className="primary"
            disabled={picked.length !== k}
            onClick={() => act({ type: 'discard', seat: h, cards: picked.slice() })}
          >
            {ramsch ? 'Schieben' : 'Drücken'} ({picked.length}/{k})
          </button>
        </div>
      </div>
    );
  }

  return <DeclarePanel g={g} h={h} act={act} deck={deck} onBack={g.phase === 'skat' ? () => setHandDeclare(false) : undefined} />;
}

function DeclarePanel({ g, h, act, deck, onBack }: { g: GameState; h: Seat; act: (a: GameAction) => void; deck: SkatDeck; onBack?: () => void }) {
  const hand = g.phase === 'skat';
  const [kind, setKind] = useState<Declaration['kind']>('grand');
  const [level, setLevel] = useState<'' | 'schneider' | 'schwarz'>('');
  const [ouvert, setOuvert] = useState(false);
  const [ruf, setRuf] = useState<Suit | null>(null);
  const calls = legalCalls(g, h, { kind, hand });
  const isNull = kind === 'null';
  const d: Declaration = {
    kind,
    hand,
    schneider: !isNull && (level !== '' || ouvert),
    schwarz: !isNull && (level === 'schwarz' || ouvert),
    ouvert,
    ...(ruf && calls.includes(ruf) ? { ruf } : {}),
  };
  const err = checkDeclaration(g, h, d);
  const cards = [...g.hands[h]!, ...g.discarded];
  const min = minimumValue(d, cards, formatOf(g).suits);
  return (
    <div className="panel declare-panel">
      <p>
        Was spielst du{hand ? ' (Hand)' : ''}? Gereizt bis <b>{g.bid}</b>.
      </p>
      <div className="row" role="group" aria-label="Spielart">
        {kindsOf(formatOf(g)).map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} className={kind === k ? 'primary' : ''} onClick={() => setKind(k)}>
            {kindName(k, deck)}
          </button>
        ))}
      </div>
      {partnerRule(g.config) &&
        (calls.length > 0 ? (
          <label className="field">
            Partner (bekommt halb so viele Punkte)
            <Select<Suit | null> value={d.ruf ?? null} options={[[null, 'keiner, ich spiele allein'], ...calls.map((s) => [s, `wer ${skatCardLabel({ suit: s, rank: 'A' }, deck)} hat`] as const)]} onChange={setRuf} />
          </label>
        ) : (
          <p className="small">{hand ? 'Hand spielt man allein.' : isNull ? 'Null spielt man allein.' : 'Du kannst kein Ass rufen und spielst allein.'}</p>
        ))}
      {(hand || isNull) && (
        <div className="row" role="group" aria-label="Zusätze">
          {hand && !isNull && (
            <Select aria-label="Ansage" value={ouvert ? 'schwarz' : level} disabled={ouvert} options={[['', 'ohne Ansage'], ['schneider', 'Schneider angesagt'], ['schwarz', 'Schwarz angesagt']]} onChange={setLevel} />
          )}
          <Check checked={ouvert} onChange={setOuvert}>ouvert (offen)</Check>
        </div>
      )}
      <p className="small">
        {isNull
          ? `Null ist ${min} wert.`
          : `Spielwert mindestens ${min}${hand ? ' (Spitzen im Skat können ihn ändern)' : ''}.`}
        {min < g.bid && <b className="re"> Das reicht nicht für {g.bid}: überreizt.</b>}
      </p>
      {err && <p className="small">{err}</p>}
      <div className="row">
        {onBack && (
          <button type="button" onClick={onBack}>
            Zurück
          </button>
        )}
        <button className="primary" disabled={!!err} onClick={() => act({ type: 'declare', seat: h, declaration: d })}>
          {declarationLabel(d, deck)} ansagen
        </button>
      </div>
    </div>
  );
}

/**
 * Reizwerte zum Sagen: die nächsten vier als Knöpfe, „Mehr …“ klappt alle übrigen auf. Mit der Einstellung
 * „Beim Reizen Zahl eintippen“ gibt es dazu ein Feld für eine beliebige Reizzahl (ungültige Zahlen werden auf
 * den nächsten erlaubten Wert gehoben, der Knopf zeigt ihn an).
 */
function BidChoice({ values, bid, pass }: { values: number[]; bid: (v: number) => void; pass: () => void }) {
  const [more, setMore] = useState(false);
  const [typed, setTyped] = useState('');
  const withInput = loadSkatPrefs().bidInput;
  const n = Number.parseInt(typed, 10);
  const target = Number.isFinite(n) ? values.find((v) => v >= n) : undefined;
  const shown = more ? values : values.slice(0, 4);
  return (
    <>
      <div className="row bid-values">
        {shown.map((v, i) => (
          <button key={v} className={i === 0 ? 'primary' : ''} onClick={() => bid(v)}>
            {v}
          </button>
        ))}
        {values.length > 4 && (
          <button aria-expanded={more} onClick={() => setMore(!more)}>
            {more ? 'Weniger' : 'Mehr …'}
          </button>
        )}
        <button onClick={pass}>Passe</button>
      </div>
      {withInput && (
        <form
          className="row bid-input"
          onSubmit={(e) => {
            e.preventDefault();
            if (target !== undefined) bid(target);
          }}
        >
          <label>
            Reizzahl{' '}
            <input type="number" inputMode="numeric" min={values[0]} max={values[values.length - 1]} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={String(values[0] ?? '')} aria-label="Reizzahl eingeben" />
          </label>
          <button type="submit" className="primary" disabled={target === undefined}>
            {target === undefined ? (typed ? 'zu hoch' : 'Sagen') : `${target} sagen`}
          </button>
          {target !== undefined && target !== n && <span className="small">{n} ist kein Reizwert, nächster ist {target}.</span>}
        </form>
      )}
    </>
  );
}
