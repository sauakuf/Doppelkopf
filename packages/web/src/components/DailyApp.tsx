import type { DailyGameId } from '../daily-store';
import { lazyNamed } from '../lazy';
import type { Prefs } from '../prefs';
import { Daily } from './Daily';

const SkatDaily = lazyNamed(() => import('../games/skat/SkatDaily'), 'SkatDaily');
const SchafkopfDaily = lazyNamed(() => import('../games/schafkopf/SchafkopfDaily'), 'SchafkopfDaily');
const StDaily = lazyNamed(() => import('../games/stiche/StDaily'), 'StDaily');

/** Das Blatt des Tages eines Spiels, unabhängig davon, welches Spiel man sonst gerade spielt. */
export function DailyApp({ game, prefs, paused, onExit }: { game: DailyGameId; prefs: Prefs; paused: boolean; onExit: () => void }) {
  if (game === 'doppelkopf') return <Daily prefs={prefs} paused={paused} onExit={onExit} />;
  const Game = game === 'skat' ? SkatDaily : game === 'schafkopf' ? SchafkopfDaily : StDaily;
  return <Game paused={paused} onExit={onExit} />;
}
