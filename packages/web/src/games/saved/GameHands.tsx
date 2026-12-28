/**
 * Gespeicherte Blätter eines Spiels außer Doppelkopf: Liste, noch einmal spielen (am Tisch des Spiels) und der
 * Vergleich mit damals. Was je Spiel verschieden ist, steht in seinem `HandTable`.
 */
import { type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { GearMenu, MuteButton } from '../../components/HeaderTools';
import { GameSettingsDialog } from '../GameSettingsDialog';
import { usePause } from '../../components/Pause';
import { Dialog } from '../../components/Dialog';
import { CompareDialog, CompareTrickCards, HandList } from '../../components/HandParts';
import { shortDate } from '../../format';
import { PrefsCtx } from '../../prefs-context';
import { type SavedHand, seedOf } from '../../saved-hands';
import { addTry, listHands, loadHand } from '../../saved-hands-store';
import { useSpeaking } from '../../speech';
import type { SingleGame } from '../single';
import type { SkatDeck } from '../skat/cards';
import { TEMPO_FACTOR, useSkatPrefs } from '../skat/skat-prefs';
import { useBotLoop, useLastCard } from '../skat/useBotLoop';
import { GameReplay } from './GameReplay';
import { type HandTrick, KITS, compareHands, nameIn, scriptedMove, summarizeHand } from './hand';
import type { GameHand, GameHandSummary, HandKind, Move } from './types';

/** Der Tisch eines Spiels, so weit ihn ein gespeichertes Blatt braucht. */
export interface HandTable<T, A> {
  kind: HandKind;
  title: string;
  /** Stufen der Computer, die stärkste zuletzt. */
  levels: readonly string[];
  /** Bild einer Karte im Vergleich (nur bei Stichspielen). */
  cardSrc?: (c: never, deck: SkatDeck) => string;
  /** Zug des Computers, der gerade dran ist, sonst null. */
  bot: (t: T) => A | null | Promise<A | null>;
  /** Rechnet der Computer dafür im Hintergrund? */
  slow?: (t: T) => boolean;
  /** Pause vor dem Zug eines Computers (negativ: es zieht keiner). */
  delay: (t: T, tempo: number, blockSeconds: number) => number;
  /** Letzte Karte des Menschen, die von selbst fällt. */
  last?: (t: T) => A | null;
  board: (p: { table: T; /** Name auf Platz 1 (für Spiele, deren Tisch keine Namen kennt). */ opponent: string; act: (a: A) => void; onNext: () => void; deck: SkatDeck; paused: boolean; single: SingleGame }) => ReactNode;
}

type Hand = SavedHand<GameHand>;
type View = { at: 'liste' } | { at: 'spiel' | 'vergleich' | 'ansehen'; hand: Hand };

const day = (t: number) => shortDate(new Date(t).toISOString());

export function GameHands<T, A>({ game, onExit }: { game: HandTable<T, A>; onExit: () => void }) {
  const [view, setView] = useState<View>({ at: 'liste' });
  const [{ cardSize, deck }] = useSkatPrefs();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { paused: onBreak, pauseButton } = usePause();
  const { kind } = game;
  const load = useCallback(async () => {
    const { hands, error } = await listHands<GameHand, GameHandSummary>(kind, summarizeHand);
    return { error, hands: hands.map((h) => ({ ...h, text: `${h.text} Am Tisch: ${h.others.join(', ')}` })) };
  }, [kind]);
  const onList = () => setView({ at: 'liste' });
  return (
    <div className="app skat-app" data-cards={cardSize}>
      <header className="bar">
        <h1>{game.title}</h1>
        <div className="info" />
        <div className="tools">
          {view.at === 'spiel' && <button onClick={onList}>Zurück zur Liste</button>}
          <button onClick={onExit}>Zurück zum Tisch</button>
          {view.at === 'spiel' && pauseButton}
          <MuteButton />
          <GearMenu onSettings={() => setSettingsOpen(true)} />
        </div>
      </header>
      {view.at === 'liste' && <HandList load={load} open={loadHand<GameHand>} onExit={onExit} onOpen={(at, hand) => setView({ at, hand })} onReplay={(hand) => setView({ at: 'ansehen', hand })} />}
      {view.at === 'ansehen' && <WatchHand hand={view.hand} deck={deck} onClose={onList} />}
      {view.at === 'spiel' && <PlayHand game={game} hand={view.hand} deck={deck} onBreak={onBreak || settingsOpen} onList={onList} onDone={(hand) => setView({ at: 'vergleich', hand })} />}
      {view.at === 'vergleich' && <Compare game={game} hand={view.hand} deck={deck} onList={onList} onPlay={() => setView({ at: 'spiel', hand: view.hand })} />}
      {settingsOpen && <GameSettingsDialog game={kind} onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}

/** Das Spiel von damals, mit den Karten im Blatt, das man gerade eingestellt hat. */
function WatchHand({ hand, deck, onClose }: { hand: Hand; deck: SkatDeck; onClose: () => void }) {
  const h = useMemo(() => ({ ...hand.game, deck }), [hand, deck]);
  return <GameReplay hand={h} title={`Spiel vom ${day(hand.t)}`} onClose={onClose} />;
}

function PlayHand<T, A>({ game, hand, deck, onBreak, onList, onDone }: { game: HandTable<T, A>; hand: Hand; deck: SkatDeck; onBreak: boolean; onList: () => void; onDone: (h: Hand) => void }) {
  const h = hand.game;
  const kit = KITS[h.kind];
  const [ready, setReady] = useState(false);
  const prefs = useContext(PrefsCtx);
  const [{ tempo }] = useSkatPrefs();
  const speaking = useSpeaking();
  // Für Menschen von damals spielt ein starker Computer, sobald es anders läuft.
  const [state, setState] = useState<{ table: T; actions: Move[] }>(() => {
    const strong = game.levels.includes('schwer') ? 'schwer' : game.levels.at(-1)!;
    return { table: kit.table(h.start, h.names, h.names.map((_, i) => (game.levels.includes(h.levels[i] ?? '') ? h.levels[i]! : strong)), seedOf(hand.id)), actions: [] };
  });
  const act = (a: A) => setState((s) => ({ table: kit.act(s.table, a), actions: [...s.actions, a as unknown as Move] }));
  const paused = !ready || onBreak || (prefs.speech && prefs.speechWait && speaking);
  const script = (s: typeof state) => scriptedMove(h, s.table, s.actions) as A | null;
  useBotLoop(
    state,
    paused,
    (s) => script(s) ?? game.bot(s.table),
    act,
    (s) => {
      if (kit.over(s.table)) return -1;
      const ms = game.delay(s.table, TEMPO_FACTOR[tempo], prefs.blockSeconds);
      // Damals hat jemand außer der Reihe etwas gesagt.
      return ms < 0 && script(s) ? 700 : ms;
    },
    (s) => !script(s) && !!game.slow?.(s.table),
  );
  useLastCard(state, paused, (s) => game.last?.(s.table) ?? null, act);

  const done = useRef<Hand | null>(null);
  const [error, setError] = useState('');
  const over = kit.over(state.table);
  // Gleich nach der letzten Karte festhalten, auch wenn man den Vergleich nicht mehr öffnet.
  useEffect(() => {
    if (!over || done.current) return;
    const now = Date.now();
    done.current = { ...hand, tries: [...hand.tries, { t: now, actions: state.actions }] };
    addTry(hand, state.actions, now).catch((e: Error) => setError(e.message));
  }, [over, hand, state.actions]);

  return (
    <>
      {error && <p className="small error">Versuch nicht gespeichert: {error}</p>}
      {game.board({ table: state.table, opponent: h.names[1]!, act, onNext: () => done.current && onDone(done.current), deck, paused: !ready || onBreak, single: { title: `Gespeichertes Blatt vom ${day(hand.t)}`, endLabel: 'Mit damals vergleichen' } })}
      {!ready && (
        <Dialog title="Nochmal spielen" onClose={onList}>
          <p>Du bekommst dieselben Karten auf demselben Platz wie am {day(hand.t)}.</p>
          <p className="small">Solange du genauso spielst wie damals, spielen auch die anderen genau wie damals. Sobald du etwas anders machst, entscheiden Computer für sie.</p>
          <div className="row end">
            <button onClick={onList}>Zurück zur Liste</button>
            <button className="primary" autoFocus onClick={() => setReady(true)}>
              Karten aufnehmen
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

function Compare<T, A>({ game, hand, deck, onList, onPlay }: { game: HandTable<T, A>; hand: Hand; deck: SkatDeck; onList: () => void; onPlay: () => void }) {
  const [n, setN] = useState(hand.tries.length - 1);
  // Die Texte im Blatt, das man gerade eingestellt hat.
  const h = useMemo(() => ({ ...hand.game, deck }), [hand, deck]);
  const x = useMemo(() => {
    try {
      const { score, ...rest } = compareHands(h, hand.tries[n]!.actions);
      return { ...rest, ...score };
    } catch {
      return null;
    }
  }, [h, hand, n]);
  const name = nameIn(h);
  const trick = (t: HandTrick | null) =>
    t ? (
      <CompareTrickCards
        cards={t.plays.map((p) => ({ key: p.seat, who: name(p.seat), label: KITS[h.kind].cardLabel(p.card as never, deck), src: game.cardSrc?.(p.card as never, deck) ?? '', mine: p.seat === 0, win: p.seat === t.winner }))}
        note={`${name(t.winner)}${t.eyes === undefined ? '' : `, ${t.eyes} Augen`}`}
      />
    ) : (
      '–'
    );
  return <CompareDialog x={x} tries={hand.tries} n={n} setN={setN} trick={trick} same="Alles lief genau wie damals." onList={onList} onPlay={onPlay} />;
}
