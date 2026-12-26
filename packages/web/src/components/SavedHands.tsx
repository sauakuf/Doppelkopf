/** Gespeicherte Blätter: Liste, noch einmal spielen und der Vergleich mit damals. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { cardLabel } from '@doppelkopf/engine';
import { shortDate } from '../format';
import { partyLabel } from '../labels';
import { formatPoints } from '../points';
import type { Prefs } from '../prefs';
import { type CompareTrick, type HandSummary, type SavedHand, compareGames, nameIn, seedOf, summarize } from '../saved-hands';
import { addTry, listHands, loadHand } from '../saved-hands-store';
import { type SharedGame, tableFromShared } from '../share';
import { cardSrc } from '../table-info';
import { useTable } from '../useTable';
import { Dialog } from './Dialog';
import { CompareDialog, CompareTrickCards, HandList } from './HandParts';
import { GameScreen } from './GameScreen';
import { usePause } from './Pause';

const load = async () => {
  const { hands, error } = await listHands<SharedGame, HandSummary>('doppelkopf', summarize);
  return { error, hands: hands.map((h) => ({ id: h.id, t: h.t, title: h.kind, score: formatPoints(h.points), text: `${partyLabel(h.party)} mit ${h.eyes} Punkten, am Tisch: ${h.others.join(', ')}`, tries: h.tries.map(formatPoints) })) };
};

type View = { at: 'liste' } | { at: 'spiel' | 'vergleich'; hand: SavedHand };

export function SavedHands({ prefs, onExit }: { prefs: Prefs; onExit: () => void }) {
  const [view, setView] = useState<View>({ at: 'liste' });
  if (view.at === 'spiel') return <PlayHand hand={view.hand} prefs={prefs} onList={() => setView({ at: 'liste' })} onDone={(hand) => setView({ at: 'vergleich', hand })} />;
  if (view.at === 'vergleich') return <HandCompare hand={view.hand} onList={() => setView({ at: 'liste' })} onPlay={() => setView({ at: 'spiel', hand: view.hand })} />;
  return <HandList load={load} open={loadHand<SharedGame>} onExit={onExit} onOpen={(at, hand) => setView({ at, hand })} />;
}

function PlayHand({ hand, prefs, onList, onDone }: { hand: SavedHand; prefs: Prefs; onList: () => void; onDone: (h: SavedHand) => void }) {
  const [ready, setReady] = useState(false);
  // Für Menschen von damals spielt ein starker Computer, sobald es anders läuft.
  const [start] = useState(() => tableFromShared({ ...hand.game, levels: hand.game.levels.map((l) => l ?? 'schwer') }, 'start'));
  const { paused: onBreak, pauseButton } = usePause();
  const ctl = useTable(() => start, { blockMs: prefs.blockSeconds * 1000, reveal: prefs.notifyVisual, paused: !ready || onBreak, persist: false, botSeed: seedOf(hand.id), script: hand.game.actions });
  const { game } = ctl.table;
  const done = useRef<SavedHand | null>(null);
  const [error, setError] = useState('');
  // Gleich nach der letzten Karte festhalten, auch wenn man den Vergleich nicht mehr öffnet.
  useEffect(() => {
    if (game.phase !== 'finished' || done.current) return;
    const now = Date.now();
    done.current = { ...hand, tries: [...hand.tries, { t: now, actions: game.actions }] };
    addTry(hand, game.actions, now).catch((e: Error) => setError(e.message));
  }, [game, hand]);
  return (
    <>
      <GameScreen
        ctl={ctl}
        prefs={prefs}
        paused={!ready || onBreak}
        tools={
          <>
            <button onClick={onList}>Zurück zur Liste</button>
            {pauseButton}
          </>
        }
        notes={error ? <span>Versuch nicht gespeichert: {error}</span> : undefined}
        onNewRound={onList}
        daily={{ title: `Gespeichertes Blatt vom ${shortDate(new Date(hand.t).toISOString())}`, endLabel: 'Mit damals vergleichen', onGameEnd: () => done.current && onDone(done.current), saved: true }}
      />
      {!ready && (
        <Dialog title="Nochmal spielen" onClose={onList}>
          <p>Du bekommst dieselben Karten auf demselben Platz wie am {shortDate(new Date(hand.t).toISOString())}.</p>
          <p className="small">Solange du dieselben Karten legst wie damals, spielen auch die anderen genau wie damals. Sobald du etwas anderes legst, entscheiden Computer für sie.</p>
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

/** Vergleich mit damals für einen der Versuche. */
export function HandCompare({ hand, onList, onPlay }: { hand: SavedHand; onList: () => void; onPlay: () => void }) {
  const [n, setN] = useState(hand.tries.length - 1);
  const x = useMemo(() => {
    try {
      const { points, ...rest } = compareGames(hand.game, hand.tries[n]!.actions);
      return { ...rest, before: formatPoints(points.before), after: formatPoints(points.after), gain: points.after - points.before };
    } catch {
      return null;
    }
  }, [hand, n]);
  const name = nameIn(hand.game);
  const trick = (t: CompareTrick | null) =>
    t ? <CompareTrickCards cards={t.plays.map((p) => ({ key: p.seat, who: name(p.seat), label: cardLabel(p.card), src: cardSrc(p.card), mine: p.seat === hand.game.human, win: p.seat === t.winner }))} note={`${name(t.winner)}, ${t.eyes} Punkte`} /> : '–';
  return <CompareDialog x={x} tries={hand.tries} n={n} setN={setN} trick={trick} onList={onList} onPlay={onPlay} />;
}
