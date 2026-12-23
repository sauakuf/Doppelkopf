import type { Action } from '@doppelkopf/stiche-engine';
import { dailyStore } from '../../daily-store';
import { type DailyBoard, DailyTable } from '../DailyTable';
import { useBotLoop, useLastCard } from '../skat/useBotLoop';
import { StBoard } from './StBoard';
import { StRules } from './StRules';
import { DAILY_CARDS, DAILY_ST_RULES, type DailyStScore, dailyStScore, dailyStTable, dailyStText } from './daily-stiche';
import { dailyStMove } from './daily-stiche-bot';
import { type StTable, stAct, stDelay, stLastCard } from './st-table';

export const stDailyStore = dailyStore<StTable, StTable, DailyStScore, 'stiche'>({
  game: 'stiche',
  save: (t) => t,
  restore: (t) => (t.game && t.players && t.plan ? t : null),
  score: dailyStScore,
});

/** Blatt des Tages für „Stiche ansagen“. */
export function StDaily({ paused, onExit }: { paused: boolean; onExit: () => void }) {
  return (
    <DailyTable
      store={stDailyStore}
      start={dailyStTable}
      text={dailyStText}
      computers="drei Computer (Stärke „Schwer“)"
      about={`Es ist ein einzelnes Spiel mit ${DAILY_CARDS} Karten und Trumpf. Triffst du deine Ansage, bekommst du 10 Punkte und 1 je Stich, sonst 2 Punkte Abzug je Stich daneben.`}
      rules={(onClose) => <StRules rules={DAILY_ST_RULES} plan={[DAILY_CARDS]} onClose={onClose} />}
      board={(b) => <Board {...b} />}
      paused={paused}
      onExit={onExit}
    />
  );
}

function Board({ table, setTable, paused, waiting, tempo, single }: DailyBoard<StTable>) {
  const apply = (a: Action) => setTable(stAct(table, a));
  useBotLoop(table, waiting, dailyStMove, apply, (t) => (t.game.turn === null || !t.players[t.game.turn]!.computer ? -1 : stDelay(t.game) * tempo));
  useLastCard(table, waiting, stLastCard, apply);
  return <StBoard table={table} act={apply} paused={paused} single={single} onNext={single.onGameEnd} onSheet={() => undefined} end={null} />;
}
