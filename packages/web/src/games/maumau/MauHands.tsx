/** Gespeicherte Blätter für Mau-Mau. */
import { computerMove } from '../../bot-client';
import { isSlowTable } from '../computer-move';
import { GameHands, type HandTable } from '../saved/GameHands';
import { MauBoard } from './MauBoard';
import { MAU_LEVELS } from './bot';
import type { MauAction } from './engine';
import { type MauTable, mauDelay } from './mau-table';

const maumau: HandTable<MauTable, MauAction> = {
  kind: 'maumau',
  title: 'Mau-Mau',
  levels: MAU_LEVELS,
  bot: (t) => computerMove('maumau', t),
  slow: (t) => isSlowTable('maumau', t),
  // Die Zeit für das eigene „Mau“ bleibt bei jedem Tempo gleich.
  delay: (t, tempo) => (mauDelay(t) === 3000 ? 3000 : mauDelay(t) * tempo),
  board: ({ opponent: _, ...p }) => <MauBoard {...p} end={null} />,
};

export const MauHands = ({ onExit }: { onExit: () => void }) => <GameHands game={maumau} onExit={onExit} />;
