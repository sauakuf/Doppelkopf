/**
 * Wiederholung eines Skatspiels: Zug für Zug mit allen Karten offen (das Spiel ist ja vorbei). Grundlage ist
 * der Spielbericht, der jedes Spiel exakt nachspielbar macht.
 */
import { useMemo, useState } from 'react';
import { type Card, type GameAction, type GameReport, type GameState, type Seat, applyAction, cardId, createGame, hinterhandOf, mittelhandOf, parseCardId, partnerOf, sortHand, vorhandOf } from '@doppelkopf/skat-engine';
import { Dialog } from '../../components/Dialog';
import { type SkatDeck, skatCardLabel } from './cards';
import { KONTRA_LABEL, declarationLabel, resultText } from './labels';
import { CardImg } from './SkatScreen';

/** Alle Zwischenstände eines Spiels (Index = Zahl der ausgeführten Züge). */
export function replayStates(r: GameReport): GameState[] {
  let g = createGame(
    r.config,
    r.initialHands.map((h) => h.map(parseCardId)),
    r.initialSkat.map(parseCardId),
  );
  const out = [g];
  for (const a of r.actions) {
    g = applyAction(g, a);
    out.push(g);
  }
  return out;
}

function role(g: GameState, s: Seat): string {
  if (s === vorhandOf(g)) return 'Vorhand';
  if (s === mittelhandOf(g)) return 'Mittelhand';
  if (s === hinterhandOf(g)) return 'Hinterhand';
  return `${((s - vorhandOf(g) + g.hands.length) % g.hands.length) + 1}. Hand`;
}

/** Ein Zug in Worten. */
export function actionText(a: GameAction, before: GameState, name: (s: number) => string, deck: SkatDeck): string {
  const who = name(a.seat);
  switch (a.type) {
    case 'bid':
      return before.bidding.stage === 3 ? `${who} spielt (${a.value}).` : `${who} sagt ${a.value}.`;
    case 'hold':
      return `${who} hält ${before.bidding.value}.`;
    case 'pass':
      return `${who} passt.`;
    case 'pickup':
      return `${who} nimmt den Skat auf.`;
    case 'schieben':
      return `${who} schiebt den Skat ungesehen weiter.`;
    case 'discard':
      return `${who} ${before.kind === 'ramsch' ? 'schiebt' : 'drückt'} ${a.cards.map((c) => skatCardLabel(parseCardId(c), deck)).join(' und ')}.`;
    case 'declare':
      return `${who} sagt ${declarationLabel(a.declaration, deck)} an.`;
    case 'kontra':
      return `${who} sagt ${KONTRA_LABEL[a.level]}.`;
    case 'play':
      return `${who} legt ${skatCardLabel(parseCardId(a.card), deck)}.`;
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

/** `names` je Sitz (0–2) des Spiels. */
export function SkatReplay({ report, names, deck, title, onClose }: { report: GameReport; names: readonly string[]; deck: SkatDeck; title: string; onClose: () => void }) {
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
          {g.declaration && g.soloist !== null ? `${name(g.soloist)} spielt ${declarationLabel(g.declaration, deck)}, gereizt bis ${g.bid}. ` : g.kind === 'ramsch' ? 'Ramsch. ' : ''}
          Zug {i} von {last}
        </p>
        <p role="status" className="replay-said">
          <b>{said}</b>
        </p>
        {g.hands.map((_, s) => (
          <div key={s} className={`replay-seat ${g.turn === s ? 'active' : ''}`}>
            <div className="replay-who">
              <b>{name(s)}</b> <span className="small">{role(g, s)}{g.soloist === s && g.phase !== 'bidding' ? ' · Alleinspieler' : ''}{partnerOf(g) === s ? ' · Partner' : ''} · {g.tricks.filter((t) => t.winner === s).length} Stiche</span>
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
      <div className="row replay-controls" role="group" aria-label="Wiederholung steuern">
        <button onClick={() => go(0)} disabled={i === 0} aria-label="Zum Anfang">
          ⏮
        </button>
        <button onClick={prevTrick} disabled={i === 0} aria-label="Stich zurück">
          ⏪
        </button>
        <button onClick={() => go(i - 1)} disabled={i === 0} aria-label="Zug zurück">
          ◀
        </button>
        <button className="primary" onClick={() => go(i + 1)} disabled={i === last} aria-label="Nächster Zug">
          ▶
        </button>
        <button onClick={nextTrick} disabled={i === last} aria-label="Stich vor">
          ⏩
        </button>
        <button onClick={() => go(last)} disabled={i === last} aria-label="Zum Ende">
          ⏭
        </button>
      </div>
      <div className="row end">
        <button onClick={onClose}>Schließen</button>
      </div>
    </Dialog>
  );
}
