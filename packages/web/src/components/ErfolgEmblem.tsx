import { useId } from 'react';
import { type Erfolg, RARITIES, type Rarity } from '../erfolge';
import { flying, MOTIFS, NATURAL, Snow, TALL, WINGED } from './erfolg-motifs';

/** Farben je Seltenheit: Akzent, Rand, Fläche, dunkler Grund, Glanz. */
const COLORS: Record<Rarity | 'locked' | 'ice', readonly [accent: string, edge: string, plate: string, deep: string, shine: string]> = {
  locked: ['#8c8f94', '#5b5f66', '#3a3d42', '#1c1e21', '#a9acb1'],
  common: ['#a9b1ba', '#6f7984', '#3c444d', '#191d22', '#e3e8ed'],
  uncommon: ['#5fd083', '#2f8a52', '#1d5a36', '#0a2115', '#c4f5d2'],
  rare: ['#5fb0ff', '#2f78c4', '#1b4a86', '#081a33', '#cfe7ff'],
  epic: ['#c583ff', '#8a43cf', '#5a2492', '#1d0a35', '#efdcff'],
  /** Legendärer Gipfel im Eis. */
  ice: ['#bfe6ff', '#5b9bd0', '#1f5688', '#071a33', '#f2fbff'],
  legendary: ['#ffc94a', '#d98a16', '#8f4a08', '#2b1203', '#fff1c0'],
};

const hexagon = (r: number) => [0, 1, 2, 3, 4, 5].map((i) => `${(150 + r * Math.sin((i * Math.PI) / 3)).toFixed(1)},${(150 - r * Math.cos((i * Math.PI) / 3)).toFixed(1)}`).join(' ');
const SPARKS: readonly (readonly [x: number, y: number, size: number])[] = [[34, 62, 9], [262, 44, 8], [272, 226, 10], [52, 246, 7], [18, 190, 5], [226, 22, 5], [284, 120, 5], [70, 24, 6], [240, 268, 6], [92, 278, 4]];
const spark = ([x, y, s]: readonly [number, number, number]) => `M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}`;

/** Abzeichen einer Karte: Motiv im Sechseck, mit jeder Stufe prächtiger. `rarity` null: noch nicht erreicht. */
export function ErfolgEmblem({ e, rarity, secret = false }: { e: Erfolg; rarity: Rarity | null; /** Motiv nicht verraten. */ secret?: boolean }) {
  const id = useId();
  const [accent, edge, plate, deep, shine] = COLORS[rarity === 'legendary' && e.id === 'von-unten' ? 'ice' : (rarity ?? 'locked')];
  const level = rarity ? RARITIES.indexOf(rarity) : -1;
  const sparks = SPARKS.slice(0, level === 4 ? 10 : 5);
  const metal = `url(#${id}m)`;
  return (
    <svg className="ek-emblem" viewBox="0 0 300 300" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}m`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={shine} />
          <stop offset="0.25" stopColor={edge} />
          <stop offset="0.5" stopColor={shine} />
          <stop offset="0.72" stopColor={plate} />
          <stop offset="1" stopColor={accent} />
        </linearGradient>
        <radialGradient id={`${id}g`}>
          <stop offset="0" stopColor={shine} stopOpacity="0.9" />
          <stop offset="1" stopColor={accent} stopOpacity="0" />
        </radialGradient>
        {/* Legendär: Jedes Motiv wird zu Gold, hell bleibt hell und dunkel bleibt dunkel. */}
        {level === 4 && (
          <filter id={`${id}f`} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values="0.4 0.5 0.1 0 0 0.4 0.5 0.1 0 0 0.4 0.5 0.1 0 0 0 0 0 1 0" />
            <feComponentTransfer>
              <feFuncR type="table" tableValues="0.18 0.62 0.93 1 1" />
              <feFuncG type="table" tableValues="0.07 0.3 0.62 0.86 0.99" />
              <feFuncB type="table" tableValues="0.02 0.03 0.1 0.42 0.93" />
            </feComponentTransfer>
          </filter>
        )}
      </defs>
      {level >= 2 && <circle cx="150" cy="150" r="150" fill={`url(#${id}g)`} opacity={0.2 + level * 0.12} />}
      {level >= 3 &&
        !WINGED.has(e.id) &&
        [1, -1].map((side) => (
          <g key={side} transform={`translate(150 150) scale(${side} 1)`} fill={metal} stroke={deep} strokeWidth="1.5">
            {Array.from({ length: level }, (_, j) => (
              <path key={j} d={`M${86 - j * 4} ${-30 + j * 26}L${140 - j * 8} ${-70 + j * 28}L${134 - j * 9} ${-32 + j * 27}L${84 - j * 5} ${j * 22}Z`} />
            ))}
          </g>
        ))}
      <polygon points={hexagon(112)} fill={metal} />
      <polygon points={hexagon(101)} fill={deep} />
      <polygon points={hexagon(95)} fill={plate} stroke={accent} strokeWidth="1.5" />
      <g className="ek-motif">
        {secret ? (
          <text x="150" y="150" dy="0.33em" textAnchor="middle" fontSize="130" fill={shine}>
            ?
          </text>
        ) : (
          <g transform="translate(64 65) scale(0.86)" filter={level === 4 && !NATURAL.has(e.id) ? `url(#${id}f)` : undefined}>
            {MOTIFS[e.id]?.(Math.max(0, level))}
          </g>
        )}
      </g>
      {level === 4 && !TALL.has(e.id) && <path d="M112 58l-6-30 22 15 22-26 22 26 22-15-6 30z" transform="translate(0 -6)" fill={metal} stroke={deep} strokeWidth="2" />}
      {level >= 3 &&
        (e.id === 'eiskalt' || e.id === 'von-unten' ? (
          <Snow flakes={sparks} c="#eaf8ff" />
        ) : (
          flying(e.id, sparks, level === 4 ? `url(#${id}f)` : undefined) ?? <path d={sparks.map(spark).join('')} fill={shine} />
        ))}
    </svg>
  );
}
