/** Das Übungsspiel Schwimmen am normalen Tisch. Es wird nicht gespeichert und zählt nicht für die Statistik. */
import { useState } from 'react';
import { PRACTICE_GAME, PracticeEnd, PracticeHint, type PracticeProps } from '../PracticeParts';
import type { SkatDeck } from '../skat/cards';
import { useBotLoop } from '../skat/useBotLoop';
import { SchwimmenBoard } from './SchwimmenBoard';
import { applyAction } from './engine';
import { schwimmenPracticeEnd, schwimmenPracticeHint, schwimmenPracticeMatch, schwimmenPracticeMove } from './practice';

/** Pause vor jedem Zug der anderen, etwas länger als im richtigen Spiel. */
const PAUSE = 2200;

export function SchwimmenPractice({ deck, tempo, paused, onExit }: PracticeProps & { deck: SkatDeck }) {
  const [m, setM] = useState(schwimmenPracticeMatch);
  useBotLoop(m, paused, schwimmenPracticeMove, (a) => setM(applyAction(m, a)), (s) => (schwimmenPracticeMove(s) ? PAUSE * tempo : -1));
  const { text, move } = schwimmenPracticeHint(m, deck);
  return (
    <SchwimmenBoard
      m={m}
      me={0}
      deck={deck}
      act={(a) => setM(applyAction(m, a))}
      onNext={onExit}
      single={PRACTICE_GAME}
      practice={{
        hint: <PracticeHint text={text} />,
        cards: move?.type === 'swap' ? [move.hand, move.middle] : [],
        other: move?.type === 'other',
        end: m.round.result && <PracticeEnd texts={schwimmenPracticeEnd(m)} onExit={onExit} onAgain={() => setM(schwimmenPracticeMatch())} />,
      }}
    />
  );
}
