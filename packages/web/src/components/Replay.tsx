import { useEffect, useMemo, useRef, useState } from 'react';
import { type AnnouncementReview, type CardId, type GameState, type Play, type PlayReview, type ReservationReview, type Seat, applyAction, cardId, cardLabel, createGame, parseCardId, sortHand } from '@doppelkopf/engine';
import { AnnounceLine } from './AnnounceLine';
import { ArmutLine } from './ArmutLine';
import { Badges } from './Seats';
import { POS, cardSrc } from '../table-info';
import { type GameReview, announceGain, announceMain, choiceGain, choiceMain } from '../review';
import { Check } from './Field';

/** Wartezeiten beim automatischen Abspielen (till): je Karte, und nach der letzten Karte eines Stichs (auch vor dem ersten Stich einer Armut). */
const CARD_MS = 500;
const TRICK_MS = 2000;

const NONE: AnnouncementReview[] = [];

/** Alle Zwischenstände eines Spiels: Index 0 vor der ersten Karte, danach nach jeder gelegten Karte. */
export function replaySteps(game: GameState): GameState[] {
  let s = createGame(game.config, game.initialHands);
  const steps: GameState[] = [];
  for (const a of game.actions) {
    if (a.type === 'play' && steps.length === 0) steps.push(s);
    s = applyAction(s, a);
    if (a.type === 'play') steps.push(s);
  }
  if (steps.length === 0) steps.push(s);
  return steps;
}

/** Bei der Armut getauschte Karten, je nachdem, bei wem sie zum ersten Stich liegen; null ohne mitgenommene Armut. */
export function armutSwap(game: GameState): { given: CardId[]; returned: CardId[] } | null {
  const give = game.actions.find((a) => a.type === 'armut-give');
  const back = game.actions.find((a) => a.type === 'armut-return');
  if (give?.type !== 'armut-give' || back?.type !== 'armut-return') return null;
  // Was gleich wieder zurückkam, liegt beim Armen und zählt als zurückgegeben.
  return { given: give.cards.filter((id) => !back.cards.includes(id)), returned: back.cards.slice() };
}

/** Zwischenstand vor der Karte, um die es im Tipp geht (Index in `replaySteps`); -1, wenn es sie nicht gibt. */
export function tipStep(game: GameState, seat: number, trick: number): number {
  const pos = game.tricks[trick - 1]?.plays.findIndex((p) => p.seat === seat) ?? -1;
  return pos < 0 ? -1 : (trick - 1) * 4 + pos;
}

/** Text eines Analyse-Tipps, wie im Spielbericht. */
const reviewMain = (x: PlayReview) => `${cardLabel(parseCardId(x.played))} gelegt, besser ${cardLabel(parseCardId(x.best))}`;
const reviewGain = (x: PlayReview) => `(im Schnitt etwa ${x.loss.toFixed(1).replace('.', ',')} Spielpunkte mehr)`;
const reviewText = (x: PlayReview) => `${reviewMain(x)} ${reviewGain(x)}`;

/** Tipptext zum Anzeigen: Passt er nicht in eine Zeile, rutscht die Klammer geschlossen in die nächste. */
export function ReviewLine({ x }: { x: PlayReview }) {
  return (
    <>
      <b>Stich {x.trick}:</b> {reviewMain(x)} <span className="nowrap">{reviewGain(x)}</span>
    </>
  );
}

/** Hinweis zur Spielwahl: besser ein Solo, ein anderes oder keins. */
export function ChoiceLine({ x }: { x: ReservationReview }) {
  return (
    <>
      <b>Spielwahl:</b> {choiceMain(x)} {choiceGain(x)}
    </>
  );
}

/** Tipps aus der Spielanalyse fürs Replay: undefined nicht angefragt, null wird gerechnet. */
export interface ReplayTips {
  review: GameReview | null | undefined;
  ask: () => void;
  /** Bei einer Tipp-Stelle automatisch anhalten. */
  autoPause: boolean;
  setAutoPause: (on: boolean) => void;
  /** Direkt an diese Stelle springen (Index in `replaySteps`; 0: vor der ersten Karte). */
  startStep?: number;
}

/**
 * Spiel noch einmal ansehen: alle Hände offen, Karte für Karte oder Stich für Stich vor und zurück,
 * auf Wunsch automatisch. Der Spielbericht ist solange zugeklappt.
 */
export function Replay({
  game,
  name,
  human,
  onClose,
  next,
  tips,
  back = 'Spielbericht öffnen',
  inline = false,
}: {
  game: GameState;
  name: (seat: number) => string;
  human: number;
  onClose: () => void;
  next?: { label: string; onClick: () => void };
  tips?: ReplayTips;
  /** Beschriftung des Knopfs, der das Replay schließt. */
  back?: string;
  /** Als Teil eines Dialogs statt als eigener: ohne Knöpfe zum Schließen, und es läuft nicht von selbst los. */
  inline?: boolean;
}) {
  const steps = useMemo(() => replaySteps(game), [game]);
  const last = steps.length - 1;
  const start = tips?.startStep ?? -1;
  const [k, setK] = useState(Math.max(0, start));
  const [playing, setPlaying] = useState(start < 0 && !inline);
  // Tipp-Stellen: Zwischenstand vor der Karte → Tipp.
  const tipAt = useMemo(() => {
    const m = new Map<number, PlayReview>();
    for (const x of tips?.review?.plays ?? []) {
      const i = tipStep(game, human, x.trick);
      if (i >= 0) m.set(i, x);
    }
    return m;
  }, [tips?.review, game, human]);
  // Ebenso die Hinweise zu Ansagen; an einer Stelle können mehrere stehen (Re und gleich „keine 90“).
  const announcements = tips?.review?.announcements ?? NONE;
  const isStop = (i: number) => tipAt.has(i) || announcements.some((x) => x.cardsBefore === i);
  // Hier schon einmal angehalten: beim Weiterspielen nicht gleich wieder stoppen.
  const pausedAt = useRef(start);
  // Den Tipp zeigen, solange die Karte noch nicht liegt und kurz danach (dann sieht man, was gelegt wurde).
  const tip = tipAt.get(k) ?? tipAt.get(k - 1) ?? null;
  const here = announcements.filter((x) => x.cardsBefore === k);
  const said = here.length ? here : announcements.filter((x) => x.cardsBefore === k - 1);
  // Der Hinweis zur Spielwahl gehört vor die erste Karte.
  const choice = k === 0 ? (tips?.review?.choice ?? null) : null;
  // Ebenso der Vorschlag zur Armut-Rückgabe: die besseren Karten hat man noch, die anderen liegen beim Armen.
  const armut = k === 0 && tips?.review?.armut?.best ? tips.review.armut : null;
  // Vor dem ersten Stich sind die getauschten Karten der Armut umrandet (till), in beiden Händen.
  const swapped = useMemo(() => armutSwap(game), [game]);
  const swap = k === 0 ? swapped : null;
  const swapNote = (id: string) => (swap?.given.includes(id) ? ' (bei der Armut abgegeben)' : swap?.returned.includes(id) ? ' (bei der Armut zurückgegeben)' : '');
  const markOf = (id: string, seat: number) => {
    // Der Tipp zur Rückgabe geht vor.
    if (armut?.best && seat === human && armut.best.includes(id)) return 'best';
    if (armut?.best && armut.returned.includes(id) && !armut.best.includes(id)) return 'played';
    if (swapNote(id)) return 'swap';
    if (!tip || !tipBefore || seat !== human) return undefined;
    return id === tip.best ? 'best' : id === tip.played ? 'played' : undefined;
  };
  const tipBefore = tipAt.has(k);
  const s = steps[k]!;
  // Nach der 4. Karte bleibt der fertige Stich liegen, bis die nächste Karte kommt.
  const trickDone = k > 0 && (s.currentTrick?.plays.length ?? 0) === 0;
  const shown: Play[] = trickDone ? (s.tricks.at(-1)?.plays ?? []) : (s.currentTrick?.plays ?? []);
  const winner = trickDone ? s.tricks.at(-1)!.winner : null;
  const trickNo = trickDone ? s.tricks.length : s.tricks.length + 1;

  useEffect(() => {
    if (!playing) return;
    if (k >= last) {
      setPlaying(false);
      return;
    }
    if (tips?.autoPause && isStop(k) && pausedAt.current !== k) {
      pausedAt.current = k;
      setPlaying(false);
      return;
    }
    const id = window.setTimeout(() => setK((x) => Math.min(last, x + 1)), trickDone || swap ? TRICK_MS : CARD_MS);
    return () => window.clearTimeout(id);
  }, [playing, k, last, trickDone, swap, tips?.autoPause, tipAt, announcements]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Im Dialog schließt Escape diesen, und die Leertaste drückt den Knopf, auf dem man steht.
      if (inline && (e.key === 'Escape' || e.key === ' ')) return;
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === ' ') setPlaying((p) => !p);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Nach dem Klick auf einen Tipp im Bericht darunter wieder nach oben zum Replay.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (inline && start >= 0) box.current?.scrollIntoView({ block: 'start' });
  }, [inline, start]);

  const step = (d: number) => {
    setPlaying(false);
    setK((x) => Math.max(0, Math.min(last, x + d)));
  };
  // Stichweise: zum Ende des vorigen bzw. nächsten Stichs (Stich n ist nach Karte 4n fertig).
  const jumpTrick = (d: 1 | -1) => {
    setPlaying(false);
    setK((x) => (d > 0 ? Math.min(last, (Math.floor(x / 4) + 1) * 4) : Math.max(0, (Math.ceil(x / 4) - 1) * 4)));
  };
  const toggle = () => {
    if (!playing && k >= last) setK(0);
    // Weiter ab einer Tipp-Stelle: dort nicht erneut anhalten.
    if (!playing) pausedAt.current = k;
    setPlaying((p) => !p);
  };
  const jumpTo = (i: number) => {
    if (i < 0) return;
    tips?.setAutoPause(true);
    pausedAt.current = i;
    setPlaying(false);
    setK(i);
  };

  const scheme = s.contract?.type === 'solo' ? s.contract.kind : 'karo';
  const pos = (seat: number) => POS[(seat - human + 4) % 4]!;
  return (
    <div ref={box} className={inline ? 'replay-inline' : 'scrim'}>
      <div className={inline ? 'replay' : 'dialog wide replay'} role={inline ? 'region' : 'dialog'} aria-modal={inline ? undefined : true} aria-label="Replay">
        <div className="replay-head">
          {inline ? <h3>Replay</h3> : <h2>Replay</h2>}
          <span className="small">
            {k === 0 ? 'Vor der ersten Karte' : `Stich ${trickNo}, Karte ${k} von ${last}`}
          </span>
          {!inline && (
            <span className="replay-actions">
              <button onClick={onClose}>{back}</button>
              {next && (
                <button className="primary" onClick={next.onClick}>
                  {next.label}
                </button>
              )}
            </span>
          )}
        </div>
        <div className="replay-table">
          {[0, 1, 2, 3].map((seat) => (
            <div key={seat} className={`rp-seat ${pos(seat)}${winner === seat ? ' won' : ''}`}>
              <b>{name(seat)}</b>
              {/* Rolle, Partei und Ansagen wie am Tisch; im Replay sind alle Karten offen. */}
              <Badges g={s} seat={seat as Seat} viewer={seat as Seat} />
              <div className="rp-hand" aria-label={`Karten von ${name(seat)}`}>
                {sortHand(s.hands[seat]!, scheme, s.schweine).map((c) => {
                  const id = cardId(c);
                  return <img key={id} className={markOf(id, seat)} src={cardSrc(c)} alt={cardLabel(c) + swapNote(id)} title={cardLabel(c) + swapNote(id)} />;
                })}
              </div>
            </div>
          ))}
          <div className="rp-trick" aria-label="Stich">
            {shown.map((p) => (
              <img key={cardId(p.card)} className={`${pos(p.seat)}${winner === p.seat ? ' win' : ''}`} src={cardSrc(p.card)} alt={`${name(p.seat)}: ${cardLabel(p.card)}`} />
            ))}
          </div>
        </div>
        {/* Behält danach ihren Platz, damit die Knöpfe beim Weiterklicken nicht springen. */}
        {swapped && (
          <p className="small legend" style={swap ? undefined : { visibility: 'hidden' }}>
            <span className="winbox swapbox">violetter Rahmen</span>: bei der Armut getauscht
          </p>
        )}
        {choice && (
          <p className="replay-tip">
            💡 <ChoiceLine x={choice} />
          </p>
        )}
        {armut && (
          <p className="replay-tip">
            💡 <ArmutLine x={armut} />
          </p>
        )}
        {said.map((x) => (
          <p key={x.level} className="replay-tip">
            💡 <AnnounceLine x={x} />
          </p>
        ))}
        {tip && (
          <p className="replay-tip">
            💡 <ReviewLine x={tip} />
          </p>
        )}
        <div className="row replay-controls">
          <button onClick={() => jumpTrick(-1)} disabled={k === 0} title="Stich zurück" aria-label="Stich zurück">⏮</button>
          <button onClick={() => step(-1)} disabled={k === 0} title="Karte zurück" aria-label="Karte zurück">◀</button>
          <button className="primary" onClick={toggle} aria-label={playing ? 'Pause' : 'Abspielen'}>
            {playing ? '⏸ Pause' : k >= last ? '↺ Von vorn' : '▶ Weiter'}
          </button>
          <button onClick={() => step(1)} disabled={k >= last} title="Karte vor" aria-label="Karte vor">▶</button>
          <button onClick={() => jumpTrick(1)} disabled={k >= last} title="Stich vor" aria-label="Stich vor">⏭</button>
        </div>
        {tips && (
          <div className="row replay-tips">
            {tips.review === undefined && <button onClick={tips.ask}>💡 Tipps berechnen</button>}
            {tips.review === null && <span className="small">Tipps werden gerechnet …</span>}
            {tips.review?.plays.length === 0 && <span className="small">Keine Stelle, an der eine andere Karte klar mehr gebracht hätte.</span>}
            {tips.review?.choice && (
              <button
                className={choice ? 'on' : undefined}
                onClick={() => {
                  setPlaying(false);
                  setK(0);
                }}
              >
                💡 Spielwahl
              </button>
            )}
            {tips.review?.armut?.best && (
              <button
                className={armut ? 'on' : undefined}
                onClick={() => {
                  setPlaying(false);
                  setK(0);
                }}
              >
                💡 Armut-Rückgabe
              </button>
            )}
            {announcements.map((x) => (
              <button key={`${x.cardsBefore}-${x.level}`} className={said.includes(x) ? 'on' : undefined} onClick={() => jumpTo(x.cardsBefore)} title={`${announceMain(x)} ${announceGain(x)}`}>
                💡 Ansage, Stich {x.trick}
              </button>
            ))}
            {tips.review?.plays.map((x) => (
              <button key={x.trick} className={tip === x ? 'on' : undefined} onClick={() => jumpTo(tipStep(game, human, x.trick))} title={reviewText(x)}>
                💡 Stich {x.trick}
              </button>
            ))}
            {(!!tips.review?.plays.length || announcements.length > 0) && (
              <Check checked={tips.autoPause} onChange={tips.setAutoPause}>
                Bei Tipp anhalten
              </Check>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

