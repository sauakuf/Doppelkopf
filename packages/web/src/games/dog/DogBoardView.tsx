/** Das Brett als Zeichnung (SVG), schräg von oben, mit stehenden Figuren, Spur des letzten Zuges und antippbaren Figuren und Feldern. */
import { type KeyboardEvent, type MouseEvent, useLayoutEffect, useMemo, useRef } from 'react';
import { type Point, PAWN_HEIGHT, TILT, geometry, isStartCell, pathCells, pointOf } from './board';
import { useSkatPrefs } from '../skat/skat-prefs';
import { Marble, MarbleDefs, Scenery } from './board-look';
import { HitMarks, PreviewPaths, PreviewSpots } from './DogPreview';
import { type Hop, type PawnRef, HOME, inGoal, spacing, toStart, trackLength } from './engine';
import type { Preview } from './preview';

/**
 * Zeichen je Platz, nur in den Farbprofilen „farbenblind“ und „kontrast“ zu sehen: So sind die Plätze auch ohne Farbsehen zu
 * unterscheiden. Ein Dreieck ist nicht dabei, das steht für das Herauskommen.
 */
const SHAPES = [
  'M0 -.19A.19 .19 0 1 1 0 .19A.19 .19 0 1 1 0 -.19Z',
  'M-.2 -.18H.2V-.05H-.2ZM-.2 .05H.2V.18H-.2Z',
  'M-.18 -.18H.18V.18H-.18Z',
  'M0 -.27L.23 0L0 .27L-.23 0Z',
  'M-.08 -.25H.08V-.08H.25V.08H.08V.25H-.08V.08H-.25V-.08H-.08Z',
  'M0 -.27L.07 -.09L.26 -.08L.11 .04L.16 .22L0 .12L-.16 .22L-.11 .04L-.26 -.08L-.07 -.09Z',
];

/** Farbe des Platzes, je nach Farbprofil mit seinem Zeichen, neben dem Namen und als Kopf der Figur. */
const Disc = ({ seat, r = 0.43 }: { seat: number; r?: number }) => (
  <>
    <circle r={r} className={`dog-pawn-body s${seat}`} />
    <path d={SHAPES[seat]} className={`dog-pawn-mark s${seat}`} />
  </>
);
export const SeatIcon = ({ seat }: { seat: number }) => (
  <svg className="dog-icon" viewBox="-.5 -.5 1 1" aria-hidden="true">
    <Disc seat={seat} />
  </svg>
);

const HEAD = 0.37;
/** Stehende Figur, mit dem Fuß auf (0, 0). Auf dem Kopf steht je nach Farbprofil das Zeichen des Platzes. */
const Pawn = ({ seat }: { seat: number }) => (
  <>
    <ellipse className="dog-shadow" cx=".1" cy=".06" rx=".5" ry=".34" />
    <path className={`dog-pawn-body s${seat}`} d="M-.4 0C-.4 -.2 -.2 -.3 -.15 -.62H.15C.2 -.3 .4 -.2 .4 0A.4 .28 0 0 1 -.4 0Z" />
    <path className="dog-pawn-shade" d="M.04 -.6H.15C.2 -.3 .4 -.2 .4 0A.4 .28 0 0 1 .06 .277C.2 .1 .06 -.3 .04 -.6Z" />
    <g transform={`translate(0 ${HEAD - PAWN_HEIGHT})`}>
      <Disc seat={seat} r={HEAD} />
      <path className="dog-pawn-light" d="M-.27 -.1A.29 .29 0 0 1 -.06 -.28" />
    </g>
  </>
);

/** Feld auf dem schräg liegenden Brett. */
const Cell = ({ p, r, className }: { p: Point; r: number; className: string }) => <ellipse cx={p.x} cy={p.y} rx={r} ry={r * TILT} className={className} />;

/** Dreieck zum Herauskommen, in Zugrichtung; dasselbe steht auf den Karten, die eine Figur herausbringen. */
function StartMark({ from, to, seat }: { from: Point; to: Point; seat: number }) {
  // Gedreht wird auf dem flachen Brett, danach gestaucht.
  const turn = (Math.atan2((to.y - from.y) / TILT, to.x - from.x) * 180) / Math.PI;
  return <path className={`dog-start-mark s${seat}`} transform={`translate(${from.x} ${from.y}) scale(1 ${TILT}) rotate(${turn})`} d="M-.17 -.27L.31 0L-.17 .27Z" />;
}

/** Lässt Figuren zu ihrem neuen Feld gleiten. Sie sind nach Tiefe sortiert, und umsortierte Elemente verlieren ihre CSS-Übergänge. */
function useSlide(places: readonly { key: string; p: Point }[]) {
  const els = useRef(new Map<string, SVGGElement>());
  const before = useRef(new Map<string, string>());
  useLayoutEffect(() => {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    for (const { key, p } of places) {
      const el = els.current.get(key);
      const from = before.current.get(key);
      const to = move(p);
      if (el && from && from !== to && !still && !el.closest('.noanim')) el.animate?.([{ transform: from }, { transform: to }], { duration: 450, easing: 'ease-in-out' });
      before.current.set(key, to);
    }
  });
  return (key: string) => (el: SVGGElement | null) => void (el ? els.current.set(key, el) : els.current.delete(key));
}

export interface Trail extends PawnRef {
  from: number;
  to: number;
  by: number;
  /** Tausch zweier Figuren: gerade Linie. */
  swap?: boolean;
}
export interface Choice {
  ref: PawnRef;
  label: string;
}
export interface Target {
  hop: Hop;
  label: string;
}

export interface ViewProps {
  names: readonly string[];
  pawns: readonly number[][];
  /** Zielfelder je Spieler. */
  goals: number;
  pov: number;
  /** Wer dran ist. */
  active: number | null;
  /** Figuren, die man antippen kann, und die gewählte. */
  choices: readonly Choice[];
  picked: PawnRef | null;
  onPick: (r: PawnRef) => void;
  targets: readonly Target[];
  onTarget: (h: Hop) => void;
  /** Letzter Zug. */
  trails: readonly Trail[];
  /** Vorschlag des Tipps, gestrichelt. */
  hint: readonly Trail[];
  /** Was die gewählte Karte bewirken kann. */
  preview?: Preview;
}

const same = (a: PawnRef | null, b: PawnRef) => !!a && a.seat === b.seat && a.pawn === b.pawn;
const move = (p: Point) => `translate(${p.x.toFixed(3)}px, ${p.y.toFixed(3)}px)`;

/** Wo eine Figur steht, für Screenreader. */
export function placeText(pos: number, seat: number, players: number): string {
  if (pos === HOME) return 'im Zwinger';
  const L = trackLength(players);
  if (inGoal(pos, players)) return `im Ziel auf Feld ${pos - L + 1}`;
  const left = toStart(pos, seat, players);
  if (left === L) return 'auf dem eigenen Start';
  return isStartCell(pos, players) ? `auf einem fremden Start, noch ${left} Felder bis zum eigenen` : `noch ${left} Felder bis zum eigenen Start`;
}

export function DogBoardView({ names, pawns, goals, pov, active, choices, picked, onPick, targets, onTarget, trails, hint, preview }: ViewProps) {
  const [{ dogBoard, dogPieces }] = useSkatPrefs();
  const n = pawns.length;
  const each = pawns[0]!.length;
  const g = useMemo(() => geometry(n, each, pov, goals), [n, each, pov, goals]);
  const at = (seat: number, pawn: number, pos: number) => pointOf(g, seat, pawn, pos);
  const pawnAt = (r: PawnRef) => at(r.seat, r.pawn, pawns[r.seat]![r.pawn]!);
  const liftedAt = (r: PawnRef) => ({ x: pawnAt(r).x, y: pawnAt(r).y - 0.6 });
  const line = (t: Trail) => (t.swap ? [t.from, t.to] : pathCells(n, t.seat, t.from, t.to, t.by)).map((c) => at(t.seat, t.pawn, c)).map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');

  const press = (run: () => void) => ({
    role: 'button',
    tabIndex: 0,
    onClick: (e: MouseEvent) => {
      e.stopPropagation();
      run();
    },
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      run();
    },
  });
  // Auf dem Handy sind die Felder klein: Daneben getippt zählt das nächste, das gerade geht.
  const nearest = (e: MouseEvent<SVGSVGElement>) => {
    const m = e.currentTarget.getScreenCTM?.();
    if (!m) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const spots = [
      ...targets.map(({ hop }) => ({ p: at(hop.seat, hop.pawn, hop.to), run: () => onTarget(hop) })),
      ...choices.map(({ ref }) => ({ p: at(ref.seat, ref.pawn, pawns[ref.seat]![ref.pawn]!), run: () => onPick(ref) })),
      ...(preview?.spots ?? []).map((h) => ({ p: at(h.seat, h.pawn, h.to), run: () => onPick(h) })),
    ].map((s) => ({ ...s, d: Math.hypot(s.p.x - p.x, s.p.y - p.y) }));
    const near = spots.sort((a, b) => a.d - b.d)[0];
    if (near && near.d < 1.3) near.run();
  };

  // Vordere Figuren verdecken hintere.
  const all = pawns.flatMap((ps, seat) => ps.map((pos, pawn) => ({ seat, pawn, pos, key: `${seat}-${pawn}`, p: at(seat, pawn, pos) }))).sort((a, b) => a.p.y - b.p.y);
  const ref = useSlide(all);
  return (
    <svg className="dog-board" data-board={dogBoard} viewBox={g.viewBox} style={{ aspectRatio: g.ratio }} role="group" aria-label={`Spielbrett für ${n} Spieler`} onClick={nearest}>
      <MarbleDefs />
      <Scenery board={dogBoard} part="around" />
      <polygon className="dog-lane" points={g.track.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')} />
      <Scenery board={dogBoard} part="middle" />
      {g.homes.map((h, seat) => (
        <g key={seat} className={`dog-home s${seat} ${active === seat ? 'active' : ''}`}>
          <Cell p={h.center} r={h.radius} className="dog-kennel" />
          {h.slots.map((p, i) => (
            <Cell key={i} p={p} r={0.42} className="dog-slot" />
          ))}
        </g>
      ))}
      {g.track.map((p, i) => {
        if (!isStartCell(i, n)) return <Cell key={i} p={p} r={0.4} className="dog-cell" />;
        const seat = i / spacing(n);
        return (
          <g key={i}>
            <Cell p={p} r={0.52} className={`dog-cell start s${seat}`} />
            <StartMark from={p} to={g.track[i + 1]!} seat={seat} />
          </g>
        );
      })}
      {g.goals.map((cells, seat) => cells.map((p, i) => <Cell key={`${seat}-${i}`} p={p} r={0.4} className={`dog-cell goal s${seat}`} />))}
      {trails.map((t, i) => (
        <polyline key={i} className={`dog-trail s${t.seat}`} points={line(t)} />
      ))}
      {preview && <PreviewPaths paths={preview.paths} line={line} />}
      {hint.map((t, i) => (
        <polyline key={i} className="dog-trail hint" points={line(t)} />
      ))}
      {all.map((x) => {
        const choice = choices.find((c) => same(c.ref, x));
        const text = `${x.seat === pov ? 'Deine Figur' : `Figur von ${names[x.seat]}`} ${placeText(x.pos, x.seat, n)}`;
        return (
          <g
            key={x.key}
            ref={ref(x.key)}
            className={`dog-pawn ${choice ? 'can' : ''} ${same(picked, x) ? 'picked' : ''}`}
            style={{ transform: move(x.p) }}
            data-seat={x.seat}
            {...(choice ? { ...press(() => onPick(x)), 'aria-pressed': same(picked, x), 'aria-label': `${text}${choice.label}` } : { role: 'img', 'aria-label': text })}
          >
            {choice && <ellipse className="dog-ring" rx=".6" ry=".48" />}
            {dogPieces === 'murmeln' ? <Marble seat={x.seat} mark={SHAPES[x.seat]!} /> : <Pawn seat={x.seat} />}
          </g>
        );
      })}
      {targets.map(({ hop, label }) => (
        <g key={`${hop.seat}-${hop.pawn}-${hop.to}`} className="dog-target" style={{ transform: move(at(hop.seat, hop.pawn, hop.to)) }} aria-label={label} {...press(() => onTarget(hop))}>
          <circle className="dog-hitbox" r=".62" />
          <ellipse className="dog-target-dot" rx=".47" ry=".4" />
          <text textAnchor="middle" dominantBaseline="central">
            {hop.by || '↑'}
          </text>
        </g>
      ))}
      {preview && <PreviewSpots spots={preview.spots} place={(h) => at(h.seat, h.pawn, h.to)} />}
      {/* Murmeln verschwinden sonst unter dem Landefeld: getroffene liegen angehoben darüber, die Zahl bleibt zu sehen. */}
      {preview && dogPieces === 'murmeln' && (
        <g className="dog-lifted" aria-hidden="true">
          {preview.hits.map((r) => (
            <g key={`${r.seat}-${r.pawn}`} style={{ transform: move(liftedAt(r)) }}>
              <Marble seat={r.seat} mark={SHAPES[r.seat]!} />
            </g>
          ))}
        </g>
      )}
      {preview && <HitMarks flat={dogPieces === 'murmeln'} places={preview.hits.map(dogPieces === 'murmeln' ? liftedAt : pawnAt)} />}
    </svg>
  );
}
