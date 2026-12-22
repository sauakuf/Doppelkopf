/** Das Übungsspiel: ein festes Blatt am normalen Tisch, dazu Erklärungen und ein Vorschlag. Es wird nicht gespeichert. */
import { useEffect, useState } from 'react';
import type { GameAction } from '@doppelkopf/schafkopf-engine';
import { computeSchafkopfMove } from '../../bot-client';
import type { SkatDeck } from '../skat/cards';
import { useBotLoop } from '../skat/useBotLoop';
import { SchafkopfBoard } from './SchafkopfScreen';
import { explainTrick, mustRead, practiceEnd, practiceHint, practiceTable } from './practice';
import { act, botDelay, botJob, runBotJob } from './table';

export function SchafkopfPractice({ deck, tempo, paused, onExit }: { deck: SkatDeck; tempo: number; paused: boolean; onExit: () => void }) {
  const [table, setTable] = useState(practiceTable);
  const g = table.game;
  // Erst weiter, wenn die Erklärung zum letzten Stich gelesen ist.
  const [read, setRead] = useState(0);
  const reading = mustRead(g) && read < g.tricks.length;
  const apply = (a: GameAction) => setTable(act(table, a));
  useBotLoop(
    table,
    paused || reading,
    (t) => {
      const job = botJob(t);
      return job && runBotJob(job);
    },
    apply,
    (t) => (botJob(t) ? botDelay(t.game) * tempo : -1),
  );

  const [pro, setPro] = useState<{ at: number; move: GameAction | null } | null>(null);
  const at = g.actions.length;
  const asking = g.phase === 'playing' && g.turn === 0;
  useEffect(() => {
    if (!asking) return;
    let gone = false;
    void computeSchafkopfMove({ game: g, seat: 0, level: 'schwer', seed: 1 + at }).then((move) => {
      if (!gone) setPro({ at, move });
    });
    return () => {
      gone = true;
    };
  }, [g, at, asking]);
  const hint = practiceHint(table, deck, pro?.at === at ? pro.move : undefined);
  const last = g.tricks.at(-1);

  return (
    <SchafkopfBoard
      table={table}
      me={0}
      act={apply}
      onNext={onExit}
      onMore={() => undefined}
      onSheet={() => undefined}
      deck={deck}
      tips={false}
      practice={{
        card: hint.card,
        hint: hint.text && (
          <div className="hint practice-hint">
            <p role="status">{hint.text}</p>
            {reading && (
              <button className="primary" autoFocus onClick={() => setRead(g.tricks.length)}>
                Weiter
              </button>
            )}
          </div>
        ),
        end: g.result && (
          <>
            {last && <p className="small">Letzter Stich: {explainTrick(table, last, deck)}</p>}
            <p className="small">{practiceEnd(table, deck)}</p>
            <div className="row">
              <button className="primary" autoFocus onClick={onExit}>
                Zum richtigen Spiel
              </button>
              <button
                onClick={() => {
                  setTable(practiceTable());
                  setRead(0);
                }}
              >
                Noch einmal
              </button>
            </div>
          </>
        ),
      }}
    />
  );
}
