/**
 * Blatt des Tages für die Spiele neben Doppelkopf: Kopfzeile, Einführung, das eine Spiel und danach der Vergleich mit den
 * anderen. Was je Spiel verschieden ist, gibt das Spiel mit.
 */
import { type ReactNode, useContext, useEffect, useState } from 'react';
import { DailyIntro, DailyResults } from '../components/DailyResults';
import { GearMenu, MuteButton } from '../components/HeaderTools';
import { usePause } from '../components/Pause';
import { dailyDate, dailyDay } from '../daily';
import { DAILY_GAMES, type DailyGameId, type dailyStore } from '../daily-store';
import { PrefsCtx } from '../prefs-context';
import { useSpeaking } from '../speech';
import { GameSettingsDialog } from './GameSettingsDialog';
import type { SingleGame } from './single';
import { TEMPO_FACTOR, useSkatPrefs } from './skat/skat-prefs';

export interface DailyBoard<T> {
  table: T;
  setTable: (t: T) => void;
  /** Ein Dialog ist offen. */
  paused: boolean;
  /** Die Computer warten: ein Dialog ist offen, oder es wird noch vorgelesen. */
  waiting: boolean;
  tempo: number;
  single: SingleGame & { onGameEnd: () => void };
}

interface Props<T extends { game: { actions: unknown[]; phase: string } }, S extends { points: number }> {
  store: ReturnType<typeof dailyStore<T, T, S, Exclude<DailyGameId, 'doppelkopf'>>>;
  /** Der Tisch des Tages. */
  start: (day: string) => T;
  /** Ein Ergebnis in Worten. */
  text: (s: S) => string;
  /** Die Gegner, z. B. „drei Computer (Stärke „Könner“)“. */
  computers: string;
  /** Was gespielt wird, ein oder zwei Sätze. */
  about: string;
  rules: (onClose: () => void) => ReactNode;
  board: (b: DailyBoard<T>) => ReactNode;
  /** Weitere Punkte im Zahnrad unter „Hilfe und mehr“. */
  help?: ReactNode;
  paused: boolean;
  onExit: () => void;
}

export function DailyTable<T extends { game: { actions: unknown[]; phase: string } }, S extends { points: number }>({ store, start, text, computers, about, rules, board, help, paused, onExit }: Props<T, S>) {
  // Der Tag steht beim Öffnen fest: Wer über Mitternacht spielt, spielt sein Blatt zu Ende.
  const [day] = useState(() => dailyDay());
  const [saved] = useState(() => store.load(day));
  const [table, setTable] = useState<T>(() => saved ?? start(day));
  const [view, setView] = useState<'intro' | 'spiel' | 'liste'>(() => (store.result(day) ? 'liste' : saved ? 'spiel' : 'intro'));
  const [open, setOpen] = useState<'settings' | 'rules' | null>(null);
  const [{ cardSize, tempo }] = useSkatPrefs();
  const prefs = useContext(PrefsCtx);
  const speaking = useSpeaking();
  useEffect(() => {
    if (view !== 'spiel') return;
    store.save(day, table);
    store.keep(day, table);
  }, [store, view, day, table]);
  const name = DAILY_GAMES.find((g) => g.id === store.game)!.name;
  const { paused: onBreak, pauseButton } = usePause({ open: open === 'settings', show: () => setOpen('settings') });
  const stopped = paused || onBreak || open !== null;
  const close = () => setOpen(null);

  return (
    <div className="app skat-app" data-cards={cardSize}>
      <header className="bar">
        <h1>{name}</h1>
        <div className="info" />
        <div className="tools">
          <button onClick={onExit}>Zurück zum Tisch</button>
          {view === 'spiel' && pauseButton}
          <MuteButton />
          <GearMenu
            onSettings={() => setOpen('settings')}
            help={
              <>
                {help}
                <button onClick={() => setOpen('rules')}>Regeln lernen</button>
              </>
            }
          />
        </div>
      </header>
      {view === 'spiel' &&
        board({
          table,
          setTable,
          paused: stopped,
          waiting: stopped || (prefs.speech && prefs.speechWait && speaking),
          tempo: TEMPO_FACTOR[tempo],
          single: { title: `Blatt des Tages, ${dailyDate(day)}`, endLabel: 'Ergebnisse vergleichen', onGameEnd: () => setView('liste') },
        })}
      {view === 'liste' && (
        <DailyResults
          name={name}
          store={store}
          text={text}
          today={day}
          onClose={onExit}
          onGame={table.game.phase === 'finished' ? () => setView('spiel') : undefined}
          onPlay={store.result(day) ? undefined : () => setView('intro')}
        />
      )}
      {/* Die Regeln stehen anstelle der Einführung, nicht darüber: Escape schließt sonst beides. */}
      {view === 'intro' && open !== 'rules' && (
        <DailyIntro game={store.game} day={day} onLater={onExit} onEarlier={() => setView('liste')} onStart={() => setView('spiel')} onRules={() => setOpen('rules')}>
          <p>
            Heute, am {dailyDate(day)}, bekommen alle dieselben Karten, denselben Platz und dieselben {computers}. Danach vergleicht ihr eure Punkte.
          </p>
          <ul className="small">
            <li>{about}</li>
            <li>Du hast einen Versuch. Unterbrechen geht, Tipps gibt es nicht.</li>
            <li>Um Mitternacht gibt es ein neues Blatt.</li>
          </ul>
        </DailyIntro>
      )}
      {open === 'rules' && rules(close)}
      {open === 'settings' && <GameSettingsDialog game={store.game} onClose={close} />}
    </div>
  );
}
