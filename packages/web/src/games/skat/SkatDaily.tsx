import { useEffect, useState } from 'react';
import { dailyDate, dailyDay } from '../../daily';
import { dailyStore } from '../../daily-store';
import { DailyIntro, DailyResults } from '../../components/DailyResults';
import { SkatScreen } from './SkatScreen';
import type { SkatDeck } from './cards';
import { type DailySkatScore, dailySkatScore, dailySkatTable } from './daily-skat';
import { dailySkatMove } from './daily-skat-bot';
import { declarationLabel } from './labels';
import type { SkatTable } from './skat-table';

export const skatDailyStore = dailyStore<SkatTable, SkatTable, DailySkatScore>({
  key: 'skat.daily',
  game: 'skat',
  save: (t) => t,
  restore: (t) => (t.session && t.game && t.next ? t : null),
  score: dailySkatScore,
});

/** Ein Ergebnis in Worten, z. B. „Grand Hand allein gewonnen, 74 Augen“. */
export function dailySkatText(s: DailySkatScore, deck: SkatDeck): string {
  if (s.role === 'ramsch') return `Ramsch ${s.won ? 'überstanden' : 'verloren'}, ${s.eyes} Augen`;
  const name = declarationLabel({ kind: s.kind as Exclude<DailySkatScore['kind'], 'ramsch'>, hand: s.hand, ouvert: s.ouvert, schneider: false, schwarz: false }, deck);
  return `${s.role === 'allein' ? `${name} allein` : `gegen ${name}`} ${s.won ? 'gewonnen' : 'verloren'}${s.kind === 'null' ? '' : `, ${s.eyes} Augen`}`;
}

/** Blatt des Tages für Skat: Einführung, das eine Spiel und danach der Vergleich mit den anderen. */
export function SkatDaily({ deck, tempo, paused, onHelp, onExit }: { deck: SkatDeck; tempo: number; paused: boolean; onHelp: () => void; onExit: () => void }) {
  // Der Tag steht beim Öffnen fest: Wer über Mitternacht spielt, spielt sein Blatt zu Ende.
  const [day] = useState(() => dailyDay());
  const [saved] = useState(() => skatDailyStore.load(day));
  const [table, setTable] = useState<SkatTable>(() => saved ?? dailySkatTable(day));
  const [view, setView] = useState<'intro' | 'spiel' | 'liste'>(() => (skatDailyStore.result(day) ? 'liste' : saved ? 'spiel' : 'intro'));
  useEffect(() => {
    if (view !== 'spiel') return;
    skatDailyStore.save(day, table);
    skatDailyStore.keep(day, table);
  }, [view, day, table]);

  if (view === 'spiel')
    return (
      <SkatScreen
        table={table}
        setTable={setTable}
        deck={deck}
        tempo={tempo}
        paused={paused}
        onHelp={onHelp}
        daily={{ title: `Blatt des Tages, ${dailyDate(day)}`, endLabel: 'Ergebnisse vergleichen', onGameEnd: () => setView('liste'), move: dailySkatMove }}
      />
    );
  if (view === 'liste')
    return (
      <DailyResults
        name="Skat"
        store={skatDailyStore}
        text={(s) => dailySkatText(s, deck)}
        today={day}
        onClose={onExit}
        onGame={table.game.phase === 'finished' ? () => setView('spiel') : undefined}
        onPlay={skatDailyStore.result(day) ? undefined : () => setView('intro')}
      />
    );
  return (
    <DailyIntro onLater={onExit} onEarlier={() => setView('liste')} onStart={() => setView('spiel')}>
      <p>Heute, am {dailyDate(day)}, bekommen alle dieselben Karten, denselben Platz und dieselben zwei Computer (Stärke „Könner“). Danach vergleicht ihr eure Punkte.</p>
      <ul className="small">
        <li>Es ist ein einzelnes Spiel nach Turnierregeln mit Seeger-Fabian-Wertung. Passen alle, wird Ramsch gespielt.</li>
        <li>Du hast einen Versuch. Unterbrechen geht, Tipps gibt es nicht.</li>
        <li>Um Mitternacht gibt es ein neues Blatt.</li>
      </ul>
    </DailyIntro>
  );
}
