/** Gespeicherte Blätter für Mau-Mau. */
import { computerMove } from '../../bot-client';
import { GameHands, type HandTable } from '../saved/GameHands';
import { MauBoard } from './MauBoard';
import { MAU_LEVELS } from './bot';
import type { MauAction } from './engine';
import { MAU_COMPUTER, type MauTable, mauDelay } from './mau-table';

const maumau: HandTable<MauTable, MauAction> = {
  kind: 'maumau',
  title: 'Mau-Mau',
  levels: MAU_LEVELS,
  bot: (t) => computerMove(MAU_COMPUTER, t),
  slow: MAU_COMPUTER.slow,
  // Die Zeit für das eigene „Mau“ bleibt bei jedem Tempo gleich.
  delay: (t, tempo) => (mauDelay(t) === 3000 ? 3000 : mauDelay(t) * tempo),
  board: ({ opponent: _, ...p }) => <MauBoard {...p} end={null} />,
};

export const MauHands = ({ onExit }: { onExit: () => void }) => <GameHands game={maumau} onExit={onExit} />;
