/** Gespeicherte Blätter für Schafkopf. */
import { type GameAction, SCHAFKOPF_LEVELS } from '@doppelkopf/schafkopf-engine';
import { GameHands, type HandTable } from '../saved/GameHands';
import { kontraPause } from '../table-feel';
import { SchafkopfBoard, moveOf, slowTable } from './SchafkopfScreen';
import { cardSrc } from './card-src';
import { type SchafkopfTable, botDelay, lastCard } from './table';

const schafkopf: HandTable<SchafkopfTable, GameAction> = {
  kind: 'schafkopf',
  title: 'Schafkopf',
  levels: SCHAFKOPF_LEVELS,
  cardSrc,
  bot: moveOf,
  slow: slowTable,
  delay: (t, tempo, block) => kontraPause(t.game.actions, block, botDelay(t.game) * tempo),
  last: lastCard,
  board: ({ opponent: _, ...p }) => <SchafkopfBoard {...p} me={0} tips={false} onMore={() => undefined} onSheet={() => undefined} />,
};

export const SchafkopfHands = ({ onExit }: { onExit: () => void }) => <GameHands game={schafkopf} onExit={onExit} />;
