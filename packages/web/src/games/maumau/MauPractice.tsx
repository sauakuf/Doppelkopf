/** Das Übungsspiel Mau-Mau am normalen Tisch. Es wird nicht gespeichert und zählt nicht für die Statistik. */
import { useState } from 'react';
import { PRACTICE_GAME, PracticeEnd, PracticeHint, type PracticeProps } from '../PracticeParts';
import type { SkatDeck } from '../skat/cards';
import { useBotLoop } from '../skat/useBotLoop';
import { MauBoard } from './MauBoard';
import { mauAct } from './mau-table';
import { mauMustRead, mauPracticeEnd, mauPracticeHint, mauPracticeMove, mauPracticeTable } from './practice';

/** Pause vor jedem Zug der anderen, etwas länger als im richtigen Spiel. */
const PAUSE = 1600;

export function MauPractice({ deck, tempo, paused, onExit }: PracticeProps & { deck: SkatDeck }) {
  const [table, setTable] = useState(mauPracticeTable);
  const g = table.game;
  // „Weiter“ statt „Mau!“: Dann gibt es wie am richtigen Tisch die Strafkarte.
  const [read, setRead] = useState(-1);
  const reading = mauMustRead(g) && read !== g.moves;
  useBotLoop(table, paused || reading, mauPracticeMove, (a) => setTable(mauAct(table, a)), (t) => (mauPracticeMove(t) ? PAUSE * tempo : -1));
  const { text, move } = mauPracticeHint(table, deck);
  return (
    <MauBoard
      table={table}
      act={(a) => setTable(mauAct(table, a))}
      onNext={onExit}
      deck={deck}
      single={PRACTICE_GAME}
      end={null}
      practice={{
        hint: <PracticeHint text={text} onRead={reading ? () => setRead(g.moves) : undefined} />,
        cards: move?.type === 'play' ? [move.card] : [],
        wish: move?.type === 'play' ? move.wish : undefined,
        end: g.winner !== null && (
          <PracticeEnd
            texts={mauPracticeEnd(table, deck)}
            onExit={onExit}
            onAgain={() => {
              setTable(mauPracticeTable());
              setRead(-1);
            }}
          />
        ),
      }}
    />
  );
}
