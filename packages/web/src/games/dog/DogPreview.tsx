/** Zugvorschau auf dem Brett: Wege unter den Figuren, Landefelder darüber und ein ✕ an jeder Figur, die heim müsste. */
import { type Point, PAWN_HEIGHT, TILT } from './board';
import type { PreviewHop } from './preview';
import './dog-preview.css';

const at = (p: Point) => `translate(${p.x.toFixed(3)} ${p.y.toFixed(3)})`;
const keyOf = (h: PreviewHop) => `${h.seat}-${h.pawn}-${h.to}-${h.by}`;

/** Wege der möglichen Züge; `line` liefert die Punkte einer Linie. */
export const PreviewPaths = ({ paths, line }: { paths: readonly PreviewHop[]; line: (h: PreviewHop) => string }) => (
  <g className="dog-preview-paths" aria-hidden="true">
    {paths.map((h) => (
      <g key={keyOf(h)} className={`s${h.seat}`}>
        <polyline className="edge" points={line(h)} />
        <polyline points={line(h)} />
      </g>
    ))}
  </g>
);

/**
 * Landefelder aller Figuren. Tipps gehen hindurch: auf eine Figur darunter, sonst wählt das Brett (`nearest`) die Figur, die hier
 * landet. Gezogen wird erst mit dem nächsten Tipp. Vorgelesen werden die Züge bei den Figuren.
 */
export const PreviewSpots = ({ spots, place }: { spots: readonly PreviewHop[]; place: (h: PreviewHop) => Point }) => (
  <g aria-hidden="true">
    {spots.map((h) => (
      <g key={keyOf(h)} className={`dog-spot s${h.seat}`} transform={at(place(h))}>
        <ellipse rx=".47" ry=".4" />
        <text textAnchor="middle" dominantBaseline="central">
          {h.by || '↑'}
        </text>
      </g>
    ))}
  </g>
);

/** Rotes ✕ neben dem Kopf der Figuren, die heim müssten. Murmeln (`flat`) sind niedriger, dort sitzt es tiefer. */
export const HitMarks = ({ places, flat }: { places: readonly Point[]; flat: boolean }) => (
  <g className="dog-hits" aria-hidden="true">
    {places.map((p, i) => (
      <g key={i} transform={at({ x: p.x + 0.36, y: p.y - (flat ? 0.5 : PAWN_HEIGHT * (TILT + 0.12)) })}>
        <circle r=".3" />
        <path d="M-.12 -.12L.12 .12M.12 -.12L-.12 .12" />
      </g>
    ))}
  </g>
);
