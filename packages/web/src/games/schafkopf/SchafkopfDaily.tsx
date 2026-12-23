import { useContext } from 'react';
import type { GameAction } from '@doppelkopf/schafkopf-engine';
import { dailyStore } from '../../daily-store';
import { PrefsCtx } from '../../prefs-context';
import { type DailyBoard, DailyTable } from '../DailyTable';
import type { SkatDeck } from '../skat/cards';
import { useSkatPrefs } from '../skat/skat-prefs';
import { useBotLoop, useLastCard } from '../skat/useBotLoop';
import { kontraPause } from '../table-feel';
import { RulesDialog } from './SchafkopfDialogs';
import { SchafkopfBoard } from './SchafkopfScreen';
import { type DailySchafkopfScore, dailySchafkopfScore, dailySchafkopfTable } from './daily-schafkopf';
import { dailySchafkopfMove } from './daily-schafkopf-bot';
import { contractLabel } from './labels';
import { type SchafkopfTable, act, botDelay, lastCard } from './table';

export const schafkopfDailyStore = dailyStore<SchafkopfTable, SchafkopfTable, DailySchafkopfScore, 'schafkopf'>({
  game: 'schafkopf',
  save: (t) => t,
  restore: (t) => (t.session && t.game && t.levels ? t : null),
  score: dailySchafkopfScore,
});

/** Ein Ergebnis in Worten, z. B. „Rufspiel auf Karo Ass als Partner gewonnen, 74 Augen“. */
export function dailySchafkopfText(s: DailySchafkopfScore, deck: SkatDeck): string {
  const eyes = `${s.eyes} Augen`;
  if (!s.contract) return `Ramsch ${s.won ? 'überstanden' : 'verloren'}, ${eyes}`;
  const name = contractLabel(s.contract, deck);
  return `${s.role === 'gegen' ? `gegen ${name}` : s.role === 'partner' ? `${name} als Partner` : name} ${s.won ? 'gewonnen' : 'verloren'}, ${eyes}`;
}

/** Blatt des Tages für Schafkopf. */
export function SchafkopfDaily({ paused, onExit }: { paused: boolean; onExit: () => void }) {
  const [{ deck }] = useSkatPrefs();
  return (
    <DailyTable
      store={schafkopfDailyStore}
      start={dailySchafkopfTable}
      text={(s) => dailySchafkopfText(s, deck)}
      computers="drei Computer (Stärke „Könner“)"
      about="Es ist ein einzelnes Spiel mit Rufspiel, Wenz und Solo, Kontra ist erlaubt. Passen alle, wird Ramsch gespielt."
      rules={(onClose) => <RulesDialog deck={deck} onClose={onClose} />}
      board={(b) => <Board {...b} deck={deck} />}
      paused={paused}
      onExit={onExit}
    />
  );
}

function Board({ table, setTable, paused, waiting, tempo, single, deck }: DailyBoard<SchafkopfTable> & { deck: SkatDeck }) {
  const { blockSeconds } = useContext(PrefsCtx);
  const apply = (a: GameAction) => setTable(act(table, a));
  useBotLoop(table, waiting, dailySchafkopfMove, apply, (t) => kontraPause(t.game.actions, blockSeconds, botDelay(t.game) * tempo));
  useLastCard(table, waiting, lastCard, apply);
  return <SchafkopfBoard table={table} me={0} act={apply} paused={paused} deck={deck} tips={false} single={single} onNext={single.onGameEnd} onMore={() => undefined} onSheet={() => undefined} />;
}
