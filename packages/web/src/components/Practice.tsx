/** Übungsmodus: Blatt aussuchen, spielen und danach mit denselben oder neuen Karten weiter üben. */
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type GameState, SEATS, type Seat } from '@doppelkopf/engine';
import { SOLO_LABEL } from '../labels';
import { type ChanceWish, OFFSETS, type Offset, type PracticeDeal, type PracticeKind, type PracticeWish, PRACTICE_KINDS, impossible, leadOf, practiceMove, withLead, withSeat } from '../practice';
import { findDeal, loadWish, savedDeal, saveWish } from '../practice-store';
import type { Prefs } from '../prefs';
import { tableFromShared } from '../share';
import { useTable } from '../useTable';
import { Dialog } from './Dialog';
import { Select } from './Field';
import { GameScreen } from './GameScreen';
import { usePause } from './Pause';
import { LevelSelect, loadChoice } from './Setup';

const KIND_TEXT: Record<PracticeKind, { title: string; text: string }> = {
  solo: { title: 'Solo', text: 'Du bekommst ein Blatt für ein Solo' },
  armut: { title: 'Eigene Armut', text: 'Du hast eine Armut, und jemand nimmt sie mit' },
  angebot: { title: 'Armut angeboten', text: 'Ein anderer hat Armut, und du wirst gefragt' },
  gespeichert: { title: 'Gespeichertes Blatt', text: 'Ein zufälliges aus deiner Liste' },
  zufall: { title: 'Zufällig gemischt', text: 'Irgendein Blatt, das du danach wiederholen kannst' },
};
const PLACE: Record<Offset, string> = { 1: 'linker Nachbar', 2: 'gegenüber', 3: 'rechter Nachbar' };
const SIDE: Record<Offset, string> = { 1: 'Links', 2: 'Gegenüber', 3: 'Rechts' };
/** So lange vorab nach dem nächsten Blatt suchen, während noch gespielt wird. */
const AHEAD_MS = 60_000;
/** Danach steht dabei, warum es dauert. */
const SLOW_MS = 6000;

interface Round {
  /** Zählt die Spiele; jedes beginnt mit einem frischen Tisch. */
  n: number;
  deal: PracticeDeal;
  title: string;
}

export function Practice({ prefs, paused, onExit }: { prefs: Prefs; paused: boolean; onExit: () => void }) {
  const [setup] = useState(loadChoice);
  const [wish, setWish] = useState(() => loadWish(setup.levels[0]!));
  const [round, setRound] = useState<Round | null>(null);
  const [choosing, setChoosing] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const lastSaved = useRef<string | null>(null);
  const search = useRef<AbortController | null>(null);
  /** Das nächste Blatt, schon während des Spiels gesucht. */
  const ahead = useRef<{ deal: Promise<PracticeDeal | null>; stop: AbortController } | null>(null);
  const dropAhead = () => {
    ahead.current?.stop.abort();
    ahead.current = null;
  };
  useEffect(
    () => () => {
      search.current?.abort();
      dropAhead();
    },
    [],
  );

  const play = (deal: PracticeDeal, title: string) => setRound((r) => ({ n: (r?.n ?? 0) + 1, deal, title }));
  const cancel = () => {
    search.current?.abort();
    setSearching(false);
  };

  /** Neues Blatt nach Wunsch geben. */
  const next = async () => {
    const stop = new AbortController();
    search.current = stop;
    setSearching(true);
    setError('');
    try {
      let deal: PracticeDeal | null;
      if (wish.kind === 'gespeichert') {
        const saved = await savedDeal(wish.level, lastSaved.current);
        if (stop.signal.aborted) return;
        lastSaved.current = saved.id;
        deal = saved.deal;
      } else {
        const waiting = ahead.current;
        ahead.current = null;
        stop.signal.addEventListener('abort', () => waiting?.stop.abort());
        deal = (await waiting?.deal) ?? (await findDeal(wish, setup.rules, stop.signal));
      }
      if (stop.signal.aborted || !deal) return;
      play(deal, `Übung: ${KIND_TEXT[wish.kind].title}`);
      setChoosing(false);
      if (wish.kind !== 'gespeichert') {
        const later = new AbortController();
        ahead.current = { stop: later, deal: findDeal(wish, setup.rules, later.signal, AHEAD_MS) };
      }
    } catch (e) {
      if (stop.signal.aborted) return;
      setError((e as Error).message);
      setChoosing(true);
    }
    setSearching(false);
  };

  return (
    <>
      {round ? (
        <PracticeRound
          key={round.n}
          round={round}
          prefs={prefs}
          paused={paused || choosing || searching}
          wish={wish}
          onNext={() => void next()}
          onPlay={(deal, what) => play(deal, `Übung: ${what}`)}
          onChoose={() => setChoosing(true)}
          onExit={onExit}
        />
      ) : (
        <div className="app" />
      )}
      {choosing && !searching && (
        <PracticeSetup
          wish={wish}
          blocked={(kind) => impossible(kind, setup.rules)}
          error={error}
          onChange={(w) => {
            setWish(w);
            saveWish(w);
            setError('');
            dropAhead();
          }}
          onStart={() => void next()}
          onExit={onExit}
          onBack={round ? () => setChoosing(false) : undefined}
        />
      )}
      {searching && <Searching onCancel={cancel} />}
    </>
  );
}

function Searching({ onCancel }: { onCancel: () => void }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setSlow(true), SLOW_MS);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <Dialog title="Karten geben" onClose={onCancel}>
      <p role="status">Suche ein passendes Blatt …{slow && ' Solche Blätter sind selten, das kann etwas dauern.'}</p>
      <div className="row end">
        <button onClick={onCancel}>Abbrechen</button>
      </div>
    </Dialog>
  );
}

const TENS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90];

/** Auswahl der Übung. */
export function PracticeSetup({ wish, blocked, error, onChange, onStart, onExit, onBack }: { wish: PracticeWish; blocked: (kind: PracticeKind) => string | null; error: string; onChange: (w: PracticeWish) => void; onStart: () => void; onExit: () => void; onBack?: () => void }) {
  const { chance } = wish;
  const setChance = (c: Partial<ChanceWish>) => onChange({ ...wish, chance: { ...chance, ...c } });
  const why = blocked(wish.kind);
  return (
    <Dialog title="Übungsmodus" onClose={onBack ?? onExit}>
      <p>Welches Blatt möchtest du üben?</p>
      <div className="choices" role="group" aria-label="Blatt">
        {PRACTICE_KINDS.map((k) => (
          <button key={k} className="choice" aria-pressed={wish.kind === k} onClick={() => onChange({ ...wish, kind: k })}>
            <b>{KIND_TEXT[k].title}</b>
            <span className="small">{KIND_TEXT[k].text}</span>
          </button>
        ))}
      </div>
      {wish.kind === 'angebot' && (
        <>
          <label className="field">
            Wer hat die Armut?
            <Select<Offset | null> value={wish.from} options={[[null, 'Zufällig'], ...OFFSETS.map((o) => [o, PLACE[o]] as const)]} onChange={(from) => onChange({ ...wish, from })} />
          </label>
          {wish.from === 1 && <p className="field-note">Dein linker Nachbar fragt dich zuletzt. Bis dahin haben zwei abgelehnt, deshalb hast du selbst viele Trümpfe.</p>}
        </>
      )}
      {wish.kind === 'solo' && (
        <>
          <label className="field">
            Gewinnchance
            <Select aria-label="Gewinnchance" value={chance.mode} options={[['egal', 'beliebig'], ['bereich', 'Bereich'], ['mindestens', 'mindestens']]} onChange={(mode) => setChance({ mode, ...(mode === 'mindestens' && chance.pct === 0 ? { pct: 10 } : {}) })} />
            {chance.mode !== 'egal' && (
              <Select
                aria-label={chance.mode === 'bereich' ? 'Bereich der Gewinnchance' : 'Mindeste Gewinnchance'}
                value={chance.pct}
                options={TENS.filter((n) => chance.mode === 'bereich' || n > 0).map((n) => [n, chance.mode === 'bereich' ? `${n} bis ${n + 10} %` : `${n} %`])}
                onChange={(pct) => setChance({ pct })}
              />
            )}
          </label>
          <p className="field-note">{chance.mode === 'egal' ? 'Ein Blatt, mit dem der Meister ein Solo spielen würde.' : 'So oft gewinnt der Meister mit deinem Blatt sein bestes Solo.'} Welches Solo das ist, erfährst du nach dem Spiel.</p>
        </>
      )}
      <label className="field">
        Computergegner
        <LevelSelect level={wish.level} onChange={(level) => onChange({ ...wish, level })} />
      </label>
      <p className="small">Es gelten die Regeln deines letzten neuen Spiels, ohne Pflichtsolo. Übungsspiele zählen nicht für Statistik und Erfolge.</p>
      {(error || why) && (
        <p className="small error" role="alert">
          {error || why}
        </p>
      )}
      <div className="row end">
        {onBack && <button onClick={onBack}>Zurück</button>}
        <button onClick={onExit}>Zurück zum Tisch</button>
        <button className="primary" disabled={!!why} onClick={onStart}>
          Karten geben
        </button>
      </div>
    </Dialog>
  );
}

interface RoundProps {
  round: Round;
  prefs: Prefs;
  paused: boolean;
  wish: PracticeWish;
  onNext: () => void;
  onPlay: (deal: PracticeDeal, what: string) => void;
  onChoose: () => void;
  onExit: () => void;
}

function PracticeRound({ round, prefs, paused, wish, onNext, onPlay, onChoose, onExit }: RoundProps) {
  const { deal } = round;
  const [after, setAfter] = useState(false);
  const { paused: onBreak, pauseButton } = usePause();
  const [fixedMove] = useState(() => (g: GameState, seat: Seat) => practiceMove(g, seat, deal.game.levels[seat] ?? 'schwer'));
  const ctl = useTable(() => tableFromShared(deal.game, 'start'), { blockMs: prefs.blockSeconds * 1000, reveal: prefs.notifyVisual, paused: paused || onBreak, persist: false, botSeed: deal.seed, fixedMove });
  return (
    <>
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
        menu={{ top: <button onClick={onChoose}>Andere Übung wählen</button> }}
        onNewRound={onChoose}
        daily={{ title: round.title, endLabel: 'Weiter üben', onGameEnd: () => setAfter(true), tips: true }}
      />
      {after && !paused && <PracticeAfter deal={deal} wish={wish} onNext={onNext} onPlay={onPlay} onChoose={onChoose} onExit={onExit} onClose={() => setAfter(false)} />}
    </>
  );
}

/** Nach dem Spiel: neues Blatt oder dieselben Karten noch einmal, auch in anderer Reihenfolge oder von einem anderen Platz. */
export function PracticeAfter({ deal, wish, onNext, onPlay, onChoose, onExit, onClose }: Omit<RoundProps, 'round' | 'prefs' | 'paused'> & { deal: PracticeDeal; onClose: () => void }) {
  const { human, names } = deal.game;
  const now = leadOf(deal);
  const who = (s: Seat) => (s === human ? 'Du' : names[s]!);
  const seatOf = (o: Offset) => ((human + o) % 4) as Seat;
  const [lead, setLead] = useState<Seat>(((now + 1) % 4) as Seat);
  const [by, setBy] = useState<Offset>(1);
  const option = (title: string, text: string, field: ReactNode, button: string, act: () => void) => (
    <li>
      <div>
        <b>{title}</b>
        <div className="small">{text}</div>
        {field}
      </div>
      <button onClick={act}>{button}</button>
    </li>
  );
  return (
    <Dialog title="Weiter üben" onClose={onClose}>
      {deal.solo && (
        <p>
          Bestes Solo mit diesem Blatt: <b>{SOLO_LABEL[deal.solo.kind]}</b>. Der Meister gewinnt es in etwa {Math.round(deal.solo.win * 100)} von 100 Spielen.
        </p>
      )}
      <button className="primary practice-next" autoFocus onClick={onNext}>
        Nächstes Übungsblatt ({KIND_TEXT[wish.kind].title})
      </button>
      <h3 className="sub">Mit denselben Karten</h3>
      <ul className="practice-again">
        {option('Nochmal', 'Alles genau wie eben.', null, 'Nochmal spielen', () => onPlay({ ...deal, game: { ...deal.game, actions: [] } }, 'gleiche Karten nochmal'))}
        {option(
          'Andere Reihenfolge',
          `Jeder behält seine Karten, aber jemand anderes kommt heraus. Eben ${now === human ? 'warst du das' : `war das ${who(now)}`}.`,
          <Select aria-label="Es kommt heraus" value={lead} options={SEATS.filter((s) => s !== now).map((s) => [s, s === human ? 'Du kommst heraus' : `${who(s)} kommt heraus`])} onChange={setLead} />,
          'So spielen',
          () => onPlay(withLead(deal, lead), 'gleiche Karten, andere Reihenfolge'),
        )}
        {option(
          'Platz tauschen',
          'Du spielst mit den Karten eines anderen, er mit deinen.',
          <Select aria-label="Tauschen mit" value={by} options={OFFSETS.map((o) => [o, `${SIDE[o]}: ${who(seatOf(o))}`])} onChange={setBy} />,
          'Tauschen',
          () => onPlay(withSeat(deal, by), 'gleiche Karten, Platz getauscht'),
        )}
      </ul>
      <div className="row end">
        <button onClick={onClose}>Zur Abrechnung</button>
        <button onClick={onChoose}>Andere Übung wählen</button>
        <button onClick={onExit}>Zurück zum Tisch</button>
      </div>
    </Dialog>
  );
}
