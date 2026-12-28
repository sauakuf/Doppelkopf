/**
 * Der gemeinsame Teil der Spiele gegen Computer an diesem Gerät (alle neben Doppelkopf und Skat): Kopfzeile, Menü, Übungsspiel,
 * gespeicherte Blätter und Dialoge. Jedes Spiel bringt nur seinen Tisch und seine Dialoge mit.
 */
import { type ComponentType, type ReactNode, useContext, useState } from 'react';
import { DailyButton } from '../components/DailyButton';
import { NeueErfolgeButton } from '../components/ErfolgeButton';
import { Select } from '../components/Field';
import type { MenuParts } from '../components/HeaderTools';
import { usePause } from '../components/Pause';
import { DoneButton, StartPage, useStart } from '../components/StartPage';
import { Loading } from '../lazy';
import type { CardGame } from '../net/protocol';
import { PrefsCtx } from '../prefs-context';
import { useSpeaking } from '../speech';
import { seenBefore, writeFlag } from '../storage';
import { GameFrame } from './GameFrame';
import { GameSettingsDialog } from './GameSettingsDialog';
import { SwitchGameButton } from './skat/GamePicker';
import { type SkatPrefs, TEMPO_FACTOR, useSkatPrefs } from './skat/skat-prefs';

export interface LocalProps {
  onSwitch: () => void;
  paused: boolean;
  onOnline: () => void;
}

type OpenDialog = 'setup' | 'sheet' | 'rules' | 'settings' | 'stats';

/** Was gerade offen ist und ob die Computer warten. `skipRules`: Wer schon spielt, bekommt die Regeln nicht von selbst gezeigt. */
export function useLocalGame(game: Exclude<CardGame, 'skat' | 'bauernskat'>, { paused }: LocalProps, skipRules = false) {
  // Blatt, Tempo und Tipps gelten für alle Spiele neben Doppelkopf gemeinsam.
  const [prefs] = useSkatPrefs();
  const { speech, speechWait } = useContext(PrefsCtx);
  const speaking = useSpeaking();
  const start = useStart();
  const seenKey = `${game}.rules.v1`;
  const [open, setOpen] = useState<OpenDialog | null>(() => (skipRules || seenBefore(seenKey) ? null : 'rules'));
  const [inHands, setInHands] = useState(false);
  const [practice, setPractice] = useState(false);
  const { paused: onBreak, resume, pauseButton } = usePause();
  const covered = paused || onBreak || open !== null;
  const waiting = covered || inHands || practice || start.open;
  return {
    game,
    prefs,
    tempo: TEMPO_FACTOR[prefs.tempo],
    start,
    open,
    show: (d: OpenDialog) => setOpen(d),
    close: () => {
      if (open === 'rules') writeFlag(seenKey, true);
      setOpen(null);
    },
    inHands,
    setInHands,
    practice,
    setPractice: (on: boolean) => {
      // Ein Übungsspiel beginnt nicht mit der Pause vom Tisch.
      if (on) resume();
      setPractice(on);
    },
    resume,
    pauseButton,
    /** Etwas liegt über dem Tisch oder das Spiel ist angehalten. */
    covered,
    /** Am Tisch geht es gerade nicht weiter. */
    waiting,
    /** Mit „Vorlesen“ und „Computer warten“: erst weiter, wenn fertig vorgelesen ist. */
    botsWait: waiting || (speech && speechWait && speaking),
  };
}

export function LocalFrame<O>({
  l,
  props: { onSwitch, onOnline },
  table,
  notes,
  sheet,
  newLabel = 'Neue Partie',
  practiceLabel = 'Übungsspiel',
  Hands,
  Practice,
  Setup,
  onStart,
  rules,
  Stats,
  children,
}: {
  l: ReturnType<typeof useLocalGame>;
  props: LocalProps;
  /** Was von der letzten Partie da ist. */
  table: 'offen' | 'beendet' | null;
  /** Links in der Kopfzeile, solange gespielt wird. */
  notes?: ReactNode;
  /** Knopf und Dialog zum Punktestand. */
  sheet?: { label: string; page: ReactNode };
  newLabel?: string;
  practiceLabel?: string;
  Hands?: ComponentType<{ onExit: () => void }>;
  Practice: ComponentType<{ deck: SkatPrefs['deck']; tempo: number; paused: boolean; onExit: () => void }>;
  Setup: ComponentType<{ onCancel: () => void; onStart: (o: O) => void }>;
  onStart: (o: O) => void;
  rules: (p: { onClose: () => void; onPractice?: () => void }) => ReactNode;
  Stats: ComponentType<{ onClose: () => void }>;
  /** Der Tisch, wenn einer da ist. */
  children: ReactNode;
}) {
  const { game, prefs, tempo, start, open, show, close, practice, setPractice, setInHands } = l;
  const { deck } = prefs;
  if (l.inHands && Hands)
    return (
      <Loading>
        <Hands onExit={() => setInHands(false)} />
      </Loading>
    );
  const menu: MenuParts = {
    top: (
      <button
        onClick={() => {
          setPractice(false);
          show('setup');
        }}
      >
        {newLabel}
      </button>
    ),
    onOnline,
    practice: (
      <>
        <button onClick={() => show('rules')}>Regeln lernen</button>
        {!practice && <button onClick={() => setPractice(true)}>{practiceLabel}</button>}
        {(game === 'stiche' || game === 'schafkopf') && <DailyButton game={game} />}
        {Hands && <button onClick={() => setInHands(true)}>Gespeicherte Blätter</button>}
      </>
    ),
    onStats: () => show('stats'),
    onSettings: () => show('settings'),
  };
  const playing = table && !practice && !start.open;
  // Ohne laufende Partie gleich die Einstellungen zeigen (nach den Regeln).
  const setup = open === 'setup' || (!table && open === null && !practice && !start.open);
  return (
    <GameFrame
      game={game}
      notes={playing && notes}
      tools={
        <>
          <SwitchGameButton to="doppelkopf" onClick={onSwitch} />
          {practice ? <button onClick={() => setPractice(false)}>{practiceLabel} beenden</button> : table && sheet && <button onClick={() => show('sheet')}>{sheet.label}</button>}
          {!start.open && !(practice && game === 'dog') && l.pauseButton}
        </>
      }
      menu={menu}
    >
      {practice && <Practice deck={deck} tempo={tempo} paused={l.covered} onExit={() => setPractice(false)} />}
      {start.open && !practice && <StartPage table={table} menu={menu} />}
      {playing && children}
      {setup && (
        <Setup
          onCancel={() => {
            close();
            if (!table) start.show();
          }}
          onStart={(o) => {
            onStart(o);
            l.resume();
            start.hide();
            close();
          }}
        />
      )}
      {open === 'rules' &&
        rules({
          onClose: close,
          onPractice: practice
            ? undefined
            : () => {
                close();
                setPractice(true);
              },
        })}
      {open === 'sheet' && table && sheet?.page}
      {open === 'stats' && <Stats onClose={close} />}
      {open === 'settings' && <GameSettingsDialog game={game} onClose={close} />}
    </GameFrame>
  );
}

/** Nach dem Ende der Partie: neue Partie oder gleich weiterspielen. */
export function PlayOnAlone({ choices, first, onNew, onMore }: { choices: readonly number[]; first: number; onNew: () => void; onMore: (games: number) => void }) {
  const [more, setMore] = useState(first);
  return (
    <div className="row">
      <NeueErfolgeButton />
      <button className="primary" autoFocus onClick={onNew}>
        Neue Partie
      </button>
      <DoneButton />
      <label>
        Noch <Select aria-label="Weitere Spiele" value={more} options={choices.map((n) => [n, n === 1 ? '1 Spiel' : `${n} Spiele`])} onChange={setMore} />
      </label>
      <button onClick={() => onMore(more)}>Doch weiterspielen</button>
    </div>
  );
}
