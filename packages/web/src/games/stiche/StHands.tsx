/** Gespeicherte Blätter für „Stiche ansagen“. */
import { type Action, type Card, BOT_LEVELS, cardId } from '@doppelkopf/stiche-engine';
import { faceSrc } from '../../table-info';
import { GameHands, type HandTable } from '../saved/GameHands';
import { StBoard } from './StBoard';
import { type StTable, stBotMove, stDelay, stLastCard } from './st-table';

const stiche: HandTable<StTable, Action> = {
  kind: 'stiche',
  title: 'Stiche ansagen',
  levels: BOT_LEVELS,
  cardSrc: (c: Card) => faceSrc(`${cardId(c)}-1`),
  bot: stBotMove,
  delay: (t, tempo) => (t.game.turn === null || !t.players[t.game.turn]!.computer ? -1 : stDelay(t.game) * tempo),
  last: stLastCard,
  board: ({ opponent: _, deck: __, ...p }) => <StBoard {...p} onSheet={() => undefined} end={null} />,
};

export const StHands = ({ onExit }: { onExit: () => void }) => <GameHands game={stiche} onExit={onExit} />;
