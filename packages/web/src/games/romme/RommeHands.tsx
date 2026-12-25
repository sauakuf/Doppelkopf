/** Gespeicherte Blätter für Rommé. */
import { GameHands, type HandTable } from '../saved/GameHands';
import { RommeBoard } from './RommeBoard';
import { ROMME_LEVELS } from './bot';
import type { RommeAction } from './engine';
import { type RommeTable, rommeComputerMove, rommeDelay } from './romme-table';

const romme: HandTable<RommeTable, RommeAction> = {
  kind: 'romme',
  title: 'Rommé',
  levels: ROMME_LEVELS,
  bot: rommeComputerMove,
  delay: (t, tempo) => rommeDelay(t) * tempo,
  board: ({ opponent: _, deck: __, ...p }) => <RommeBoard {...p} end={null} />,
};

export const RommeHands = ({ onExit }: { onExit: () => void }) => <GameHands game={romme} onExit={onExit} />;
