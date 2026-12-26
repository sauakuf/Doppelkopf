/** Das Brett als Zeichnung (SVG) mit Figuren, Spur des letzten Zuges und antippbaren Figuren und Feldern. */
import { type KeyboardEvent, type MouseEvent, useMemo } from 'react';
import { type Point, geometry, isStartCell, pathCells, pointOf } from './board';
import { type Hop, type PawnRef, HOME, inGoal, spacing, toStart, trackLength } from './engine';

/** Zeichen je Platz: So sind die Farben auch ohne Farbsehen zu unterscheiden. */
const SHAPES = [
  'M0 -.19A.19 .19 0 1 1 0 .19A.19 .19 0 1 1 0 -.19Z',
  'M0 -.24L.23 .17H-.23Z',
  'M-.18 -.18H.18V.18H-.18Z',
  'M0 -.27L.23 0L0 .27L-.23 0Z',
  'M-.08 -.25H.08V-.08H.25V.08H.08V.25H-.08V.08H-.25V-.08H-.08Z',
  'M0 -.27L.07 -.09L.26 -.08L.11 .04L.16 .22L0 .12L-.16 .22L-.11 .04L-.26 -.08L-.07 -.09Z',
];

/** Figur von oben, auch als Zeichen neben dem Namen. */
function PawnShape({ seat }: { seat: number }) {
  return (
    <>
      <circle r=".43" className={`dog-pawn-body s${seat}`} />
      <path d={SHAPES[seat]} className={`dog-pawn-mark s${seat}`} />
    </>
  );
}
export const SeatIcon = ({ seat }: { seat: number }) => (
  <svg className="dog-icon" viewBox="-.5 -.5 1 1" aria-hidden="true">
    <PawnShape seat={seat} />
  </svg>
);

export interface Trail extends PawnRef {
  from: number;
  to: number;
  by: number;
  /** Tausch mit dem Buben: gerade Linie. */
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

export function DogBoardView({ names, pawns, pov, active, choices, picked, onPick, targets, onTarget, trails, hint }: ViewProps) {
  const n = pawns.length;
  const each = pawns[0]!.length;
  const g = useMemo(() => geometry(n, each, pov), [n, each, pov]);
  const at = (seat: number, pawn: number, pos: number) => pointOf(g, seat, pawn, pos);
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
    ].map((s) => ({ ...s, d: Math.hypot(s.p.x - p.x, s.p.y - p.y) }));
    const near = spots.sort((a, b) => a.d - b.d)[0];
    if (near && near.d < 1.3) near.run();
  };

  const all = pawns.flatMap((ps, seat) => ps.map((pos, pawn) => ({ seat, pawn, pos })));
  return (
    <svg className="dog-board" viewBox={g.viewBox} style={{ aspectRatio: g.ratio }} role="group" aria-label={`Spielbrett für ${n} Spieler`} onClick={nearest}>
      <polygon className="dog-lane" points={g.track.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')} />
      {g.homes.map((h, seat) => (
        <g key={seat} className={`dog-home s${seat} ${active === seat ? 'active' : ''}`}>
          <circle cx={h.center.x} cy={h.center.y} r={h.radius} />
          {h.slots.map((p, i) => (
            <circle key={i} className="dog-slot" cx={p.x} cy={p.y} r=".42" />
          ))}
        </g>
      ))}
      {g.track.map((p, i) => {
        const start = isStartCell(i, n);
        return <circle key={i} cx={p.x} cy={p.y} r={start ? 0.48 : 0.4} className={start ? `dog-cell start s${i / spacing(n)}` : 'dog-cell'} />;
      })}
      {g.goals.map((cells, seat) => cells.map((p, i) => <circle key={`${seat}-${i}`} cx={p.x} cy={p.y} r=".4" className={`dog-cell goal s${seat}`} />))}
      {trails.map((t, i) => (
        <polyline key={i} className={`dog-trail s${t.seat}`} points={line(t)} />
      ))}
      {hint.map((t, i) => (
        <polyline key={i} className="dog-trail hint" points={line(t)} />
      ))}
      {all.map((x) => {
        const choice = choices.find((c) => same(c.ref, x));
        const text = `${x.seat === pov ? 'Deine Figur' : `Figur von ${names[x.seat]}`} ${placeText(x.pos, x.seat, n)}`;
        return (
          <g
            key={`${x.seat}-${x.pawn}`}
            className={`dog-pawn ${choice ? 'can' : ''} ${same(picked, x) ? 'picked' : ''}`}
            style={{ transform: move(at(x.seat, x.pawn, x.pos)) }}
            data-seat={x.seat}
            {...(choice ? { ...press(() => onPick(x)), 'aria-pressed': same(picked, x), 'aria-label': `${text}${choice.label}` } : { role: 'img', 'aria-label': text })}
          >
            {choice && <circle className="dog-ring" r=".56" />}
            <PawnShape seat={x.seat} />
          </g>
        );
      })}
      {targets.map(({ hop, label }) => (
        <g key={`${hop.seat}-${hop.pawn}-${hop.to}`} className="dog-target" style={{ transform: move(at(hop.seat, hop.pawn, hop.to)) }} aria-label={label} {...press(() => onTarget(hop))}>
          <circle className="dog-hitbox" r=".62" />
          <circle className="dog-target-dot" r=".45" />
          <text textAnchor="middle" dominantBaseline="central">
            {hop.by || '↑'}
          </text>
        </g>
      ))}
    </svg>
  );
}
