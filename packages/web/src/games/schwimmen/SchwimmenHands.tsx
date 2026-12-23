/** Gespeicherte Blätter für Schwimmen. */
import { GameHands, type HandTable } from '../saved/GameHands';
import { SchwimmenBoard } from './SchwimmenBoard';
import { type Action, type Match, BOT_LEVELS } from './engine';
import { botDelay, botMove } from './table';

const schwimmen: HandTable<Match, Action> = {
  kind: 'schwimmen',
  title: 'Schwimmen',
  levels: BOT_LEVELS,
  bot: botMove,
  delay: (m, tempo) => botDelay(m) * tempo,
  board: ({ opponent: _, table, ...p }) => <SchwimmenBoard {...p} m={table} me={0} />,
};

export const SchwimmenHands = ({ onExit }: { onExit: () => void }) => <GameHands game={schwimmen} onExit={onExit} />;
