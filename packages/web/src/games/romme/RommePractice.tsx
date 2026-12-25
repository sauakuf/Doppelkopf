/** Das Übungsspiel Rommé am normalen Tisch. Es wird nicht gespeichert und zählt nicht für die Statistik. */
import { useState } from 'react';
import { PRACTICE_GAME, PracticeEnd, PracticeHint, type PracticeProps } from '../PracticeParts';
import { useBotLoop } from '../skat/useBotLoop';
import { RommeBoard } from './RommeBoard';
import { rommePracticeEnd, rommePracticeHint, rommePracticeMove, rommePracticeTable } from './practice';
import { rommeAct } from './romme-table';

/** Pause vor jedem Zug der anderen, etwas länger als im richtigen Spiel. */
const PAUSE = 1600;

export function RommePractice({ tempo, paused, onExit }: PracticeProps) {
  const [table, setTable] = useState(rommePracticeTable);
  useBotLoop(table, paused, rommePracticeMove, (a) => setTable(rommeAct(table, a)), (t) => (rommePracticeMove(t) ? PAUSE * tempo : -1));
  const { text, move } = rommePracticeHint(table);
  return (
    <RommeBoard
      table={table}
      act={(a) => setTable(rommeAct(table, a))}
      onNext={onExit}
      single={PRACTICE_GAME}
      end={null}
      practice={{
        hint: <PracticeHint text={text} />,
        cards: move?.type === 'meld' ? move.melds.flat() : move && 'card' in move ? [move.card] : [],
        end: table.game.winner !== null && <PracticeEnd texts={rommePracticeEnd(table)} onExit={onExit} onAgain={() => setTable(rommePracticeTable())} />,
      }}
    />
  );
}
