/** Der Tisch von „Stiche ansagen“: Anzeige und eigene Züge, gleich für das Spiel gegen den Computer und online. */
import { useAutoPlay } from '../../auto-play';
import { type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import {
  type Action,
  type BotLevel,
  type Card,
  type GameState,
  BOT_LEVELS,
  RANKS,
  bidSum,
  botAction,
  cardId,
  cardLabel,
  createRng,
  forbiddenBid,
  legalPlays,
  matchFinished,
  placesOf,
  sameCard,
  sortHand,
  suitLabel,
  trumpOf,
  winningIndex,
} from '@doppelkopf/stiche-engine';
import { LevelMenu } from '../../components/LevelMenu';
import { UpdateHint } from '../../components/UpdateHint';
import { bottomOf, isOpenFor } from '../../components/Watchers';
import { signed } from '../../format';
import type { Look } from '../../net/protocol';
import { PrefsCtx } from '../../prefs-context';
import { faceSrc } from '../../table-info';
import { sideByValue } from '../../sort';
import { GameCardMark } from '../GameCardMark';
import type { SingleGame } from '../single';
import type { Practice } from '../PracticeParts';
import { useTableFeel } from '../table-feel';
import { tricksText, useStNews } from './st-news';
import type { StTable } from './st-table';

export const LEVEL_LABEL: Record<BotLevel, string> = { leicht: 'Leicht', mittel: 'Mittel', schwer: 'Schwer', profi: 'Profi' };

/** Punkte mit richtigem Minuszeichen. */
export const points = (n: number): string => String(n).replace('-', '−');

export function CardImg({ card }: { card: Card }) {
  return <img src={faceSrc(`${cardId(card)}-1`)} alt="" draggable={false} />;
}

/** „1 von 2“: gemachte und angesagte Stiche, eingefärbt, sobald es genau stimmt oder zu viele sind. */
function BidBadge({ g, seat }: { g: GameState; seat: number }) {
  const bid = g.bids[seat];
  if (bid == null) return <span className="badge quiet">{g.turn === seat ? 'überlegt …' : 'noch offen'}</span>;
  const won = g.won[seat]!;
  if (g.phase === 'bidding') return <span className="badge said">sagt {bid}</span>;
  const state = won === bid ? 'hit' : won > bid ? 'over' : '';
  return (
    <span className={`badge st-bid ${state}`} aria-label={`${won} von ${bid} angesagten Stichen${state === 'over' ? ', zu viele' : ''}`}>
      {won} von {bid}
      {state === 'hit' ? ' ✓' : state === 'over' ? ' ✗' : ''}
    </span>
  );
}

export interface StBoardProps {
  table: StTable;
  /** Eigener Platz (nur Zuschauer -1). */
  me?: number;
  /** Nur Zuschauer am Online-Tisch: wessen Karten offen liegen, und die Auswahl dazu (steht unten am Tisch). */
  look?: Look;
  lookPicker?: ReactNode;
  act: (a: Action) => void;
  onNext: () => void;
  onSheet: () => void;
  /** Ein Dialog ist offen: nicht erinnern. */
  paused?: boolean;
  /** Online: Man hat schon „weiter“ gedrückt und wartet auf andere. */
  nextLabel?: string;
  /** Knopf „💡 Tipp“ anbieten. */
  tips?: boolean;
  /** Gegen Computer: Stärke für das nächste Geben vormerken. */
  onLevel?: (player: number, level: BotLevel) => void;
  /** Knöpfe nach dem Ende der Partie. */
  end: ReactNode;
  /** Weitere Knöpfe nach dem Spiel (Blatt speichern, Revanche). */
  after?: ReactNode;
  /** Ein Spiel für sich (gespeichertes Blatt): eigene Überschrift und eigener Knopf am Ende. */
  single?: SingleGame;
  /** Übungsspiel: Erklärung über der Hand, vorgeschlagene Ansage oder Karte und eigenes Ende. */
  practice?: Practice & { bid: number | null };
}

export function StBoard({ table, me = 0, look, lookPicker, act, onNext, onSheet, nextLabel, tips = false, onLevel, end, after, single, practice, paused }: StBoardProps) {
  const g = table.game;
  const n = g.hands.length;
  const prefs = useContext(PrefsCtx);
  const name = useCallback((s: number) => (s === me ? 'Du' : table.players[s]!.name), [me, table.players]);
  const gameNo = Math.min(table.history.length, table.plan.length - 1);
  const news = useStNews(g, gameNo, me, name, prefs);
  const step = `${gameNo}:${g.actions.length}`;
  // „Karte legen mit Bestätigung“: erster Tipp hebt die Karte an, zweiter legt sie.
  const [lifted, setLifted] = useState<string | null>(null);
  const [tip, setTip] = useState<Action | null>(null);
  useEffect(() => {
    setLifted(null);
    setTip(null);
  }, [step]);

  const spectator = me < 0;
  const pov = bottomOf(me, look, n);
  const myTurn = g.turn === me;
  const trump = trumpOf(g);
  const legal = myTurn ? legalPlays(g) : [];
  const others = Array.from({ length: n - 1 }, (_, i) => (pov + 1 + i) % n);
  const last = g.tricks[g.tricks.length - 1];
  const showingLast = g.current.length === 0 && !!last;
  const plays = showingLast ? last.plays : g.current;
  const best = showingLast || prefs.highlightHighest ? winningIndex(plays, trump) : null;
  const nudge = useTableFeel({ mine: myTurn, declaring: g.phase === 'bidding', step, won: g.won[me] ?? 0, events: { game: gameNo, laid: g.tricks.reduce((n, t) => n + t.plays.length, g.current.length), tricks: g.tricks.length, over: g.phase === 'finished' }, paused: paused || !!practice });
  const sorted = spectator ? [] : sortHand(g.hands[me]!, trump);
  const hand = prefs.sideSort === 'wert' ? sideByValue(sorted, (c) => c.suit === trump, RANKS) : sorted;

  /** Offene Hand für Zuschauer; bleibt zu, wenn sie nur einer anderen Person zusehen. */
  const openHand = (s: number, fan = false) =>
    spectator && isOpenFor(look, s) && (
      <div className={fan ? 'openhand fan' : 'open-hand'} role="group" aria-label={`Karten von ${name(s)}`}>
        {sortHand(g.hands[s]!, trump).map((c) => (
          <span key={cardId(c)} role="img" aria-label={cardLabel(c)}>
            <CardImg card={c} />
          </span>
        ))}
      </div>
    );

  useAutoPlay({ prefs, turn: step, legal: g.phase === 'playing' && !practice ? legal.map(cardId) : [], handSize: hand.length, paused: !!paused, play: (card) => act({ type: 'play', seat: me, card }) });
  const onCard = (c: Card) => {
    const id = cardId(c);
    if (prefs.confirmPlay && lifted !== id) return setLifted(id);
    setLifted(null);
    act({ type: 'play', seat: me, card: id });
  };

  const who = g.turn === null ? '' : myTurn ? 'Du bist dran.' : `${name(g.turn)} ${g.phase === 'bidding' ? 'sagt an' : 'überlegt'} …`;
  const status = showingLast ? `Stich an ${last.winner === me ? 'dich' : name(last.winner)}. ${who}` : who;
  const announced = g.bids.filter((b) => b !== null).length;

  return (
    <main className="layout skat-layout">
      <section className={`table stiche ${g.phase}`} aria-label="Spieltisch">
        <div className="skat-info" aria-live="polite">
          <span>{single ? single.title : matchFinished(table) ? `Partie beendet nach ${table.history.length} Spielen` : `Spiel ${gameNo + 1} von ${table.plan.length}`}</span>
          <UpdateHint />
          {table.again && <span>Revanche: gleiche Karten</span>}
          <span>
            {g.cards === 1 ? '1 Karte' : `${g.cards} Karten`}, {trump ? `Trumpf ${suitLabel(trump)}` : 'ohne Trumpf'}
          </span>
          {announced > 0 && (
            <span className="contract">
              Angesagt: {bidSum(g)} von {g.cards}
            </span>
          )}
        </div>
        <div className={`st-opps n${n - 1}`}>
          {others.map((s) => (
            <div key={s} className={`seatinfo ${g.turn === s ? 'active' : ''}`}>
              <b>{name(s)}</b>
              {onLevel && table.players[s]!.computer && <LevelMenu name={name(s)} level={table.players[s]!.level} pending={table.players[s]!.pending} levels={BOT_LEVELS} labels={LEVEL_LABEL} onPick={(l) => onLevel(s, l)} />}
              <span className="badges">
                <BidBadge g={g} seat={s} />
                {s === g.dealer && <span className="badge quiet">gibt</span>}
              </span>
              <span className="tricks">{points(table.totals[s]!)} Punkte</span>
              {openHand(s)}
            </div>
          ))}
        </div>
        <div className="trickzone">
          <div className="st-mid">
            <div className="st-trump">
              {g.trumpCard ? (
                <span role="img" aria-label={`Trumpfkarte: ${cardLabel(g.trumpCard)}`}>
                  <CardImg card={g.trumpCard} />
                </span>
              ) : null}
              <span className="small">{trump ? `Trumpf ${suitLabel(trump)}` : 'Ohne Trumpf'}</span>
            </div>
            <div className={`st-trick n${n} ${showingLast ? 'done' : ''}`} role="group" aria-label={showingLast ? 'Letzter Stich' : 'Stich'}>
              {[...others, pov].map((s) => {
                const i = plays.findIndex((p) => p.seat === s);
                const p = plays[i];
                return (
                  <div key={s} className="st-slot">
                    {p ? (
                      <span key={cardId(p.card)} role="img" className={`tc ${i === best ? 'best' : ''}`} aria-label={`${name(s)}: ${cardLabel(p.card)}${i === best ? (showingLast ? ', gewinnt den Stich' : ', liegt vorn') : ''}`}>
                        <CardImg card={p.card} />
                        <GameCardMark card={p.card} />
                      </span>
                    ) : (
                      <span className="st-empty" />
                    )}
                    <span className="small">{name(s)}</span>
                  </div>
                );
              })}
            </div>
          </div>
          <p className="status">
            {status}
            {g.phase === 'playing' && <span className="trickno"> Stich {Math.min(g.tricks.length + 1, g.cards)}</span>}
          </p>
        </div>
        <div className={`me ${spectator ? 'watching' : ''} ${nudge ? 'nudge' : ''}`}>
          {practice?.hint}
          <div className="st-mine">
            <div className={`seatinfo ${g.turn === pov ? 'active' : ''}`}>
              <b>{name(pov)}</b>
              <span className="badges">
                {(g.bids[pov] !== null || !myTurn) && <BidBadge g={g} seat={pov} />}
                {pov === g.dealer && <span className="badge quiet">{spectator ? 'gibt' : 'gibst'}</span>}
              </span>
              <span className="tricks">{points(table.totals[pov]!)} Punkte</span>
            </div>
            {tips && myTurn && (
              <div className="tipbar">
                <button onClick={() => setTip(botAction(g, me, 'schwer', createRng(g.actions.length + 1)))}>💡 Tipp</button>
                {tip && (
                  <span className="small" role="status">
                    {tip.type === 'bid' ? `Ich würde ${tricksText(tip.tricks)} ansagen.` : `Ich würde ${cardLabel(legal.find((c) => cardId(c) === tip.card) ?? legal[0]!)} legen.`}
                  </span>
                )}
              </div>
            )}
          </div>
          {g.phase === 'bidding' && myTurn && <BidPanel g={g} me={me} act={act} tip={tip?.type === 'bid' ? tip.tricks : (practice?.bid ?? null)} />}
          {g.scores && <ResultPanel table={table} me={me} name={name} onNext={onNext} onSheet={onSheet} nextLabel={nextLabel} end={end} after={after} single={single} practiceEnd={practice?.end} />}
          {openHand(pov, true)}
          {spectator && <div className="sitout">{lookPicker}</div>}
          {!spectator && <div className="hand skat-hand" role="group" aria-label="Deine Karten">
            {hand.map((c) => {
              const id = cardId(c);
              const playable = legal.some((x) => sameCard(x, c));
              const up = lifted === id && playable;
              return (
                <button
                  key={id}
                  className={`card ${playable ? 'playable' : ''} ${up ? 'lifted' : ''} ${(tip?.type === 'play' && tip.card === id) || practice?.cards.includes(id) ? 'tip' : ''} ${g.phase === 'playing' && myTurn && !playable ? 'dim' : ''}`}
                  aria-label={`${cardLabel(c)}${up ? ', angehoben: noch einmal tippen zum Legen' : ''}`}
                  disabled={!playable}
                  onClick={() => onCard(c)}
                >
                  <CardImg card={c} />
                  <GameCardMark card={c} />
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

function BidPanel({ g, me, act, tip }: { g: GameState; me: number; act: (a: Action) => void; tip: number | null }) {
  const no = forbiddenBid(g);
  const lead = (g.dealer + 1) % g.hands.length === me;
  return (
    <div className="panel declare-panel">
      <p>
        <b>Wie viele Stiche machst du?</b>
        {lead && ' Du spielst aus.'}
      </p>
      <div className="row st-bids" role="group" aria-label="Stiche ansagen">
        {Array.from({ length: g.cards + 1 }, (_, b) => (
          <button key={b} className={tip === b ? 'primary' : ''} disabled={b === no} aria-label={`${tricksText(b)} ansagen`} onClick={() => act({ type: 'bid', seat: me, tricks: b })}>
            {b}
          </button>
        ))}
      </div>
      {no !== null && <p className="small">Du sagst zuletzt an. {no} geht nicht, denn die Ansagen dürfen zusammen nicht {g.cards} ergeben.</p>}
    </div>
  );
}

function ResultPanel({ table, me, name, onNext, onSheet, nextLabel, end, after, single, practiceEnd }: Pick<StBoardProps, 'table' | 'onNext' | 'onSheet' | 'nextLabel' | 'end' | 'after' | 'single'> & { practiceEnd?: ReactNode; me: number; name: (s: number) => string }) {
  const g = table.game;
  const over = matchFinished(table);
  // Nach dem Eintragen steckt das Spiel schon im Stand.
  const totals = table.totals.map((t, i) => t + (over ? 0 : g.scores![i]!));
  const places = placesOf(totals);
  const first = totals.flatMap((_, i) => (places[i] === 1 ? [i] : []));
  const watching = me < 0;
  const hit = g.bids[me] === g.won[me];
  const order = over ? totals.map((_, i) => i).sort((a, b) => totals[b]! - totals[a]!) : totals.map((_, i) => (Math.max(0, me) + i) % totals.length);
  return (
    <div className="panel skat-result st-result" role="status">
      <p>
        <b>
          {over
            ? first.length > 1
              ? `Gleichstand: ${first.map(name).join(' und ')} gewinnen die Partie.`
              : `${name(first[0]!)} ${first[0] === me ? 'gewinnst' : 'gewinnt'} die Partie.`
            : watching
              ? 'Spiel beendet.'
            : hit
              ? `Genau getroffen! ${signed(g.scores![me]!)} Punkte für dich.`
              : `Daneben: ${g.bids[me]} angesagt, ${g.won[me]} gemacht. ${g.scores![me] ? `${signed(g.scores![me]!)} Punkte` : 'Keine Punkte'} für dich.`}
        </b>
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">{over ? 'Platz' : ''}</th>
            {!over && <th scope="col">Stiche</th>}
            {!over && <th scope="col">Punkte</th>}
            <th scope="col">Stand</th>
          </tr>
        </thead>
        <tbody>
          {order.map((s) => (
            <tr key={s} className={s === me ? 'mine' : ''}>
              <th scope="row">
                {over && `${places[s]}. `}
                {name(s)}
              </th>
              {!over && (
                <td>
                  {g.won[s]} von {g.bids[s]} {g.won[s] === g.bids[s] ? '✓' : '✗'}
                </td>
              )}
              {!over && <td>{signed(g.scores![s]!)}</td>}
              <td>
                <b>{points(totals[s]!)}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {practiceEnd ? (
        practiceEnd
      ) : over ? (
        <>
          {end}
          <div className="row">
            <button onClick={onSheet}>Punkteblatt</button>
          </div>
        </>
      ) : (
        <div className="row">
          {!watching && (
            <button className="primary" autoFocus disabled={!!nextLabel} onClick={onNext}>
              {nextLabel ?? single?.endLabel ?? (table.history.length + 1 >= table.plan.length ? 'Partie abschließen' : 'Nächstes Spiel')}
            </button>
          )}
          {!single && <button onClick={onSheet}>Punkteblatt</button>}
          {after}
        </div>
      )}
    </div>
  );
}
