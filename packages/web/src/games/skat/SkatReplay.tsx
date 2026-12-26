/**
 * Wiederholung eines Skatspiels: Zug für Zug mit allen Karten offen (das Spiel ist ja vorbei). Grundlage ist
 * der Spielbericht, der jedes Spiel exakt nachspielbar macht.
 */
import { type ReactNode, useMemo, useState } from 'react';
import { type Card, type GameAction, type GameReport, type GameState, applyAction, cardId, createGame, parseCardId, partnerOf, sortHand } from '@doppelkopf/skat-engine';
import { Dialog } from '../../components/Dialog';
import { ReplayControls } from '../../components/ReplayControls';
import { type SkatDeck, skatCardLabel } from './cards';
import { KONTRA_LABEL, declarationLabel, resultText, roleOf } from './labels';
import { CardImg } from './SkatScreen';

/** Was die Wiederholung vom Spielbericht braucht. */
export type SkatReplaySource = Pick<GameReport, 'config' | 'actions'> & { initialHands: (Card | string)[][]; initialSkat: (Card | string)[] };

const asCard = (c: Card | string): Card => (typeof c === 'string' ? parseCardId(c) : c);

/** Alle Zwischenstände eines Spiels (Index = Zahl der ausgeführten Züge). */
export function replayStates(r: SkatReplaySource): GameState[] {
  let g = createGame(
    r.config,
    r.initialHands.map((h) => h.map(asCard)),
    r.initialSkat.map(asCard),
  );
  const out = [g];
  for (const a of r.actions) {
    g = applyAction(g, a);
    out.push(g);
  }
  return out;
}

/** Ein Zug in Worten. */
export function actionText(a: GameAction, before: GameState, name: (s: number) => string, deck: SkatDeck): string {
  const who = name(a.seat);
  const say = (du: string, er: string) => `${who} ${who === 'Du' ? du : er}`;
  switch (a.type) {
    case 'bid':
      return before.bidding.stage === 3 ? `${say('spielst', 'spielt')} (${a.value}).` : `${say('sagst', 'sagt')} ${a.value}.`;
    case 'hold':
      return `${say('hältst', 'hält')} ${before.bidding.value}.`;
    case 'pass':
      return `${say('passt', 'passt')}.`;
    case 'pickup':
      return `${say('nimmst', 'nimmt')} den Skat auf.`;
    case 'schieben':
      return `${say('schiebst', 'schiebt')} den Skat ungesehen weiter.`;
    case 'discard':
      return `${before.kind === 'ramsch' ? say('schiebst', 'schiebt') : say('drückst', 'drückt')} ${a.cards.map((c) => skatCardLabel(parseCardId(c), deck)).join(' und ')}.`;
    case 'declare':
      return `${say('sagst', 'sagt')} ${declarationLabel(a.declaration, deck)} an.`;
    case 'kontra':
      return `${say('sagst', 'sagt')} ${KONTRA_LABEL[a.level]}.`;
    case 'play':
      return `${say('legst', 'legt')} ${skatCardLabel(parseCardId(a.card), deck)}.`;
  }
}

const Cards = ({ cards, deck, kind }: { cards: readonly Card[]; deck: SkatDeck; kind: GameState['kind'] }) => (
  <div className="replay-cards">
    {sortHand(cards, kind).map((c) => (
      <span key={cardId(c)} role="img" aria-label={skatCardLabel(c, deck)}>
        <CardImg card={c} deck={deck} />
      </span>
    ))}
  </div>
);

/** `names` je Sitz (0–2) des Spiels; `below` steht unter der Wiederholung. */
export function SkatReplay({ report, names, deck, title, below, onClose }: { report: SkatReplaySource; names: readonly string[]; deck: SkatDeck; title: string; below?: ReactNode; onClose: () => void }) {
  const states = useMemo(() => {
    try {
      return replayStates(report);
    } catch {
      return null;
    }
  }, [report]);
  const [i, setI] = useState(0);
  if (!states)
    return (
      <Dialog title={title} onClose={onClose}>
        <p>Dieses Spiel lässt sich nicht nachspielen.</p>
        <div className="row end">
          <button onClick={onClose}>Schließen</button>
        </div>
      </Dialog>
    );
  const last = states.length - 1;
  const g = states[i]!;
  const name = (s: number) => names[s] ?? `Spieler ${s + 1}`;
  const said = i > 0 ? actionText(report.actions[i - 1]!, states[i - 1]!, name, deck) : 'Die Karten sind gegeben.';
  const trick = g.currentTrick?.plays.length ? g.currentTrick.plays : (g.tricks[g.tricks.length - 1]?.plays ?? []);
  const go = (n: number) => setI(Math.max(0, Math.min(last, n)));
  // Sprung zum nächsten bzw. vorigen Stich.
  const nextTrick = () => {
    for (let k = i + 1; k <= last; k++) if (states[k]!.tricks.length > g.tricks.length) return go(k);
    go(last);
  };
  const prevTrick = () => {
    for (let k = i - 1; k >= 0; k--) if (states[k]!.tricks.length < g.tricks.length || k === 0) return go(k);
  };
  return (
    <Dialog title={title} wide onClose={onClose}>
      <div className="skat-replay">
        <p className="small">
          {g.declaration && g.soloist !== null ? `${name(g.soloist)} ${name(g.soloist) === 'Du' ? 'spielst' : 'spielt'} ${declarationLabel(g.declaration, deck)}, gereizt bis ${g.bid}. ` : g.kind === 'ramsch' ? 'Ramsch. ' : ''}
          Zug {i} von {last}
        </p>
        <p role="status" className="replay-said">
          <b>{said}</b>
        </p>
        {g.hands.map((_, s) => (
          <div key={s} className={`replay-seat ${g.turn === s ? 'active' : ''}`}>
            <div className="replay-who">
              <b>{name(s)}</b> <span className="small">{roleOf(g, s)}{g.soloist === s && g.phase !== 'bidding' ? ' · Alleinspieler' : ''}{partnerOf(g) === s ? ' · Partner' : ''} · {g.tricks.filter((t) => t.winner === s).length} Stiche</span>
            </div>
            <Cards cards={g.hands[s]!} deck={deck} kind={g.kind} />
          </div>
        ))}
        <div className="replay-mid">
          <div>
            <span className="small">Skat</span>
            <Cards cards={g.skat.length ? g.skat : g.discarded} deck={deck} kind={g.kind} />
          </div>
          <div>
            <span className="small">{g.currentTrick?.plays.length ? 'Stich' : g.tricks.length ? 'Letzter Stich' : 'Stich'}</span>
            <div className="replay-cards">
              {trick.map((p) => (
                <span key={cardId(p.card)} role="img" aria-label={`${name(p.seat)}: ${skatCardLabel(p.card, deck)}`} title={name(p.seat)}>
                  <CardImg card={p.card} deck={deck} />
                </span>
              ))}
            </div>
          </div>
        </div>
        {i === last && g.result && (
          <p>
            <b>{resultText(g.result, name, deck)}</b>
          </p>
        )}
      </div>
      <ReplayControls at={i} last={last} go={go} back={prevTrick} forward={nextTrick} />
      {below}
      <div className="row end">
        <button onClick={onClose}>Schließen</button>
      </div>
    </Dialog>
  );
}
