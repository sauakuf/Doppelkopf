/** Gespeicherte Blätter für Skat und Bauernskat. */
import { type BauernAction, type GameAction, BAUERN_BOT_LEVELS, SKAT_BOT_LEVELS } from '@doppelkopf/skat-engine';
import { computerMove } from '../../bot-client';
import { isSlowTable } from '../computer-move';
import { GameHands, type HandTable } from '../saved/GameHands';
import { kontraPause } from '../table-feel';
import { BauernBoard } from './BauernScreen';
import { SkatBoard, skatMoveOf, slowTable } from './SkatScreen';
import { skatCardSrc } from './cards';
import { type BauernTable, type SkatTable, bauernDelay, bauernLastCard, botDelay, skatLastCard } from './skat-table';

const skat = (onHelp: () => void): HandTable<SkatTable, GameAction> => ({
  kind: 'skat',
  title: 'Skat',
  levels: SKAT_BOT_LEVELS,
  cardSrc: skatCardSrc,
  bot: skatMoveOf,
  slow: slowTable,
  delay: (t, tempo, block) => kontraPause(t.game.actions, block, botDelay(t.game) * tempo),
  last: skatLastCard,
  board: ({ opponent: _, ...p }) => <SkatBoard {...p} onHelp={onHelp} />,
});

const bauernskat: HandTable<BauernTable, BauernAction> = {
  kind: 'bauernskat',
  title: 'Bauernskat',
  levels: BAUERN_BOT_LEVELS,
  cardSrc: skatCardSrc,
  bot: (t) => computerMove('bauernskat', t),
  slow: (t) => isSlowTable('bauernskat', t),
  delay: (t, tempo, block) => kontraPause(t.game.actions, block, bauernDelay(t.game) * tempo),
  last: bauernLastCard,
  board: ({ opponent, ...p }) => <BauernBoard {...p} opponent={opponent} end={null} />,
};

export const SkatHands = ({ onHelp, onExit }: { onHelp: () => void; onExit: () => void }) => <GameHands game={skat(onHelp)} onExit={onExit} />;
export const BauernHands = ({ onExit }: { onExit: () => void }) => <GameHands game={bauernskat} onExit={onExit} />;
