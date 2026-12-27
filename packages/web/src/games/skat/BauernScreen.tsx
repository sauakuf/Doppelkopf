import { useAutoPlay } from '../../auto-play';
import { DoneButton } from '../../components/StartPage';
import { AfterGame } from '../../components/AfterGame';
import { bauernHand, partyRound } from '../saved/from-table';
import { NeueErfolgeButton } from '../../components/NeueErfolge';
import { type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { useRoundLog } from '../../erfolge-log';
import {
  type BauernAction,
  type BauernKind,
  type BauernSeat,
  type Card,
  type Stack,
  BAUERN_BOT_LEVELS,
  bauernVorhand,
  bauernWinningIndex,
  cardId,
  legalBauernDeclarations,
  legalBauernKontra,
  legalBauernPlays,
  otherBauernSeat,
  sameCard,
} from '@doppelkopf/skat-engine';
import { UpdateHint } from '../../components/UpdateHint';
import { PrefsCtx } from '../../prefs-context';
import { useSpeaking } from '../../speech';
import { backSrc } from '../../table-info';
import { GameCardMark } from '../GameCardMark';
import { KontraBanner } from '../KontraBanner';
import { kontraPause, useKontra, useTableFeel, useTableNews } from '../table-feel';
import { bauernNews } from './bauern-news';
import { type SkatDeck, skatCardLabel } from './cards';
import { bauernResultText, kindName, minus } from './labels';
import { type BauernTable, BAUERN_BOT_NAME, BAUERN_MORE_GAMES, bauernAct, bauernCanRematch, bauernDelay, bauernFinished, bauernLastCard, bauernNextGame, bauernPlayOn, queueBauernLevel } from './skat-table';
import { BAUERN_LEVEL_LABEL, rememberBauernLevel } from './SkatSetup';
import { LevelMenu } from '../../components/LevelMenu';
import { CardImg } from './SkatScreen';
import { TipBar, useTip } from '../TipBar';
import { bauernTip } from './bauern-tips';
import { TrickZone, shownTrick } from './TrickZone';
import type { SingleGame } from '../single';
import { computerMove } from '../../bot-client';
import { isSlowTable } from '../computer-move';
import { useBotLoop, useLastCard } from './useBotLoop';
import { Select } from '../../components/Field';
import { signed } from '../../format';

/** Vor der Ansage sind nur die ersten vier offenen Karten jedes Spielers ausgeteilt. */
const visibleTop = (g: BauernTable['game'], i: number): boolean => g.phase !== 'declare' || i < 4;

function StackView({ st, show, deck, onPlay, playable, dim, lifted, tip }: { st: Stack; show: boolean; deck: SkatDeck; onPlay?: () => void; playable?: boolean; dim?: boolean; lifted?: boolean; tip?: boolean }) {
  const open = st.top ?? (st.bottomOpen ? st.bottom : null);
  const label = open && show ? `${skatCardLabel(open, deck)}${lifted ? ', angehoben: noch einmal wählen zum Legen' : ''}` : st.bottom || st.top ? 'verdeckt' : 'leer';
  return (
    <div className="stack">
      {st.bottom && (st.top || !st.bottomOpen) && <img className="under" src={backSrc()} alt="" />}
      {open &&
        (onPlay ? (
          <button className={`card ${playable ? 'playable' : dim ? 'dim' : ''} ${lifted ? 'lifted' : ''} ${tip ? 'tip' : ''}`} disabled={!playable} aria-label={label} onClick={onPlay}>
            {show ? <CardImg card={open} deck={deck} /> : <img src={backSrc()} alt="" />}
            {show && <GameCardMark card={open} deck={deck} />}
          </button>
        ) : (
          <span role="img" aria-label={label} className="card">
            {show ? <CardImg card={open} deck={deck} /> : <img src={backSrc()} alt="" />}
            {show && <GameCardMark card={open} deck={deck} />}
          </span>
        ))}
    </div>
  );
}

/** Bauernskat gegen den Computer an diesem Gerät. */
export function BauernScreen({ table, setTable, deck, paused, tempo = 1, tips, onNew }: { tips?: boolean; table: BauernTable; setTable: (t: BauernTable) => void; deck: SkatDeck; paused: boolean; tempo?: number; onNew: () => void }) {
  const prefs = useContext(PrefsCtx);
  const speaking = useSpeaking();
  // Mit „Vorlesen“ und „Computer warten“: erst weiter, wenn fertig vorgelesen ist.
  const waiting = paused || (prefs.speech && prefs.speechWait && speaking);
  // Neue Stärke gilt erst ab dem nächsten Geben und bleibt für die nächste Partie.
  const changeLevel = (l: BauernTable['level']) => {
    setTable(queueBauernLevel(table, l));
    rememberBauernLevel(l);
  };
  useBotLoop(table, waiting, (t) => computerMove('bauernskat', t), (a) => setTable(bauernAct(table, a)), (t) => kontraPause(t.game.actions, prefs.blockSeconds, bauernDelay(t.game) * tempo), (t) => isSlowTable('bauernskat', t));
  useRoundLog(table.history.length, null);
  useLastCard(table, waiting, bauernLastCard, (a) => setTable(bauernAct(table, a)));
  return (
    <BauernBoard
      table={table}
      paused={paused}
      opponent={BAUERN_BOT_NAME}
      act={(a) => setTable(bauernAct(table, a))}
      onNext={() => setTable(bauernNextGame(table))}
      deck={deck}
      tips={tips}
      opponentTools={<LevelMenu name={BAUERN_BOT_NAME} level={table.level} pending={table.pendingLevel} levels={BAUERN_BOT_LEVELS} labels={BAUERN_LEVEL_LABEL} onPick={changeLevel} />}
      after={<AfterGame hand={bauernHand(table, 0, deck)} round={partyRound(table)} me={0} name={() => BAUERN_BOT_NAME} onRematch={bauernCanRematch(table) ? () => setTable(bauernNextGame(table, true)) : undefined} />}
      end={<PlayOnAlone onNew={onNew} onMore={(n) => setTable(bauernPlayOn(table, n))} />}
    />
  );
}

export interface BauernBoardProps {
  table: BauernTable;
  /** Eigener Sitz (liegt unten). */
  me?: BauernSeat;
  /** Name des Gegners. */
  opponent: string;
  /** Man schaut nur zu: Wer unten sitzt (`me`). */
  watched?: string;
  act: (a: BauernAction) => void;
  onNext: () => void;
  /** Online: Man hat schon „weiter“ gedrückt und wartet auf den anderen. */
  nextLabel?: string;
  /** Online: Nach der Ansage wartet die erste Karte kurz, falls der Gegner Kontra sagt. */
  kontraWait?: boolean;
  deck: SkatDeck;
  /** Knopf „💡 Tipp“ anbieten. */
  tips?: boolean;
  /** Ein Dialog ist offen: nicht erinnern. */
  paused?: boolean;
  opponentTools?: ReactNode;
  /** Knöpfe nach dem Ende der Partie. */
  end?: ReactNode;
  /** Weitere Knöpfe nach dem Spiel (Blatt speichern, Revanche). */
  after?: ReactNode;
  /** Ein Spiel für sich (gespeichertes Blatt): eigene Überschrift und eigener Knopf am Ende. */
  single?: SingleGame;
}

/** Der Tisch selbst: Anzeige und eigene Züge, ohne Computer und ohne Speichern. */
export function BauernBoard({ table, me = 0, opponent, watched, act, onNext, nextLabel, kontraWait = false, deck, tips = false, opponentTools, end, after, single, paused }: BauernBoardProps) {
  const g = table.game;
  const other = otherBauernSeat(me);
  const name = useCallback((s: number) => (s === me ? (watched ?? 'Du') : opponent), [me, opponent, watched]);
  const watching = watched !== undefined;
  const myTurn = !watching && g.turn === me;
  const legal = myTurn && !kontraWait ? legalBauernPlays(g) : [];
  const { plays, last, showingLast } = shownTrick(g);
  const prefs = useContext(PrefsCtx);
  // Nach dem Ende der Partie bleibt das letzte Spiel stehen, obwohl es schon eingetragen ist.
  const gameNo = table.history.length - (bauernFinished(table) ? 1 : 0);
  const step = `${gameNo}:${g.actions.length}`;
  const news = useTableNews(g, gameNo, g.actions.length, (before) => bauernNews(g, before?.actions.length ?? 0, watching ? -1 : me, name, deck), prefs);
  const nudge = useTableFeel({ mine: myTurn && !kontraWait && !bauernFinished(table), declaring: g.phase === 'declare', step, won: watching ? 0 : g.tricks.filter((t) => t.winner === me).length, events: { game: gameNo, laid: g.tricks.reduce((n, t) => n + t.plays.length, g.currentTrick?.plays.length ?? 0), tricks: g.tricks.length, over: g.phase === 'finished' }, paused });
  // Kontra sagt immer der Gegner des Ansagers, Re der Ansager selbst.
  const level = g.kontra[g.kontra.length - 1];
  const caller = level && g.declarer !== null ? name(level === 'kontra' ? otherBauernSeat(g.declarer) : g.declarer) : '';
  const { banner, locked } = useKontra(gameNo, g.kontra.length, level ? { text: `${caller}: ${level === 'kontra' ? 'Kontra' : 'Re'}!`, party: level } : null);
  const [tip, setTip] = useTip<BauernAction>(step);
  // „Karte legen mit Bestätigung“: erster Tipp hebt die Karte an, zweiter legt sie.
  const [lifted, setLifted] = useState<string | null>(null);
  useEffect(() => setLifted(null), [step]);
  useAutoPlay({ prefs, turn: `${gameNo}:${g.actions.length - g.kontra.length}`, legal: g.phase === 'playing' ? legal.map(cardId) : [], handSize: bauernLastCard(table, me) ? 1 : 2, paused: !!paused || locked, play: (card) => act({ type: 'play', seat: me, card }) });
  const play = (c: Card) => {
    const id = cardId(c);
    if (prefs.confirmPlay && lifted !== id) return setLifted(id);
    act({ type: 'play', seat: me, card: id });
  };

  let status = '';
  if (g.phase === 'playing') status = showingLast ? `Stich an ${last.winner === me ? (watched ?? 'dich') : opponent} (${last.eyes} Augen). ` : '';
  if (watching) {
    if (g.turn !== null) status += kontraWait ? `${name(otherBauernSeat(g.turn))} kann noch Kontra sagen …` : `${name(g.turn)} überlegt …`;
  } else if (g.phase !== 'finished') status += myTurn ? (g.phase === 'declare' ? 'Du sagst an.' : kontraWait ? `${opponent} kann noch Kontra sagen …` : 'Du bist dran.') : kontraWait ? 'Du kannst jetzt noch Kontra sagen.' : `${opponent} überlegt …`;

  const contract = g.kind ? (g.kind === 'ramsch' ? 'Ramsch' : `${name(g.declarer!)} ${g.declarer === me && !watching ? 'spielst' : 'spielt'} ${kindName(g.kind as BauernKind, deck)}`) : '';
  return (
    <main className="layout skat-layout">
      <section className="table bauern" aria-label="Spieltisch">
        <KontraBanner banner={banner} />
        <div className="skat-info" aria-live="polite">
          <span>
            {single ? single.title : bauernFinished(table) ? `Partie beendet nach ${table.history.length} Spielen` : `Spiel ${table.history.length + 1}${table.games ? ` von ${table.games}` : ''}`}
          </span>
          <UpdateHint />
          {table.again && <span>Revanche: gleiche Karten</span>}
          {!single && (
            <span>
              Stand: {name(me)} {minus(table.totals[me])} · {opponent} {minus(table.totals[other])}
            </span>
          )}
          {contract && <span className="contract">{contract}</span>}
          {g.kontra.map((k, i) => (
            <span key={i} className={`badge ${k === 'kontra' ? 'kontra' : 're'}`}>
              {k === 'kontra' ? 'Kontra' : 'Re'}
            </span>
          ))}
        </div>
        <div className="opp top">
          <div className={`seatinfo ${g.turn === other ? 'active' : ''}`}>
            <b>{opponent}</b>
            {opponentTools}
            <span className="badges">{bauernVorhand(g) === other && <span className="badge quiet">Vorhand</span>}</span>
            <span className="tricks">{g.tricks.filter((t) => t.winner === other).length} Stiche</span>
          </div>
          <div className="stacks" aria-label={`Stapel von ${opponent}`}>
            {g.stacks[other]!.map((st, i) => (
              <StackView key={i} st={st} show={visibleTop(g, i)} deck={deck} />
            ))}
          </div>
        </div>
        <TrickZone
          plays={plays}
          showingLast={showingLast}
          best={showingLast ? plays.findIndex((p) => p.seat === last.winner) : prefs.highlightHighest && g.phase === 'playing' ? bauernWinningIndex(g) : null}
          place={(seat) => (seat === me ? 'bottom' : 'top')}
          name={name}
          deck={deck}
          className="two"
          status={status}
          trickNo={g.phase === 'playing' ? Math.min(g.tricks.length + 1, 16) : null}
        />
        <div className={`me ${watching ? 'watching' : ''} ${nudge ? 'nudge' : ''}`}>
          <BauernPanel watching={watching} table={table} me={me} act={act} onNext={onNext} nextLabel={nextLabel} deck={deck} name={name} end={end} after={after} endLabel={single?.endLabel} />
          {tips && myTurn && !kontraWait && <TipBar tip={tip} onAsk={() => setTip(bauernTip(g, me, deck))} />}
          <div className="stacks mine" role="group" aria-label={watching ? `Stapel von ${watched}` : 'Deine Stapel'}>
            {g.stacks[me]!.map((st, i) => {
              const open = st.top ?? (st.bottomOpen ? st.bottom : null);
              const playable = !locked && !!open && legal.some((c: Card) => sameCard(c, open));
              return (
                <StackView
                  key={i}
                  st={st}
                  show={visibleTop(g, i)}
                  deck={deck}
                  playable={playable}
                  dim={g.phase === 'playing' && myTurn && !kontraWait && !locked && !playable}
                  tip={!!open && !!tip?.cards.includes(cardId(open))}
                  lifted={playable && lifted === cardId(open)}
                  onPlay={watching ? undefined : () => playable && open && play(open)}
                />
              );
            })}
          </div>
          <div className={`seatinfo ${g.turn === me ? 'active' : ''}`}>
            <b>{name(me)}</b>
            <span className="badges">{bauernVorhand(g) === me && <span className="badge quiet">Vorhand</span>}</span>
            <span className="tricks">{g.tricks.filter((t) => t.winner === me).length} Stiche</span>
          </div>
          {watching && <div className="sitout">Du schaust zu und siehst dieselben Karten wie die beiden am Tisch.</div>}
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

/** Nach dem Ende der Partie gegen den Computer: neue Partie oder gleich weiterspielen. */
function PlayOnAlone({ onNew, onMore }: { onNew: () => void; onMore: (games: number) => void }) {
  const [more, setMore] = useState(6);
  return (
    <div className="row">
      <NeueErfolgeButton />
      <button className="primary" autoFocus onClick={onNew}>
        Neue Partie
      </button>
      <DoneButton />
      <label>
        Noch{' '}
        <Select aria-label="Weitere Spiele" value={more} options={BAUERN_MORE_GAMES.map((n) => [n, `${n} Spiele`])} onChange={setMore} />
      </label>
      <button onClick={() => onMore(more)}>Doch weiterspielen</button>
    </div>
  );
}

function BauernPanel({ table, me, watching, act, onNext, nextLabel, deck, name, end, after, endLabel }: Pick<BauernBoardProps, 'table' | 'act' | 'onNext' | 'nextLabel' | 'deck' | 'end' | 'after'> & { endLabel?: string; watching: boolean; me: BauernSeat; name: (s: number) => string }) {
  const g = table.game;
  const other = otherBauernSeat(me);
  if (bauernFinished(table)) {
    const a = table.totals[me];
    const b = table.totals[other];
    return (
      <div className="panel skat-result" role="status">
        <p>
          <b>{a > b ? (watching ? `${name(me)} gewinnt die Partie` : 'Du gewinnst die Partie') : a < b ? `${name(other)} gewinnt die Partie` : 'Unentschieden'}: {minus(a)} zu {minus(b)}.</b>
        </p>
        {end}
      </div>
    );
  }
  if (g.phase === 'finished') {
    const r = g.result!;
    const over = table.games > 0 && table.history.length + 1 >= table.games;
    return (
      <div className="panel skat-result" role="status">
        <p>
          <b>{bauernResultText(r, name, deck)}</b>
        </p>
        <p className="small">{watching ? `${name(me)}: ${signed(r.scores[me])} · ${name(other)}: ${signed(r.scores[other])}` : `Für dich: ${signed(r.scores[me])}`}.</p>
        {!watching && (
          <div className="row">
            <button className="primary" autoFocus disabled={!!nextLabel} onClick={onNext}>
              {nextLabel ?? endLabel ?? (over ? 'Partie abschließen' : 'Nächstes Spiel')}
            </button>
            {after}
          </div>
        )}
      </div>
    );
  }
  if (watching) return null;
  if (g.phase === 'playing') {
    const k = legalBauernKontra(g, me);
    if (!k.length) return null;
    return (
      <div className="announce">
        {k.map((level) => (
          <button key={level} className={`ann ${level === 'kontra' ? 'kontra' : 're'}`} onClick={() => act({ type: 'kontra', seat: me, level })}>
            {level === 'kontra' ? 'Kontra' : 'Re'}
          </button>
        ))}
      </div>
    );
  }
  if (g.turn !== me) return null;
  return (
    <div className="panel declare-panel">
      <p>{g.passed.length ? `${name(other)} hat gepasst. ` : ''}Was spielst du? Du siehst erst vier deiner Karten.</p>
      <div className="row" role="group" aria-label="Spielart">
        {legalBauernDeclarations(g).map((k) => (
          <button key={k} onClick={() => act({ type: 'declare', seat: me, kind: k })}>
            {kindName(k, deck)}
          </button>
        ))}
        {g.config.rules.passen && <button onClick={() => act({ type: 'pass', seat: me })}>Passe</button>}
      </div>
    </div>
  );
}
