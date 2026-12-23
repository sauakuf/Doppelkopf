/** Das Übungsspiel „Stiche ansagen“ am normalen Tisch. Es wird nicht gespeichert und zählt nicht für die Statistik. */
import { useState } from 'react';
import { PRACTICE_GAME, PracticeEnd, PracticeHint, type PracticeProps } from '../PracticeParts';
import { useBotLoop } from '../skat/useBotLoop';
import { StBoard } from './StBoard';
import { stMustRead, stPracticeEnd, stPracticeHint, stPracticeMove, stPracticeTable } from './practice';
import { stAct, stDelay } from './st-table';

export function StPractice({ tempo, paused, onExit }: PracticeProps) {
  const [table, setTable] = useState(stPracticeTable);
  const g = table.game;
  // Erst weiter, wenn die Erklärung zum letzten Stich gelesen ist.
  const [read, setRead] = useState(0);
  const reading = stMustRead(g) && read < g.tricks.length;
  useBotLoop(table, paused || reading, stPracticeMove, (a) => setTable(stAct(table, a)), (t) => (stPracticeMove(t) ? stDelay(t.game) * 1.5 * tempo : -1));
  const { text, move } = stPracticeHint(table);
  return (
    <StBoard
      table={table}
      act={(a) => setTable(stAct(table, a))}
      onNext={onExit}
      onSheet={() => undefined}
      single={PRACTICE_GAME}
      end={null}
      practice={{
        hint: <PracticeHint text={text} onRead={reading ? () => setRead(g.tricks.length) : undefined} />,
        cards: move?.type === 'play' ? [move.card] : [],
        bid: move?.type === 'bid' ? move.tricks : null,
        end: g.scores && (
          <PracticeEnd
            texts={stPracticeEnd(table)}
            onExit={onExit}
            onAgain={() => {
              setTable(stPracticeTable());
              setRead(0);
            }}
          />
        ),
      }}
    />
  );
}
