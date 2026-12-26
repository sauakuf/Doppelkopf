import { useEffect, useState } from 'react';
import { type DailyScore, dailyDate, dailyDay, dailySeed, dailyTable } from '../daily';
import { doppelkopfDailyStore as store } from '../daily-store';
import { partyLabel } from '../labels';
import type { Prefs } from '../prefs';
import { useTable } from '../useTable';
import { DailyIntro, DailyResults } from './DailyResults';
import { GameScreen } from './GameScreen';
import { usePause } from './Pause';

/** Blatt des Tages: Einführung, das eine Spiel und danach der Vergleich mit den anderen. */
export function Daily({ prefs, paused, onExit }: { prefs: Prefs; paused: boolean; onExit: () => void }) {
  // Der Tag steht beim Öffnen fest: Wer über Mitternacht spielt, spielt sein Blatt zu Ende.
  const [day] = useState(() => dailyDay());
  const [saved] = useState(() => store.load(day));
  const [view, setView] = useState<'intro' | 'spiel' | 'liste'>(() => (store.result(day) ? 'liste' : saved ? 'spiel' : 'intro'));
  const { paused: onBreak, pauseButton } = usePause();
  const ctl = useTable(() => saved ?? dailyTable(day), { blockMs: prefs.blockSeconds * 1000, reveal: prefs.notifyVisual, paused: paused || onBreak || view !== 'spiel', persist: false, botSeed: dailySeed(day) });
  const { table } = ctl;
  useEffect(() => {
    if (view !== 'spiel') return;
    store.save(day, table);
    store.keep(day, table);
  }, [view, day, table]);
  const done = table.game.phase === 'finished';

  if (view === 'spiel')
    return (
      <GameScreen
        ctl={ctl}
        prefs={prefs}
        paused={paused || onBreak}
        tools={
          <>
            <button onClick={onExit}>Zurück zum Tisch</button>
            {pauseButton}
          </>
        }
        onNewRound={onExit}
        daily={{ title: `Blatt des Tages, ${dailyDate(day)}`, endLabel: 'Ergebnisse vergleichen', onGameEnd: () => setView('liste') }}
      />
    );
  if (view === 'liste') return <DailyResults name="Doppelkopf" store={store} text={scoreText} today={day} onClose={onExit} onGame={done ? () => setView('spiel') : undefined} onPlay={store.result(day) ? undefined : () => setView('intro')} />;
  return (
    <DailyIntro game="doppelkopf" day={day} onLater={onExit} onEarlier={() => setView('liste')} onStart={() => setView('spiel')}>
      <p>Heute, am {dailyDate(day)}, bekommen alle dieselben Karten, denselben Platz und dieselben drei Computer (Stärke „Könner“). Danach vergleicht ihr eure Punkte.</p>
      <ul className="small">
        <li>Es ist ein einzelnes Spiel nach den Hausregeln, ohne Pflichtsolo.</li>
        <li>Du hast einen Versuch. Unterbrechen geht, Karten zurücknehmen und Tipps nicht.</li>
        <li>Um Mitternacht gibt es ein neues Blatt.</li>
      </ul>
    </DailyIntro>
  );
}

const scoreText = (s: DailyScore) => `${s.kind}, ${partyLabel(s.party)} mit ${s.eyes} Punkten`;
